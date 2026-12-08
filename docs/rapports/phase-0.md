# Rapport de fin de phase 0 — Fondations

Date : 08.12.2026. Dépôt : `Kikzer-007/web-app-groupe-z`, branche `main` (une branche fusionnée par étape : `phase-0/init-projet`, `base-prisma`, `rls`, `audit`, `auth-sso`, `authz`, `layout`, `integration-api`, `seed-fictif`, `ci-deploiement`, `docs`).

## Ce qui a été livré

1. **Projet** : Next.js 16 (App Router), TypeScript strict, Tailwind 4, shadcn/ui, ESLint (règles d'accessibilité en erreur, règle locale `groupez/route-protegee`), Prettier, validation zod des variables d'environnement au démarrage.
2. **Base de données** : PostgreSQL 16 + Prisma 7, modèles `Entite`, `Role`, `RoleEntite`, `Utilisateur`, `Client` (squelette), `Affectation`, `JournalAudit`, tables better-auth ; cinq migrations versionnées ; deux rôles SQL (`groupez_migrator` propriétaire, `groupez_app` d'exécution sans contournement de RLS).
3. **SSO Entra ID avec 2FA** : better-auth + OpenID Connect (code + PKCE), vérification de la revendication `amr` (refus journalisé sinon), sessions en base (8 h glissantes, 12 h absolues), six rôles, nouvel arrivant inactif sans rôle. Serveur OIDC fictif pour le développement et les tests.
4. **Autorisation** : module unique `src/lib/authz` (décideur pur + matrice), `exiger()` pages, `avecAutorisation()` Server Actions, `withAuthz()` routes ; **RLS** PostgreSQL sur toutes les tables métier, contexte posé par transaction ; règle ESLint qui refuse une route API non protégée.
5. **Audit** : triggers SQL sur création / modification / suppression (avant / après, acteur, requête, IP), journalisation applicative des lectures de fiche, connexions, déconnexions, refus.
6. **Mise en page** : menu latéral et mobile dérivés des permissions, en-tête avec badges d'entité colorés, accueil, volets d'entité, pages 403 / 404 / erreur en français, WCAG 2.1 AA vérifié par axe-core.
7. **Environnements** : Dockerfile multi-étapes (exécution non privilégiée, sonde), compose test et prod, CI GitHub Actions complète (verte sur `main`), workflow de déploiement test Supabase + Vercel prêt à activer.
8. **Données fictives** : générateur déterministe fr_CH (18 collaborateurs, 60 clients, 133 affectations), seed idempotent, interdit en production.
9. **API interne** `/api/integration/*` : jeton de service avec rotation, limitation de débit, refus journalisés, `GET /api/integration/health` pour Windmill.

Tests : 65 unitaires, 28 d'intégration (RLS, audit, droits SQL), 26 de bout en bout (connexion, menus, cloisonnement API, API d'intégration, accessibilité). Documentation : `README.md`, `docs/decisions.md` (27 décisions), `docs/questions.md`, `docs/idees.md`, `docs/recette/phase-0.md`.

## Comment tester

Voir `docs/recette/phase-0.md` (pas à pas par critère). En résumé :

```bash
docker compose -f docker/compose.dev.yml up -d
npm install && cp .env.example .env.local
npm run db:migrate && npm run db:seed
npm run check && npm run test:unit && npm run test:integration && npm run build && npm run test:e2e
```

Puis, à la main : `npm run oidc:mock`, `npm run dev`, choisir un compte via `curl "http://localhost:9400/_connexion-sous?email=courtier@groupe-z.test&mfa=1"`, se connecter sur http://localhost:3000.

## Ce qui reste ouvert

- **Déploiement réel** (critère 4 de la recette) : la CI est verte mais le déploiement de test n'a pas encore tourné. Il faut créer le projet Supabase (Zurich) et le projet Vercel (Francfort), poser les secrets GitHub et la variable `DEPLOIEMENT_TEST_ACTIF=true` (README, section Déploiement). Ces comptes ne peuvent pas être créés depuis cette session.
- **Tenant Entra ID** (Q3, Q9) : enregistrement de l'application (redirect URI `https://<hôte>/api/auth/callback/microsoft-entra-id`), tenant ID, client ID et secret, et confirmation que les jetons portent `amr`. Jusque-là, seul le serveur OIDC fictif est testé.
- **Esquisses** (Q5) : `docs/esquisses/` est vide ; la mise en page actuelle est sobre et pourra être rapprochée des esquisses en phase 1.
- **Hébergement suisse définitif** (Q6) : Vercel + Supabase sont provisoires ; le Dockerfile et les fichiers compose sont prêts pour un hôte Docker suisse.
- **Activation des comptes** : en phase 0, un nouvel arrivant est activé par le seed ou en SQL ; l'écran d'administration est noté dans `docs/idees.md`.
- **Limitation de débit** : par instance (mémoire) ; une version partagée sera nécessaire pour le portail client (phase 3).
- **Vulnérabilité connue** : ReDoS dans `effect` via le CLI Prisma (jamais exécuté par l'application), exception documentée dans `audit-ci.jsonc`, à retirer dès le correctif Prisma.

## Pour la phase 1

Proposition : fiche client unique (lecture, création, modification auditées), affectations, premières tables `ext_*` alimentées par Windmill et file de validation. Plan à écrire dans `docs/plans/phase-1.md` et à faire valider avant tout code.
