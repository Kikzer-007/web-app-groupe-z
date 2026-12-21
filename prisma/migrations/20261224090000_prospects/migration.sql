-- CreateEnum
CREATE TYPE "StatutProspect" AS ENUM ('nouveau', 'en_contact', 'converti', 'sans_suite');

-- AlterTable
ALTER TABLE "opportunite" ADD COLUMN     "prospect_id" TEXT,
ALTER COLUMN "client_id" DROP NOT NULL;

-- CreateTable
CREATE TABLE "origine_prospect" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "libelle" TEXT NOT NULL,
    "ordre" INTEGER NOT NULL DEFAULT 0,
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "origine_prospect_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "prospect" (
    "id" TEXT NOT NULL,
    "type" "ClientType" NOT NULL,
    "prenom" TEXT,
    "nom_famille" TEXT,
    "raison_sociale" TEXT,
    "nom" TEXT NOT NULL,
    "contact" TEXT,
    "email" TEXT,
    "telephone" TEXT,
    "localite" TEXT,
    "entite_id" TEXT NOT NULL,
    "origine_id" TEXT,
    "recommande_par" TEXT,
    "responsable_id" TEXT NOT NULL,
    "prochaine_action" TEXT,
    "prochaine_action_le" DATE,
    "notes" TEXT,
    "statut" "StatutProspect" NOT NULL DEFAULT 'nouveau',
    "motif_sans_suite" TEXT,
    "client_id" TEXT,
    "converti_le" TIMESTAMP(3),
    "numero_reserve" TEXT,
    "derniere_activite_le" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cree_par_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "prospect_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "origine_prospect_code_key" ON "origine_prospect"("code");

-- CreateIndex
CREATE UNIQUE INDEX "origine_prospect_libelle_key" ON "origine_prospect"("libelle");

-- CreateIndex
CREATE UNIQUE INDEX "prospect_client_id_key" ON "prospect"("client_id");

-- CreateIndex
CREATE UNIQUE INDEX "prospect_numero_reserve_key" ON "prospect"("numero_reserve");

-- CreateIndex
CREATE INDEX "prospect_entite_id_statut_idx" ON "prospect"("entite_id", "statut");

-- CreateIndex
CREATE INDEX "prospect_responsable_id_statut_idx" ON "prospect"("responsable_id", "statut");

-- CreateIndex
CREATE INDEX "opportunite_prospect_id_idx" ON "opportunite"("prospect_id");

-- AddForeignKey
ALTER TABLE "opportunite" ADD CONSTRAINT "opportunite_prospect_id_fkey" FOREIGN KEY ("prospect_id") REFERENCES "prospect"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prospect" ADD CONSTRAINT "prospect_entite_id_fkey" FOREIGN KEY ("entite_id") REFERENCES "entite"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prospect" ADD CONSTRAINT "prospect_origine_id_fkey" FOREIGN KEY ("origine_id") REFERENCES "origine_prospect"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prospect" ADD CONSTRAINT "prospect_responsable_id_fkey" FOREIGN KEY ("responsable_id") REFERENCES "utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prospect" ADD CONSTRAINT "prospect_cree_par_id_fkey" FOREIGN KEY ("cree_par_id") REFERENCES "utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prospect" ADD CONSTRAINT "prospect_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "client"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ===========================================================================
-- FMS lot 5, étape 5.3 : prospects (plan § 5.3, principe 5, L5-6, L5-7).
-- ===========================================================================

-- 1. Module, permission, rôles ----------------------------------------------

INSERT INTO "module" ("code", "libelle", "description", "ordre", "systeme") VALUES
  ('prospects', 'Prospects et offres', 'Prospects séparés des clients, conversion à la signature', 24, false)
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "permission" ("code", "module", "action", "libelle", "sensible", "attribuable_individuellement", "reservee_super_admin") VALUES
  ('prospect.gerer', 'prospects', 'creer', 'Suivre les prospects de ses entités', false, true, false)
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "role_permission" ("id", "role_id", "permission")
SELECT gen_random_uuid()::text, r."id", 'prospect.gerer'
FROM "role" r
WHERE r."code" IN ('courtier', 'fiduciaire', 'informaticien', 'back_office', 'direction')
ON CONFLICT DO NOTHING;

-- 2. Origines (référentiel sans donnée personnelle) -------------------------

ALTER TABLE "origine_prospect"
  ADD CONSTRAINT "origine_prospect_libelle" CHECK (char_length("libelle") BETWEEN 1 AND 120);

INSERT INTO "origine_prospect" ("id", "code", "libelle", "ordre", "updated_at") VALUES
  (gen_random_uuid()::text, 'recommandation', 'Recommandation', 1, now()),
  (gen_random_uuid()::text, 'reseau', 'Réseau', 2, now()),
  (gen_random_uuid()::text, 'salon', 'Salon ou événement', 3, now()),
  (gen_random_uuid()::text, 'site_web', 'Site web', 4, now()),
  (gen_random_uuid()::text, 'appel_entrant', 'Appel entrant', 5, now()),
  (gen_random_uuid()::text, 'vente_croisee', 'Règle de vente croisée', 6, now())
ON CONFLICT ("code") DO NOTHING;

ALTER TABLE "origine_prospect" ENABLE ROW LEVEL SECURITY;
CREATE POLICY origine_prospect_lecture ON "origine_prospect" FOR SELECT
  USING (app_contexte_present());
CREATE POLICY origine_prospect_module_actif ON "origine_prospect" AS RESTRICTIVE FOR SELECT
  USING (app_module_ouvert('prospects'));
-- Écriture : acteurs internes seulement à l'étape 5.3 ; la direction les tiendra à l'étape 5.4.
CREATE POLICY origine_prospect_ecriture ON "origine_prospect" FOR ALL
  USING (app_est_interne()) WITH CHECK (app_est_interne());
CREATE TRIGGER audit_origine_prospect AFTER INSERT OR UPDATE OR DELETE ON "origine_prospect"
  FOR EACH ROW EXECUTE FUNCTION audit_modification();

-- 3. Prospect ---------------------------------------------------------------

ALTER TABLE "prospect"
  ADD CONSTRAINT "prospect_nom" CHECK (char_length("nom") BETWEEN 1 AND 200),
  ADD CONSTRAINT "prospect_identite" CHECK (
    ("type" = 'personne' AND "nom_famille" IS NOT NULL)
    OR ("type" = 'societe' AND "raison_sociale" IS NOT NULL)),
  ADD CONSTRAINT "prospect_longueurs" CHECK (
    coalesce(char_length("prenom"), 0) <= 100 AND coalesce(char_length("nom_famille"), 0) <= 100
    AND coalesce(char_length("raison_sociale"), 0) <= 200 AND coalesce(char_length("contact"), 0) <= 200
    AND coalesce(char_length("email"), 0) <= 200 AND coalesce(char_length("telephone"), 0) <= 40
    AND coalesce(char_length("localite"), 0) <= 100 AND coalesce(char_length("recommande_par"), 0) <= 200
    AND coalesce(char_length("prochaine_action"), 0) <= 200 AND coalesce(char_length("notes"), 0) <= 4000
    AND coalesce(char_length("motif_sans_suite"), 0) <= 500),
  ADD CONSTRAINT "prospect_sans_suite" CHECK (("statut" = 'sans_suite') = ("motif_sans_suite" IS NOT NULL)),
  ADD CONSTRAINT "prospect_converti" CHECK (("statut" = 'converti') = ("converti_le" IS NOT NULL));

-- Visible : ses entités, ou le prospect qu'on suit, ou une opportunité d'une de ses entités.
CREATE OR REPLACE FUNCTION app_prospect_visible(p_id text, p_entite_id text, p_responsable_id text)
RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT app_est_interne() OR app_est_nlpd()
      OR (app_a_permission('prospect.gerer') AND (
            app_entite_autorisee(p_entite_id)
            OR p_responsable_id = app_utilisateur_id()
            OR EXISTS (SELECT 1 FROM opportunite o
                       WHERE o.prospect_id = p_id AND app_entite_autorisee(o.entite_id))))
  $$;

CREATE OR REPLACE FUNCTION app_prospect() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  NEW.prenom := nullif(btrim(NEW.prenom), '');
  NEW.nom_famille := nullif(btrim(NEW.nom_famille), '');
  NEW.raison_sociale := nullif(btrim(NEW.raison_sociale), '');
  NEW.contact := nullif(btrim(NEW.contact), '');
  NEW.email := nullif(lower(btrim(NEW.email)), '');
  NEW.telephone := nullif(btrim(NEW.telephone), '');
  NEW.localite := nullif(btrim(NEW.localite), '');
  NEW.recommande_par := nullif(btrim(NEW.recommande_par), '');
  NEW.prochaine_action := nullif(btrim(NEW.prochaine_action), '');
  NEW.notes := nullif(btrim(NEW.notes), '');
  NEW.motif_sans_suite := nullif(btrim(NEW.motif_sans_suite), '');
  NEW.nom := CASE WHEN NEW.type = 'personne'
                  THEN btrim(coalesce(NEW.prenom || ' ', '') || coalesce(NEW.nom_famille, ''))
                  ELSE coalesce(NEW.raison_sociale, '') END;
  IF NEW.statut <> 'sans_suite' THEN
    NEW.motif_sans_suite := NULL;
  END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.cree_par_id := coalesce(NEW.cree_par_id, nullif(app_utilisateur_id(), ''));
    IF NEW.statut = 'converti' AND NEW.client_id IS NULL THEN
      RAISE EXCEPTION 'Un prospect se convertit en ouvrant le client.';
    END IF;
  ELSE
    IF OLD.statut = 'converti' AND NEW.statut <> 'converti' THEN
      RAISE EXCEPTION 'Un prospect converti le reste : suivez désormais le client.';
    END IF;
    IF NEW.statut = 'converti' AND OLD.statut <> 'converti' AND NEW.client_id IS NULL THEN
      RAISE EXCEPTION 'Un prospect se convertit en ouvrant le client.';
    END IF;
    NEW.cree_par_id := OLD.cree_par_id;
    NEW.numero_reserve := OLD.numero_reserve;
    NEW.derniere_activite_le := now();
  END IF;
  IF (TG_OP = 'INSERT' OR NEW.responsable_id IS DISTINCT FROM OLD.responsable_id)
     AND NOT EXISTS (SELECT 1 FROM utilisateur u WHERE u.id = NEW.responsable_id AND u.actif) THEN
    RAISE EXCEPTION 'Le responsable doit être un collaborateur actif.';
  END IF;
  IF (TG_OP = 'INSERT' OR NEW.origine_id IS DISTINCT FROM OLD.origine_id)
     AND NEW.origine_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM origine_prospect o WHERE o.id = NEW.origine_id AND o.actif) THEN
    RAISE EXCEPTION 'Choisissez une origine active.';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER prospect_regles BEFORE INSERT OR UPDATE ON "prospect"
  FOR EACH ROW EXECUTE FUNCTION app_prospect();

ALTER TABLE "prospect" ENABLE ROW LEVEL SECURITY;
CREATE POLICY prospect_lecture ON "prospect" FOR SELECT
  USING (app_prospect_visible(id, entite_id, responsable_id));
CREATE POLICY prospect_module_actif ON "prospect" AS RESTRICTIVE FOR SELECT
  USING (app_module_ouvert('prospects'));
CREATE POLICY prospect_insertion ON "prospect" FOR INSERT WITH CHECK (
  app_est_interne()
  OR (app_module_ouvert('prospects') AND app_a_permission('prospect.gerer')
      AND app_entite_autorisee(entite_id)));
CREATE POLICY prospect_modification ON "prospect" FOR UPDATE
  USING (app_est_interne() OR app_a_permission('nlpd.effacer')
         OR (app_module_ouvert('prospects') AND app_a_permission('prospect.gerer')
             AND (app_entite_autorisee(entite_id) OR responsable_id = app_utilisateur_id())))
  WITH CHECK (app_est_interne() OR app_a_permission('nlpd.effacer')
         OR (app_module_ouvert('prospects') AND app_a_permission('prospect.gerer')
             AND (app_entite_autorisee(entite_id) OR responsable_id = app_utilisateur_id())));
CREATE POLICY prospect_effacement ON "prospect" FOR DELETE
  USING (app_est_interne() OR app_a_permission('nlpd.effacer'));
CREATE TRIGGER audit_prospect AFTER INSERT OR UPDATE OR DELETE ON "prospect"
  FOR EACH ROW EXECUTE FUNCTION audit_modification();

-- 4. Opportunité : un client ou un prospect, jamais les deux -----------------

ALTER TABLE "opportunite"
  ADD CONSTRAINT "opportunite_client_ou_prospect" CHECK (num_nonnulls("client_id", "prospect_id") = 1);

CREATE OR REPLACE FUNCTION app_opportunite_prospect() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_statut "StatutProspect";
BEGIN
  IF NEW.prospect_id IS NULL THEN
    RETURN NEW;
  END IF;
  IF NEW.statut = 'signee' THEN
    RAISE EXCEPTION 'Ouvrez d''abord le client : une opportunité signée porte un client.';
  END IF;
  SELECT p.statut INTO v_statut FROM prospect p WHERE p.id = NEW.prospect_id;
  IF (TG_OP = 'INSERT' OR NEW.prospect_id IS DISTINCT FROM OLD.prospect_id)
     AND v_statut IN ('converti', 'sans_suite') THEN
    RAISE EXCEPTION 'Ce prospect est converti ou sans suite : plus de nouvelle opportunité.';
  END IF;
  -- La dernière activité du prospect avance avec ses opportunités (L5-7).
  UPDATE prospect SET derniere_activite_le = now()
  WHERE id = NEW.prospect_id AND derniere_activite_le < now() - interval '1 minute';
  RETURN NEW;
END;
$$;
CREATE TRIGGER opportunite_prospect BEFORE INSERT OR UPDATE ON "opportunite"
  FOR EACH ROW EXECUTE FUNCTION app_opportunite_prospect();

-- 5. Statut du client déduit de ses services (plan § 5.3) --------------------
-- Au moins un service actif : actif ; des services, tous terminés : inactif ;
-- aucun service actif ni terminé : « prospect » (libellé « Sans service actif »).

CREATE OR REPLACE FUNCTION app_statut_client_deduit(p_client_id text) RETURNS "ClientStatut"
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT CASE
      WHEN EXISTS (SELECT 1 FROM client_entite ce WHERE ce.client_id = p_client_id AND ce.statut = 'actif')
        THEN 'actif'::"ClientStatut"
      WHEN EXISTS (SELECT 1 FROM client_entite ce WHERE ce.client_id = p_client_id AND ce.statut = 'termine')
        THEN 'inactif'::"ClientStatut"
      ELSE 'prospect'::"ClientStatut" END
  $$;

CREATE OR REPLACE FUNCTION app_client_statut() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.statut = 'efface' THEN
    NEW.statut := 'efface';
  ELSIF NEW.statut <> 'efface' THEN
    NEW.statut := app_statut_client_deduit(NEW.id);
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER client_statut_deduit BEFORE INSERT OR UPDATE ON "client"
  FOR EACH ROW EXECUTE FUNCTION app_client_statut();

CREATE OR REPLACE FUNCTION app_client_entite_statut() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_client text := CASE WHEN TG_OP = 'DELETE' THEN OLD.client_id ELSE NEW.client_id END;
BEGIN
  UPDATE client SET statut = app_statut_client_deduit(id)
  WHERE id = v_client AND statut <> 'efface'
    AND statut IS DISTINCT FROM app_statut_client_deduit(id);
  RETURN NULL;
END;
$$;
CREATE TRIGGER client_entite_statut AFTER INSERT OR UPDATE OF statut OR DELETE ON "client_entite"
  FOR EACH ROW EXECUTE FUNCTION app_client_entite_statut();

UPDATE client SET statut = app_statut_client_deduit(id)
WHERE statut <> 'efface' AND statut IS DISTINCT FROM app_statut_client_deduit(id);

-- 6. Conversion (à l'ouverture du client) -----------------------------------

-- Le numéro de l'ouverture : celui réservé au prospect s'il en a un (L5-6), sinon le suivant.
CREATE OR REPLACE FUNCTION app_numero_ouverture(p_prospect_id text) RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_numero text;
BEGIN
  SELECT p.numero_reserve INTO v_numero FROM prospect p
  WHERE p.id = p_prospect_id AND p.statut <> 'converti'
    AND app_prospect_visible(p.id, p.entite_id, p.responsable_id);
  RETURN coalesce(v_numero, app_prochain_numero_groupe());
END;
$$;

-- Le prospect devient « converti », lié au client ; ses opportunités passent au client.
CREATE OR REPLACE FUNCTION app_convertir_prospect(p_prospect_id text, p_client_id text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v prospect%ROWTYPE;
BEGIN
  SELECT * INTO v FROM prospect WHERE id = p_prospect_id FOR UPDATE;
  IF NOT FOUND OR NOT app_prospect_visible(v.id, v.entite_id, v.responsable_id)
     OR NOT (app_est_interne() OR app_a_permission('client.ecrire')) THEN
    RAISE EXCEPTION 'Prospect introuvable.';
  END IF;
  IF v.statut = 'converti' THEN
    RAISE EXCEPTION 'Ce prospect est déjà converti.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM client c WHERE c.id = p_client_id AND c.statut <> 'efface') THEN
    RAISE EXCEPTION 'Client introuvable.';
  END IF;
  UPDATE opportunite SET client_id = p_client_id, prospect_id = NULL WHERE prospect_id = v.id;
  UPDATE prospect SET statut = 'converti', client_id = p_client_id, converti_le = now(),
                      prochaine_action = NULL, prochaine_action_le = NULL
  WHERE id = v.id;
END;
$$;

-- 7. Reprise (L5-6) ---------------------------------------------------------
-- Une fiche « prospect » sans service actif ni terminé, et sans rien de ce qui
-- fait un client (mandat, document, tâche, activité, contact, demande,
-- identifiant externe d'un autre logiciel, consentement signé ou refusé,
-- échéance, pièce, dossier permanent, temps, opportunité signée), devient un
-- prospect. Ses liens avec d'autres clients passent dans ses notes. Son numéro
-- reste réservé. Les autres restent des clients « sans service actif ».
-- Idempotent.
CREATE OR REPLACE FUNCTION app_reprendre_prospects() RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  c record;
  v_entite text;
  v_responsable text;
  v_id text;
  v_liens text;
  n integer := 0;
BEGIN
  FOR c IN
    SELECT cl.* FROM client cl
    WHERE cl.statut = 'prospect'
      AND NOT EXISTS (SELECT 1 FROM client_entite x WHERE x.client_id = cl.id AND x.statut <> 'souhaite')
      AND NOT EXISTS (SELECT 1 FROM mandat x WHERE x.client_id = cl.id)
      AND NOT EXISTS (SELECT 1 FROM document x WHERE x.client_id = cl.id)
      AND NOT EXISTS (SELECT 1 FROM tache x WHERE x.client_id = cl.id)
      AND NOT EXISTS (SELECT 1 FROM activite x WHERE x.client_id = cl.id)
      AND NOT EXISTS (SELECT 1 FROM contact_client x WHERE x.client_id = cl.id)
      AND NOT EXISTS (SELECT 1 FROM demande_client x WHERE x.client_id = cl.id)
      AND NOT EXISTS (SELECT 1 FROM identifiant_externe x WHERE x.client_id = cl.id)
      AND NOT EXISTS (SELECT 1 FROM consentement x WHERE x.client_id = cl.id AND x.statut <> 'a_signer')
      AND NOT EXISTS (SELECT 1 FROM echeance x WHERE x.client_id = cl.id)
      AND NOT EXISTS (SELECT 1 FROM demande_piece x WHERE x.client_id = cl.id)
      AND NOT EXISTS (SELECT 1 FROM donnees_entreprise x WHERE x.client_id = cl.id)
      AND NOT EXISTS (SELECT 1 FROM piece_permanente x WHERE x.client_id = cl.id)
      AND NOT EXISTS (SELECT 1 FROM affiliation_sociale x WHERE x.client_id = cl.id)
      AND NOT EXISTS (SELECT 1 FROM saisie_temps x WHERE x.client_id = cl.id)
      AND NOT EXISTS (SELECT 1 FROM effacement_client x WHERE x.client_id = cl.id)
      AND NOT EXISTS (SELECT 1 FROM opportunite x WHERE x.client_id = cl.id AND x.statut = 'signee')
    ORDER BY cl.numero_groupe
  LOOP
    SELECT x.entite_id INTO v_entite FROM client_entite x
    WHERE x.client_id = c.id ORDER BY x.created_at, x.id LIMIT 1;
    IF v_entite IS NULL THEN
      SELECT x.entite_id INTO v_entite FROM opportunite x
      WHERE x.client_id = c.id ORDER BY x.created_at, x.id LIMIT 1;
    END IF;
    CONTINUE WHEN v_entite IS NULL;
    SELECT a.utilisateur_id INTO v_responsable FROM affectation a
    JOIN utilisateur u ON u.id = a.utilisateur_id AND u.actif
    WHERE a.client_id = c.id AND a.entite_id = v_entite
    ORDER BY (a.role = 'conseiller_principal') DESC, a.created_at LIMIT 1;
    IF v_responsable IS NULL THEN
      SELECT e.responsable_defaut_id INTO v_responsable FROM entite e
      JOIN utilisateur u ON u.id = e.responsable_defaut_id AND u.actif
      WHERE e.id = v_entite;
    END IF;
    IF v_responsable IS NULL THEN
      SELECT u.id INTO v_responsable FROM utilisateur u WHERE u.id = c.cree_par_id AND u.actif;
    END IF;
    CONTINUE WHEN v_responsable IS NULL;
    SELECT string_agg('Lien (' || l.type || ') avec ' || a.nom || ' (' || a.numero_groupe || ')', E'\n'
                      ORDER BY a.numero_groupe)
    INTO v_liens
    FROM client_lien l
    JOIN client a ON a.id = CASE WHEN l.client_source_id = c.id THEN l.client_cible_id
                                 ELSE l.client_source_id END
    WHERE c.id IN (l.client_source_id, l.client_cible_id);

    INSERT INTO prospect (id, type, prenom, nom_famille, raison_sociale, nom, email, telephone,
                          localite, entite_id, responsable_id, notes, statut, numero_reserve,
                          cree_par_id, created_at, updated_at, derniere_activite_le)
    VALUES (gen_random_uuid()::text, c.type, c.prenom, c.nom_famille,
            coalesce(c.raison_sociale, CASE WHEN c.type = 'societe' THEN c.nom END),
            c.nom, c.email, c.telephone, c.localite, v_entite, v_responsable,
            left(nullif(concat_ws(E'\n', c.remarques, v_liens), ''), 4000),
            CASE WHEN EXISTS (SELECT 1 FROM opportunite o WHERE o.client_id = c.id)
                 THEN 'en_contact'::"StatutProspect" ELSE 'nouveau'::"StatutProspect" END,
            c.numero_groupe, c.cree_par_id, c.created_at, now(), greatest(c.updated_at, c.created_at))
    ON CONFLICT (numero_reserve) DO UPDATE SET numero_reserve = EXCLUDED.numero_reserve
    RETURNING id INTO v_id;

    UPDATE opportunite SET prospect_id = v_id, client_id = NULL WHERE client_id = c.id;
    DELETE FROM client WHERE id = c.id;
    n := n + 1;
  END LOOP;
  RETURN n;
END;
$$;

SELECT app_reprendre_prospects();

-- 8. nLPD : effacement d'un prospect et purge à 24 mois (plan § 9, L5-7) ---
-- Supprime le prospect et ses opportunités, puis remplace leur contenu dans le
-- journal par son empreinte (comme pour un client). `nlpd.effacer` ou acteur interne.
CREATE OR REPLACE FUNCTION app_effacer_prospect(p_prospect_id text) RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_ids text[];
  v_lignes integer;
BEGIN
  IF NOT (app_est_interne() OR app_a_permission('nlpd.effacer')) THEN
    RAISE EXCEPTION 'Effacement refusé : permission nlpd.effacer requise.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT array_agg(o.id) INTO v_ids FROM opportunite o WHERE o.prospect_id = p_prospect_id;
  DELETE FROM prospect WHERE id = p_prospect_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Prospect introuvable.';
  END IF;
  UPDATE journal_audit
     SET avant = CASE WHEN avant IS NULL OR avant ? 'empreinte' THEN avant
                      ELSE jsonb_build_object('empreinte', encode(sha256(convert_to(avant::text, 'UTF8')), 'hex')) END,
         apres = CASE WHEN apres IS NULL OR apres ? 'empreinte' THEN apres
                      ELSE jsonb_build_object('empreinte', encode(sha256(convert_to(apres::text, 'UTF8')), 'hex')) END
   WHERE ((ressource = 'prospect' AND ressource_id = p_prospect_id)
          OR (ressource = 'opportunite' AND ressource_id = ANY (coalesce(v_ids, '{}'))))
     AND ((avant IS NOT NULL AND NOT avant ? 'empreinte') OR (apres IS NOT NULL AND NOT apres ? 'empreinte'));
  GET DIAGNOSTICS v_lignes = ROW_COUNT;
  RETURN v_lignes;
END;
$$;

-- Prospects non convertis sans activité depuis 24 mois : effacés (tâche quotidienne).
CREATE OR REPLACE FUNCTION app_purger_prospects() RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_id text;
  n integer := 0;
BEGIN
  IF NOT app_est_interne() THEN
    RAISE EXCEPTION 'Purge réservée à la tâche de conservation.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  FOR v_id IN
    SELECT p.id FROM prospect p
    WHERE p.statut <> 'converti' AND p.derniere_activite_le < now() - interval '24 months'
    ORDER BY p.derniere_activite_le
  LOOP
    PERFORM app_effacer_prospect(v_id);
    n := n + 1;
  END LOOP;
  RETURN n;
END;
$$;
