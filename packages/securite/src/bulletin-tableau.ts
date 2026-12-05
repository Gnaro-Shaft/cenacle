/**
 * What a version 4 bulletin adds (ADR-0053): the house's tableau — its costs
 * over nine weeks and the month, its tickets by status — as the bulletin
 * recites it, tableau.<key>=<n>. Numbers only, never a name.
 *
 * As strict as the rest of the reader: either tableau.lecture=illisible
 * alone, or the instant and the exact 57 keys, each a whole number of 12
 * digits at most. Anything else — a key missing, a key of another form, a
 * number out of shape, numbers that do not hold together (an estimated part
 * above its cost, more runs unknown or failed than runs) — makes the whole
 * bulletin unreadable, never a tableau half shown, never a number taken as
 * zero. The bulletin says such a tableau illisible before: this is the
 * second line.
 */
import { BulletinError, whole } from "./bulletin-fields.ts";

/** s0 the week under way (since Monday 00:00 UTC), s1 to s8 the eight before, the month. */
export const TABLEAU_PERIODS = [
  "s0",
  "s1",
  "s2",
  "s3",
  "s4",
  "s5",
  "s6",
  "s7",
  "s8",
  "mois",
] as const;
export type TableauPeriod = (typeof TABLEAU_PERIODS)[number];
/** Cents of a dollar (cout, its estimated part estime), then counts of runs. */
export const TABLEAU_FIELDS = ["cout", "estime", "inconnus", "runs", "echecs"] as const;
export type TableauField = (typeof TABLEAU_FIELDS)[number];
/** Open statuses, one by one; « autre » a status the house does not know; « fermes » closed since Monday. */
export const TABLEAU_TICKETS = [
  "backlog",
  "todo",
  "in_progress",
  "in_review",
  "blocked",
  "autre",
  "fermes",
] as const;
export type TableauTicket = (typeof TABLEAU_TICKETS)[number];

export type PeriodCosts = Readonly<Record<TableauField, number>>;
export interface TableauNumbers {
  readonly costs: Readonly<Record<TableauPeriod, PeriodCosts>>;
  readonly tickets: Readonly<Record<TableauTicket, number>>;
}

export type TableauState =
  | { readonly read: "illisible" }
  | {
      readonly read: "ok";
      /** When the house computed it, in ms (the server's clock). */
      readonly at: number;
      readonly numbers: TableauNumbers;
    };

/** Twelve digits at most: the bulletin recites no longer number. */
export const MAX_TABLEAU_NUMBER = 999_999_999_999;
const MAX_INSTANT = 99_999_999_999;

/** Every key of a tableau the bulletin may recite, lecture and instant aside. */
export const TABLEAU_NUMBER_KEYS: readonly string[] = [
  ...TABLEAU_PERIODS.flatMap((p) => TABLEAU_FIELDS.map((f) => `${f}.${p}`)),
  ...TABLEAU_TICKETS.map((t) => `tickets.${t}`),
];

/** A tableau key: tableau.lecture, tableau.instant, or tableau.<one of the 57>. */
export const TABLEAU_KEY = new RegExp(
  `^tableau\\.(?:lecture|instant|${TABLEAU_NUMBER_KEYS.map((k) => k.replace(".", "\\.")).join("|")})$`,
);

/** The tableau a bulletin recites; null when it recites none. */
export function parseTableau(fields: ReadonlyMap<string, string>): TableauState | null {
  const own = [...fields.keys()].filter((k) => k.startsWith("tableau."));
  if (own.length === 0) return null;
  if (fields.has("tableau.lecture")) {
    if (fields.get("tableau.lecture") !== "illisible" || own.length !== 1) {
      throw new BulletinError("tableau : lecture out of shape");
    }
    return { read: "illisible" };
  }
  // The instant and every number, nothing else (TABLEAU_KEY let no other in).
  if (own.length !== TABLEAU_NUMBER_KEYS.length + 1) throw new BulletinError("tableau : half said");
  const instant = whole(fields, "tableau.instant", MAX_INSTANT);
  if (instant === null || instant === 0) throw new BulletinError("tableau : undated");
  const n = (key: string): number => {
    const v = whole(fields, `tableau.${key}`, MAX_TABLEAU_NUMBER);
    if (v === null) throw new BulletinError("tableau : half said");
    return v;
  };
  const costs = Object.fromEntries(
    TABLEAU_PERIODS.map((p) => {
      const c = Object.fromEntries(TABLEAU_FIELDS.map((f) => [f, n(`${f}.${p}`)])) as PeriodCosts;
      // As the house computes them (the bulletin checks it too): never more.
      if (c.estime > c.cout || c.inconnus > c.runs || c.echecs > c.runs) {
        throw new BulletinError("tableau : numbers that do not hold together");
      }
      return [p, c];
    }),
  ) as Record<TableauPeriod, PeriodCosts>;
  const tickets = Object.fromEntries(TABLEAU_TICKETS.map((t) => [t, n(`tickets.${t}`)])) as Record<
    TableauTicket,
    number
  >;
  return { read: "ok", at: instant * 1000, numbers: { costs, tickets } };
}
