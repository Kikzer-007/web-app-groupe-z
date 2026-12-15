/**
 * Message affiché après un refus de la base. Les messages des triggers du
 * mandat sont écrits pour l'utilisateur (migration 20261215200000_mandats) :
 * on les reprend tels quels ; le reste reçoit un message générique.
 */
const MESSAGES_BASE = [
  "Un mandat se crée en préparation.",
  "Un mandat terminé ne se modifie plus.",
  "Seuls le responsable du mandat et la direction le terminent.",
  "Un mandat en cours a un responsable.",
  "La prestation n'appartient pas à l'entité du mandat.",
  "Un mandat en cours garde un responsable : désignez-en un autre à sa place.",
  "Un membre du mandat est un collaborateur actif de l'entité.",
] as const;

export function messageMandat(erreur: unknown): string {
  const texte = erreur instanceof Error ? erreur.message : String(erreur);
  const connu = MESSAGES_BASE.find((m) => texte.includes(m));
  if (connu) {
    return connu;
  }
  if (/Passage de « .* » à « .* » non admis/.test(texte)) {
    return "Ce changement de statut n'est pas admis.";
  }
  if (/mandat_un_en_cours/.test(texte)) {
    return "Ce client a déjà un mandat en cours dans cette entité.";
  }
  if (
    /mandat_prestation_mandat_id_prestation_id_key|mandat_membre_mandat_id_utilisateur_id_key|P2002/.test(
      texte,
    )
  ) {
    return "Cette ligne existe déjà.";
  }
  if (/row-level security|42501|P2025|introuvable/i.test(texte)) {
    return "Modification refusée : vous ne faites pas partie de l'équipe du mandat ou n'avez pas ce droit.";
  }
  if (/check constraint|23514/i.test(texte)) {
    return "Saisie refusée par la base (valeurs incohérentes).";
  }
  return "L'enregistrement a échoué.";
}
