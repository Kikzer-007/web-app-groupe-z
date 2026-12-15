-- CreateEnum
CREATE TYPE "MethodeConnexion" AS ENUM ('microsoft', 'local');

-- AlterTable
ALTER TABLE "auth_user" ADD COLUMN     "two_factor_enabled" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "utilisateur" ADD COLUMN     "invitation_expire_le" TIMESTAMP(3),
ADD COLUMN     "methode_connexion" "MethodeConnexion" NOT NULL DEFAULT 'microsoft';

-- CreateTable
CREATE TABLE "auth_two_factor" (
    "id" TEXT NOT NULL,
    "secret" TEXT NOT NULL,
    "backup_codes" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "verified" BOOLEAN NOT NULL DEFAULT true,
    "failed_verification_count" INTEGER NOT NULL DEFAULT 0,
    "locked_until" TIMESTAMP(3),

    CONSTRAINT "auth_two_factor_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "auth_two_factor_user_id_idx" ON "auth_two_factor"("user_id");

-- CreateIndex
CREATE INDEX "auth_two_factor_secret_idx" ON "auth_two_factor"("secret");

-- AddForeignKey
ALTER TABLE "auth_two_factor" ADD CONSTRAINT "auth_two_factor_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth_user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- FMS lot 0, étape 0.8 : compte local avec double authentification (GU-3, GU-6).
-- ---------------------------------------------------------------------------

-- La méthode de connexion est choisie à la création et ne change plus (GU-6) :
-- passer d'un compte local à Microsoft (ou l'inverse) se fait en recréant le compte.
CREATE OR REPLACE FUNCTION app_methode_connexion_figee() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.methode_connexion IS DISTINCT FROM OLD.methode_connexion THEN
    RAISE EXCEPTION 'La méthode de connexion d''un compte ne se modifie pas.'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER utilisateur_methode_connexion_figee
  BEFORE UPDATE OF methode_connexion ON "utilisateur"
  FOR EACH ROW EXECUTE FUNCTION app_methode_connexion_figee();

-- Un compte local n'a jamais d'identifiant Entra ; un compte Microsoft n'a pas d'invitation.
ALTER TABLE "utilisateur" ADD CONSTRAINT utilisateur_methode_coherente CHECK (
  (methode_connexion = 'local' AND entra_object_id IS NULL)
  OR (methode_connexion = 'microsoft' AND invitation_expire_le IS NULL)
);

-- Échecs récents de connexion par mot de passe pour une adresse (verrouillage
-- temporaire). Lit le journal sans contexte : ne rend qu'un nombre.
CREATE OR REPLACE FUNCTION app_echecs_connexion_locale(p_email text, p_depuis timestamptz)
RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT count(*)::integer
  FROM journal_audit
  WHERE action = 'connexion_refusee'
    AND ressource = 'connexion_locale'
    AND apres ->> 'email' = lower(p_email)
    AND horodatage >= p_depuis;
$$;
REVOKE ALL ON FUNCTION app_echecs_connexion_locale(text, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_echecs_connexion_locale(text, timestamptz) TO groupez_app;

CREATE INDEX journal_audit_connexion_locale_idx ON journal_audit ((apres ->> 'email'), horodatage)
  WHERE action = 'connexion_refusee' AND ressource = 'connexion_locale';
