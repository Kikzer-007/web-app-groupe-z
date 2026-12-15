# Recette — FMS, lot 0 « Socle : droits v2, référentiels, collaborateurs »

Les onze critères du § 8 de `docs/plans/fms-lot-0.md`, chacun avec sa preuve automatisée et la façon de le vérifier à la main. Les comptes et les données sont fictifs (seed `prisma/seed.ts`, serveur OIDC fictif `scripts/oidc-mock.ts`) ; aucune donnée réelle.

## Préparation

```bash
docker compose -f docker/compose.dev.yml up -d
npm install && cp .env.example .env.local      # AUTH_OIDC_FOURNISSEUR=mock, COURRIEL_FOURNISSEUR=fichier
npm run db:migrate && npm run db:seed
npm run oidc:mock                              # terminal 1
npm run dev                                    # terminal 2 → http://localhost:3000
```

Choisir le compte que le serveur fictif « connectera » (avec MFA), puis cliquer « Se connecter avec Microsoft » sur http://localhost:3000 :

```bash
curl "http://localhost:9400/_connexion-sous?email=admin@groupe-z.test&mfa=1"
```

| Compte                        | Rôle / statut        | Sert à vérifier                                        |
| ----------------------------- | -------------------- | ------------------------------------------------------ |
| `courtier@groupe-z.test`      | courtier             | menus, module désactivé, périmètre `clients_attribues` |
| `fiduciaire@groupe-z.test`    | fiduciaire           | menus, absences d'un collègue                          |
| `informaticien@groupe-z.test` | informaticien        | menus                                                  |
| `backoffice@groupe-z.test`    | back-office          | menus                                                  |
| `direction@groupe-z.test`     | direction            | fiches collaborateurs, coût horaire, référentiels      |
| `admin@groupe-z.test`         | administrateur       | matrice, restrictions, revue des accès, comptes        |
| `superadmin@groupe-z.test`    | super-administrateur | rôles, modules, statut de super-administrateur         |

Les comptes locaux (étape 0.8) se créent depuis l'administration avec une adresse hors des domaines de `AUTH_DOMAINES_MICROSOFT` ; le lien d'activation arrive dans `./courriels-dev/`.

## Commandes

```bash
npm run check                    # lint, types, mise en forme
npx vitest run --project unit
npm run test:integration         # base de test groupez_test
npx dotenv -e .env.test -- npm run build && npm run test:e2e
```

## Critères

### 1. Les 6 rôles actuels donnent exactement les mêmes droits qu'avant

- **Automatique** : `tests/integration/roles-en-base.test.ts` compare les permissions, entités et périmètres de chaque rôle de départ, chargés de la base, à la référence figée avant la migration (`tests/integration/droits-reference-2026-12-14.json`) ; « couvre les six rôles de départ », « la migration de reprise insère exactement la référence ». Menus : `tests/e2e/menus.spec.ts` (un cas par compte, avec la page interdite) et `tests/unit/navigation.test.ts`.
- **À la main** : se connecter avec chacun des 6 comptes du tableau, comparer le menu et le badge d'entité à la phase 3 ; une page d'une autre entité mène à « Accès refusé ».

### 2. Deux rôles donnent l'union ; une restriction l'emporte

- **Automatique** : « plusieurs rôles s'additionnent » (`roles-en-base.test.ts`) ; « une restriction retire la permission en base, même si le rôle la porte » (`exceptions-perimetres.test.ts`) ; « une restriction retire la permission du rôle » (`administration-acces.test.ts`, contexte calculé comme par l'application, donc aussi pour une Server Action appelée directement) ; calcul pur dans `tests/unit/authz.test.ts`. Interface : `tests/e2e/acces-administration.spec.ts` (« restreint une permission »).
- **À la main** : en `admin`, ouvrir la fiche d'accès d'un utilisateur, ajouter un second rôle, puis une restriction ; la colonne « Origine » de la matrice indique la source de chaque permission.

### 3. Un module désactivé disparaît du menu ; URL et données refusées

- **Automatique** : `tests/e2e/acces-administration.spec.ts` (« le super-administrateur crée un rôle et désactive un module ») : Pipeline disparaît du menu du courtier et `/pipeline` mène à « Accès refusé » ; le refus est journalisé par `autoriser` (`src/lib/authz/index.ts`, test « enregistre un refus d'accès » de `audit.test.ts`). En base : « un module désactivé : la base refuse l'écriture de ses données » (`administration-acces.test.ts`, ajouté pour cette recette) ; « un module désactivé retire ses permissions à tous, octrois compris » (`authz.test.ts`). Le module Pipeline n'a pas d'API propre ; ses Server Actions passent par `avecAutorisation`, qui refuse et journalise.
- **Lecture en base** : l'écart relevé à la première recette (la lecture des opportunités ne dépendait que de l'entité) est corrigé le 15.12.2026 par la migration `20261215180000_modules_lecture` : une politique restrictive par table de module (`<table>_module_actif`, fonction `app_module_ouvert`) ferme la lecture quand le module est désactivé, sauf pour les traitements internes et les droits nLPD. Tests : « un module désactivé : la base refuse la lecture et l'écriture de ses données » et « chaque table de module a sa politique de lecture liée au module » (`administration-acces.test.ts`). Restent lisibles : le module Clients (socle des autres), le journal d'audit, l'administration et les données sensibles (gardées par leurs permissions).
- **À la main** : en `superadmin`, Administration → Modules, désactiver Pipeline ; en `courtier`, le lien a disparu et `/pipeline` est refusé ; le journal (en `direction`) montre le refus ; réactiver le module.

### 4. Un administrateur ne dépasse pas ses propres droits

- **Automatique** : `tests/integration/super-admin.test.ts` : « n'accorde que les permissions qu'il détient, jamais une permission réservée », « restreint toujours, mais ne lève une restriction que sur une permission qu'il détient », « ne donne pas un périmètre plus large que le sien », « ne touche pas à la fiche ni aux attributions d'un super-administrateur » ; « l'administrateur ne touche pas aux rôles » (`administration-acces.test.ts`). Ces refus viennent de la base (appel direct sous le contexte de l'administrateur).
- **À la main** : en `admin`, la liste des utilisateurs ne montre pas `superadmin` ; l'écran Rôles n'offre ni création ni modification.

### 5. Le dernier super-administrateur garde son statut

- **Automatique** : « le dernier super-administrateur ne peut ni perdre son statut ni être désactivé » et « le rôle de l'application ne peut pas se donner le statut » (`super-admin.test.ts`).
- **À la main** : `npm run acces:super-admin -- <email> --motif "…"` nomme un titulaire ; retirer le statut au seul titulaire est refusé.

### 6. Périmètre `clients_attribues`

- **Automatique** : « clients attribués : seulement les fiches où l'on est affecté, et leurs données », « propre : seulement les fiches que l'on a créées », « un périmètre de rôle s'applique, le plus large des rôles l'emporte » (`exceptions-perimetres.test.ts`). La fiche client (`src/app/(app)/clients/[id]/page.tsx`) lit sous RLS et répond `notFound()` quand la ligne n'est pas visible, exactement comme pour un identifiant inexistant.
- **À la main** : en `admin`, donner au courtier le périmètre « clients attribués » sur Clients ; la liste ne garde que ses clients ; l'URL d'une autre fiche affiche la page 404.

### 7. Un compte désactivé perd l'accès à la requête suivante

- **Automatique** : « désactiver un compte ferme ses sessions » (`administration-acces.test.ts`) ; « un compte en attente n'a aucun droit » (`roles-en-base.test.ts`) ; `getSession` relit le compte et ses droits à chaque requête, et `requireUser` écarte un compte inactif (`src/lib/auth/session.ts`). Comptes locaux : « « réinitialiser l'accès » retire mot de passe, double authentification et sessions » (`compte-local.test.ts`).
- **À la main** : connecté en `courtier` dans une fenêtre, le désactiver en `admin` dans une autre ; ses sessions sont fermées : le clic suivant ramène à la connexion.

### 8. Journal des changements de droits et revue des accès en CSV

- **Automatique** : « chaque attribution est journalisée » (`roles-en-base.test.ts`), « c'est journalisé » (`exceptions-perimetres.test.ts`), « l'octroi et le retrait sont journalisés avec l'acteur » (`permissions-utilisateur.test.ts`), motif obligatoire (« refuse … un motif vide ») ; export : `tests/e2e/acces-administration.spec.ts` (« exporte la revue ») et `tests/unit/acces-administration.test.ts` (une ligne par permission, comptes inactifs depuis 90 jours).
- **À la main** : en `admin`, `/administration/revue` → « Exporter « qui a accès à quoi » (CSV) » ; le fichier s'ouvre dans un tableur ; le journal montre l'auteur et le motif de chaque changement.

### 9. Coût horaire : invisible sans permission ; chaque lecture journalisée

- **Automatique** : « le coût horaire : direction seule, valeur masquée dans le journal » (`collaborateurs.test.ts` : la base ne renvoie rien au responsable ni au collaborateur et refuse leur écriture) ; écran : `tests/e2e/collaborateurs.spec.ts` (« la responsable d'équipe voit le taux et l'absence, jamais le motif ni le coût »). Aucune API n'expose le coût. La lecture sur la fiche collaborateur est journalisée (`journaliserLecture`, ressource `cout_horaire`, dans `src/app/(app)/collaborateurs/[id]/page.tsx`).
- **À la main** : en `direction`, ouvrir une fiche collaborateur avec un coût ; le journal d'audit montre une lecture `cout_horaire`.

### 10. Absence pour maladie : « absent », sans motif

- **Automatique** : « le motif d'absence reste à l'intéressé et aux RH ; les autres voient « absent » » (`collaborateurs.test.ts`), « une absence vue par un collègue ne dit jamais son type » (`tests/unit/collaborateurs.test.ts`), et l'e2e du critère 9.
- **À la main** : en `direction`, saisir une absence « maladie » pour un collaborateur ; en `fiduciaire`, sa fiche indique « absent » sans le type.

### 11. Les tests existants passent sans changer leurs attentes

- **Constat** : toutes les suites passent (voir « Résultats »). Des attentes ont changé pendant le lot, uniquement là où une décision du lot change le comportement : un utilisateur a désormais plusieurs rôles (`role` devient `roles`), « Gérer les rôles » est réservé au super-administrateur (D5), menus et libellés ajoutés (« E-mail » au lieu de « E-mail Microsoft » à la création de compte, nouveaux liens). La non-régression des droits eux-mêmes est garantie par la référence figée du critère 1, inchangée depuis le 14.12.2026.

## Résultats (15.12.2026)

| Suite                 | Résultat    |
| --------------------- | ----------- |
| `npm run check`       | sans erreur |
| Tests unitaires       | 355 réussis |
| Tests d'intégration   | 217 réussis |
| Build (`.env.test`)   | réussi      |
| Tests de bout en bout | 68 réussis  |

Critères 1, 2, 4 à 10 : remplis. Critère 3 : rempli (menu, URL, lecture et écriture en base), après correction de l'écart de lecture. Critère 11 : rempli, avec les changements d'attentes décrits.

## Points ouverts

- **L0-2, L0-3** : équipes et prestations réelles (référentiels encore fictifs).
- **Q30** : boîte d'envoi pour les invitations des comptes locaux.
- **Production** : `AUTH_DOMAINES_MICROSOFT` avec les vrais domaines, au moins deux super-administrateurs (L0-1).
