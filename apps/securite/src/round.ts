/**
 * One round of the security agent (J6a, ADR-0025; Legion's ronde), every 15
 * minutes: the local checks each time, the network ones at most once an
 * hour; reconcile with what was known. A new finding speaks at once when it
 * is serious (critical at any hour, high once today's report has gone); the rest waits
 * for the morning report, sent by the first round after 7:30, once a day —
 * with the Monday review. Told only once the message naming it has left; a
 * serious one still open after three days is recalled once (ADR-0054). Then the
 * purge. Only counts reach the journal.
 */
import type { Journal, SecuriteStore, StoredFinding } from "@cenacle/journal";
import {
  type CheckResult,
  formatDaily,
  formatWeekly,
  networkDue,
  type ReportFinding,
  reconcile,
  reminderDue,
  reportDue,
  SEVERITIES,
  speaksAtOnce,
  type TrustLine,
} from "@cenacle/securite";

const AGENT = "securite";
/** The CTO comments the worst few of a message: a first audit of my projects may open dozens. */
export const MAX_COMMENTS = 5;
const WEEK_GAP_MS = 6 * 24 * 3_600_000;

export interface RoundDeps {
  /** Runs the checks: the local ones always, the network ones when asked. */
  readonly checks: (network: boolean) => Promise<CheckResult[]>;
  readonly store: SecuriteStore;
  /** The CTO's word on a finding; null when the local model is away (the round goes on). */
  readonly comment: (f: StoredFinding) => Promise<string | null>;
  /** Sends a message, with buttons for these findings still to fix (J6b). */
  readonly send: (text: string, buttonsFor: readonly number[]) => Promise<void>;
  readonly journal: Journal;
  readonly now: () => Date;
  /** When the network checks last ran, the morning report and the weekly review were sent. */
  readonly lastNetwork: () => Promise<Date | null>;
  readonly lastReport: () => Promise<Date | null>;
  readonly lastWeekly: () => Promise<Date | null>;
  /** The fixes I asked for (🔧, J6c) and the pull requests followed; how many were done. */
  readonly actions?: (network: boolean) => Promise<number>;
  /** The trust record, for the Monday review (J6d). */
  readonly trust?: () => Promise<readonly TrustLine[]>;
  /**
   * Tells the sentinel this round went to its end (J6e1): called last, only
   * when nothing failed — a round failing every time falls silent. Never
   * fails the round.
   */
  readonly alive?: () => Promise<boolean>;
}

export interface RoundOutcome {
  readonly checks: number;
  readonly network: boolean;
  readonly impossible: number;
  /** New findings told at once, for their severity. */
  readonly urgent: number;
  /** The morning report was sent by this round. */
  readonly report: boolean;
  readonly opened: number;
  readonly resolved: number;
  /** Still open after three days, said once more with the report (ADR-0054). */
  readonly reminded: number;
  readonly open: number;
  readonly weekly: boolean;
  readonly purged: number;
  /** Fixes prepared on my request in this round (J6c). */
  readonly actions: number;
}

const report = (f: StoredFinding, comment?: string | null): ReportFinding => ({
  id: f.id,
  type: f.type,
  target: f.target,
  occurrence: f.occurrence,
  severity: f.severity,
  title: f.title,
  params: f.params,
  firstSeen: f.firstSeen,
  comment: comment ?? null,
  takenAt: f.status === "pris_en_charge" ? f.decidedAt : null,
});

const isMonday = (d: Date) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", weekday: "short" }).format(d) ===
  "Mon";

export async function runRound(deps: RoundDeps): Promise<RoundOutcome> {
  const now = deps.now();
  const network = networkDue(now, await deps.lastNetwork());
  const results = await deps.checks(network);
  const active = (await deps.store.active()).flatMap((f) =>
    f.status === "resolu" || f.status === "caduc" ? [] : [{ ...f, status: f.status }],
  );
  await deps.store.apply(reconcile(active, results, now), now);
  const actions = (await deps.actions?.(network)) ?? 0;

  const pending = await deps.store.toSignal();
  const lastReport = await deps.lastReport();
  const isReport = reportDue(now, lastReport);
  // The report tells everything not told yet; otherwise only what cannot wait.
  const opened = isReport
    ? pending.opened
    : pending.opened.filter((f) => speaksAtOnce(f, now, lastReport));
  const resolved = isReport ? pending.resolved : [];
  const comments = new Map<number, string | null>();
  const worstFirst = [...opened].sort(
    (a, b) => SEVERITIES.indexOf(b.severity) - SEVERITIES.indexOf(a.severity),
  );
  for (const f of worstFirst.slice(0, MAX_COMMENTS)) comments.set(f.id, await deps.comment(f));
  const open = await deps.store.open();
  const last = await deps.lastWeekly();
  const weekly =
    isReport && isMonday(now) && (last === null || now.getTime() - last.getTime() > WEEK_GAP_MS);
  // Not on the day of the review, which names everything still open.
  const fresh = new Set(opened.map((f) => f.id));
  const reminded =
    isReport && !weekly
      ? open.filter((f) => !fresh.has(f.id) && reminderDue(f, now, lastReport))
      : [];
  const daily = formatDaily({
    date: now,
    opened: opened.map((f) => report(f, comments.get(f.id))),
    resolved: resolved.map((f) => report(f)),
    reminded: reminded.map((f) => report(f)),
    openTotal: open.length,
  });
  const gone = new Set(resolved.map((f) => f.id));
  const told = { opened: 0, resolved: 0, reminded: 0 };
  for (const page of daily) {
    // Told once the message that names it has left: one that fails, or finds no
    // room, is said again next time.
    await deps.send(
      page.text,
      page.ids.filter((id) => !gone.has(id)),
    );
    const first = page.ids.filter((id) => fresh.has(id));
    const over = page.ids.filter((id) => gone.has(id));
    await deps.store.markSignaled(first, over);
    told.opened += first.length;
    told.resolved += over.length;
    told.reminded += page.ids.length - first.length - over.length;
  }
  if (weekly) {
    const accepted = await deps.store.accepted();
    const toFix = new Set(open.filter((f) => f.status === "ouvert").map((f) => f.id));
    const review = formatWeekly({
      date: now,
      open: open.map((f) => report(f)),
      accepted: accepted.map((f) => ({
        ...report(f),
        reason: f.reason ?? "",
        acceptedAt: f.acceptedAt ?? now,
      })),
      trust: (await deps.trust?.()) ?? [],
    });
    for (const page of review) {
      await deps.send(
        page.text,
        page.ids.filter((id) => toFix.has(id)),
      );
    }
    await deps.journal.append({
      agent: AGENT,
      type: "securite.bilan",
      payload: { open: open.length, accepted: accepted.length },
    });
  }

  // Last: a Monday review that did not leave is due again next round, with its report.
  if (isReport) {
    await deps.journal.append({
      agent: AGENT,
      type: "securite.rapport",
      payload: told,
    });
  }

  const outcome = {
    checks: results.length,
    network,
    impossible: results.filter((r) => !r.ran).length,
    urgent: isReport ? 0 : told.opened,
    report: isReport,
    ...told,
    open: open.length,
    weekly,
    purged: await deps.store.purge(now),
    actions,
  };
  await deps.journal.append({ agent: AGENT, type: "securite.ran", payload: { ...outcome } });
  await deps.alive?.().catch(() => false);
  return outcome;
}
