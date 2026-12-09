# Relances automatiques au client

Statut : **idée à reporter** (09.12.2026). Le mécanisme existe depuis la phase 3 (étape 5), mais rien n'est réellement envoyé tant que la boîte d'envoi n'est pas configurée (Q13, Q30). Cette fiche explique le fonctionnement actuel et liste ce qu'il faudrait décider avant de l'activer.

## Fonctionnement actuel

1. **Une échéance porte deux cases** : « Relances au client » et « Relances au collaborateur ». À la création d'une échéance (écran _Échéances_), les deux sont **cochées par défaut**.
2. **Les relances sont planifiées à la création** de l'échéance :
   - au client, par courriel : **30, 10 et 3 jours avant** la date ;
   - au collaborateur responsable, par tâche : **7 jours avant et le jour même** ;
   - une relance dont la date est déjà passée n'est pas créée.
3. **Elles suivent l'échéance** : si la date change, les relances encore prévues sont déplacées ; si l'échéance est traitée ou annulée, elles sont annulées. Une relance déjà envoyée ne bouge plus.
4. **L'envoi tourne une fois par jour**, à 05:00 UTC (06:00 ou 07:00 à Zurich), par le planificateur Vercel (`/api/cron/relances`). Windmill pourra appeler la même opération (`/api/integration/relances/envoyer`). En développement local, rien ne part tout seul.
5. **Au client**, le courriel part à l'adresse e-mail de la fiche :
   - sujet : « Rappel : <libellé> le JJ.MM.AAAA » ;
   - texte : « Votre échéance « … » (<type>) arrive dans N jours, le JJ.MM.AAAA. Votre conseiller <entité> reste à votre disposition. » ;
   - sans adresse e-mail, la relance passe « en échec » avec ce motif, visible sur l'échéance.
6. **Au collaborateur**, une tâche « Échéance dans N jours : … » est créée dans _Mes tâches_, de priorité haute le jour J.
7. **Aujourd'hui, aucun courriel ne part** : le fournisseur configuré est `journal`, qui note l'envoi sans l'effectuer. Les courriels partiront dès que `COURRIEL_FOURNISSEUR=microsoft-graph` sera réglé avec la boîte d'envoi.

## Points à revoir avant d'activer l'envoi réel

- **Coché par défaut** : dès que la boîte sera branchée, chaque nouvelle échéance relancera le client trois fois, sans que le collaborateur l'ait choisi. Il serait plus prudent de décocher par défaut, ou de le régler par type d'échéance.
- **Les anciennes échéances** créées avec la case cochée enverront aussi leurs relances prévues.
- **Toutes les échéances ne concernent pas le client** de la même façon : un délai de résiliation ou une déclaration fiscale, oui ; une échéance interne, sans doute pas.
- **Un seul texte pour tout le groupe**, sans personnalisation par entité, sans nom du conseiller ni signature.
- **Un seul destinataire** : l'adresse générale de la fiche, pas une personne de contact précise.
- **Pas de désinscription** : le client ne peut pas demander à ne plus recevoir ces rappels, et aucun consentement n'est vérifié avant l'envoi.
- **Pas de suivi des réponses** : si le client répond, la réponse arrive dans la boîte d'envoi, sans lien avec l'échéance.

## Évolutions possibles

1. Case « Relances au client » **décochée par défaut**, ou réglée par type d'échéance dans l'administration.
2. **Délais réglables** par type d'échéance (par exemple 90, 30 et 10 jours pour un délai de résiliation).
3. **Modèles de courriel** par entité et par type, modifiables par la direction, avec le nom du conseiller.
4. **Destinataire choisi** parmi les contacts du client (lien avec les personnes liées de la fiche).
5. **Désinscription** par un lien dans le courriel, notée sur la fiche, et respectée par l'envoi.
6. **Aperçu** sur l'échéance : « Prochain courriel au client le JJ.MM.AAAA », avec le texte qui partira.
7. **Espace client** (lot 3B) : le rappel s'affiche aussi dans l'espace client (canal `portail`, déjà prévu en base).

## Questions à trancher

- **RC-1** : faut-il relancer les clients par courriel, ou seulement les collaborateurs ?
- **RC-2** : pour quels types d'échéance, et avec quels délais ?
- **RC-3** : case cochée ou décochée par défaut ?
- **RC-4** : quel texte, signé par qui (entité, conseiller) ?
- **RC-5** : à quelle adresse : celle de la fiche ou un contact précis ?
- **RC-6** : faut-il un lien de désinscription, et faut-il l'accord du client avant le premier rappel ?
