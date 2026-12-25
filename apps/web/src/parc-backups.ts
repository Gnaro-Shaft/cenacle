/**
 * The Parc's « Sauvegardes » section (ADR-0043, S2b), pure: one line per
 * machine and source, in the ronde's words — the page never judges again.
 * A source nobody declared is shown grey, never judged, never red. A machine
 * that declares sources and could not be read: its backups are unknown,
 * never green. Never a motif's text: their number, and the command that
 * reads them on the server.
 */
import type { BackupView, ParcView } from "./api.ts";
import { ago, type Tone } from "./parc-rules.ts";

export interface BackupLine {
  readonly machine: string;
  /** Null for a line about the machine's bulletin, not one source. */
  readonly source: string | null;
  readonly tone: Tone;
  readonly words: string;
  /** Declared and judged by the ronde; false for a source shown only. */
  readonly judged: boolean;
  /** Where to read its motifs, on the server; null when there is nothing to read. */
  readonly command: string | null;
}

/**
 * The sources the bulletin may recite (deploy/serveurs/cenacle-bulletin),
 * with the command that reads each by hand: a command is only ever given
 * for one of these, whatever the file says.
 */
const COMMANDS: Readonly<Record<string, string>> = {
  "copie-dumps": "cat /var/lib/copie-dumps/verdict",
  "veiller-sauvegardes": "cat /var/lib/veiller-sauvegardes/verdict",
  "copie-bases": "cat /var/lib/copie-bases/verdict",
  "myriade-base": "cat /var/lib/myriade-base/verdict",
  "copie-cenacle": "cat /var/lib/copie-cenacle/verdict",
  // The house's weekly quality verdict, in a folder closed to all but root (ADR-0047).
  maison: "sudo cat /var/lib/maison/mesure/verdict",
  // The house's backup, store guard and ticket purge, 0755 and 0644: no sudo (ADR-0051, ADR-0053).
  "maison-sauvegarde": "cat /var/lib/maison-sauvegarde/verdict",
  "maison-magasin": "cat /var/lib/maison-magasin/verdict",
  "maison-purge-tickets": "cat /var/lib/maison-purge-tickets/verdict",
  // Myriade's nightly purge, likewise (ADR-0047).
  "myriade-purge": "cat /var/lib/myriade-purge/verdict",
};
const commandFor = (source: string) =>
  (Object.hasOwn(COMMANDS, source) ? COMMANDS[source] : null) ?? null;
/** Its writer runs each week (ADR-0047): the ronde's limit is 8 days, not 36 hours. */
const staleWords = (source: string) => (source === "maison" ? "8 jours" : "36 h");

const when = (ms: number | null, now: number) =>
  ms === null ? "à une date inconnue" : ago(new Date(ms).toISOString(), now);
const motifs = (n: number | null) =>
  n === null || n === 0 ? "" : ` · ${n} motif${n > 1 ? "s" : ""}`;

function judgedLine(machine: string, b: BackupView, now: number): BackupLine {
  const line = (tone: Tone, words: string): BackupLine => ({
    machine,
    source: b.source,
    tone,
    words,
    judged: true,
    command: tone === "bon" ? null : commandFor(b.source),
  });
  switch (b.judgment) {
    case "sain":
      return line("bon", `saine, verdict ${when(b.at, now)}`);
    case "malade":
      return line("mauvais", `MALADE, tombée ${when(b.since ?? b.at, now)}${motifs(b.motifs)}`);
    case "illisible":
      return line("mauvais", "verdict illisible");
    case "absente":
      return line("mauvais", "sans verdict sur la machine");
    case "perimee":
      return line(
        "mauvais",
        `sans verdict depuis ${staleWords(b.source)} (le dernier ${when(b.at, now)})`,
      );
    case "future":
      return line("mauvais", "verdict daté du futur : horloge fausse, ou verdict forgé");
    default:
      return line("inconnu", "état inconnu");
  }
}

function shownLine(machine: string, b: BackupView, now: number): BackupLine {
  const said = b.verdict === null ? "illisible" : `${b.verdict} ${when(b.at, now)}`;
  return {
    machine,
    source: b.source,
    tone: "inconnu",
    words: `non attendue, montrée sans être jugée : ${said}`,
    judged: false,
    command: null,
  };
}

/** One source's line, in the ronde's words: judged, or shown only (the Maison's alerts too, ADR-0053). */
export const backupLine = (machine: string, b: BackupView, now: number): BackupLine =>
  b.judgment === "non-declaree" ? shownLine(machine, b, now) : judgedLine(machine, b, now);

type MachineEntry = NonNullable<ParcView["machines"]>["machines"][number];

function linesOf(m: MachineEntry, now: number): BackupLine[] {
  if (m.read !== "ok") {
    return m.declared.map((source) => ({
      machine: m.name,
      source,
      tone: "inconnu" as const,
      words: "inconnue : le bulletin n'a pas été lu",
      judged: true,
      command: null,
    }));
  }
  if (m.backups === null) {
    if (m.declared.length === 0) return [];
    return [
      {
        machine: m.name,
        source: null,
        tone: "mauvais",
        words: "bulletin trop ancien pour réciter les sauvegardes (version 3, deploy/serveurs)",
        judged: true,
        command: null,
      },
    ];
  }
  return m.backups.map((b) => backupLine(m.name, b, now));
}

export interface BackupsSection {
  /** What keeps the lines from being believed, when anything does. */
  readonly note: string | null;
  readonly tone: Tone;
  readonly lines: readonly BackupLine[];
}

const RANK: Readonly<Record<Tone, number>> = { bon: 0, inconnu: 1, attention: 2, mauvais: 3 };

/**
 * The section: its lines, and its frame — the worst of the judged lines; an
 * old ronde or nothing judged, unknown. A source shown only never colours it.
 */
export function backupsSection(view: ParcView, now: number): BackupsSection {
  const m = view.machines;
  if (m === null || m.ronde !== "ok") {
    return {
      note: "La ronde n'est pas lue : l'état des sauvegardes est inconnu.",
      tone: "inconnu",
      lines: [],
    };
  }
  const read = m.machines.flatMap((x) => linesOf(x, now));
  // An old ronde says nothing of today: every line unknown, never green, never red.
  const lines = m.stale ? read.map((l) => ({ ...l, tone: "inconnu" as const })) : read;
  const judged = lines.filter((l) => l.judged).map((l) => l.tone);
  const worst = judged.reduce<Tone>((a, b) => (RANK[b] > RANK[a] ? b : a), "bon");
  const note = m.stale
    ? "La ronde est trop ancienne : ces états ne disent plus rien d'aujourd'hui."
    : lines.length === 0
      ? "Aucune sauvegarde déclarée dans parc.local.toml, ni récitée par un bulletin."
      : null;
  return { note, tone: m.stale || judged.length === 0 ? "inconnu" : worst, lines };
}
