import type { EtatConsentement } from "@/lib/consentements/regles";
import { LIBELLES_A_COMPLETER, type InfoACompleter } from "@/lib/mandats/portefeuille";

/** Bandeau « Prochaine étape » de la fiche client (refonte UX). */
export type ProchaineEtape = {
  titre: string;
  detail: string;
  /** `principale` : bouton plein (anthracite) au lieu du contour. */
  action: { libelle: string; href: string; principale?: boolean } | null;
};

export type SituationClient = {
  clientId: string;
  type: "societe" | "personne";
  consentement: EtatConsentement;
  peutGererConsentements: boolean;
  /** Mandat fiduciaire en cours et ce qui lui manque (null : pas de mandat ou pas le droit). */
  mandat: { id: string; numero: string; manque: InfoACompleter[] } | null;
  nbContacts: number;
  peutGererContacts: boolean;
};

/**
 * La première chose à faire sur la fiche, par ordre d'importance : le
 * consentement (nLPD), puis le mandat à compléter, puis un contact pour une
 * société. Rien à faire : null (pas de bandeau).
 */
export function prochaineEtape(s: SituationClient): ProchaineEtape | null {
  const consentements = `/clients/${s.clientId}?onglet=consentements`;
  const c = s.consentement;
  if (c.statut === "aucun" || c.statut === "a_signer") {
    return {
      titre:
        c.statut === "aucun"
          ? "Faire signer le consentement"
          : "Consentement en attente de signature",
      detail: "Le client doit accepter le traitement de ses données (nLPD).",
      action: s.peutGererConsentements
        ? { libelle: "Ouvrir les consentements", href: consentements }
        : null,
    };
  }
  if (c.statut === "signe" && c.aRenouveler) {
    return {
      titre: "Faire renouveler le consentement",
      detail: "Le client a signé une ancienne version du texte.",
      action: s.peutGererConsentements
        ? { libelle: "Ouvrir les consentements", href: consentements }
        : null,
    };
  }
  if (s.mandat && s.mandat.manque.length > 0) {
    const liste = s.mandat.manque.map((m) => LIBELLES_A_COMPLETER[m]).join(", ");
    return {
      titre: `Compléter le mandat ${s.mandat.numero}`,
      detail: `Il manque : ${liste}.`,
      action: { libelle: "Compléter", href: `/mandats/${s.mandat.id}` },
    };
  }
  if (s.type === "societe" && s.nbContacts === 0 && s.peutGererContacts) {
    return {
      titre: "Ajouter un contact",
      detail: "Indiquez qui appeler chez ce client (comptabilité, salaires, direction…).",
      // `ajouter=contact` ouvre directement la fenêtre « Nouveau contact ».
      action: {
        libelle: "Ajouter un contact",
        href: `/clients/${s.clientId}?onglet=apercu&ajouter=contact#contacts`,
        principale: true,
      },
    };
  }
  return null;
}
