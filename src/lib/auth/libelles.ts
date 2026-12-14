import type { EntiteCode } from "@/generated/prisma/enums";

/**
 * Libellés français et classes de couleur des entités. Les libellés des rôles
 * sont en base (`role.libelle`) depuis l'étape 0.2 du lot 0.
 */
export const ENTITES_UI: Readonly<
  Record<
    EntiteCode,
    {
      libelle: string;
      description: string;
      couleurFond: string;
      couleurTexte: string;
      couleurBordure: string;
    }
  >
> = {
  courtage: {
    libelle: "Courtage",
    description: "Assurances : polices, sinistres, commissions",
    couleurFond: "bg-courtage",
    couleurTexte: "text-courtage",
    couleurBordure: "border-courtage",
  },
  fiduciaire: {
    libelle: "Fiduciaire",
    description: "Comptabilité, salaires, débiteurs",
    couleurFond: "bg-fiduciaire",
    couleurTexte: "text-fiduciaire",
    couleurBordure: "border-fiduciaire",
  },
  informatique: {
    libelle: "Informatique",
    description: "Netzys : contrats, licences, tickets",
    couleurFond: "bg-informatique",
    couleurTexte: "text-informatique",
    couleurBordure: "border-informatique",
  },
};

export const ORDRE_ENTITES: readonly EntiteCode[] = ["courtage", "fiduciaire", "informatique"];
