-- AlterTable
ALTER TABLE "utilisateur" ADD COLUMN     "super_admin" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "super_admin_motif" TEXT;

-- FMS, lot 0, étape 0.4 : statut de super-administrateur et règles
-- d'attribution vérifiées en base (docs/plans/fms-lot-0.md, § 3.3).

ALTER TABLE "utilisateur" ADD CONSTRAINT utilisateur_super_admin_motif
  CHECK (super_admin_motif IS NULL OR length(btrim(super_admin_motif)) >= 3);

-- 1. Statut ------------------------------------------------------------------

-- Lu en base, pas dans le contexte : le statut ne dépend que de la fiche.
CREATE FUNCTION app_est_super_admin() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT app_acteur_type() = 'utilisateur' AND EXISTS (
    SELECT 1 FROM utilisateur u
    WHERE u.id = app_utilisateur_id() AND u.super_admin AND u.actif
  )
$$;

-- Vrai si la fiche est celle d'un super-administrateur que l'acteur n'a pas
-- le droit de modifier (il ne l'est pas lui-même).
CREATE FUNCTION app_cible_protegee(p_utilisateur text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT NOT app_est_super_admin() AND EXISTS (
    SELECT 1 FROM utilisateur u WHERE u.id = p_utilisateur AND u.super_admin
  )
$$;

-- Le statut ne change que par app_definir_super_admin() (SECURITY DEFINER) ou
-- par le rôle de migration (script d'exploitation) ; jamais par le rôle de
-- l'application. Le dernier super-administrateur actif ne peut ni perdre son
-- statut ni être désactivé.
CREATE FUNCTION utilisateur_protection_super_admin() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF current_user = 'groupez_app' AND (
    (TG_OP = 'INSERT' AND NEW.super_admin)
    OR (TG_OP = 'UPDATE' AND (
      NEW.super_admin IS DISTINCT FROM OLD.super_admin
      OR NEW.super_admin_motif IS DISTINCT FROM OLD.super_admin_motif
    ))
  ) THEN
    RAISE EXCEPTION 'Le statut de super-administrateur ne se modifie que par app_definir_super_admin()'
      USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.super_admin AND OLD.actif
     AND NOT (NEW.super_admin AND NEW.actif)
     AND NOT EXISTS (
       SELECT 1 FROM utilisateur u WHERE u.super_admin AND u.actif AND u.id <> OLD.id
     ) THEN
    RAISE EXCEPTION 'Le dernier super-administrateur ne peut ni perdre son statut ni être désactivé'
      USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'DELETE' AND OLD.super_admin AND OLD.actif AND NOT EXISTS (
       SELECT 1 FROM utilisateur u WHERE u.super_admin AND u.actif AND u.id <> OLD.id
     ) THEN
    RAISE EXCEPTION 'Le dernier super-administrateur ne peut pas être supprimé'
      USING ERRCODE = '23514';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END
$$;
CREATE TRIGGER utilisateur_protection_super_admin
  BEFORE INSERT OR UPDATE OR DELETE ON "utilisateur"
  FOR EACH ROW EXECUTE FUNCTION utilisateur_protection_super_admin();

-- Seul un super-administrateur donne ou retire le statut, avec un motif.
CREATE FUNCTION app_definir_super_admin(p_utilisateur text, p_valeur boolean, p_motif text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT app_est_super_admin() THEN
    RAISE EXCEPTION 'Réservé au super-administrateur' USING ERRCODE = '42501';
  END IF;
  IF p_motif IS NULL OR length(btrim(p_motif)) < 3 THEN
    RAISE EXCEPTION 'Motif obligatoire' USING ERRCODE = '23514';
  END IF;
  UPDATE utilisateur
     SET super_admin = p_valeur, super_admin_motif = btrim(p_motif), updated_at = now()
   WHERE id = p_utilisateur AND (actif OR NOT p_valeur);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Collaborateur introuvable ou inactif' USING ERRCODE = 'P0002';
  END IF;
END
$$;
REVOKE ALL ON FUNCTION app_definir_super_admin(text, boolean, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_definir_super_admin(text, boolean, text) TO groupez_app;

-- 2. Périmètres : rang et périmètre hérité des rôles --------------------------

CREATE FUNCTION app_rang_perimetre(p text) RETURNS int
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p
    WHEN 'propre' THEN 1 WHEN 'mandats_attribues' THEN 2 WHEN 'clients_attribues' THEN 3
    WHEN 'equipe' THEN 4 WHEN 'entite' THEN 5 WHEN 'tout' THEN 6
  END
$$;

-- Périmètre qu'un collaborateur aurait sans périmètre individuel : le plus
-- large de ses rôles actifs (« entite » par défaut).
CREATE FUNCTION app_perimetre_des_roles(p_utilisateur text, p_module text) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(
    (SELECT x.p FROM (
       SELECT coalesce(rp.perimetre::text, 'entite') AS p
       FROM utilisateur_role ur
       JOIN role r ON r.id = ur.role_id AND r.actif
       LEFT JOIN role_perimetre rp ON rp.role_id = r.id AND rp.module = p_module
       WHERE ur.utilisateur_id = p_utilisateur
     ) x ORDER BY app_rang_perimetre(x.p) DESC LIMIT 1),
    'entite')
$$;

-- L'acteur peut-il donner ce périmètre ? Pas plus large que le sien.
CREATE FUNCTION app_perimetre_accordable(p_module text, p_perimetre text) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT app_est_super_admin()
    OR app_rang_perimetre(p_perimetre) <= app_rang_perimetre(app_perimetre(p_module))
$$;

-- Une permission réservée au super-administrateur ne s'attribue jamais à l'unité.
CREATE FUNCTION app_permission_reservee(p_permission text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce((SELECT reservee_super_admin FROM permission WHERE code = p_permission), false)
$$;

-- 3. Rôles et modules : super-administrateur seulement -----------------------

ALTER POLICY role_ecriture ON "role"
  USING (app_est_interne() OR app_est_super_admin())
  WITH CHECK (app_est_interne() OR app_est_super_admin());
ALTER POLICY role_permission_ecriture ON "role_permission"
  USING (app_est_interne() OR app_est_super_admin())
  WITH CHECK (app_est_interne() OR app_est_super_admin());
ALTER POLICY role_entite_ecriture ON "role_entite"
  USING (app_est_interne() OR app_est_super_admin())
  WITH CHECK (app_est_interne() OR app_est_super_admin());
ALTER POLICY role_perimetre_ecriture ON "role_perimetre"
  USING (app_est_interne() OR app_est_super_admin())
  WITH CHECK (app_est_interne() OR app_est_super_admin());
-- Activer ou désactiver un module (le catalogue lui-même reste tenu par migration).
CREATE POLICY module_activation ON "module" FOR UPDATE
  USING (app_est_super_admin()) WITH CHECK (app_est_super_admin());

-- 4. Fiches et attributions : jamais sur un super-administrateur, sauf par un
--    super-administrateur ; dans la limite des droits de l'acteur. -----------

ALTER POLICY utilisateur_modification ON "utilisateur"
  USING (
    app_est_interne() OR id = app_utilisateur_id()
    OR (app_est_administrateur() AND NOT app_cible_protegee(id))
  )
  WITH CHECK (
    app_est_interne() OR id = app_utilisateur_id()
    OR (app_est_administrateur() AND NOT app_cible_protegee(id))
  );
ALTER POLICY utilisateur_suppression ON "utilisateur"
  USING (app_est_interne() OR (app_est_administrateur() AND NOT app_cible_protegee(id)));

ALTER POLICY utilisateur_role_ecriture ON "utilisateur_role"
  USING (app_est_interne() OR (app_est_administrateur() AND NOT app_cible_protegee(utilisateur_id)))
  WITH CHECK (app_est_interne() OR (app_est_administrateur() AND NOT app_cible_protegee(utilisateur_id)));

ALTER POLICY utilisateur_entite_ecriture ON "utilisateur_entite"
  USING (app_est_interne() OR (app_est_administrateur() AND NOT app_cible_protegee(utilisateur_id)))
  WITH CHECK (app_est_interne() OR (app_est_administrateur() AND NOT app_cible_protegee(utilisateur_id)));

-- Périmètre : on ne donne pas plus large que le sien ; on ne retire pas non
-- plus un périmètre individuel si le périmètre des rôles qui le remplacerait
-- est plus large que le sien.
ALTER POLICY utilisateur_perimetre_ecriture ON "utilisateur_perimetre"
  USING (
    app_est_interne() OR (
      app_est_administrateur() AND NOT app_cible_protegee(utilisateur_id)
      AND app_perimetre_accordable(module, app_perimetre_des_roles(utilisateur_id, module))
      AND app_perimetre_accordable(module, perimetre::text)
    )
  )
  WITH CHECK (
    app_est_interne() OR (
      app_est_administrateur() AND NOT app_cible_protegee(utilisateur_id)
      AND app_perimetre_accordable(module, perimetre::text)
    )
  );

-- Octroi : seulement une permission que l'on détient, jamais une permission
-- réservée. Restriction : toujours possible ; la lever rend la permission,
-- donc seulement si on la détient.
ALTER POLICY permission_utilisateur_insertion ON "permission_utilisateur"
  WITH CHECK (
    app_est_interne() OR (
      app_est_administrateur() AND NOT app_cible_protegee(utilisateur_id)
      AND NOT app_permission_reservee(permission)
      AND (effet = 'restriction' OR app_est_super_admin() OR app_a_permission(permission))
    )
  );
ALTER POLICY permission_utilisateur_modification ON "permission_utilisateur"
  USING (
    app_est_interne() OR (
      app_est_administrateur() AND NOT app_cible_protegee(utilisateur_id)
      AND (app_est_super_admin() OR app_a_permission(permission))
    )
  )
  WITH CHECK (
    app_est_interne() OR (
      app_est_administrateur() AND NOT app_cible_protegee(utilisateur_id)
      AND NOT app_permission_reservee(permission)
      AND (effet = 'restriction' OR app_est_super_admin() OR app_a_permission(permission))
    )
  );
ALTER POLICY permission_utilisateur_suppression ON "permission_utilisateur"
  USING (
    app_est_interne() OR (
      app_est_administrateur() AND NOT app_cible_protegee(utilisateur_id)
      AND (effet = 'octroi' OR app_est_super_admin() OR app_a_permission(permission))
    )
  );

-- 5. « Gérer les rôles » ne vient que du statut ------------------------------

DELETE FROM "role_permission" WHERE "permission" IN (
  SELECT "code" FROM "permission" WHERE "reservee_super_admin"
);
DELETE FROM "permission_utilisateur" WHERE "permission" IN (
  SELECT "code" FROM "permission" WHERE "reservee_super_admin"
);
