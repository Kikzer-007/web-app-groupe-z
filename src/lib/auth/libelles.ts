import type { EntiteCode, RoleCode } from "@/generated/prisma/enums";

/** Libellés français des rôles et des entités, et classes de couleur par entité. */
export const LIBELLES_ROLES: Readonly<Record<RoleCode, string>> = {
  courtier: "Courtier",
  fiduciaire: "Fiduciaire",
  informaticien: "Informaticien Netzys",
  back_office: "Back-office",
  direction: "Direction",
  administrateur: "Administrateur",
};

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
