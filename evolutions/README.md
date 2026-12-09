# Idées d'évolution

Ce dossier rassemble les évolutions envisagées mais **pas encore décidées**. Une fiche par idée : le besoin, ce qui existe déjà, ce qui serait ajouté, et les questions à trancher. Rien de ce qui est décrit ici n'est codé.

Pour lancer une idée, on la valide, puis elle devient un plan dans `docs/plans/` et suit le processus habituel (étapes, branches, tests, recette).

| Idée                                                                      | Statut                   | Résumé                                                                                                                                                                                |
| ------------------------------------------------------------------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Annonce de cas perte de gain maladie](perte-de-gain-maladie.md)          | idée, plan détaillé prêt | Annonce saisie dans la web-app, validée par le courtier, transmise à Brokinsoft ; nouveaux événements et règles                                                                       |
| [Module de gestion des utilisateurs](gestion-utilisateurs.md)             | idée                     | Créer un compte, gérer accès, entités et modules par utilisateur, page « Mon compte », mot de passe                                                                                   |
| [Revoir les événements](revue-evenements.md)                              | idée                     | Inventaire des 13 événements et 17 règles, fusions possibles, démarche pour ne garder que l'utile                                                                                     |
| [Séparer les prospects des clients](prospects-et-clients.md)              | idée                     | Un client a au moins un service, un prospect aucun ; prospects dans le pipeline sans fiche client, conversion à la signature                                                          |
| [Ajouter et gérer les services](catalogue-services.md)                    | idée                     | Services saisis à l'ouverture, puis tenus à jour par Brokinsoft (courtage) ou par le responsable du mandat (fiduciaire) ; catalogue en base, une ligne datée par service              |
| [Relances automatiques au client](relances-client.md)                     | idée à reporter          | Fonctionnement actuel expliqué (J-30, J-10, J-3 par courriel, cases cochées par défaut, rien n'est envoyé aujourd'hui) et points à décider avant d'activer l'envoi                    |
| [Fiche client : mandat fiduciaire et polices](fiche-mandat-et-polices.md) | idée                     | Répartition des tâches du mandat, logiciels, TVA, contacts, historique ; polices Brokinsoft (numéros, échéances, primes, sinistres)                                                   |
| [Gestion des tâches : Asana](gestion-taches-asana.md)                     | idée, réflexion          | Refaire Asana, synchroniser dans les deux sens, ou remplacer progressivement ; tableau commun avec code couleur par entité ; recommandation : inventaire puis remplacement progressif |

Les petites idées notées au fil des phases restent dans `docs/idees.md`.
