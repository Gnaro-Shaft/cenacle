/**
 * The house's tableau, judged by the ronde (ADR-0053, points 3 and 4): its
 * age against the bulletin's own instant — the server's clock, never the
 * Mac's. `sain` up to 3 hours old (three hourly writes missed), `perime`
 * beyond, `futur` more than 5 minutes ahead, `illisible`, or `absent` where
 * it is expected and not recited. NO FINDING EVER (chosen 04/12): a tableau
 * growing old threatens nothing, the house's verdicts carry the alerts. It is
 * shown, never counted healthy by default.
 *
 * Expected on a machine that declares a source of the house (`maison`,
 * `maison-*`) in parc.local.toml: there, a bulletin that recites no tableau
 * says `absent`. Elsewhere, a tableau recited is judged, none is nothing.
 *
 * Left for the page in the ronde's file, one per machine at most, read back
 * as strictly as the rest: the numbers only while it is `sain` — a stale
 * tableau keeps its date, never its numbers, so that the page cannot show
 * them as today's. No history (ADR-0039, point 3).
 */
import type { Bulletin } from "./bulletin.ts";
import type { BackupSource } from "./bulletin-backups.ts";
import {
  MAX_TABLEAU_NUMBER,
  TABLEAU_FIELDS,
  TABLEAU_PERIODS,
  TABLEAU_TICKETS,
  type TableauNumbers,
} from "./bulletin-tableau.ts";

/** Three hourly writes missed. Exactly 3 hours is still fresh. */
export const TABLEAU_STALE_MS = 3 * 3_600_000;
/** Ahead of the bulletin by more than this: a clock wrong, or a tableau forged. */
export const TABLEAU_FUTURE_MS = 5 * 60_000;

export const TABLEAU_JUDGMENTS = ["sain", "perime", "futur", "illisible", "absent"] as const;
export type TableauJudgment = (typeof TABLEAU_JUDGMENTS)[number];

export type FileTableau =
  | { readonly judgment: "sain"; readonly at: number; readonly numbers: TableauNumbers }
  | { readonly judgment: "perime" | "futur"; readonly at: number; readonly numbers: null }
  | { readonly judgment: "illisible" | "absent"; readonly at: null; readonly numbers: null };

/** A machine of the house: it declares one of the house's sources. */
export const expectsTableau = (declared: readonly BackupSource[]): boolean =>
  declared.some((s) => s === "maison" || s.startsWith("maison-"));

/** What the ronde leaves of a machine's tableau; null when there is none to say. */
export function judgeTableau(b: Bulletin, declared: readonly BackupSource[]): FileTableau | null {
  const t = b.tableau;
  if (t === null) {
    return expectsTableau(declared) ? { judgment: "absent", at: null, numbers: null } : null;
  }
  if (t.read === "illisible") return { judgment: "illisible", at: null, numbers: null };
  if (t.at - b.at > TABLEAU_FUTURE_MS) return { judgment: "futur", at: t.at, numbers: null };
  if (b.at - t.at > TABLEAU_STALE_MS) return { judgment: "perime", at: t.at, numbers: null };
  return { judgment: "sain", at: t.at, numbers: t.numbers };
}

type Fail = (what: string) => never;
const record = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const count = (v: unknown, max: number): v is number =>
  typeof v === "number" && Number.isSafeInteger(v) && v >= 0 && v <= max;
const keysAre = (o: Record<string, unknown>, keys: readonly string[]) =>
  Object.keys(o).length === keys.length && keys.every((k) => Object.hasOwn(o, k));
const MAX_MS = 1e14;

/** As the house computes them: the estimated part within the cost, unknown and failed runs within the runs. */
const holds = (c: Record<string, number>): boolean =>
  (c.estime ?? 0) <= (c.cout ?? 0) &&
  (c.inconnus ?? 0) <= (c.runs ?? 0) &&
  (c.echecs ?? 0) <= (c.runs ?? 0);

/** A record of exactly these keys, each a number of the tableau. */
function numbersOf(v: unknown, keys: readonly string[], fail: Fail): Record<string, number> {
  if (!record(v) || !keysAre(v, keys)) return fail("tableau numbers");
  const out: Record<string, number> = {};
  for (const k of keys) {
    const n = v[k];
    if (!count(n, MAX_TABLEAU_NUMBER)) return fail("tableau number");
    out[k] = n;
  }
  return out;
}

function tableauNumbersOf(v: unknown, fail: Fail): TableauNumbers {
  if (!record(v) || !keysAre(v, ["costs", "tickets"])) return fail("tableau numbers");
  const costs = v.costs;
  if (!record(costs) || !keysAre(costs, TABLEAU_PERIODS)) return fail("tableau costs");
  return {
    costs: Object.fromEntries(
      TABLEAU_PERIODS.map((p) => {
        const c = numbersOf(costs[p], TABLEAU_FIELDS, fail);
        return [p, holds(c) ? c : fail("tableau numbers that do not hold together")];
      }),
    ) as unknown as TableauNumbers["costs"],
    tickets: numbersOf(v.tickets, TABLEAU_TICKETS, fail) as TableauNumbers["tickets"],
  };
}

/**
 * A machine's tableau in the ronde's file, as judgeTableau writes it: an
 * object, or no key at all (undefined) when there is none to say — never
 * null, never two, never a list —, `absent` only where expected, and never
 * missing where expected.
 */
export function tableauOf(
  v: unknown,
  declared: readonly BackupSource[],
  fail: Fail,
): FileTableau | null {
  const expected = expectsTableau(declared);
  if (v === undefined) return expected ? fail("tableau missing") : null;
  if (!record(v) || !keysAre(v, ["judgment", "at", "numbers"])) return fail("tableau");
  const { judgment, at, numbers } = v;
  switch (judgment) {
    case "sain":
      if (!count(at, MAX_MS)) return fail("tableau at");
      return { judgment, at, numbers: tableauNumbersOf(numbers, fail) };
    case "perime":
    case "futur":
      if (!count(at, MAX_MS) || numbers !== null) return fail("tableau kept numbers");
      return { judgment, at, numbers: null };
    case "absent":
      if (!expected) return fail("tableau absent where none is expected");
      if (at !== null || numbers !== null) return fail("tableau half said");
      return { judgment, at: null, numbers: null };
    case "illisible":
      if (at !== null || numbers !== null) return fail("tableau half said");
      return { judgment, at: null, numbers: null };
    default:
      return fail("tableau judgment");
  }
}
