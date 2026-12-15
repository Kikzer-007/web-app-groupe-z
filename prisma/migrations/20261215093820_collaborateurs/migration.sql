-- CreateEnum
CREATE TYPE "StatutCollaborateur" AS ENUM ('actif', 'absent_longue_duree', 'sorti');

-- CreateEnum
CREATE TYPE "TypeAbsence" AS ENUM ('vacances', 'formation', 'service', 'maladie', 'autre');

-- CreateTable
CREATE TABLE "collaborateur" (
    "id" TEXT NOT NULL,
    "utilisateur_id" TEXT NOT NULL,
    "fonction" TEXT,
    "equipe_id" TEXT,
    "superieur_id" TEXT,
    "statut" "StatutCollaborateur" NOT NULL DEFAULT 'actif',
    "modifie_par_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "collaborateur_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "collaborateur_contrat" (
    "id" TEXT NOT NULL,
    "collaborateur_id" TEXT NOT NULL,
    "date_entree" DATE NOT NULL,
    "date_sortie" DATE,
    "taux_activite" INTEGER NOT NULL,
    "heures_hebdo" DECIMAL(4,1),
    "saisi_par_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "collaborateur_contrat_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cout_horaire" (
    "id" TEXT NOT NULL,
    "collaborateur_id" TEXT NOT NULL,
    "valeur" DECIMAL(8,2) NOT NULL,
    "valable_du" DATE NOT NULL,
    "valable_au" DATE,
    "motif" TEXT NOT NULL,
    "saisi_par_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cout_horaire_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "competence" (
    "id" TEXT NOT NULL,
    "collaborateur_id" TEXT NOT NULL,
    "prestation_id" TEXT NOT NULL,
    "niveau_id" TEXT NOT NULL,
    "evalue_par_id" TEXT,
    "evalue_le" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "competence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "absence" (
    "id" TEXT NOT NULL,
    "collaborateur_id" TEXT NOT NULL,
    "du" DATE NOT NULL,
    "au" DATE NOT NULL,
    "taux" INTEGER NOT NULL DEFAULT 100,
    "type" "TypeAbsence" NOT NULL,
    "saisie_par_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "absence_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "collaborateur_utilisateur_id_key" ON "collaborateur"("utilisateur_id");

-- CreateIndex
CREATE INDEX "collaborateur_equipe_id_idx" ON "collaborateur"("equipe_id");

-- CreateIndex
CREATE INDEX "collaborateur_superieur_id_idx" ON "collaborateur"("superieur_id");

-- CreateIndex
CREATE INDEX "collaborateur_contrat_collaborateur_id_date_entree_idx" ON "collaborateur_contrat"("collaborateur_id", "date_entree");

-- CreateIndex
CREATE INDEX "cout_horaire_collaborateur_id_valable_du_idx" ON "cout_horaire"("collaborateur_id", "valable_du");

-- CreateIndex
CREATE INDEX "competence_prestation_id_idx" ON "competence"("prestation_id");

-- CreateIndex
CREATE UNIQUE INDEX "competence_collaborateur_id_prestation_id_key" ON "competence"("collaborateur_id", "prestation_id");

-- CreateIndex
CREATE INDEX "absence_collaborateur_id_du_idx" ON "absence"("collaborateur_id", "du");

-- CreateIndex
CREATE INDEX "absence_du_au_idx" ON "absence"("du", "au");

-- AddForeignKey
ALTER TABLE "collaborateur" ADD CONSTRAINT "collaborateur_utilisateur_id_fkey" FOREIGN KEY ("utilisateur_id") REFERENCES "utilisateur"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "collaborateur" ADD CONSTRAINT "collaborateur_equipe_id_fkey" FOREIGN KEY ("equipe_id") REFERENCES "equipe"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "collaborateur" ADD CONSTRAINT "collaborateur_superieur_id_fkey" FOREIGN KEY ("superieur_id") REFERENCES "utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "collaborateur" ADD CONSTRAINT "collaborateur_modifie_par_id_fkey" FOREIGN KEY ("modifie_par_id") REFERENCES "utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "collaborateur_contrat" ADD CONSTRAINT "collaborateur_contrat_collaborateur_id_fkey" FOREIGN KEY ("collaborateur_id") REFERENCES "collaborateur"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "collaborateur_contrat" ADD CONSTRAINT "collaborateur_contrat_saisi_par_id_fkey" FOREIGN KEY ("saisi_par_id") REFERENCES "utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cout_horaire" ADD CONSTRAINT "cout_horaire_collaborateur_id_fkey" FOREIGN KEY ("collaborateur_id") REFERENCES "collaborateur"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cout_horaire" ADD CONSTRAINT "cout_horaire_saisi_par_id_fkey" FOREIGN KEY ("saisi_par_id") REFERENCES "utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competence" ADD CONSTRAINT "competence_collaborateur_id_fkey" FOREIGN KEY ("collaborateur_id") REFERENCES "collaborateur"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competence" ADD CONSTRAINT "competence_prestation_id_fkey" FOREIGN KEY ("prestation_id") REFERENCES "prestation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competence" ADD CONSTRAINT "competence_niveau_id_fkey" FOREIGN KEY ("niveau_id") REFERENCES "niveau_competence"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competence" ADD CONSTRAINT "competence_evalue_par_id_fkey" FOREIGN KEY ("evalue_par_id") REFERENCES "utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "absence" ADD CONSTRAINT "absence_collaborateur_id_fkey" FOREIGN KEY ("collaborateur_id") REFERENCES "collaborateur"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "absence" ADD CONSTRAINT "absence_saisie_par_id_fkey" FOREIGN KEY ("saisie_par_id") REFERENCES "utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ===========================================================================
-- FMS lot 0, étape 0.7 : collaborateurs (écrit à la main).
-- ===========================================================================

-- 1. Catalogue (npm run acces:catalogue-sql) et rôles de départ --------------

INSERT INTO "module" ("code", "libelle", "description", "ordre", "systeme") VALUES
  ('collaborateurs', 'Collaborateurs', 'Annuaire, fiche collaborateur, compétences, absences, données RH et coût horaire', 160, false)
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "permission" ("code", "module", "action", "libelle", "sensible", "attribuable_individuellement", "reservee_super_admin") VALUES
  ('collaborateur.consulter', 'collaborateurs', 'consulter', 'Consulter l''annuaire et les fiches collaborateurs', false, true, false),
  ('collaborateur.modifier', 'collaborateurs', 'modifier', 'Modifier les fiches collaborateurs (fonction, équipe, supérieur, statut)', false, true, false),
  ('collaborateur.rh.consulter', 'collaborateurs', 'consulter', 'Consulter les données RH (contrat, taux d''activité, motif des absences)', true, true, false),
  ('collaborateur.rh.modifier', 'collaborateurs', 'modifier', 'Modifier les données RH (contrat, absences)', true, true, false),
  ('cout_horaire.consulter', 'collaborateurs', 'consulter', 'Consulter les coûts horaires', true, true, false),
  ('cout_horaire.modifier', 'collaborateurs', 'modifier', 'Modifier les coûts horaires', true, true, false),
  ('competence.consulter', 'collaborateurs', 'consulter', 'Consulter les compétences', false, true, false),
  ('competence.modifier', 'collaborateurs', 'modifier', 'Évaluer les compétences', false, true, false)
ON CONFLICT ("code") DO NOTHING;

-- Annuaire et compétences pour tous les rôles de départ ; le reste à la
-- direction (L0-4, 15.12.2026).
INSERT INTO "role_permission" ("id", "role_id", "permission")
SELECT gen_random_uuid()::text, r."id", v."permission"
FROM (VALUES
  ('courtier', 'collaborateur.consulter'), ('courtier', 'competence.consulter'),
  ('fiduciaire', 'collaborateur.consulter'), ('fiduciaire', 'competence.consulter'),
  ('informaticien', 'collaborateur.consulter'), ('informaticien', 'competence.consulter'),
  ('back_office', 'collaborateur.consulter'), ('back_office', 'competence.consulter'),
  ('administrateur', 'collaborateur.consulter'), ('administrateur', 'competence.consulter'),
  ('direction', 'collaborateur.consulter'), ('direction', 'competence.consulter'),
  ('direction', 'collaborateur.modifier'), ('direction', 'collaborateur.rh.consulter'),
  ('direction', 'collaborateur.rh.modifier'), ('direction', 'cout_horaire.consulter'),
  ('direction', 'cout_horaire.modifier'), ('direction', 'competence.modifier')
) AS v("role", "permission")
JOIN "role" r ON r."code" = v."role"
ON CONFLICT DO NOTHING;

-- Périmètres admis sur le module, et « tout » pour la direction et l'administrateur
-- (ils voyaient déjà tous les collaborateurs).
ALTER TABLE "role_perimetre" DROP CONSTRAINT role_perimetre_applicable;
ALTER TABLE "role_perimetre" ADD CONSTRAINT role_perimetre_applicable CHECK (
  (module = 'clients' AND perimetre IN ('entite', 'clients_attribues', 'propre'))
  OR (module = 'administration' AND perimetre IN ('tout', 'entite'))
  OR (module = 'collaborateurs' AND perimetre IN ('tout', 'entite', 'equipe', 'propre'))
);
ALTER TABLE "utilisateur_perimetre" DROP CONSTRAINT utilisateur_perimetre_applicable;
ALTER TABLE "utilisateur_perimetre" ADD CONSTRAINT utilisateur_perimetre_applicable CHECK (
  (module = 'clients' AND perimetre IN ('entite', 'clients_attribues', 'propre'))
  OR (module = 'administration' AND perimetre IN ('tout', 'entite'))
  OR (module = 'collaborateurs' AND perimetre IN ('tout', 'entite', 'equipe', 'propre'))
);
INSERT INTO "role_perimetre" ("id", "role_id", "module", "perimetre")
SELECT gen_random_uuid()::text, r."id", 'collaborateurs', 'tout'
FROM "role" r WHERE r."code" IN ('direction', 'administrateur')
ON CONFLICT DO NOTHING;

-- 2. Garde-fous ---------------------------------------------------------------

ALTER TABLE "collaborateur" ADD CONSTRAINT collaborateur_pas_son_superieur
  CHECK ("superieur_id" IS NULL OR "superieur_id" <> "utilisateur_id");
ALTER TABLE "collaborateur_contrat" ADD CONSTRAINT contrat_taux CHECK ("taux_activite" BETWEEN 1 AND 100);
ALTER TABLE "collaborateur_contrat" ADD CONSTRAINT contrat_heures CHECK ("heures_hebdo" IS NULL OR "heures_hebdo" BETWEEN 0 AND 60);
ALTER TABLE "collaborateur_contrat" ADD CONSTRAINT contrat_dates CHECK ("date_sortie" IS NULL OR "date_sortie" >= "date_entree");
ALTER TABLE "cout_horaire" ADD CONSTRAINT cout_horaire_positif CHECK ("valeur" >= 0);
ALTER TABLE "cout_horaire" ADD CONSTRAINT cout_horaire_dates CHECK ("valable_au" IS NULL OR "valable_au" >= "valable_du");
ALTER TABLE "cout_horaire" ADD CONSTRAINT cout_horaire_motif CHECK (length(trim("motif")) >= 3);
ALTER TABLE "absence" ADD CONSTRAINT absence_dates CHECK ("au" >= "du");
ALTER TABLE "absence" ADD CONSTRAINT absence_taux CHECK ("taux" BETWEEN 1 AND 100);

-- 3. Une fiche par utilisateur, existant ou à venir -------------------------

INSERT INTO "collaborateur" ("id", "utilisateur_id", "updated_at")
SELECT gen_random_uuid()::text, u."id", CURRENT_TIMESTAMP FROM "utilisateur" u
ON CONFLICT DO NOTHING;

CREATE FUNCTION app_creer_fiche_collaborateur() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO collaborateur (id, utilisateur_id, updated_at)
  VALUES (gen_random_uuid()::text, NEW.id, CURRENT_TIMESTAMP)
  ON CONFLICT (utilisateur_id) DO NOTHING;
  RETURN NEW;
END
$$;
CREATE TRIGGER utilisateur_fiche_collaborateur AFTER INSERT ON "utilisateur"
  FOR EACH ROW EXECUTE FUNCTION app_creer_fiche_collaborateur();

-- 4. Équipes et visibilité ----------------------------------------------------

-- Équipes de l'utilisateur courant : la sienne et celles qu'il dirige.
CREATE FUNCTION app_mes_equipes() RETURNS text[]
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT coalesce(array_agg(DISTINCT x), '{}'::text[]) FROM (
      SELECT c.equipe_id AS x FROM collaborateur c
        WHERE c.utilisateur_id = app_utilisateur_id() AND c.equipe_id IS NOT NULL
      UNION
      SELECT e.id FROM equipe e WHERE e.responsable_id = app_utilisateur_id() AND e.actif
    ) t
  $$;

-- Le collaborateur est-il dans une de mes équipes ?
CREATE FUNCTION app_dans_mes_equipes(p_utilisateur_id text) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT EXISTS (
      SELECT 1 FROM collaborateur c
      WHERE c.utilisateur_id = p_utilisateur_id AND c.equipe_id = ANY (app_mes_equipes())
    )
  $$;

-- L'utilisateur courant dirige-t-il l'équipe du collaborateur (L0-5) ?
CREATE FUNCTION app_responsable_de(p_utilisateur_id text) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT EXISTS (
      SELECT 1 FROM collaborateur c JOIN equipe e ON e.id = c.equipe_id AND e.actif
      WHERE c.utilisateur_id = p_utilisateur_id AND e.responsable_id = app_utilisateur_id()
        AND p_utilisateur_id <> app_utilisateur_id()
    )
  $$;

CREATE FUNCTION app_utilisateur_du_collaborateur(p_collaborateur_id text) RETURNS text
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT c.utilisateur_id FROM collaborateur c WHERE c.id = p_collaborateur_id
  $$;

-- Périmètre « équipe » : le propriétaire est dans une de mes équipes.
CREATE OR REPLACE FUNCTION app_dans_perimetre(
  p_module text, p_entite_id text, p_client_id text, p_proprietaire_id text
) RETURNS boolean
  LANGUAGE sql STABLE AS $$
    SELECT app_est_interne() OR CASE app_perimetre(p_module)
      WHEN 'tout' THEN true
      WHEN 'entite' THEN p_entite_id IS NULL OR app_entite_autorisee(p_entite_id)
      WHEN 'equipe' THEN p_proprietaire_id IS NOT NULL
        AND (p_proprietaire_id = app_utilisateur_id() OR app_dans_mes_equipes(p_proprietaire_id))
      WHEN 'clients_attribues' THEN p_client_id IS NOT NULL AND app_affecte_au_client(p_client_id)
      WHEN 'propre' THEN p_proprietaire_id IS NOT NULL AND p_proprietaire_id = app_utilisateur_id()
      ELSE false
    END
  $$;

-- Un collaborateur est-il dans le périmètre « collaborateurs » de l'utilisateur ?
-- Lui-même toujours ; sinon selon le périmètre : tout, collègues d'entité,
-- membres de ses équipes, personne.
CREATE FUNCTION app_collaborateur_dans_perimetre(p_utilisateur_id text) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT app_est_interne() OR p_utilisateur_id = app_utilisateur_id() OR CASE app_perimetre('collaborateurs')
      WHEN 'tout' THEN true
      WHEN 'entite' THEN app_partage_entite_avec(p_utilisateur_id)
      WHEN 'equipe' THEN app_dans_mes_equipes(p_utilisateur_id)
      ELSE false
    END
  $$;

-- Visible dans l'annuaire : permission et périmètre.
CREATE FUNCTION app_collaborateur_visible(p_utilisateur_id text) RETURNS boolean
  LANGUAGE sql STABLE AS $$
    SELECT app_contexte_present() AND (
      app_est_interne() OR p_utilisateur_id = app_utilisateur_id()
      OR (app_a_permission('collaborateur.consulter') AND app_collaborateur_dans_perimetre(p_utilisateur_id))
    )
  $$;

-- L'annuaire ouvert à tout le groupe (périmètre « tout ») montre aussi les
-- noms ; le périmètre « équipe » montre les membres de ses équipes.
ALTER POLICY utilisateur_lecture ON "utilisateur" USING (
  app_contexte_present() AND (
    app_est_interne() OR app_est_administrateur() OR app_perimetre('administration') = 'tout'
    OR id = app_utilisateur_id()
    OR app_partage_entite_avec(id)
    OR (app_a_permission('collaborateur.consulter') AND app_perimetre('collaborateurs') = 'tout')
    OR app_dans_mes_equipes(id)
  )
);

-- 5. Politiques -----------------------------------------------------------------

ALTER TABLE "collaborateur" ENABLE ROW LEVEL SECURITY;
CREATE POLICY collaborateur_lecture ON "collaborateur" FOR SELECT
  USING (app_collaborateur_visible(utilisateur_id));
CREATE POLICY collaborateur_ecriture ON "collaborateur" FOR UPDATE
  USING (app_est_interne() OR (app_a_permission('collaborateur.modifier') AND app_collaborateur_dans_perimetre(utilisateur_id)))
  WITH CHECK (app_est_interne() OR (app_a_permission('collaborateur.modifier') AND app_collaborateur_dans_perimetre(utilisateur_id)));

-- Contrat : RH dans le périmètre, l'intéressé, et le responsable de son équipe (L0-5).
ALTER TABLE "collaborateur_contrat" ENABLE ROW LEVEL SECURITY;
CREATE POLICY contrat_lecture ON "collaborateur_contrat" FOR SELECT USING (
  app_contexte_present() AND (
    app_est_interne()
    OR app_utilisateur_du_collaborateur(collaborateur_id) = app_utilisateur_id()
    OR app_responsable_de(app_utilisateur_du_collaborateur(collaborateur_id))
    OR (app_a_permission('collaborateur.rh.consulter')
        AND app_collaborateur_dans_perimetre(app_utilisateur_du_collaborateur(collaborateur_id)))
  )
);
CREATE POLICY contrat_ecriture ON "collaborateur_contrat" FOR ALL
  USING (app_est_interne() OR (app_a_permission('collaborateur.rh.modifier')
    AND app_collaborateur_dans_perimetre(app_utilisateur_du_collaborateur(collaborateur_id))))
  WITH CHECK (app_est_interne() OR (app_a_permission('collaborateur.rh.modifier')
    AND app_collaborateur_dans_perimetre(app_utilisateur_du_collaborateur(collaborateur_id))));

-- Absences, lignes complètes (type compris) : l'intéressé et les RH. Les
-- collègues et le responsable voient « absent » par app_absences_publiques().
ALTER TABLE "absence" ENABLE ROW LEVEL SECURITY;
CREATE POLICY absence_lecture ON "absence" FOR SELECT USING (
  app_contexte_present() AND (
    app_est_interne()
    OR app_utilisateur_du_collaborateur(collaborateur_id) = app_utilisateur_id()
    OR (app_a_permission('collaborateur.rh.consulter')
        AND app_collaborateur_dans_perimetre(app_utilisateur_du_collaborateur(collaborateur_id)))
  )
);
CREATE POLICY absence_ecriture ON "absence" FOR ALL
  USING (app_est_interne() OR (app_a_permission('collaborateur.rh.modifier')
    AND app_collaborateur_dans_perimetre(app_utilisateur_du_collaborateur(collaborateur_id))))
  WITH CHECK (app_est_interne() OR (app_a_permission('collaborateur.rh.modifier')
    AND app_collaborateur_dans_perimetre(app_utilisateur_du_collaborateur(collaborateur_id))));

-- Absences sans leur type, pour les collaborateurs visibles dans l'annuaire.
CREATE FUNCTION app_absences_publiques(p_du date, p_au date)
  RETURNS TABLE (collaborateur_id text, du date, au date, taux int)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT a.collaborateur_id, a.du, a.au, a.taux
    FROM absence a JOIN collaborateur c ON c.id = a.collaborateur_id
    WHERE a.au >= p_du AND a.du <= p_au
      AND (app_collaborateur_visible(c.utilisateur_id) OR app_responsable_de(c.utilisateur_id))
  $$;

-- Coût horaire : la permission seule (aucune exception pour l'intéressé).
ALTER TABLE "cout_horaire" ENABLE ROW LEVEL SECURITY;
CREATE POLICY cout_horaire_lecture ON "cout_horaire" FOR SELECT USING (
  app_contexte_present() AND (
    app_est_interne()
    OR (app_a_permission('cout_horaire.consulter')
        AND app_collaborateur_dans_perimetre(app_utilisateur_du_collaborateur(collaborateur_id)))
  )
);
CREATE POLICY cout_horaire_ecriture ON "cout_horaire" FOR ALL
  USING (app_est_interne() OR (app_a_permission('cout_horaire.modifier')
    AND app_collaborateur_dans_perimetre(app_utilisateur_du_collaborateur(collaborateur_id))))
  WITH CHECK (app_est_interne() OR (app_a_permission('cout_horaire.modifier')
    AND app_collaborateur_dans_perimetre(app_utilisateur_du_collaborateur(collaborateur_id))));

-- Compétences : lecture avec la permission ; évaluation par la permission ou
-- par le responsable de l'équipe du collaborateur.
ALTER TABLE "competence" ENABLE ROW LEVEL SECURITY;
CREATE POLICY competence_lecture ON "competence" FOR SELECT USING (
  app_contexte_present() AND (
    app_est_interne()
    OR app_utilisateur_du_collaborateur(collaborateur_id) = app_utilisateur_id()
    OR app_responsable_de(app_utilisateur_du_collaborateur(collaborateur_id))
    OR (app_a_permission('competence.consulter')
        AND app_collaborateur_visible(app_utilisateur_du_collaborateur(collaborateur_id)))
  )
);
CREATE POLICY competence_ecriture ON "competence" FOR ALL
  USING (app_est_interne()
    OR app_responsable_de(app_utilisateur_du_collaborateur(collaborateur_id))
    OR (app_a_permission('competence.modifier')
        AND app_collaborateur_dans_perimetre(app_utilisateur_du_collaborateur(collaborateur_id))))
  WITH CHECK (app_est_interne()
    OR app_responsable_de(app_utilisateur_du_collaborateur(collaborateur_id))
    OR (app_a_permission('competence.modifier')
        AND app_collaborateur_dans_perimetre(app_utilisateur_du_collaborateur(collaborateur_id))));

-- 6. Journal d'audit automatique ---------------------------------------------

-- audit_modification accepte des colonnes à masquer (arguments du trigger).
CREATE OR REPLACE FUNCTION audit_modification() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_action        "ActionAudit";
  v_avant         jsonb;
  v_apres         jsonb;
  v_ressource_id  text;
  v_client_id     text;
  v_entite_id     text;
  v_acteur_type   text := nullif(app_acteur_type(), '');
  v_utilisateur   text := nullif(app_utilisateur_id(), '');
  v_libelle       text := nullif(current_setting('app.acteur_libelle', true), '');
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_action := 'creation';
    v_apres  := to_jsonb(NEW);
  ELSIF TG_OP = 'UPDATE' THEN
    v_action := 'modification';
    v_avant  := to_jsonb(OLD);
    v_apres  := to_jsonb(NEW);
    IF v_avant = v_apres THEN
      RETURN NULL; -- rien n'a changé, rien à journaliser
    END IF;
  ELSE
    v_action := 'suppression';
    v_avant  := to_jsonb(OLD);
  END IF;

  -- Colonnes sensibles nommées en argument du trigger (coût horaire, type
  -- d'absence…) : le journal garde qui a changé quoi et quand, pas la valeur.
  IF TG_NARGS > 0 THEN
    FOR i IN 0 .. TG_NARGS - 1 LOOP
      IF v_avant ? TG_ARGV[i] THEN
        v_avant := jsonb_set(v_avant, ARRAY[TG_ARGV[i]], to_jsonb('(masqué)'::text));
      END IF;
      IF v_apres ? TG_ARGV[i] THEN
        v_apres := jsonb_set(v_apres, ARRAY[TG_ARGV[i]], to_jsonb('(masqué)'::text));
      END IF;
    END LOOP;
  END IF;

  -- Identifiant de la ligne : colonne id, sinon code (module, permission),
  -- sinon clé composite (role_entite).
  v_ressource_id := coalesce(
    v_apres ->> 'id', v_avant ->> 'id',
    v_apres ->> 'code', v_avant ->> 'code', -- module, permission (clé « code »)
    concat_ws(':', coalesce(v_apres ->> 'role_id', v_avant ->> 'role_id'),
                   coalesce(v_apres ->> 'entite_id', v_avant ->> 'entite_id'))
  );

  -- Client et entité concernés, si la ligne existe encore (clés étrangères).
  v_client_id := coalesce(v_apres ->> 'client_id', v_avant ->> 'client_id',
                          v_apres ->> 'client_source_id', v_avant ->> 'client_source_id',
                          CASE WHEN TG_TABLE_NAME = 'client' THEN v_ressource_id END);
  v_client_id := (SELECT c.id FROM client c WHERE c.id = v_client_id);
  v_entite_id := coalesce(v_apres ->> 'entite_id', v_avant ->> 'entite_id',
                          CASE WHEN TG_TABLE_NAME = 'entite' THEN v_ressource_id END);
  v_entite_id := (SELECT e.id FROM entite e WHERE e.id = v_entite_id);

  -- Si l'utilisateur du contexte n'existe pas (ou plus), on garde son id en libellé.
  IF v_utilisateur IS NOT NULL AND NOT EXISTS (SELECT 1 FROM utilisateur u WHERE u.id = v_utilisateur) THEN
    v_libelle := coalesce(v_libelle, 'utilisateur:' || v_utilisateur);
    v_utilisateur := NULL;
  END IF;

  INSERT INTO journal_audit (
    id, horodatage, acteur_type, utilisateur_id, acteur_libelle, action,
    ressource, ressource_id, client_id, entite_id, avant, apres,
    ip, user_agent, requete_id
  ) VALUES (
    gen_random_uuid()::text,
    now(),
    coalesce(v_acteur_type, 'systeme')::"ActeurType",
    v_utilisateur,
    v_libelle,
    v_action,
    TG_TABLE_NAME,
    v_ressource_id,
    v_client_id,
    v_entite_id,
    v_avant,
    v_apres,
    nullif(current_setting('app.ip', true), ''),
    nullif(current_setting('app.user_agent', true), ''),
    nullif(current_setting('app.requete_id', true), '')
  );
  RETURN NULL;
END
$$;


CREATE TRIGGER audit_collaborateur         AFTER INSERT OR UPDATE OR DELETE ON "collaborateur"         FOR EACH ROW EXECUTE FUNCTION audit_modification();
CREATE TRIGGER audit_collaborateur_contrat AFTER INSERT OR UPDATE OR DELETE ON "collaborateur_contrat" FOR EACH ROW EXECUTE FUNCTION audit_modification('taux_activite', 'heures_hebdo');
CREATE TRIGGER audit_cout_horaire          AFTER INSERT OR UPDATE OR DELETE ON "cout_horaire"          FOR EACH ROW EXECUTE FUNCTION audit_modification('valeur');
CREATE TRIGGER audit_competence            AFTER INSERT OR UPDATE OR DELETE ON "competence"            FOR EACH ROW EXECUTE FUNCTION audit_modification();
CREATE TRIGGER audit_absence               AFTER INSERT OR UPDATE OR DELETE ON "absence"               FOR EACH ROW EXECUTE FUNCTION audit_modification('type');
