# Idées hors périmètre

Fonctionnalités jugées utiles mais hors du périmètre de la phase en cours. À arbitrer plus tard.

- Écran d'administration des utilisateurs, rôles et affectations : intégré à la phase 1 (étape 1b) pour les utilisateurs et permissions ; les affectations restent gérées depuis la fiche client.
- Limitation de débit distribuée (Postgres ou Redis) quand plusieurs instances tourneront.
- Export et consultation du journal d'audit depuis l'interface direction.
- Tableau de bord des `SyncRun` Windmill (dernier passage, erreurs) sur l'accueil.
- Signature HMAC (horodatage + nonce) des appels Windmill qui écrivent, en plus du jeton de service, quand l'API d'intégration recevra des écritures (phase 2).
- Journal d'audit : purge ou archivage au-delà d'une durée de conservation à définir avec la direction (données personnelles dans `avant` / `apres`).
- Sonde `/api/health` enrichie (base, version) réservée au réseau interne, si l'hébergement suisse le permet.
- Phase 1, écartés du périmètre : chiffrement applicatif des documents, analyse antivirus des dépôts, adaptateur de signature qualifiée (Skribble, DeepSign), fusion de fiches en doublon, import en masse de clients, rappels de tâches par e-mail.
- Permission individuelle à durée limitée (colonne `jusqua` sur `permission_utilisateur`, filtrée dans `getSession()`, rappel à l'administrateur avant échéance).
- Administration : historique des changements de rôle et d'activation lisible depuis la fiche collaborateur (vue sur le journal d'audit filtré).
- **Consentements : rappel automatique des « à renouveler »** — quand une nouvelle version d'un texte est publiée, lister les clients à faire re-signer et créer une tâche au conseiller principal (phase 1 étape 6 pour les tâches ; l'envoi par courriel attend l'activation de `src/lib/courriel`).
- **Consentements : signature électronique** — interface `FournisseurSignature` et prestataire (Skribble, DeepSign, SwissSign) quand un prestataire suisse sera choisi (Q11).
- **Tâches : modification et réassignation** après création (titre, échéance, responsable), vue Kanban, tâches récurrentes, rappel par e-mail la veille de l'échéance.
- Documents : purge planifiée des fichiers des documents supprimés hors conservation (tâche Windmill), aperçu des documents Office par conversion serveur, glisser-déposer et dépôt multiple, versionnage d'un document remplacé, migration des fichiers d'un stockage à l'autre (script `clients/<uuid>/<uuid>` → même clé).

- nLPD : purge automatique (Windmill) des documents conservés arrivés à échéance, avec clôture de la tâche de l'administrateur ; vue en lecture des durées de conservation pour la direction ; export au format lisible par le client final (PDF seul, sans journal) ; registre des traitements généré depuis les référentiels.

- Phase 2 (hors périmètre) : écriture dans Abacus ou Brokinsoft via la file de validation ; règles de vente croisée ; tableaux de bord par entité (échéances de polices à 90 jours, factures échues, tickets ouverts) ; copie du contenu des tickets Zammad ; relance des factures Odoo ; notification Teams des alertes de synchronisation ; création automatique de fiches depuis les systèmes maîtres si Q24 est refusée ; réconciliation périodique des lignes `non_rapproche` après chaque ouverture de client.
- Phase 3 (hors périmètre) : tableaux de bord de direction ; assistant IA ; commissions ; application mobile native ou PWA installable ; export iCal du calendrier des échéances ; paiement en ligne des factures ; notifications push ; vérification des mots de passe compromis (service externe, souveraineté à vérifier) ; QR code sur les bons ; validation des bons par les partenaires eux-mêmes ; règles à conditions composées (plusieurs événements) ; simulation d'une règle sur l'historique avant activation.
- Moteur de règles (phase 3) : rejouer les événements récents d'un client quand son consentement intra-groupe est signé après coup (aujourd'hui ils restent `ignore_sans_consentement`) ; événement « nouveau mandat fiduciaire » émis automatiquement quand l'écran de la fiche fera passer une relation d'entité à « actif » (la fonction `signalerMandatFiduciaire` existe, rien ne l'appelle encore) ; type d'activité « alerte » distinct de la tâche ; notification e-mail au destinataire d'une alerte.
- Pipeline (phase 3) : onglet _Opportunités_ sur la fiche client ; notification (e-mail ou tâche) au recommandant quand sa recommandation est signée ou perdue ; réassignation du responsable et modification du montant après création ; total des montants par colonne et par responsable ; glisser-déposer au doigt (écrans tactiles, l'API HTML5 ne le couvre pas) ; archivage des signées anciennes.
- Échéances (phase 3) : modèles de courriel de relance réglables par la direction (texte, signature par entité) ; export iCal et abonnement au calendrier ; relances par SMS (souveraineté du fournisseur à vérifier) ; échéances récurrentes (TVA trimestrielle, bouclement annuel) générées automatiquement ; vue semaine ; relance du client depuis la demande de pièce elle-même (courriel « pièce attendue ») ; lien direct entre l'événement « assurance renouvelée » et l'échéance de police.
