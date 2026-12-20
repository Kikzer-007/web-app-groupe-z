# Plan — Prérequis du pilote restreint

Statut : **proposition du 20.12.2026**, à valider ; P-5, P-6 et P-7 tranchées le 20.12.2026 ; P-1 en suspens. Ordre retenu le 18.12.2026 : FMS lot 2 complet (fait), puis ce plan, puis les lots 3 à 5. Le pilote est le premier usage de **données réelles** : jusqu'ici, tout tourne sur des données fictives.

## 1. Point de départ (20.12.2026)

**Prêt dans le code**

- Phases 0, 1 et 3A, FMS lots 0, 1 et 2 : livrés, recettés, tous les tests verts.
- Image Docker et `docker/compose.prod.yml` pour un hébergeur suisse ; déploiement automatique vers Vercel (Francfort) et Supabase (Zurich) dans `.github/workflows/deploy-test.yml`, **jamais lancé**.
- Garde-fous de production déjà en place : `src/env.ts` refuse le serveur OIDC fictif et le courriel « fichier » quand `APP_ENV=production` ; le seed refuse de tourner en production ; double authentification exigée par défaut.
- Super-administrateur : `scripts/super-admin.ts` (deux au minimum en production).

**Pas prêt**

1. **Aucun environnement ne peut recevoir de données réelles.** Le seul déploiement prévu (`deploy-test.yml`) charge les données fictives à chaque passage : il ne doit jamais recevoir de vrai client.
2. **Les référentiels de départ ne vivent que dans le seed.** Entités, rôles, listes métier, durées de conservation, rubriques du dossier permanent, règles : en production, sans seed, la base serait vide. Et le seed réécrit les droits des rôles à chaque passage : en production, il effacerait les réglages faits dans l'application.
3. **Pas d'import des clients** : la saisie se fait à la main, fiche par fiche.
4. **Exploitation non décrite** : sauvegardes jamais restaurées, pas d'alerte en cas d'erreur, pas de procédure de retour arrière.
5. **Décisions et comptes à ton niveau** : hébergement, comptes, domaine, enregistrement Entra (Q3, Q6, Q9, Q10).

## 2. Objectif

Mettre **2 à 3 collaborateurs de la fiduciaire** sur **10 à 20 vrais clients**, pendant **4 à 6 semaines**, dans un environnement de production séparé, sauvegardé, surveillé, et conforme à la nLPD. Les retours du pilote orientent les lots 3 à 5.

Le pilote couvre ce qui sert chaque jour en fiduciaire : clients, mandats, contacts, tâches, processus, échéances, saisie et validation du temps. Il ne couvre pas les intégrations (phase 2), l'espace client (phase 3B), ni les comptes locaux (qui attendent la boîte d'envoi Q30 : les collaborateurs pilotes se connectent avec Microsoft).

## 3. Principes

- **Deux mondes étanches.** La production reçoit les vraies données et rien d'autre ; le développement, les tests automatiques et l'environnement de test gardent uniquement des données fictives. Bases, stockages, secrets et comptes distincts ; aucune copie de la production vers un autre environnement.
- **Rien de réel dans le dépôt.** Les fichiers d'import des clients pilotes restent hors du dépôt (comme les correspondances de la reprise des mandats) ; le dépôt ne contient que des modèles vides et des exemples fictifs.
- **Mise en production volontaire.** La production ne se déploie pas à chaque commit : un déploiement par lancement manuel, d'une version taguée, après la CI verte.
- **Aucun réglage écrasé.** Les scripts qui touchent la production n'ajoutent que ce qui manque ; ils ne réécrivent jamais un réglage fait dans l'application.
- **À blanc d'abord.** Chaque script de production affiche son rapport sans rien écrire, et n'écrit qu'avec `--executer` (comme `npm run mandats:reprise`).
- **Prouvé avant le pilote.** Une restauration de sauvegarde réussie et une recette sur la production (avec un client fictif, effacé ensuite) précèdent le premier vrai client.

## 4. Ce qui dépend de toi et de votre informatique (étape P.0)

| #   | Quoi                                                                                                                                                                 | Avec qui        | Bloque |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- | ------ |
| 1   | Choix de l'hébergement du pilote (P-1)                                                                                                                               | toi             | tout   |
| 2   | Comptes au nom du groupe (Q10) : hébergeur, base, stockage ; facturation et accès partagés                                                                           | toi             | P.1    |
| 3   | Contrats de sous-traitance (DPA) signés avec chaque fournisseur qui voit les données                                                                                 | toi             | P.6    |
| 4   | Domaine de production (P-2) et son certificat                                                                                                                        | informatique    | P.1    |
| 5   | Enregistrement de l'application dans Entra ID : tenant ID, client ID, secret, URI de redirection ; MFA imposée par accès conditionnel ; revendication `amr` (Q3, Q9) | informatique    | P.1    |
| 6   | Équipe pilote, clients pilotes, date de départ (P-4)                                                                                                                 | toi             | P.7    |
| 7   | Contenus réels : prestations fiduciaires (L1-5), 2 ou 3 processus (L2-5), textes de consentement validés                                                             | toi, fiduciaire | P.2    |

Je ne crée aucun compte et ne saisis aucun secret : je fournis les listes, les commandes et la vérification.

## 5. Ce que je code ou rédige

### P.1 — Environnement de production séparé

- Nouveau déploiement `deploy-production.yml` : lancement manuel seulement, sur une version taguée (`v2026.12.x`) dont la CI est verte ; migrations avec le rôle propriétaire ; **pas de seed** ; vérification de `/api/health` ; environnement GitHub `production` protégé (approbation requise).
- Garde-fous de démarrage en plus (`src/env.ts`, `APP_ENV=production`) : `CRON_SECRET` obligatoire, `AUTH_MFA_EXIGER=false` refusé, `DOCUMENTS_STOCKAGE=local` refusé sur Vercel, `APP_URL` en HTTPS.
- Bannière discrète « Environnement de test – données fictives » sur tout environnement qui n'est pas la production, pour qu'on ne se trompe jamais d'onglet.
- En-tête Content-Security-Policy (aujourd'hui absent), testé sur toutes les pages.
- README, section Déploiement : la mise en place de la production pas à pas, sur le modèle de celle du test.

### P.2 — Amorçage des référentiels (`npm run prod:amorcer`)

- Extrait du seed les seuls référentiels : entités, rôles de départ avec leurs droits et périmètres, listes métier, durées de conservation (Q15), rubriques du dossier permanent, activités internes, règles de départ (désactivées), textes de consentement.
- **N'ajoute que ce qui manque** : un rôle déjà présent garde ses droits ; un texte de consentement déjà publié n'est pas modifié. Le seed de développement continue d'appeler les mêmes fonctions, puis ajoute le fictif.
- À blanc par défaut ; rapport de ce qui serait créé ; journalisé (acteur « système »).
- Référentiels réels hors dépôt : prestations (L1-5) et modèles de processus (L2-5) se saisissent dans l'application (écrans existants), ou s'importent depuis un fichier JSON hors dépôt au format documenté.
- Tests : à blanc n'écrit rien ; deux passes n'ajoutent rien ; un rôle modifié dans l'application n'est pas écrasé ; aucune donnée fictive créée.

### P.3 — Import des clients pilotes (`npm run clients:importer`)

- Modèle Excel/CSV vide dans le dépôt (`docs/modeles/import-clients.xlsx`) : personne physique ou morale, coordonnées, entités, conseiller, mandat fiduciaire (prestations, équipe), contacts.
- À blanc par défaut : validation de chaque ligne (mêmes règles que l'écran d'ouverture), **détection des doublons** (même moteur que l'ouverture), rapport des erreurs ligne par ligne.
- `--executer` : crée clients, relations, affectations, mandats et contacts dans une transaction par client ; journalisé ; rejouable sans doublon (clé : référence de la ligne).
- Le fichier réel reste hors du dépôt ; les tests utilisent un fichier fictif.
- Si l'équipe préfère la saisie à la main pour 10 à 20 clients (P-5), cette étape se réduit à une fiche de saisie dans le guide.

### P.4 — Exploitation : sauvegardes, surveillance, retour arrière

- **Sauvegardes** : base (sauvegarde quotidienne de l'hébergeur et, selon P-1, restauration à un instant donné) et documents (copie quotidienne du stockage). Script `npm run sauvegarde:verifier` : restaure la dernière sauvegarde dans une base jetable, compare les comptes par table et l'intégrité du journal d'audit, puis l'efface.
- **Une restauration réelle**, chronométrée, avant le pilote, consignée dans `docs/exploitation.md`.
- **Surveillance** : `/api/health` surveillé de l'extérieur ; chaque passage des tâches planifiées (règles, relances, processus) écrit son bilan ; une erreur ou un passage manqué déclenche une alerte (destinataire : P-8).
- **Retour arrière** : redéployer la version précédente ; les migrations du pilote restent additives (pas de suppression de colonne pendant le pilote) pour que l'ancienne version tourne sur la nouvelle base.
- `docs/exploitation.md` : déploiement, retour arrière, restauration, rotation des secrets, nomination des super-administrateurs, réaction à un incident (dont la notification d'une violation de données au PFPDT).

### P.5 — Revue de sécurité avant données réelles

- Relecture de toutes les politiques RLS et des permissions par rôle sur la production amorcée (pas de rôle trop large, aucune permission de développement).
- Correction de l'écriture refusée par la RLS repérée dans les journaux (journal d'audit au refus sans session du PDF de consentement).
- Audit des dépendances (`npm run audit:prod`), recherche de secrets (gitleaks), en-têtes de sécurité vérifiés sur l'URL de production.
- Limitation de débit sur les routes de connexion et d'export ; plafond d'export vérifié.
- Rapport dans `docs/rapports/securite-pilote.md`, avec ce qui reste accepté et pourquoi.

### P.6 — Conformité nLPD

- **Registre des activités de traitement** (art. 12 nLPD) pour la web-app : finalités, catégories de données (dont données sensibles : santé, salaire, fiscal), destinataires, sous-traitants et pays (Suisse, et UE selon P-1), durées de conservation (Q15), mesures de sécurité.
- **Liste des sous-traitants** avec leur DPA et le lieu des données : hébergeur, base, stockage, Microsoft (connexion), GitHub (code seulement, aucune donnée client).
- **Information des collaborateurs pilotes** (journalisation de leurs actions, saisie du temps).
- **Analyse d'impact** (art. 22 nLPD) : je prépare une proposition ; à faire valider par la direction ou votre conseil, vu les données sensibles.
- Textes de consentement validés (aujourd'hui « contenu de travail » dans le seed).

### P.7 — Recette du pilote et ouverture

- `docs/recette/pilote.md` : liste « go / no-go » (chaque point de P.0 à P.6 coché, avec sa preuve).
- **Recette sur la production** avec un client fictif « Pilote Recette » : ouverture, mandat, tâches, temps, export, export nLPD, puis **effacement nLPD** et vérification qu'il n'en reste rien.
- **Guide court** pour l'équipe pilote (`docs/guide-pilote.md`) : connexion, Ma semaine, Mes tâches, mandat, signaler un problème.
- Ouverture : tous les modules ouverts (P-6), nomination des comptes, import ou saisie des clients pilotes, puis un point hebdomadaire de retours (fiche de retours dans l'application ou tableau partagé).

## 6. Étapes et branches

| Étape | Branche               | Contenu                                                | Attend                            |
| ----- | --------------------- | ------------------------------------------------------ | --------------------------------- |
| P.0   | —                     | Décisions, comptes, Entra, DPA (§ 4)                   | toi                               |
| P.1   | `pilote/production`   | Déploiement de production, garde-fous, bannière, CSP   | P-1 pour le cible ; codable avant |
| P.2   | `pilote/amorcage`     | Amorçage des référentiels                              | rien                              |
| P.3   | `pilote/import`       | Import des clients pilotes                             | P-5                               |
| P.4   | `pilote/exploitation` | Sauvegardes, vérification, surveillance, docs          | P-1, P-8                          |
| P.5   | `pilote/securite`     | Revue de sécurité et corrections                       | rien                              |
| P.6   | `pilote/conformite`   | Registre, sous-traitants, analyse d'impact (documents) | P-1                               |
| P.7   | `pilote/recette`      | Recette sur la production, guide, ouverture            | P.0 à P.6                         |

P.2 et P.5 peuvent commencer tout de suite ; P.1 aussi, sauf le branchement sur l'hébergeur choisi.

## 7. Hors pilote

- Intégrations Abacus, Brokinsoft, Odoo, Zammad (phase 2, Q19 à Q28).
- Espace client, bons et rabais (phase 3B, Q30, Q35, D6).
- Comptes locaux pour des personnes hors du tenant Microsoft (attendent la boîte d'envoi, Q30).
- Lots 3 à 5 : plans rédigeables pendant le pilote, codés avec ses retours.

## 8. Questions ouvertes

- **P-1 (bloquant) : hébergement du pilote.**
  - _A._ Vercel (Francfort) + Supabase (Zurich), comme le test, dans des projets de production distincts. Prêt dans le code ; offres payantes nécessaires (l'offre gratuite de Vercel exclut l'usage commercial et limite les tâches planifiées ; Supabase ne garde de sauvegardes que dans l'offre payante, à confirmer à la souscription). L'application tourne en Allemagne (pays reconnu adéquat par le Conseil fédéral), la base et les documents restent en Suisse ; DPA des deux fournisseurs à signer.
  - _B._ Un serveur chez un hébergeur suisse (Infomaniak, Exoscale…) avec l'image Docker : tout en Suisse, mais les sauvegardes, les mises à jour du système et la surveillance sont à votre charge ou à celle de Netzys.
  - **Recommandation :** A pour le pilote (prêt, sauvegardes gérées), avec bascule vers B avant l'ouverture à tout le groupe si vous voulez tout en Suisse ; l'image Docker est prête pour ce jour-là.
  - **Réponse (20.12.2026) : en suspens.** Vercel et Supabase en offre gratuite pour l'instant, Infomaniak à la mise en service. Avant le premier vrai client, trancher entre le pilote directement chez Infomaniak (recommandé : tout en Suisse, pas de déménagement des données) et l'offre gratuite avec une sauvegarde quotidienne à nous, les tâches planifiées une fois par jour et le risque des conditions d'usage non commercial de Vercel. Les étapes P.2, P.3, P.5 et P.6 n'en dépendent pas.
- **P-2 : domaines.** Production (ex. `app.groupe-z.ch`) et test (ex. `test.groupe-z.ch`).
- **P-3 : comptes.** Qui crée les comptes de l'hébergeur au nom du groupe, et qui en garde les accès (deux personnes au moins) ?
- **P-4 : équipe et clients pilotes.** Qui (2 à 3 collaborateurs de la fiduciaire, dont un responsable de mandat), quels clients (10 à 20, idéalement sans données de santé au début), quelle date de départ ?
- **P-5 : clients pilotes importés ou saisis à la main ?** Recommandation : import, car il resservira à l'ouverture à tout le groupe. **Réponse (20.12.2026) : import par fichier.**
- **P-6 : modules ouverts pendant le pilote.** Recommandation : clients, mandats, contacts, tâches, processus, échéances, temps, documents ; fermés : pipeline, courtage, accès en ligne, potentiel groupe. **Réponse (20.12.2026) : tous les modules livrés sont ouverts.** Les droits restent ceux des rôles : un collaborateur fiduciaire ne voit que ce que son rôle permet.
- **P-7 : règles d'automatisation.** Désactivées au départ, puis activées une à une avec l'équipe ? (recommandé) **Réponse (20.12.2026) : oui, désactivées au départ.**
- **P-8 : alertes d'exploitation.** Qui les reçoit, et par quel canal, tant que la boîte d'envoi (Q30) n'existe pas ? Recommandation : les notifications de l'hébergeur vers deux adresses de la direction ou de Netzys.
- **P-9 : fin du pilote.** Durée (4 à 6 semaines) et critères pour élargir : par exemple, aucun incident de données, temps saisis et validés chaque semaine, retours traités.
