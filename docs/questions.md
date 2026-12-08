# Questions ouvertes

Format : identifiant, phase, question, recommandation, réponse (vide tant que non tranchée).

## Phase 0

### Q1 — Table `Client` en phase 0 ?
Trois livrables de la phase 0 touchent au client : `Affectation` (utilisateur, client, entité, rôle), le script de données fictives (« clients, collaborateurs ») et la recette de cloisonnement. Or toute fonctionnalité métier est hors périmètre.
Options : (a) créer en phase 0 un squelette `Client` minimal (n° groupe, type, nom ou raison sociale, statut) sans aucun écran, pour que `Affectation` et le seed soient complets ; (b) ne pas créer `Client`, `Affectation` reste une appartenance utilisateur × entité et le lien client arrive en phase 1.
**Recommandation : (a)**, car cela évite une migration de restructuration d'`Affectation` en phase 1 et donne une vraie cible au test de cloisonnement.
Réponse :

### Q2 — Périmètre des rôles `back-office`, `direction`, `administrateur`
`back-office` : quelles entités, lecture seule ou écriture ? `direction` : lecture des trois entités, voit-elle le journal d'audit et les données sensibles ? `administrateur` : purement technique (utilisateurs, rôles, affectations) sans accès aux données clients ?
**Recommandation :** back-office = lecture des trois entités + écriture sur les données groupe (fiche client, tâches) ; direction = lecture des trois entités et du journal d'audit, pas de données sensibles sans permission dédiée ; administrateur = technique uniquement.
Réponse :

### Q3 — Où est appliquée la 2FA ?
Entra ID peut imposer la MFA par accès conditionnel ; la web-app vérifie alors la revendication `amr`. L'alternative est une 2FA propre à la web-app (TOTP) en plus du SSO, plus lourde et redondante.
**Recommandation :** MFA imposée côté Entra, vérification `amr` côté web-app, refus journalisé sinon. Pouvez-vous confirmer que le tenant Entra du groupe a (ou aura) cette politique, et me fournir le tenant ID et un enregistrement d'application (client ID, redirect URI) pour l'environnement de test ?
Réponse :

### Q4 — Qui est maître des rôles et affectations : Entra ou la web-app ?
Règle d'or : une seule source par donnée. Soit les rôles viennent des « app roles » Entra (maître = annuaire, aucun écran à construire mais dépendance à l'IT), soit la web-app les gère (maître = web-app, un administrateur affecte dans l'app).
**Recommandation :** Entra authentifie uniquement ; la web-app est maître des rôles et affectations. Un nouvel utilisateur arrive inactif et sans rôle jusqu'à activation par un administrateur.
Réponse :

### Q5 — Esquisses
Les instructions renvoient à des esquisses dans `docs/`. Elles ne sont pas dans le dépôt. Pouvez-vous les déposer (fichiers dans `docs/esquisses/`) ou partager un lien Figma ? Sans elles, la phase 0 livre une mise en page sobre respectant les couleurs indiquées.
Réponse :

### Q6 — Hébergeur et environnement de test
Hébergement en Suisse imposé. Quel fournisseur (Infomaniak, Exoscale, Swisscom, serveur Netzys…) et quelle forme (hôte Docker, Kubernetes, PaaS) ? PostgreSQL managé ou en conteneur ? Cela détermine le job de déploiement automatique et la preuve de recette « un commit sur main se déploie seul ».
**Recommandation par défaut :** un hôte Docker (VM) chez l'hébergeur suisse, déploiement par SSH et `docker compose`, PostgreSQL en conteneur avec volume chiffré pour le test, managé pour la production.
Réponse :

### Q7 — Dépôt Git
Aucun dépôt distant n'est attaché à cette session. Faut-il créer un dépôt GitHub (quelle organisation, quel nom) ou en utiliser un existant ? La CI GitHub Actions en dépend.
Réponse :

### Q8 — Bibliothèque d'authentification
Je propose better-auth (stable, sessions en base, réutilisable pour l'espace client en phase 3 avec TOTP et lien magique) plutôt qu'Auth.js v5 (toujours en bêta). Objection ?
Réponse :
