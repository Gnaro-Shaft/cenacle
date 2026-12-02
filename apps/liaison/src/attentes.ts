/**
 * What waits for me in the house (ADR-0050): `attentes` every 5 minutes while
 * its switch is on. Each new item is announced on Telegram (attentes-messages)
 * then marked: at worst twice, never lost; Telegram away, it waits for the next
 * pass. A watch that gave no good reading for 30 minutes is said once, and its
 * return once: a silence never means that nothing waits. At 9 h (Paris), once
 * a day, what has waited more than 24 hours — never from a stale reading.
 * The journal keeps facts: counts, categories, never an item's text (none).
 */
import { TIME_ZONE, zonedParts, zonedTime } from "@cenacle/core";
import type { LiaisonAttentes } from "@cenacle/journal";
import {
  MESSAGE_REVENUE,
  messageAttente,
  messageMuette,
  messageRappel,
} from "./attentes-messages.ts";
import { FRAICHEUR_MS, lireAttentes } from "./attentes-reponse.ts";
import { AGENT, type JournalLiaison } from "./depot.ts";
import type { Appel } from "./ssh.ts";

export const ATTENTES_INTERVALLE_MS = 5 * 60_000;
/** No good reading for this long, while the switch is on: the watch is silent. */
export const SILENCE_MS = 30 * 60_000;
/** A gap this long between two attempts (switch off, Mac asleep) starts the count again. */
export const REPRISE_MS = 15 * 60_000;
export const RAPPEL_HEURE = 9;
const JOUR_MS = 86_400_000;

/** The journal's event types (declared in @cenacle/core, agent-status.ts). */
export const EV = {
  lecture: "liaison.attentes",
  reprise: "liaison.attentes.reprise",
  muette: "liaison.attentes.muette",
  revenue: "liaison.attentes.revenue",
  rappel: "liaison.attentes.rappel",
} as const;

export interface AttentesDeps {
  readonly attentes: Pick<LiaisonAttentes, "replace" | "markAnnounced" | "all">;
  /** `ssh liaison@<the VM> attentes`. */
  readonly lire: () => Promise<Appel>;
  /** When the journal last recorded this event (with this payload), or null. */
  readonly dernier: (
    type: string,
    payload?: Readonly<Record<string, string>>,
  ) => Promise<Date | null>;
  readonly journal: JournalLiaison;
  readonly send: (text: string) => Promise<void>;
  readonly now: () => Date;
}

export type LectureAttentes =
  | { readonly lu: false }
  | { readonly lu: true; readonly ok: false; readonly categorie: string }
  | { readonly lu: true; readonly ok: true; readonly attentes: number; readonly annoncees: number };

export interface BilanAttentes {
  readonly lecture: LectureAttentes;
  readonly silence: "rien" | "muette" | "revenue";
  readonly rappel: boolean;
}

const apres = (a: Date | null, b: Date | null): boolean => a !== null && (b === null || a > b);
const ecart = (now: Date, t: Date) => now.getTime() - t.getTime();

async function lecture(d: AttentesDeps, now: Date): Promise<LectureAttentes> {
  const derniere = await d.dernier(EV.lecture);
  if (derniere !== null && ecart(now, derniere) < ATTENTES_INTERVALLE_MS) return { lu: false };
  if (derniere === null || ecart(now, derniere) > REPRISE_MS) {
    await d.journal.append({ agent: AGENT, type: EV.reprise, payload: {} });
  }
  const appel = await d.lire();
  const r = lireAttentes(appel.code, appel.out, now);
  if (!r.ok) {
    await d.journal.append({
      agent: AGENT,
      type: EV.lecture,
      payload: { issue: "echec", categorie: r.categorie },
    });
    return { lu: true, ok: false, categorie: r.categorie };
  }
  const nouvelles = await d.attentes.replace(r.attentes, now);
  let annoncees = 0;
  for (const a of nouvelles) {
    try {
      await d.send(messageAttente(a, now));
    } catch {
      // Not announced: said again at the next reading, since it stays unmarked.
      console.error("⚠️ Liaison : Telegram injoignable, attente à annoncer plus tard.");
      continue;
    }
    if (await d.attentes.markAnnounced(a, now)) annoncees++;
  }
  await d.journal.append({
    agent: AGENT,
    type: EV.lecture,
    payload: { issue: "lu", attentes: r.attentes.length, ecartes: r.ecartes, annoncees },
  });
  return { lu: true, ok: true, attentes: r.attentes.length, annoncees };
}

/** Says, once, that the watch went silent; and, once, that it came back. */
async function silence(
  d: AttentesDeps,
  now: Date,
  l: LectureAttentes,
): Promise<BilanAttentes["silence"]> {
  const ok = await d.dernier(EV.lecture, { issue: "lu" });
  const muette = await d.dernier(EV.muette);
  const revenue = await d.dernier(EV.revenue);
  try {
    if (apres(muette, revenue)) {
      if (!apres(ok, muette)) return "rien";
      await d.send(MESSAGE_REVENUE);
      await d.journal.append({ agent: AGENT, type: EV.revenue, payload: {} });
      return "revenue";
    }
    const reprise = await d.dernier(EV.reprise);
    const depuis = apres(ok, reprise) ? ok : reprise;
    if (depuis === null || ecart(now, depuis) < SILENCE_MS) return "rien";
    const categorie = l.lu && !l.ok ? l.categorie : null;
    await d.send(messageMuette(Math.floor(ecart(now, depuis) / 60_000), categorie));
    await d.journal.append({
      agent: AGENT,
      type: EV.muette,
      payload: categorie === null ? {} : { categorie },
    });
    return "muette";
  } catch {
    // Telegram away: nothing recorded, so said at the next pass.
    console.error("⚠️ Liaison : Telegram injoignable, silence de la veille à dire plus tard.");
    return "rien";
  }
}

/** At 9 h (Paris), once a day, from a fresh reading: what has waited more than 24 hours. */
async function rappel(d: AttentesDeps, now: Date): Promise<boolean> {
  const p = zonedParts(now.getTime(), TIME_ZONE);
  if (p.h < RAPPEL_HEURE) return false;
  const ceMatin = new Date(zonedTime(p.y, p.m, p.d, RAPPEL_HEURE, 0, TIME_ZONE));
  const dejaFait = await d.dernier(EV.rappel);
  if (dejaFait !== null && dejaFait >= ceMatin) return false;
  const ok = await d.dernier(EV.lecture, { issue: "lu" });
  if (ok === null || ecart(now, ok) > FRAICHEUR_MS) return false;
  const vieux = (await d.attentes.all()).filter((a) => ecart(now, a.depuis) >= JOUR_MS);
  if (vieux.length > 0) {
    try {
      await d.send(messageRappel(vieux, now));
    } catch {
      console.error("⚠️ Liaison : Telegram injoignable, rappel des attentes plus tard.");
      return false;
    }
  }
  await d.journal.append({ agent: AGENT, type: EV.rappel, payload: { elements: vieux.length } });
  return vieux.length > 0;
}

export async function veillerAttentes(d: AttentesDeps): Promise<BilanAttentes> {
  const now = d.now();
  const l = await lecture(d, now);
  return { lecture: l, silence: await silence(d, now, l), rappel: await rappel(d, now) };
}
