/**
 * « Ce qui t'attend » (ADR-0050): what waits for me in the house, as the
 * liaison last read it — numbers and statuses only, shown as text. A watch
 * off, unreadable or silent is said before anything else.
 */
import { etatAttentes, ligneAttente } from "./attentes-rules.ts";
import type { AttentesView } from "./liaison-api.ts";

const CLASSE = { verrou: "bloc verrou", alerte: "bloc message", normal: "lecture" } as const;

export function MaisonAttentes({ a, now }: { readonly a: AttentesView; readonly now: number }) {
  const etat = etatAttentes(a, now);
  return (
    <section className="attentes" aria-label="Ce qui t'attend dans la maison">
      <p className={CLASSE[etat.ton]}>{etat.texte}</p>
      {etat.montrer &&
        (a.elements.length === 0 ? (
          <p className="bloc">Rien ne t'attend dans la maison.</p>
        ) : (
          <ul className="bloc">
            {a.elements.map((e) => (
              <li key={`${e.nature}|${e.ticket ?? ""}|${e.ref ?? ""}`}>{ligneAttente(e, now)}</li>
            ))}
          </ul>
        ))}
    </section>
  );
}
