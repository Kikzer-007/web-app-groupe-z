-- FMS, lot 0, étape 0.3 (complément) : le périmètre s'applique aussi aux
-- règles d'écriture.
--
-- Une règle « FOR ALL » (ou UPDATE / DELETE) vaut aussi pour la lecture de la
-- ligne à modifier ; une règle FOR ALL s'additionne même aux règles SELECT.
-- Sans ce complément, un collaborateur au périmètre « clients attribués »
-- relisait par la règle d'écriture les affectations, activités, etc. des
-- autres clients de son entité. On ajoute le périmètre à la condition USING ;
-- WITH CHECK garde la condition d'avant (une fiche que l'on vient de créer
-- n'a encore aucune affectation). Une tâche dont on est responsable ou
-- auteur reste modifiable, comme elle reste lisible.

ALTER POLICY acces_ecriture ON "acces"
  USING (((app_est_interne() OR ((client_id IS NOT NULL) AND (app_a_permission('nlpd.effacer'::text) OR (app_entite_autorisee(entite_id) AND (app_a_permission('acces.gerer'::text) OR app_responsable_mandat(client_id, entite_id))))) OR ((client_id IS NULL) AND app_a_permission('acces.interne'::text)))) AND app_client_dans_perimetre(client_id))
  WITH CHECK ((app_est_interne() OR ((client_id IS NOT NULL) AND (app_a_permission('nlpd.effacer'::text) OR (app_entite_autorisee(entite_id) AND (app_a_permission('acces.gerer'::text) OR app_responsable_mandat(client_id, entite_id))))) OR ((client_id IS NULL) AND app_a_permission('acces.interne'::text))));

ALTER POLICY activite_ecriture ON "activite"
  USING (((app_ligne_entite_visible(entite_id) AND (app_a_permission('activite.gerer'::text) OR app_a_permission('nlpd.effacer'::text)))) AND app_client_dans_perimetre(client_id))
  WITH CHECK ((app_ligne_entite_visible(entite_id) AND app_a_permission('activite.gerer'::text)));

ALTER POLICY affectation_ecriture ON "affectation"
  USING (((app_entite_autorisee(entite_id) OR app_a_permission('nlpd.effacer'::text))) AND app_client_dans_perimetre(client_id))
  WITH CHECK (app_entite_autorisee(entite_id));

ALTER POLICY affiliation_sociale_ecriture ON "affiliation_sociale"
  USING (((app_est_interne() OR app_a_permission('nlpd.effacer'::text) OR (app_a_permission('dossier.gerer'::text) AND app_entite_autorisee(entite_id)))) AND app_client_dans_perimetre(client_id))
  WITH CHECK ((app_est_interne() OR app_a_permission('nlpd.effacer'::text) OR (app_a_permission('dossier.gerer'::text) AND app_entite_autorisee(entite_id))));

ALTER POLICY client_modification ON "client"
  USING (((app_peut_ecrire_client() OR app_a_permission('nlpd.effacer'::text))) AND app_client_dans_perimetre(id))
  WITH CHECK ((app_peut_ecrire_client() OR app_a_permission('nlpd.effacer'::text)));

ALTER POLICY client_suppression ON "client"
  USING (((app_est_interne() OR app_a_permission('client.supprimer'::text) OR app_a_permission('nlpd.effacer'::text))) AND app_client_dans_perimetre(id));

ALTER POLICY client_entite_ecriture ON "client_entite"
  USING (((app_peut_ecrire_client() OR app_a_permission('nlpd.effacer'::text))) AND app_client_dans_perimetre(client_id))
  WITH CHECK ((app_peut_ecrire_client() OR app_a_permission('nlpd.effacer'::text)));

ALTER POLICY client_lien_ecriture ON "client_lien"
  USING (((app_peut_ecrire_client() OR app_a_permission('nlpd.effacer'::text))) AND app_client_dans_perimetre(client_source_id) AND app_client_dans_perimetre(client_cible_id))
  WITH CHECK ((app_peut_ecrire_client() OR app_a_permission('nlpd.effacer'::text)));

ALTER POLICY consentement_ecriture ON "consentement"
  USING (((app_a_permission('consentement.gerer'::text) OR app_a_permission('nlpd.effacer'::text))) AND app_client_dans_perimetre(client_id))
  WITH CHECK ((app_a_permission('consentement.gerer'::text) OR app_a_permission('nlpd.effacer'::text)));

ALTER POLICY declenchement_regle_ecriture ON "declenchement_regle"
  USING (((app_est_interne() OR app_a_permission('nlpd.effacer'::text))) AND app_client_dans_perimetre(client_id))
  WITH CHECK (app_est_interne());

ALTER POLICY demande_piece_ecriture ON "demande_piece"
  USING (((app_est_interne() OR app_a_permission('nlpd.effacer'::text) OR (app_a_permission('piece.demander'::text) AND app_entite_autorisee(entite_id)))) AND app_client_dans_perimetre(client_id))
  WITH CHECK ((app_est_interne() OR app_a_permission('nlpd.effacer'::text) OR (app_a_permission('piece.demander'::text) AND app_entite_autorisee(entite_id))));

ALTER POLICY document_modification ON "document"
  USING (((app_peut_lire_document(entite_id, (sensibilite)::text) AND (app_a_permission('document.ecrire'::text) OR app_a_permission('nlpd.effacer'::text)))) AND app_client_dans_perimetre(client_id))
  WITH CHECK ((app_peut_lire_document(entite_id, (sensibilite)::text) AND (app_a_permission('document.ecrire'::text) OR app_a_permission('nlpd.effacer'::text))));

ALTER POLICY document_suppression ON "document"
  USING (((app_peut_lire_document(entite_id, (sensibilite)::text) AND (app_a_permission('document.supprimer'::text) OR app_a_permission('nlpd.effacer'::text)))) AND app_client_dans_perimetre(client_id));

ALTER POLICY donnees_entreprise_ecriture ON "donnees_entreprise"
  USING (((app_est_interne() OR app_a_permission('nlpd.effacer'::text) OR (app_a_permission('dossier.gerer'::text) AND app_entite_autorisee(entite_id)))) AND app_client_dans_perimetre(client_id))
  WITH CHECK ((app_est_interne() OR app_a_permission('nlpd.effacer'::text) OR (app_a_permission('dossier.gerer'::text) AND app_entite_autorisee(entite_id))));

ALTER POLICY echeance_ecriture ON "echeance"
  USING (((app_est_interne() OR app_a_permission('nlpd.effacer'::text) OR (app_a_permission('echeance.gerer'::text) AND app_entite_autorisee(entite_id)))) AND app_client_dans_perimetre(client_id))
  WITH CHECK ((app_est_interne() OR app_a_permission('nlpd.effacer'::text) OR (app_a_permission('echeance.gerer'::text) AND app_entite_autorisee(entite_id))));

ALTER POLICY element_validation_ecriture ON "element_validation"
  USING (((app_est_interne() OR app_a_permission('nlpd.effacer'::text) OR (app_a_permission('validation.traiter'::text) AND app_entite_autorisee(entite_id) AND ((type <> 'valeur_salaire'::"TypeElementValidation") OR app_a_permission('sensibilite.salaire.lire'::text))))) AND app_client_dans_perimetre(client_id))
  WITH CHECK ((app_est_interne() OR app_a_permission('nlpd.effacer'::text) OR (app_a_permission('validation.traiter'::text) AND app_entite_autorisee(entite_id) AND ((type <> 'valeur_salaire'::"TypeElementValidation") OR app_a_permission('sensibilite.salaire.lire'::text)))));

ALTER POLICY evenement_metier_modification ON "evenement_metier"
  USING (((app_est_interne() OR app_a_permission('nlpd.effacer'::text))) AND app_client_dans_perimetre(client_id))
  WITH CHECK ((app_est_interne() OR app_a_permission('nlpd.effacer'::text)));

ALTER POLICY evenement_metier_suppression ON "evenement_metier"
  USING (((app_est_interne() OR app_a_permission('nlpd.effacer'::text))) AND app_client_dans_perimetre(client_id));

ALTER POLICY identifiant_externe_ecriture ON "identifiant_externe"
  USING (((app_peut_ecrire_client() OR app_a_permission('nlpd.effacer'::text))) AND app_client_dans_perimetre(client_id))
  WITH CHECK ((app_peut_ecrire_client() OR app_a_permission('nlpd.effacer'::text)));

ALTER POLICY opportunite_modification ON "opportunite"
  USING (((app_est_interne() OR app_a_permission('nlpd.effacer'::text) OR (app_a_permission('opportunite.gerer'::text) AND app_entite_autorisee(entite_id)))) AND app_client_dans_perimetre(client_id))
  WITH CHECK ((app_est_interne() OR app_a_permission('nlpd.effacer'::text) OR (app_a_permission('opportunite.gerer'::text) AND app_entite_autorisee(entite_id))));

ALTER POLICY opportunite_suppression ON "opportunite"
  USING (((app_est_interne() OR app_a_permission('nlpd.effacer'::text))) AND app_client_dans_perimetre(client_id));

ALTER POLICY ordre_externe_mise_a_jour ON "ordre_externe"
  USING ((app_est_interne()) AND app_client_dans_perimetre(client_id))
  WITH CHECK (app_est_interne());

ALTER POLICY ordre_externe_suppression ON "ordre_externe"
  USING (((app_est_interne() OR app_a_permission('nlpd.effacer'::text))) AND app_client_dans_perimetre(client_id));

ALTER POLICY piece_permanente_ecriture ON "piece_permanente"
  USING (((app_est_interne() OR app_a_permission('nlpd.effacer'::text) OR (app_a_permission('dossier.gerer'::text) AND app_entite_autorisee(entite_id)))) AND app_client_dans_perimetre(client_id))
  WITH CHECK ((app_est_interne() OR app_a_permission('nlpd.effacer'::text) OR (app_a_permission('dossier.gerer'::text) AND app_entite_autorisee(entite_id))));

ALTER POLICY relance_ecriture ON "relance"
  USING (((app_est_interne() OR app_a_permission('nlpd.effacer'::text) OR (app_a_permission('echeance.gerer'::text) AND app_echeance_autorisee(echeance_id)))) AND app_client_dans_perimetre(app_client_de_echeance(echeance_id)))
  WITH CHECK ((app_est_interne() OR app_a_permission('nlpd.effacer'::text) OR (app_a_permission('echeance.gerer'::text) AND app_echeance_autorisee(echeance_id))));

ALTER POLICY tache_ecriture ON "tache"
  USING (
    app_a_permission('nlpd.effacer')
    OR (
      app_a_permission('tache.gerer')
      AND (
        responsable_id = app_utilisateur_id()
        OR cree_par_id = app_utilisateur_id()
        OR (client_id IS NOT NULL AND app_ligne_entite_visible(entite_id) AND app_client_dans_perimetre(client_id))
      )
    )
  )
  WITH CHECK (
    app_a_permission('nlpd.effacer')
    OR (app_a_permission('tache.gerer') AND (entite_id IS NULL OR app_entite_autorisee(entite_id) OR app_est_interne()))
  );
