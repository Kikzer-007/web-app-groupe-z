# FMS, lot 3 — Finances internes : tarifs, budgets, honoraires, rentabilité — plan

Statut : **validé le 20.12.2026**, réalisé et recetté le 21.12.2026 (étapes 3.0, 3.1, 3.3, 3.4 et 3.5 faites ; 3.2 reportée ; recette : `docs/recette/fms-lot-3.md`) ; toutes les questions (L3-1 à L3-7) tranchées le 20.12.2026. Conception d'ensemble : `evolutions/fms-conception.md` (lot 3 dans la partie E ; règles de calcul en C.5 ; D9 et D10 encore ouvertes). Répond aussi à L1-8 (montants du mandat reportés au lot 3).

**Réserve, rappelée le 18.12.2026** : ce lot se nourrit d'heures et d'honoraires réels. Construit avant le pilote, il est développé et testé sur des données fictives ; les écrans et les seuils seront à revoir avec les premiers chiffres réels.

## 1. Point de départ (20.12.2026)

- **Prestations** (lot 0) : unité (heure, forfait) et tarif horaire de vente par défaut, `prestation.tarif_horaire_vente`.
- **Mandats** (lot 1) : mode de facturation (forfait, temps passé, mixte), début de l'exercice, prestations « réalisées par nous / le client / un tiers ». **Aucun montant** : ni tarif propre, ni honoraire prévu, ni budget.
- **Coût horaire** (lot 0) : `cout_horaire` daté par collaborateur, lisible et modifiable par la direction seulement (`cout_horaire.consulter`, `cout_horaire.modifier`), RLS dédiée. Il s'agit d'un **coût complet** (L3-3) ; le formulaire le dira, et la direction le modifie directement sur la fiche du collaborateur, avec une date de validité.
- **Temps** (lot 2) : saisies au quart d'heure par mandat, tâche et prestation ; statuts brouillon, soumis, validé, refusé ; mois verrouillés ; carte « Heures » sur la fiche mandat (saisies, validées, prévues).
- **Exports** (lot 2) : brique commune CSV et Excel, journalisée, plafonnée à 5 000 lignes.
- **Honoraires** : rien. Les factures sont faites hors de la web-app (D9).

## 2. Objectif du lot

Répondre à « **ce mandat est-il rentable ?** » : pour chaque mandat, comparer ce qui était prévu (budget en heures et en francs), ce qui a été consommé (heures, valeur du temps, coût interne) et ce qui a été facturé (honoraires), avec le détail qui compose chaque chiffre. Signaler les mandats qui dépassent leur budget avant la fin de l'exercice.

## 3. Principes

1. **Trois montants jamais mélangés** (C.5) : valeur du temps (heures × tarif de vente), coût interne (heures × coût horaire à la date de la saisie), honoraires (facturés).
2. **Le coût horaire reste secret.** Aucune personne sans `cout_horaire.consulter` ne lit un coût individuel. Le coût interne d'un mandat est calculé **en base**, par une fonction qui ne renvoie que des totaux ; la table `cout_horaire` garde sa RLS.
3. **La web-app ne facture pas.** Les honoraires viennent d'une saisie ou d'un import du logiciel de facturation ; la web-app ne produit ni facture ni écriture comptable.
4. **Montants hors TVA**, en CHF, à deux décimales ; arrondis seulement à l'affichage.
5. **Tout chiffre est traçable** : un clic mène aux saisies de temps et aux honoraires qui le composent.
6. **Fiduciaire d'abord** (D1) : le module sert la fiduciaire ; le courtage (rémunéré par commissions) n'est pas concerné. Rien n'empêche plus tard Netzys de l'utiliser.
7. Comme aux lots précédents : RLS, audit, tests de refus pour chaque permission, export et effacement nLPD, axe, export CSV et Excel de chaque nouvelle liste, refonte UX direction A.

## 4. Droits

Nouveau module **`finances`** (« Finances internes »).

| Permission              | Action    | Rôles de départ proposés                          |
| ----------------------- | --------- | ------------------------------------------------- |
| `budget.gerer`          | modifier  | direction ; responsable du mandat pour son mandat |
| `honoraire.saisir`      | créer     | direction, back-office (L3-2)                     |
| `honoraire.importer`    | créer     | direction                                         |
| `rentabilite.consulter` | consulter | direction seule (L3-3)                            |
| `finances.exporter`     | exporter  | direction                                         |

`cout_horaire.consulter` et `cout_horaire.modifier` restent inchangés (direction). **Coût interne et marge : direction seule (L3-3).** Le responsable du mandat voit le budget (heures et francs), les heures consommées, la valeur du temps, les honoraires facturés et le taux de réalisation de ses mandats, sans `rentabilite.consulter`. Un membre qui n'est pas responsable ne voit ni budget en francs, ni honoraires ; il continue de voir ses heures et les heures prévues.

## 5. Schéma de données

### 5.1 Tarifs et montants du mandat

- **Simplifié à l'étape 3.0** : le tarif et le forfait vivent dans la ligne de budget de l'année (§ 5.2), pas dans `mandat_prestation`. Ils changent d'une année à l'autre, restent dans le module Finances (fermé avec lui, invisibles des membres qui ne sont pas responsables) et le forfait n'est pas saisi deux fois : pour un mandat au forfait, les honoraires prévus de la ligne sont le forfait de l'année.
- Tarif retenu pour une heure : celui de la ligne de budget de l'année, sinon celui de la prestation ; une heure sans tarif est comptée et signalée (« heures sans tarif »), jamais valorisée à zéro en silence.

### 5.2 Budgets

- **`budget_mandat`** (`mandat_id`, `annee`, `prestation_id` facultatif, `minutes`, `montant` (honoraires prévus, ou forfait), `tarif_horaire` facultatif, `remarque`, auteur, date) : un budget par mandat, année et prestation ; une ligne sans prestation vaut pour tout le mandat. Année **civile** (L3-4).
- Copie de l'année précédente en un clic (« Reprendre le budget 2026 pour 2027 »).
- Audité, montant, tarif et remarque masqués dans le journal (l'historique du client est lisible au-delà du responsable) ; refus en base des montants négatifs, des minutes non multiples de 15, d'une prestation hors du mandat et de toute écriture sur un mandat terminé.

### 5.3 Honoraires

- **`honoraire`** (`mandat_id`, `prestation_id` facultatif, `date_facture`, `periode_du`, `periode_au` facultatives, `montant` HT, `statut` facturé / encaissé / annulé, `numero_facture`, `source` saisie / import, `cle_import` unique, auteur).
- Une facture annulée reste visible, barrée, et sort des totaux. Une note de crédit se saisit en montant négatif.
- **Précisé à l'étape 3.1** : l'entité de la ligne est posée par la base (celle du mandat) et garde la ligne lisible après détachement nLPD ; un numéro de facture est unique par entité ; une ligne n'est jamais supprimée (on l'annule) ; montant et remarque sont masqués dans le journal. Le responsable du mandat lit les honoraires de son mandat sans les saisir.
- Les honoraires d'un mois verrouillé pour le temps ne sont pas bloqués : la comptabilité garde la main sur sa propre clôture.

### 5.4 Calculs, en base

- `app_rentabilite_mandat(mandat, du, au)` (SECURITY DEFINER, vérifie elle-même `rentabilite.consulter` ou la responsabilité du mandat ; coût interne et marge renvoyés vides sans `rentabilite.consulter`) : heures validées (L3-6 ; les soumises à part, « en attente de validation »), valeur du temps, coût interne, heures sans tarif, heures sans coût, honoraires, marge, marge %, taux de réalisation, budget et écarts. Elle ne renvoie jamais de coût par personne.
- Le détail par personne (heures, valeur) reste lisible du responsable ; le coût par personne seulement avec `cout_horaire.consulter`.
- Vue `rentabilite_mandats` pour le portefeuille, sur le même calcul, filtrée par la RLS des mandats.
- **Réalisé à l'étape 3.3** : une seule fonction, `app_rentabilite_mandats(mandats[], du, au)`, sert la fiche et le portefeuille (pas de vue) ; l'année civile seule pour l'instant (pas de période libre). Pas encore : regroupements par prestation, responsable ou client, détail traçable des saisies valorisées, coût par personne.

## 6. Écrans

Coût interne et marge n'apparaissent, à l'écran comme dans les exports, qu'avec `rentabilite.consulter` (direction, L3-3) ; un responsable voit les mêmes écrans pour ses mandats, sans ces colonnes.

- **Fiche mandat, onglet « Finances »** (remplace la carte Heures du suivi pour qui a le droit) : budget de l'année par prestation (heures, francs) et sa saisie ; consommé (heures, valeur du temps) ; honoraires facturés ; marge et taux de réalisation ; jauge budget avec les seuils (§ 7) ; liens vers le détail des saisies et des honoraires.
- **Menu Finances internes**
  - **Rentabilité** : une ligne par mandat (client, responsable, mode de facturation, budget, consommé, honoraires, marge, %), filtres par année ou période, entité, responsable, prestation, « en dépassement seulement » ; totaux en pied ; regroupement par prestation, par responsable, par client. Export.
  - **Honoraires** : liste filtrable, saisie, correction, annulation ; export.
  - **Import des honoraires** : dépôt d'un fichier, aperçu à blanc (lignes reconnues, mandat trouvé par numéro de mandat ou de client, doublons, erreurs ligne par ligne), puis import. Format de départ : **l'export des factures d'Odoo** (L3-1), le mandat retrouvé par la référence du client ; rejouable sans doublon grâce à la clé de la ligne (numéro de facture).
  - **Budgets** : tableau de tous les budgets de l'année, saisie en série, copie de l'année précédente ; export.
- **Prestations** (référentiel existant) : le tarif horaire de vente devient visible et modifiable dans le formulaire.
- **Accueil** : pour un responsable, une carte « Mes mandats en dépassement ».

## 7. Dépassements

- Deux seuils sur les heures et sur les francs : **avertissement à 80 %** du budget, **dépassement à 100 %** (L3-5, validés le 20.12.2026 ; administrables).
- Le franchissement d'un seuil crée **une tâche** au responsable du mandat (une seule par mandat, année et seuil), par le cron quotidien existant ; il ne recrée jamais une tâche déjà créée.
- La pastille « 80 % » ou « dépassé » apparaît dans le portefeuille des mandats, la liste Rentabilité et la fiche mandat.

## 8. Exports CSV et Excel

Rentabilité (portefeuille et regroupements), honoraires, budgets, détail d'un mandat (saisies valorisées et honoraires). Tous avec `finances.exporter`, journalisés, plafonnés à 5 000 lignes ; aucune colonne de coût individuel sans `cout_horaire.consulter`.

## 9. nLPD

- **Export** du client : budgets et honoraires de ses mandats.
- **Effacement** : les budgets partent avec le mandat. Les honoraires sont des pièces comptables (10 ans, art. 958f CO, Q15) : ils sont **détachés** (L3-7) comme les heures (sans client, mandat ni numéro de facture ; montant, date, entité et prestation gardés pour les statistiques), la pièce légale restant dans le logiciel de facturation.

## 10. Données fictives

Le seed reçoit des tarifs, des forfaits, des budgets 2026, des coûts horaires et des honoraires fictifs, de sorte que la liste Rentabilité montre au moins un mandat rentable, un mandat en avertissement et un mandat en dépassement. Un fichier d'import d'exemple, fictif, sert aux tests (format selon L3-1).

## 11. Étapes et branches

| Étape | Branche               | Contenu                                                                                                                                             |
| ----- | --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| 3.0   | `fms/l3-budgets`      | Module Finances, droits, tarifs et forfaits du mandat, budgets, onglet Finances (budget) (**fait le 20.12.2026**)                                   |
| 3.1   | `fms/l3-honoraires`   | Honoraires : saisie, liste, annulation, export ; nLPD (**fait le 20.12.2026**)                                                                      |
| 3.2   | `fms/l3-import`       | Import des honoraires depuis l'export Odoo (CSV et Excel), à blanc puis exécuté (**reportée le 21.12.2026**, en attente d'un exemple d'export Odoo) |
| 3.3   | `fms/l3-rentabilite`  | Calculs en base, onglet Finances complet, liste Rentabilité, détail traçable, exports (**fait le 21.12.2026**)                                      |
| 3.4   | `fms/l3-depassements` | Seuils, pastilles, tâches au responsable, carte d'accueil (**fait le 21.12.2026**)                                                                  |
| 3.5   | `fms/l3-recette`      | Recette du lot 3 (**fait le 21.12.2026**)                                                                                                           |

Chaque étape est fusionnée seule, avec ses tests (unitaires, intégration, bout en bout) et sa mise à jour de `docs/decisions.md`.

## 12. Hors lot (et où ça va)

- Indicateurs agrégés, capacité, taux d'occupation : lot 4 (cockpit).
- Intégration directe d'Odoo par son API (Q21), à la place de l'import de fichier : après la V1, avec la phase 2.
- Facturation depuis la web-app, débiteurs, relances de paiement : non (principe 3).
- Rentabilité du courtage (commissions) : non (D1).

## 13. Questions ouvertes pour ce lot

- **L3-1** (D9) : quel logiciel produit les factures de la fiduciaire, et quel export peut-il fournir (CSV, Excel ; colonnes) ? Un exemple anonymisé avec des valeurs inventées suffit. À défaut, je pars d'un format simple documenté (numéro de mandat ou de client, date, numéro de facture, prestation, montant HT, statut). Réponse (20.12.2026) : **sûrement Odoo**. L'import part de l'export des factures client d'Odoo (numéro, client et sa référence, date, montant hors taxes, statut de paiement) ; un exemple d'export avec des valeurs inventées reste utile avant l'étape 3.2. Le mandat se retrouve par la référence du client dans Odoo, qui reprend le numéro de client de la web-app.
- **L3-2** : qui saisit les honoraires : la direction seule, ou aussi le back-office ou le secrétariat fiduciaire ? Réponse (20.12.2026) : la direction et le back-office ; l'import reste à la direction.
- **L3-3** (D10) : le coût horaire est-il un **coût complet** (salaire, charges, frais généraux) ? Le responsable d'un mandat voit-il la marge de son mandat ? Proposition : oui, sans aucun coût individuel. Attention : sur un mandat où une seule personne travaille, la marge laisse deviner son coût. Réponse (20.12.2026) : **non, coût interne et marge pour la direction seule** ; le coût horaire est un **coût complet** (salaire, charges sociales, part des frais généraux), saisi et modifié par la direction.
- **L3-4** : budgets par **année civile** (proposé, plus simple pour le cabinet) ou par exercice comptable du client ? Réponse (20.12.2026) : année civile.
- **L3-5** : seuils de 80 % et 100 % ; tâche au responsable à chaque seuil ? Réponse (20.12.2026) : oui, 80 % et 100 %, avec une tâche au responsable à chaque seuil.
- **L3-6** : heures prises en compte : **validées seulement** (proposé ; les soumises apparaissent à part « en attente de validation ») ou toutes ? Réponse (20.12.2026) : validées seulement.
- **L3-7** : honoraires à l'effacement nLPD d'un client : détachés comme proposé au § 9 ? Réponse (20.12.2026) : oui.
