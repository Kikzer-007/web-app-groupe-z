# Fiche client : mandat fiduciaire et polices d'assurance

Statut : **en partie codé** (idée du 09.12.2026 ; dossier permanent codé le 14.12.2026, voir ci-dessous). Rien n'est codé. Les données d'exemple ci-dessous sont **fictives** : aucune vraie donnée client ne doit figurer dans le dépôt.

## Besoin

Retrouver sur la fiche client, en un coup d'œil, ce que la fiduciaire fait pour ce client et ce qu'il fait lui-même, ses logiciels, son régime TVA, ses contacts, son historique, puis ses polices d'assurance (Brokinsoft).

## Ce qui existe aujourd'hui

- La fiche porte les coordonnées générales (une adresse e-mail, un téléphone), les services par entité et les identifiants externes.
- Les onglets _Courtage_, _Fiduciaire_ et _Informatique_ affichent « Données disponibles en phase 2 ».
- Le plan de la phase 2 prévoit déjà une copie en lecture seule des polices Brokinsoft (`ext_police`) et des sinistres (`ext_sinistre`).

## Exemple de ce qu'on veut voir (client fictif)

> **Pour ce mandat, nous nous occupons de :** comptabilité ; bouclement ; déclaration d'impôt de l'entreprise et privée.
>
> **Fait par le client :** décompte TVA.
>
> **Assurances :** externe.
>
> **Logiciels :** le client utilise Bexio pour son opérationnel ; la comptabilité est tenue dans Winbiz pour nous (salaires 2025 et 2026 déjà comptabilisés dans Winbiz).
>
> **Régime TVA :** taux de la dette fiscale nette (TDFN), contre-prestations convenues.
>
> **Contact défini par le client :** Camille Exemple, camille@atelier-fictif.test, 021 000 00 00 / 079 000 00 00.
>
> **Historique :** client depuis 2022 ; particularité : aucune ; à savoir : recommandé par Bureau Fictif Architectes.

## Ce qui changerait

### 1. Volet « Mandat » de l'onglet Fiduciaire

Saisi par le responsable du mandat, modifiable à tout moment, journalisé.

| Bloc                       | Champs                                                                                                                                                                                                                                  |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Répartition des tâches** | Pour chaque prestation, qui la fait : _nous_, _le client_, _un tiers_ ou _non concerné_. Prestations : comptabilité, bouclement, déclaration d'impôt entreprise, déclaration d'impôt privée, salaires, décompte TVA, révision, conseil. |
| **Assurances**             | _Chez nous_ (courtage du groupe), _externe_ ou _inconnu_. « Externe » alimente le potentiel groupe et peut proposer une opportunité au courtage.                                                                                        |
| **Logiciels**              | Logiciel opérationnel du client (Bexio, Abacus, Winbiz, autre) ; logiciel où nous tenons la comptabilité ; remarque libre (reprises, périodes déjà comptabilisées).                                                                     |
| **TVA**                    | Assujetti ou non ; numéro TVA ; méthode : effective, taux de la dette fiscale nette (TDFN) ou taux forfaitaire ; décompte selon contre-prestations convenues ou reçues ; périodicité (trimestrielle, semestrielle, annuelle).           |

La répartition des tâches est plus fine que les services actuels (« Comptabilité », « Fiscalité »…). Elle peut soit les remplacer pour la fiduciaire, soit les compléter : voir la granularité dans [Ajouter et gérer les services](catalogue-services.md).

### 2. Contacts définis par le client (toutes entités)

Une ou plusieurs personnes de contact, distinctes des coordonnées générales de la fiche : nom, fonction, e-mail, téléphones, et un rôle (contact principal, comptabilité, salaires, sinistres…). Ce sont ces contacts que les relances et les courriels devraient viser (voir [relances au client](relances-client.md), RC-5).

### 3. Historique et informations utiles (toutes entités)

- **Client depuis** (année ou date), pour le groupe et par entité.
- **Origine** : recommandé par un client ou un partenaire (lien vers la fiche quand il existe), salon, site web… (même notion que l'origine d'un prospect, voir [prospects et clients](prospects-et-clients.md)).
- **Particularités** et **choses à savoir** : texte libre court, affiché en haut de la fiche pour tous les collaborateurs qui la voient. Aucune donnée sensible (santé, salaire) dans ces champs.

### 4. Volet « Polices » de l'onglet Courtage (Brokinsoft)

Copie en lecture seule, synchronisée depuis Brokinsoft (phase 2), une ligne par police :

| Champ                             | Remarque                                                                           |
| --------------------------------- | ---------------------------------------------------------------------------------- |
| Type de police / branche, produit | Par exemple RC entreprise, choses, LAA, LPP, perte de gain, cyber                  |
| Assureur                          |                                                                                    |
| Numéro de police                  | Numéro de l'assureur                                                               |
| Numéro de contrat                 | Numéro interne Brokinsoft, s'il est distinct                                       |
| Début et échéance du contrat      | L'échéance crée automatiquement une échéance dans le calendrier, avec ses relances |
| Délai de résiliation, date limite | Date limite calculée (échéance moins le délai), mise en avant quand elle approche  |
| Prime annuelle, périodicité       | CHF 1'250.00 ; mensuelle, trimestrielle, semestrielle, annuelle                    |
| Statut                            | Active, suspendue, résiliée, échue                                                 |
| Sommes assurées, franchise        | Si Brokinsoft les fournit                                                          |
| Conseiller, preneur d'assurance   |                                                                                    |
| Sinistres liés                    | Numéro, date, statut, montant annoncé et réglé                                     |

Les polices actives tiennent aussi à jour les services du courtage (décision du 09.12.2026, voir [services](catalogue-services.md)). Avant la synchronisation, rien n'est saisi à la main : le courtier continue de consulter Brokinsoft.

### 5. Dossier permanent (codé le 14.12.2026)

Ajouté d'après le formulaire « Données d'entreprise » et le dossier `0_Permanent` du serveur. Il est dans l'onglet _Fiduciaire_ de la fiche :

- **Numéros d'entreprise** : registre du commerce, REE, caisse AVS et n° de membre, commune du lieu de travail (l'IDE reste sur la fiche).
- **Assurances sociales** : LAA, LAAC, indemnités journalières, allocations familiales, LPP, avec assureur, numéros, taux employé et employeur, et placement (_chez nous_, _externe_, _non renseigné_).
- **Pièces permanentes** : une liste de rubriques tenue par la direction (`/administration/rubriques`), avec pour chaque client l'état _à vérifier_, _fournie_, _manquante_ ou _non concernée_, le document rattaché et un bouton « Demander au client ».

Décisions du 14.12.2026 :

- **Nouvelle liste propre** des pièces, sans la numérotation des dossiers du serveur, modifiable par la direction.
- **Affiliations « externes » mises en avant, sans rien déclencher** pour le moment : aucune opportunité n'est créée pour le courtage.

Reste à faire : le volet « Mandat » (§ 1), les contacts (§ 2), l'historique (§ 3) et les polices (§ 4).

## Cloisonnement

- Le volet Mandat est une donnée de la fiduciaire, les polices une donnée du courtage : chacun ne les voit que dans son entité (RLS), la direction voit les deux.
- Les contacts, l'historique et les informations utiles sont des données du groupe, visibles par toutes les entités du client.
- Tout entre dans l'export et l'effacement nLPD.

## Questions à trancher

- **FM-1** : la liste des prestations de la répartition des tâches est-elle complète ?
- **FM-2** : la répartition des tâches remplace-t-elle les services de la fiduciaire, ou les complète-t-elle ?
- **FM-3** : qui modifie le volet Mandat : le responsable du mandat seul, ou toute la fiduciaire ?
- **FM-4** : quelle liste de logiciels proposer, et faut-il une version ou une date de reprise ?
- **FM-5** : les « choses à savoir » sont-elles visibles par toutes les entités, ou seulement par l'entité qui les écrit ?
- **FM-6** : quels champs Brokinsoft fournit-il vraiment (numéro de contrat interne, sommes assurées, franchise) ? Dépend de Q19.
