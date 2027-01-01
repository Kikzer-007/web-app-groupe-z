/**
 * Mémoire d'un formulaire envoyé à une action serveur (refonte UX, TAC-11,
 * MAN-24) : on photographie les valeurs saisies à l'envoi pour pouvoir les
 * remettre si l'action renvoie une erreur (`?erreur=`), au lieu de perdre la
 * saisie. Fonctions pures, sans DOM : le composant décrit les champs, ces
 * fonctions disent quoi y remettre.
 */

/** Valeurs envoyées, par nom de champ (plusieurs valeurs possibles). */
export type Instantane = Readonly<Record<string, readonly string[]>>;

/** Photographie les valeurs d'un formulaire (les fichiers sont ignorés). */
export function instantaneFormulaire(
  donnees: Iterable<readonly [string, FormDataEntryValue]>,
): Instantane {
  const resultat: Record<string, string[]> = {};
  for (const [nom, valeur] of donnees) {
    if (typeof valeur !== "string") continue; // Fichier : impossible à remettre.
    (resultat[nom] ??= []).push(valeur);
  }
  return resultat;
}

/**
 * Description d'un champ du formulaire, dans l'ordre du document (le même
 * que celui de `FormData`).
 * - `case` : case à cocher ou bouton radio (sa valeur propre) ;
 * - `options` : liste à choix multiples (valeurs de ses options) ;
 * - `valeur` : texte, liste simple, zone de texte… ; `figee` pour un champ
 *   caché qu'on ne remet pas mais qui compte dans l'ordre des valeurs ;
 * - `ignore` : fichier, bouton, champ sans nom ou désactivé.
 */
export type DescriptionChamp =
  | { genre: "case"; nom: string; valeur: string }
  | { genre: "options"; nom: string }
  | { genre: "valeur"; nom: string; figee?: boolean }
  | { genre: "ignore" };

/** Ce qu'il faut remettre dans un champ (`null` : ne pas y toucher). */
export type Cible =
  | { genre: "case"; coche: boolean }
  | { genre: "options"; selection: readonly string[] }
  | { genre: "valeur"; valeur: string }
  | null;

/** Pour chaque champ décrit, la valeur à remettre d'après l'instantané. */
export function ciblesRestauration(
  champs: readonly DescriptionChamp[],
  instantane: Instantane,
): Cible[] {
  // Plusieurs champs texte de même nom : la n-ième valeur va au n-ième champ.
  const rang = new Map<string, number>();
  return champs.map((champ): Cible => {
    switch (champ.genre) {
      case "case":
        return { genre: "case", coche: (instantane[champ.nom] ?? []).includes(champ.valeur) };
      case "options":
        return { genre: "options", selection: instantane[champ.nom] ?? [] };
      case "valeur": {
        const n = rang.get(champ.nom) ?? 0;
        rang.set(champ.nom, n + 1);
        const valeur = instantane[champ.nom]?.[n];
        return champ.figee || valeur === undefined ? null : { genre: "valeur", valeur };
      }
      case "ignore":
        return null;
    }
  });
}

/**
 * Issue de l'envoi, lue dans l'adresse après la redirection de l'action :
 * le message d'erreur (`?erreur=`) si elle a échoué, sinon `null`.
 */
export function erreurEnvoi(parametres: Pick<URLSearchParams, "get"> | null): string | null {
  const erreur = parametres?.get("erreur")?.trim();
  return erreur ? erreur : null;
}
