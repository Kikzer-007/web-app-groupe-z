# Prompt — V1 du module « Pièces manquantes » pour fiduciaire

> À copier tel quel dans ton agent de code (Claude Code ou autre), ou à placer à la racine du projet sous le nom `SPEC.md` / `CLAUDE.md`.
> Les éléments entre [crochets] sont à adapter avant de lancer.

---

## 1. Ton rôle

Tu es un développeur senior full-stack. Tu construis la **V1** d'un module destiné à une fiduciaire suisse : il détecte automatiquement les justificatifs comptables manquants à partir des relevés bancaires, les demande au client final et suit les réponses.

Avant d'écrire du code :

1. Relis toute cette spécification.
2. Pose-moi tes questions s'il y a une ambiguïté bloquante (5 maximum).
3. Propose un plan de développement par étapes, avec l'arborescence du projet.
4. Attends ma validation, puis avance **étape par étape**, en me montrant les tests qui passent à la fin de chaque étape.

## 2. Contexte métier

- La fiduciaire gère la comptabilité de plusieurs clients (PME, indépendants).
- Aujourd'hui, les collaborateurs comparent à la main les relevés bancaires et les justificatifs reçus, puis relancent les clients par e-mail. C'est long et source d'erreurs.
- Le principe du module : **chaque transaction bancaire doit avoir un justificatif**, sauf exceptions connues. Tout ce qui n'est pas justifié est demandé au client.
- Le module est d'abord utilisé en interne par [groupe Z], puis il sera vendu à d'autres fiduciaires. Le code doit donc être **multi-fiduciaires et multi-clients dès le départ**, sans rien de spécifique à [groupe Z] dans le cœur.

## 3. Périmètre de la V1

### Inclus

1. **Import des relevés bancaires** au format **ISO 20022 camt.053** (XML), et en secours un **CSV** avec mapping des colonnes configurable.
2. **Import des justificatifs** par trois voies :
   - un export CSV du logiciel comptable (date, montant, fournisseur, n° de pièce) ;
   - le dépôt de fichiers PDF ou image par le collaborateur ou par le client ;
   - la saisie manuelle par le collaborateur (date, montant, fournisseur) quand l'extraction échoue.
3. **Extraction simple sur les PDF**, sans IA : lecture du texte (pdfplumber ou équivalent), détection du montant total, de la date et de l'IBAN ou de la référence via des expressions régulières, et **lecture des QR-factures suisses** quand elles sont présentes. Si l'extraction n'est pas fiable, le document passe en « à compléter » pour le collaborateur.
4. **Rapprochement automatique** transaction ↔ justificatif (voir section 5).
5. **Règles d'exclusion par client** (loyer, salaires, leasing, frais bancaires, virements internes, etc.).
6. **Demande groupée au client** via un lien sécurisé, et réponse en un clic par ligne.
7. **Relances automatiques** paramétrables.
8. **Tableau de bord du collaborateur.**
9. **Journal d'audit** de toutes les actions.

### Exclus de la V1 (mais l'architecture doit les permettre)

- IA ou LLM, local ou cloud. Prévoir seulement une interface `DocumentExtractor` pour brancher plus tard un modèle local.
- Connexions directes aux banques (eBanking, open banking).
- Connecteurs API vers Bexio, Abacus, Banana ou Winbiz. Prévoir une interface `AccountingConnector`.
- Application mobile, SMS, signature électronique.
- Apprentissage automatique des règles.

## 4. Stack technique

[À adapter selon l'équipe. Proposition par défaut :]

- **Backend** : Python 3.12, FastAPI, SQLAlchemy 2, Alembic.
- **Base de données** : PostgreSQL (SQLite accepté en développement).
- **Frontend** : templates serveur (Jinja2 + HTMX) pour rester simple. Pas de SPA en V1.
- **Tâches planifiées** : APScheduler ou une file simple (RQ) pour les relances.
- **E-mails** : SMTP configurable, avec un mode « console » en développement.
- **Stockage des fichiers** : disque local chiffré ou stockage compatible S3 hébergé en Suisse, derrière une interface `FileStorage`.
- **Déploiement** : Docker Compose, exécutable entièrement **en local ou sur un serveur en Suisse**, sans aucune dépendance à un service cloud étranger.
- **Tests** : pytest, avec des fichiers d'exemple (camt.053, CSV, PDF) dans `tests/fixtures`.

## 5. Règles de rapprochement

Pour chaque transaction de débit (et, en option, de crédit), chercher un justificatif candidat selon ce score :

| Critère     | Règle                                                                               | Points           |
| ----------- | ----------------------------------------------------------------------------------- | ---------------- |
| Montant     | identique au centime                                                                | 50               |
| Montant     | écart ≤ 1 % ou ≤ 2 CHF (frais, arrondis, change)                                    | 30               |
| Date        | écart ≤ 3 jours                                                                     | 20               |
| Date        | écart ≤ 15 jours                                                                    | 10               |
| Fournisseur | nom normalisé du relevé ≈ nom du justificatif (similarité ≥ 0,8, par ex. rapidfuzz) | 20               |
| Référence   | référence QR, IBAN ou n° de facture identique                                       | 30 (prioritaire) |

- **Score ≥ 80** et un seul candidat → statut `JUSTIFIEE` (rapprochement automatique).
- **Score entre 50 et 79**, ou plusieurs candidats → statut `A_VERIFIER` (le collaborateur valide en un clic).
- **Aucun candidat ≥ 50** → statut `MANQUANTE`, sauf si une règle d'exclusion s'applique → statut `EXCLUE`.
- Un justificatif ne peut être rapproché qu'**une seule fois**. Prévoir aussi le cas d'**un justificatif pour plusieurs transactions** (paiement en plusieurs fois) et de **plusieurs justificatifs pour une transaction** (paiement groupé), au minimum en validation manuelle.
- Les seuils et les points sont **configurables** par fiduciaire.
- Normalisation des noms : majuscules, suppression des accents, des formes juridiques (SA, Sàrl, AG, GmbH), des mentions de paiement (« TWINT », « Achat carte », numéros de terminal).

### Règles d'exclusion

- Définies par client, avec les critères : texte contenu dans le libellé, IBAN de la contrepartie, fourchette de montant, récurrence.
- Exemples livrés par défaut : frais bancaires, intérêts, virements entre comptes du même client, salaires, cotisations AVS/LPP.
- Quand un client répond « récurrent » ou « pas de facture », le collaborateur peut **transformer sa réponse en règle** en un clic.

## 6. Parcours du client final

1. Il reçoit un e-mail : « Il nous manque X justificatifs pour [période] ». Pas d'identifiant ni de mot de passe : un **lien sécurisé** (jeton aléatoire, à usage limité à ce client, expirant après [30] jours).
2. La page affiche une liste claire, une ligne par transaction : date, libellé, montant.
3. Pour chaque ligne, il choisit :
   - **Déposer la pièce** (PDF, JPG, PNG, HEIC ; photo directe depuis le téléphone) ;
   - **Dépense privée** ;
   - **Pas de facture** (avec un commentaire obligatoire) ;
   - **J'ai une question** (commentaire libre).
4. Il peut déposer plusieurs pièces d'un coup et les associer ensuite.
5. Il voit une barre de progression (« 8 sur 12 traités »).
6. La page doit être **parfaitement utilisable sur mobile**, en **français**, avec l'allemand et l'italien prévus via des fichiers de traduction.

## 7. Relances

- Calendrier configurable par fiduciaire et par client, par défaut : J+0 (envoi), J+5, J+10, puis alerte au collaborateur à J+15.
- Une relance ne contient que les lignes **encore ouvertes**.
- Pas de relance si tout est traité, ni les week-ends et jours fériés.
- Le collaborateur peut suspendre les relances pour un client.

## 8. Tableau de bord du collaborateur

- Liste des clients avec, pour chacun : nombre de pièces manquantes, à vérifier, délai moyen de réponse, date de la dernière relance, et un indicateur de risque avant une échéance (TVA, bouclement).
- Vue détaillée par client et par période : toutes les transactions avec leur statut, filtres et recherche.
- Actions : valider ou corriger un rapprochement, rapprocher à la main, exclure, créer une règle, envoyer la demande, relancer manuellement, exporter.
- **Export** CSV et PDF de la liste des pièces manquantes, et export ZIP des justificatifs reçus, nommés de façon cohérente : `AAAA-MM-JJ_fournisseur_montant.pdf`.

## 9. Modèle de données (minimum)

- `Fiduciaire` (tenant), `Utilisateur` (collaborateur, rôle : admin / collaborateur)
- `Client` (rattaché à une fiduciaire, avec e-mail(s) de contact et langue)
- `CompteBancaire` (IBAN, client)
- `ImportReleve` (fichier source, date, auteur, hash pour éviter les doublons)
- `Transaction` (compte, date, montant, devise, libellé brut, libellé normalisé, contrepartie, référence, statut)
- `Justificatif` (client, source, fichier, date, montant, fournisseur, référence, statut d'extraction)
- `Rapprochement` (transaction(s) ↔ justificatif(s), score, mode : auto / manuel, auteur)
- `RegleExclusion` (client, critères, active, origine)
- `DemandeClient` (client, période, jeton, date d'expiration, statut)
- `ReponseClient` (ligne, type de réponse, commentaire, fichier)
- `Relance` (demande, date prévue, date d'envoi, statut)
- `JournalAudit` (qui, quoi, quand, avant/après)

Toutes les tables métier portent un `fiduciaire_id`, et **chaque requête est filtrée par tenant**.

## 10. Sécurité et conformité (nLPD)

- Aucune donnée envoyée à un service externe, en dehors du serveur SMTP configuré.
- Chiffrement des fichiers au repos, HTTPS obligatoire hors développement.
- Mots de passe hachés (argon2), authentification à deux facteurs prévue pour les collaborateurs.
- Jetons clients longs, aléatoires, révocables, avec limitation du nombre de tentatives.
- Contrôle du type réel des fichiers déposés, taille maximale de [20] Mo, nettoyage des noms.
- Durée de conservation configurable, suppression définitive possible.
- Journal d'audit non modifiable par les utilisateurs.

## 11. Qualité attendue

- Code typé, structuré par domaines : `import`, `extraction`, `rapprochement`, `demandes`, `relances`, `tableau_de_bord`.
- La logique de rapprochement est **pure et testée unitairement**, indépendante de la base et du web.
- Tests couvrant au minimum : parsing camt.053 (plusieurs banques suisses si possible), doublons d'import, chaque règle de score, cas un-pour-plusieurs et plusieurs-pour-un, exclusions, expiration des jetons, isolation entre fiduciaires.
- Un jeu de **données de démonstration** : 1 fiduciaire, 3 clients, 3 mois de relevés fictifs et des justificatifs, dont environ 15 % manquants.
- Un `README` : installation, lancement avec Docker Compose, configuration, lancement des tests.

## 12. Critères d'acceptation de la V1

1. J'importe un camt.053 de 3 mois et un CSV de justificatifs : le rapprochement s'exécute en moins de 10 secondes pour 2 000 transactions.
2. Sur les données de démo, au moins 85 % des transactions justifiées sont rapprochées automatiquement, sans faux rapprochement.
3. J'envoie une demande : le client reçoit l'e-mail, ouvre le lien sur son téléphone, dépose une photo, et la ligne passe en « reçue » côté collaborateur.
4. Les relances partent selon le calendrier et s'arrêtent quand tout est traité.
5. Une réponse « récurrent » peut être transformée en règle, et la transaction similaire du mois suivant est exclue automatiquement.
6. Un collaborateur d'une fiduciaire A ne peut jamais voir une donnée de la fiduciaire B.

## 13. Test en interne chez [groupe Z] (pilote)

La V1 doit pouvoir être testée chez [groupe Z] sur de **vraies données**, **sans risque pour les vrais clients**, et avec des **mesures** pour prouver le gain.

### Modes d'envoi (configurables par fiduciaire et par client)

- `SIMULATION` : aucun e-mail n'est envoyé. Les e-mails sont visibles dans une boîte de réception interne de l'application (page « E-mails simulés »).
- `REDIRECTION` : tous les e-mails partent vers une adresse interne de test [test@groupe-z.ch], avec le destinataire réel indiqué dans l'objet.
- `PRODUCTION` : envoi réel. Ce mode ne peut être activé que par un administrateur, client par client, avec confirmation.
- Le mode par défaut est `SIMULATION`. Un bandeau visible indique en permanence le mode actif.

### Mode « en parallèle » (shadow)

- Les collaborateurs continuent à travailler comme d'habitude. Le module tourne à côté sur les mêmes relevés.
- Un écran de **comparaison** permet de noter, pour chaque transaction, si le résultat du module est correct : bon rapprochement, faux rapprochement, pièce manquante oubliée, fausse alerte.
- Ces retours alimentent un rapport de qualité.

### Données réelles et anonymisation

- Import des exports réels de [groupe Z] : relevés camt.053 des banques utilisées par ses clients et exports CSV de [logiciel comptable utilisé chez Z].
- Une commande `anonymiser` produit une copie des données (noms, IBAN, libellés, e-mails remplacés de façon cohérente) pour créer des jeux de test et de démonstration sans données personnelles.
- Une commande `reinitialiser` remet l'environnement de test à zéro.
- Environnements séparés : `dev`, `pilote` (données réelles de Z, accès restreint), et plus tard `production`.

### Mesures pour prouver le gain

Le tableau de bord pilote affiche :

- le taux de rapprochement automatique, le taux de faux rapprochements et de fausses alertes ;
- le nombre de pièces demandées, reçues, et le délai moyen de réponse des clients ;
- le temps passé par les collaborateurs dans le module (horodatage des actions) ;
- une saisie simple du **temps « avant »** par client et par période (estimation du collaborateur), pour comparer avec le temps « après ».
- Export de ces mesures en CSV pour le bilan du pilote.

### Retours des utilisateurs

- Un bouton « Signaler un problème » sur chaque écran, côté collaborateur et côté client, qui enregistre le commentaire avec le contexte (page, transaction, capture des données affichées).
- Une page qui liste tous les retours, avec statut (ouvert / traité).

### Critères de réussite du pilote [à ajuster]

- Au moins 85 % de rapprochements automatiques corrects sur les données réelles de Z, moins de 2 % de faux rapprochements.
- Moins de 10 % de fausses alertes « pièce manquante ».
- Temps de traitement des pièces manquantes réduit d'au moins 50 % par rapport à l'estimation « avant ».
- Au moins 70 % des clients pilotes répondent via le lien sans aide.

## 14. Ordre de développement suggéré

1. Squelette du projet, Docker, base, authentification, multi-tenant.
2. Import camt.053 et CSV, avec les tests.
3. Import des justificatifs et extraction simple (texte + QR-facture).
4. Moteur de rapprochement et règles d'exclusion, avec les tests.
5. Tableau de bord du collaborateur.
6. Demandes client et page de dépôt mobile.
7. Relances planifiées.
8. Exports, journal d'audit, données de démo, README.
9. Outils du pilote : modes d'envoi, mode en parallèle et écran de comparaison, anonymisation, mesures et retours utilisateurs.

Note : les modes d'envoi `SIMULATION` / `REDIRECTION` doivent exister **dès l'étape 6**, avant le premier e-mail envoyé.

Commence par l'étape 1 de ta démarche : tes questions et ton plan.
