# Fiduciary Management System (FMS) : audit de l'existant et conception

Statut : **conception en cours de validation** (14.12.2026 ; D1 à D5 tranchées, voir « Décisions du 14.12.2026 »). Rien n'est codé. Ce document répond à la « première action » du cahier des charges FMS : diagnostic (A), écarts (B), organisation cible (C), questions à arbitrer (D) et roadmap (E). Le développement ne commencera qu'après validation des décisions de la partie D.

---

## A. Diagnostic de l'application actuelle

### A.1 Ce qui existe

**Nature de l'application.** La web-app n'est pas une application fiduciaire : c'est la **plateforme du groupe Z**, partagée par trois entités (courtage, fiduciaire, informatique Netzys). Elle est construite autour d'une **fiche client unique pour le groupe**, cloisonnée par entité. Le FMS doit donc devenir une **couche fiduciaire** dans cette plateforme, pas une application à part (voir D1).

| Domaine              | Existant                                                                                                                                                                                                                                                                                                                                            |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Stack                | Next.js 16 (App Router, Server Components, Server Actions), React 19, TypeScript strict, Tailwind 4, composants shadcn/Radix, icônes lucide                                                                                                                                                                                                         |
| Données              | PostgreSQL, Prisma 7, migrations versionnées complétées à la main (contraintes CHECK, RLS, triggers d'audit)                                                                                                                                                                                                                                        |
| Sécurité des données | **Row Level Security** sur toutes les tables métier : le contexte (utilisateur, rôle, entités, permissions) est posé par transaction (`dbPour`, `transactionPour`) ; une donnée hors périmètre est invisible même en cas de bug applicatif                                                                                                          |
| Authentification     | better-auth, SSO Microsoft Entra ID avec MFA ; serveur OIDC fictif en développement ; compte créé inactif jusqu'à activation ; connexion locale décidée (GU-3), pas codée                                                                                                                                                                           |
| Autorisations        | 6 rôles fixes (`RoleCode`), une matrice rôle → permissions dans le code (`src/lib/authz/permissions.ts`), 32 permissions fonctionnelles + 3 d'entité, permissions individuelles en plus du rôle (avec motif), contrôle à trois niveaux : page (`exiger`), action (`avecAutorisation`), API (`withAuthz`, imposé par une règle ESLint), puis RLS     |
| Traçabilité          | Journal d'audit alimenté par triggers sur chaque écriture, lectures sensibles et refus d'accès journalisés                                                                                                                                                                                                                                          |
| nLPD                 | Export ZIP + PDF par client, effacement avec durées de conservation par catégorie, pseudonymisation du journal                                                                                                                                                                                                                                      |
| Clients              | Fiche groupe (personne ou société, IDE, forme juridique, adresse, langue), relations entité ↔ client (souhaité, actif, terminé), liens entre clients (dirigeant, associé, société mère, filiale…), identifiants externes (Abacus, Brokinsoft, Odoo), affectations de conseillers par entité (principal, conseiller, gestionnaire), potentiel groupe |
| Fiduciaire           | **Dossier permanent** : numéros d'entreprise, assurances sociales, pièces permanentes (liste tenue par la direction) ; **Accès en ligne** (identifiants + liens Bitwarden)                                                                                                                                                                          |
| Travail              | Activités (historique), **tâches** simples (titre, description, échéance, priorité, 4 statuts, responsable, client, entité), « Mes tâches »                                                                                                                                                                                                         |
| Échéances            | Échéances par client (types fixes : TVA, bouclement, déclaration fiscale, police…), relances client et collaborateur, demandes de pièces                                                                                                                                                                                                            |
| Commercial           | **Opportunités** et pipeline (détectée, proposée, offre en cours, signée, perdue), montant estimé, responsable                                                                                                                                                                                                                                      |
| Automatismes         | Événements métier et **moteur de règles interne** (17 règles), file de validation humaine avant toute écriture externe, file de sortie consultable par Windmill                                                                                                                                                                                     |
| Documents            | Dépôt, aperçu, sensibilité (santé, salaire, fiscal), stockage disque ou S3 suisse                                                                                                                                                                                                                                                                   |
| E-mail               | Envoi par Microsoft Graph (relances), journal des envois ; pas de réception                                                                                                                                                                                                                                                                         |
| Qualité du code      | 287 tests unitaires, 148 tests d'intégration (sur une vraie base, RLS comprise), tests de bout en bout Playwright avec contrôle d'accessibilité (axe, WCAG 2.1 AA), lint, types, format en CI                                                                                                                                                       |
| Hébergement          | Image Docker pour un hébergement suisse ; environnement de test Supabase (Zurich) + Vercel                                                                                                                                                                                                                                                          |
| Documentation        | README détaillé, `docs/decisions.md` (décisions datées), `docs/questions.md` (Q1–Q39), plans de phase, fiches `evolutions/`                                                                                                                                                                                                                         |

### A.2 Ce qui fonctionne et se réutilise tel quel

- **Le socle technique et de sécurité** : RLS, contexte de transaction, triple contrôle (page, action, API), journal d'audit par trigger, MFA. C'est exactement ce que demande la partie IV.H du cahier des charges (« masquer un bouton ne suffit pas »). **Aucune raison de changer de stack.**
- **La fiche client** et ses liens, les affectations, les identifiants externes : base des modules Clients et Mandats.
- **Tâches, échéances, relances** : base du module Opérations, à enrichir.
- **Opportunités et pipeline** : base du CRM.
- **File de validation** : réutilisable pour la validation qualité (même principe : un humain valide, c'est tracé).
- **Composants UI** (lignes compactes à pictos, formulaires, listes, badges d'entité, menu calculé selon les droits) et **formats suisses** (`src/lib/format`).
- **nLPD** : tout nouveau tableau rattaché à un client s'ajoute à l'export et à l'effacement selon un schéma déjà rodé.

### A.3 Ce qui doit évoluer

1. **Le système de droits.** Rôles figés dans le code, un seul rôle par utilisateur, pas de notion de module activable, pas de restriction explicite, pas de super-administrateur, pas de périmètre « mes mandats / mon équipe / mon département ». C'est le **plus gros écart**, et le cahier des charges exige qu'il précède tout le reste.
2. **Les tâches** : 4 statuts, pas de mandat, pas de temps prévu ni réalisé, pas de blocage, pas de dépendance, pas de commentaires, pas de récurrence, pas de Kanban ni de calendrier.
3. **Les échéances** : types figés dans une énumération ; le cahier des charges demande des échéances configurables et validées (pas de règle légale codée en dur).
4. **Le collaborateur** (`utilisateur`) : identité et rôle seulement. Ni fonction, département, équipe, taux d'activité, coût horaire, compétences.
5. **Le CRM** : prospects mélangés aux clients (fiche `statut = prospect`, voir `prospects-et-clients.md`), étapes figées, pas d'offre.

### A.4 Ce qui manque

Mandats et prestations, saisie du temps, coûts horaires, budgets, honoraires et suivi de facturation, rentabilité, capacité et compétences, processus récurrents, cockpit de direction, demandes clients par e-mail (réception), checklists et contrôles qualité, départements et équipes, contacts (personnes qui ne sont pas des clients), exercices comptables et périodes TVA, canton.

---

## B. Analyse des écarts

### B.1 Écart par module

| Module FMS              | Couverture actuelle                     | Écart principal                                                                                                             |
| ----------------------- | --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| 1. Cockpit direction    | Accueil collaborateur seulement         | Tout est à construire ; dépend du temps, des mandats et des budgets                                                         |
| 2. Clients et mandats   | Fiche client riche, liens, affectations | **Pas d'objet « mandat »** ; contacts non clients absents ; vue portefeuille absente                                        |
| 3. Opérations           | Tâches et échéances simples, relances   | Statuts, mandat, temps, blocages, dépendances, récurrence, vues Kanban et calendrier                                        |
| 4. Collaborateurs       | Comptes et rôles                        | Fiche RH, départements, équipes, compétences, capacité, absences                                                            |
| 5. Temps et rentabilité | Rien                                    | Module complet                                                                                                              |
| 6. E-mails et demandes  | Envoi Graph                             | Réception, rattachement, suivi des demandes                                                                                 |
| 7. CRM                  | Opportunités, pipeline                  | Prospects séparés, étapes configurables, offres, indicateurs                                                                |
| 8. Qualité              | File de validation (écritures externes) | Checklists, contrôles, anomalies, validation avant clôture                                                                  |
| Accès (transversal)     | RLS solide, matrice en code             | Rôles administrables et multiples, modules, permissions par action, périmètres, restrictions, super-admin, matrice visuelle |

### B.2 Problèmes d'architecture à traiter

- **Groupe ou fiduciaire ?** Les rôles, la navigation et le cloisonnement sont pensés pour trois entités. Les notions de « département » et « équipe » du cahier des charges se superposent à celle d'« entité ». Il faut décider leur articulation (D1, D4).
- **Client, société, contact.** Aujourd'hui une société **est** un client (type `societe`), reliée à ses dirigeants par `client_lien`. Le cahier des charges distingue client, société et contact. Une refonte qui créerait une table « société » séparée casserait la fiche groupe, l'IDE unique, les identifiants Abacus et la nLPD (D2).
- **Automatisations et Windmill.** La phase 3 a introduit un moteur de règles et une file de sortie pour Windmill. Le cahier des charges exclut de la V1 les automatisations avancées et Windmill. Il faut décider ce qu'on garde (D6).
- **Espace client** : la phase 3B prévoyait un portail client ; le cahier des charges l'exclut de la V1 (D6).
- **Asana** : décision du 09.12.2026 de le remplacer progressivement (option D) ; le module Opérations est précisément ce remplacement (D7).

### B.3 Risques

| Risque                                                                 | Gravité | Parade                                                                                                                                                                 |
| ---------------------------------------------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Refonte des droits qui ouvre une brèche (un module visible par erreur) | Élevée  | Garder la RLS comme dernière barrière ; tests d'intégration « refus » pour chaque permission ; migration des 6 rôles actuels à droits identiques avant toute nouveauté |
| Coûts horaires et rentabilité vus par trop de monde                    | Élevée  | Permission dédiée, colonne isolée (table séparée `cout_horaire`), lecture journalisée, RLS spécifique                                                                  |
| Rentabilité fausse (temps non saisi, honoraires incomplets)            | Élevée  | Règles de calcul écrites et validées avant le code ; indicateur de « complétude du temps » affiché à côté de chaque marge                                              |
| Doublons avec Abacus/Bexio (honoraires, factures)                      | Moyenne | Le FMS ne facture pas : il importe ou saisit les montants facturés, avec la source (D9)                                                                                |
| Réception des e-mails (données personnelles, volume, tenant M365)      | Moyenne | Lot séparé, en dernier ; d'abord la saisie manuelle des demandes                                                                                                       |
| Charge de saisie pour les collaborateurs                               | Moyenne | Saisie du temps en une ligne, depuis la tâche ; pré-remplissage ; vue semaine                                                                                          |
| Règles légales codées en dur                                           | Moyenne | Échéances, périodes TVA, exercices : paramètres datés et validés par un responsable                                                                                    |
| Taille du chantier                                                     | Élevée  | Lots courts, chacun utile seul (partie E)                                                                                                                              |

---

## C. Proposition d'organisation

### C.1 Principes structurants

1. **Une seule application, une seule base.** Le FMS est la couche fiduciaire de la web-app du groupe. Les modules transverses (accès, clients, tâches, collaborateurs, temps) sont construits pour tout le groupe dès qu'il n'en coûte rien ; les modules propres à la fiduciaire (mandats fiduciaires, prestations fiduciaires, qualité) sont limités à l'entité.
2. **Le mandat est le pivot.** Tâches, temps, budgets, honoraires, échéances, contrôles et demandes se rattachent à un mandat (et par lui au client). C'est ce qui rend la rentabilité calculable.
3. **Le temps n'est pas l'honoraire.** Trois montants distincts et jamais mélangés : valeur du temps (heures × tarif de vente), coût interne (heures × coût horaire), honoraires (facturés ou à facturer).
4. **Pas de règle légale en dur.** Tout ce qui peut changer (échéances légales, périodes TVA, tarifs, niveaux de compétence, étapes du pipeline, statuts) est un **référentiel administrable**, daté.
5. **La sécurité reste en base.** Chaque nouveau module ajoute ses politiques RLS et ses tests de refus ; l'interface ne fait que refléter.

### C.2 Organisation des modules et navigation

Navigation proposée, générée selon les droits (le menu actuel est déjà calculé côté serveur) :

| Menu                  | Contenu                                                                                                              | Existant réutilisé                |
| --------------------- | -------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| **Cockpit**           | Indicateurs selon le rôle ; « Mon cockpit » pour chaque collaborateur (mes tâches, mon temps, mon taux d'occupation) | Accueil actuel                    |
| **Clients**           | Liste, fiche groupe, contacts                                                                                        | Fiche client, liens, affectations |
| **Mandats**           | Portefeuille filtrable, fiche mandat (prestations, équipe, budget, temps, échéances, tâches, contrôles)              | —                                 |
| **Opérations**        | Tâches (liste, Kanban, calendrier, par personne), processus récurrents, échéances, blocages                          | Tâches, échéances, relances       |
| **Temps**             | Saisie (semaine), mes heures, validation                                                                             | —                                 |
| **Collaborateurs**    | Fiches, compétences, capacité, absences                                                                              | Comptes                           |
| **Finances internes** | Rentabilité, budgets, honoraires et facturation                                                                      | —                                 |
| **Demandes**          | Demandes clients (manuelles puis e-mail)                                                                             | —                                 |
| **CRM**               | Prospects, pipeline, offres                                                                                          | Opportunités, pipeline            |
| **Qualité**           | Checklists, contrôles, anomalies, validations                                                                        | File de validation                |
| **Administration**    | Utilisateurs, rôles, modules, périmètres, référentiels, journal                                                      | Administration actuelle           |

### C.3 Modèle de données cible (principales tables)

Tables existantes **conservées** : `client`, `client_entite`, `client_lien`, `affectation`, `identifiant_externe`, `tache`, `echeance`, `relance`, `opportunite`, `document`, `journal_audit`, `utilisateur`, `role`, `permission_utilisateur`, tables du dossier permanent et des accès.

```mermaid
erDiagram
  CLIENT ||--o{ MANDAT : "a"
  CLIENT ||--o{ CONTACT_CLIENT : "a"
  CONTACT ||--o{ CONTACT_CLIENT : "est lié à"
  CLIENT ||--o{ CLIENT_LIEN : "société liée"
  MANDAT ||--o{ MANDAT_PRESTATION : "comprend"
  PRESTATION ||--o{ MANDAT_PRESTATION : "est vendue dans"
  MANDAT ||--o{ MANDAT_MEMBRE : "équipe"
  UTILISATEUR ||--o{ MANDAT_MEMBRE : "travaille sur"
  MANDAT ||--o{ BUDGET : "a"
  MANDAT ||--o{ TACHE : "contient"
  PROCESSUS_MODELE ||--o{ PROCESSUS : "instancié en"
  MANDAT ||--o{ PROCESSUS : "planifie"
  PROCESSUS ||--o{ TACHE : "génère"
  TACHE ||--o{ TACHE_DEPENDANCE : "dépend de"
  TACHE ||--o{ COMMENTAIRE : "a"
  TACHE ||--o{ SAISIE_TEMPS : "reçoit"
  MANDAT ||--o{ SAISIE_TEMPS : "reçoit"
  UTILISATEUR ||--o{ SAISIE_TEMPS : "saisit"
  UTILISATEUR ||--|| COLLABORATEUR : "fiche RH"
  COLLABORATEUR ||--o{ COUT_HORAIRE : "historique"
  COLLABORATEUR ||--o{ COMPETENCE : "maîtrise"
  PRESTATION ||--o{ COMPETENCE : "requiert"
  COLLABORATEUR ||--o{ ABSENCE : "a"
  DEPARTEMENT ||--o{ EQUIPE : "regroupe"
  EQUIPE ||--o{ COLLABORATEUR : "compte"
  MANDAT ||--o{ HONORAIRE : "facturé"
  MANDAT ||--o{ DEMANDE_CLIENT : "reçoit"
  MANDAT ||--o{ CONTROLE : "fait l'objet de"
  CHECKLIST_MODELE ||--o{ CONTROLE : "appliquée par"
  CONTROLE ||--o{ ANOMALIE : "relève"
  PROSPECT ||--o{ OFFRE : "reçoit"
  OFFRE ||--o| MANDAT : "devient"
```

| Table                                      | Champs essentiels                                                                                                                                                                                                                                                                | Remarques                                                                                                               |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `contact`                                  | nom, prénom, fonction, e-mail, téléphone, langue                                                                                                                                                                                                                                 | Personne qui n'est pas cliente (comptable du client, banquier…). `contact_client` (rôle du contact pour ce client, n‑n) |
| `prestation`                               | code, libellé, entité, unité (heure, forfait), tarif horaire de vente par défaut, active                                                                                                                                                                                         | Référentiel administrable : comptabilité, TVA, salaires, bouclement, fiscalité PP/PM, AG, administration, conseil       |
| `mandat`                                   | n° de mandat unique, client (société ou personne), entité, type, statut (cycle de vie configurable), début, fin, responsable, gestionnaire, fréquence, exercice comptable (début/fin), période TVA, canton, honoraires prévus, mode de facturation (forfait, temps passé, mixte) | Remplace le « volet Mandat » prévu dans `fiche-mandat-et-polices.md`                                                    |
| `mandat_prestation`                        | mandat, prestation, quantité ou heures budgétées, honoraire prévu, fréquence                                                                                                                                                                                                     | n‑n mandat ↔ prestation                                                                                                 |
| `mandat_membre`                            | mandat, utilisateur, rôle (responsable, gestionnaire, collaborateur, contrôleur)                                                                                                                                                                                                 | Remplace à terme `affectation` pour la fiduciaire (voir D3)                                                             |
| `tache` (enrichie)                         | + mandat, prestation, statut (10 statuts configurables), temps prévu, motif et responsable du blocage, bloquée depuis, processus d'origine, contrôle requis                                                                                                                      | Table existante étendue, pas de nouvelle table                                                                          |
| `tache_dependance`, `tache_commentaire`    | —                                                                                                                                                                                                                                                                                | Historique des modifications : déjà assuré par le journal d'audit                                                       |
| `processus_modele` / `processus`           | modèle : prestation, périodicité, liste ordonnée de tâches (titre, décalage en jours, durée prévue, rôle) ; instance : mandat, période, statut                                                                                                                                   | Génération des tâches à la demande ou par tâche planifiée simple, idempotente (une période ne se génère qu'une fois)    |
| `type_echeance`                            | code, libellé, règle de calcul (décalage par rapport à une date de référence), validé par, validé le                                                                                                                                                                             | Remplace l'énumération figée                                                                                            |
| `collaborateur`                            | utilisateur, fonction, département, équipe, supérieur, date d'entrée, taux d'activité, heures contractuelles par semaine, statut                                                                                                                                                 | Données RH séparées de `utilisateur` (droits distincts)                                                                 |
| `cout_horaire`                             | collaborateur, valeur CHF, valable du, valable au                                                                                                                                                                                                                                | Table isolée, RLS dédiée, lecture journalisée                                                                           |
| `competence`                               | collaborateur, prestation, niveau (référentiel de niveaux configurable)                                                                                                                                                                                                          | Matrice des compétences                                                                                                 |
| `absence`                                  | collaborateur, du, au, type, taux                                                                                                                                                                                                                                                | Pour la capacité                                                                                                        |
| `departement`, `equipe`                    | libellé, responsable, entité                                                                                                                                                                                                                                                     | Périmètres de données                                                                                                   |
| `saisie_temps`                             | collaborateur, date, durée (minutes), mandat, prestation, tâche (facultatif), description, facturable, statut (brouillon, validée, verrouillée)                                                                                                                                  | Client déduit du mandat ; temps hors mandat sur des mandats internes                                                    |
| `budget`                                   | mandat, prestation (facultatif), collaborateur (facultatif), période, heures, montant                                                                                                                                                                                            | Dépassements signalés                                                                                                   |
| `honoraire`                                | mandat, période, montant, statut (à facturer, facturé, encaissé), n° de facture externe, source (saisie, import Abacus/Bexio)                                                                                                                                                    | Le FMS ne produit pas les factures                                                                                      |
| `demande_client`                           | client, mandat, responsable, catégorie, priorité, échéance, statut, reçue le, traitée le, message lié (facultatif)                                                                                                                                                               | Catégories configurables                                                                                                |
| `prospect`                                 | voir `prospects-et-clients.md`                                                                                                                                                                                                                                                   | Le prospect n'est plus une fiche client                                                                                 |
| `offre`                                    | prospect ou client, prestations, honoraires estimés, responsable, envoyée le, relance le, statut, mandat créé                                                                                                                                                                    | `opportunite` devient l'étape commerciale de l'offre (à arbitrer, D8)                                                   |
| `checklist_modele`, `controle`, `anomalie` | modèle par prestation ; contrôle : mandat, tâche, contrôleur, date, résultat, commentaires ; anomalie : cause (référentiel), correction, statut                                                                                                                                  | Validation finale = contrôle obligatoire avant clôture                                                                  |
| Accès (C.4)                                | `module`, `role` (table, plus énumération), `utilisateur_role` (n‑n), `role_permission`, `utilisateur_permission` (octroi **ou restriction**), `perimetre`                                                                                                                       | Remplace `RoleCode` et la matrice en code                                                                               |

Toutes ces tables : identifiant UUID v7, `created_at`, `updated_at`, auteur de la modification, trigger d'audit, RLS, suppression logique (`archive_le`) pour les référentiels, et entrée dans l'export et l'effacement nLPD quand elles portent des données d'un client.

### C.4 Gestion des accès (refonte)

Quatre couches, comme le demande le cahier des charges, toutes vérifiées côté serveur et en base :

1. **Module activé pour l'organisation** (`module.actif`). Désactivé : invisible pour tous, routes et API refusées.
2. **Module attribué** à l'utilisateur, par un rôle ou individuellement.
3. **Permissions dans le module** : consulter, créer, modifier, supprimer, exporter, valider, attribuer, administrer (codes `mandat.consulter`, `temps.valider`, etc.).
4. **Périmètre des données**, par module : tout, entité, département, équipe, mandats attribués, clients attribués, ses propres données.

**Règle de priorité proposée** (à valider, D5) : `restriction individuelle` > `octroi individuel` > `union des rôles`. Une restriction n'est jamais levée par un autre rôle. Le périmètre retenu est le plus large accordé par les rôles, sauf restriction de périmètre explicite.

**Super-administrateur** : droits protégés (non attribuables par un administrateur), au moins deux titulaires, actions journalisées. **Administrateur** : ne peut accorder que ce qu'il possède lui-même, dans son périmètre.

**Mise en œuvre sur l'existant** : les permissions effectives et le périmètre sont calculés à l'ouverture de session puis posés dans le contexte RLS, comme aujourd'hui. La fonction `app_a_permission()` reste ; on ajoute `app_dans_perimetre(module, client, mandat, proprietaire)`. Les 6 rôles actuels deviennent des lignes de la table `role` avec exactement leurs droits d'aujourd'hui, pour une migration sans changement visible. Ce travail prolonge `evolutions/gestion-utilisateurs.md` (GU-1 à GU-8).

**Interface** : matrice utilisateurs × modules (case = niveau d'accès), fiche utilisateur (rôles, octrois, restrictions, périmètres), duplication d'un profil, journal des changements de droits.

### C.5 Règles de calcul de rentabilité (proposition à valider)

- **Valeur du temps** = Σ heures × tarif horaire de vente (de la prestation, ou du mandat s'il en fixe un).
- **Coût interne** = Σ heures × coût horaire du collaborateur **à la date de la saisie**.
- **Honoraires réalisés** = honoraires facturés de la période (source : saisie ou import).
- **Marge brute interne** = honoraires réalisés − coût interne ; **marge %** = marge / honoraires réalisés.
- **Écart budget** = heures consommées − heures budgétées, et honoraires réalisés − honoraires prévus.
- **Taux de réalisation** = honoraires réalisés / valeur du temps.
- **Taux d'occupation** = heures saisies sur mandats clients / capacité théorique (heures contractuelles × taux d'activité − absences).

Chaque indicateur du cockpit renvoie à la liste des saisies et honoraires qui le composent (traçabilité exigée par le cahier des charges).

---

## D. Questions à arbitrer

Classées par importance. **Les D1 à D5 conditionnent le modèle de données** : rien ne peut être développé avant elles.

| N°      | Question                                                                                                         | Options et conséquences                                                                                                                                                                                                                                                                                                                                                       | Recommandation                                                                                                                                                                 |
| ------- | ---------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **D1**  | Le FMS sert-il **la fiduciaire seule** ou **tout le groupe** ?                                                   | **(a) Fiduciaire seule** : périmètre maîtrisé, référentiels fiduciaires ; le courtage et Netzys gardent l'existant. **(b) Groupe** : mandats, temps et rentabilité aussi pour le courtage et Netzys ; plus long, et le courtage se rémunère surtout par commissions, pas au temps.                                                                                            | (a) pour les modules métier (mandats, prestations, qualité), mais **socle commun au groupe** (accès, collaborateurs, temps, tâches, cockpit), pour ne pas construire deux fois |
| **D2**  | Comment distinguer **client, société et contact** ?                                                              | **(a) Garder « client » = toute personne ou société facturable**, relier les sociétés au client « principal » par les liens existants (dirigeant, associé, société mère) et ajouter une table `contact` pour les personnes non clientes. **(b) Nouvelle table « société »** sous un « client » parent : refonte de la fiche, de l'IDE, des identifiants Abacus et de la nLPD. | (a) : le mandat se rattache à la société (qui est un client) ; la vue « client et ses sociétés » se construit par les liens                                                    |
| **D3**  | Un **mandat** par client et par prestation, ou un mandat global par client ?                                     | Un mandat global avec plusieurs prestations (proposé) facilite le budget annuel et la relation client ; un mandat par prestation facilite la rentabilité fine mais multiplie les fiches. Et : les **affectations** actuelles deviennent-elles l'équipe du mandat ?                                                                                                            | Mandat global par client et par entité, prestations en lignes ; affectations fiduciaires migrées vers `mandat_membre`                                                          |
| **D4**  | **Départements et équipes** : qu'est-ce que c'est chez vous ?                                                    | Le cahier des charges cite départements et équipes ; la web-app connaît des entités. Département = entité ? Équipes fiduciaires (comptabilité, salaires, fiscalité) ? Besoin de la liste réelle.                                                                                                                                                                              | Département = entité ; équipes administrables dans chaque entité                                                                                                               |
| **D5**  | **Priorité des droits** et périmètres                                                                            | Règle proposée en C.4 (restriction > octroi > rôles). À confirmer, ainsi que : qui sont les super-administrateurs ? Un administrateur peut-il créer des rôles ?                                                                                                                                                                                                               | Comme C.4 ; deux super-administrateurs nommés                                                                                                                                  |
| **D6**  | Que fait-on de l'**existant exclu de la V1** : moteur de règles, file Windmill, espace client prévu (phase 3B) ? | **(a) Geler** : on garde ce qui tourne (règles internes simples, relances), on n'étend pas, Windmill et portail reportés. **(b) Retirer** : simplifie, mais perte de fonctions déjà testées.                                                                                                                                                                                  | (a) geler ; le portail client (3B) et Windmill passent après la V1 FMS                                                                                                         |
| **D7**  | **Asana**                                                                                                        | Le module Opérations remplace Asana (décision du 09.12.2026, option D). Faut-il un import de l'historique Asana ? Quelle équipe pilote ?                                                                                                                                                                                                                                      | Pas d'import de l'historique, seulement les modèles de processus ; pilote avec une équipe fiduciaire                                                                           |
| **D8**  | **CRM** : séparer les prospects des clients et faire de l'offre l'objet central ?                                | Prolonge `prospects-et-clients.md`. Les opportunités actuelles (vente croisée détectée par règle) deviennent soit des offres, soit restent une étape amont.                                                                                                                                                                                                                   | Prospect séparé ; opportunité = intérêt détecté, offre = proposition chiffrée ; une offre gagnée crée le mandat                                                                |
| **D9**  | **Honoraires facturés** : d'où viennent-ils ?                                                                    | Saisie manuelle, import CSV depuis Abacus/Bexio, ou intégration (phase ultérieure). Sans cette donnée, pas de rentabilité réelle. Quel logiciel facture aujourd'hui ?                                                                                                                                                                                                         | Saisie et import CSV en V1, intégration ensuite                                                                                                                                |
| **D10** | **Coût horaire interne** : qui le fixe, qui le voit, comment le calcule-t-on ?                                   | Coût complet (salaire + charges + frais généraux) ou coût salarial ? Visible par direction seule, ou aussi par les responsables de mandat ?                                                                                                                                                                                                                                   | Coût complet saisi par la direction, visible direction et finances ; les responsables voient la marge de leurs mandats, pas les coûts individuels                              |
| **D11** | **Saisie du temps** : granularité et obligation                                                                  | Au quart d'heure ? Quotidienne obligatoire ? Validation par le responsable ? Verrouillage mensuel ?                                                                                                                                                                                                                                                                           | 15 minutes, saisie hebdomadaire, validation du responsable, verrouillage au bouclement du mois                                                                                 |
| **D12** | **Absences et capacité** : source des absences ?                                                                 | Saisie dans le FMS, ou import depuis le logiciel RH/salaires ?                                                                                                                                                                                                                                                                                                                | Saisie simple dans le FMS en V1                                                                                                                                                |
| **D13** | **E-mails** : boîtes partagées ou personnelles ?                                                                 | Le lien avec Microsoft 365 suppose une autorisation d'application dans le tenant (Graph, lecture des boîtes) : donnée sensible, à valider avec l'administrateur M365. Lié à Q30 (boîte d'envoi).                                                                                                                                                                              | Demandes saisies à la main en V1 ; lecture d'une boîte partagée ensuite                                                                                                        |
| **D14** | **Statuts et cycles de vie** (mandat, tâche, CRM)                                                                | Les listes du cahier des charges conviennent-elles telles quelles ? Les rendre configurables par l'administrateur, ou figées avec une liste validée ?                                                                                                                                                                                                                         | Listes validées une fois, libellés modifiables, codes fixes (les calculs reposent dessus)                                                                                      |

---

### Décisions du 14.12.2026

- **D1 : mixte.** Les modules métier (mandats, prestations, qualité) sont propres à la fiduciaire ; le socle (accès, collaborateurs, temps, tâches, cockpit) est commun au groupe.
- **D2 : client = personne ou société facturable.** La fiche client actuelle reste ; une société est un client, reliée à son dirigeant ou à sa société mère par les liens existants. Une table `contact` est ajoutée pour les personnes non clientes. Le mandat se rattache à la société.
- **D3 : un mandat global** par client et par entité, prestations en lignes (`mandat_prestation`). Les affectations fiduciaires actuelles deviennent l'équipe du mandat (`mandat_membre`).
- **D4 : département = entité.** Des équipes administrables dans chaque entité (liste réelle à fournir au lot 0).
- **D5 : priorité des droits** : restriction individuelle > octroi individuel > union des rôles ; une restriction n'est jamais levée par un autre rôle. **L'administrateur attribue** les rôles existants et les droits qu'il possède ; seul le super-administrateur crée ou modifie un rôle. **Les titulaires du super-administrateur seront désignés plus tard** (avant la mise en production du lot 0 ; au moins deux recommandés).

Questions encore ouvertes : D6 à D14, et les noms des super-administrateurs.

## E. Plan de réalisation

Chaque lot est livré entier : schéma, RLS, audit, nLPD, écrans, tests d'intégration (refus compris), recette. Les durées dépendent des arbitrages ; elles seront chiffrées dans le plan détaillé de chaque lot.

### Lot 0 : socle (prérequis à tout)

Plan détaillé : `docs/plans/fms-lot-0.md` (validé le 14.12.2026).

1. **Accès v2** (C.4) : modules, rôles en table et multiples, permissions par action, périmètres, restrictions, super-administrateur, matrice d'administration. Migration des 6 rôles actuels à droits identiques. Connexion locale (GU-3).
2. **Référentiels** : prestations, départements et équipes, niveaux de compétence, types d'échéance, statuts, cantons, formes juridiques.
3. **Collaborateurs** : fiche RH, coût horaire isolé, absences.

_Pourquoi d'abord :_ le cahier des charges interdit tout module hors du système central d'accès, et chaque module suivant a besoin des référentiels.

### MVP (lots 1 et 2) : le mandat et le temps

- **Lot 1 – Mandats** (plan détaillé : `docs/plans/fms-lot-1.md`, à valider) : fiche mandat, prestations, équipe, cycle de vie, portefeuille filtrable, contacts. Les tâches et échéances se rattachent au mandat.
- **Lot 2 – Opérations et temps** : tâches enrichies (statuts, blocages, dépendances, commentaires, temps prévu), vues liste, Kanban, par personne, calendrier ; processus récurrents (modèles par prestation, génération par période) ; **saisie du temps** (semaine, depuis la tâche) et validation.

_Valeur :_ remplace Asana pour la fiduciaire, donne la charge de chacun et accumule les heures dont la rentabilité aura besoin. Sans temps saisi, aucun indicateur financier n'est fiable.

### Version 1 (lots 3 à 5) : piloter

- **Lot 3 – Finances internes** : budgets, honoraires (saisie et import CSV), rentabilité (C.5), dépassements.
- **Lot 4 – Cockpit** : indicateurs financiers, opérationnels et de capacité selon les droits, alertes, listes d'actions, détail traçable ; capacité et taux d'occupation ; matrice des compétences et aide à l'affectation.
- **Lot 5 – Qualité et CRM** : checklists, contrôles, anomalies, validation avant clôture ; prospects séparés, offres, étapes configurables, indicateurs commerciaux ; demandes clients saisies à la main.

### Ensuite

- Réception des e-mails Microsoft 365 et rattachement aux demandes.
- Intégration de la facturation (Abacus, Bexio) et des données de salaires.
- Arrêt d'Asana après le pilote.
- Reprise des chantiers gelés (espace client, Windmill), puis les exclusions de la V1 (IA, GED, conformité).

### Livrables suivants (après validation de la partie D)

Cahier des charges détaillé par module (cas d'utilisation, règles, écrans, critères d'acceptation), cartographie des processus, schéma relationnel complet avec contraintes, matrice des droits par rôle et module, maquettes (cockpit, mandat, tâches, temps, collaborateur, rentabilité, CRM, administration des accès), backlog en épics et user stories, plan détaillé du lot 0.
