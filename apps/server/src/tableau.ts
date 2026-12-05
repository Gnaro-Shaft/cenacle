/**
 * The « Tableau » block of the Maison tab (ADR-0053, point 5): from the file
 * the ronde leaves on the Mac — the same as the Parc's, read by machines.ts —
 * the machines of the house, their tableau as the ronde judged it, and the
 * house's verdicts as the ronde judged them (the alerts). Nothing is judged
 * again here, nothing is kept, no machine is read: the page's server holds no
 * key. Light on purpose: unlike /api/parc, no Proxmox call each 30 seconds.
 */
import {
  expectsTableau,
  type FileBackup,
  type FileTableau,
  type MachineUnread,
} from "@cenacle/securite";
import { MACHINES_UNREADABLE, type MachinesView } from "./machines.ts";

/** The house's verdicts, shown as its alerts (ADR-0047, ADR-0051, ADR-0053). */
export const HOUSE_SOURCES: readonly string[] = [
  "maison",
  "maison-sauvegarde",
  "maison-magasin",
  "maison-purge-tickets",
];

export type TableauMachine =
  | {
      readonly name: string;
      readonly read: "ok";
      readonly tableau: FileTableau | null;
      /** The house's sources the ronde judged; null when the bulletin recites none. */
      readonly alerts: readonly FileBackup[] | null;
    }
  | { readonly name: string; readonly read: MachineUnread };

export interface TableauView {
  readonly ronde: MachinesView["ronde"];
  /** The park's configuration, as the ronde found it: unreadable is never « no machine ». */
  readonly config: MachinesView["config"];
  /** When the ronde last passed, in ms; null unless read. */
  readonly at: number | null;
  /** Four passes missed, or from the future: nothing it says is today's. */
  readonly stale: boolean;
  /** The machines that carry a tableau, or are expected to. */
  readonly machines: readonly TableauMachine[];
}

/** What the block shows of the ronde's file. Pure. */
export function tableauView(m: MachinesView): TableauView {
  const machines: TableauMachine[] = [];
  for (const x of m.machines) {
    if (x.read !== "ok") {
      if (expectsTableau(x.declared)) machines.push({ name: x.name, read: x.read });
      continue;
    }
    if (x.tableau === null && !expectsTableau(x.declared)) continue;
    machines.push({
      name: x.name,
      read: "ok",
      tableau: x.tableau,
      alerts: x.backups?.filter((b) => HOUSE_SOURCES.includes(b.source)) ?? null,
    });
  }
  return { ronde: m.ronde, config: m.config, at: m.at, stale: m.stale, machines };
}

/** The route's reader: the machines' file, read at each request. */
export function createTableau(machines: () => Promise<MachinesView>): () => Promise<TableauView> {
  return async () => tableauView(await machines().catch(() => MACHINES_UNREADABLE));
}
