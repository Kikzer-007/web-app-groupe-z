# Questions ouvertes

Format : identifiant, phase, question, recommandation, réponse (vide tant que non tranchée).

## Phase 0

### Q1 — Table `Client` en phase 0 ?

Trois livrables de la phase 0 touchent au client : `Affectation` (utilisateur, client, entité, rôle), le script de données fictives (« clients, collaborateurs ») et la recette de cloisonnement. Or toute fonctionnalité métier est hors périmètre.
Options : (a) créer en phase 0 un squelette `Client` minimal (n° groupe, type, nom ou raison sociale, statut) sans aucun écran, pour que `Affectation` et le seed soient complets ; (b) ne pas créer `Client`, `Affectation` reste une appartenance utilisateur × entité et le lien client arrive en phase 1.
**Recommandation : (a)**, car cela évite une migration de restructuration d'`Affectation` en phase 1 et donne une vraie cible au test de cloisonnement.
Réponse : Validé le 08.12.2026 : option (a), squelette `Client` minimal sans écran.

### Q2 — Périmètre des rôles `back-office`, `direction`, `administrateur`

`back-office` : quelles entités, lecture seule ou écriture ? `direction` : lecture des trois entités, voit-elle le journal d'audit et les données sensibles ? `administrateur` : purement technique (utilisateurs, rôles, affectations) sans accès aux données clients ?
**Recommandation :** back-office = lecture des trois entités + écriture sur les données groupe (fiche client, tâches) ; direction = lecture des trois entités et du journal d'audit, pas de données sensibles sans permission dédiée ; administrateur = technique uniquement.
Réponse : Recommandation appliquée sans objection (08.12.2026).

### Q3 — Où est appliquée la 2FA ?

Entra ID peut imposer la MFA par accès conditionnel ; la web-app vérifie alors la revendication `amr`. L'alternative est une 2FA propre à la web-app (TOTP) en plus du SSO, plus lourde et redondante.
**Recommandation :** MFA imposée côté Entra, vérification `amr` côté web-app, refus journalisé sinon. Pouvez-vous confirmer que le tenant Entra du groupe a (ou aura) cette politique, et me fournir le tenant ID et un enregistrement d'application (client ID, redirect URI) pour l'environnement de test ?
Réponse : Validé le 08.12.2026 : MFA côté Entra, vérification `amr` côté web-app. Tenant ID, client ID et redirect URI de test encore à fournir ; le mock OIDC sert en attendant.

### Q4 — Qui est maître des rôles et affectations : Entra ou la web-app ?

Règle d'or : une seule source par donnée. Soit les rôles viennent des « app roles » Entra (maître = annuaire, aucun écran à construire mais dépendance à l'IT), soit la web-app les gère (maître = web-app, un administrateur affecte dans l'app).
**Recommandation :** Entra authentifie uniquement ; la web-app est maître des rôles et affectations. Un nouvel utilisateur arrive inactif et sans rôle jusqu'à activation par un administrateur.
Réponse : Recommandation appliquée sans objection (08.12.2026).

### Q5 — Esquisses

Les instructions renvoient à des esquisses dans `docs/`. Elles ne sont pas dans le dépôt. Pouvez-vous les déposer (fichiers dans `docs/esquisses/`) ou partager un lien Figma ? Sans elles, la phase 0 livre une mise en page sobre respectant les couleurs indiquées.
Réponse : 08.12.2026 : les esquisses seront déposées dans `docs/esquisses/`. En attendant, mise en page sobre.

### Q6 — Hébergeur et environnement de test

Hébergement en Suisse imposé. Quel fournisseur (Infomaniak, Exoscale, Swisscom, serveur Netzys…) et quelle forme (hôte Docker, Kubernetes, PaaS) ? PostgreSQL managé ou en conteneur ? Cela détermine le job de déploiement automatique et la preuve de recette « un commit sur main se déploie seul ».
**Recommandation par défaut :** un hôte Docker (VM) chez l'hébergeur suisse, déploiement par SSH et `docker compose`, PostgreSQL en conteneur avec volume chiffré pour le test, managé pour la production.
Réponse : 08.12.2026 : Supabase (PostgreSQL) et Vercel « pour l'instant ». Régions UE imposées : Supabase Zurich (`eu-central-2`), Vercel Francfort (`fra1`). Le Dockerfile reste livré pour un futur hébergeur suisse.

### Q7 — Dépôt Git

Aucun dépôt distant n'est attaché à cette session. Faut-il créer un dépôt GitHub (quelle organisation, quel nom) ou en utiliser un existant ? La CI GitHub Actions en dépend.
Réponse : 08.12.2026 : un dépôt GitHub est à créer. Cette session ne peut pas en créer ; nom proposé `dorianalewa-lab/groupe-z-webapp`, à créer vide par vos soins, puis à rattacher à la session.

### Q8 — Bibliothèque d'authentification

Je propose better-auth (stable, sessions en base, réutilisable pour l'espace client en phase 3 avec TOTP et lien magique) plutôt qu'Auth.js v5 (toujours en bêta). Objection ?
Réponse : Recommandation appliquée sans objection (08.12.2026) : better-auth.

### Q9 — Revendication `amr` dans les jetons Entra ID

La web-app refuse toute connexion dont l'`id_token` ne contient pas `amr` avec une méthode forte. Dans Entra, `amr` est émis dans les jetons v1 ; pour les jetons v2 il faut vérifier la configuration de l'application (revendications optionnelles / manifeste). À valider avec l'équipe informatique lors de l'enregistrement de l'application de test : redirect URI `https://<hôte>/api/auth/callback/microsoft-entra-id`, scopes `openid profile email`, politique d'accès conditionnel MFA.
**Recommandation :** tester une connexion réelle sur l'environnement de test dès que le tenant est disponible ; en cas d'absence d'`amr`, configurer la revendication plutôt que de passer `AUTH_MFA_EXIGER=false`.
Réponse :

### Q10 — Comptes Supabase et Vercel pour l'environnement de test

Le déploiement automatique est prêt (`.github/workflows/deploy-test.yml`) mais n'a jamais tourné : il attend un projet Supabase (région Zurich), un projet Vercel (région Francfort), les secrets GitHub et la variable `DEPLOIEMENT_TEST_ACTIF=true` (README, section Déploiement). Qui crée ces comptes, sous quelle organisation, et quel nom de domaine de test (pour `APP_URL` et le redirect URI Entra) ?
**Recommandation :** un compte Supabase et un compte Vercel au nom du groupe (pas d'un collaborateur), avec facturation et accès partagés ; domaine du type `test.<domaine-du-groupe>`.
Réponse :

## Phase 1

### Q11 — Signature électronique des consentements

Le brief demande un envoi « pour signature électronique ». Un consentement nLPD n'exige pas de signature qualifiée : une acceptation par lien e-mail à usage unique, avec preuve (horodatage, IP, version du texte), suffit juridiquement pour ce type d'acte. Une signature avancée ou qualifiée (Skribble, DeepSign, prestataires suisses) n'a de sens que pour des contrats.
**Recommandation :** acceptation par lien en phase 1, derrière une interface qui permettra d'ajouter un prestataire suisse plus tard. Si vous voulez un prestataire dès maintenant : lequel, et avez-vous un compte ?
Réponse : 08.12.2026 : pas de signature électronique pour l'instant. Le consentement est imprimé (PDF généré à partir du texte en vigueur), signé sur papier ; le collaborateur enregistre le statut (signé, refusé, révoqué) et peut joindre le scan. Un prestataire pourra être ajouté plus tard.

### Q12 — Stockage des documents

Vercel n'a pas de disque persistant. Pour l'environnement de test : Supabase Storage (projet à Zurich, compatible S3). Pour la production suisse : un stockage objet suisse (Exoscale SOS à Genève ou Zurich, Infomaniak Object Storage). Taille maximale proposée : 25 Mo par fichier ; types : PDF, images, documents Office, texte.
**Recommandation :** interface de stockage avec deux implémentations (disque local, S3 compatible) ; Supabase Storage en test. Le choix du stockage de production peut attendre la décision d'hébergement (Q6). Les limites proposées vous conviennent-elles ?
Réponse : 08.12.2026 : validé. Vercel + Supabase (Storage à Zurich) pour démarrer ; bascule sur un stockage objet suisse à la mise en production, par configuration (interface de stockage) et migration des fichiers.

### Q13 — Envoi d'e-mails (consentements)

Il faut un serveur SMTP pour envoyer les liens de consentement. Options : le Microsoft 365 du groupe (compte applicatif, données en Suisse ou UE selon le tenant), un service suisse (Infomaniak). Quelle adresse d'expédition (ex. `noreply@groupe-z.ch`) ?
**Recommandation :** SMTP Microsoft 365 du groupe avec un compte dédié ; en développement, un serveur fictif (Mailpit) dans Docker.
Réponse : 08.12.2026 : messagerie Microsoft 365 à terme. Aucun envoi d'e-mail n'est nécessaire en phase 1 (consentement papier) ; la web-app livre un module courriel prêt à configurer (interface, variables d'environnement, implémentation fictive), documenté dans le README, section « Envoi d'e-mails ».

### Q14 — Qui voit les données sensibles (santé, salaire, fiscal) ?

Proposition : `sante` pour les courtiers (dossiers d'assurance), `salaire` et `fiscal` pour la fiduciaire. Ni le back-office, ni la direction, ni l'administrateur par défaut, conformément à Q2. Les permissions restent par rôle (pas d'exception individuelle en phase 1).
**Recommandation :** valider cette répartition, ou indiquer les ajustements (par exemple la direction pour `fiscal`).
Réponse : 08.12.2026 : répartition validée. En plus : module d'autorisation par utilisateur (à la manière des groupes d'accès Odoo), ajouté au plan (étape 1b), permissions supplémentaires accordées individuellement par l'administrateur, journalisées.

### Q15 — Durées de conservation et traitement du journal d'audit à l'effacement

L'effacement nLPD doit respecter les obligations légales de conservation. Valeurs par défaut proposées (modifiables par la direction dans l'application) : pièces comptables et fiscales 10 ans après la fin de l'exercice (CO 958f) ; contrats et polices 10 ans après leur fin ; documents salaires 10 ans (CO 958f, AVS 5 ans minimum) ; pièces d'identité et correspondance : fin de la relation + 1 an ; données santé : fin de la relation + 10 ans (délais de prescription LCA). À l'effacement, les entrées du journal d'audit du client seraient pseudonymisées (contenus remplacés par leur empreinte) en gardant la trace de chaque événement.
**Recommandation :** faire valider ces durées et le traitement du journal par la direction ou votre conseil juridique avant l'étape 8. Je peux livrer avec ces valeurs par défaut et les ajuster ensuite sans migration.
Réponse : 08.12.2026 : validé (durées par défaut et pseudonymisation du journal à l'effacement).

### Q16 — Esquisses « Ouverture d'un client » et « Fiche client groupe »

Le brief nomme deux écrans. Pouvez-vous déposer leurs esquisses dans `docs/esquisses/` avant les étapes 3 et 4 ? Sans elles, je suis les descriptions du plan (§4).
Réponse : 08.12.2026 : les esquisses seront déposées dans docs/esquisses/ par le client.

### Q17 — Listes métier à figer

Pour les formulaires : (a) services par entité (proposition : courtage = assurances de personnes, assurances de choses, prévoyance LPP, hypothèques ; fiduciaire = comptabilité, fiscalité, salaires, révision, conseil ; informatique = infogérance, matériel, cloud et Microsoft 365, sécurité, développement) ; (b) types de liens entre clients (dirigeant, associé, conjoint, parent, enfant, société mère, filiale, représentant, autre) ; (c) catégories de documents (identité, contrat, police, correspondance, comptable, fiscal, salaire, santé, autre) ; (d) formes juridiques (entreprise individuelle, Sàrl, SA, SNC, association, fondation, autre).
**Recommandation :** partir de ces listes, modifiables sans migration (énumérations en base de référence plutôt qu'en dur) si vous préférez les faire évoluer vous-mêmes.
Réponse : 08.12.2026 : listes validées pour l'instant.

### Q18 — Qui peut déclencher un export et un effacement nLPD ?

Proposition : export par le back-office et la direction (limité aux entités de l'exportateur, sauf direction) ; effacement par la direction seulement, avec aperçu avant exécution. Faut-il une validation à deux personnes pour l'effacement ?
Réponse : 08.12.2026 : export et effacement nLPD réservés au « super-admin », c'est-à-dire au rôle administrateur, et à personne d'autre ; pas de double validation. Écart assumé avec Q2 (l'administrateur accède alors aux données d'un client le temps de l'export, chaque export étant journalisé) ; voir docs/decisions.md.

## Phase 2

### Q19 — Brokinsoft : API, exports planifiés ou rien ?

Aucune API publique n'est documentée par l'éditeur. Qu'avez-vous obtenu : (a) une API (documentation, URL, jeton, client de test), (b) des exports planifiés (format CSV ou Excel, colonnes, fréquence, lieu de dépôt : SFTP, dossier partagé, e-mail), (c) rien pour l'instant ? Les délais de résiliation et les échéances figurent-ils dans l'export ?
**Recommandation :** demander en priorité les exports planifiés quotidiens (polices, sinistres, commissions) déposés sur un espace S3 ou SFTP en Suisse ; l'import est plus simple à sécuriser qu'un accès API et suffit au critère de recette. Sans réponse, le volet courtage ne peut pas être rempli sans ressaisie.
Réponse :

### Q20 — Abacus : utilisateur de service Q910, serveur et abonnement aux changements

Il faut : l'URL du serveur Abacus (AbaCloud ou sur site) et sa version ; l'utilisateur de service créé dans **Q910** (Client-ID et Client-Secret, remis par un canal sûr, jamais par e-mail en clair) avec des droits en **lecture seule** sur les entités adresses, débiteurs, valeurs de salaire et comptes ; le numéro du **mandant de test** ; la liste des mandants à lire en production ; la confirmation, sur le Swagger du serveur (`/swagger-ui/index.html`), que l'abonnement aux changements (Subscribe / Consume / Acknowledge Changes) est disponible.
**Recommandation :** un seul utilisateur de service dédié à la web-app, limité aux mandants concernés ; régénérer le secret si un doute existe sur sa diffusion.
Réponse :

### Q21 — Odoo (Netzys) : URL, base, version, formule et clé API

Il faut : l'URL et le nom de la base ; la version d'Odoo (JSON-2 exige 19 ou plus) ; la **formule** (sur Odoo en ligne, l'API externe demande la formule **Custom** : sur Standard ou One App Free, aucune lecture n'est possible) ; un utilisateur dédié « web-app » en lecture seule et sa clé API (description « web-app groupe Z », durée fixée : proposer 12 mois et une rotation documentée) ; les modèles qui portent les contrats et abonnements (`sale.subscription`, commandes récurrentes ou module tiers).
**Recommandation :** utilisateur interne sans mot de passe (connexion par clé seulement), droits limités aux contacts, ventes et factures en lecture.
Réponse :

### Q22 — Zammad (Netzys) : jeton, groupes, signature du webhook

Il faut : l'URL de l'instance (SaaS zammad.com ou hébergée) ; un agent dédié « web-app » avec un jeton d'accès limité au droit `ticket.agent` en lecture sur les groupes concernés ; la liste des groupes de tickets à synchroniser ; un **jeton de signature HMAC** saisi dans le webhook Zammad (la web-app vérifie `X-Hub-Signature-256`) ; la confirmation que Zammad peut joindre l'URL de Windmill.
**Recommandation :** un webhook « web-app » déclenché par deux triggers (création, mise à jour de ticket) ; le contenu des tickets n'est pas copié, seulement titre, statut, priorité, agent et dates.
Réponse :

### Q23 — Windmill : hébergement, espace de travail et synchronisation git

Des données clients transitent par les workers Windmill. L'espace de travail actuel (`killianalewa`, cloud Windmill) est-il hébergé en Suisse ou dans l'UE ? Sinon, préférez-vous un Windmill auto-hébergé (Docker) chez l'hébergeur suisse retenu en Q6 ? Dans quel dossier Windmill placer les scripts (proposition : `f/groupe_z`) et activez-vous le git sync Windmill vers le dépôt (dossier `windmill/`) ?
**Recommandation :** Windmill auto-hébergé en Suisse pour la production ; le cloud Windmill uniquement pour le développement avec données fictives, tant que sa région n'est pas confirmée par écrit.
Réponse :

### Q24 — Ligne externe sans aucun client correspondant : créer la fiche ?

Quand un client d'un système maître ne correspond à aucune fiche web-app (ni identifiant, ni IDE, ni e-mail, ni nom + date de naissance), faut-il créer la fiche automatiquement (statut actif, entité de la source, identifiant externe posé, création journalisée) ou laisser la ligne « non rapprochée » jusqu'à une ouverture manuelle ?
**Recommandation :** créer automatiquement quand la ligne porte au moins nom + (IDE ou e-mail ou date de naissance), sinon laisser non rapprochée ; c'est la seule façon d'atteindre « sans aucune ressaisie » pour les clients existants des trois entités.
Réponse :

### Q25 — Qui traite la file de validation ?

Proposition : `validation.traiter` pour le back-office, la direction et l'administrateur ; un courtier, fiduciaire ou informaticien ne voit pas la file. Les décisions (lier, fusionner, rejeter) exigent aussi `client.ecrire`.
**Recommandation :** back-office en premier (il connaît les fiches de tout le groupe), direction en relecture.
Réponse :

### Q26 — Visibilité des données externes financières

La masse salariale (Abacus) sera protégée par `sensibilite.salaire.lire` (Q14). Les débiteurs (soldes ouverts, Abacus), les commissions (Brokinsoft) et les factures (Odoo) sont-ils visibles par tout collaborateur de l'entité, ou faut-il une permission dédiée ?
**Recommandation :** débiteurs et factures visibles par l'entité (ce sont des données de suivi client) ; commissions visibles par les courtiers et la direction seulement (permission `commission.lire`).
Réponse :

### Q27 — Canal des alertes de synchronisation

Deux échecs consécutifs d'une synchronisation alertent l'administrateur. Canal : e-mail via Microsoft Graph (nécessite la boîte dédiée de Q13), tâche dans la web-app, bannière sur l'écran des synchronisations ? Qui reçoit : le rôle administrateur, une adresse de groupe ?
**Recommandation :** les trois ; l'e-mail reste en mode « journal » tant que Graph n'est pas configuré.
Réponse :

### Q28 — Fréquences de synchronisation

Proposition : Abacus toutes les 5 minutes par abonnement (sinon lecture complète à 02:00) ; Brokinsoft à l'arrivée de l'export (ou 06:00) ; Odoo toutes les heures en incrémental, complet le dimanche ; Zammad en temps réel par webhook, complet chaque nuit. Ces fréquences conviennent-elles aux charges des serveurs maîtres ?
**Recommandation :** partir de ces valeurs, ajustables sans code (plannings Windmill).
Réponse :

## Phase 3

### Q29 — Signature des consentements en ligne dans l'espace client

Q11 a retenu la signature papier. Le brief de la phase 3 demande la signature des consentements dans l'espace client. Proposition : les deux coexistent (`mode_signature` papier ou en ligne) ; en ligne, l'acceptation par le dirigeant connecté avec 2FA est enregistrée avec une preuve (utilisateur, horodatage, adresse IP tronquée, version du texte). Cette acceptation « par clic » après authentification forte vous suffit-elle juridiquement, ou faut-il un prestataire de signature (Q11) ?
**Recommandation :** acceptation en ligne avec preuve pour les consentements nLPD (traitement, partage intra-groupe, communication) ; prestataire de signature seulement pour les mandats contractuels, hors périmètre.
Réponse : 09.12.2026 : validé selon la recommandation (acceptation en ligne avec preuve, après 2FA ; le papier reste possible).

### Q30 — Boîte d'envoi d'e-mails avant le lot 3B (bloquant)

L'espace client envoie des invitations, des liens magiques, des réinitialisations de mot de passe, des codes de secours et des relances d'échéances. Sans boîte Microsoft Graph configurée (Q13), rien ne peut être testé par un vrai client. Pouvez-vous créer la boîte dédiée (ex. `espace@groupe-z.ch`) et l'enregistrement d'application Entra (droit `Mail.Send` limité à cette boîte) avant le début du lot 3B ?
**Recommandation :** oui, et une adresse de réponse surveillée par le back-office.
Réponse :

### Q31 — Responsable par défaut par entité

Quand une règle crée une tâche ou une opportunité pour une entité où le client n'a pas de collaborateur affecté, qui la reçoit ? Proposition : un responsable par défaut par entité, réglé dans l'administration (`entite.responsable_defaut_id`).
**Recommandation :** le responsable de chaque entité, qui réaffecte ensuite.
Réponse : 09.12.2026 : validé selon la recommandation (responsable par défaut par entité, réglé dans l'administration).

### Q32 — Seuils et contenus de départ des règles

Valeurs proposées : actif immobilisé ≥ CHF 5'000 ; hausse du chiffre d'affaires ≥ 20 % par rapport à la période comparable ; sinistre ≥ CHF 20'000 ; matériel facturé ≥ CHF 2'000 ; annonce LPP et LAA à J+10 ; poste de travail à J-3 avant l'entrée. Premier salarié : trois opportunités distinctes (LAA, LPP, perte de gain) ou une seule à trois lignes ? Comptes par défaut de la pièce comptable de prime (débit charges d'assurance, crédit créanciers) et code TVA ?
**Recommandation :** partir de ces valeurs (toutes modifiables dans l'écran des règles) ; trois opportunités distinctes, suivies séparément dans le pipeline.
Réponse : 09.12.2026 : validé selon la recommandation (valeurs de départ, trois opportunités distinctes ; comptes et code TVA de la pièce de prime à confirmer par la fiduciaire avant la mise en production).

### Q33 — Moteur de règles dans la web-app, ordonnancé par Windmill plus tard

Le brief dit « moteur exécuté par Windmill ». Comme les intégrations sont reportées, je propose que le moteur vive dans la web-app (fonction pure testée, RLS, journal) et s'exécute dès l'enregistrement d'un événement, avec une reprise toutes les 10 minutes par une route protégée (`/api/cron/regles`, planification Vercel) ; Windmill pourra appeler la même route (`/api/integration/regles/executer`) à la reprise de la phase 2. Est-ce acceptable ?
**Recommandation :** oui ; cela évite d'écrire deux fois la logique et garde la règle au même endroit que la donnée.
Réponse : 09.12.2026 : validé (moteur dans la web-app, ordonnancement Windmill à la reprise de la phase 2).

### Q34 — Écriture Abacus : file complète maintenant, script Windmill à la reprise

La file de validation (pièce comptable, adresse, débiteur, valeurs de salaire) et la file de sortie `ordre_externe` (charge figée, valideur, réponse d'Abacus) sont livrées en phase 3 ; le script Windmill qui écrit dans Abacus et renvoie la réponse appartient aux intégrations reportées. Le critère « une pièce validée arrive dans Abacus avec la trace de qui l'a validée » sera donc joué à la reprise. D'accord ? Un utilisateur de service Abacus **distinct** (droits d'écriture limités) sera demandé à ce moment.
Réponse : 09.12.2026 : validé (file complète en phase 3, script d'écriture Abacus avec les intégrations).

### Q35 — Adresse et nom de l'espace client

Même application, routes `/espace/*`. Souhaitez-vous un domaine dédié (ex. `espace.groupe-z.ch`) ou un chemin sur le domaine principal ? Nom affiché (« Espace client Groupe Z » ?), logo, couleur : les trois entités ou une identité groupe ?
**Recommandation :** sous-domaine dédié avec identité groupe, pastilles de couleur par entité à l'intérieur.
Réponse : 09.12.2026 : validé selon la recommandation (sous-domaine dédié, identité groupe) ; nom et domaine exacts à communiquer avant le lot 3B.

### Q36 — Offres partenaires

Qui crée et valide les offres de partenaires externes (texte, remise, quota, conditions légales du bon) ? Le partenaire doit-il pouvoir vérifier lui-même un bon (hors périmètre, noté en idée) ? Faut-il des conditions générales des bons à accepter dans l'espace client ?
**Recommandation :** le back-office crée les offres, la direction les active ; conditions générales courtes affichées à l'obtention du bon.
Réponse : 09.12.2026 : validé selon la recommandation (back-office crée, direction active, conditions générales courtes).

### Q37 — Déclaration de sinistre et demande de support : champs

Quels champs le courtier attend-il dans une déclaration de sinistre (police concernée, date, lieu, description, tiers impliqués, montant estimé, pièces) ? Quels champs et quel groupe Zammad pour une demande de support (titre, description, urgence, poste concerné) ?
**Recommandation :** formulaire court avec pièces jointes ; le détail se traite ensuite par le conseiller.
Réponse : 09.12.2026 : validé selon la recommandation (formulaires courts avec pièces jointes) ; champs détaillés à affiner en recette du lot 3B.

### Q38 — Droits des rôles de l'espace client

Proposition : dirigeant = tout (contrats, mandats, documents dont salaires, pièces, sinistres, support, consentements, gestion des utilisateurs de sa société) ; comptable = mandats, documents comptables et fiscaux, factures, pièces demandées, échéances fiduciaires ; collaborateur = support informatique et dépôt des pièces qui lui sont demandées. Confirmez-vous, et une personne peut-elle avoir des rôles différents dans deux sociétés ?
Réponse : 09.12.2026 : validé selon la proposition ; rôles différents possibles par société.

### Q39 — Deux lots pour la phase 3

Lot 3A (règles, pipeline, échéances, file de validation, potentiel groupe) puis lot 3B (espace client, bons et rabais), avec un point de recette entre les deux. Préférez-vous cette découpe ou une livraison d'un bloc ?
**Recommandation :** deux lots ; le 3B dépend de Q30.
Réponse : 09.12.2026 : validé (deux lots, 3A puis 3B).

### Q40 — Brokinsoft : peut-on y créer un sinistre ?

L'annonce de cas perte de gain doit être « poussée dans Brokinsoft ». Brokinsoft offre-t-il une écriture (API, import de fichier) pour créer un sinistre et en renvoyer le numéro ? Sans écriture, je propose un mode manuel : la web-app produit la fiche d'annonce en PDF et le courtier saisit le numéro de sinistre obtenu dans Brokinsoft, ce qui confirme l'ordre.
**Recommandation :** livrer le mode manuel tout de suite, et l'écriture par Windmill dès qu'un accès existe (même mécanisme que l'écriture Abacus, Q34).
Réponse :

### Q41 — Champs de l'annonce de cas perte de gain

Proposition : police (numéro, assureur, délai d'attente), salarié (nom, prénom, date de naissance, fonction, taux d'activité, salaire annuel AVS), début de l'incapacité, dernier jour travaillé, taux d'incapacité, cause (maladie, grossesse), médecin traitant, rapports de travail résiliés, certificat médical. Aucun diagnostic. Faut-il suivre le formulaire d'un assureur en particulier ?
**Recommandation :** un formulaire commun au groupe, complété au besoin par le formulaire de l'assureur en pièce jointe.
Réponse :

### Q42 — Numéro AVS du salarié

Les assureurs demandent souvent le numéro AVS. L'enregistrer dans la web-app étend son usage systématique (LAVS art. 153c) et ajoute une donnée à protéger. Faut-il le stocker ?
**Recommandation :** ne pas le stocker ; nom, prénom et date de naissance suffisent à identifier le salarié, et le numéro est saisi directement dans Brokinsoft ou chez l'assureur.
Réponse :

### Q43 — Qui annonce un cas perte de gain ?

Proposition : le courtier annonce et valide ; le fiduciaire (qui voit l'absence dans la paie) et, au lot 3B, le dirigeant du client proposent l'annonce, qui passe par la validation du courtier.
**Recommandation :** cette répartition.
Réponse :

### Q44 — Partage avec la fiduciaire d'informations sur l'incapacité

Une incapacité de travail pour maladie est une donnée sur la santé du salarié. Pour adapter la paie, la fiduciaire n'a besoin que du nom, de la date de début, du taux et du délai d'attente, puis des indemnités versées. Ce partage intra-groupe, sans aucune donnée médicale, vous convient-il, et l'employeur (client) en est-il informé dans le consentement intra-groupe ?
**Recommandation :** ce partage minimal, à faire valider par votre juriste, avec une mention dans le texte de consentement.
Réponse :

### Q45 — Délais de l'annonce et du suivi

Valeurs proposées, toutes réglables dans l'écran des règles : tâche d'annonce au courtier dès 14 jours d'absence maladie saisis dans la paie ; échéance « fin du délai d'attente » ; rappel d'annonce à l'AI à 30 jours d'incapacité (détection précoce) et au plus tard à 5 mois. Ces délais correspondent-ils aux conditions de vos assureurs ?
**Recommandation :** partir de ces valeurs et les ajuster par règle.
Réponse :

### Q46 — Durée de conservation des dossiers perte de gain

Combien de temps garder un dossier clos et ses certificats médicaux ?
**Recommandation :** 5 ans après la clôture (prescription des prétentions LCA), puis effacement par la purge nLPD.
Réponse :
