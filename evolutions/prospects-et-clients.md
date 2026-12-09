# Séparer les prospects des clients

Statut : **idée** (09.12.2026). Rien n'est codé.

## Règle souhaitée

- **Un client a au minimum un service actif** dans une entité du groupe.
- **Un prospect n'a aucun service.** Il vit à part des clients, dans le pipeline, jusqu'à la signature de son premier service.

## Ce qui existe aujourd'hui

- Il n'y a qu'une seule table, `client`, avec un statut : `prospect`, `actif`, `inactif`, `efface`.
- **Toute ouverture crée un « prospect »** avec un numéro de groupe (`Z-000123`), un consentement à signer et des entités au statut « souhaité ». Ce statut ne change jamais tout seul.
- **Le pipeline n'accepte que des fiches existantes** : une opportunité se crée à partir d'un numéro de groupe. Pour suivre un prospect, il faut donc d'abord lui ouvrir une fiche client complète.
- **La signature d'une opportunité** fait passer la relation d'entité à « actif » avec le service, mais le statut de la fiche reste « prospect » tant que personne ne le modifie.
- La liste des clients mélange les deux (filtre par défaut « Actifs et prospects »).

Conséquence : la liste des clients et les numéros de groupe se remplissent de contacts qui n'ont jamais rien signé, et le statut « prospect » ne dit pas la vérité sur les services.

## Ce qui changerait

1. **Une table `prospect` à part**, plus légère : nom ou raison sociale, contact, entité intéressée, service visé, origine (recommandation, salon, site web, appel, règle), responsable. Pas de numéro de groupe.
2. **Le pipeline accepte un client ou un prospect.** Une opportunité porte l'un ou l'autre, jamais les deux (contrainte en base). « Nouveau prospect » se crée directement depuis le pipeline, sans passer par l'ouverture de client.
3. **La signature convertit le prospect en client** : le formulaire d'ouverture s'ouvre prérempli avec la détection des doublons existante, le numéro de groupe est attribué à ce moment, le service signé est créé « actif », et les activités, tâches et documents du prospect sont repris.
4. **Le statut du client se déduit des services** : au moins un service actif, c'est un client actif. Tous ses services terminés, c'est un ancien client (`inactif`), pas un prospect. Plus de saisie manuelle de ce statut.
5. **Deux listes** : _Clients_ (avec numéro de groupe) et _Prospects_ (avec origine, responsable, ancienneté, prochaine action).
6. **nLPD** : un prospect sans suite a une durée de conservation plus courte qu'un client. Il entre dans l'export et l'effacement.
7. **Ce qui ne change pas** : les règles d'automatisation et le potentiel groupe ne concernent que les clients ; la vente croisée part toujours d'un client existant.

## Reprise des données existantes

Les fiches « prospect » sans aucun service actif deviennent des prospects, avec leurs activités, tâches et opportunités. Leur numéro de groupe est retiré ou gardé en réserve (PR-2). Les fiches qui ont au moins un service actif passent « actif », quel que soit leur statut actuel.

## Questions à trancher

- **PR-1** : d'où viennent les prospects (recommandation, salon, site web, appel entrant, import d'une liste) et qui les saisit ?
- **PR-2** : le numéro de groupe n'est-il attribué qu'à la conversion ? Que faire des numéros déjà donnés à des prospects ?
- **PR-3** : quelles données minimales pour un prospect, et faut-il son consentement avant la première prise de contact ?
- **PR-4** : combien de temps garder un prospect sans suite (proposition : 24 mois après la dernière activité) ?
- **PR-5** : un client dont tous les services sont terminés reste-t-il un « ancien client », ou redevient-il un prospect ?
- **PR-6** : le statut « souhaité » d'une relation d'entité garde-t-il un sens, ou est-il remplacé par les opportunités ?
