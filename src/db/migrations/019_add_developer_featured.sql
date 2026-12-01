-- Lets an admin highlight one developer (constructora) on the home page,
-- in the "IAD Capital y <constructora> se unen" band below the featured units.
-- Only one developer is featured at a time (enforced by the admin API).
-- Idempotent — safe to run more than once.
--
-- Run manually against the target database, e.g.:
--   psql "$DATABASE_URL" -f src/db/migrations/019_add_developer_featured.sql

ALTER TABLE developers ADD COLUMN IF NOT EXISTS featured BOOLEAN NOT NULL DEFAULT FALSE;
