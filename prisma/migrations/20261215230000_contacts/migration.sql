-- FMS lot 1, étape 1.7 : contacts des clients (docs/plans/fms-lot-1.md § 4.4).
-- Un contact (personne non cliente) peut être lié à plusieurs clients (L1-6) ;
-- il est visible de quiconque voit l'un de ses clients, toutes entités, et
-- modifiable avec `contact.gerer`. Un contact qui n'est plus lié à aucun
-- client est effacé (trigger) : c'est aussi la règle nLPD.

-- CreateEnum
CREATE TYPE "RoleContact" AS ENUM ('comptabilite', 'salaires', 'sinistres', 'direction', 'autre');

-- CreateTable
CREATE TABLE "contact" (
    "id" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "prenom" TEXT,
    "fonction" TEXT,
    "email" TEXT,
    "telephone" TEXT,
    "mobile" TEXT,
    "langue" "Langue" NOT NULL DEFAULT 'fr',
    "remarque" TEXT,
    "cree_par_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "contact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contact_client" (
    "id" TEXT NOT NULL,
    "contact_id" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "role" "RoleContact" NOT NULL DEFAULT 'autre',
    "principal" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "contact_client_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "contact_nom_idx" ON "contact"("nom");

-- CreateIndex
CREATE INDEX "contact_client_client_id_idx" ON "contact_client"("client_id");

-- CreateIndex
CREATE UNIQUE INDEX "contact_client_contact_id_client_id_key" ON "contact_client"("contact_id", "client_id");

-- AddForeignKey
ALTER TABLE "contact" ADD CONSTRAINT "contact_cree_par_id_fkey" FOREIGN KEY ("cree_par_id") REFERENCES "utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contact_client" ADD CONSTRAINT "contact_client_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contact"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contact_client" ADD CONSTRAINT "contact_client_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Un seul contact principal par client.
CREATE UNIQUE INDEX "contact_client_un_principal" ON "contact_client"("client_id") WHERE principal;

ALTER TABLE "contact" ADD CONSTRAINT contact_nom_non_vide CHECK (length(btrim(nom)) > 0);
ALTER TABLE "contact" ADD CONSTRAINT contact_email_forme
  CHECK (email IS NULL OR email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$');

-- 1. Catalogue et rôles de départ -----------------------------------------------

INSERT INTO "permission" ("code", "module", "action", "libelle", "sensible", "attribuable_individuellement", "reservee_super_admin") VALUES
  ('contact.gerer', 'clients', 'modifier', 'Ajouter, lier et modifier les contacts des clients', false, true, false)
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "role_permission" ("id", "role_id", "permission")
SELECT gen_random_uuid()::text, r."id", 'contact.gerer'
FROM "role" r WHERE r."code" IN ('courtier', 'fiduciaire', 'informaticien', 'back_office', 'direction')
ON CONFLICT DO NOTHING;

-- 2. Visibilité -------------------------------------------------------------------

-- Client lisible par l'appelant (mêmes règles que la fiche client).
CREATE FUNCTION app_client_lisible(p_client_id text) RETURNS boolean
  LANGUAGE sql STABLE AS $$
    SELECT app_peut_lire_client() AND app_client_dans_perimetre(p_client_id)
  $$;

-- Un contact est visible s'il est lié à au moins un client lisible.
-- SECURITY DEFINER : évite la récursion entre les politiques des deux tables.
CREATE FUNCTION app_contact_visible(p_contact_id text) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT EXISTS (SELECT 1 FROM contact_client l
                   WHERE l.contact_id = p_contact_id AND app_client_lisible(l.client_id))
  $$;

ALTER TABLE "contact" ENABLE ROW LEVEL SECURITY;
CREATE POLICY contact_lecture ON "contact" FOR SELECT USING (
  app_contexte_present() AND (
    app_est_interne() OR app_est_nlpd() OR app_contact_visible(id)
    -- Celui qui vient de le créer le voit avant de le lier (RETURNING).
    OR (cree_par_id = app_utilisateur_id() AND NOT EXISTS (
          SELECT 1 FROM contact_client l WHERE l.contact_id = id))
  )
);
CREATE POLICY contact_creation ON "contact" FOR INSERT WITH CHECK (
  app_est_interne()
  OR (app_a_permission('contact.gerer') AND cree_par_id = app_utilisateur_id())
);
CREATE POLICY contact_modification ON "contact" FOR UPDATE
  USING (app_est_interne() OR (app_a_permission('contact.gerer') AND app_contact_visible(id)))
  WITH CHECK (app_est_interne() OR app_a_permission('contact.gerer'));
CREATE POLICY contact_suppression ON "contact" FOR DELETE
  USING (app_est_interne() OR app_a_permission('nlpd.effacer'));

ALTER TABLE "contact_client" ENABLE ROW LEVEL SECURITY;
CREATE POLICY contact_client_lecture ON "contact_client" FOR SELECT USING (
  app_contexte_present() AND (app_est_interne() OR app_est_nlpd() OR app_client_lisible(client_id))
);
CREATE POLICY contact_client_ecriture ON "contact_client" FOR ALL
  USING (
    app_est_interne() OR app_a_permission('nlpd.effacer')
    OR (app_a_permission('contact.gerer') AND app_client_lisible(client_id))
  )
  WITH CHECK (
    app_est_interne()
    OR (app_a_permission('contact.gerer') AND app_client_lisible(client_id))
  );

-- 3. Contact orphelin effacé ------------------------------------------------------

CREATE FUNCTION app_contact_orphelin() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF OLD.contact_id IS DISTINCT FROM coalesce(NEW.contact_id, '') OR TG_OP = 'DELETE' THEN
    DELETE FROM contact c
    WHERE c.id = OLD.contact_id
      AND NOT EXISTS (SELECT 1 FROM contact_client l WHERE l.contact_id = c.id);
  END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER contact_client_orphelin
  AFTER UPDATE OF contact_id OR DELETE ON "contact_client"
  FOR EACH ROW EXECUTE FUNCTION app_contact_orphelin();

-- 4. Journal --------------------------------------------------------------------

CREATE TRIGGER audit_contact        AFTER INSERT OR UPDATE OR DELETE ON "contact"        FOR EACH ROW EXECUTE FUNCTION audit_modification();
CREATE TRIGGER audit_contact_client AFTER INSERT OR UPDATE OR DELETE ON "contact_client" FOR EACH ROW EXECUTE FUNCTION audit_modification();
