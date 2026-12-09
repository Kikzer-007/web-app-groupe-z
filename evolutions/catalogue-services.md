# Ajouter et gérer les services

Statut : **idée** (09.12.2026). Rien n'est codé.

## Besoin

Pouvoir ajouter un service (par exemple « Assurance cyber » au courtage ou « Gestion des débiteurs » à la fiduciaire), le renommer ou le retirer, sans demander une modification du code.

## Ce qui existe aujourd'hui

- **Quatorze services, fixés dans le code** (`src/lib/clients/referentiels.ts`), validés avec la question Q17 : quatre pour le courtage, cinq pour la fiduciaire, cinq pour l'informatique. Ajouter un service demande une modification du code et un déploiement.
- **En base, un service n'est qu'un code texte** : liste de codes sur la relation client-entité (`client_entite.services`) et code sur chaque opportunité. Aucune table ne les décrit ; les libellés n'existent que dans le code.
- **Un service n'a ni date ni statut propres** : c'est la relation avec l'entité qui est « souhaitée », « active » ou « terminée », pour tous ses services à la fois. On ne sait pas depuis quand un client a la comptabilité, ni quand il a arrêté les salaires.
- **Les services sont utilisés à beaucoup d'endroits** : formulaire d'ouverture, aperçu de la fiche, pipeline et opportunités, paramètres de sept règles d'automatisation, pondérations du potentiel groupe, données fictives et tests.

## Ce qui changerait

1. **Une table `service`** : entité, code stable, libellé, description, ordre d'affichage, actif ou non, auteur et date de chaque modification (journal d'audit).
2. **Un écran _Administration → Services_** (permission `service.gerer`, direction ou administrateur) : ajouter, renommer, réordonner, désactiver. On ne supprime jamais un service déjà utilisé : désactivé, il n'est plus proposé, mais reste lisible dans l'historique des clients et des opportunités.
3. **Une ligne par service détenu** (`client_service` : client, service, statut, date de début, date de fin) à la place de la liste de codes. Cela rend possibles la règle « un client a au moins un service actif » (voir [prospects et clients](prospects-et-clients.md)), l'ancienneté de chaque service et les résiliations datées.
4. **Le potentiel groupe lit ses pondérations dans la table** : pour chaque service, sa pertinence pour une société, pour une personne, et les ajustements par forme juridique, réglables dans le même écran. Un nouveau service entre ainsi tout seul dans le score.
5. **Les règles d'automatisation choisissent leurs services dans la liste** de la table au lieu d'un code saisi.
6. **Correspondance avec les systèmes maîtres** (pour la phase 2) : branche Brokinsoft, article Odoo, type de mandat Abacus. La synchronisation pourra alors déduire seule les services actifs d'un client.

## Reprise des données existantes

Les quatorze services actuels sont chargés dans la table avec leurs codes inchangés. Chaque code de `client_entite.services` devient une ligne `client_service`, avec le statut et la date de début de la relation d'entité. Les opportunités gardent leur code, désormais relié à la table.

## Questions à trancher

- **SV-1** : qui gère le catalogue : la direction, l'administrateur, ou le responsable de chaque entité pour ses propres services ?
- **SV-2** : quelle granularité ? Un service large (« Assurances de choses ») ou des produits plus fins (RC entreprise, ménage, cyber, LAA, perte de gain) ? Les règles parlent déjà de LAA, LPP et perte de gain alors que le catalogue s'arrête à « Assurances de personnes ».
- **SV-3** : faut-il des services de groupe, communs à plusieurs entités ?
- **SV-4** : suivre une date de début et de fin par service, ou garder le statut au niveau de l'entité ?
- **SV-5** : faut-il un prix ou un forfait indicatif par service, par exemple pour les opportunités et le potentiel ?
