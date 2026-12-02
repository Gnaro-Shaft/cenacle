/**
 * The Telegram messages of ADR-0050: numbers, natures, statuses, hours (Paris)
 * — never a text, never a link to the house (its tailnet's name stays home).
 */
import { TIME_ZONE, zonedParts } from "@cenacle/core";
import type { Attente, NatureAttente } from "@cenacle/journal";

const deux = (n: number) => String(n).padStart(2, "0");

/** « 14:49 » today, « le 30/11 à 14:49 » another day — Paris time. */
export function quand(t: Date, now: Date): string {
  const p = zonedParts(t.getTime(), TIME_ZONE);
  const n = zonedParts(now.getTime(), TIME_ZONE);
  const heure = `${deux(p.h)}:${deux(p.min)}`;
  return p.y === n.y && p.m === n.m && p.d === n.d
    ? heure
    : `le ${deux(p.d)}/${deux(p.m)} à ${heure}`;
}

export const NOM_NATURE: Readonly<Record<NatureAttente, string>> = {
  ticket: "ticket à toi",
  question: "question d'un agent",
  question_expiree: "question expirée sans réponse",
  question_echouee: "question échouée",
  approbation: "approbation",
  coince: "bloqué, rien ne le réveillera",
};

/** « GNA-31 (réf. 2225e165) », « GNA-79 », « réf. 3f2a9c1d ». */
export function designation(a: Attente): string {
  if (a.ticket === null) return `réf. ${a.ref ?? "?"}`;
  return a.ref === null ? a.ticket : `${a.ticket} (réf. ${a.ref})`;
}

export function messageAttente(a: Attente, now: Date): string {
  const depuis = quand(a.depuis, now);
  const qui = designation(a);
  switch (a.nature) {
    case "ticket":
      return `🔔 Maison : ${qui} t'attend — ticket à toi (${a.statut}), depuis ${depuis}.`;
    case "question":
      return `❓ Maison : un agent te pose une question sur ${qui}, depuis ${depuis}.`;
    case "question_expiree":
      return `⌛ Maison : une question d'agent sur ${qui} a expiré sans réponse (${depuis}).`;
    case "question_echouee":
      return `⚠️ Maison : une question d'agent sur ${qui} a échoué (${depuis}).`;
    case "approbation":
      return `✅ Maison : une approbation attend — ${qui}, depuis ${depuis}.`;
    case "coince":
      return `🧱 Maison : ${qui} est bloqué et rien ne le réveillera, depuis ${depuis}.`;
  }
}

export const RAPPEL_MAX = 20;

export function messageRappel(vieux: readonly Attente[], now: Date): string {
  const lignes = vieux
    .slice(0, RAPPEL_MAX)
    .map(
      (a) =>
        `• ${designation(a)} — ${NOM_NATURE[a.nature]} (${a.statut}), depuis ${quand(a.depuis, now)}`,
    );
  const reste = vieux.length - RAPPEL_MAX;
  const titre =
    vieux.length === 1
      ? "📋 Maison : 1 chose t'attend depuis plus de 24 h :"
      : `📋 Maison : ${vieux.length} choses t'attendent depuis plus de 24 h :`;
  return [titre, ...lignes, ...(reste > 0 ? [`… et ${reste} de plus.`] : [])].join("\n");
}

export function messageMuette(minutes: number, categorie: string | null): string {
  const pourquoi = categorie === null ? "" : ` (${categorie})`;
  return (
    `🛑 Maison : la veille ne répond plus depuis ${minutes} min${pourquoi}. ` +
    "Un silence ne veut pas dire que rien ne t'attend."
  );
}

export const MESSAGE_REVENUE = "✅ Maison : la veille répond de nouveau.";
