-- CreateEnum
CREATE TYPE "CategorieAcces" AS ENUM ('assurance', 'avs_caisses', 'impots', 'banque', 'logiciel', 'administration', 'fournisseur', 'autre');

-- CreateTable
CREATE TABLE "acces" (
    "id" TEXT NOT NULL,
    "client_id" TEXT,
    "entite_id" TEXT,
    "categorie" "CategorieAcces" NOT NULL,
    "libelle" TEXT NOT NULL,
    "identifiant" TEXT,
    "url_site" TEXT,
    "url_coffre" TEXT,
    "affiliation_id" TEXT,
    "remarque" TEXT,
    "modifie_par_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "acces_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "acces_client_id_idx" ON "acces"("client_id");

-- CreateIndex
CREATE INDEX "acces_entite_id_idx" ON "acces"("entite_id");

-- CreateIndex
CREATE INDEX "acces_affiliation_id_idx" ON "acces"("affiliation_id");

-- AddForeignKey
ALTER TABLE "acces" ADD CONSTRAINT "acces_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acces" ADD CONSTRAINT "acces_entite_id_fkey" FOREIGN KEY ("entite_id") REFERENCES "entite"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acces" ADD CONSTRAINT "acces_affiliation_id_fkey" FOREIGN KEY ("affiliation_id") REFERENCES "affiliation_sociale"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acces" ADD CONSTRAINT "acces_modifie_par_id_fkey" FOREIGN KEY ("modifie_par_id") REFERENCES "utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ===========================================================================
-- Accès en ligne : partie écrite à la main (contraintes, RLS, audit).
-- Voir evolutions/acces-et-coffre.md et docs/decisions.md (14.12.2026).
-- ===========================================================================

-- Un accès client appartient à une entité ; un accès du groupe peut s'en passer.
ALTER TABLE "acces" ADD CONSTRAINT acces_client_entite
  CHECK (client_id IS NULL OR entite_id IS NOT NULL);
-- Une assurance liée n'a de sens que pour un accès client.
ALTER TABLE "acces" ADD CONSTRAINT acces_affiliation_client
  CHECK (affiliation_id IS NULL OR client_id IS NOT NULL);
ALTER TABLE "acces" ADD CONSTRAINT acces_libelle_present CHECK (length(btrim(libelle)) > 0);
-- Liens web seulement ; le coffre (Bitwarden) toujours en https.
ALTER TABLE "acces" ADD CONSTRAINT acces_url_site_web
  CHECK (url_site IS NULL OR (url_site ~* '^https?://[^\s]+$' AND length(url_site) <= 500));
ALTER TABLE "acces" ADD CONSTRAINT acces_url_coffre_https
  CHECK (url_coffre IS NULL OR (url_coffre ~* '^https://[^\s]+$' AND length(url_coffre) <= 500));

-- ---------------------------------------------------------------------------
-- Responsable du mandat : conseiller principal du client dans l'entité.
-- SECURITY DEFINER : la décision ne dépend pas de ce que l'appelant peut lire
-- des affectations.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app_responsable_mandat(p_client_id text, p_entite_id text)
  RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM affectation a
    WHERE a.client_id = p_client_id
      AND a.entite_id = p_entite_id
      AND a.utilisateur_id = nullif(app_utilisateur_id(), '')
      AND a.role = 'conseiller_principal'
  );
$$;
REVOKE ALL ON FUNCTION app_responsable_mandat(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_responsable_mandat(text, text) TO groupez_app;

-- ---------------------------------------------------------------------------
-- Accès client : lus par l'entité, écrits par le responsable du mandat ou
-- par acces.gerer dans l'entité. Accès du groupe : acces.interne seulement.
-- ---------------------------------------------------------------------------
ALTER TABLE "acces" ENABLE ROW LEVEL SECURITY;
CREATE POLICY acces_lecture ON "acces" FOR SELECT USING (
  app_est_interne()
  OR (client_id IS NOT NULL AND (
        app_est_nlpd()
        OR (app_peut_lire_client() AND app_entite_autorisee(entite_id))))
  OR (client_id IS NULL AND app_a_permission('acces.interne'))
);
CREATE POLICY acces_ecriture ON "acces" FOR ALL
  USING (
    app_est_interne()
    OR (client_id IS NOT NULL AND (
          app_a_permission('nlpd.effacer')
          OR (app_entite_autorisee(entite_id)
              AND (app_a_permission('acces.gerer') OR app_responsable_mandat(client_id, entite_id)))))
    OR (client_id IS NULL AND app_a_permission('acces.interne'))
  )
  WITH CHECK (
    app_est_interne()
    OR (client_id IS NOT NULL AND (
          app_a_permission('nlpd.effacer')
          OR (app_entite_autorisee(entite_id)
              AND (app_a_permission('acces.gerer') OR app_responsable_mandat(client_id, entite_id)))))
    OR (client_id IS NULL AND app_a_permission('acces.interne'))
  );

CREATE TRIGGER audit_acces AFTER INSERT OR UPDATE OR DELETE ON "acces" FOR EACH ROW EXECUTE FUNCTION audit_modification();
