# Recette — Phase 3, lot 3A « Automatisations et pilotage interne »

Chaque critère du brief de phase qui relève du lot 3A est repris avec sa preuve automatisée et la manière de le vérifier à la main. Les critères de l'espace client et des bons (lot 3B) seront dans `docs/recette/phase-3.md`. Les comptes et les clients sont fictifs (seed `prisma/seed.ts`, serveur OIDC fictif `scripts/oidc-mock.ts`) ; aucune donnée réelle.

## Préparation

```bash
docker compose -f docker/compose.dev.yml up -d
npm install && cp .env.example .env.local      # AUTH_OIDC_FOURNISSEUR=mock, DOCUMENTS_STOCKAGE=local
npm run db:migrate && npm run db:seed          # douze règles, événements et opportunités fictifs
npm run oidc:mock                              # terminal 1
npm run dev                                    # terminal 2 → http://localhost:3000
```

Choisir le compte que le serveur fictif « connectera » (avec MFA), puis ouvrir http://localhost:3000 et cliquer « Se connecter avec Microsoft » :

```bash
curl "http://localhost:9400/_connexion-sous?email=fiduciaire@groupe-z.test&mfa=1"
```

| Compte                        | Rôle           | Entités               | Écrans du lot 3A                                        |
| ----------------------------- | -------------- | --------------------- | ------------------------------------------------------- |
| `courtier@groupe-z.test`      | courtier       | Courtage              | Pipeline, Échéances, onglets Événements et Pièces       |
| `fiduciaire@groupe-z.test`    | fiduciaire     | Fiduciaire            | idem + Validation, carte Abacus de la fiche             |
| `informaticien@groupe-z.test` | informaticien  | Informatique (Netzys) | Pipeline, Échéances                                     |
| `backoffice@groupe-z.test`    | back-office    | les trois             | Règles d'automatisation (lecture)                       |
| `direction@groupe-z.test`     | direction      | les trois             | Règles d'automatisation (seuils, activation)            |
| `admin@groupe-z.test`         | administrateur | aucune                | Règles (depuis l'administration), Ordres externes, nLPD |

Pour les appels d'API de service : `INTEGRATION_SERVICE_TOKEN` de `.env.local` (`Authorization: Bearer …`).

## Critères du brief (lot 3A)

### 1. Saisir un premier salarié dans la paie de test crée l'opportunité chez le courtier en moins d'une heure

**Automatique** : `tests/e2e/evenements-regles.spec.ts` (premier test) : un fiduciaire signale une entrée de salarié sur la fiche ; les règles déclenchées s'affichent dans l'onglet Événements ; le courtier trouve trois opportunités _détectées_ (LAA, LPP, perte de gain) dans son pipeline, en moins d'une minute. `tests/e2e/integration-api.spec.ts` (« événements : dépôt idempotent… ») joue le même événement par `POST /api/integration/evenements`, comme le fera la synchronisation de la paie : traitement immédiat, doublon ignoré, client inconnu signalé. Côté base : `tests/integration/moteur-regles.test.ts` (9 : premier salarié, révocation, rejeu, seuils, alertes à deux cibles, prime facturée, société créée, journal, RLS du moteur), `tests/integration/saisie-evenements.test.ts` (4), `tests/unit/moteur-regles.test.ts` (23 cas : une condition et une action par règle), `tests/unit/evenements.test.ts` (8 schémas).

**À la main** (`fiduciaire@groupe-z.test`) :

1. Ouvrir une fiche société suivie par la Fiduciaire dont le consentement « partage intra-groupe » est signé (onglet Consentements), onglet _Événements_ → « Signaler un événement », type « Entrée d'un salarié », nom fictif, date d'entrée du jour, « nombre de salariés après » = 1 → enregistrer. Noter l'heure.
2. L'événement apparaît avec, sous lui, chaque règle évaluée : « Premier salarié → assurances » _déclenchée_ (trois opportunités), « Entrée de salarié → annonce LPP/LAA » _déclenchée_ (tâche), « Poste de travail » _ignorée_ si le client n'a pas de relation Netzys active.
3. Se connecter en `courtier@groupe-z.test` → Pipeline : trois cartes _Détectée_ pour ce client (LAA, LPP, perte de gain), origine « règle », responsable = conseiller principal du client au courtage (ou le responsable par défaut de l'entité, réglé dans Administration → Entités, Q31). Délai constaté : quelques secondes.
4. Par l'API (ce que fera Windmill) : rejouer le `curl` de la section « Événements métier » du README avec `cleExterne` nouvelle → `crees: 1` ; le renvoyer → `doublons: 1`, rien de créé en double.

**À rejouer à la reprise de la phase 2** : saisie réelle dans la paie Abacus de test et observation du délai (synchronisation puis moteur).

### 2. Révoquer le consentement d'un client bloque toutes ses règles

**Automatique** : `tests/integration/moteur-regles.test.ts` (« consentement révoqué : toutes les règles sont ignorées, rien n'est créé ») : douze événements sur un client consentant → déclenchements _créés_ ; révocation ; les mêmes événements → `ignore_sans_consentement` sur chaque règle, aucune tâche ni opportunité. `tests/e2e/evenements-regles.spec.ts` : l'écran des règles affiche le sort de chaque déclenchement ; `tests/e2e/consentements.spec.ts` : la révocation sur la fiche.

**À la main** :

1. `courtier@groupe-z.test` : fiche d'un client consentant, onglet Consentements → « Révoquer » avec motif.
2. `fiduciaire@groupe-z.test` : même fiche, signaler une « Entrée d'un salarié ». Sous l'événement, chaque règle porte « ignorée : consentement intra-groupe absent ». Pipeline du courtier : aucune nouvelle carte ; Mes tâches : rien.
3. `direction@groupe-z.test` : Règles d'automatisation → une règle → les derniers déclenchements montrent la ligne _ignorée sans consentement_ ; export CSV disponible.

### 3. Une pièce comptable rejetée n'arrive jamais dans Abacus ; une pièce validée y arrive avec la trace de qui l'a validée

**Automatique** : `tests/integration/validation.test.ts` (6) : la règle « prime facturée » crée l'élément dans la file ; _valider_ crée un `ordre_externe` `en_attente` avec `approuve_par_id`, `approuve_le` et la charge utile figée ; _modifier_ garde le diff ; _rejeter_ exige un motif et ne crée aucun ordre ; le cycle Windmill `pris_en_charge → echec` ramène la pièce dans la file avec le message, puis `confirme` ; les valeurs de salaire sont invisibles sans `sensibilite.salaire.lire`. `tests/e2e/validation.spec.ts` (2) : l'écran complet, les routes `GET /api/integration/ordres` et `PATCH /api/integration/ordres/[id]`, l'écran des ordres de l'administrateur, le refus au courtier. `tests/unit/validation.test.ts` (21 : schémas des quatre types, transitions des ordres, charge utile, diff, résumé).

**À la main** (`fiduciaire@groupe-z.test`) :

1. Validation → « Nouvel élément », type « Pièce comptable », n° groupe d'un client suivi par la Fiduciaire → « Ajouter à la file ». Dans le détail, corriger le montant (par ex. `1'250.00`), compte de débit, code TVA → « Modifier et valider ». Message « Élément corrigé (n champs) et validé : ordre Abacus en attente » ; le détail montre le tableau « Champs corrigés » (proposé / envoyé) et « Ordre Abacus : en attente ».
2. Ajouter une seconde pièce et la **rejeter** avec un motif : « Élément rejeté : aucun ordre n'est créé ». `admin@groupe-z.test` → Administration → Ordres externes : un seul ordre, pour la première pièce, avec le nom du valideur et l'horodatage.
3. Simuler Windmill : `curl -H "Authorization: Bearer $INTEGRATION_SERVICE_TOKEN" "http://localhost:3000/api/integration/ordres?statut=en_attente"` renvoie l'ordre avec `approuvePar` et `chargeUtile` figée ; `PATCH …/ordres/<id>` avec `{"statut":"echec","message":"Compte 6300 inexistant"}` → la pièce revient dans la file avec ce message ; la valider à nouveau crée un second ordre ; `PATCH` `{"statut":"confirme","identifiant":"P-2026-0042"}` → ordre _confirmé_ avec l'identifiant Abacus.
4. Depuis une fiche société suivie par la Fiduciaire, onglet Aperçu, carte _Abacus_ : « Créer l'adresse dans Abacus » propose l'adresse préremplie dans la file ; une seconde proposition du même type est refusée tant que la première attend.

**À rejouer à la reprise de la phase 2** : script Windmill d'écriture (`abacus/ecrire.ts`, utilisateur de service Abacus distinct, Q34) et réponse réelle d'Abacus sur l'ordre.

### 4. L'entrée d'un salarié dans la paie de test crée la tâche Netzys de préparation du poste

**Automatique** : `tests/integration/moteur-regles.test.ts` (« premier salarié : … Netzys ignoré faute de service ») vérifie le sort des deux cas : sans relation Netzys active, la règle est _ignorée (condition)_ ; `tests/unit/moteur-regles.test.ts` (règle « poste de travail » : tâche « Poste de travail et comptes » à J-3 avant l'entrée, destinataire informaticien affecté sinon responsable par défaut de Netzys).

**À la main** : choisir une fiche dont la relation Informatique est _active_ (onglet Aperçu, services par entité), signaler en `fiduciaire@groupe-z.test` une « Entrée d'un salarié » avec une date d'entrée à J+10 ; en `informaticien@groupe-z.test`, Mes tâches contient « Poste de travail et comptes — <nom du salarié> », échéance J+7 (J-3 avant l'entrée), priorité normale, origine « règle Poste de travail ».

**À rejouer à la reprise de la phase 2** : saisie réelle dans la paie de test.

## Livrables du lot 3A, vérifiés aussi

| Livrable                                          | Preuve automatisée                                                                                                                                    | À la main                                                                                                                                                                                                    |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Modèle de données et RLS de la phase 3            | `tests/integration/rls-phase3.test.ts` (13), `moteur-regles.test.ts`, `validation.test.ts`                                                            | Un courtier ne voit pas un événement de la Fiduciaire tant qu'aucune règle ne l'a déclenché vers le Courtage ; un collaborateur n'écrit jamais un déclenchement ; une valeur de salaire exige la permission. |
| Écran des règles d'automatisation                 | `tests/e2e/evenements-regles.spec.ts` (4), `tests/integration/saisie-evenements.test.ts`, `tests/unit/regles-api.test.ts`, `catalogue-regles.test.ts` | Direction : modifier un seuil (CHF, %, jours), désactiver puis réactiver, lire les déclenchements, export CSV ; courtier refusé ; administrateur depuis l'administration.                                    |
| Saisie d'un événement et onglet Événements        | `tests/e2e/evenements-regles.spec.ts`, `tests/unit/saisie-evenements.test.ts` (7)                                                                     | Types limités aux entités du collaborateur ; saisie invalide refusée avec le champ en cause ; sans JavaScript.                                                                                               |
| Pipeline, recommandations internes                | `tests/e2e/pipeline.spec.ts` (2), `tests/integration/opportunites.test.ts` (7), `tests/unit/opportunites.test.ts` (12)                                | Avancer par menu « Déplacer vers » (clavier) ou glisser-déposer ; perte avec motif ; signature → service ajouté à la fiche ; recommander à une autre entité et n'en voir que le statut.                      |
| Échéances, calendrier, relances, pièces           | `tests/e2e/echeances.spec.ts`, `tests/integration/echeances.test.ts` (5), `tests/unit/echeances.test.ts` (13)                                         | Créer une échéance → relances J-30/J-10/J-3 client, J-7/J collaborateur ; déplacer la date ; `GET /api/cron/relances` envoie (fournisseur `journal`) ; demander, joindre, refuser, valider une pièce.        |
| File de validation et ordres externes             | voir critère 3                                                                                                                                        | voir critère 3                                                                                                                                                                                               |
| Potentiel groupe                                  | `tests/unit/potentiel.test.ts` (8), `tests/integration/liste-clients.test.ts` (filtre), `tests/e2e/clients.spec.ts`, `fiche-client.spec.ts`           | Fiche : pastille « Potentiel groupe : n / m », panneau détail (détenus, manquants, opportunités ouvertes) ; liste : colonne et filtre « Potentiel élevé ».                                                   |
| nLPD étendue aux tables de la phase 3             | `tests/integration/nlpd.test.ts` (5), `tests/unit/nlpd.test.ts` (9)                                                                                   | Administration → nLPD : le contenu du dossier compte événements, déclenchements, opportunités, échéances, relances, pièces, éléments et ordres ; export et effacement les couvrent.                          |
| API de service (Windmill) et planification Vercel | `tests/e2e/integration-api.spec.ts` (8), `tests/e2e/cloisonnement-api.spec.ts`                                                                        | Jeton obligatoire, rotation, limite de débit (429 + Retry-After), `regles/executer`, `relances/envoyer`, `ordres` ; `CRON_SECRET` pour `/api/cron/*`.                                                        |
| Accessibilité WCAG 2.1 AA                         | axe-core dans chaque spec e2e du lot (règles, pipeline, échéances, validation, fiche, liste)                                                          | Navigation au clavier sur le pipeline (menu « Déplacer vers »), formulaires sans JavaScript, panneau `<details>` du potentiel.                                                                               |

## Tout lancer

```bash
npm run check && npm run test:unit && npm run test:integration && npm run build && npm run test:e2e && npm run audit:prod
```

État au 09.12.2026 : 266 tests unitaires, 134 d'intégration et 58 de bout en bout verts en local. En CI, le test e2e de l'accueil échoue depuis la fusion de l'étape 7 (compte de tâches du courtier) ; cause à établir.
