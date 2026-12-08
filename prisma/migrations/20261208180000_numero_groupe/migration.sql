-- Phase 1 : attribution du numéro groupe (Z-000123) par une séquence, pour
-- que deux ouvertures simultanées ne se disputent jamais le même numéro.
CREATE SEQUENCE IF NOT EXISTS client_numero_groupe_seq START WITH 1 INCREMENT BY 1;

CREATE OR REPLACE FUNCTION app_prochain_numero_groupe() RETURNS text
  LANGUAGE sql VOLATILE AS $$
    SELECT 'Z-' || lpad(nextval('client_numero_groupe_seq')::text, 6, '0')
  $$;

-- Démarre après les numéros déjà attribués (données existantes ou fictives).
SELECT setval(
  'client_numero_groupe_seq',
  coalesce((SELECT max(substring(numero_groupe FROM '^Z-(\d+)$')::bigint) FROM client), 0) + 1,
  false
);

GRANT USAGE, SELECT ON SEQUENCE client_numero_groupe_seq TO groupez_app;
