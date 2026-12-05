/**
 * The Maison tab's « Tableau » (ADR-0053, point 5), pure: what each card says,
 * in the ronde's words — the page never judges again. Numbers only from a
 * tableau the ronde judged « sain » under a ronde still passing: périmé,
 * illisible, absent or unknown are said IN PLACE of the numbers, never as
 * zeros. Costs in dollars, as the house counts them; « au moins » when runs
 * had an unknown cost; the estimated part said as such.
 */
import { type BackupLine, backupLine } from "./parc-backups.ts";
import { ago, type Tone } from "./parc-rules.ts";
import type {
  PeriodCosts,
  TableauMachineView,
  TableauNumbers,
  TableauView,
  Ticket,
} from "./tableau-api.ts";

export interface CostLine {
  readonly label: string;
  /** « 12,34 $ », or « au moins 12,34 $ ». */
  readonly amount: string;
  /** « dont 3,00 $ estimés », null when nothing was estimated. */
  readonly estimated: string | null;
}

export interface CostBar {
  readonly label: string;
  readonly amount: string;
  /** Its height, 0 to 100, against the dearest of the nine weeks. */
  readonly percent: number;
}

export interface TicketLine {
  readonly label: string;
  readonly count: number;
}

export interface TableauCard {
  readonly machine: string;
  readonly tone: Tone;
  /** Where the tableau stands: its age, or why there are no numbers. */
  readonly status: string;
  /** Where to read it by hand, when there is something to look at. */
  readonly command: string | null;
  /** Null unless the tableau is « sain » and the ronde passing: never zeros in its place. */
  readonly costs: { readonly lines: readonly CostLine[]; readonly bars: readonly CostBar[] } | null;
  readonly tickets: {
    readonly open: readonly TicketLine[];
    readonly other: number;
    readonly closed: number;
  } | null;
  /** The house's verdicts, as the Parc says them. */
  readonly alerts: readonly BackupLine[];
  /** Why there is no alert to show, when there is none. */
  readonly alertsNote: string | null;
}

export interface TableauBlock {
  readonly note: string | null;
  readonly cards: readonly TableauCard[];
}

/** Its folder is root's, 0750 (the bulletin's account only passes through it). */
export const TABLEAU_COMMAND = "sudo cat /var/lib/maison-tableau/tableau";

const NUMBER = new Intl.NumberFormat("fr-FR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
/** Cents of a dollar, said in dollars. */
export const dollars = (cents: number): string => `${NUMBER.format(cents / 100)} $`;

function costLine(label: string, c: PeriodCosts): CostLine {
  return {
    label,
    amount: `${c.inconnus > 0 ? "au moins " : ""}${dollars(c.cout)}`,
    estimated: c.estime > 0 ? `dont ${dollars(c.estime)} estimés` : null,
  };
}

/** The nine weeks, the oldest first, the one under way last. */
const WEEKS = ["s8", "s7", "s6", "s5", "s4", "s3", "s2", "s1", "s0"] as const;

function costsOf(n: TableauNumbers): NonNullable<TableauCard["costs"]> {
  const dearest = Math.max(...WEEKS.map((w) => n.costs[w].cout));
  return {
    lines: [
      costLine("Cette semaine", n.costs.s0),
      costLine("La semaine dernière", n.costs.s1),
      costLine("Ce mois", n.costs.mois),
    ],
    bars: WEEKS.map((w) => ({
      label: w === "s0" ? "en cours" : `-${w.slice(1)}`,
      amount: costLine("", n.costs[w]).amount,
      // A week that cost anything shows: never as flat as a week at zero.
      percent:
        n.costs[w].cout === 0 ? 0 : Math.max(1, Math.round((n.costs[w].cout / dearest) * 100)),
    })),
  };
}

const OPEN: readonly (readonly [Ticket, string])[] = [
  ["backlog", "en réserve"],
  ["todo", "à faire"],
  ["in_progress", "en cours"],
  ["in_review", "en relecture"],
  ["blocked", "bloqués"],
];

const ticketsOf = (n: TableauNumbers): NonNullable<TableauCard["tickets"]> => ({
  open: OPEN.map(([k, label]) => ({ label, count: n.tickets[k] })),
  other: n.tickets.autre,
  closed: n.tickets.fermes,
});

const when = (ms: number, now: number) => ago(new Date(ms).toISOString(), now);

function status(
  t: TableauMachineView & { read: "ok" },
  now: number,
): Pick<TableauCard, "tone" | "status" | "command"> {
  const tab = t.tableau;
  if (tab === null) return { tone: "inconnu", status: "aucun tableau récité", command: null };
  switch (tab.judgment) {
    case "sain":
      return { tone: "bon", status: `à jour, calculé ${when(tab.at, now)}`, command: null };
    case "perime":
      return {
        tone: "attention",
        status: `périmé : le dernier a été calculé ${when(tab.at, now)} (plus de 3 h)`,
        command: TABLEAU_COMMAND,
      };
    case "futur":
      return {
        tone: "attention",
        status: "daté du futur : horloge fausse, ou tableau forgé",
        command: TABLEAU_COMMAND,
      };
    case "illisible":
      return {
        tone: "attention",
        status: "illisible : le bulletin n'a pas pu le lire",
        command: TABLEAU_COMMAND,
      };
    case "absent":
      return {
        tone: "attention",
        status: "absent : pas de tableau sur la machine, ou un bulletin trop ancien (version 4)",
        command: null,
      };
    default:
      return { tone: "inconnu", status: "état inconnu", command: null };
  }
}

function cardOf(m: TableauMachineView, stale: boolean, now: number): TableauCard {
  if (m.read !== "ok") {
    return {
      machine: m.name,
      tone: "inconnu",
      status: "inconnu : le bulletin de la machine n'a pas été lu",
      command: null,
      costs: null,
      tickets: null,
      alerts: [],
      alertsNote: "inconnues : le bulletin n'a pas été lu",
    };
  }
  const read = m.alerts?.map((b) => backupLine(m.name, b, now)) ?? [];
  // An old ronde says nothing of today: no number, every alert unknown.
  const alerts = stale ? read.map((l) => ({ ...l, tone: "inconnu" as const })) : read;
  const alertsNote =
    m.alerts === null
      ? "non récitées : bulletin trop ancien (version 3, deploy/serveurs)"
      : alerts.length === 0
        ? "aucun verdict de la maison déclaré dans parc.local.toml"
        : null;
  const numbers = !stale && m.tableau?.judgment === "sain" ? m.tableau.numbers : null;
  const said = stale
    ? { tone: "inconnu" as const, status: "périmé : la ronde ne passe plus", command: null }
    : status(m, now);
  return {
    machine: m.name,
    ...said,
    costs: numbers === null ? null : costsOf(numbers),
    tickets: numbers === null ? null : ticketsOf(numbers),
    alerts,
    alertsNote,
  };
}

/** The block: one card per machine of the house, or why there is none. */
export function tableauBlock(view: TableauView, now: number): TableauBlock {
  if (view.ronde !== "ok") {
    return { note: "La ronde n'est pas lue : le tableau de la maison est inconnu.", cards: [] };
  }
  // No machine because the ronde could not read its list: never « none ».
  if (view.config !== "ok") {
    return {
      note: `Configuration ${view.config === "absent" ? "absente" : "illisible"} (parc.local.toml) : le tableau de la maison est inconnu.`,
      cards: [],
    };
  }
  const cards = view.machines.map((m) => cardOf(m, view.stale, now));
  const note = view.stale
    ? "La ronde est trop ancienne : rien de ce bloc ne dit aujourd'hui."
    : cards.length === 0
      ? "Aucune machine de la maison : ni source maison déclarée dans parc.local.toml, ni tableau récité."
      : null;
  return { note, cards };
}
