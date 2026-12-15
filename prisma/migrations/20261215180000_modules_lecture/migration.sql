-- FMS lot 0, recette § 8.3 : un module désactivé ferme aussi la LECTURE de
-- ses données en base, plus seulement l'écriture (dont les permissions sont
-- déjà retirées du contexte par calculerDroits).
--
-- Une politique RESTRICTIVE par table s'ajoute (ET logique) aux politiques
-- existantes, sans les réécrire. Restent ouverts :
--   - les traitements internes (service, système : moteur de règles, relances) ;
--   - les droits nLPD (export et effacement doivent couvrir toutes les données
--     d'une personne, même celles d'un module désactivé).
-- Hors champ : le module « clients » (socle de tous les autres), le journal
-- d'audit, l'administration (module système) et les données sensibles (déjà
-- gardées par des permissions).

CREATE OR REPLACE FUNCTION app_module_ouvert(p_module text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT app_est_interne()
    OR app_a_permission('nlpd.exporter')
    OR app_a_permission('nlpd.effacer')
    OR EXISTS (SELECT 1 FROM module WHERE code = p_module AND actif);
$$;
REVOKE ALL ON FUNCTION app_module_ouvert(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_module_ouvert(text) TO groupez_app;

CREATE POLICY opportunite_module_actif ON "opportunite" AS RESTRICTIVE FOR SELECT
  USING (app_module_ouvert('pipeline'));
CREATE POLICY echeance_module_actif ON "echeance" AS RESTRICTIVE FOR SELECT
  USING (app_module_ouvert('echeances_pieces'));
CREATE POLICY relance_module_actif ON "relance" AS RESTRICTIVE FOR SELECT
  USING (app_module_ouvert('echeances_pieces'));
CREATE POLICY demande_piece_module_actif ON "demande_piece" AS RESTRICTIVE FOR SELECT
  USING (app_module_ouvert('echeances_pieces'));
CREATE POLICY element_validation_module_actif ON "element_validation" AS RESTRICTIVE FOR SELECT
  USING (app_module_ouvert('validation'));
CREATE POLICY ordre_externe_module_actif ON "ordre_externe" AS RESTRICTIVE FOR SELECT
  USING (app_module_ouvert('validation'));
CREATE POLICY donnees_entreprise_module_actif ON "donnees_entreprise" AS RESTRICTIVE FOR SELECT
  USING (app_module_ouvert('dossier_permanent'));
CREATE POLICY affiliation_sociale_module_actif ON "affiliation_sociale" AS RESTRICTIVE FOR SELECT
  USING (app_module_ouvert('dossier_permanent'));
CREATE POLICY piece_permanente_module_actif ON "piece_permanente" AS RESTRICTIVE FOR SELECT
  USING (app_module_ouvert('dossier_permanent'));
CREATE POLICY acces_module_actif ON "acces" AS RESTRICTIVE FOR SELECT
  USING (app_module_ouvert('acces_en_ligne'));
CREATE POLICY regle_module_actif ON "regle" AS RESTRICTIVE FOR SELECT
  USING (app_module_ouvert('regles'));
CREATE POLICY declenchement_regle_module_actif ON "declenchement_regle" AS RESTRICTIVE FOR SELECT
  USING (app_module_ouvert('regles') AND app_module_ouvert('evenements'));
CREATE POLICY evenement_metier_module_actif ON "evenement_metier" AS RESTRICTIVE FOR SELECT
  USING (app_module_ouvert('evenements'));
CREATE POLICY consentement_module_actif ON "consentement" AS RESTRICTIVE FOR SELECT
  USING (app_module_ouvert('consentements'));
CREATE POLICY document_module_actif ON "document" AS RESTRICTIVE FOR SELECT
  USING (app_module_ouvert('documents'));
CREATE POLICY activite_module_actif ON "activite" AS RESTRICTIVE FOR SELECT
  USING (app_module_ouvert('historique_taches'));
CREATE POLICY tache_module_actif ON "tache" AS RESTRICTIVE FOR SELECT
  USING (app_module_ouvert('historique_taches'));
CREATE POLICY collaborateur_module_actif ON "collaborateur" AS RESTRICTIVE FOR SELECT
  USING (app_module_ouvert('collaborateurs'));
CREATE POLICY collaborateur_contrat_module_actif ON "collaborateur_contrat" AS RESTRICTIVE FOR SELECT
  USING (app_module_ouvert('collaborateurs'));
CREATE POLICY competence_module_actif ON "competence" AS RESTRICTIVE FOR SELECT
  USING (app_module_ouvert('collaborateurs'));
CREATE POLICY absence_module_actif ON "absence" AS RESTRICTIVE FOR SELECT
  USING (app_module_ouvert('collaborateurs'));
CREATE POLICY cout_horaire_module_actif ON "cout_horaire" AS RESTRICTIVE FOR SELECT
  USING (app_module_ouvert('collaborateurs'));
CREATE POLICY effacement_client_module_actif ON "effacement_client" AS RESTRICTIVE FOR SELECT
  USING (app_module_ouvert('nlpd'));
