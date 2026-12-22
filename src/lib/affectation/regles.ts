/**
 * Aide à l'affectation (FMS lot 4, étape 4.3 ; plan § 6, L4-6) : un
 * classement, jamais une décision. Les membres de l'équipe du responsable
 * viennent d'abord ; dans chaque groupe, le niveau de compétence sur la
 * prestation, puis les heures libres des 4 semaines à venir. Fonctions pures.
 */

export const SEMAINES_DISPONIBILITE = 4;
export const PROPOSITIONS_MAX = 6;

export type Candidat = {
  utilisateurId: string;
  prenom: string;
  nom: string;
  equipe: string | null;
  memeEquipe: boolean;
  /** Meilleur niveau sur les prestations demandées ; null sans prestation connue. */
  niveau: { rang: number; libelle: string; prestation: string } | null;
  /** Heures libres (minutes, arrondies à l'heure) ; null si la disponibilité n'est pas connue. */
  libreMinutes: number | null;
  /** Faux : aucune capacité sur la période (absence, sans contrat). */
  avecCapacite: boolean;
  /** Rôle sur le mandat, pour un contrôleur possible (lot 5, étape 5.6). */
  roleMandat?: string;
};

export function classer(candidats: readonly Candidat[]): Candidat[] {
  return [...candidats].sort(
    (a, b) =>
      Number(b.memeEquipe) - Number(a.memeEquipe) ||
      (b.niveau?.rang ?? -1) - (a.niveau?.rang ?? -1) ||
      Number(b.avecCapacite) - Number(a.avecCapacite) ||
      (b.libreMinutes ?? -1) - (a.libreMinutes ?? -1) ||
      a.nom.localeCompare(b.nom, "fr") ||
      a.prenom.localeCompare(b.prenom, "fr"),
  );
}

/** « 32 h libres sur 4 semaines », « Indisponible sur 4 semaines », ou rien. */
export function libelleDisponibilite(
  c: Pick<Candidat, "libreMinutes" | "avecCapacite">,
): string | null {
  if (c.libreMinutes === null) return null;
  if (!c.avecCapacite) return `Indisponible sur ${SEMAINES_DISPONIBILITE} semaines`;
  const h = Math.round(c.libreMinutes / 60);
  return h === 0
    ? `Complet sur ${SEMAINES_DISPONIBILITE} semaines`
    : `${h} h libres sur ${SEMAINES_DISPONIBILITE} semaines`;
}
