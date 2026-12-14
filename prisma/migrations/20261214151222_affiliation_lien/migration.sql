-- AlterTable
ALTER TABLE "affiliation_sociale" ADD COLUMN     "lien" TEXT;

-- Seuls les liens web sont admis (pas de javascript:, data:, file:…).
ALTER TABLE "affiliation_sociale" ADD CONSTRAINT affiliation_lien_web
  CHECK (lien IS NULL OR (lien ~* '^https?://[^\s]+$' AND length(lien) <= 500));
