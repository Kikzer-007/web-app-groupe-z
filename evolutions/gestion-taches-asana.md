# Gestion des tâches : remplacer Asana ou cohabiter avec lui ?

Statut : **idée, réflexion** (09.12.2026). Rien n'est codé ni décidé.

## Contexte

La fiduciaire organise son travail dans Asana. La web-app a son propre module de tâches, utilisé par les règles d'automatisation, les relances d'échéances et les collaborateurs des trois entités. Deux voies sont envisagées :

1. **Remplacer Asana** par une structure équivalente dans la web-app, et économiser les licences.
2. **Un tableau hybride** : les tâches de la fiduciaire restent synchronisées avec Asana dans les deux sens (créées dans la web-app ou dans Asana, toujours identiques), et la web-app y ajoute, avec un code couleur, les tâches du courtage et de l'informatique, qui ne vont pas dans Asana.

## Ce que fait le module de tâches aujourd'hui

- Une tâche : titre, description, échéance, priorité, statut (à faire, en cours, terminée, annulée), responsable, client et entité facultatifs.
- _Mes tâches_ (échues en premier) et l'onglet _Tâches_ de chaque fiche ; création rapide ; fonctionne sans JavaScript.
- Tâches créées automatiquement par les règles et par les relances d'échéances, avec leur origine.
- Cloisonnement par entité en base : un courtier ne voit pas les tâches de la fiduciaire.

Il manque ce qui fait l'intérêt d'Asana : projets et sections, vue tableau (colonnes), sous-tâches, dépendances, commentaires et mentions, pièces jointes sur la tâche, tâches récurrentes, modèles de projets, notifications, application mobile, vue calendrier ou chronologie.

## Les options

| Option                                             | Principe                                                                                                                                                                                                | Pour                                                                                                                                                       | Contre                                                                                                                                                                                                                                                                                       |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A. Refaire Asana dans la web-app**               | Tableau, projets, sous-tâches, récurrence, commentaires, modèles ; Asana arrêté                                                                                                                         | Plus de licences ; un seul outil ; tâches reliées aux fiches, échéances et règles ; données hébergées en Suisse ; vue transverse des trois entités         | Gros chantier ; Asana est riche et l'on risque d'en refaire la moitié ; l'application mobile et les notifications sont à construire ; changement d'habitude pour la fiduciaire ; reprise de l'historique                                                                                     |
| **B. Hybride, synchronisation dans les deux sens** | La web-app et Asana gardent les mêmes tâches fiduciaires ; la web-app ajoute les tâches courtage et informatique, en couleur                                                                            | Rien ne change pour la fiduciaire ; vue unique pour la direction et les autres entités                                                                     | La plus complexe et la plus fragile : conflits quand les deux côtés modifient, doublons, suppressions, correspondance des projets avec les clients, des personnes, des statuts ; deux sources de vérité ; licences toujours payées ; données envoyées à un service américain (voir plus bas) |
| **C. Hybride, Asana en lecture seule**             | Asana reste maître des tâches fiduciaires ; la web-app les affiche (import régulier) à côté de ses propres tâches ; « Créer dans Asana » depuis la web-app, sans modification croisée                   | Vue unique, bien plus simple que B ; aucun conflit possible ; rien ne change pour la fiduciaire                                                            | On modifie une tâche fiduciaire dans Asana, pas dans la web-app ; licences toujours payées ; même question d'hébergement                                                                                                                                                                     |
| **D. Remplacement progressif**                     | Enrichir le module de la web-app avec ce que la fiduciaire utilise vraiment dans Asana ; pilote avec une équipe ; pendant la transition, Asana affiché en lecture seule (option C) ; puis arrêt d'Asana | Investissement ciblé sur l'usage réel ; décision prise sur des faits ; pas de synchronisation bidirectionnelle à maintenir ; économie des licences au bout | Demande un inventaire honnête de l'usage d'Asana et un pilote ; période de transition avec deux outils                                                                                                                                                                                       |

## Mon avis

**J'éviterais la synchronisation dans les deux sens comme solution durable (option B).** Garder deux outils parfaitement identiques demande de trancher chaque conflit, de suivre chaque suppression, de faire correspondre projets, personnes et statuts qui n'ont pas la même forme des deux côtés. Le coût de construction et de maintenance approche celui des fonctions qu'on voudrait éviter de refaire, et les licences restent dues.

**Je recommande l'option D, en commençant par un inventaire.** La décision dépend de ce que la fiduciaire fait vraiment dans Asana :

- si ce sont surtout des **listes de travaux récurrents par mandat** (bouclements, décomptes TVA, salaires mensuels, déclarations d'impôt), la web-app peut les porter mieux qu'Asana : elle connaît le client, le mandat (voir [fiche mandat](fiche-mandat-et-polices.md), répartition des tâches), les échéances et les relances. Des **modèles de tâches récurrentes par prestation** généreraient le travail de l'année automatiquement ;
- si la fiduciaire s'appuie sur des fonctions avancées (chronologie, portefeuilles, formulaires, automatisations Asana, application mobile au quotidien), **garder Asana avec l'option C** est plus raisonnable, et la web-app se concentre sur ce qu'elle fait de mieux : la vue client et transverse.

Dans les deux cas, l'option C peut être livrée en premier : elle donne tout de suite la vue unique, sans risque, et sert de transition.

## Le tableau de tâches (commun à C et D)

- **Vue tableau** : colonnes par statut (à faire, en cours, terminé) ou par échéance (en retard, cette semaine, plus tard), au choix ; regroupement par client ou par responsable ; filtres entité, responsable, client, origine.
- **Code couleur par entité**, selon la charte : bleu courtage, orange fiduciaire, violet informatique, vert-bleu pour les actions. Les tâches venues d'Asana portent en plus une petite mention « Asana » et un lien vers la tâche d'origine. La couleur n'est jamais la seule information : l'entité est aussi écrite (accessibilité).
- **Déplacement** à la souris et par un menu « Déplacer vers » au clavier, comme le pipeline.
- **Cloisonnement inchangé** : chacun ne voit que les tâches de ses entités ; la direction voit tout.

## Contraintes à respecter

- **Hébergement** : Asana est un service américain. Vos instructions interdisent d'envoyer des données clients hors de Suisse ou de l'UE sans accord écrit. La fiduciaire y met déjà des données ; mais **toute synchronisation depuis la web-app (options B et C) demande cet accord écrit**, et de vérifier si votre contrat Asana inclut l'hébergement des données en Europe.
- **Architecture** : la web-app n'appelle jamais un logiciel externe directement. L'import et la création dans Asana passeraient par Windmill (API et webhooks d'Asana), comme pour Abacus et Brokinsoft.
- **Correspondance des clients** : il faut savoir à quel client correspond une tâche ou un projet Asana (champ personnalisé « N° groupe », ou un projet par client).

## Questions à trancher

- **TA-1** : comment la fiduciaire utilise-t-elle Asana : un projet par client, par type de travail, par collaborateur ? Quelles fonctions sont indispensables ?
- **TA-2** : combien de licences Asana, à quel coût annuel ? (pour comparer avec le développement)
- **TA-3** : votre contrat Asana prévoit-il l'hébergement des données en Europe, et accepteriez-vous par écrit une synchronisation depuis la web-app ?
- **TA-4** : la fiduciaire serait-elle prête à un pilote sur la web-app avec une équipe ou quelques mandats ?
- **TA-5** : faut-il reprendre l'historique des tâches d'Asana, ou seulement les tâches ouvertes ?
- **TA-6** : l'application mobile d'Asana est-elle utilisée au quotidien ?
