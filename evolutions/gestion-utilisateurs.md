# Module de gestion des utilisateurs

Statut : **idée, décisions en cours** (09.12.2026, décisions GU-1 à GU-3 le 14.12.2026). Rien n'est codé ; un plan détaillé sera rédigé avant de commencer.

## Besoin

Pouvoir, depuis la web-app : créer un compte, gérer ses accès, modifier son mot de passe, et choisir les modules et les entités auxquels chaque utilisateur a droit.

## Ce qui existe déjà

- **Connexion** des collaborateurs par Microsoft Entra ID (SSO) avec double authentification imposée. La web-app ne stocke aucun mot de passe de collaborateur.
- **Création du compte** au premier SSO : un e-mail inconnu arrive inactif, sans rôle, et attend qu'un administrateur l'active. Un compte créé à l'avance (aujourd'hui par le seed) est repris au premier SSO.
- **Administration → Collaborateurs** (`/administration/utilisateurs`, rôle administrateur) : changer le rôle, activer ou désactiver, accorder ou retirer des permissions individuelles avec un motif. Tout est journalisé.
- **Entités** : elles découlent du rôle (`role_entite`). Un utilisateur ne peut pas avoir une entité de plus ou de moins que son rôle.
- **Modules** : le menu se déduit des permissions ; il n'existe pas de notion de « module » activable en un clic.

## Ce que le module ajouterait

1. **Créer un compte** depuis l'administration : e-mail, nom, prénom, rôle, entités, modules. Le collaborateur se connecte ensuite par SSO et retrouve ce compte, déjà actif.
2. **Entités par utilisateur** : cocher les entités d'un collaborateur indépendamment de son rôle (par exemple un courtier qui épaule la fiduciaire), avec un motif. Le cloisonnement en base (RLS) suit, puisqu'il lit déjà les entités de la session.
3. **Modules par utilisateur** : présenter les permissions par module (Clients, Pipeline, Échéances, Validation, Règles, Journal, Administration, nLPD…) en cases à cocher, module par entité, au lieu d'une liste de permissions techniques.
4. **Modèles de rôles** modifiables : partir d'un rôle, ajuster, enregistrer comme nouveau rôle.
5. **Mon compte** pour chaque utilisateur : profil, langue, sessions ouvertes (fermer une session à distance), état de la double authentification, lien « Modifier mon mot de passe ».
6. **Revue des accès** : liste exportable (CSV) de qui a accès à quoi, à faire valider périodiquement par la direction ; alerte sur les comptes inactifs depuis 90 jours.

## Mot de passe : point à décider

- **Collaborateurs** : le mot de passe appartient à Microsoft. La web-app peut seulement renvoyer vers la page Microsoft de changement de mot de passe. En gérer un elle-même affaiblirait la sécurité (pas de SSO, pas d'accès conditionnel) et contredirait la règle « SSO Entra ID avec 2FA ».
- **Clients (espace client, lot 3B)** : ils auront un vrai mot de passe avec double authentification, donc des pages « créer mon compte », « mot de passe oublié » et « modifier mon mot de passe ». Elles sont déjà prévues dans le plan du lot 3B.
- **Comptes sans Microsoft** (stagiaire, partenaire externe) : décidé le 14.12.2026 (GU-3), la web-app offre **les deux connexions** : Microsoft pour les collaborateurs du tenant, compte local (e-mail, mot de passe, double authentification) pour les autres. Voir « Connexion par compte local » ci-dessous.

## Décisions du 14.12.2026

### GU-1 : entités ajoutées au rôle

**Oui.** Un collaborateur peut recevoir des entités **en plus** de celles de son rôle (par exemple un courtier qui épaule la fiduciaire). Les entités du rôle restent la base ; l'ajout se fait par utilisateur, avec un motif, une date et un auteur, comme les permissions individuelles d'aujourd'hui (`permission_utilisateur`). Le cloisonnement en base (RLS) suit sans changement de principe : il lit déjà les entités posées dans le contexte de session, qui deviendront « entités du rôle + entités ajoutées ».

Proposition à confirmer : seul l'administrateur ajoute une entité (lié à GU-4), et le retrait d'une entité ajoutée est immédiat (sessions ouvertes comprises).

### GU-2 : liste des modules, d'après l'existant

Un module regroupe les permissions et les écrans qui existent déjà. Chaque module se coche en **Lecture** ou en **Gestion** ; les cases remplacent la liste de permissions techniques, qui reste visible en détail pour l'administrateur.

| Module                   | Écrans existants                                          | Lecture                                                    | Gestion (en plus)                                          |
| ------------------------ | --------------------------------------------------------- | ---------------------------------------------------------- | ---------------------------------------------------------- |
| Clients                  | `/clients`, fiche client, ouverture d'un client           | `client.lire`                                              | `client.ecrire` (`client.supprimer` : option)              |
| Historique et tâches     | onglet Historique, `/taches`, « Mes tâches » de l'accueil | (lecture avec la fiche)                                    | `activite.gerer`, `tache.gerer`                            |
| Documents                | onglet Documents                                          | `document.lire`                                            | `document.ecrire` (`document.supprimer` : option)          |
| Données sensibles        | documents santé, salaire, fiscal                          | `sensibilite.sante/salaire/fiscal.lire`, une case par type | —                                                          |
| Consentements            | onglet Consentements                                      | (lecture avec la fiche)                                    | `consentement.gerer`                                       |
| Événements               | onglet Événements, « Signaler un événement »              | (lecture avec la fiche)                                    | `evenement.saisir`                                         |
| Pipeline                 | `/pipeline`, recommandations                              | —                                                          | `opportunite.gerer`                                        |
| Échéances et pièces      | `/echeances`, onglet Pièces                               | —                                                          | `echeance.gerer`, `piece.demander`                         |
| Validation (Abacus)      | `/validation`, `/validation/ordres`                       | `sync.lire` (ordres externes)                              | `validation.traiter`                                       |
| Règles d'automatisation  | `/administration/regles`                                  | `regle.lire`                                               | `regle.gerer`                                              |
| Journal d'audit          | `/journal`                                                | `audit.lire` (son journal)                                 | `audit.lire_tout`                                          |
| Administration des accès | `/administration/utilisateurs`                            | `utilisateur.lire`                                         | `utilisateur.gerer`, `role.gerer`                          |
| nLPD                     | `/administration/nlpd`, `/administration/conservation`    | —                                                          | `nlpd.exporter`, `nlpd.effacer` (administrateur seul, Q18) |

Proposition à confirmer : un module se donne **pour tout le groupe**, et les entités de l'utilisateur (GU-1) limitent ce qu'il y voit. Exemple : « Pipeline, Gestion » + entités Courtage et Fiduciaire = le pipeline de ces deux entités. C'est ce que fait déjà la base (RLS par entité) ; un module par entité multiplierait les cases (13 modules × 3 entités) pour peu d'usage.

Les modules à venir (espace client, bons, pièces manquantes, Asana…) s'ajouteront à cette liste quand ils seront codés.

### GU-3 : deux connexions, Microsoft et compte local

**Les deux.** La page de connexion propose « Se connecter avec Microsoft » et « Se connecter avec un e-mail et un mot de passe ».

#### Connexion par compte local

- **Mot de passe** stocké haché par better-auth (déjà utilisé pour le SSO), longueur minimale de 12 caractères, refus des mots de passe connus comme compromis.
- **Double authentification obligatoire** dès la première connexion, comme pour Microsoft (règle « 2FA imposée ») : code TOTP par application (Microsoft Authenticator, Google Authenticator…), codes de secours à usage unique.
- **Pages** : activer mon compte (lien d'invitation envoyé par l'administrateur, valable 72 heures), mot de passe oublié, modifier mon mot de passe dans « Mon compte ».
- **Protection** : limitation du nombre d'essais, verrouillage temporaire, réponse identique que l'e-mail existe ou non, journalisation de chaque connexion et de chaque échec.
- **Réutilisation** : le plan du lot 3B prévoit déjà ces mécanismes pour l'espace client (étape 9, `phase-3/portail-auth`). Ils seront écrits une fois et servis aux deux publics, avec des comptes et des sessions séparés (un client ne peut jamais ouvrir l'application interne).

#### Conséquences à connaître

- **L'envoi de courriels doit être activé** (`COURRIEL_FOURNISSEUR=microsoft-graph`) : sans lui, ni l'invitation ni « mot de passe oublié » ne partent. Aujourd'hui rien n'est envoyé (mode `journal`).
- **Un compte local échappe à l'accès conditionnel Microsoft** (appareil géré, pays, risque) : c'est la web-app qui porte seule sa sécurité. La revue de sécurité prévue pour le portail (étape 12) couvrira aussi cette porte.

## Questions encore ouvertes

- **GU-4** : qui crée les comptes et ajoute des entités : l'administrateur seul, ou aussi la direction ? Réponse (15.12.2026) : l'administrateur seul.
- **GU-5** : fréquence de la revue des accès et destinataire.
- **GU-6** : un compte a-t-il **une seule** méthode de connexion, choisie à la création (proposition : oui, Microsoft pour toute adresse du tenant, compte local sinon), ou un collaborateur Microsoft peut-il aussi avoir un mot de passe local ? Réponse (15.12.2026) : une seule méthode, selon la proposition ; codé à l'étape 0.8 du lot 0.
- **GU-7** : confirmer les deux propositions ci-dessus : modules donnés pour tout le groupe (et limités par les entités), ajout d'entité réservé à l'administrateur.
- **GU-8** : faut-il ce module **avant** l'espace client (lot 3B), ce qui avance le travail sur la connexion locale, ou après ?
