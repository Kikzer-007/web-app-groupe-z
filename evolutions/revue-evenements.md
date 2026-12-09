# Revoir les événements et les règles d'automatisation

Statut : **idée** (09.12.2026). Rien n'est modifié ; la revue se fait avec les métiers avant tout changement de code.

## Constat

La phase 3 a livré 13 types d'événements et 17 règles, repris du brief. Plusieurs se recoupent, et sept ne fonctionneront vraiment qu'avec les synchronisations de la phase 2. Il n'est pas sûr que tout soit utile.

## Inventaire

| Événement                        | Produit par              | Règles qui en dépendent                                                           | Sans synchronisation | Remarque                                                                   |
| -------------------------------- | ------------------------ | --------------------------------------------------------------------------------- | -------------------- | -------------------------------------------------------------------------- |
| Entrée d'un salarié              | Fiduciaire (paie Abacus) | Premier salarié → LAA, LPP, perte de gain ; annonce LPP et LAA ; poste de travail | saisie manuelle      | Le plus riche : trois entités concernées                                   |
| Sortie d'un salarié              | Fiduciaire (paie Abacus) | Annonce LPP et LAA ; retrait des accès                                            | saisie manuelle      | La règle d'annonce porte un libellé « entrée ou sortie » en double         |
| Nouvel actif immobilisé          | Fiduciaire (Abacus)      | Assurance du bien                                                                 | saisie manuelle      | Recoupe « matériel facturé → immobilisation »                              |
| Chiffre d'affaires d'une période | Fiduciaire (Abacus)      | Revue des sommes assurées                                                         | saisie manuelle      | Une à quatre fois par an ; utile ?                                         |
| Sinistre annoncé                 | Courtage (Brokinsoft)    | Alerte au fiduciaire si montant élevé                                             | saisie manuelle      |                                                                            |
| Prime d'assurance facturée       | Courtage (Brokinsoft)    | Pièce comptable dans la file de validation                                        | saisie manuelle      | Utile seulement si la fiduciaire tient la comptabilité du client           |
| Société créée                    | Web-app (automatique)    | Forfait informatique Netzys                                                       | oui                  | Recoupe « nouveau mandat fiduciaire » : deux opportunités Netzys possibles |
| Nouveau mandat fiduciaire        | Web-app (automatique)    | Forfait informatique Netzys                                                       | oui                  | Voir ligne précédente                                                      |
| Assurance souscrite              | Courtage (Brokinsoft)    | Audit de sécurité si assurance cyber                                              | saisie manuelle      | Deux événements et deux règles pour un même effet                          |
| Assurance renouvelée             | Courtage (Brokinsoft)    | Audit de sécurité si assurance cyber                                              | saisie manuelle      | Voir ligne précédente                                                      |
| Audit de sécurité réalisé        | Informatique (web-app)   | Assurance cyber                                                                   | saisie manuelle      |                                                                            |
| Matériel informatique facturé    | Informatique (Odoo)      | Mise à jour de l'assurance choses ; immobilisation chez le fiduciaire             | saisie manuelle      | Deux tâches par facture : bruit possible                                   |
| Ticket classé                    | Informatique (Zammad)    | Alerte au courtier si incident de sécurité                                        | saisie manuelle      |                                                                            |

## Démarche proposée

1. **Mesurer avant de couper** : après un mois d'usage réel, l'écran _Règles d'automatisation_ donne les déclenchements sur 30 jours et ce qu'ils ont produit. Une règle qui ne crée rien, ou dont les tâches sont annulées sans suite, est candidate au retrait.
2. **Atelier d'une heure** avec un représentant par entité : pour chaque règle, la personne qui reçoit la tâche ou l'opportunité agit-elle vraiment ? À quelle fréquence ?
3. **Désactiver d'abord** : la désactivation se fait déjà dans l'écran des règles, sans code ni déploiement. On ne supprime du code qu'après quelques semaines sans regret.
4. **Fusions possibles**, à confirmer pendant l'atelier :
   - « Assurance souscrite » et « Assurance renouvelée » en un seul événement « Assurance cyber en vigueur » ;
   - « Société créée » et « Nouveau mandat fiduciaire » en une seule règle Netzys, avec une seule opportunité par client ;
   - « Nouvel actif immobilisé » et « Matériel facturé → immobilisation » : garder un seul chemin.
5. **Garder les événements que la saisie manuelle rend utiles dès aujourd'hui** ; repousser à la phase 2 ceux qui n'ont de sens qu'automatiques (chiffre d'affaires, prime facturée).

## Questions à trancher

- **EV-1** : quelles règles les métiers utilisent-ils réellement ? Réponse attendue après un mois d'usage ou l'atelier.
- **EV-2** : les fusions proposées conviennent-elles ?
- **EV-3** : la saisie manuelle des événements doit-elle rester proposée une fois les synchronisations en place ?
