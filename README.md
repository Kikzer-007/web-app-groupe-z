# Web-app groupe Z

Application interne du groupe Z (courtage en assurances, fiduciaire, Netzys informatique) : fiche client unique, automatisations entre entités, espace client. Elle ne remplace ni Brokinsoft, ni Abacus, ni Odoo, ni Zammad : chaque donnée a un seul logiciel maître et la web-app n'en reçoit que des copies en lecture seule via Windmill.

## Prérequis

- Node.js 22 (voir `.nvmrc`)
- npm 10
- Docker (base PostgreSQL locale, à partir de l'étape 2 de la phase 0)

## Installation

```bash
npm install
cp .env.example .env.local
npm run dev
```

L'application est servie sur http://localhost:3000.

## Scripts

| Commande                                  | Rôle                                            |
| ----------------------------------------- | ----------------------------------------------- |
| `npm run dev`                             | serveur de développement                        |
| `npm run build` / `npm start`             | build et serveur de production                  |
| `npm run lint` / `npm run lint:fix`       | ESLint (règles Next, TypeScript, accessibilité) |
| `npm run format` / `npm run format:check` | Prettier                                        |
| `npm run typecheck`                       | `tsc --noEmit`                                  |
| `npm test`                                | tests unitaires (Vitest)                        |
| `npm run test:integration`                | tests d'intégration (base de données requise)   |
| `npm run test:e2e`                        | tests Playwright                                |
| `npm run check`                           | lint + typecheck + format, comme en CI          |

## Variables d'environnement

Validées au démarrage par `src/env.ts` (zod). L'application refuse de démarrer si une variable obligatoire manque.

| Variable                  | Obligatoire | Description                           |
| ------------------------- | ----------- | ------------------------------------- |
| `NODE_ENV`                | non         | `development`, `test` ou `production` |
| `APP_ENV`                 | non         | environnement logique, mêmes valeurs  |
| `APP_URL`                 | non         | URL publique de l'application         |
| `NEXT_TELEMETRY_DISABLED` | non         | `1` pour couper la télémétrie Next.js |

## Documentation

- `docs/plans/` : plan de chaque phase
- `docs/decisions.md` : choix techniques et leurs raisons
- `docs/questions.md` : questions ouvertes et réponses
- `docs/idees.md` : idées hors périmètre
- `docs/esquisses/` : esquisses d'écrans
