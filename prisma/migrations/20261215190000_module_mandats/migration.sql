-- ===========================================================================
-- FMS lot 1, étape 1.1 : module « Mandats » (docs/plans/fms-lot-1.md § 3).
-- Catalogue (npm run acces:catalogue-sql), rôles et périmètres de départ.
-- Les tables du mandat arrivent à l'étape 1.2.
-- ===========================================================================

INSERT INTO "module" ("code", "libelle", "description", "ordre", "systeme") VALUES
  ('mandats', 'Mandats', 'Mandats fiduciaires : prestations, équipe, cycle de vie, portefeuille', 15, false)
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "permission" ("code", "module", "action", "libelle", "sensible", "attribuable_individuellement", "reservee_super_admin") VALUES
  ('mandat.consulter', 'mandats', 'consulter', 'Consulter les mandats et le portefeuille', false, true, false),
  ('mandat.creer', 'mandats', 'creer', 'Créer un mandat', false, true, false),
  ('mandat.modifier', 'mandats', 'modifier', 'Modifier un mandat (prestations, volet, statut) dont on est membre', false, true, false),
  ('mandat.attribuer', 'mandats', 'attribuer', 'Changer l''équipe de tout mandat du périmètre', false, true, false),
  ('mandat.cloturer', 'mandats', 'valider', 'Clôturer tout mandat du périmètre', false, true, false)
ON CONFLICT ("code") DO NOTHING;

-- Fiduciaire : consulter, créer, modifier (en base : seulement les mandats dont
-- il est membre, L1-4) ; back-office : consulter ; direction : tout.
INSERT INTO "role_permission" ("id", "role_id", "permission")
SELECT gen_random_uuid()::text, r."id", v."permission"
FROM (VALUES
  ('fiduciaire', 'mandat.consulter'), ('fiduciaire', 'mandat.creer'), ('fiduciaire', 'mandat.modifier'),
  ('back_office', 'mandat.consulter'),
  ('direction', 'mandat.consulter'), ('direction', 'mandat.creer'), ('direction', 'mandat.modifier'),
  ('direction', 'mandat.attribuer'), ('direction', 'mandat.cloturer')
) AS v("role", "permission")
JOIN "role" r ON r."code" = v."role"
ON CONFLICT DO NOTHING;

-- Périmètres admis sur le module (appliqués par les politiques de l'étape 1.2) ;
-- « tout » pour la direction.
ALTER TABLE "role_perimetre" DROP CONSTRAINT role_perimetre_applicable;
ALTER TABLE "role_perimetre" ADD CONSTRAINT role_perimetre_applicable CHECK (
  (module = 'clients' AND perimetre IN ('entite', 'clients_attribues', 'propre'))
  OR (module = 'administration' AND perimetre IN ('tout', 'entite'))
  OR (module = 'collaborateurs' AND perimetre IN ('tout', 'entite', 'equipe', 'propre'))
  OR (module = 'mandats' AND perimetre IN ('tout', 'entite', 'equipe', 'mandats_attribues'))
);
ALTER TABLE "utilisateur_perimetre" DROP CONSTRAINT utilisateur_perimetre_applicable;
ALTER TABLE "utilisateur_perimetre" ADD CONSTRAINT utilisateur_perimetre_applicable CHECK (
  (module = 'clients' AND perimetre IN ('entite', 'clients_attribues', 'propre'))
  OR (module = 'administration' AND perimetre IN ('tout', 'entite'))
  OR (module = 'collaborateurs' AND perimetre IN ('tout', 'entite', 'equipe', 'propre'))
  OR (module = 'mandats' AND perimetre IN ('tout', 'entite', 'equipe', 'mandats_attribues'))
);
INSERT INTO "role_perimetre" ("id", "role_id", "module", "perimetre")
SELECT gen_random_uuid()::text, r."id", 'mandats', 'tout'
FROM "role" r WHERE r."code" = 'direction'
ON CONFLICT DO NOTHING;
