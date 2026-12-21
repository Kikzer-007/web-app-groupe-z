

-- AlterTable
ALTER TABLE "entite" ADD COLUMN     "canton" TEXT;

-- CreateTable
CREATE TABLE "jour_ferie" (
    "id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "libelle" TEXT NOT NULL,
    "canton" TEXT,
    "modifie_par_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "jour_ferie_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "seuil_charge" (
    "code" TEXT NOT NULL,
    "pourcent" INTEGER NOT NULL,
    "modifie_par_id" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "seuil_charge_pkey" PRIMARY KEY ("code")
);

-- CreateIndex
CREATE INDEX "jour_ferie_date_idx" ON "jour_ferie"("date");

-- AddForeignKey
ALTER TABLE "entite" ADD CONSTRAINT "entite_canton_fkey" FOREIGN KEY ("canton") REFERENCES "canton"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "jour_ferie" ADD CONSTRAINT "jour_ferie_canton_fkey" FOREIGN KEY ("canton") REFERENCES "canton"("code") ON DELETE RESTRICT ON UPDATE CASCADE;



-- =============================================================================
-- FMS lot 4, étape 4.0 : module Cockpit, jours fériés, seuils de charge,
-- capacité (docs/plans/fms-lot-4.md § 4, § 5.1 à § 5.3 ; L4-1 à L4-5).
-- =============================================================================

-- 1. Module et permissions ---------------------------------------------------------------

INSERT INTO "module" ("code", "libelle", "description", "ordre", "systeme") VALUES
  ('cockpit', 'Cockpit', 'Indicateurs, capacité et taux d''occupation, aide à l''affectation', 5, false)
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "permission" ("code", "module", "action", "libelle", "sensible", "attribuable_individuellement", "reservee_super_admin") VALUES
  ('cockpit.consulter', 'cockpit', 'consulter', 'Voir le cockpit des entités du périmètre', true, true, false),
  ('cockpit.parametrer', 'cockpit', 'modifier', 'Régler les seuils de charge et la cible du taux productif', false, true, false),
  ('capacite.consulter', 'cockpit', 'consulter', 'Voir la capacité et l''occupation des collaborateurs du périmètre', true, true, false),
  ('capacite.exporter', 'cockpit', 'exporter', 'Exporter la capacité (CSV, Excel)', true, true, false),
  ('jour_ferie.gerer', 'cockpit', 'modifier', 'Tenir les jours fériés', false, true, false)
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "role_permission" ("id", "role_id", "permission")
SELECT gen_random_uuid()::text, r."id", v."permission"
FROM (VALUES
  ('direction', 'cockpit.consulter'), ('direction', 'cockpit.parametrer'),
  ('direction', 'capacite.consulter'), ('direction', 'capacite.exporter'),
  ('direction', 'jour_ferie.gerer'), ('administrateur', 'jour_ferie.gerer')
) AS v("role", "permission")
JOIN "role" r ON r."code" = v."role"
ON CONFLICT DO NOTHING;

-- 2. Canton de travail des entités (L4-1 : Vaud pour les trois) ------------------------

UPDATE "entite" SET "canton" = 'VD'
WHERE "canton" IS NULL AND EXISTS (SELECT 1 FROM "canton" WHERE "code" = 'VD');

-- 3. Jours fériés -----------------------------------------------------------------------

-- Un seul jour férié par date et canton (un seul jour fédéral par date).
CREATE UNIQUE INDEX jour_ferie_date_canton ON "jour_ferie" (date, canton) NULLS NOT DISTINCT;
ALTER TABLE "jour_ferie"
  ADD CONSTRAINT jour_ferie_libelle CHECK (length(btrim(libelle)) BETWEEN 1 AND 120),
  ADD CONSTRAINT jour_ferie_annee CHECK (date BETWEEN DATE '2000-01-01' AND DATE '2100-12-31');

CREATE FUNCTION app_jour_ferie_controle() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  NEW.libelle := btrim(NEW.libelle);
  IF NOT app_est_interne() THEN
    NEW.modifie_par_id := nullif(app_utilisateur_id(), '');
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER jour_ferie_controle BEFORE INSERT OR UPDATE ON "jour_ferie"
  FOR EACH ROW EXECUTE FUNCTION app_jour_ferie_controle();

-- Référentiel public : tout utilisateur connecté le lit ; jour_ferie.gerer l'écrit.
ALTER TABLE "jour_ferie" ENABLE ROW LEVEL SECURITY;
CREATE POLICY jour_ferie_lecture ON "jour_ferie" FOR SELECT USING (app_contexte_present());
CREATE POLICY jour_ferie_ecriture ON "jour_ferie" FOR ALL
  USING (app_est_interne() OR (app_a_permission('jour_ferie.gerer') AND app_module_ouvert('cockpit')))
  WITH CHECK (app_est_interne() OR (app_a_permission('jour_ferie.gerer') AND app_module_ouvert('cockpit')));
CREATE TRIGGER audit_jour_ferie AFTER INSERT OR UPDATE OR DELETE ON "jour_ferie"
  FOR EACH ROW EXECUTE FUNCTION audit_modification();

-- 4. Seuils de charge (L4-2, L4-5) -------------------------------------------------------

ALTER TABLE "seuil_charge"
  ADD CONSTRAINT seuil_charge_code CHECK (code IN ('surcharge', 'sous_occupation', 'cible_productif')),
  ADD CONSTRAINT seuil_charge_pourcent CHECK (pourcent BETWEEN 1 AND 500);

INSERT INTO "seuil_charge" ("code", "pourcent", "updated_at") VALUES
  ('surcharge', 110, now()), ('sous_occupation', 60, now()), ('cible_productif', 75, now())
ON CONFLICT ("code") DO NOTHING;

-- La sous-occupation reste sous la surcharge ; l'auteur est posé par la base.
CREATE FUNCTION app_seuil_charge_controle() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_sous int;
  v_sur int;
BEGIN
  SELECT CASE WHEN NEW.code = 'sous_occupation' THEN NEW.pourcent ELSE pourcent END
    INTO v_sous FROM seuil_charge WHERE code = 'sous_occupation';
  SELECT CASE WHEN NEW.code = 'surcharge' THEN NEW.pourcent ELSE pourcent END
    INTO v_sur FROM seuil_charge WHERE code = 'surcharge';
  IF v_sous IS NOT NULL AND v_sur IS NOT NULL AND v_sous >= v_sur THEN
    RAISE EXCEPTION 'La sous-occupation doit rester sous la surcharge.' USING ERRCODE = 'check_violation';
  END IF;
  IF NOT app_est_interne() THEN
    NEW.modifie_par_id := nullif(app_utilisateur_id(), '');
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER seuil_charge_controle BEFORE UPDATE ON "seuil_charge"
  FOR EACH ROW EXECUTE FUNCTION app_seuil_charge_controle();

ALTER TABLE "seuil_charge" ENABLE ROW LEVEL SECURITY;
CREATE POLICY seuil_charge_lecture ON "seuil_charge" FOR SELECT USING (app_contexte_present());
CREATE POLICY seuil_charge_modification ON "seuil_charge" FOR UPDATE
  USING (app_est_interne() OR (app_a_permission('cockpit.parametrer') AND app_module_ouvert('cockpit')))
  WITH CHECK (app_est_interne() OR (app_a_permission('cockpit.parametrer') AND app_module_ouvert('cockpit')));
CREATE POLICY seuil_charge_interne ON "seuil_charge" FOR ALL
  USING (app_est_interne()) WITH CHECK (app_est_interne());
CREATE TRIGGER audit_seuil_charge AFTER INSERT OR UPDATE OR DELETE ON "seuil_charge"
  FOR EACH ROW EXECUTE FUNCTION audit_modification();

-- 5. Capacité (§ 5.2) ---------------------------------------------------------------------

-- Index pour la charge prévue : tâches ouvertes d'une personne par échéance.
CREATE INDEX IF NOT EXISTS tache_responsable_echeance ON "tache" (responsable_id, echeance);

-- Voir la capacité de quelqu'un : soi-même ; le responsable de son équipe
-- (L0-5) ; capacite.consulter dans le périmètre des collaborateurs. Module
-- Cockpit ouvert, sauf contexte interne.
CREATE FUNCTION app_capacite_visible(p_utilisateur_id text) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT app_est_interne() OR (
      app_contexte_present() AND app_module_ouvert('cockpit') AND (
        p_utilisateur_id = app_utilisateur_id()
        OR app_responsable_de(p_utilisateur_id)
        OR (app_a_permission('capacite.consulter') AND app_collaborateur_dans_perimetre(p_utilisateur_id))
      )
    )
  $$;

-- Par personne et par semaine (lundi), en minutes :
--   capacité = heures hebdomadaires du contrat (déjà au taux d'activité ; à
--   défaut 42 h × taux) ÷ 5, chaque jour ouvré sous contrat, hors jours
--   fériés (fédéraux ou du canton d'une entité de la personne), moins les
--   absences au prorata de leur taux (jamais le type) ;
--   heures saisies (refusées exclues), clients ou interne, validées ou non ;
--   charge prévue = temps prévu des tâches ouvertes dont l'échéance tombe
--   dans la semaine ; tâches ouvertes sans temps prévu, comptées à part.
CREATE FUNCTION app_capacite(p_utilisateurs text[], p_du date, p_au date)
RETURNS TABLE (
  utilisateur_id text,
  semaine date,
  capacite_minutes bigint,
  feries_minutes bigint,
  absences_minutes bigint,
  clients_valides bigint,
  clients_autres bigint,
  interne_valides bigint,
  interne_autres bigint,
  prevues_minutes bigint,
  taches_sans_prevision bigint
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH personnes AS (
    SELECT u.id
    FROM utilisateur u
    WHERE u.id = ANY (p_utilisateurs) AND app_capacite_visible(u.id)
  ),
  jours AS (
    SELECT d::date AS jour
    FROM generate_series(p_du, p_au, interval '1 day') d
    WHERE extract(isodow FROM d) < 6
  ),
  base AS (
    SELECT
      p.id AS utilisateur_id,
      j.jour,
      coalesce(
        (SELECT round(coalesce(ct.heures_hebdo, 42 * ct.taux_activite / 100.0) * 60 / 5)
         FROM collaborateur c JOIN collaborateur_contrat ct ON ct.collaborateur_id = c.id
         WHERE c.utilisateur_id = p.id AND ct.date_entree <= j.jour
           AND (ct.date_sortie IS NULL OR ct.date_sortie >= j.jour)
         ORDER BY ct.date_entree DESC LIMIT 1),
        0
      ) AS theorique,
      EXISTS (
        SELECT 1 FROM jour_ferie f
        WHERE f.date = j.jour AND (
          f.canton IS NULL OR f.canton IN (
            SELECT e.canton FROM entite e
            WHERE e.canton IS NOT NULL AND e.id IN (
              SELECT re.entite_id FROM utilisateur_role ur
                JOIN role r ON r.id = ur.role_id AND r.actif
                JOIN role_entite re ON re.role_id = ur.role_id
              WHERE ur.utilisateur_id = p.id
              UNION
              SELECT ue.entite_id FROM utilisateur_entite ue WHERE ue.utilisateur_id = p.id
            )
          )
        )
      ) AS ferie,
      least(100, coalesce((
        SELECT sum(a.taux) FROM collaborateur c JOIN absence a ON a.collaborateur_id = c.id
        WHERE c.utilisateur_id = p.id AND j.jour BETWEEN a.du AND a.au
      ), 0)) AS absence_taux
    FROM personnes p CROSS JOIN jours j
  ),
  capacite AS (
    SELECT
      b.utilisateur_id,
      date_trunc('week', b.jour)::date AS semaine,
      sum(CASE WHEN b.ferie THEN 0 ELSE round(b.theorique * (100 - b.absence_taux) / 100.0) END)::bigint AS capacite_minutes,
      sum(CASE WHEN b.ferie THEN b.theorique ELSE 0 END)::bigint AS feries_minutes,
      sum(CASE WHEN b.ferie THEN 0 ELSE round(b.theorique * b.absence_taux / 100.0) END)::bigint AS absences_minutes
    FROM base b
    GROUP BY 1, 2
  ),
  saisies AS (
    SELECT
      s.utilisateur_id,
      date_trunc('week', s.date)::date AS semaine,
      sum(s.minutes) FILTER (WHERE (s.client_id IS NOT NULL OR s.mandat_id IS NOT NULL OR s.client_efface) AND s.statut = 'valide') AS clients_valides,
      sum(s.minutes) FILTER (WHERE (s.client_id IS NOT NULL OR s.mandat_id IS NOT NULL OR s.client_efface) AND s.statut <> 'valide') AS clients_autres,
      sum(s.minutes) FILTER (WHERE s.client_id IS NULL AND s.mandat_id IS NULL AND NOT s.client_efface AND s.statut = 'valide') AS interne_valides,
      sum(s.minutes) FILTER (WHERE s.client_id IS NULL AND s.mandat_id IS NULL AND NOT s.client_efface AND s.statut <> 'valide') AS interne_autres
    FROM saisie_temps s
    WHERE s.utilisateur_id IN (SELECT id FROM personnes)
      AND s.date BETWEEN p_du AND p_au AND s.statut <> 'refuse'
    GROUP BY 1, 2
  ),
  prevues AS (
    SELECT
      t.responsable_id AS utilisateur_id,
      date_trunc('week', t.echeance)::date AS semaine,
      sum(t.duree_prevue_minutes) AS prevues_minutes,
      count(*) FILTER (WHERE t.duree_prevue_minutes IS NULL) AS taches_sans_prevision
    FROM tache t
    WHERE t.responsable_id IN (SELECT id FROM personnes)
      AND t.echeance BETWEEN p_du AND p_au
      AND t.statut IN ('a_faire', 'en_cours', 'en_attente', 'attente_client')
    GROUP BY 1, 2
  )
  SELECT
    c.utilisateur_id,
    c.semaine,
    c.capacite_minutes,
    c.feries_minutes,
    c.absences_minutes,
    coalesce(s.clients_valides, 0)::bigint,
    coalesce(s.clients_autres, 0)::bigint,
    coalesce(s.interne_valides, 0)::bigint,
    coalesce(s.interne_autres, 0)::bigint,
    coalesce(p.prevues_minutes, 0)::bigint,
    coalesce(p.taches_sans_prevision, 0)::bigint
  FROM capacite c
  LEFT JOIN saisies s ON s.utilisateur_id = c.utilisateur_id AND s.semaine = c.semaine
  LEFT JOIN prevues p ON p.utilisateur_id = c.utilisateur_id AND p.semaine = c.semaine
  ORDER BY c.utilisateur_id, c.semaine
$$;
