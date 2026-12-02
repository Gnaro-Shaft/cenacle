/**
 * What waits for me in the house (ADR-0050), the « Maison » tab's rules apart
 * from React so that they are tested: how the watch is doing, and how an item
 * is said. Numbers and statuses only — the house's watch reads no text. A
 * silent watch is said as such: its last list is never shown as today's.
 */
import type { AttentesView, AttenteView, NatureAttente } from "./liaison-api.ts";

export const NOM_NATURE: Readonly<Record<NatureAttente, string>> = {
  ticket: "ticket à toi",
  question: "question d'un agent",
  question_expiree: "question expirée sans réponse",
  question_echouee: "question échouée",
  approbation: "approbation",
  coince: "bloqué, rien ne le réveillera",
};

/** « il y a 3 min », « il y a 2 h », « il y a 4 j »; « à l'instant » under a minute. */
export function depuis(iso: string, now: number): string {
  const min = Math.max(0, Math.floor((now - Date.parse(iso)) / 60_000));
  if (min < 1) return "à l'instant";
  if (min < 60) return `il y a ${min} min`;
  if (min < 48 * 60) return `il y a ${Math.floor(min / 60)} h`;
  return `il y a ${Math.floor(min / (24 * 60))} j`;
}

export interface EtatAttentes {
  /** `verrou`: off or unreadable; `alerte`: silent or failing; `normal`: read. */
  readonly ton: "verrou" | "alerte" | "normal";
  readonly texte: string;
  /** Whether the items may be shown at all. */
  readonly montrer: boolean;
}

export function etatAttentes(a: AttentesView, now: number): EtatAttentes {
  if (a.interrupteur !== "actif") {
    const quoi = a.interrupteur === "coupe" ? "coupée" : "illisible";
    return {
      ton: "verrou",
      texte: `La veille de la maison est ${quoi} (liaison.toml, attentes) : rien n'en est lu.`,
      montrer: false,
    };
  }
  if (a.muette) {
    return {
      ton: "alerte",
      texte:
        "La veille de la maison ne répond plus : un silence ne veut pas dire que rien ne " +
        "t'attend. Dernière liste connue ci-dessous, peut-être dépassée.",
      montrer: true,
    };
  }
  if (a.lecture === null) {
    return { ton: "alerte", texte: "Ce qui t'attend : jamais lu.", montrer: false };
  }
  const age = depuis(a.lecture.le, now);
  if (a.lecture.issue !== "lu") {
    const pourquoi = a.lecture.categorie === null ? "" : ` (${a.lecture.categorie})`;
    return {
      ton: "alerte",
      texte: `Ce qui t'attend : dernière lecture en échec${pourquoi}, ${age}.`,
      montrer: true,
    };
  }
  return { ton: "normal", texte: `Ce qui t'attend : lu ${age}.`, montrer: true };
}

/** « GNA-31 (réf. 2225e165) — question d'un agent (pending), il y a 2 h ». */
export function ligneAttente(e: AttenteView, now: number): string {
  const qui =
    e.ticket === null
      ? `réf. ${e.ref ?? "?"}`
      : e.ref === null
        ? e.ticket
        : `${e.ticket} (réf. ${e.ref})`;
  return `${qui} — ${NOM_NATURE[e.nature] ?? e.nature} (${e.statut}), ${depuis(e.depuis, now)}`;
}
