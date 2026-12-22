# FMS, lot 5 — Qualité, demandes clients et CRM — plan

Statut : **validé le 22.12.2026**, **terminé le 22.12.2026** (recette : `docs/recette/fms-lot-5.md`) ; questions L5-1 à L5-8 tranchées le 22.12.2026 (§ 13). La conception d'ensemble est dans `evolutions/fms-conception.md` (lot 5 dans la partie E ; modèle de données en C.3 ; questions D8 et D13) et dans `evolutions/prospects-et-clients.md` (questions PR-1 à PR-6). Le D1 s'applique : la qualité est propre à la fiduciaire ; les demandes clients et le CRM servent tout le groupe, comme le pipeline actuel.

**Réserve, comme aux lots 3 et 4** : les listes de contrôle, les causes d'anomalie et les catégories de demandes sont des exemples fictifs. La fiduciaire fournira les siennes au pilote.

## 1. Point de départ (22.12.2026)

- **Mandats** (lot 1) : équipe du mandat avec les rôles responsable, gestionnaire, collaborateur et **contrôleur** ; ce dernier rôle n'a encore aucun effet.
- **Processus** (lot 2) : modèles par prestation, étapes ordonnées avec dépendances, tâches générées par période.
- **Compétences** (lot 0) : le niveau 4 s'appelle « Peut contrôler ».
- **Validation** : une file où un humain valide les écritures externes avant envoi. Elle ne contrôle pas le travail des collaborateurs.
- **Pipeline** (phase 2) :
  - des opportunités par entité, avec cinq statuts figés (détectée, proposée, offre en cours, signée, perdue) ;
  - un montant estimé, un responsable, et une origine : règle, saisie à la main ou recommandation d'une autre entité ;
  - une opportunité ne se crée que sur une **fiche client existante** ;
  - la signature active le service de l'entité, mais la fiche reste au statut « prospect » tant que personne ne le change.
- **Clients** : un seul statut saisi à la main (prospect, actif, inactif). Toute ouverture crée un « prospect » avec un numéro de groupe. La liste mélange clients et prospects.
- **Contacts** (lot 0) : des personnes non clientes, liées à des clients.
- **Manquent** :
  - listes de contrôle, contrôles, anomalies, validation avant de terminer un travail ;
  - suivi des demandes des clients ;
  - prospects séparés, offres chiffrées, indicateurs commerciaux.

## 2. Objectif du lot

Trois questions, chacune avec un écran qui y répond :

1. **Ce travail a-t-il été contrôlé avant de partir ?** Un contrôle à quatre yeux, sur une liste de points, avant qu'une tâche marquée « contrôle requis » puisse être terminée. Les anomalies relevées sont suivies jusqu'à leur correction. Destinataires : le responsable du mandat, le contrôleur et la direction.
2. **Qu'est-ce que les clients nous ont demandé, et où en est-on ?** Chaque demande (pièce, question, attestation, changement) est saisie, attribuée, datée et suivie jusqu'à sa réponse. Destinataires : chaque collaborateur, et la direction pour les retards.
3. **Qui pourrait devenir client, et que leur avons-nous proposé ?** Prospects séparés des clients, offres chiffrées, étapes du pipeline, et ce que cela rapporte. Destinataires : la direction et les responsables commerciaux de chaque entité.

## 3. Principes

1. **Le contrôle ne bloque que ce qui le demande.** Une étape de processus, ou une tâche, est marquée « contrôle requis ». Seules ces tâches ne peuvent être terminées sans contrôle validé. Rien d'autre ne change.
2. **Quatre yeux, vérifiés en base.** Le contrôleur n'est jamais la personne qui a fait le travail. La base refuse un contrôle validé par le responsable de la tâche.
3. **Une anomalie est un fait, pas une faute.** Elle porte une cause (référentiel) et une correction ; les statistiques montrent des causes, jamais un classement de personnes.
4. **La demande n'est pas la tâche.** Une demande est ce que le client attend ; le travail qu'elle déclenche reste une tâche, liée à la demande. Une demande se suit par sa date de réponse.
5. **Le prospect n'est pas un client** (`prospects-et-clients.md`). Il n'a ni numéro de groupe ni consentement. Il devient client à la signature, par le formulaire d'ouverture existant, avec sa détection de doublons.
6. **L'offre est la proposition chiffrée** (D8). L'opportunité reste l'intérêt détecté. Une offre acceptée prépare le mandat, en préparation, sans rien activer seule.
7. **Codes fixes, libellés modifiables** (D14), pour les statuts et les étapes.
8. Comme aux lots précédents : RLS, audit, tests de refus pour chaque permission, axe, export CSV et Excel de chaque nouvelle liste, nLPD pour chaque table rattachée à un client ou à un prospect, refonte UX direction A.

## 4. Droits

Trois nouveaux modules, chacun activable : **`qualite`** (« Qualité »), **`demandes`** (« Demandes clients ») et **`prospects`** (« Prospects et offres », à côté du module `pipeline` existant).

| Permission               | Action    | Rôles de départ proposés                                                                                                       |
| ------------------------ | --------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `qualite.consulter`      | consulter | direction (tout) ; les membres d'un mandat voient les contrôles de ce mandat sans permission                                   |
| `qualite.parametrer`     | modifier  | direction (listes de contrôle, causes d'anomalie)                                                                              |
| `qualite.exporter`       | exporter  | direction                                                                                                                      |
| `demande.saisir`         | créer     | tous les rôles internes                                                                                                        |
| `demande.consulter_tout` | consulter | direction ; sinon chacun voit les demandes de ses clients (règles de visibilité des clients) et celles qui lui sont attribuées |
| `demande.parametrer`     | modifier  | direction (catégories)                                                                                                         |
| `prospect.gerer`         | créer     | les rôles qui ont déjà le pipeline : courtier, fiduciaire, informaticien, back-office, direction                               |
| `offre.gerer`            | créer     | les mêmes                                                                                                                      |
| `crm.consulter`          | consulter | direction (indicateurs commerciaux de toutes ses entités)                                                                      |
| `crm.parametrer`         | modifier  | direction (libellés des étapes, origines, motifs de perte)                                                                     |

Le contrôle d'une tâche se fait **sans permission** : il revient à un membre du mandat au rôle contrôleur ou responsable, ou à une personne au niveau « Peut contrôler » sur la prestation (L5-2). La direction peut toujours contrôler.

## 5. Schéma de données

### 5.1 Qualité

- **`checklist_modele`** (prestation, libellé, actif) et **`checklist_point`** (ordre, libellé, obligatoire). C'est un référentiel daté et audité ; modifier une liste ne change pas les contrôles déjà faits.
- **`modele_etape.controle_requis`** et **`modele_etape.checklist_id`** (facultatif) : les tâches générées en héritent. Une tâche isolée peut aussi être marquée « contrôle requis » à la main par le responsable du mandat.
- **`controle`** : tâche, mandat, liste appliquée (copiée au moment du contrôle), contrôleur, date, résultat (validé, à corriger) et commentaire. La réponse à chaque point est rangée dans `controle_point` (conforme, non conforme, sans objet).
- **`anomalie`** : contrôle, point concerné (facultatif), cause, description, gravité (mineure, majeure), statut (ouverte, corrigée, acceptée), corrigée le et par.
- **`cause_anomalie`** : un référentiel (erreur de saisie, pièce manquante, mauvaise imputation, délai, calcul, autre). Ces causes sont des exemples, que la fiduciaire remplacera.
- **Règles en base** :
  - une tâche « contrôle requis » ne passe à « terminée » qu'avec un contrôle « validé » plus récent que sa dernière modification ;
  - le contrôleur n'est pas le responsable de la tâche ;
  - un contrôle « à corriger » renvoie la tâche « en cours » et crée une tâche de correction pour son responsable (L5-3).

### 5.2 Demandes clients

- **`categorie_demande`** : un référentiel par entité (pièce à fournir, question fiscale, attestation, changement d'adresse ou de données, autre), avec un délai de réponse cible en jours ouvrés.
- **`demande_client`** : client, entité, mandat (facultatif), catégorie, objet, détail, canal (e-mail, téléphone, guichet, courrier, portail), reçue le, responsable, priorité, échéance (calculée depuis le délai cible, modifiable), statut, répondue le, et la tâche liée (facultative).
- **Statuts** : nouvelle, en cours, en attente du client, répondue, classée sans suite.
- **Retard** : demande ni répondue ni classée, échéance passée.
- **Pas de réception d'e-mails** au lot 5 (D13) : la demande se saisit à la main, en une ligne depuis la fiche client ou la liste.

### 5.3 Prospects

- **`prospect`** (`prospects-et-clients.md`, § « Ce qui changerait ») :
  - type (personne ou société), nom ou raison sociale, contact, e-mail, téléphone, localité ;
  - entité intéressée, origine, recommandé par, responsable ;
  - prochaine action et sa date, notes, statut (nouveau, en contact, converti, sans suite, avec le motif).

  Pas de numéro de groupe, pas de consentement.

- **`opportunite`** porte un client **ou** un prospect, jamais les deux (contrainte en base). « Nouveau prospect » se crée depuis le pipeline.
- **Conversion** : à la signature, « Ouvrir le client » mène au formulaire d'ouverture prérempli. Le numéro de groupe est attribué à ce moment ; les doublons sont vérifiés comme aujourd'hui. Le prospect devient « converti » et garde le lien vers sa fiche client ; ses opportunités, offres, activités et tâches passent au client.
- **Statut du client déduit des services** : au moins un service actif, c'est un client actif ; tous ses services terminés, c'est un ancien client (inactif). Le statut n'est plus saisi à la main.
- **Reprise** : les fiches « prospect » sans aucun service actif deviennent des prospects. Leur numéro de groupe reste réservé, jamais réattribué (L5-6).

### 5.4 Offres

- **`offre`** : opportunité, numéro (O-2027-0001), date, validité, responsable, statut (brouillon, envoyée, acceptée, refusée, expirée), envoyée le, relance le, motif de refus.
- **`offre_ligne`** : prestation, quantité, unité, prix ou honoraire forfaitaire, remarque. Le total est calculé, jamais saisi.
- **Offre acceptée** :
  - l'opportunité passe « signée » ;
  - pour la fiduciaire, « Préparer le mandat » crée un mandat en préparation, avec les prestations de l'offre et un budget de la première année repris des lignes, que le responsable modifie ;
  - les autres entités gardent leurs services actuels.
- **Document de l'offre** : un PDF simple, généré côté serveur, sans logo ni mise en page commerciale au lot 5 (L5-5). L'envoi au client reste manuel.

### 5.5 Pipeline : étapes, origines, motifs

- **Les cinq statuts restent les mêmes codes** (D14). Leurs libellés deviennent modifiables, par entité, et une **probabilité** par étape (10, 30, 60, 100, 0 %) sert au montant pondéré.
- **`origine_prospect`** (recommandation, réseau, salon ou événement, site web, appel entrant, règle de vente croisée) et **`motif_perte`** (prix, concurrent, pas de besoin, sans réponse, autre) deviennent des référentiels.

## 6. Écrans

- **Fiche d'une tâche « contrôle requis »** : un encart Contrôle, avec la liste des points, la réponse à chaque point, le commentaire, puis « Valider » ou « À corriger ». Le bouton « Terminer » reste grisé, avec la raison, tant que le contrôle n'est pas validé. L'aide à l'affectation (lot 4) propose les contrôleurs possibles.
- **Qualité → Contrôles** (direction ; responsable de mandat pour ses mandats) :
  - les tâches qui attendent un contrôle, depuis combien de jours ;
  - les contrôles faits, avec leur résultat ;
  - les anomalies ouvertes.

  Filtres : entité, prestation, contrôleur, période. Export.

- **Qualité → Anomalies, par cause** : le nombre d'anomalies par cause, par prestation et par mois, pour la direction. Aucun classement par personne (principe 3).
- **Administration → Listes de contrôle** et **Causes d'anomalie** (`qualite.parametrer`).
- **Demandes clients** (menu Opérations) :
  - « Mes demandes » (attribuées à moi) et « Toutes » (selon les droits), avec les retards en tête ;
  - saisie en une ligne : client, catégorie, objet, canal ; le reste est prérempli ;
  - un onglet Demandes sur la fiche client et sur la fiche mandat ;
  - « Créer la tâche » depuis la demande, liée.
- **CRM** (menu) :
  - **Prospects** : liste avec l'origine, le responsable, l'ancienneté et la prochaine action, en retard d'abord ; une fiche ; « Nouvelle opportunité » depuis la fiche ;
  - **Pipeline** : la page actuelle, qui accepte un prospect, avec les libellés et les probabilités ;
  - **Offres** : liste, fiche avec les lignes, PDF, statuts, relance ;
  - **Indicateurs commerciaux** (`crm.consulter`), sur une période avec comparaison à l'année précédente (comme L4-7) :
    - nouveaux prospects par origine ;
    - taux de conversion prospect → client ;
    - offres envoyées, acceptées, refusées, et leur montant ;
    - délai moyen jusqu'à la signature ;
    - montant pondéré du pipeline ;
    - motifs de perte.
- **Cockpit** (lot 4) : une tuile **Qualité** (contrôles en attente, anomalies ouvertes) et une tuile **Commercial** (montant pondéré, offres en attente de réponse), pour la direction. Pour le responsable d'équipe : les contrôles en attente et les demandes en retard de son équipe.
- **Accueil** : une carte « Mes demandes en retard » et une carte « Contrôles à faire », seulement si elles ne sont pas vides.

## 7. Alertes

- Une demande dont l'échéance passe apparaît en tête de « Mes demandes » et sur l'accueil. Pas de tâche ni d'e-mail.
- Une offre envoyée sans réponse à sa date de relance apparaît dans la liste des offres et dans « À décider » du Cockpit.
- Un prospect dont la prochaine action est dépassée apparaît en tête de la liste.
- Pas de notification par e-mail au lot 5 (la boîte d'envoi, Q30 et D13, n'est pas choisie).

## 8. Exports CSV et Excel

Contrôles, anomalies, demandes clients, prospects, offres (une ligne par offre, et une par ligne d'offre), indicateurs commerciaux. Comme aux lots précédents, tous les exports sont journalisés et plafonnés à 5 000 lignes.

## 9. nLPD

- **Demandes clients**, **offres** et **contrôles** se rattachent à un client : ils entrent dans l'export et l'effacement du client.
  - Une demande s'efface avec le client.
  - Un contrôle et ses anomalies restent, détachés du client et sans commentaire, pour les statistiques par cause.
  - Une offre acceptée suit les durées de conservation du mandat.
- **Prospect** : une nouvelle personne concernée.
  - Données minimales.
  - Export et effacement depuis sa fiche.
  - Effacement automatique 24 mois après la dernière activité s'il n'est pas converti (L5-7), par la tâche quotidienne de conservation existante.
  - Un prospect converti suit les règles du client.
- `checklist_modele`, `cause_anomalie`, `categorie_demande`, `origine_prospect` et `motif_perte` ne contiennent pas de données personnelles.

## 10. Données fictives

Le seed reçoit :

- deux listes de contrôle (bouclement, déclaration TVA) ;
- une étape « contrôle requis » dans les modèles de processus d'exemple ;
- des contrôles validés et à corriger, et des anomalies ouvertes et corrigées ;
- des demandes de chaque catégorie, dont deux en retard ;
- six prospects d'origines différentes, dont un converti ;
- des offres à chaque statut ;
- la reprise des fiches « prospect » fictives existantes.

## 11. Étapes et branches

| Étape | Branche              | Contenu                                                                                                                                   |
| ----- | -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| 5.0   | `fms/l5-controle`    | Module Qualité, listes de contrôle, contrôle requis sur les étapes et les tâches, contrôle à quatre yeux en base (**fait le 22.12.2026**) |
| 5.1   | `fms/l5-anomalies`   | Anomalies et causes, tâche de correction, page Qualité (contrôles, anomalies par cause), exports (**fait le 22.12.2026**)                 |
| 5.2   | `fms/l5-demandes`    | Module Demandes clients, catégories, saisie, listes, onglets client et mandat, carte d'accueil, exports, nLPD (**fait le 22.12.2026**)    |
| 5.3   | `fms/l5-prospects`   | Module Prospects, table `prospect`, pipeline client ou prospect, conversion, statut client déduit, reprise, nLPD (**fait le 22.12.2026**) |
| 5.4   | `fms/l5-offres`      | Offres et lignes, PDF, statuts et relances, mandat préparé depuis l'offre, référentiels du pipeline (**fait le 22.12.2026**)              |
| 5.5   | `fms/l5-indicateurs` | Indicateurs commerciaux, tuiles Qualité et Commercial du Cockpit, exports (**fait le 22.12.2026**)                                        |
| 5.6   | `fms/l5-recette`     | Recette du lot 5 (**fait le 22.12.2026**)                                                                                                 |

Chaque étape est fusionnée seule, avec ses tests (unitaires, intégration, bout en bout) et sa mise à jour de `docs/decisions.md`. Les trois parties (qualité 5.0–5.1, demandes 5.2, CRM 5.3–5.5) sont indépendantes : leur ordre peut changer selon les besoins du pilote.

## 12. Hors lot (et où ça va)

- Réception des e-mails Microsoft 365 et rattachement aux demandes (D13) : après la V1, avec l'administrateur M365.
- Portail client, où le client dépose lui-même sa demande (D6) : après la V1.
- Signature électronique des offres : non au lot 5 ; l'offre acceptée se marque à la main.
- Mise en page commerciale des offres (logo, conditions générales) : quand la fiduciaire fournira son modèle.
- Campagnes, envois groupés aux prospects : non (nLPD, consentement).
- Contrôle par échantillonnage (un dossier sur N) : après le pilote, si le contrôle systématique pèse trop.

## 13. Questions pour ce lot (tranchées le 22.12.2026)

- **L5-1** : **ce que bloque le contrôle**. Proposition : une étape de processus (ou une tâche) marquée « contrôle requis » ne peut être terminée sans contrôle validé. Autre option, en plus : la clôture du mandat exige que tous ses contrôles soient validés. Réponse (22.12.2026) : **les tâches marquées seules** ; la clôture du mandat n'est pas bloquée.
- **L5-2** : **qui peut contrôler**. Proposition : jamais l'auteur ; un membre du mandat au rôle contrôleur ou responsable, une personne au niveau « Peut contrôler » sur la prestation, ou la direction. Réponse (22.12.2026) : **rôle ou niveau**, comme proposé.
- **L5-3** : **un contrôle « à corriger »**. Proposition : la tâche revient « en cours », et une tâche de correction est créée pour son responsable, avec les anomalies. Autre option : la tâche revient « en cours », sans nouvelle tâche. Réponse (22.12.2026) : **une tâche de correction**, comme proposé.
- **L5-4** : **demandes clients**. Proposition : un suivi à part (catégorie, échéance, réponse), pour tout le groupe, avec une tâche liée seulement si du travail suit. Autre option : la demande est une tâche d'un type particulier, sans nouvelle table. Réponse (22.12.2026) : **un suivi à part, pour tout le groupe**, comme proposé.
- **L5-5** : **offres**. Proposition : une offre chiffrée par lignes de prestations, avec un PDF simple, et pour la fiduciaire un mandat en préparation créé depuis l'offre acceptée. Faut-il déjà votre mise en page (logo, conditions) ? Réponse (22.12.2026) : **un PDF simple** ; la mise en page viendra plus tard.
- **L5-6** : **numéro de groupe des prospects** (PR-2). Proposition : attribué seulement à la conversion ; ceux déjà donnés à des prospects restent réservés, jamais réattribués. Réponse (22.12.2026) : **à la conversion** ; les numéros déjà donnés restent réservés.
- **L5-7** : **conservation d'un prospect sans suite** (PR-3, PR-4). Proposition : 24 mois après la dernière activité, effacement automatique ; données minimales, sans consentement avant le premier contact. Réponse (22.12.2026) : **24 mois**, comme proposé.
- **L5-8** : **ordre des parties**. Proposition : qualité, puis demandes, puis CRM. Autre option : CRM d'abord, si la prospection presse plus que le contrôle. Réponse (22.12.2026) : **qualité, puis demandes, puis CRM**.
