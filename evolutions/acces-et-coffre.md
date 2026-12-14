# Module « Accès » : liens vers le coffre de mots de passe

Statut : **codé** (14.12.2026). Voir README, section « Accès en ligne et Bitwarden ».

## Besoin

Retrouver depuis la web-app tous les accès en ligne : ceux des clients (portails des assureurs, AVS, LPP, AFC et impôts cantonaux, banques, logiciels comme Bexio ou Winbiz) et ceux du groupe (logiciels, fournisseurs). Un clic doit mener au site, et un autre au mot de passe.

## Décisions du 14.12.2026

- **Aucun mot de passe dans la web-app.** Les secrets restent dans un **gestionnaire de mots de passe d'équipe** (Bitwarden, 1Password, Keeper… à choisir), avec un coffre par entité et un coffre groupe. Si la web-app était piratée, aucun accès client ne partirait avec. Le partage, la révocation, la double authentification et l'historique des mots de passe sont assurés par cet outil.
- La web-app ne garde que des **liens** : le site à ouvrir et la fiche du coffre.
- **Périmètre** : les accès des clients **et** les accès internes du groupe.

## Ce que le module ajouterait

### Sur la fiche client : bloc « Accès »

Une ligne compacte par accès, dans le style du dossier permanent :

| Champ           | Remarque                                                                                          |
| --------------- | ------------------------------------------------------------------------------------------------- |
| Libellé         | ex. « Portail LAA », « Connect AVS », « e-banking »                                               |
| Catégorie       | assurance, AVS et caisses, impôts, banque, logiciel, autre                                        |
| Site            | picto ↗, ouvre le site dans un nouvel onglet (http ou https seulement, comme le lien d'assurance) |
| Fiche du coffre | picto 🔑, ouvre la fiche du gestionnaire de mots de passe (nouvel onglet)                         |
| Assurance liée  | facultatif : l'assurance sociale du dossier permanent affiche alors aussi le picto 🔑             |
| Entité          | qui l'utilise ; visible par cette entité seulement (RLS), comme le reste du dossier               |
| Remarque        | jamais de mot de passe ni de code (avertissement sur le champ)                                    |

### Page « Accès du groupe »

La même liste, sans client, pour les comptes internes (logiciels, fournisseurs, administrations), triée par catégorie (un filtre viendra si la liste grandit).

### Garde-fous

- Aucun champ « mot de passe » ; la remarque refuse les textes qui ressemblent à un secret (heuristique simple : mots « mdp », « password », « pwd » suivis d'une valeur).
- Liens web uniquement (http, https) ; les liens du coffre peuvent être limités au domaine de l'outil choisi.
- Chaque ajout, modification et suppression est journalisé ; les accès d'un client entrent dans l'export et l'effacement nLPD.

## Réponses du 14.12.2026

- **AC-1** : **Bitwarden**. Les liens du coffre sont limités à `vault.bitwarden.com` et `vault.bitwarden.eu`.
- **AC-2** : les accès internes sont vus par les **personnes autorisées** : permission `acces.interne` (administrateur, et toute personne à qui il l'accorde).
- **AC-3** : **oui**, l'identifiant de connexion est noté (jamais le mot de passe).
- **AC-4** : les **responsables de mandat** (conseiller principal) **ou la direction et l'administrateur** (`acces.gerer`).
