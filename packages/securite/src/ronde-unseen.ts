/**
 * What the ronde did NOT see (ADR-0054): the motifs that say so, and which
 * findings they leave unproven. A machine that does not answer proves nothing
 * about its ports or its backups; a bulletin that recites no port says nothing
 * of the ports alone. Without this, every finding of a silent machine was told
 * "resolved" (ADR-0054 counts them).
 *
 * The motifs are the ronde's own fixed words (ronde-rules.ts, ronde-verdict.ts);
 * the tests build them from these functions, never from a copy.
 */
import type { Unseen } from "./types.ts";

/** One finding per silent machine, whatever the reason — and whatever it becomes. */
export const SILENT_OCCURRENCE = "muette";

/** The failures of a whole machine: the motif, less « <name> : », and how to say it. */
const FAILURES: readonly (readonly [RegExp, (m: RegExpExecArray) => string])[] = [
  [/^injoignable\b/, () => "ne répond pas à la ronde (injoignable)"],
  [/^bulletin illisible$/, () => "bulletin illisible, machine non jugée"],
  [/^cle du bulletin mal protegee\b/, () => "clé du bulletin mal protégée, machine non lue"],
  [/^ssh n'a pas pu etre lance$/, () => "ssh n'a pas pu être lancé, machine non lue"],
  [/^ssh a rendu (-?\d{1,5})$/, (m) => `ssh a rendu ${m[1]}, machine non lue`],
];
const OTHER_HOST = /^bulletin d'un autre hote\b/;

/** Why this machine was not judged at all, in words; null when it was. */
export function silenceOf(host: string, motif: string): string | null {
  if (OTHER_HOST.test(motif)) return "bulletin d'une autre machine, non jugé";
  const own = `${host} : `;
  if (!motif.startsWith(own)) return null;
  const said = motif.slice(own.length);
  for (const [pattern, words] of FAILURES) {
    const m = pattern.exec(said);
    if (m !== null) return words(m);
  }
  return null;
}

/** A motif that hides others: one left out, or a judgement given up halfway. */
const HIDES_ALL =
  /^(?:motif hors forme\b|motifs trop nombreux\b|(?:[a-z0-9-]+ : )?memoire totale nulle$)/;

/** A part of the bulletin not recited, and the findings it would have proven. */
const HIDES_SOME: readonly (readonly [RegExp, readonly string[]])[] = [
  [/^aucun disque recite\b/, ["serveur_disque"]],
  [/^mises a jour non recitees$/, ["serveur_maj_securite"]],
  [/^services a redemarrer non recites$/, ["serveur_services"]],
  [/^ports en ecoute non recites$/, ["serveur_port", "serveur_port_absent"]],
  [/^aucun port attendu declare\b/, ["serveur_port", "serveur_port_absent"]],
  [/^pvecm present mais quorum illisible\b/, ["serveur_quorum"]],
  [/^sauvegardes non recitees\b/, ["sauvegarde"]],
];

/** What this motif says was not seen on this machine; null when it hides nothing. */
export function unseenBy(host: string, motif: string): Unseen | null {
  if (silenceOf(host, motif) !== null || HIDES_ALL.test(motif)) {
    return { target: host, types: "all" };
  }
  const some = HIDES_SOME.find(([pattern]) => pattern.test(motif));
  return some === undefined ? null : { target: host, types: some[1] };
}
