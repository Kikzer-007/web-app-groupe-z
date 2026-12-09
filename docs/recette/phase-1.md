# Recette — Phase 1 « Socle V1 : la fiche client groupe »

Chaque critère du brief de phase est repris avec sa preuve automatisée et la manière de le vérifier à la main. Les comptes et les clients sont fictifs (seed `prisma/seed.ts`, serveur OIDC fictif `scripts/oidc-mock.ts`) ; aucune donnée réelle.

## Préparation

```bash
docker compose -f docker/compose.dev.yml up -d
npm install && cp .env.example .env.local      # AUTH_OIDC_FOURNISSEUR=mock, DOCUMENTS_STOCKAGE=local
npm run db:migrate && npm run db:seed
npm run oidc:mock                              # terminal 1
npm run dev                                    # terminal 2 → http://localhost:3000
```

Choisir le compte que le serveur fictif « connectera » (avec MFA), puis ouvrir http://localhost:3000 et cliquer « Se connecter avec Microsoft » :

```bash
curl "http://localhost:9400/_connexion-sous?email=courtier@groupe-z.test&mfa=1"
```

| Compte                        | Rôle           | Entités                            |
| ----------------------------- | -------------- | ---------------------------------- |
| `courtier@groupe-z.test`      | courtier       | Courtage                           |
| `fiduciaire@groupe-z.test`    | fiduciaire     | Fiduciaire                         |
| `informaticien@groupe-z.test` | informaticien  | Informatique (Netzys)              |
| `backoffice@groupe-z.test`    | back-office    | les trois                          |
| `direction@groupe-z.test`     | direction      | les trois, journal d'audit complet |
| `admin@groupe-z.test`         | administrateur | aucune ; collaborateurs, nLPD      |

## Critères du brief

### 1. Ouvrir un client prend moins de 3 minutes et détecte un doublon volontaire

**Automatique** : `tests/e2e/ouverture-client.spec.ts` (2 tests). Le premier chronomètre l'ouverture complète d'une société sur deux entités et exige moins de 3 minutes ; le second ouvre un client avec un IDE déjà connu (création bloquée, encart « fiche semblable ») puis avec un e-mail déjà connu (avertissement, création possible avec motif journalisé). Règles pures : `tests/unit/ouverture.test.ts`, `tests/unit/ide.test.ts`, `tests/integration/ouverture-client.test.ts`.

**À la main, chronomètre en main** (connecté en `courtier@groupe-z.test`) :

1. Accueil → « Ouvrir un client ». Démarrer le chronomètre.
2. Type « Société », raison sociale « Menuiserie Fictive Sàrl », IDE `CHE-123.456.788`, e-mail `contact@menuiserie-fictive.test`, téléphone, rue, NPA `1800`, localité `Vevey`.
3. Entités : Courtage coché d'office (votre entité) → « Assurances de choses » ; cocher Fiduciaire → « Comptabilité ».
4. Cocher « Le client a été informé… » puis « Ouvrir le client ».
5. Arrêter le chronomètre à l'affichage de la fiche (« Client ouvert sous le numéro Z-… »). Attendu : nettement moins de 3 minutes (12 champs, une page, aucune navigation).
6. Doublon volontaire : rouvrir « Ouvrir un client », saisir une autre raison sociale mais le **même IDE** → encart « fiche semblable » avec lien vers la fiche existante, bouton d'ouverture désactivé. Remplacer l'IDE par un autre et saisir le **même e-mail** → avertissement, champ « Motif » obligatoire, création possible ; le motif apparaît dans l'historique de la fiche.

### 2. Un document « salaire » n'est visible que par un utilisateur qui a la permission dédiée

**Automatique** : `tests/e2e/documents.spec.ts` (2 tests), `tests/integration/documents.test.ts` (7), `tests/unit/documents.test.ts` (15). La fiduciaire dépose un document de catégorie « salaire » ; un autre fiduciaire le voit ; le courtier ne le voit ni dans la liste ni par `GET /api/documents/[id]` (404, refus journalisé) ; la direction, sans `sensibilite.salaire.lire`, ne le voit pas non plus ; l'administrateur lui accorde la permission individuelle (`tests/e2e/administration.spec.ts`) et la direction le voit.

**À la main** :

1. `fiduciaire@groupe-z.test` : ouvrir une fiche ayant la Fiduciaire, onglet « Documents », déposer un PDF, catégorie « Salaire » (sensibilité « salaire » proposée d'office, visibilité Fiduciaire). Il apparaît avec le badge « Salaire ».
2. `courtier@groupe-z.test` : même fiche, onglet « Documents » → le document n'y est pas. Coller son URL `/api/documents/<id>` → page 404.
3. `direction@groupe-z.test` : même fiche → le document n'y est pas (la direction voit les trois entités mais pas les données sensibles sans permission).
4. `admin@groupe-z.test` : Administration → Collaborateurs → Dominique Direction → accorder `sensibilite.salaire.lire` avec un motif → se reconnecter en direction : le document est visible ; le journal d'audit (menu Journal) montre l'octroi et la lecture.

### 3. L'export nLPD d'un client contient toutes ses données et rien d'autre

**Automatique** : `tests/e2e/nlpd.spec.ts` (2 tests) : un courtier ajoute une activité et un document à une fiche ; l'administrateur exporte le dossier (`GET /api/nlpd/[id]/export?motif=…`) ; l'archive contient `client.json`, `client.pdf` et le fichier du document ; chaque ligne de chaque table exportée porte l'identifiant du client ; l'export sans motif est refusé (400), celui d'un courtier aussi (403). Puis effacement avec aperçu, rapport, fiche anonymisée. Côté base : `tests/integration/nlpd.test.ts` (5 : export complet et rien d'un autre client, conservation, effacement partiel et tâche de purge, second effacement refusé, fonction SQL refusée à la direction), `tests/unit/nlpd.test.ts` (9 : échéances, plan, anonymisation, ZIP).

**À la main** (`admin@groupe-z.test`) :

1. Administration → nLPD, saisir un n° groupe (ex. `12`) → « Ouvrir le dossier ». Le « Contenu du dossier » compte chaque table.
2. Motif de l'export : « Demande d'accès du client du 01.12.2026 » → « Exporter (ZIP) ». Ouvrir l'archive : `client.json` (toutes les tables), `client.pdf` (lisible), `documents/…`. Vérifier qu'aucun autre numéro groupe n'y figure.
3. Aperçu de l'effacement : pour chaque donnée, « Anonymisée », « Effacé », « Conservé jusqu'au JJ.MM.AAAA (base légale) » ou « Pseudonymisé ». Changer une durée dans Administration → Durées de conservation et revenir : l'aperçu suit.
4. Saisir un motif, cocher « Je confirme l'effacement définitif de Z-… », « Effacer définitivement ». Le rapport s'affiche ; la fiche devient « Client effacé Z-… » ; connecté en courtier, elle n'apparaît plus dans la liste et affiche « Fiche effacée au sens nLPD » ; dans le journal, les lignes du client n'ont plus que des empreintes.

## Livrables du brief, vérifiés aussi

| Livrable                          | Preuve automatisée                                                                                                                   | À la main                                                                                                                                          |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Modèle de données et RLS          | `tests/integration/rls.test.ts`, `rls-phase1.test.ts`, `permissions-utilisateur.test.ts`                                             | Un courtier ne voit ni activité, ni document, ni tâche d'entité Fiduciaire sur une fiche partagée ; la direction voit tout sauf le sensible.       |
| Liste des clients                 | `tests/e2e/clients.spec.ts`, `tests/integration/liste-clients.test.ts`, `tests/unit/recherche.test.ts`, `normaliser.test.ts`         | Recherche « dupon » (accents ignorés), par IDE, par e-mail, par `Z-000012` ; filtres entité / conseiller / statut ; tri ; pagination dans l'URL.   |
| Fiche client groupe               | `tests/e2e/fiche-client.spec.ts`, `tests/unit/fiche.test.ts`                                                                         | Onglets selon les entités de l'utilisateur ; liens entre clients ; identifiants externes ; historique = activités + journal ; lecture journalisée. |
| Consentements (papier)            | `tests/e2e/consentements.spec.ts`, `tests/integration/consentements.test.ts`, `tests/unit/consentements.test.ts`, `courriel.test.ts` | Créer, enregistrer la signature datée, scanner joint comme document, révoquer avec motif ; nouvelle version d'un texte → « à renouveler ».         |
| Activités et tâches               | `tests/e2e/taches.spec.ts`, `tests/integration/taches.test.ts`, `tests/unit/taches.test.ts`                                          | Activité d'entité invisible aux autres entités ; tâche échue en premier ; transitions ; « Mes tâches ».                                            |
| Accueil collaborateur             | `tests/e2e/accueil.spec.ts`, `tests/integration/accueil.test.ts`, `tests/unit/accueil.test.ts`                                       | Résumé des tâches, recherche rapide, 10 tâches, 8 derniers clients consultés dans l'ordre d'ouverture.                                             |
| Administration des collaborateurs | `tests/e2e/administration.spec.ts`, `tests/unit/administration.test.ts`                                                              | Rôle, activation, permissions individuelles avec motif ; l'administrateur ne se désactive pas lui-même.                                            |
| Accessibilité WCAG 2.1 AA         | axe-core sur chaque écran principal dans les specs e2e ; `tests/e2e/accessibilite.spec.ts`                                           | Navigation au clavier, lien d'évitement, formulaires sans JavaScript.                                                                              |

## Tout lancer

```bash
npm run check && npm run test:unit && npm run test:integration && npm run build && npm run test:e2e && npm run audit:prod
```

État au 09.12.2026 : 161 tests unitaires, 89 d'intégration, 45 de bout en bout, tous verts ; CI GitHub Actions verte sur `main`.
