# Décisions techniques

Chaque entrée : date, décision, raison, alternatives écartées.

## 08.12.2026 — Next.js 16 sans Cache Components

**Décision :** `cacheComponents: false`, rendu dynamique classique.
**Raison :** l'application est entièrement authentifiée ; chaque page dépend de la session, du cloisonnement par entité et doit journaliser ses lectures. Un rendu statique partiel n'apporte rien ici et introduit des contraintes (Suspense obligatoire autour de toute lecture de cookie, directives `use cache`) qui compliquent la sécurité.
**Écarté :** Cache Components activé (défaut de create-next-app).

## 08.12.2026 — Polices système, pas de Google Fonts

**Décision :** pile de polices système dans `globals.css`.
**Raison :** aucun appel réseau vers Google au build ni à l'exécution ; build reproductible hors ligne et en CI restreinte.
**Écarté :** `next/font/google` (Geist) ajouté par shadcn.

## 08.12.2026 — shadcn/ui sur base Radix, préréglage Nova

**Décision :** `components.json` avec `style: radix-nova`, variables CSS, icônes lucide. La couleur primaire est le vert-bleu des actions principales ; les couleurs d'entité sont des jetons dédiés (`--color-courtage`, `--color-fiduciaire`, `--color-informatique`).
**Raison :** imposé par les instructions ; Radix pour l'accessibilité des primitives.

## 08.12.2026 — TypeScript 5.9 strict, Prisma 7, ESLint 10

**Décision :** TypeScript 5.9 avec `noUncheckedIndexedAccess`, Prisma 7 stable, ESLint 10 en flat config.
**Raison :** TypeScript 7 et Prisma 8 ne sont pas encore stables ; on ne pose pas un socle de production sur des release candidates.

## 08.12.2026 — eslint-plugin-jsx-a11y via eslint-config-next

**Décision :** on durcit les règles jsx-a11y fournies par `eslint-config-next` (warn → error) au lieu d'installer le plugin séparément.
**Raison :** la version publiée du plugin ne déclare pas ESLint 10 en pair dependency ; eslint-config-next l'embarque dans une version compatible.

## 08.12.2026 — Hébergement provisoire Supabase + Vercel

**Décision :** environnement de test sur Supabase (PostgreSQL, région Zurich `eu-central-2`) et Vercel (fonctions en région Francfort `fra1`). Le Dockerfile reste livré pour un hébergeur suisse ultérieur.
**Raison :** choix du client « pour l'instant ». Les deux régions respectent la contrainte Suisse ou UE ; aucune donnée réelle n'y transite en phase 0.

## 08.12.2026 — Deux rôles PostgreSQL, RLS sans FORCE

**Décision :** `groupez_migrator` (propriétaire, migrations et seed) et `groupez_app` (exécution, `NOBYPASSRLS`). Les politiques RLS ne sont pas forcées sur le propriétaire.
**Raison :** le propriétaire ne sert jamais à l'application ; forcer RLS sur lui obligerait à écrire des politiques pour les migrations et le seed sans gain de sécurité. Le rôle applicatif, lui, ne peut pas contourner RLS.
**Écarté :** un seul rôle avec `FORCE ROW LEVEL SECURITY`.

## 08.12.2026 — Contexte d'accès par `SET LOCAL` dans chaque transaction

**Décision :** `dbPour(ctx)` enveloppe chaque opération Prisma dans une transaction `[set_config(app.*), opération]` ; `transactionPour(ctx, fn)` fait de même pour une transaction interactive. Sans contexte, les politiques RLS refusent tout.
**Raison :** compatible avec un pooler en mode transaction (Supabase Supavisor) ; impossible d'oublier le contexte puisque le client brut est interdit par ESLint hors de `src/lib/db`.
**Écarté :** une connexion par utilisateur (`SET ROLE`), inadaptée au pooling.

## 08.12.2026 — Le journal d'audit est en ajout seul pour l'application

**Décision :** le rôle `groupez_app` n'a que `SELECT, INSERT` sur `journal_audit`.
**Raison :** un journal modifiable par l'application qui l'alimente n'a pas de valeur probante.

## 08.12.2026 — Le cloisonnement découle du rôle (table `role_entite`)

**Décision :** les entités accessibles à un utilisateur sont celles de son rôle (`role_entite`), chargées à l'ouverture de session et posées dans `app.entites`. `Affectation` reste le lien collaborateur × client × entité prévu par le modèle.
**Raison :** une seule source pour le cloisonnement, lisible en SQL comme en TypeScript ; pas de table d'appartenance redondante.

## 08.12.2026 — Politiques RLS en fonctions SQL `STABLE`, une `SECURITY DEFINER`

**Décision :** les politiques appellent des fonctions `app_*()` qui lisent `current_setting('app.*')`. `app_partage_entite_avec()` est `SECURITY DEFINER` avec `search_path` fixé.
**Raison :** lisibilité et réutilisation des politiques ; la fonction qui lit `utilisateur` depuis la politique de `utilisateur` déclencherait sinon une récursion infinie (erreur `stack depth limit exceeded`, constatée en test).
**Écarté :** dupliquer la logique dans chaque politique.

## 08.12.2026 — Audit des modifications par triggers PostgreSQL, lectures par l'application

**Décision :** un trigger `AFTER INSERT/UPDATE/DELETE` sur chaque table métier écrit dans `journal_audit` (état avant/après, acteur, requête lus dans `app.*`). Les lectures de fiche et les événements de session passent par `src/lib/audit`.
**Raison :** atomique avec la modification, impossible à oublier, valable pour du SQL direct et pour Windmill ; un hook Prisma ne couvre ni les requêtes brutes ni les écritures hors ORM, et ne peut pas lire l'état avant de façon atomique dans un pool en mode transaction.
**Point d'attention :** les futures tables à sensibilité santé, salaire ou fiscal devront masquer ces colonnes dans `avant`/`apres` (à traiter dans la migration qui les crée).
**Écarté :** extension Prisma `$allOperations` pour l'audit.
