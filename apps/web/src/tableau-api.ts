/** The Maison tab's « Tableau » (ADR-0053): what the server's GET /api/maison/tableau answers. */
import { type BackupView, call } from "./api.ts";

export const PERIODS = ["s0", "s1", "s2", "s3", "s4", "s5", "s6", "s7", "s8", "mois"] as const;
export type Period = (typeof PERIODS)[number];
export const TICKETS = [
  "backlog",
  "todo",
  "in_progress",
  "in_review",
  "blocked",
  "autre",
  "fermes",
] as const;
export type Ticket = (typeof TICKETS)[number];

/** Cents of a dollar (cout, its estimated part estime), then counts of runs. */
export interface PeriodCosts {
  readonly cout: number;
  readonly estime: number;
  readonly inconnus: number;
  readonly runs: number;
  readonly echecs: number;
}

export interface TableauNumbers {
  readonly costs: Readonly<Record<Period, PeriodCosts>>;
  readonly tickets: Readonly<Record<Ticket, number>>;
}

/** The ronde's judgment of a tableau: numbers only while it is « sain ». */
export type TableauFile =
  | { readonly judgment: "sain"; readonly at: number; readonly numbers: TableauNumbers }
  | { readonly judgment: "perime" | "futur"; readonly at: number; readonly numbers: null }
  | { readonly judgment: "illisible" | "absent"; readonly at: null; readonly numbers: null };

export type TableauMachineView =
  | {
      readonly name: string;
      readonly read: "ok";
      readonly tableau: TableauFile | null;
      /** The house's verdicts as the ronde judged them; null when the bulletin recites none. */
      readonly alerts: readonly BackupView[] | null;
    }
  | { readonly name: string; readonly read: "injoignable" | "illisible" | "cle" | "autre-hote" };

export interface TableauView {
  readonly ronde: "absente" | "illisible" | "ok";
  /** parc.local.toml as the ronde found it. */
  readonly config: "absent" | "illisible" | "ok";
  readonly at: number | null;
  readonly stale: boolean;
  readonly machines: readonly TableauMachineView[];
}

export const getTableau = (token: string) => call<TableauView>(token, "/api/maison/tableau");
