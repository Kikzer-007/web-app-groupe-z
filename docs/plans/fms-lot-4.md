# FMS, lot 4 — Cockpit : indicateurs, capacité, aide à l'affectation — plan

Statut : **validé le 21.12.2026**, **terminé le 22.12.2026** (recette : `docs/recette/fms-lot-4.md`) ; questions L4-1 à L4-8 tranchées le 21.12.2026 (§ 13). La conception d'ensemble est dans `evolutions/fms-conception.md` (lot 4 dans la partie E, navigation en C.2, taux d'occupation en C.5). Le D1 s'applique : le cockpit et la capacité font partie du socle commun au groupe.

**Réserve, comme au lot 3** : les indicateurs se nourrissent d'heures, d'absences et d'honoraires réels. Le lot est développé et testé sur des données fictives. Les cibles (taux d'occupation, seuils de charge) seront à revoir avec les premiers chiffres du pilote.

## 1. Point de départ (21.12.2026)

- **Collaborateurs** (lot 0) :
  - contrat daté : taux d'activité et heures hebdomadaires ;
  - absences datées, avec un taux : le type est réservé au RH, les collègues voient seulement « absent » ;
  - équipes, avec leur responsable ;
  - compétences par prestation, avec un niveau administrable, et la matrice des compétences avec son export ;
  - coût horaire complet (direction).
- **Le responsable d'équipe** (L0-5) voit déjà le contrat et les absences de son équipe, sans le motif. La base le reconnaît par `equipe.responsable_id`.
- **Temps** (lot 2) :
  - saisies au quart d'heure, sur un mandat ou sur une activité interne ;
  - validation et verrouillage du mois ;
  - temps prévu sur les tâches (`duree_prevue_minutes`).
- **Opérations** (lot 2) : tâches avec statuts et retards, processus et leur avancement, échéances.
- **Finances** (lot 3) : budgets, honoraires, rentabilité par mandat (`app_rentabilite_mandats`), dépassements, carte d'accueil « Mes mandats en dépassement ».
- **Accueil** : mes tâches, mes recommandations, mes mandats, mes dépassements, derniers clients. Pas d'indicateur chiffré.
- **Manquent** :
  - les jours fériés ;
  - le calcul de la capacité et du taux d'occupation ;
  - toute vue agrégée (cabinet, entité, équipe) ;
  - l'aide à l'affectation.

## 2. Objectif du lot

Trois questions, chacune avec sa réponse chiffrée et le détail qui la compose :

1. **Où en est le cabinet ?** Indicateurs financiers et opérationnels de l'entité ou du groupe, sur la période choisie. Destinataire : la direction.
2. **Qui est chargé, qui a de la place ?** Capacité, heures saisies et charge prévue, par personne et par équipe, sur les semaines passées et à venir. Destinataires : la direction et les responsables d'équipe.
3. **Qui mettre sur ce mandat ou cette tâche ?** Les collaborateurs compétents pour la prestation, ceux de la même équipe d'abord, puis classés par niveau et par disponibilité. Destinataires : le responsable du mandat et la direction.

Et pour chacun, **« Mon cockpit »** : mes heures face à ma capacité, mon taux d'occupation, mes tâches et mes alertes.

## 3. Principes

1. **Calculé en base, jamais stocké en double.** Les indicateurs sont lus en direct, par des fonctions SQL qui renvoient des totaux (comme `app_rentabilite_mandats`). Pas de tables d'agrégats au lot 4. Des instantanés mensuels pourront venir si les temps de réponse l'exigent (§ 12).
2. **Tout chiffre est traçable** (C.5) : un clic mène à la liste filtrée qui le compose (tâches, saisies, mandats, absences).
3. **Les droits existants décident.** Un indicateur ne montre que ce que l'utilisateur pourrait lire ailleurs :
   - coût interne et marge : direction seule (L3-3) ;
   - type d'absence : RH seul ;
   - jamais de coût individuel ;
   - un responsable d'équipe voit la capacité de son équipe, pas celle des autres.
4. **Capacité théorique** (C.5) = heures hebdomadaires du contrat (saisies au taux d'activité ; à défaut 42 h × taux d'activité) ÷ 5, chaque jour ouvré (lundi à vendredi) sous contrat, moins les jours fériés, moins les absences (au prorata de leur taux). _Précisé à l'étape 4.0 : le champ « heures par semaine » du contrat est déjà au taux d'activité, comme dans les données fictives ; le formulaire le dit._
5. **Deux taux, jamais confondus** :
   - **taux d'occupation** = heures saisies (clients et interne) ÷ capacité ;
   - **taux productif** = heures sur des mandats clients ÷ capacité.

   Les heures validées seules comptent pour la période close ; pour le mois ouvert, les heures soumises et en brouillon sont montrées à part, comme au lot 3 (L3-6).

6. **La charge prévue est une estimation**, affichée comme telle : temps prévu des tâches ouvertes, placé sur la semaine de leur échéance (L4-4).
7. **L'aide à l'affectation propose, elle ne décide pas.** Aucune affectation automatique.
8. Comme aux lots précédents : RLS, audit, tests de refus pour chaque permission, axe, export CSV et Excel de chaque nouvelle liste, refonte UX direction A.

## 4. Droits

Nouveau module **`cockpit`** (« Cockpit »).

| Permission           | Action    | Rôles de départ proposés                                                                                                                             |
| -------------------- | --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cockpit.consulter`  | consulter | direction (toutes les entités autorisées) ; le **responsable d'équipe** voit les tuiles Opérations et Capacité de son équipe, sans permission (L4-3) |
| `capacite.consulter` | consulter | direction ; le **responsable d'équipe** voit son équipe sans permission (comme L0-5) ; chacun voit la sienne                                         |
| `capacite.exporter`  | exporter  | direction                                                                                                                                            |
| `cockpit.parametrer` | modifier  | direction (seuils de charge et cible, § 5.3 ; ajoutée à l'étape 4.0)                                                                                 |
| `jour_ferie.gerer`   | modifier  | direction, administrateur                                                                                                                            |

Les indicateurs financiers du cockpit reprennent les droits du lot 3 : `rentabilite.consulter` pour le coût et la marge. Sans cette permission, la tuile financière montre les honoraires et la valeur du temps, sans coût ni marge.

## 5. Schéma de données

### 5.1 Jours fériés

- **`jour_ferie`** (`date`, `libelle`, `canton` facultatif : vide pour un jour férié fédéral ou commun à toutes les entités). C'est un référentiel administrable et daté (C.1, principe 4), audité.
- Rattachement : chaque entité a un canton de travail (`entite.canton`, nouveau, facultatif) ; un collaborateur suit les jours fériés du canton de son entité. **Vaud pour les trois entités** (L4-1) ; pas d'exception par personne.
- Le seed charge les jours fériés **publics** vaudois et fédéraux 2026 et 2027. Ce sont des données publiques, pas des données de client.

### 5.2 Calculs, en base

- **`app_capacite(utilisateurs[], du, au)`** (SECURITY DEFINER ; elle vérifie elle-même `capacite.consulter`, la responsabilité d'équipe ou l'utilisateur lui-même). Par personne et par semaine, elle renvoie :
  - capacité, jours fériés et absences (en minutes, sans type d'absence) ;
  - heures saisies : clients, interne, validées, soumises, brouillons ;
  - charge prévue : temps prévu des tâches ouvertes dont l'échéance tombe dans la semaine, et tâches sans temps prévu comptées à part ;
  - taux d'occupation, taux productif, et charge prévue ÷ capacité.
- **`app_indicateurs_cockpit(entites[], du, au)`** (SECURITY DEFINER, `cockpit.consulter`). Elle renvoie des totaux seulement :
  - **financiers**, repris du lot 3 : honoraires, valeur du temps, coût interne et marge (vides sans `rentabilite.consulter`), taux de réalisation, nombre de mandats en avertissement et en dépassement ;
  - **opérationnels** : tâches ouvertes, en retard, en attente du client ; échéances des 30 prochains jours non faites ; processus en retard ; semaines soumises à valider ; mois passés non verrouillés ;
  - **capacité** : capacité, heures, taux d'occupation et taux productif de l'entité ;
  - **portefeuille** : mandats actifs, mandats à compléter, mandats sans budget pour l'année.
- **Index** : vérifiés sur `saisie_temps (utilisateur_id, date)`, `tache (responsable_id, echeance)` et `absence (du, au)` ; ajoutés si le plan d'exécution le demande, sur les données fictives d'un cabinet de 30 personnes.

### 5.3 Seuils de charge

- **`seuil_charge`** (même modèle que `seuil_budget` au lot 3) : **surcharge** si la charge prévue d'une semaine dépasse 110 % de la capacité ; **sous-occupation** si le taux d'occupation d'un mois clos est sous 60 %. Valeurs administrables par la direction (L4-5). Une troisième valeur, la **cible du taux productif** (75 %, L4-2), sert de repère sur les jauges.
- Effet : une pastille sur la capacité et le cockpit. **Pas de tâche** créée : contrairement au budget, la charge varie chaque semaine.

## 6. Écrans

- **Accueil = « Mon cockpit »**, pour chaque collaborateur qui saisit du temps : une carte **Ma capacité** en tête de la colonne de droite :
  - la semaine : heures saisies, capacité, charge prévue ;
  - le mois : taux d'occupation et taux productif ;
  - mes prochaines absences ;
  - un lien vers Ma semaine.

  Les cartes existantes restent.

- **Menu Cockpit** (direction ; responsable d'équipe pour son équipe, sans la tuile Finances ni la tuile Portefeuille, L4-3) : une page de tuiles, filtrées par période (mois, trimestre, année, avec la même période de l'année précédente en comparaison, L4-7) et par entité ou équipe.
  - **Finances** : honoraires, valeur du temps, marge (selon les droits), réalisation, mandats en dépassement.
  - **Opérations** : tâches en retard, échéances proches, processus en retard, heures à valider, mois à verrouiller.
  - **Capacité** : occupation et productivité de l'entité ; équipes en surcharge ou en sous-occupation.
  - **Portefeuille** : mandats actifs, à compléter, sans budget.

  Chaque chiffre ouvre la liste existante, déjà filtrée (tâches, échéances, avancement, validation, mandats, rentabilité, capacité).

- **Actions de la direction** (sur la même page) : une liste courte de ce qui attend une décision :
  - semaines à valider depuis plus de 7 jours ;
  - mois passés non verrouillés ;
  - mandats sans responsable ou à compléter ;
  - mandats en dépassement dont la tâche est encore ouverte ;
  - collaborateurs actifs sans contrat ou sans coût horaire.
- **Collaborateurs → Capacité** (direction ; responsable d'équipe pour son équipe) : une grille personnes × semaines.
  - Semaines passées : taux d'occupation réel. Semaines à venir : charge prévue face à la capacité.
  - Pastilles de surcharge et de sous-occupation.
  - Filtres : entité, équipe, période (par défaut, 4 semaines passées et 8 à venir).
  - Un clic sur une cellule ouvre le détail : saisies de la semaine, tâches prévues, absences sans motif.
  - Export.
- **Aide à l'affectation** (L4-6) : la liste des collaborateurs compétents. Les membres de l'équipe du responsable du mandat viennent d'abord ; dans chaque groupe, le classement suit le niveau de compétence sur la prestation, puis la capacité libre sur les 4 semaines à venir. Elle s'affiche à trois endroits :
  - à l'ajout d'un membre à l'équipe d'un mandat ;
  - à la réassignation d'une tâche ;
  - depuis une colonne de la matrice des compétences.

  Chaque proposition montre son niveau et sa disponibilité ; le choix reste manuel.

- **Administration → Jours fériés** : liste par année et par canton, ajout, modification, copie d'une année sur l'autre.

## 7. Alertes

- Surcharge et sous-occupation : des pastilles seulement (§ 5.3).
- La liste « Actions de la direction » (§ 6) tient lieu d'alerte pour la direction. Elle se calcule à l'ouverture et n'envoie rien.
- Pas d'e-mail, pas de notification au lot 4.

## 8. Exports CSV et Excel

Capacité (une ligne par personne et par semaine), tuiles du cockpit (une ligne par indicateur, avec sa période et sa comparaison), actions de la direction, jours fériés. Comme aux lots précédents, tous les exports sont journalisés et plafonnés à 5 000 lignes, sans type d'absence ni coût individuel.

## 9. nLPD

- Le lot n'ajoute **aucune donnée de client** : les indicateurs sont des calculs sur des tables déjà couvertes (temps, tâches, mandats, honoraires).
- Les données des collaborateurs (contrats, absences) restent régies par le lot 0. La capacité ne montre jamais le type d'absence (une maladie apparaît comme « absent »).
- `jour_ferie` ne contient pas de données personnelles.

## 10. Données fictives

Le seed reçoit :

- des contrats pour tous les collaborateurs fictifs, avec des taux d'activité variés (100 %, 80 %, 60 %) ;
- des absences sur les semaines passées et à venir ;
- un temps prévu sur une partie des tâches ouvertes ;
- les jours fériés publics.

La page Capacité montre ainsi au moins une personne en surcharge, une en sous-occupation et une absence à venir.

## 11. Étapes et branches

| Étape | Branche              | Contenu                                                                                                                             |
| ----- | -------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| 4.0   | `fms/l4-capacite`    | Module Cockpit, droits, jours fériés, `app_capacite`, carte « Ma capacité » à l'accueil (**fait le 22.12.2026**)                    |
| 4.1   | `fms/l4-grille`      | Page Capacité (grille personnes × semaines, détail, seuils de charge, export) (**fait le 22.12.2026**)                              |
| 4.2   | `fms/l4-cockpit`     | `app_indicateurs_cockpit`, page Cockpit, comparaison N-1, liens vers les listes filtrées, actions, exports (**fait le 22.12.2026**) |
| 4.3   | `fms/l4-affectation` | Aide à l'affectation : équipe du mandat, réassignation de tâche, matrice des compétences (**fait le 22.12.2026**)                   |
| 4.4   | `fms/l4-recette`     | Recette du lot 4 (**fait le 22.12.2026**)                                                                                           |

Chaque étape est fusionnée seule, avec ses tests (unitaires, intégration, bout en bout) et sa mise à jour de `docs/decisions.md`.

## 12. Hors lot (et où ça va)

- Indicateurs commerciaux (pipeline, offres) et qualité : lot 5.
- Instantanés mensuels des indicateurs et courbes sur plusieurs années : après le pilote, si les temps de réponse ou l'historique l'exigent.
- Planification fine (heures réservées par jour, diagramme de Gantt) : non. La charge prévue reste une estimation par semaine.
- Prévisions financières (honoraires à facturer, trésorerie) : non. La web-app ne facture pas (lot 3, principe 3).
- Import des absences depuis un logiciel RH ou de salaires (D12) : après la V1.

## 13. Questions pour ce lot (tranchées le 21.12.2026)

- **L4-1** : **jours fériés**. Quel canton pour chaque entité (lieu de travail) ? Faut-il gérer un collaborateur qui travaille dans un autre canton que son entité ? Proposition : un canton par entité ; pas d'exception par personne au lot 4. Réponse (21.12.2026) : **Vaud pour les trois entités** ; pas d'exception par personne.
- **L4-2** : **taux d'occupation**. Gardez-vous les deux taux (§ 3.5 : toutes les heures saisies, et les heures sur mandats clients seulement) ? Avez-vous une **cible** (par exemple 75 % de taux productif) à afficher comme repère ? Réponse (21.12.2026) : **les deux taux**, avec une **cible de 75 %** sur le taux productif, réglable par la direction.
- **L4-3** : **qui voit quoi**. Proposition :
  - la direction voit tout le cockpit ;
  - un responsable d'équipe voit la capacité de son équipe, mais ni les finances ni la page Cockpit ;
  - chaque collaborateur voit sa propre carte.

  Faut-il ouvrir au responsable d'équipe les indicateurs opérationnels de son équipe (tâches en retard, heures à valider) ?

  Réponse (21.12.2026) : le responsable d'équipe voit la **capacité et les indicateurs opérationnels de son équipe** (tâches en retard, heures à valider), pas les finances.

- **L4-4** : **charge prévue**. Proposition : le temps prévu des tâches ouvertes, sur la semaine de leur échéance. Autre option, en plus : les heures de budget restantes des mandats, réparties sur les semaines qui restent dans l'année. Plus complet, mais plus approximatif. Réponse (21.12.2026) : **tâches seules**.
- **L4-5** : **seuils de charge**. Surcharge à 110 % et sous-occupation à 60 %, en pastilles seulement, sans tâche. Est-ce que cela convient ? Réponse (21.12.2026) : oui, 110 % et 60 %, en pastilles, sans tâche.
- **L4-6** : **aide à l'affectation**. Les critères sont le niveau de compétence sur la prestation, puis la disponibilité sur 4 semaines. Faut-il un autre critère (même équipe, langue du client, continuité avec l'année précédente) ? Réponse (21.12.2026) : **la même équipe d'abord**, puis le niveau de compétence et la disponibilité.
- **L4-7** : **périodes du cockpit**. Mois, trimestre, année civile, avec la même période de l'année précédente en comparaison. Avez-vous besoin d'une autre découpe (par exemple l'exercice d'un client, non proposé) ? Réponse (21.12.2026) : oui, mois, trimestre, année et comparaison avec l'année précédente.
- **L4-8** : **page d'accueil de la direction**. La conception (C.2) faisait de l'accueil le cockpit. Proposition : l'accueil reste « Mon cockpit » pour chacun, et la direction ouvre le Cockpit depuis le menu. Préférez-vous que la direction arrive directement sur le Cockpit ? Réponse (21.12.2026) : la direction arrive sur l'accueil ; le Cockpit s'ouvre depuis le menu.
