# Prompt — module « Fiscalité PP » (version initiale)

> Prompt rédigé par Groupe Z, conservé **tel quel** pour mémoire. Il n'est pas encore lancé.
> Avant de l'utiliser, lire la fiche [`fiscalite-pp.md`](fiscalite-pp.md) : l'application doit rester **indépendante** de la web-app (marque blanche, autres fiduciaires). Plusieurs passages du prompt (« intégré à l'environnement existant », « respecter le système de permissions existant », « reprendre intégralement le design system ») sont donc à relire à la lumière de cette fiche, qui propose leur adaptation.

---

PROMPT CLAUDE CODE — DÉVELOPPEMENT DU MODULE FISCALITÉ PP
Application fiduciaire Groupe Z

## 1. CONTEXTE DU PROJET

Tu interviens sur une application web existante destinée à la gestion des activités d'une fiduciaire suisse.
Je souhaite développer un nouveau module intitulé « Fiscalité PP » (Personnes Physiques), destiné à automatiser et optimiser le travail des collaborateurs lors de la préparation des déclarations fiscales des clients.
L'objectif est de développer un assistant de production fiscale intelligent, capable de centraliser les documents, d'extraire les informations pertinentes, de préparer les données fiscales, de contrôler leur cohérence et de produire un dossier structuré permettant ensuite de réaliser la déclaration officielle dans Dr. Tax ou VaudTax.
Ce module doit être conçu comme une véritable application métier, évolutive, modulaire et intégrée à l'environnement existant.
Important : il ne s'agit pas de remplacer immédiatement Dr. Tax ou VaudTax.
La priorité est d'automatiser toutes les étapes précédant la saisie officielle de la déclaration fiscale.

## 2. INSTRUCTIONS PRÉALABLES

Avant toute intervention :

1. Analyse intégralement l'architecture actuelle de l'application.
2. Identifie le framework, la structure des composants, la base de données et les mécanismes d'authentification.
3. Identifie le système actuel de gestion des utilisateurs, rôles et permissions.
4. Identifie les modules existants qui pourraient être réutilisés.
5. Analyse les systèmes de stockage documentaire et les éventuelles intégrations IA déjà présentes.
6. Respecte strictement les conventions de développement existantes.

Ne reconstruis pas l'application.
Ne modifie pas les fonctionnalités existantes sans nécessité.
Ne crée pas de doublons lorsqu'une fonctionnalité existe déjà.
Présente-moi d'abord une analyse de l'architecture existante, les composants réutilisables et le plan de développement proposé.
Tu peux ensuite procéder au développement par étapes, en maintenant la compatibilité avec l'application existante.

## 3. OBJECTIFS FONCTIONNELS

Le module doit permettre de gérer l'intégralité du processus de préparation d'une déclaration fiscale pour une personne physique.
Le périmètre initial concerne :

- La Suisse.
- Le canton de Vaud en priorité.
- Les personnes physiques.
- Les déclarations fiscales annuelles.
- La gestion de plusieurs années fiscales.
- La comparaison automatique entre les périodes fiscales N et N-1.

L'architecture doit permettre d'ajouter ultérieurement les autres cantons suisses.

## 4. STRUCTURE DU MODULE

Créer les sous-modules suivants :

### A. Cockpit fiscal

Tableau de bord général permettant aux collaborateurs de suivre la production fiscale.
Indicateurs à afficher :

- Nombre de dossiers fiscaux ouverts.
- Nombre de dossiers en attente de documents.
- Nombre de dossiers en cours de préparation.
- Nombre de dossiers en attente de contrôle.
- Nombre de dossiers validés.
- Nombre de dossiers finalisés.
- Nombre de dossiers en retard.
- Répartition des dossiers par gestionnaire.

Filtres :

- Année fiscale.
- Collaborateur responsable.
- Gestionnaire de mandat.
- Statut du dossier.
- Client.
- Canton.

Prévoir une vue globale et une vue individuelle par collaborateur.

### B. Gestion des dossiers fiscaux

Chaque dossier doit être rattaché à un client existant dans l'application.
Informations principales :

- Nom et prénom.
- Date de naissance.
- Adresse.
- Canton et commune de domicile.
- État civil.
- Situation familiale.
- Nombre d'enfants.
- Activité professionnelle.
- Employeur.
- Gestionnaire responsable.
- Année fiscale.
- Historique des déclarations.

Chaque client doit pouvoir disposer de plusieurs dossiers fiscaux, un par année.
Prévoir la reprise des informations des années précédentes.
Les informations personnelles doivent être historisées lorsque leur évolution a un impact fiscal.

### C. Gestion documentaire

Créer un espace documentaire propre à chaque dossier fiscal.
Fonctionnalités :

- Importation de PDF.
- Importation de photos et images.
- Importation de documents Office.
- Importation multiple.
- Glisser-déposer.
- Prévisualisation des documents.
- Renommage des fichiers.
- Classement manuel.
- Classement automatique par IA.
- Suppression et remplacement avec traçabilité.

Catégories documentaires à prévoir :

1. Certificats de salaire.
2. Attestations de chômage et autres revenus.
3. Relevés bancaires.
4. Attestations de titres et placements.
5. Attestations de prévoyance 2e pilier.
6. Attestations de 3e pilier.
7. Attestations d'assurance maladie.
8. Frais médicaux.
9. Frais professionnels.
10. Documents immobiliers.
11. Attestations hypothécaires.
12. Justificatifs de dettes.
13. Donations et successions.
14. Documents relatifs aux enfants.
15. Autres justificatifs.

Chaque document doit comporter :

- Nom du fichier.
- Catégorie.
- Date de réception.
- Date du document.
- Année fiscale concernée.
- Statut d'analyse.
- Source du document.
- Informations extraites.
- Niveau de confiance de l'extraction.
- Statut de validation humaine.

Un même document ne doit pas pouvoir être associé par erreur à plusieurs dossiers sans confirmation explicite.

### D. Intelligence artificielle et extraction documentaire

Développer un système d'analyse documentaire utilisant un modèle d'intelligence artificielle configurable.
L'IA doit pouvoir :

- Identifier le type de document.
- Lire les informations pertinentes.
- Extraire les montants.
- Identifier les dates.
- Identifier les personnes et établissements concernés.
- Structurer les informations extraites.
- Détecter les documents incomplets ou illisibles.
- Détecter les doublons.
- Proposer automatiquement une catégorie fiscale.

Exemple : lorsqu'un certificat de salaire est importé, l'IA doit identifier les différentes rubriques du certificat et extraire les données pertinentes selon la structure fiscale suisse.
Chaque information extraite doit conserver une référence au document source et, si possible, à la page et à la rubrique d'origine.

RÈGLE ABSOLUE :
L'IA ne doit jamais considérer une donnée extraite comme définitivement validée.
Chaque donnée doit pouvoir être :

- Acceptée.
- Modifiée.
- Refusée.
- Soumise à vérification.

Les informations fiscales ne doivent jamais être inventées ou complétées sur la base de suppositions.

### E. Formulaire de préparation fiscale

Créer une interface structurée permettant de visualiser et compléter les informations fiscales.
Organiser les informations selon les grandes rubriques d'une déclaration fiscale suisse.

1. Identité et situation personnelle.
2. Revenus d'activité salariée.
3. Revenus d'activité indépendante.
4. Autres revenus.
5. Revenus mobiliers.
6. Revenus immobiliers.
7. Frais professionnels.
8. Prévoyance et assurances.
9. Déductions sociales.
10. Frais médicaux.
11. Formation et perfectionnement.
12. Dettes et intérêts passifs.
13. Fortune mobilière.
14. Fortune immobilière.
15. Autres éléments patrimoniaux.

Pour chaque rubrique :

- Afficher les données extraites.
- Afficher les documents justificatifs associés.
- Permettre la saisie manuelle.
- Permettre la modification.
- Afficher la provenance de chaque information.
- Afficher le statut de validation.
- Permettre d'ajouter un commentaire.

Prévoir une navigation simple entre les rubriques.
Les rubriques doivent pouvoir être complétées indépendamment.

### F. Comparaison annuelle N / N-1

Fonctionnalité essentielle.
Le système doit comparer automatiquement les données des différentes périodes fiscales.
Exemples :

- Évolution du salaire.
- Évolution de la fortune bancaire.
- Évolution des titres.
- Évolution des dettes.
- Évolution du patrimoine immobilier.
- Évolution des déductions.
- Évolution de la situation familiale.

Identifier les variations significatives.
Lorsqu'une variation importante est détectée, afficher une alerte et demander une vérification au collaborateur.
Ne jamais interpréter automatiquement une variation comme une erreur.

### G. Contrôle intelligent du dossier

Développer un moteur de contrôle combinant des règles déterministes et une assistance IA.
Contrôles à prévoir :

- Documents attendus mais non reçus.
- Informations personnelles manquantes.
- Incohérences entre les documents.
- Doublons documentaires.
- Écarts importants par rapport à N-1.
- Revenus non documentés.
- Comptes bancaires sans justificatif.
- Dettes sans attestation.
- Déductions potentielles à vérifier.
- Informations patrimoniales incomplètes.

Chaque anomalie doit générer une notification comportant :

- Description du problème.
- Niveau de priorité.
- Document ou rubrique concernée.
- Action recommandée.
- Statut de résolution.
- Collaborateur responsable.

Prévoir trois niveaux :

- Information.
- Attention.
- Bloquant.

Les alertes doivent pouvoir être validées, ignorées avec justification ou résolues.

### H. Synthèse fiscale et export

À la fin de la préparation, le système doit pouvoir générer un dossier de synthèse comprenant :

1. Identification du contribuable.
2. Situation familiale.
3. Revenus.
4. Déductions.
5. Fortune mobilière.
6. Fortune immobilière.
7. Dettes.
8. Liste des justificatifs.
9. Informations manquantes.
10. Alertes et points à vérifier.
11. Commentaires du collaborateur.

Formats :

- PDF.
- Excel.
- Export structuré JSON pour de futures intégrations.

Prévoir une présentation professionnelle, claire et facilement exploitable par un collaborateur fiscaliste.
L'objectif est que les informations puissent être retranscrites facilement dans Dr. Tax ou VaudTax.
Ne prétends pas produire un fichier d'import officiel Dr. Tax ou VaudTax sans avoir identifié et validé leurs formats d'importation.

## 5. AUTOMATISATION DES FLUX DOCUMENTAIRES

Prévoir une architecture permettant plusieurs modes d'alimentation :

**Mode 1 : importation manuelle**
Le collaborateur importe les documents directement dans le dossier fiscal.

**Mode 2 : Outlook**
Prévoir une future intégration Microsoft Graph permettant :

- De surveiller une boîte de réception.
- D'identifier les documents fiscaux reçus.
- De proposer leur rattachement au bon client.
- De classer les pièces jointes.
- De signaler les dossiers concernés.

Le rattachement automatique doit reposer sur des identifiants fiables et être confirmé en cas d'ambiguïté.

**Mode 3 : portail client**
Prévoir une architecture permettant ultérieurement aux clients de déposer leurs documents directement dans un espace sécurisé.

Ces trois modes doivent alimenter le même système documentaire.

## 6. WORKFLOW ET STATUTS

Mettre en place un workflow de production fiscale.
Statuts proposés :

1. Nouveau dossier.
2. Documents attendus.
3. Documents partiellement reçus.
4. Analyse documentaire.
5. Préparation en cours.
6. En attente de compléments.
7. En attente de contrôle.
8. Contrôle en cours.
9. Validé.
10. Finalisé.
11. Archivé.

Chaque changement de statut doit être historisé.
Prévoir des notifications et des tâches associées aux dossiers.
Le système doit permettre d'identifier rapidement les dossiers bloqués et les actions en attente.

## 7. UTILISATEURS, RÔLES ET PERMISSIONS

Le module doit impérativement respecter le système de permissions existant dans l'application.
Chaque module doit pouvoir être activé ou désactivé individuellement par utilisateur.
Prévoir les possibilités suivantes :

- Administrateur.
- Super-administrateur.
- Responsable fiscal.
- Gestionnaire de mandat.
- Collaborateur.
- Contrôleur.

Les permissions doivent être configurables :

- Consultation.
- Création.
- Modification.
- Suppression.
- Importation documentaire.
- Validation des données.
- Validation finale.
- Exportation.

La gestion des permissions doit être centralisée et contrôlée côté serveur.
Un collaborateur ne doit pas pouvoir consulter les dossiers fiscaux auxquels il n'a pas accès.
Les droits de validation finale doivent pouvoir être réservés à certains profils.

## 8. ARCHITECTURE TECHNIQUE ET BASE DE DONNÉES

Concevoir une architecture modulaire et évolutive.
Prévoir des entités distinctes pour :

- Clients.
- Contribuables.
- Dossiers fiscaux.
- Années fiscales.
- Documents.
- Catégories documentaires.
- Données extraites.
- Rubriques fiscales.
- Déductions.
- Revenus.
- Éléments de fortune.
- Dettes.
- Alertes.
- Validations.
- Historique.
- Exports.

Les données fiscales doivent être structurées et non simplement stockées sous forme de texte généré par l'IA.
Prévoir :

- Des relations cohérentes entre les entités.
- Des validations de données.
- Une gestion des versions.
- Une traçabilité des modifications.
- Une gestion des erreurs.
- Une architecture API propre.
- Des tests automatisés.

Ne duplique pas inutilement les données déjà disponibles dans le référentiel clients existant.

## 9. SÉCURITÉ ET CONFIDENTIALITÉ

Les données fiscales sont particulièrement sensibles.
Exigences :

- Contrôle strict des accès.
- Isolation des dossiers entre utilisateurs.
- Chiffrement des données en transit et au repos.
- Stockage documentaire sécurisé.
- Journalisation des accès et modifications.
- Protection des données personnelles.
- Gestion des durées de conservation.
- Suppression sécurisée selon les règles applicables.
- Sauvegardes régulières.
- Gestion sécurisée des clés API.

Les documents et données fiscales ne doivent pas être envoyés à des services d'IA externes sans validation préalable des conditions de traitement, de confidentialité et de localisation des données.
Ne jamais exposer de données fiscales dans les logs techniques.
Prévoir une séparation entre les données de production et les données de test.

## 10. PARAMÉTRAGE FISCAL

Le système doit être conçu pour gérer plusieurs cantons et périodes fiscales.
Pour la première version :

- Canton de Vaud.
- Personnes physiques.
- Années fiscales configurables.

Ne pas coder en dur les taux, barèmes, plafonds et règles fiscales dans les composants d'interface.
Créer une couche de paramétrage fiscal distincte.
Chaque règle doit pouvoir être associée à :

- Un canton.
- Une année fiscale.
- Une catégorie.
- Une date de validité.
- Une source officielle.
- Une version.

Les règles fiscales doivent être documentées et vérifiables.
L'application ne doit pas présenter de calcul fiscal comme officiel ou définitif sans validation de sa conformité.

## 11. DESIGN ET EXPÉRIENCE UTILISATEUR

Le module doit reprendre intégralement le design system de l'application existante.
Je souhaite une interface :

- Moderne.
- Professionnelle.
- Sobre.
- Rapide.
- Intuitive.
- Adaptée à un usage quotidien par des collaborateurs fiduciaires.

Privilégier :

- Un cockpit synthétique.
- Des tableaux filtrables.
- Une navigation par rubriques.
- Des indicateurs de progression.
- Des badges de statut.
- Des alertes facilement identifiables.
- Une prévisualisation documentaire intégrée.

Éviter les interfaces surchargées.
L'expérience doit permettre à un collaborateur de comprendre immédiatement :

- Où en est son dossier.
- Quels documents ont été reçus.
- Quelles informations ont été extraites.
- Quelles données doivent être vérifiées.
- Quelles actions restent à effectuer.

## 12. PLAN DE DÉVELOPPEMENT

Développer le module par phases.

**PHASE 1 — Fondations**

- Architecture.
- Base de données.
- Gestion des dossiers.
- Gestion des années fiscales.
- Gestion documentaire.
- Permissions.

**PHASE 2 — Intelligence documentaire**

- OCR.
- Classification automatique.
- Extraction IA.
- Validation des données.
- Association aux rubriques fiscales.

**PHASE 3 — Production fiscale**

- Formulaires de préparation.
- Comparaison N / N-1.
- Contrôle intelligent.
- Gestion des anomalies.
- Workflow.

**PHASE 4 — Exports**

- Synthèse PDF.
- Export Excel.
- Export JSON.
- Historique des exports.

**PHASE 5 — Automatisation**

- Intégration Outlook.
- Automatisation des flux documentaires.
- Préparation du portail client.

Ne pas développer toutes les phases simultanément.
Chaque phase doit être testée et validée avant de passer à la suivante.

## 13. CRITÈRES DE RÉUSSITE

Le module sera considéré comme fonctionnel lorsque :

1. Un collaborateur peut créer un dossier fiscal pour un client existant.
2. Il peut importer plusieurs justificatifs.
3. L'IA identifie correctement les types de documents.
4. Les informations sont extraites et présentées de manière structurée.
5. Chaque information peut être contrôlée et corrigée.
6. Les données peuvent être organisées par rubrique fiscale.
7. Le système compare les données avec l'année précédente.
8. Les documents manquants et incohérences sont identifiés.
9. Le collaborateur peut finaliser sa préparation.
10. Une synthèse complète peut être exportée en PDF et Excel.
11. Les permissions sont effectivement respectées.
12. Toutes les modifications importantes sont historisées.

Prévoir des tests avec des documents fictifs représentatifs de situations fiscales suisses.

## 14. DIRECTIVES FINALES À CLAUDE CODE

Je souhaite que tu adoptes une approche de développeur senior et d'architecte logiciel.
Ne te contente pas de créer une interface visuelle.
Chaque fonctionnalité doit être réellement opérationnelle, reliée à la base de données et intégrée aux mécanismes existants.
Ne crée pas de données fictives dans l'environnement de production.
Ne simule pas une intégration qui n'existe pas.
Ne considère pas une extraction IA comme une validation fiscale.
Ne suppose pas qu'un export PDF constitue une déclaration officielle.
Lorsque des informations techniques ou fiscales manquent, identifie-les et documente les hypothèses avant de les implémenter.
À chaque phase :

- Explique les modifications apportées.
- Présente les nouvelles fonctionnalités.
- Identifie les éventuelles dépendances.
- Exécute les tests.
- Documente les points restant à traiter.

PRIORITÉ ABSOLUE : construire un outil de production fiscale fiable, sécurisé et réellement utilisable par les collaborateurs de Groupe Z, permettant de réduire considérablement le temps consacré à la collecte, au classement, à la lecture et à la retranscription des justificatifs fiscaux.
