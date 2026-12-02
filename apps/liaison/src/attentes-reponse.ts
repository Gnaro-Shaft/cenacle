/**
 * What the house answers to `attentes` (ADR-0050, its docs/liaison.md): one
 * JSON line, never believed (charter, rule 5). An item has a closed nature, a
 * ticket number of fixed form or null, a short reference of 8 hex digits or
 * null (one of the two at least), a status of fixed form, an instant with its
 * zone. The reading itself must be fresh: under 15 minutes, not from the
 * future. An item that does not pass, or comes twice, is left out and counted,
 * never repaired. The house's reason for a refusal is never kept: its category.
 */
import { type Attente, NATURES_ATTENTE, type NatureAttente } from "@cenacle/journal";
import { isObject, oneLine, TICKET_RULE, transport } from "./reponse.ts";

/** The contract's categories, plus the forced command's own `format` (a house without the verb). */
export const CATEGORIES_ATTENTES: ReadonlySet<string> = new Set([
  "veille",
  "perimee",
  "base",
  "donnees",
  "taille",
  "format",
]);

const REF_RULE = /^[0-9a-f]{8}$/;
const STATUT_RULE = /^[a-z_]{1,20}$/;
const INSTANT_RULE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?(Z|[+-]\d{2}:\d{2})$/;
/** The house's own cap is 1 MiB; one line, with room for its envelope. */
export const MAX_ATTENTES_SORTIE = 1024 * 1024 + 4096;
const MAX_ATTENTES = 500;
/** The house's watch writes every 2 minutes: older than this, it went silent. */
export const FRAICHEUR_MS = 15 * 60_000;
const AVANCE_MS = 60_000;

export type ReponseAttentes =
  | {
      readonly ok: true;
      readonly lu: Date;
      readonly attentes: Attente[];
      readonly ecartes: number;
    }
  | { readonly ok: false; readonly categorie: string };

/** An ISO 8601 instant with its zone, or null. */
export function instant(v: unknown): Date | null {
  if (typeof v !== "string" || !INSTANT_RULE.test(v)) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

const isNature = (v: unknown): v is NatureAttente =>
  typeof v === "string" && (NATURES_ATTENTE as readonly string[]).includes(v);

function attente(v: unknown): Attente | null {
  if (!isObject(v)) return null;
  const { nature, ticket, ref, statut } = v;
  if (!isNature(nature)) return null;
  if (ticket !== null && (typeof ticket !== "string" || !TICKET_RULE.test(ticket))) return null;
  if (ref !== null && (typeof ref !== "string" || !REF_RULE.test(ref))) return null;
  if (ticket === null && ref === null) return null;
  if (typeof statut !== "string" || !STATUT_RULE.test(statut)) return null;
  const depuis = instant(v.depuis);
  if (depuis === null) return null;
  return { nature, ticket, ref, statut, depuis };
}

export const cleAttente = (a: Attente): string => `${a.nature}|${a.ticket ?? ""}|${a.ref ?? ""}`;

/** The answer to `attentes`: the items that pass, and how many were left out. */
export function lireAttentes(code: number, out: string, now: Date): ReponseAttentes {
  const t = transport(code);
  if (t !== null) return t;
  const r = oneLine(out, MAX_ATTENTES_SORTIE);
  if (!isObject(r)) return { ok: false, categorie: "reponse" };
  if (code !== 0 || r.ok !== true || !Array.isArray(r.attentes)) {
    const categorie =
      r.ok === false && typeof r.categorie === "string" && CATEGORIES_ATTENTES.has(r.categorie)
        ? r.categorie
        : "reponse";
    return { ok: false, categorie };
  }
  const lu = instant(r.lu);
  if (lu === null) return { ok: false, categorie: "reponse" };
  const age = now.getTime() - lu.getTime();
  if (age > FRAICHEUR_MS || age < -AVANCE_MS) return { ok: false, categorie: "perimee" };
  const vues = new Set<string>();
  const attentes: Attente[] = [];
  let ecartes = 0;
  for (const v of r.attentes) {
    const a = attentes.length < MAX_ATTENTES ? attente(v) : null;
    if (a === null || vues.has(cleAttente(a))) {
      ecartes++;
      continue;
    }
    vues.add(cleAttente(a));
    attentes.push(a);
  }
  return { ok: true, lu, attentes, ecartes };
}
