import { describe, expect, it } from "vitest";
import {
  detaillerDroits,
  ligneMatrice,
  lignesRevueAcces,
  niveauModule,
  perimetreAdmis,
  sansConnexionDepuis,
  type FicheAcces,
} from "@/lib/administration/acces";
import { droitsDeFiche } from "@/lib/authz/chargement";

/** Écrans d'administration des accès (FMS lot 0, étape 0.5). */

const role = (libelle: string, permissions: string[], actif = true) => ({
  role: {
    code: libelle.toLowerCase(),
    libelle,
    actif,
    permissions: permissions.map((permission) => ({ permission })),
    entites: [{ entite: { code: "courtage" as const } }],
  },
});

const le = new Date("2026-12-14T10:00:00Z");
const fiche: FicheAcces = {
  actif: true,
  roles: [
    role("Courtier", ["client.lire", "client.ecrire", "sensibilite.sante.lire"]),
    role("Ancien", ["regle.gerer"], false),
  ],
  permissions: [
    {
      permission: "sensibilite.fiscal.lire",
      effet: "octroi",
      motif: "Remplacement",
      createdAt: le,
      accordeePar: { prenom: "Alex", nom: "Admin" },
    },
    { permission: "sensibilite.sante.lire", effet: "restriction", motif: "Demande RH" },
  ],
  perimetres: [{ module: "clients", perimetre: "clients_attribues" }],
};

describe("detaillerDroits", () => {
  it("donne l'origine de chaque permission et son effet final", () => {
    const droits = detaillerDroits(fiche);
    const par = Object.fromEntries(droits.map((d) => [d.permission, d]));
    expect(par["client.lire"]).toMatchObject({
      effectif: true,
      origines: [{ type: "role", libelle: "Courtier" }],
    });
    expect(par["sensibilite.fiscal.lire"]).toMatchObject({
      effectif: true,
      origines: [{ type: "octroi", par: "Alex Admin", motif: "Remplacement", le }],
    });
    expect(par["sensibilite.sante.lire"]).toMatchObject({
      effectif: false,
      restriction: { motif: "Demande RH" },
    });
    // Un rôle désactivé ne compte pas.
    expect(par["regle.gerer"]).toBeUndefined();
  });

  it("signale un module désactivé et le statut de super-administrateur", () => {
    const droits = detaillerDroits({ ...fiche, superAdmin: true }, ["clients"]);
    const par = Object.fromEntries(droits.map((d) => [d.permission, d]));
    expect(par["client.lire"]).toMatchObject({ effectif: false, moduleInactif: true });
    expect(par["role.gerer"]).toMatchObject({ effectif: true, origines: [{ type: "statut" }] });
  });
});

describe("matrice des accès", () => {
  it("niveau : aucun, lecture (consulter seulement), gestion", () => {
    expect(niveauModule([], "clients")).toBe("aucun");
    expect(niveauModule(["client.lire"], "clients")).toBe("lecture");
    expect(niveauModule(["client.lire", "client.ecrire"], "clients")).toBe("gestion");
    expect(niveauModule(["acces.interne"], "acces_en_ligne")).toBe("gestion");
  });

  it("marque les modules personnalisés et le périmètre", () => {
    const droits = droitsDeFiche(fiche);
    const ligne = ligneMatrice(droits, fiche, ["clients", "donnees_sensibles", "pipeline"]);
    expect(ligne.clients).toEqual({
      niveau: "gestion",
      personnalise: true,
      perimetre: "clients_attribues",
    });
    expect(ligne.donnees_sensibles).toEqual({ niveau: "lecture", personnalise: true });
    expect(ligne.pipeline).toEqual({ niveau: "aucun", personnalise: false });
  });
});

describe("revue des accès", () => {
  const formater = (d: Date) => d.toISOString().slice(0, 10);

  it("une ligne par permission touchée, et une ligne pour un compte sans droit", () => {
    const lignes = lignesRevueAcces(
      [
        {
          email: "claire@groupe-z.test",
          prenom: "Claire",
          nom: "Courtier",
          actif: true,
          superAdmin: false,
          derniereConnexion: le,
          roles: ["Courtier"],
          entites: ["courtage"],
          perimetres: { clients: "clients_attribues" },
          droits: detaillerDroits(fiche),
        },
        {
          email: "nouveau@groupe-z.test",
          prenom: "Nadia",
          nom: "Nouvelle",
          actif: false,
          superAdmin: false,
          derniereConnexion: null,
          roles: [],
          entites: [],
          perimetres: {},
          droits: [],
        },
      ],
      formater,
    );
    expect(lignes[0]).toContain("Origine");
    const sante = lignes.find((l) => l.includes("sensibilite.sante.lire"));
    expect(sante).toContain("non");
    expect(sante).toContain("restreinte (Demande RH)");
    const lecture = lignes.find((l) => l.includes("client.lire"));
    expect(lecture).toContain("par le rôle Courtier");
    expect(lecture).toContain("Clients attribués");
    const fiscal = lignes.find((l) => l.includes("sensibilite.fiscal.lire"));
    expect(fiscal).toContain("octroi du 2026-12-14 par Alex Admin");
    const nadia = lignes.filter((l) => l[0] === "nouveau@groupe-z.test");
    expect(nadia).toHaveLength(1);
    expect(nadia[0]).toContain("jamais");
  });

  it("comptes sans connexion depuis 90 jours", () => {
    const maintenant = new Date("2026-12-15T00:00:00Z");
    expect(sansConnexionDepuis(null, maintenant)).toBe(true);
    expect(sansConnexionDepuis(new Date("2026-09-01T00:00:00Z"), maintenant)).toBe(true);
    expect(sansConnexionDepuis(new Date("2026-11-01T00:00:00Z"), maintenant)).toBe(false);
  });

  it("périmètres admis, miroir des contraintes de la base", () => {
    expect(perimetreAdmis("clients", "clients_attribues")).toBe(true);
    expect(perimetreAdmis("clients", "tout")).toBe(false);
    expect(perimetreAdmis("clients", "equipe")).toBe(false);
    expect(perimetreAdmis("administration", "tout")).toBe(true);
    expect(perimetreAdmis("pipeline", "entite")).toBe(false);
    expect(perimetreAdmis("mandats", "mandats_attribues")).toBe(true);
    expect(perimetreAdmis("clients", "mandats_attribues")).toBe(false);
  });
});
