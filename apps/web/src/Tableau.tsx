/**
 * The « Tableau » block of the Maison tab (ADR-0053, point 5): the house's
 * costs, tickets and alerts, as the ronde last left them (tableau-rules.ts).
 * Read on its own, every 30 seconds: a tableau that cannot be read never
 * keeps the demands from showing. Plain text everywhere (React escapes it).
 */
import { useCallback, useEffect, useState } from "react";
import { ApiError } from "./api.ts";
import { getTableau, type TableauView } from "./tableau-api.ts";
import { type TableauCard, tableauBlock } from "./tableau-rules.ts";
import { forgetToken } from "./token.ts";

const REFRESH_MS = 30_000;

function Couts({ c }: { readonly c: NonNullable<TableauCard["costs"]> }) {
  return (
    <div className="tableau-couts">
      <h4>Coûts</h4>
      <ul>
        {c.lines.map((l) => (
          <li key={l.label}>
            {l.label} : <strong>{l.amount}</strong>
            {l.estimated !== null && <span className="tableau-estime"> ({l.estimated})</span>}
          </li>
        ))}
      </ul>
      <ol className="tableau-barres" aria-label="Coût des neuf dernières semaines">
        {c.bars.map((b) => (
          <li key={b.label} title={`${b.label} : ${b.amount}`}>
            <span className="tableau-barre" style={{ height: `${b.percent}%` }} />
            <span className="tableau-semaine">{b.label}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function Tickets({ t }: { readonly t: NonNullable<TableauCard["tickets"]> }) {
  return (
    <div className="tableau-tickets">
      <h4>Tickets</h4>
      <ul>
        {t.open.map((l) => (
          <li key={l.label}>
            {l.label} : <strong>{l.count}</strong>
          </li>
        ))}
        <li>
          clos depuis lundi : <strong>{t.closed}</strong>
        </li>
      </ul>
      {t.other > 0 && (
        <p className="tableau-autre">
          {t.other} à un statut que la maison ne connaît pas, comptés à part.
        </p>
      )}
    </div>
  );
}

function Carte({ c }: { readonly c: TableauCard }) {
  return (
    <article className={`bloc tableau-carte ton-cadre-${c.tone}`}>
      <h3>
        {c.machine} <span className="tableau-etat">· {c.status}</span>
      </h3>
      {c.command !== null && (
        <p className="sauvegarde-commande">
          à lire sur la machine : <code>{c.command}</code>
        </p>
      )}
      {c.costs !== null && <Couts c={c.costs} />}
      {c.tickets !== null && <Tickets t={c.tickets} />}
      <h4>Alertes</h4>
      {c.alertsNote !== null && <p className="parc-note">{c.alertsNote}</p>}
      <ul className="parc-lignes">
        {c.alerts.map((l) => (
          <li key={l.source ?? "bulletin"} className="parc-ligne">
            <span className={`point ton-${l.tone}`} role="img" aria-label={l.tone} />
            <span className="parc-nom">{l.source}</span>
            <span className="parc-valeur sauvegarde-mots">{l.words}</span>
            {l.command !== null && (
              <span className="sauvegarde-commande">
                ses motifs : <code>{l.command}</code>
              </span>
            )}
          </li>
        ))}
      </ul>
    </article>
  );
}

export function Tableau({
  token,
  now,
  onLost,
}: {
  readonly token: string;
  readonly now: number;
  readonly onLost: () => void;
}) {
  const [view, setView] = useState<TableauView | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setView(await getTableau(token));
      setError(null);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        forgetToken();
        onLost();
        return;
      }
      // Never the last view kept as if it were fresh.
      setView(null);
      setError(e instanceof ApiError ? e.message : "Le serveur ne répond pas.");
    }
  }, [token, onLost]);

  useEffect(() => {
    void load();
    const t = setInterval(() => void load(), REFRESH_MS);
    return () => clearInterval(t);
  }, [load]);

  if (view === null) {
    return (
      <section className="bloc tableau" aria-label="Tableau de la maison">
        <h2>Tableau</h2>
        <p>{error === null ? "Lecture…" : `Tableau inconnu : ${error}`}</p>
      </section>
    );
  }
  const block = tableauBlock(view, now);
  return (
    <section className="tableau" aria-label="Tableau de la maison">
      <h2>Tableau</h2>
      {block.note !== null && <p className="bloc verrou">{block.note}</p>}
      {block.cards.map((c) => (
        <Carte key={c.machine} c={c} />
      ))}
    </section>
  );
}
