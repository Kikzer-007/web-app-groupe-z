-- Droits du rôle d'exécution `groupez_app`.
--
-- Le rôle est créé hors migration (docker/init-roles.sql, ou éditeur SQL
-- Supabase) car un rôle est global au cluster. Cette migration suppose qu'il
-- existe ; elle échoue sinon, volontairement.
--
-- Principe : le rôle applicatif n'a aucun droit de DDL, lit et écrit les
-- tables métier, et ne peut qu'ajouter des lignes au journal d'audit.

GRANT USAGE ON SCHEMA public TO groupez_app;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  "entite", "role", "role_entite", "utilisateur", "client", "affectation"
TO groupez_app;

-- Journal d'audit : ajout seul. Ni UPDATE ni DELETE, même pour l'application.
GRANT SELECT, INSERT ON TABLE "journal_audit" TO groupez_app;

-- Les tables créées par les migrations futures reçoivent les mêmes droits par
-- défaut (sauf si la migration les restreint explicitement).
ALTER DEFAULT PRIVILEGES FOR ROLE groupez_migrator IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO groupez_app;
ALTER DEFAULT PRIVILEGES FOR ROLE groupez_migrator IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO groupez_app;
