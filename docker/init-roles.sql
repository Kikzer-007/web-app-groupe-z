-- Rôles PostgreSQL de la web-app groupe Z.
--
-- Exécuté une seule fois par cluster, par un super-utilisateur (en local :
-- montage dans /docker-entrypoint-initdb.d ; sur Supabase : éditeur SQL).
-- Les mots de passe ci-dessous sont des valeurs de DÉVELOPPEMENT ; en test et
-- en production, remplacer par des secrets forts et les mettre dans
-- DATABASE_URL_MIGRATION et DATABASE_URL.
--
-- groupez_migrator : propriétaire du schéma, utilisé uniquement par
--                    `prisma migrate`. Non soumis à RLS (il est propriétaire)
--                    mais ne sert jamais à l'application.
-- groupez_app      : rôle d'exécution de l'application. NOBYPASSRLS : toutes
--                    les politiques Row Level Security s'appliquent.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'groupez_migrator') THEN
    CREATE ROLE groupez_migrator LOGIN CREATEDB NOBYPASSRLS PASSWORD 'migrator_dev';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'groupez_app') THEN
    CREATE ROLE groupez_app LOGIN NOBYPASSRLS NOCREATEDB NOCREATEROLE PASSWORD 'app_dev';
  END IF;
END
$$;

-- Bases de développement et de test (ignorées si elles existent déjà).
SELECT 'CREATE DATABASE groupez OWNER groupez_migrator'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'groupez') \gexec
SELECT 'CREATE DATABASE groupez_test OWNER groupez_migrator'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'groupez_test') \gexec
