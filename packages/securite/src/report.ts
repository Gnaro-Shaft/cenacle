/**
 * The security agent's messages (J6a), in plain text for Telegram: each day,
 * only what changed (opened, resolved) — nothing at all when nothing changed;
 * each Monday, everything still open and every risk I accepted. Each finding
 * with the catalogue's advice and command; the CTO's comment marked as
 * AI-generated. Too long for one Telegram message: several (ADR-0054), each
 * saying which findings it names.
 */
import { fixFor } from "./catalogue.ts";
import { type Block, type Page, paginate } from "./report-pages.ts";
import { type FindingKey, SEVERITY_LABEL, type Severity } from "./types.ts";

export const AI_NOTICE =
  "🤖 Les commentaires du CTO sont générés par le modèle local (IA) : à vérifier.";
const ACCEPT_HINT = 'Accepter un risque : npm run securite -- accepter <n°> "raison"';

export interface ReportFinding extends FindingKey {
  readonly id: number;
  readonly severity: Severity;
  readonly title: string;
  readonly params: Readonly<Record<string, string>>;
  readonly firstSeen: Date;
  readonly comment?: string | null;
  /** When I said "I'm on it" (J6b), if I did. */
  readonly takenAt?: Date | null;
}

export interface AcceptedFinding extends ReportFinding {
  readonly reason: string;
  readonly acceptedAt: Date;
}

const ICON: Readonly<Record<Severity, string>> = {
  critique: "🔴",
  eleve: "🟠",
  moyen: "🟡",
  faible: "🔵",
  info: "⚪",
};

const day = (d: Date) =>
  new Intl.DateTimeFormat("fr-FR", {
    timeZone: "Europe/Paris",
    day: "numeric",
    month: "long",
  }).format(d);
const heading = (d: Date) =>
  new Intl.DateTimeFormat("fr-FR", {
    timeZone: "Europe/Paris",
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(d);

const RANK: Readonly<Record<Severity, number>> = {
  critique: 0,
  eleve: 1,
  moyen: 2,
  faible: 3,
  info: 4,
};
const worstFirst = <T extends ReportFinding>(list: readonly T[]) =>
  [...list].sort((a, b) => RANK[a.severity] - RANK[b.severity] || a.id - b.id);

function openBlock(f: ReportFinding, withFix: boolean): string {
  const lines = [
    `${ICON[f.severity]} ${SEVERITY_LABEL[f.severity]} · ${f.title}`,
    `Constat n°${f.id}, depuis le ${day(f.firstSeen)}`,
  ];
  if (f.comment) lines.push(`💬 CTO : ${f.comment}`);
  if (withFix) {
    const fix = fixFor(f, f.params);
    lines.push(`✅ ${fix.advice}`);
    if (fix.command !== null) lines.push(`⌨ À lancer toi-même : ${fix.command}`);
  }
  return lines.join("\n");
}

export interface DailyInput {
  readonly date: Date;
  readonly opened: readonly ReportFinding[];
  readonly resolved: readonly ReportFinding[];
  /** Still open after three days (reminder.ts): said once more. */
  readonly reminded?: readonly ReportFinding[];
  readonly openTotal: number;
}

const block = (f: ReportFinding, text: string): Block => ({ id: f.id, text });

/** Empty when nothing changed and nothing is to recall: no message at all. */
export function formatDaily(input: DailyInput): readonly Page[] {
  const reminded = input.reminded ?? [];
  if (input.opened.length + input.resolved.length + reminded.length === 0) return [];
  const head = [
    `🛡 Sécurité — ${heading(input.date)}`,
    `${input.opened.length} nouveau(x) constat(s), ${input.resolved.length} résolu(s)${reminded.length > 0 ? `, ${reminded.length} rappel(s)` : ""} ; ${input.openTotal} ouvert(s) en tout.`,
  ].join("\n");
  const opened = worstFirst(input.opened).map((f) => block(f, openBlock(f, true)));
  const recalled = worstFirst(reminded).map((f) =>
    block(f, `⏰ Toujours pas réglé\n${openBlock({ ...f, comment: null }, true)}`),
  );
  const resolved = input.resolved.map((f) => block(f, `✔ Résolu · ${f.title} (constat n°${f.id})`));
  const tail = [ACCEPT_HINT, ...(input.opened.some((f) => f.comment) ? [AI_NOTICE] : [])];
  return paginate(head, [...opened, ...recalled, ...resolved], tail);
}

/** One line of the trust record (J6d): a delegable action, its counts, its state. */
export interface TrustLine {
  readonly label: string;
  readonly state: "apprentissage" | "proposable" | "accordee" | "suspendue";
  readonly seuil: number;
  readonly prepared: number;
  readonly mergedClean: number;
  readonly mergedEdited: number;
  readonly closed: number;
  readonly ciFailed: number;
}

export interface WeeklyInput {
  readonly date: Date;
  readonly open: readonly ReportFinding[];
  readonly accepted: readonly AcceptedFinding[];
  readonly trust?: readonly TrustLine[];
}

const TRUST_STATE: Readonly<Record<TrustLine["state"], string>> = {
  apprentissage: "en apprentissage",
  proposable: "proposable",
  accordee: "déléguée",
  suspendue: "suspendue",
};

const trustBlock = (t: TrustLine) =>
  `🤝 Carnet · ${t.label} — ${TRUST_STATE[t.state]} (seuil ${t.seuil}) : ${t.prepared} PR préparée(s), ${t.mergedClean} fusionnée(s) sans retouche, ${t.mergedEdited} retouchée(s), ${t.closed} fermée(s), ${t.ciFailed} CI en échec.`;

const STALE_TAKEN_MS = 7 * 24 * 3_600_000;

export function formatWeekly(input: WeeklyInput): readonly Page[] {
  const toFix = input.open.filter((f) => f.takenAt == null);
  const taken = input.open.filter((f) => f.takenAt != null);
  const head = [
    `🛡 Bilan sécurité de la semaine — ${heading(input.date)}`,
    input.open.length === 0
      ? "Aucun constat ouvert."
      : `${toFix.length} constat(s) à traiter, ${taken.length} pris en charge.`,
  ].join("\n");
  const open = [
    ...worstFirst(toFix).map((f) => block(f, openBlock({ ...f, comment: null }, true))),
    ...worstFirst(taken).map((f) => {
      const late = input.date.getTime() - (f.takenAt?.getTime() ?? 0) > STALE_TAKEN_MS;
      return block(
        f,
        `${late ? "⏰" : "🔧"} Pris en charge le ${day(f.takenAt ?? input.date)}${late ? ", toujours pas corrigé" : ""} · ${f.title} (constat n°${f.id})`,
      );
    }),
  ];
  const accepted = input.accepted.map((f) =>
    block(
      f,
      `☑ Accepté le ${day(f.acceptedAt)} · ${f.title} (constat n°${f.id}) — raison : ${f.reason}`,
    ),
  );
  const trust = (input.trust ?? []).map((t): Block => ({ id: null, text: trustBlock(t) }));
  return paginate(
    head,
    [...open, ...accepted, ...trust],
    input.open.length > 0 ? [ACCEPT_HINT] : [],
  );
}
