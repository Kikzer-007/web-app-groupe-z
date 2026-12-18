-- ===========================================================================
-- FMS lot 2, étape 2.0 : permissions d'export CSV et Excel
-- (docs/plans/fms-lot-2.md § 4 et § 7). Catalogue (npm run acces:catalogue-sql)
-- et rôles de départ. Chaque export est journalisé par la web-app.
-- ===========================================================================

INSERT INTO "permission" ("code", "module", "action", "libelle", "sensible", "attribuable_individuellement", "reservee_super_admin") VALUES
  ('client.exporter', 'clients', 'exporter', 'Exporter la liste des clients (CSV, Excel)', false, true, false),
  ('tache.exporter', 'historique_taches', 'exporter', 'Exporter les tâches (CSV, Excel)', false, true, false),
  ('opportunite.exporter', 'pipeline', 'exporter', 'Exporter le pipeline (CSV, Excel)', false, true, false),
  ('echeance.exporter', 'echeances_pieces', 'exporter', 'Exporter les échéances (CSV, Excel)', false, true, false),
  ('audit.exporter', 'journal', 'exporter', 'Exporter le journal d''audit (CSV, Excel)', false, true, false),
  ('collaborateur.exporter', 'collaborateurs', 'exporter', 'Exporter l''annuaire et la matrice des compétences (CSV, Excel)', false, true, false)
ON CONFLICT ("code") DO NOTHING;

-- Rôles métier : leurs listes de travail (tâches, échéances, pipeline).
-- Back-office et direction : la liste des clients. Direction : l'annuaire.
-- Direction et administrateur : le journal d'audit.
INSERT INTO "role_permission" ("id", "role_id", "permission")
SELECT gen_random_uuid()::text, r."id", v."permission"
FROM (VALUES
  ('courtier', 'tache.exporter'), ('courtier', 'echeance.exporter'), ('courtier', 'opportunite.exporter'),
  ('fiduciaire', 'tache.exporter'), ('fiduciaire', 'echeance.exporter'), ('fiduciaire', 'opportunite.exporter'),
  ('informaticien', 'tache.exporter'), ('informaticien', 'echeance.exporter'), ('informaticien', 'opportunite.exporter'),
  ('back_office', 'tache.exporter'), ('back_office', 'echeance.exporter'), ('back_office', 'opportunite.exporter'),
  ('back_office', 'client.exporter'),
  ('direction', 'tache.exporter'), ('direction', 'echeance.exporter'), ('direction', 'opportunite.exporter'),
  ('direction', 'client.exporter'), ('direction', 'collaborateur.exporter'), ('direction', 'audit.exporter'),
  ('administrateur', 'audit.exporter')
) AS v("role", "permission")
JOIN "role" r ON r."code" = v."role"
ON CONFLICT DO NOTHING;
