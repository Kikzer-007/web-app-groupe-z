# Annonce de cas perte de gain maladie, poussée dans Brokinsoft

Statut : **idée**, plan détaillé prêt (09.12.2026). Rien n'est codé. À reprendre en phase : valider ce plan, puis trancher les questions de la fin du document.

## 1. Objet et hypothèses

Le client employeur a une assurance collective d'indemnités journalières en cas de maladie (perte de gain maladie, LCA), placée par le courtier. Quand un salarié est en incapacité de travail, le cas doit être annoncé à l'assureur, dans le délai prévu par les conditions générales, et suivi jusqu'à la reprise.

Hypothèses retenues pour ce plan :

- **Le cas naît dans la web-app**, saisi par le courtier depuis la fiche du client employeur. Plus tard, le fiduciaire (qui voit l'absence dans la paie) et le dirigeant du client (espace client, lot 3B, Q37) pourront le proposer.
- **Brokinsoft reste le système maître des sinistres.** La web-app ne l'appelle jamais : comme pour Abacus, l'annonce validée devient un `ordre_externe` (système `brokinsoft`) que Windmill exécute, puis il renvoie le numéro de sinistre. Tant que Brokinsoft n'offre pas d'écriture (Q19, PG-1), un **mode manuel** produit la fiche d'annonce en PDF et le courtier saisit le numéro de sinistre obtenu.
- **Ce sont des données sensibles** (santé, art. 5 nLPD) d'une personne qui n'est pas cliente du groupe : le salarié. Minimisation : aucun diagnostic n'est enregistré ; le certificat médical est un document de catégorie `sante` ; la lecture exige `sensibilite.sante.lire`.
- Les accidents (LAA) sont hors périmètre : autre assureur, autre formulaire (idée notée).

## 2. Parcours

1. **Annoncer** (fiche client société, volet Courtage, bouton « Annoncer un cas perte de gain ») : formulaire en une page (§4), certificat médical joint (dépôt ou document existant de catégorie santé). Enregistrer crée l'annonce au statut `brouillon` ; « Envoyer en validation » la place dans la file.
2. **Valider** (file de validation, étendue au courtage) : un courtier détenant `validation.traiter` et `sensibilite.sante.lire` relit, corrige ou rejette avec motif, comme une pièce comptable. Valider fige la charge utile dans un `ordre_externe` `brokinsoft` / `annonce_pg_maladie`, avec le valideur et l'horodatage.
3. **Transmettre à Brokinsoft** :
   - _Mode API_ (si PG-1 le permet, avec les intégrations de la phase 2) : Windmill lit `GET /api/integration/ordres?systeme=brokinsoft`, crée le sinistre, puis `PATCH …/ordres/[id]` avec `confirme` et le numéro de sinistre, ou `echec` et le message (l'annonce revient dans la file, comme une pièce refusée par Abacus).
   - _Mode manuel_ (disponible dès la livraison) : l'ordre affiche « Fiche d'annonce (PDF) » et « Saisir le numéro de sinistre Brokinsoft ». La saisie confirme l'ordre, au nom du courtier, journalisée.
4. **Suivre** : l'annonce passe `annoncee` avec son numéro de sinistre ; le courtier ajoute des périodes d'incapacité (taux, du, au), des certificats, puis clôt le cas (reprise, fin du droit, refus de l'assureur). Chaque modification après annonce crée un nouvel ordre `annonce_pg_maladie_maj`, validé de la même façon.

Statuts : `brouillon → a_valider → transmise → annoncee → en_cours → close`, avec `rejetee` (motif) depuis `a_valider`.

## 3. Événements et règles

Trois types d'événements et quatre règles, dans le catalogue existant (activables, seuils réglables, consentement intra-groupe exigé comme les autres) :

| Événement                         | Source                                | Données (sans diagnostic)                                          |
| --------------------------------- | ------------------------------------- | ------------------------------------------------------------------ |
| `absence_maladie_signalee`        | fiduciaire (paie Abacus, ou saisie)   | salarié (nom, prénom), début de l'absence, jours d'absence         |
| `cas_perte_gain_annonce`          | courtage (web-app, à la confirmation) | salarié, début de l'incapacité, taux, délai d'attente, n° sinistre |
| `indemnites_journalieres_versees` | courtage (Brokinsoft, phase 2)        | n° sinistre, salarié, période, montant                             |

| Règle                                         | Action                                                                                                                                                       |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Absence maladie ≥ seuil → annonce au courtier | Tâche au conseiller courtage du client « Annoncer le cas perte de gain de <salarié> », lien vers le formulaire prérempli (seuil par défaut : 14 jours, PG-6) |
| Cas annoncé → paie à adapter                  | Tâche au fiduciaire : salaire pendant le délai d'attente, indemnités attendues dès le <date>, sans aucune donnée médicale                                    |
| Cas annoncé → échéances de suivi              | Échéances courtage avec relances : fin du délai d'attente ; annonce à l'AI à 30 jours d'incapacité (détection précoce) et au plus tard à 5 mois (PG-6)       |
| Indemnités versées → paie                     | Élément `valeur_salaire` dans la file de validation de la fiduciaire (indemnités journalières à reprendre dans la paie)                                      |

La première règle tourne dès qu'on saisit l'absence à la main ; elle deviendra automatique avec la synchronisation de la paie (phase 2).

## 4. Données

- **`annonce_perte_gain`** (donnée d'entité courtage) : client, entité, police (numéro, assureur, délai d'attente en jours), salarié (nom, prénom, date de naissance, fonction, taux d'activité, salaire annuel AVS : sensibilité `salaire`), début de l'incapacité, dernier jour travaillé, taux d'incapacité, cause (`maladie`, `grossesse`), médecin traitant (nom, localité), rapports de travail résiliés (oui/non), statut, numéro de sinistre Brokinsoft, auteur, valideur, motif de rejet ou de clôture. Pas de diagnostic ; numéro AVS selon PG-3.
- **`periode_incapacite`** : annonce, du, au (facultatif), taux.
- Certificats : `document` de catégorie `sante` rattaché à l'annonce ; certificats manquants demandés par `demande_piece` (étape 5).
- File : nouveaux types `annonce_pg_maladie` et `annonce_pg_maladie_maj` dans `element_validation`, système `brokinsoft` dans `ordre_externe`.
- **RLS** : lecture et écriture réservées à l'entité courtage avec `sensibilite.sante.lire` (et `sensibilite.salaire.lire` pour voir le salaire) ; le fiduciaire ne lit jamais l'annonce, seulement la tâche et l'événement qui le concernent. Triggers d'audit, journal de lecture de chaque ouverture.
- **nLPD** : l'export et l'effacement couvrent les deux tables ; durée de conservation à fixer (PG-7).

## 5. Écrans

- **Fiche client, volet Courtage** : section « Perte de gain maladie » (cas ouverts et clos, statut, n° sinistre, prochaine échéance) et bouton d'annonce.
- **Formulaire d'annonce** et **page du cas** : périodes, certificats, ordres et leur état, historique, fiche d'annonce PDF.
- **`/sinistres`** (courtier) : cas ouverts de ses clients, filtrés par statut ; mise en avant des délais d'attente qui se terminent et des annonces AI à faire.
- **File de validation** : ouverte au courtage pour ces types ; écran des ordres : système Brokinsoft et saisie manuelle du numéro.

Tout sans JavaScript, WCAG 2.1 AA, dates JJ.MM.AAAA, montants CHF 1'250.00.

## 6. Étapes et branches

| #   | Branche                 | Contenu                                                                                             | Tests                                                                                 |
| --- | ----------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| A   | `phase-3/pg-schema`     | Tables, RLS santé, permissions, types d'événements, quatre règles, seed fictif                      | intégration RLS (courtier avec / sans santé, fiduciaire), unitaires schémas et règles |
| B   | `phase-3/pg-annonce`    | Formulaire, page du cas, périodes, certificats, PDF, volet Courtage, `/sinistres`                   | unitaires calculs (fin du délai d'attente, échéances AI), e2e annonce complète        |
| C   | `phase-3/pg-brokinsoft` | File de validation pour le courtage, ordre `brokinsoft`, mode manuel, routes `ordres` pour Windmill | intégration cycle complet (API simulée et manuel), e2e valider / rejeter / confirmer  |
| D   | `phase-3/pg-recette`    | Règles absence → tâche, cas annoncé → fiduciaire et échéances, nLPD, recette, README, décisions     | e2e fiduciaire sans donnée médicale, chaîne complète verte                            |

Placement possible : une phase ou un lot à part, après la recette 3A. Le dépôt d'une annonce par le client (espace client) s'ajoutera au lot 3B.

## 7. Recette proposée

- Un courtier annonce un cas avec certificat, le valide, saisit le numéro Brokinsoft : le cas est `annoncee`, l'ordre `confirme` au nom du valideur.
- Une annonce rejetée ne crée aucun ordre ; un échec Brokinsoft ramène l'annonce dans la file avec le message.
- Une absence maladie de 14 jours saisie par la fiduciaire crée la tâche d'annonce chez le courtier, si le consentement intra-groupe est signé ; sinon rien.
- Le fiduciaire reçoit la tâche « paie à adapter » sans aucune donnée médicale, et ne peut ouvrir ni l'annonce ni le certificat, même par l'URL.
- Un courtier sans `sensibilite.sante.lire` ne voit aucun cas.
- L'export nLPD du client contient ses annonces ; l'effacement les supprime.

## 8. Hors périmètre

Annonce d'accident LAA ; formulaires propres à chaque assureur ; envoi direct à l'assureur par e-mail ; calcul des indemnités journalières ; suivi de la réinsertion (case management).

## 9. Questions à trancher avant de coder

### PG-1 — Brokinsoft : peut-on y créer un sinistre ?

L'annonce de cas perte de gain doit être « poussée dans Brokinsoft ». Brokinsoft offre-t-il une écriture (API, import de fichier) pour créer un sinistre et en renvoyer le numéro ? Sans écriture, je propose un mode manuel : la web-app produit la fiche d'annonce en PDF et le courtier saisit le numéro de sinistre obtenu dans Brokinsoft, ce qui confirme l'ordre.
**Recommandation :** livrer le mode manuel tout de suite, et l'écriture par Windmill dès qu'un accès existe (même mécanisme que l'écriture Abacus, Q34 de `docs/questions.md`).
Réponse :

### PG-2 — Champs de l'annonce de cas perte de gain

Proposition : police (numéro, assureur, délai d'attente), salarié (nom, prénom, date de naissance, fonction, taux d'activité, salaire annuel AVS), début de l'incapacité, dernier jour travaillé, taux d'incapacité, cause (maladie, grossesse), médecin traitant, rapports de travail résiliés, certificat médical. Aucun diagnostic. Faut-il suivre le formulaire d'un assureur en particulier ?
**Recommandation :** un formulaire commun au groupe, complété au besoin par le formulaire de l'assureur en pièce jointe.
Réponse :

### PG-3 — Numéro AVS du salarié

Les assureurs demandent souvent le numéro AVS. L'enregistrer dans la web-app étend son usage systématique (LAVS art. 153c) et ajoute une donnée à protéger. Faut-il le stocker ?
**Recommandation :** ne pas le stocker ; nom, prénom et date de naissance suffisent à identifier le salarié, et le numéro est saisi directement dans Brokinsoft ou chez l'assureur.
Réponse :

### PG-4 — Qui annonce un cas perte de gain ?

Proposition : le courtier annonce et valide ; le fiduciaire (qui voit l'absence dans la paie) et, au lot 3B, le dirigeant du client proposent l'annonce, qui passe par la validation du courtier.
**Recommandation :** cette répartition.
Réponse :

### PG-5 — Partage avec la fiduciaire d'informations sur l'incapacité

Une incapacité de travail pour maladie est une donnée sur la santé du salarié. Pour adapter la paie, la fiduciaire n'a besoin que du nom, de la date de début, du taux et du délai d'attente, puis des indemnités versées. Ce partage intra-groupe, sans aucune donnée médicale, vous convient-il, et l'employeur (client) en est-il informé dans le consentement intra-groupe ?
**Recommandation :** ce partage minimal, à faire valider par votre juriste, avec une mention dans le texte de consentement.
Réponse :

### PG-6 — Délais de l'annonce et du suivi

Valeurs proposées, toutes réglables dans l'écran des règles : tâche d'annonce au courtier dès 14 jours d'absence maladie saisis dans la paie ; échéance « fin du délai d'attente » ; rappel d'annonce à l'AI à 30 jours d'incapacité (détection précoce) et au plus tard à 5 mois. Ces délais correspondent-ils aux conditions de vos assureurs ?
**Recommandation :** partir de ces valeurs et les ajuster par règle.
Réponse :

### PG-7 — Durée de conservation des dossiers perte de gain

Combien de temps garder un dossier clos et ses certificats médicaux ?
**Recommandation :** 5 ans après la clôture (prescription des prétentions LCA), puis effacement par la purge nLPD.
Réponse :
