# Recette — FMS, lot 1 « Mandats et contacts »

Les douze critères du § 9 de `docs/plans/fms-lot-1.md`, chacun avec sa preuve automatisée et la façon de le vérifier à la main. Rédigée le 18.12.2026 (étape 2.7), après la fin du lot 1 le 15.12.2026 et sur le code du lot 2 : les preuves citées tournent toutes sur la branche principale. Les comptes et les données sont fictifs (seed `prisma/seed.ts`, serveur OIDC fictif) ; aucune donnée réelle.

## Préparation

Comme pour le lot 0 (`docs/recette/fms-lot-0.md`, « Préparation ») :

```bash
docker compose -f docker/compose.dev.yml up -d
npm run db:migrate && npm run db:seed
npm run oidc:mock                              # terminal 1
npm run dev                                    # terminal 2 → http://localhost:3000
curl "http://localhost:9400/_connexion-sous?email=fiduciaire@groupe-z.test&mfa=1"
```

| Compte                     | Rôle        | Sert à vérifier                                    |
| -------------------------- | ----------- | -------------------------------------------------- |
| `fiduciaire@groupe-z.test` | fiduciaire  | création, équipe, cycle de vie, contacts           |
| `courtier@groupe-z.test`   | courtier    | cloisonnement : ni mandat ni existence d'un mandat |
| `backoffice@groupe-z.test` | back-office | lecture seule                                      |
| `direction@groupe-z.test`  | direction   | clôture, changement d'équipe, portefeuille, export |
| `admin@groupe-z.test`      | admin       | export et effacement nLPD, périmètres, modules     |

## Commandes

```bash
npm run check
npx vitest run --project unit
npm run test:integration
npx dotenv -e .env.test -- npm run build && npm run test:e2e
```

## Critères

### 1. Un fiduciaire crée un mandat ; un courtier n'en voit rien

- **Automatique** : « un fiduciaire prépare un mandat numéroté M-000000 ; jamais créé déjà actif » et « un courtier ne crée ni ne voit un mandat fiduciaire ; le back-office le lit seulement » (`tests/integration/mandats.test.ts`) ; écran : « une fiduciaire crée un mandat, l'active et règle prestations et équipe » et « un courtier ne voit pas les mandats ; une adresse directe est refusée » (`tests/e2e/mandats.spec.ts`).
- **À la main** : en `fiduciaire`, fiche d'un client → onglet Fiduciaire → « Créer un mandat » ; ajouter une prestation et un membre. En `courtier`, le menu n'a pas « Mandats » et l'adresse de la fiche mène à « Accès refusé ».

### 2. Un seul mandat en cours par client et par entité

- **Automatique** : « un seul mandat en cours par client et par entité ; un nouveau après la fin » (`mandats.test.ts`).
- **À la main** : créer un second mandat pour le même client : refusé avec un message ; terminer le premier (en `direction`), puis recréer : accepté.

### 3. Pas d'activation sans responsable ; prestation d'une autre entité refusée en base

- **Automatique** : « pas d'activation sans responsable ; prestation et membre de l'entité seulement » (`mandats.test.ts`).
- **À la main** : un mandat en préparation sans responsable n'offre pas « Activer » ; le catalogue de l'onglet Prestations ne propose que les prestations fiduciaires.

### 4. L'équipe du mandat fait les affectations

- **Automatique** : « l'équipe remplace les affectations saisies ; la saisie manuelle est alors refusée » (`mandats.test.ts`) : chaque membre devient affecté au client (responsable → conseiller principal). Les usages en aval lisent ces affectations et ont leurs propres tests : le filtre « conseiller » et le périmètre `clients_attribues` (`tests/integration/exceptions-perimetres.test.ts`, `liste-clients.test.ts`), le destinataire « affectation » des tâches générées (`tests/integration/moteur-regles.test.ts`).
- **À la main** : changer le responsable d'un mandat (onglet Équipe) ; la fiche client montre la nouvelle affectation fiduciaire, en lecture seule.

### 5. Périmètre `mandats_attribues`

- **Automatique** : « ne montre que les mandats dont on est membre (et celui qu'on prépare) » (`mandats.test.ts`). La fiche mandat lit sous RLS et répond 404 hors périmètre, comme un mandat inexistant.
- **À la main** : en `admin`, donner au fiduciaire le périmètre « mandats attribués » sur Mandats ; son portefeuille ne garde que ses mandats ; l'adresse d'un autre mandat affiche la page 404.

### 6. Cycle de vie journalisé ; `termine` exige `mandat.cloturer`

- **Automatique** : « transitions admises, motif obligatoire, mandat terminé figé », « un membre ne termine pas le mandat ; le responsable oui », « suit le mandat : souhaitée, active, terminée » (relation `client_entite`) et « chaque écriture est journalisée avec le client, l'entité et l'auteur » (`mandats.test.ts`).
- **À la main** : suspendre un mandat avec un motif, puis le réactiver ; l'onglet Historique montre les deux changements avec le motif et l'auteur.

### 7. Rattachement automatique des tâches et échéances

- **Automatique** : « une nouvelle tâche du client se rattache seule ; un mandat d'un autre client est refusé » (`tests/integration/reprise-mandats.test.ts`).
- **À la main** : créer une tâche depuis la fiche d'un client qui a un seul mandat fiduciaire en cours : elle apparaît dans l'onglet « Tâches et échéances » du mandat.

### 8. Reprise des clients fiduciaires, idempotente

- **Automatique** : « à blanc : décide sans rien écrire », « exécutée : mandats, équipes, prestations, rattachements, affectations », « idempotente : une seconde passe ne crée rien » (`reprise-mandats.test.ts`), sur le jeu fictif.
- **À la main** : `npm run mandats:reprise` (à blanc par défaut) affiche le rapport (mandats à créer, services sans correspondance) sans rien écrire ; `--executer` l'applique. En production, la reprise attend la liste réelle des prestations et la table de correspondance (L1-5).

### 9. Contacts partagés ; effacement nLPD des liens

- **Automatique** : « créé par le courtier, visible de la fiduciaire ; pas hors périmètre ni sans droit », « partagé entre deux clients ; retiré du dernier, il est effacé » (`tests/integration/contacts.test.ts`) ; nLPD : liens retirés, contact orphelin effacé, contact partagé conservé (`tests/integration/nlpd.test.ts`) ; écran : « un courtier ajoute et lie des contacts ; la fiduciaire les voit » (`tests/e2e/contacts.spec.ts`).
- **À la main** : lier un contact existant à un deuxième client ; il apparaît sur les deux fiches.

### 10. Export nLPD : mandat, prestations, équipe et contacts

- **Automatique** : « l'export contient toutes les données du client, les fichiers, et rien d'un autre client » (`nlpd.test.ts`) : complété le 18.12.2026 pour cette recette par un mandat avec prestation et responsable (numéro, prestation et rôle présents dans `client.json`). L'effacement efface le mandat, ses prestations et son équipe (comptés dans le rapport).
- **À la main** : en `admin`, fiche d'un client fiduciaire → nLPD → Exporter ; `client.json` contient `mandats` avec `prestations` et `membres`, et `contacts`.

### 11. Module Mandats désactivé

- **Automatique** : « mandats fermés ; fiche client et tâches rattachées restent accessibles » (`mandats.test.ts`) ; « chaque table de module a sa politique de lecture liée au module » (`administration-acces.test.ts`).
- **À la main** : en `superadmin`, désactiver Mandats ; en `fiduciaire`, « Mandats » et « Avancement » quittent le menu, `/mandats` est refusé, la fiche client et Mes tâches s'ouvrent normalement. Réactiver le module.

### 12. Les tests existants passent

- **Constat** : toutes les suites passent (voir « Résultats »). Les attentes changées pendant le lot 1 : la liste des permissions de la direction, du fiduciaire et du back-office (module Mandats) dans `roles-en-base.test.ts`, et les menus (`navigation.test.ts`, `menus.spec.ts`). La référence figée du 14.12.2026 n'a pas changé : les nouvelles permissions s'y ajoutent dans le test, rôle par rôle.

## Résultats (18.12.2026, sur le code du lot 2)

Voir `docs/recette/fms-lot-2.md`, « Résultats » : les mêmes suites couvrent les deux lots.

Critères 1 à 12 : remplis. Le critère 10 n'avait pas de preuve automatisée pour le mandat ; elle est ajoutée par cette recette.

## Points ouverts

- **L1-3** : utilité du rôle « contrôleur » avant le lot 5.
- **L1-5** : liste réelle des prestations fiduciaires et correspondance service → prestation, avant la reprise en production.
- **L1-6** : contacts partagés et visibles de toutes les entités : réalisé selon la proposition, à confirmer.
- **L1-7 à L1-10** : premier exercice décalé, montants du mandat (lot 3), reprise des clients « souhaités », durée de conservation d'un mandat terminé.
