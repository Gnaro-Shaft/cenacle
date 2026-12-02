-- What waits for me in the house (ADR-0050): the last reading of `attentes`,
-- one row per item, replaced at each reading. No text: the house's watch reads
-- none. An item is (nature, ticket, ref); `annoncee_le` says it was announced
-- on Telegram — an item that disappears and comes back is announced again.
-- Idempotent: the migration runs again at every `db:migrate`.
CREATE TABLE IF NOT EXISTS liaison_attentes (
  nature      TEXT NOT NULL CHECK (nature IN ('ticket', 'question', 'question_expiree',
                                                'question_echouee', 'approbation', 'coince')),
  ticket      TEXT CHECK (ticket ~ '^[A-Z][A-Z0-9]{0,9}-[0-9]{1,9}$'),
  ref         TEXT CHECK (ref ~ '^[0-9a-f]{8}$'),
  statut      TEXT NOT NULL CHECK (statut ~ '^[a-z_]{1,20}$'),
  depuis      TIMESTAMPTZ NOT NULL,
  lu_le       TIMESTAMPTZ NOT NULL,
  annoncee_le TIMESTAMPTZ,
  CONSTRAINT liaison_attentes_designee CHECK (ticket IS NOT NULL OR ref IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS liaison_attentes_element
  ON liaison_attentes (nature, coalesce(ticket, ''), coalesce(ref, ''));
