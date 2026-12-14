import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { EntiteCode } from "@/generated/prisma/enums";
import { permissionsDeDepart, type CodeRoleDepart } from "@/lib/authz/permissions";
import { rechercherClients } from "@/lib/clients/liste";
import { lireParametresListe } from "@/lib/clients/recherche";
import type { ContexteAcces } from "@/lib/db";
import { prismaBase } from "@/lib/db/client";
import { fermer, insererReferentiels, migrator, viderTables } from "./aide";

/** Phase 1, étape 2 : recherche des clients (SQL + RLS). */

async function preparer() {
  await viderTables();
  const { entites, roles } = await insererReferentiels();
  const creer = (email: string, role: CodeRoleDepart) =>
    migrator.utilisateur.create({
      data: {
        email,
        nom: "Test",
        prenom: email.split("@")[0] ?? "",
        roles: { create: { roleId: roles[role]!.id } },
        actif: true,
      },
    });
  const courtier = await creer("courtier@test.local", "courtier");
  const fiduciaire = await creer("fiduciaire@test.local", "fiduciaire");
  const admin = await creer("admin@test.local", "administrateur");

  const muller = await migrator.client.create({
    data: {
      numeroGroupe: "Z-000001",
      type: "personne",
      nom: "Jérôme Müller",
      prenom: "Jérôme",
      nomFamille: "Müller",
      email: "jerome.muller@exemple.test",
      localite: "Genève",
      statut: "actif",
      entites: { create: [{ entiteId: entites.courtage.id, statut: "actif" }] },
      affectations: {
        create: [
          {
            utilisateurId: courtier.id,
            entiteId: entites.courtage.id,
            role: "conseiller_principal",
          },
        ],
      },
    },
  });
  const boulangerie = await migrator.client.create({
    data: {
      numeroGroupe: "Z-000002",
      type: "societe",
      nom: "Boulangerie Fictive SA",
      raisonSociale: "Boulangerie Fictive SA",
      ide: "CHE-123.456.788",
      email: "info@boulangerie-fictive.test",
      localite: "Lausanne",
      statut: "actif",
      entites: {
        create: [
          { entiteId: entites.courtage.id, statut: "actif" },
          { entiteId: entites.fiduciaire.id, statut: "souhaite" },
        ],
      },
      affectations: {
        create: [
          {
            utilisateurId: fiduciaire.id,
            entiteId: entites.fiduciaire.id,
            role: "conseiller_principal",
          },
        ],
      },
    },
  });
  const efface = await migrator.client.create({
    data: { numeroGroupe: "Z-000003", type: "personne", nom: "Client Effacé", statut: "efface" },
  });
  // 30 clients de remplissage pour la pagination.
  for (let i = 0; i < 30; i++) {
    await migrator.client.create({
      data: {
        numeroGroupe: `Z-${String(100 + i).padStart(6, "0")}`,
        type: "personne",
        nom: `Remplissage ${String(i).padStart(2, "0")}`,
        statut: "prospect",
      },
    });
  }
  const ctx = (u: { id: string }, role: CodeRoleDepart, codes: EntiteCode[]): ContexteAcces => ({
    type: "utilisateur",
    utilisateurId: u.id,
    roles: [role],
    entites: codes,
    permissions: permissionsDeDepart(role),
  });
  return {
    entites,
    clients: { muller, boulangerie, efface },
    utilisateurs: { courtier, fiduciaire, admin },
    ctxCourtier: ctx(courtier, "courtier", ["courtage"]),
    ctxFiduciaire: ctx(fiduciaire, "fiduciaire", ["fiduciaire"]),
    ctxAdmin: ctx(admin, "administrateur", []),
  };
}

const params = (brut: Record<string, string>) => lireParametresListe(brut);

describe("recherche des clients", () => {
  let jeu: Awaited<ReturnType<typeof preparer>>;
  beforeAll(async () => {
    jeu = await preparer();
  });
  afterAll(async () => {
    await prismaBase.$disconnect();
    await fermer();
  });

  it("liste tout sauf les clients effacés, 25 par page, triés par nom", async () => {
    const r = await rechercherClients(jeu.ctxCourtier, params({}));
    expect(r.total).toBe(32);
    expect(r.pages).toBe(2);
    expect(r.lignes).toHaveLength(25);
    expect(r.lignes[0]?.nom).toBe("Boulangerie Fictive SA");
    const p2 = await rechercherClients(jeu.ctxCourtier, params({ page: "2" }));
    expect(p2.lignes).toHaveLength(7);
    expect(p2.lignes.map((l) => l.id)).not.toContain(jeu.clients.efface.id);
  });

  it("tolère les accents et une faute de frappe sur le nom", async () => {
    for (const q of ["muller", "Jerome Muler", "boulangerie fictiv", "Genève", "geneve"]) {
      const r = await rechercherClients(jeu.ctxCourtier, params({ q }));
      expect(r.total, q).toBeGreaterThanOrEqual(1);
      expect(r.lignes[0]?.nom, q).toBe(
        q.toLowerCase().startsWith("boul") ? "Boulangerie Fictive SA" : "Jérôme Müller",
      );
    }
  });

  it("retrouve un client par numéro groupe, IDE et e-mail", async () => {
    expect(
      (await rechercherClients(jeu.ctxCourtier, params({ q: "2" }))).lignes.map((l) => l.id),
    ).toEqual([jeu.clients.boulangerie.id]);
    expect(
      (await rechercherClients(jeu.ctxCourtier, params({ q: "che 123 456 788" }))).lignes.map(
        (l) => l.id,
      ),
    ).toEqual([jeu.clients.boulangerie.id]);
    expect(
      (await rechercherClients(jeu.ctxCourtier, params({ q: "jerome.muller@" }))).lignes.map(
        (l) => l.id,
      ),
    ).toEqual([jeu.clients.muller.id]);
    expect(
      (await rechercherClients(jeu.ctxCourtier, params({ q: "inconnu@nulle-part.test" }))).total,
    ).toBe(0);
  });

  it("filtre par entité, par conseiller et par statut", async () => {
    const fidu = await rechercherClients(jeu.ctxCourtier, params({ entite: "fiduciaire" }));
    expect(fidu.lignes.map((l) => l.id)).toEqual([jeu.clients.boulangerie.id]);
    const parCourtier = await rechercherClients(
      jeu.ctxCourtier,
      params({ conseiller: jeu.utilisateurs.courtier.id }),
    );
    expect(parCourtier.lignes.map((l) => l.id)).toEqual([jeu.clients.muller.id]);
    const effaces = await rechercherClients(jeu.ctxCourtier, params({ statut: "efface" }));
    expect(effaces.lignes.map((l) => l.id)).toEqual([jeu.clients.efface.id]);
  });

  it("renvoie les entités de chaque ligne, et seulement les conseillers visibles (RLS)", async () => {
    const r = await rechercherClients(jeu.ctxCourtier, params({ q: "boulangerie" }));
    const ligne = r.lignes[0];
    expect(ligne?.entites).toEqual(
      expect.arrayContaining([
        { code: "courtage", statut: "actif" },
        { code: "fiduciaire", statut: "souhaite" },
      ]),
    );
    // Le conseiller principal est fiduciaire : invisible pour un courtier, visible pour la fiduciaire.
    expect(ligne?.conseillers).toEqual([]);
    const vuParFiduciaire = await rechercherClients(
      jeu.ctxFiduciaire,
      params({ q: "boulangerie" }),
    );
    expect(vuParFiduciaire.lignes[0]?.conseillers).toEqual([
      {
        id: jeu.utilisateurs.fiduciaire.id,
        prenom: "fiduciaire",
        nom: "Test",
        entite: "fiduciaire",
      },
    ]);
  });

  it("calcule le potentiel groupe de chaque ligne et filtre les potentiels élevés (phase 3)", async () => {
    // Un client complet : tous les services pertinents d'une SA sont actifs.
    const { entites } = jeu;
    const complet = await migrator.client.create({
      data: {
        numeroGroupe: "Z-000500",
        type: "societe",
        formeJuridique: "sa",
        nom: "Groupe Complet SA",
        statut: "actif",
        entites: {
          create: [
            {
              entiteId: entites.courtage.id,
              statut: "actif",
              services: ["assurances_choses", "assurances_personnes", "prevoyance_lpp"],
            },
            {
              entiteId: entites.fiduciaire.id,
              statut: "actif",
              services: ["comptabilite", "fiscalite", "salaires", "revision", "conseil"],
            },
            {
              entiteId: entites.informatique.id,
              statut: "actif",
              services: ["infogerance", "materiel", "cloud_m365", "securite"],
            },
          ],
        },
      },
    });
    try {
      const tous = await rechercherClients(jeu.ctxCourtier, params({ q: "Groupe Complet" }));
      expect(tous.lignes.map((l) => l.potentiel)).toEqual([
        { detenus: 12, pertinents: 12, niveau: "faible" },
      ]);
      const muller = await rechercherClients(jeu.ctxCourtier, params({ q: "Müller" }));
      expect(muller.lignes[0]?.potentiel).toEqual({ detenus: 0, pertinents: 6, niveau: "eleve" });

      const eleves = await rechercherClients(jeu.ctxCourtier, params({ potentiel: "eleve" }));
      expect(eleves.total).toBe(32);
      expect(eleves.pages).toBe(2);
      expect(eleves.lignes).toHaveLength(25);
      expect(eleves.lignes.every((l) => l.potentiel.niveau === "eleve")).toBe(true);
      expect(eleves.lignes.map((l) => l.id)).not.toContain(complet.id);
      const page2 = await rechercherClients(
        jeu.ctxCourtier,
        params({ potentiel: "eleve", page: "2" }),
      );
      expect(page2.lignes).toHaveLength(7);
      // Combiné avec un autre filtre.
      const fidu = await rechercherClients(
        jeu.ctxCourtier,
        params({ potentiel: "eleve", entite: "fiduciaire" }),
      );
      expect(fidu.lignes.map((l) => l.id)).toEqual([jeu.clients.boulangerie.id]);
    } finally {
      await migrator.clientEntite.deleteMany({ where: { clientId: complet.id } });
      await migrator.client.delete({ where: { id: complet.id } });
    }
  });

  it("un numéro de page hors limite renvoie une page vide, pas une erreur", async () => {
    const r = await rechercherClients(jeu.ctxCourtier, params({ page: "50" }));
    expect(r.lignes).toEqual([]);
    expect(r.total).toBe(0);
  });
});
