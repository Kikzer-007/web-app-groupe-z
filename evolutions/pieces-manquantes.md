# Module « Pièces manquantes »

Statut : **idée, à étudier** (09.12.2026). Rien n'est codé ni décidé.

Source : le prompt de la V1 du projet séparé, rangé tel quel dans [pieces-manquantes-prompt-v1.md](pieces-manquantes-prompt-v1.md). Le code de ce projet n'a pas pu être lu (dossier du Mac inaccessible depuis la session) : cette fiche s'appuie uniquement sur le prompt.

## L'idée en une phrase

Chaque transaction bancaire d'un client doit avoir un justificatif. Le module rapproche automatiquement relevés et justificatifs, demande au client ce qui manque, relance, et montre au collaborateur où il en est.

## Ce que la web-app a déjà

| Besoin du module                 | Existant dans la web-app                                                                   | Écart                                                                                   |
| -------------------------------- | ------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------- |
| Clients, entités, collaborateurs | Fiche client groupe, entité fiduciaire, rôles et permissions, SSO Entra ID avec 2FA        | Aucun : le module s'y branche                                                           |
| Cloisonnement                    | RLS PostgreSQL par entité et par permission                                                | Le prompt parle de « fiduciaires » (tenants) ; ici, l'entité fiduciaire joue ce rôle    |
| Demander une pièce au client     | `demande_piece` (phase 3, étape 5) : libellé, catégorie attendue, statut, document reçu    | Une demande vise une pièce libre, pas une transaction bancaire précise                  |
| Relances                         | `relance` liée aux échéances, cron quotidien, courriel au client et tâche au collaborateur | Calendrier J+0/J+5/J+10/J+15 à ajouter ; pas de relance le week-end et les jours fériés |
| Documents déposés                | Module documents (stockage, catégories, contrôle du type, audit)                           | Extraction (montant, date, QR-facture) à ajouter                                        |
| Journal d'audit                  | `journal_audit` automatique sur chaque lecture et modification de fiche                    | Aucun                                                                                   |
| Courriels de test                | `COURRIEL_FOURNISSEUR=journal` : rien ne part en développement                             | Modes `SIMULATION` / `REDIRECTION` / `PRODUCTION` par client à ajouter                  |
| Espace client                    | Prévu au lot 3B (portail avec compte et 2FA), pas encore construit                         | Le prompt prévoit un lien sans compte : à trancher (PM-2)                               |
| Données comptables               | Abacus lu par Windmill dans les tables `ext_` en lecture seule                             | Source des justificatifs comptabilisés à confirmer (PM-4)                               |

Le module recoupe donc beaucoup la collecte de pièces et les relances de la phase 3. Le construire à part reviendrait à refaire clients, droits, documents, relances et audit une deuxième fois.

## Trois façons de le faire

| Option                                       | Principe                                                                                                                                      | Pour                                                                                            | Contre                                                                                                                |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| **A. Module de la web-app**                  | Nouvelles tables et écrans dans la web-app, sur la stack actuelle (Next.js, Prisma, RLS) ; réutilise clients, documents, relances, audit, SSO | Une seule application, un seul client, une seule sécurité ; s'enchaîne avec tâches et échéances | Vendre le module seul à d'autres fiduciaires demandera de l'extraire                                                  |
| **B. Produit séparé relié à la web-app**     | Le projet Python (FastAPI) vit à part ; Windmill échange clients et statuts avec la web-app                                                   | Prêt à être vendu tel quel ; multi-fiduciaires natif                                            | Deux applications, deux authentifications, deux audits, clients en double ; le collaborateur jongle entre deux outils |
| **C. Moteur à part, écrans dans la web-app** | Le rapprochement (pur, sans base ni web) est une bibliothèque autonome ; tout le reste est dans la web-app                                    | Le cœur vendable reste isolé ; le reste profite de la web-app                                   | Un peu plus de discipline : le moteur ne doit dépendre de rien                                                        |

**Ma recommandation : A, construit comme C.** Le module vit dans la web-app, mais le moteur de rapprochement (normalisation des noms, score, seuils, règles d'exclusion) est écrit comme un module pur, sans base ni web, avec ses propres tests. Si la vente à d'autres fiduciaires se confirme, c'est ce cœur qu'on extrait ; le reste (clients, droits, relances, portail) existe déjà dans tout produit de ce genre et se refait autour. Le prompt demande d'ailleurs exactement cela en section 11 : « La logique de rapprochement est pure et testée unitairement ».

Ce choix dépend surtout de la question PM-1 (la vente est-elle un objectif ferme et proche ?).

## Comment je l'intégrerais (option A)

**Données**, toutes rattachées au client et à l'entité fiduciaire, sous RLS, auditées :

- `compte_bancaire` (client, IBAN, banque) ;
- `import_releve` (fichier source, format camt.053 ou CSV, empreinte pour refuser les doublons, auteur) ;
- `transaction_bancaire` (compte, date, montant, devise, libellé brut et normalisé, contrepartie, référence, statut `justifiee` / `a_verifier` / `manquante` / `exclue` / `demandee` / `recue`) ;
- `justificatif` : un document existant, enrichi des données extraites (date, montant, fournisseur, référence, fiabilité de l'extraction) ;
- `rapprochement` (une ou plusieurs transactions ↔ un ou plusieurs justificatifs, score, auto ou manuel, auteur) ;
- `regle_exclusion` (client, critères, active, origine : par défaut, collaborateur, réponse du client) ;
- `demande_piece` existante, étendue : une demande groupée par client et par période, une ligne par transaction, la réponse du client (pièce, dépense privée, pas de facture, question).

**Traitements** :

- import camt.053 et CSV, extraction PDF et QR-facture : dans la web-app, ou dans Windmill, qui accepte déjà le Python (pdfplumber, lecture des QR-factures) et renvoie le résultat par l'API d'intégration ; à choisir à la planification ;
- rapprochement : module pur en TypeScript (`src/lib/rapprochement/`), avec les points et les seuils du prompt, configurables ;
- relances : le cron existant, avec un calendrier J+0, J+5, J+10 puis alerte au collaborateur à J+15, sans week-ends ni jours fériés.

**Écrans** :

- un onglet « Pièces manquantes » sur la fiche client (transactions par période, statuts, actions) ;
- un tableau de bord fiduciaire (clients, pièces manquantes, à vérifier, délai de réponse, risque avant une échéance TVA ou bouclement) ;
- la page de réponse du client, mobile d'abord, selon PM-2.

**Liens avec les autres évolutions** :

- [tâches](gestion-taches-asana.md) : une étape « attendre les pièces » se termine toute seule quand tout est reçu (piste 4) ;
- [fiche mandat](fiche-mandat-et-polices.md) : le module ne s'active que pour les clients dont la fiduciaire tient la comptabilité ;
- [relances client](relances-client.md) : mêmes règles de ton, de fréquence et de canal pour toutes les relances.

## Points de vigilance

- **Pilote sur données réelles.** Le prompt prévoit un environnement « pilote » avec les vraies données de Z. Les règles du projet interdisent toute donnée client réelle en développement et en test : ce pilote doit donc être traité comme la production (hébergement en Suisse, accès restreint, audit, sauvegardes), et seuls des jeux anonymisés ou fictifs vont en développement et en test. La commande `anonymiser` du prompt va dans ce sens.
- **Lien sans compte.** Le lien envoyé au client affiche des montants et des libellés bancaires. Un jeton long, à durée limitée, avec limitation des tentatives, est acceptable pour déposer une pièce ; afficher la liste des transactions sans authentification forte est plus discutable. Voir PM-2.
- **Courriels.** Le mode `SIMULATION` doit être le défaut et exister avant le premier envoi, comme le demande le prompt.
- **Abacus.** La web-app n'appelle jamais Abacus elle-même : si les justificatifs comptabilisés viennent d'Abacus, ils passent par Windmill et les tables `ext_`.
- **Pas d'IA en V1**, comme dans le prompt : extraction par règles seulement, interface prévue pour plus tard.

## Ordre proposé

| Lot | Contenu                                                                                                              | Pourquoi d'abord                                                                       |
| --- | -------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| 1   | Import des relevés et des justificatifs, extraction simple, moteur de rapprochement, exclusions, écran collaborateur | Mesure le gain en interne, en parallèle du travail actuel, sans rien envoyer au client |
| 2   | Demande groupée au client, page de réponse mobile, relances, modes d'envoi                                           | Le client entre en jeu seulement quand le rapprochement est fiable                     |
| 3   | Règle créée depuis une réponse, exports CSV, PDF et ZIP, mesures du pilote, signalement de problèmes                 | Confort et preuve du gain                                                              |

## Questions à trancher

- **PM-1** : la vente du module à d'autres fiduciaires est-elle un objectif ferme ? Si oui, à quelle échéance ? (décide entre A et B)
- **PM-2** : le client répond-il par un simple lien sans compte, ou par l'espace client du lot 3B (compte et 2FA) ? Ou un lien pour déposer, et l'espace client pour voir la liste ?
- **PM-3** : comment les relevés arrivent-ils aujourd'hui (le client les envoie, la fiduciaire les télécharge de l'e-banking) ? Quelles banques, et toutes fournissent-elles le camt.053 ?
- **PM-4** : d'où viennent les justificatifs déjà comptabilisés : Abacus (via Windmill), ou les exports Bexio et Winbiz des clients qui tiennent leur comptabilité eux-mêmes ?
- **PM-5** : le pilote sur données réelles se fait-il dans la production de la web-app (limité à quelques clients) ? Qui y a accès ?
- **PM-6** : où en est le projet séparé (étapes faites, code, jeux de test) ? Ses fichiers d'exemple (camt.053, CSV, PDF fictifs) et ses tests pourraient être repris.
- **PM-7** : la collecte de pièces actuelle (`demande_piece`) doit-elle fusionner avec ce module, ou rester pour les pièces qui ne viennent pas des relevés (attestations, certificats) ?
- **PM-8** : les critères de réussite du pilote (85 % de rapprochements corrects, moins de 2 % de faux, gain de temps de 50 %) sont-ils validés ?
