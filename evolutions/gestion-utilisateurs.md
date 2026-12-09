# Module de gestion des utilisateurs

Statut : **idée** (09.12.2026). Rien n'est codé ; un plan détaillé sera rédigé avant de commencer.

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
- **Comptes sans Microsoft** (stagiaire, partenaire externe) : à trancher. Soit leur créer un compte invité Entra, soit ouvrir des comptes locaux avec mot de passe et 2FA, ce qui demande une seconde porte d'entrée à sécuriser.

## Questions à trancher avant de coder

- **GU-1** : un collaborateur peut-il avoir des entités différentes de celles de son rôle ? Qui l'autorise ?
- **GU-2** : quelle liste de modules, et un module se donne-t-il par entité ou pour tout le groupe ?
- **GU-3** : comptes sans compte Microsoft : invité Entra ou compte local ?
- **GU-4** : qui crée les comptes : l'administrateur seul, ou aussi la direction ?
- **GU-5** : fréquence de la revue des accès et destinataire.
