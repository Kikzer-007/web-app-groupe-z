# Application « Fiscalité PP » (déclarations fiscales des personnes physiques)

> Statut : **idée, architecture proposée**. Rien n'est codé. Le cahier des charges fonctionnel est le [prompt initial](fiscalite-pp-prompt-v1.md), conservé tel quel.

## L'idée en une phrase

Un assistant de production fiscale (dossiers par année, documents, extraction IA validée par un humain, comparaison N / N-1, contrôles, synthèse pour Dr. Tax ou VaudTax) qui **se branche sur la web-app** pour en reprendre les clients et les collaborateurs, mais qui reste **une application à part**, revendable en marque blanche à d'autres fiduciaires.

## Le principe : une application indépendante, pas un module de la web-app

Si on code « Fiscalité PP » comme les autres modules (tables dans la même base Prisma, pages sous `src/app/(app)`, permissions dans `module` / `permission`), elle ne pourra jamais être installée chez une autre fiduciaire sans emporter toute la web-app Groupe Z. On inverse donc le sens :

```
            ┌──────────────────────────────┐
            │   Application Fiscalité PP   │   son code, sa base, son stockage,
            │  (multi-fiduciaire, thème)   │   ses rôles, sa marque
            └──────────────┬───────────────┘
                           │  « connecteur » (une interface, plusieurs adaptateurs)
          ┌────────────────┼──────────────────┐
          ▼                ▼                  ▼
  Web-app Groupe Z    Saisie manuelle /    Autre logiciel d'une
  (API d'intégration)  import CSV          fiduciaire cliente
```

**Règle d'or : l'application fiscale ne connaît pas la web-app.** Elle connaît un _contrat_ (« donne-moi les clients, les collaborateurs, qui gère quel mandat »). La web-app est un fournisseur de ce contrat parmi d'autres.

## Les sept points qui garantissent l'indépendance

### 1. Code et déploiement séparés

- Dépôt (ou au minimum dossier `apps/fiscalite` d'un monorepo) **à part**, déployé séparément, avec sa propre URL (par exemple `fiscal.groupe-z.ch`).
- Aucun `import` de `src/lib/...` de la web-app. Ce qui doit être partagé (types du contrat, éventuellement composants d'interface) vit dans un paquet commun versionné.
- Même pile technique que la web-app (Next.js, Prisma, PostgreSQL, Tailwind) : l'équipe la connaît, et on réutilise les _façons de faire_ (RLS, audit, tests), pas le code lui-même.

### 2. Base de données et stockage propres

- Base PostgreSQL séparée (ou au minimum un schéma séparé avec un rôle de connexion distinct). La web-app ne lit jamais les tables fiscales, et inversement.
- Stockage des documents fiscaux séparé (bucket ou dossier dédié), chiffré, hébergé en Suisse.
- **Multi-fiduciaire dès le départ** : chaque table porte un `cabinet_id` (le « locataire ») et la RLS PostgreSQL isole les cabinets, comme la web-app isole déjà les entités. Groupe Z n'est que le premier cabinet.

### 3. Les clients : une copie minimale reliée, pas un doublon

Le prompt dit « ne duplique pas le référentiel clients ». En marque blanche, on ne peut pas non plus _lire_ directement la base de la web-app. Le compromis :

- La table `contribuable` de l'application fiscale ne garde que le nécessaire fiscal (nom, prénom, date de naissance, adresse, commune, état civil, enfants…) **plus une référence externe** : `source = "webapp-groupe-z"`, `reference_externe = <id du client>`.
- Ces données sont **historisées par année fiscale** (le prompt le demande : l'état civil au 31.12 de l'année compte, pas celui d'aujourd'hui). C'est donc une donnée fiscale à part entière, pas une copie inutile.
- Elle est **alimentée** par le connecteur (synchronisation à l'ouverture du dossier, puis à la demande ou par événement), et reste modifiable dans l'application quand une fiduciaire n'a pas de connecteur.

### 4. Le connecteur avec la web-app Groupe Z

Côté application fiscale, une interface unique, par exemple :

```ts
interface SourceClients {
  chercherClients(recherche: string): Promise<ClientExterne[]>;
  lireClient(reference: string): Promise<ClientExterne>;
  lireCollaborateurs(): Promise<CollaborateurExterne[]>;
  lireGestionnaire(reference: string): Promise<string | null>; // responsable du mandat
}
```

avec trois adaptateurs : **web-app Groupe Z**, **saisie manuelle** (aucune source), **import CSV** (autres fiduciaires au début).

Côté web-app, on **ajoute une API de lecture** à côté de l'API d'intégration existante (`src/app/api/integration/…`, protégée par jeton de service comme pour Windmill) : clients PP, collaborateurs, mandats fiduciaires et leur responsable. Seules les données nécessaires sortent, et seulement pour les clients qui ont un mandat fiduciaire (et le consentement adéquat, à vérifier avec les règles nLPD de la web-app).

Dans l'autre sens, l'application fiscale peut **renvoyer des événements** à la web-app (« dossier fiscal 2026 finalisé », « pièces manquantes ») via l'API d'événements existante (`/api/integration/evenements`), ce qui permet aux règles d'automatisation de la web-app de créer une tâche ou une échéance. La web-app n'a jamais besoin de connaître le détail fiscal.

### 5. Connexion et droits

- L'application fiscale gère **ses propres rôles** (administrateur, responsable fiscal, gestionnaire, collaborateur, contrôleur) et **ses propres permissions** (consulter, créer, modifier, supprimer, importer, valider les données, validation finale, exporter), par cabinet. C'est indispensable pour la marque blanche : une autre fiduciaire n'a pas nos rôles.
- **Connexion unique (SSO) par OIDC** : pour Groupe Z, le même Microsoft Entra ID que la web-app, donc un collaborateur n'a pas de second mot de passe. Une autre fiduciaire branche son propre fournisseur (Entra, Google) ou utilise des comptes locaux avec double authentification.
- Le lien entre un compte et ses droits se fait par l'adresse e-mail ou par les groupes Entra (par exemple groupe « Fiscalité – contrôleurs » → rôle contrôleur). On ne reprend pas les permissions de la web-app.
- Cela adapte le point 7 du prompt (« respecter le système de permissions existant ») : on reprend sa **logique** (permissions côté serveur, RLS, activation par module, journal d'audit), pas sa table.

### 6. Marque blanche

- Thème par cabinet : logo, couleurs, polices, nom affiché, adresse d'envoi des courriels, mentions légales du PDF de synthèse. Ce sont les mêmes jetons CSS que la refonte UX de la web-app (`--action`, `--fond`, `--radius`, polices titre et texte), mais lus depuis la configuration du cabinet au lieu d'être fixés à la charte Groupe Z.
- Cela adapte le point 11 du prompt (« reprendre intégralement le design system ») : Groupe Z voit sa charte, une autre fiduciaire voit la sienne, avec la même ergonomie.
- Aucun texte « Groupe Z » codé en dur ; libellés dans un fichier de traductions (français d'abord, allemand plus tard pour les autres cantons).

### 7. Ce qui est propre au cabinet, et ce qui est commun

| Commun à tous les cabinets (fourni par l'éditeur)                                      | Propre à chaque cabinet                              |
| -------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| Paramétrage fiscal versionné (cantons, années, barèmes, plafonds, sources officielles) | Clients, dossiers, documents, données extraites      |
| Catégories documentaires, rubriques de la déclaration                                  | Utilisateurs, rôles, groupes                         |
| Modèles d'extraction IA (certificat de salaire, 3e pilier…)                            | Thème, logo, textes, modèle du PDF de synthèse       |
| Règles de contrôle de base                                                             | Seuils d'alerte N / N-1, règles de contrôle ajoutées |
| Connecteurs disponibles                                                                | Connecteur choisi et ses réglages (jeton, URL)       |

## Comment on l'intègre visuellement dans la web-app

Pour un collaborateur Groupe Z, cela doit sembler être un seul outil :

- une entrée **« Fiscalité PP »** dans le menu de la web-app (section « Mon travail »), visible selon une permission de la web-app, qui ouvre l'application fiscale (même onglet, connexion unique, donc aucun nouvel écran de connexion) ;
- sur la **fiche client** (onglet Fiduciaire) et la **fiche mandat**, un encart « Déclaration fiscale 2026 : en préparation, 3 pièces manquantes » avec un lien direct vers le dossier. L'encart lit un petit résumé exposé par l'application fiscale (statut, nombre d'alertes), pas les données fiscales ;
- même charte graphique, puisque le thème du cabinet Groupe Z reprend celle de la web-app.

On évite l'intégration par `iframe` (accessibilité, double défilement, sécurité des cookies) : de simples liens profonds suffisent.

## Ce que la web-app a déjà, et qu'on réutilisera comme modèle (pas comme code)

- **Multi-entités et RLS** → même mécanique pour isoler les cabinets.
- **API d'intégration à jeton de service** (`withServiceToken`) et API d'événements idempotente → base du connecteur.
- **Documents** (dépôt, stockage, conservation, nLPD) → même exigences ; la phase 1 avait écarté le chiffrement applicatif, à prévoir ici d'emblée.
- **Journal d'audit**, échéances et relances, demande de pièces → les pièces fiscales manquantes peuvent être demandées au client via la web-app grâce à un événement.
- **Refonte UX direction A** (pastilles de modules, fenêtres guidées, carte de complétude) → même vocabulaire visuel.
- Idées proches : [Pièces manquantes](pieces-manquantes.md) (rapprochement de justificatifs) et la future intégration Outlook ; à mutualiser si les deux avancent.

## Points de vigilance

- **IA et confidentialité** : aucun document fiscal envoyé à un service d'IA externe sans validation (hébergement, contrat de traitement, absence d'entraînement sur les données). Prévoir l'IA derrière une interface `ExtracteurDocument` pour pouvoir changer de fournisseur (modèle hébergé en Suisse ou dans l'UE, ou fournisseur choisi par chaque cabinet).
- **Responsabilité** : l'application prépare, elle ne déclare pas. Aucun calcul présenté comme officiel ; mention sur la synthèse PDF.
- **Formats Dr. Tax et VaudTax** : non connus aujourd'hui ; ne rien promettre avant de les avoir obtenus (voir les éditeurs).
- **Licence et revente** : pour la marque blanche, prévoir dès le départ qui héberge (nous en SaaS, ou chez la fiduciaire), la facturation par cabinet, et un contrat de sous-traitance nLPD pour chaque cabinet client.
- **Données de test** : uniquement des contribuables et documents fictifs, comme pour la web-app.

## Ordre proposé (quand on lancera)

1. **Décider** les questions ci-dessous, puis transformer cette fiche en plan dans `docs/plans/`.
2. **Côté web-app** (petit lot) : API de lecture des clients PP, collaborateurs et mandats, et un type d'événement « dossier fiscal » reçu. Testable seul.
3. **Application fiscale, phase 1 du prompt** (fondations) : dépôt, multi-cabinet, connexion OIDC, rôles, dossiers par année, contribuables synchronisés, documents.
4. Puis phases 2 à 5 du prompt, dans l'ordre, chacune testée et recettée.
5. **Intégration visuelle** dans la web-app (entrée de menu, encart sur la fiche client et la fiche mandat).

## Décisions prises

- **Hébergement (2026-12-16)** : par nous, sur le même serveur que la web-app. Les deux restent pourtant séparées sur ce serveur : un processus et une adresse propres (par exemple `fiscal.groupe-z.ch`), une base de données distincte avec son propre compte de connexion, un stockage des documents distinct, des sauvegardes séparées. Ainsi, plus tard, l'application pourra être déplacée sur un autre serveur, ou servir d'autres fiduciaires depuis le nôtre (SaaS), sans toucher à la web-app.
- **Validation finale (2026-12-16)** : réservée aux fiscalistes internes de Groupe Z (rôle distinct du collaborateur qui prépare le dossier).

## Questions à trancher

1. **Dépôt séparé ou commun** : le dépôt est le dossier de code suivi par Git (aujourd'hui `web-app-groupe-z` sur GitHub). _Commun_ : l'application fiscale vit dans un sous-dossier du même dépôt, mais se déploie à part. _Séparé_ : un second dépôt GitHub, totalement autonome. Recommandation : commun au début (une seule base de code à suivre, conventions partagées), avec une vérification automatique qu'aucun code de la web-app n'est importé ; séparé au moment de la première vente à une autre fiduciaire.
2. **Fournisseur d'IA** pour l'extraction et conditions acceptables (localisation, contrat) : à définir.
3. **Périmètre des données** que la web-app envoie (seulement les clients avec mandat fiduciaire ? avec consentement ?) : à définir.
4. **Nom et marque** du produit (indépendant de « Groupe Z » pour la revente ?) : à définir.
5. **Formats d'import** Dr. Tax et VaudTax : à obtenir auprès des éditeurs (Groupe Z s'en charge).
