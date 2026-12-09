# Rapport de fin de phase 1 — Socle V1 : la fiche client groupe

Date : 09.12.2026. Dépôt : `Kikzer-007/web-app-groupe-z`, branche `main` (une branche fusionnée par étape : `phase-1/schema`, `permissions-utilisateur`, `liste-clients`, `ouverture-client`, `fiche-client`, `consentements`, `activites-taches`, `documents`, `nlpd`, `accueil`, `recette-rapport`).

## Ce qui a été livré

1. **Modèle de la fiche client groupe** : `Client` (particulier / société, coordonnées, IDE validé, statut), `ClientEntite` (relation par entité, services, statut), `IdentifiantExterne` (Abacus, Brokinsoft, Odoo, Zammad ; lecture seule), `ClientLien`, `Affectation` (conseiller principal / conseiller par entité), `Consentement` + `TexteConsentement` versionnés, `Activite`, `Tache`, `Document`, `DureeConservation`, `EffacementClient`, `PermissionUtilisateur`. Onze migrations versionnées ; **RLS** sur chaque table : la fiche est partagée par le groupe, les données d'entité ne sortent pas de l'entité, les données sensibles (santé, salaire, fiscal) exigent une permission dédiée, vérifiée en base par `app_a_permission()`.
2. **Permissions par utilisateur** (Q14) : matrice par rôle + permissions individuelles accordées par l'administrateur avec motif, effectives dans la session et dans `app.permissions` côté SQL. Écran Administration → Collaborateurs (rôle, activation, permissions).
3. **Liste des clients** : recherche unique (nom normalisé sans accents, IDE, e-mail, n° groupe), filtres entité / conseiller / statut, tri, pagination, paramètres dans l'URL, index trigram.
4. **Ouverture d'un client** en une page : détection de doublons (IDE bloquant, e-mail / téléphone / nom + localité avertissants avec motif journalisé), entités et services, information nLPD cochée, n° groupe `Z-000123` attribué par séquence.
5. **Fiche client groupe** : en-tête (n° groupe, statut, identifiants externes, conseillers, état du consentement), onglets Aperçu / Courtage / Fiduciaire / Informatique (selon les entités de l'utilisateur) / Historique / Tâches / Documents / Consentements ; chaque ouverture journalisée.
6. **Consentements** : textes versionnés par la direction, signature sur papier datée avec scan joint, refus, révocation avec motif, « à renouveler » quand le texte change ; module courriel prêt (Microsoft 365 à brancher, Q13), aucun envoi en phase 1 (Q11).
7. **Activités et tâches** : activités typées par entité ou groupe, tâches avec échéance, priorité, responsable, transitions validées, « Mes tâches » (échues en premier) et onglet Tâches de la fiche.
8. **Documents** : dépôt limité à 25 Mo et aux types autorisés (contrôle des octets, pas de l'extension), catégories et sensibilités, visibilité par entité, stockage disque ou S3 compatible (Supabase Storage à Zurich en test, SigV4 sans SDK), téléchargement et aperçu via l'application (journalisés, en-têtes de sécurité), 404 pour un document invisible.
9. **nLPD** (Q15, Q18) : export ZIP (`client.json`, `client.pdf`, fichiers) avec motif obligatoire, aperçu de l'effacement, effacement en une transaction (fiche anonymisée, lignes supprimées, documents effacés ou conservés jusqu'à l'échéance légale, journal pseudonymisé par empreintes), effacement partiel avec tâche de purge, rapport historisé, durées de conservation administrables. Réservé à l'administrateur, sous Administration.
10. **Accueil collaborateur** : résumé des tâches, recherche rapide, « Mes tâches », « Derniers clients consultés » (tirés du journal de lecture), « Ouvrir un client ».
11. **Robustesse** : le client Prisma contextuel enveloppe aussi les requêtes SQL brutes dans le contexte RLS ; le journal applicatif garde la trace d'un utilisateur disparu en cours de session (`acteur_libelle`), comme le trigger SQL.

Tests : **161 unitaires, 89 d'intégration (RLS, audit, services), 45 de bout en bout** (axe-core sur chaque écran principal). Documentation : `README.md` (une section par module), `docs/decisions.md` (+ 11 décisions en phase 1), `docs/questions.md` (Q11–Q18 répondues), `docs/idees.md`, `docs/recette/phase-1.md`, `docs/plans/phase-1.md`.

## Comment tester

Voir `docs/recette/phase-1.md` : préparation, comptes fictifs, les trois critères du brief pas à pas (chronomètre d'ouverture, document « salaire », export nLPD « tout et rien d'autre ») et un tableau par livrable. En résumé :

```bash
docker compose -f docker/compose.dev.yml up -d
npm install && cp .env.example .env.local
npm run db:migrate && npm run db:seed
npm run check && npm run test:unit && npm run test:integration && npm run build && npm run test:e2e
```

Puis, à la main : `npm run oidc:mock`, `npm run dev`, choisir un compte via `curl "http://localhost:9400/_connexion-sous?email=courtier@groupe-z.test&mfa=1"`, se connecter sur http://localhost:3000.

## Ce qui reste ouvert

- **Environnement de test** : Supabase (Zurich) et Vercel ne sont toujours pas créés ; les secrets GitHub, le bucket `documents` et `DEPLOIEMENT_TEST_ACTIF=true` restent à poser (README, section Déploiement). Jusque-là, tout tourne en local et dans la CI.
- **Tenant Entra ID** (Q3, Q9) : enregistrement de l'application et vérification de la revendication `amr` ; seul le serveur OIDC fictif est éprouvé.
- **Esquisses** (Q5, Q16) : `docs/esquisses/` est vide ; les écrans suivent le brief et pourront être rapprochés des esquisses.
- **Validation métier** : textes des consentements (direction), durées de conservation par catégorie et pseudonymisation du journal (direction ou juriste, Q15), libellés des services par entité (Q17).
- **Courriel** : `src/lib/courriel` attend le compte Microsoft 365 (Q13) ; aucun envoi en phase 1.
- **Purges planifiées** (Windmill, phase 2) : documents conservés arrivés à échéance, fichiers des documents supprimés, journal au-delà de sa durée de conservation.
- **Bruit connu** : au démarrage, better-auth tente de lire la découverte OIDC du fournisseur Entra même en mode fictif (deux lignes `Discovery fetch failed`), sans effet ; à faire taire en phase 2.
- **Vulnérabilité connue** : ReDoS dans `effect` via le CLI Prisma (jamais exécuté par l'application), exception documentée dans `audit-ci.jsonc`.

## Proposition pour la phase 2

Intégrations en lecture (Abacus, Brokinsoft, Odoo, Zammad via Windmill et les tables `ext_`), volets métier des onglets d'entité, file de validation des écritures vers Abacus, rappels et purges planifiés, courriel Microsoft 365. Un plan `docs/plans/phase-2.md` sera soumis à validation avant tout développement.
