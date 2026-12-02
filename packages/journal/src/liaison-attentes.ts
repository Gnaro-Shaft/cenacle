/**
 * What waits for me in the house, at the last reading of `attentes` (ADR-0050).
 * One row per item — (nature, ticket, ref) — replaced at each reading; an item
 * the house no longer reports is erased, and announced again if it comes back.
 * No text at all: the house's watch reads none. The items arrive already
 * checked by the liaison (apps/liaison); the table checks their form once more.
 */
import type { Sql } from "postgres";

export const NATURES_ATTENTE = [
  "ticket",
  "question",
  "question_expiree",
  "question_echouee",
  "approbation",
  "coince",
] as const;
export type NatureAttente = (typeof NATURES_ATTENTE)[number];

export interface Attente {
  readonly nature: NatureAttente;
  readonly ticket: string | null;
  readonly ref: string | null;
  readonly statut: string;
  readonly depuis: Date;
}

export interface AttenteLue extends Attente {
  readonly luLe: Date;
  /** When it was announced on Telegram; null while it is still to announce. */
  readonly annonceeLe: Date | null;
}

export interface LiaisonAttentes {
  /**
   * The whole reading, in one transaction: each item upserted (what was
   * announced is kept), every other one erased. Returns the items not
   * announced yet.
   */
  replace(attentes: readonly Attente[], luLe: Date): Promise<Attente[]>;
  /** Marks an item announced (announce, then confirm: at worst twice). */
  markAnnounced(attente: Attente, le: Date): Promise<boolean>;
  all(): Promise<AttenteLue[]>;
}

interface Row {
  nature: NatureAttente;
  ticket: string | null;
  ref: string | null;
  statut: string;
  depuis: Date;
  lu_le: Date;
  annoncee_le: Date | null;
}

const fromRow = (r: Row): AttenteLue => ({
  nature: r.nature,
  ticket: r.ticket,
  ref: r.ref,
  statut: r.statut,
  depuis: r.depuis,
  luLe: r.lu_le,
  annonceeLe: r.annoncee_le,
});

export function createLiaisonAttentes(sql: Sql): LiaisonAttentes {
  return {
    async replace(attentes, luLe) {
      return sql.begin(async (tx) => {
        const nouvelles: Attente[] = [];
        for (const a of attentes) {
          const [row] = await tx<{ annoncee_le: Date | null }[]>`
            insert into liaison_attentes (nature, ticket, ref, statut, depuis, lu_le)
            values (${a.nature}, ${a.ticket}, ${a.ref}, ${a.statut}, ${a.depuis}, ${luLe})
            on conflict (nature, coalesce(ticket, ''), coalesce(ref, '')) do update set
              statut = excluded.statut, depuis = excluded.depuis, lu_le = excluded.lu_le
            returning annoncee_le`;
          if (row?.annoncee_le === null) nouvelles.push(a);
        }
        // Every item of this reading carries its instant: the others are gone.
        await tx`delete from liaison_attentes where lu_le <> ${luLe}`;
        return nouvelles;
      });
    },

    async markAnnounced(a, le) {
      const result = await sql`
        update liaison_attentes set annoncee_le = ${le}
        where nature = ${a.nature} and ticket is not distinct from ${a.ticket}
          and ref is not distinct from ${a.ref} and annoncee_le is null`;
      return result.count === 1;
    },

    async all() {
      const rows = await sql<Row[]>`
        select * from liaison_attentes order by depuis, nature, ticket, ref`;
      return rows.map(fromRow);
    },
  };
}
