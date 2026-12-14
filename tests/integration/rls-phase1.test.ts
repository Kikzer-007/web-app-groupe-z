import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { EntiteCode } from "@/generated/prisma/enums";
import type { CodeRoleDepart } from "@/lib/authz/permissions";
import { permissionsEffectives } from "@/lib/authz/decider";
import type { Permission } from "@/lib/authz/permissions";
import { dbPour, transactionPour, type ContexteAcces } from "@/lib/db";
import { fermer, insererReferentiels, migrator, viderTables } from "./aide";

/**
 * Phase 1 : cloisonnement des nouvelles tables, appliqué par la base.
 * - données groupe (client, entités servies, liens, consentements) : tous les rôles métier ;
 * - données d'entité (activités, tâches, documents) : seulement l'entité concernée ;
 * - documents sensibles : permission dédiée exigée, posée dans app.permissions ;
 * - administrateur : rien, sauf s'il détient nlpd.exporter (Q18).
 */

type Jeu = Awaited<ReturnType<typeof preparer>>;

function ctx(
  u: { id: string },
  role: CodeRoleDepart,
  entites: EntiteCode[],
  supplementaires: Permission[] = [],
): ContexteAcces {
  return {
    type: "utilisateur",
    utilisateurId: u.id,
    roles: [role],
    entites,
    permissions: permissionsEffectives({
      actif: true,
      role,
      entites,
      permissionsSupplementaires: supplementaires,
    }),
  };
}

async function preparer() {
  await viderTables();
  const { entites, roles } = await insererReferentiels();
  const creer = (email: string, role: keyof typeof roles) =>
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
  const fiduciaire2 = await creer("fiduciaire2@test.local", "fiduciaire");
  const direction = await creer("direction@test.local", "direction");
  const admin = await creer("admin@test.local", "administrateur");

  const client = await migrator.client.create({
    data: {
      numeroGroupe: "Z-000001",
      type: "societe",
      nom: "Boulangerie Fictive SA",
      raisonSociale: "Boulangerie Fictive SA",
      ide: "CHE-105.805.649",
      email: "info@boulangerie-fictive.test",
      entites: {
        create: [
          { entiteId: entites.courtage.id, statut: "actif", services: ["assurances_choses"] },
          {
            entiteId: entites.fiduciaire.id,
            statut: "actif",
            services: ["comptabilite", "salaires"],
          },
        ],
      },
    },
  });
  const autre = await migrator.client.create({
    data: {
      numeroGroupe: "Z-000002",
      type: "personne",
      nom: "Anne Fictive",
      prenom: "Anne",
      nomFamille: "Fictive",
    },
  });
  await migrator.clientLien.create({
    data: { clientSourceId: autre.id, clientCibleId: client.id, type: "dirigeant" },
  });

  const doc = (
    nom: string,
    entiteId: string | null,
    categorie: "comptable" | "salaire" | "police",
    sensibilite: "normale" | "salaire",
  ) =>
    migrator.document.create({
      data: {
        clientId: client.id,
        entiteId,
        nom,
        categorie,
        sensibilite,
        mimeType: "application/pdf",
        taille: 1000,
        sha256: nom.padEnd(64, "0"),
        cleStockage: `test/${nom}`,
        deposeParId: fiduciaire.id,
      },
    });
  const docBilan = await doc("bilan.pdf", entites.fiduciaire.id, "comptable", "normale");
  const docSalaire = await doc("salaires.pdf", entites.fiduciaire.id, "salaire", "salaire");
  const docPolice = await doc("police.pdf", entites.courtage.id, "police", "normale");
  const docGroupe = await doc("groupe.pdf", null, "police", "normale");

  await migrator.activite.createMany({
    data: [
      {
        clientId: client.id,
        entiteId: entites.fiduciaire.id,
        type: "note",
        titre: "Note fiduciaire",
        date: new Date(),
        auteurId: fiduciaire.id,
      },
      {
        clientId: client.id,
        entiteId: entites.courtage.id,
        type: "appel",
        titre: "Appel courtage",
        date: new Date(),
        auteurId: courtier.id,
      },
      {
        clientId: client.id,
        entiteId: null,
        type: "note",
        titre: "Note groupe",
        date: new Date(),
        auteurId: courtier.id,
      },
    ],
  });
  await migrator.tache.createMany({
    data: [
      {
        clientId: client.id,
        entiteId: entites.fiduciaire.id,
        titre: "Clôture",
        responsableId: fiduciaire.id,
        creeParId: fiduciaire.id,
      },
      {
        clientId: null,
        entiteId: null,
        titre: "Perso courtier",
        responsableId: courtier.id,
        creeParId: courtier.id,
      },
    ],
  });

  return {
    entites,
    client,
    autre,
    docs: { docBilan, docSalaire, docPolice, docGroupe },
    utilisateurs: { courtier, fiduciaire, fiduciaire2, direction, admin },
    ctxCourtier: ctx(courtier, "courtier", ["courtage"]),
    ctxFiduciaire: ctx(fiduciaire, "fiduciaire", ["fiduciaire"]),
    ctxFiduciaireSansSalaire: {
      ...ctx(fiduciaire2, "fiduciaire", ["fiduciaire"]),
      permissions: permissionsEffectives({
        actif: true,
        role: "fiduciaire",
        entites: ["fiduciaire"],
      }).filter((p) => p !== "sensibilite.salaire.lire"),
    } as ContexteAcces,
    ctxDirection: ctx(direction, "direction", ["courtage", "fiduciaire", "informatique"]),
    ctxDirectionAvecSalaire: ctx(
      direction,
      "direction",
      ["courtage", "fiduciaire", "informatique"],
      ["sensibilite.salaire.lire"],
    ),
    ctxAdmin: ctx(admin, "administrateur", []),
  };
}

let jeu: Jeu;
beforeAll(async () => {
  jeu = await preparer();
});
afterAll(fermer);

describe("données groupe", () => {
  it("un courtier lit la fiche, ses entités servies et ses liens, même pour la fiduciaire", async () => {
    const db = dbPour(jeu.ctxCourtier);
    const client = await db.client.findUnique({
      where: { id: jeu.client.id },
      include: { entites: true, liensCible: true },
    });
    expect(client?.ide).toBe("CHE-105.805.649");
    expect(client?.entites.map((e) => e.entiteId).sort()).toEqual(
      [jeu.entites.courtage.id, jeu.entites.fiduciaire.id].sort(),
    );
    expect(client?.liensCible).toHaveLength(1);
  });

  it("l'administrateur ne voit aucun client sans nlpd, et tout avec", async () => {
    expect(await dbPour(jeu.ctxAdmin).client.count()).toBe(2);
    const sansNlpd: ContexteAcces = {
      ...jeu.ctxAdmin,
      permissions: ["utilisateur.gerer"],
    } as ContexteAcces;
    expect(await dbPour(sansNlpd).client.count()).toBe(0);
    expect(await dbPour(jeu.ctxAdmin).document.count()).toBe(4);
  });

  it("l'administrateur ne peut pas créer de client", async () => {
    await expect(
      dbPour(jeu.ctxAdmin).client.create({
        data: { numeroGroupe: "Z-000099", type: "personne", nom: "X" },
      }),
    ).rejects.toThrow();
  });
});

describe("données d'entité", () => {
  it("activités : chacun voit celles de son entité et celles du groupe", async () => {
    const courtage = await dbPour(jeu.ctxCourtier).activite.findMany({ select: { titre: true } });
    expect(courtage.map((a) => a.titre).sort()).toEqual(["Appel courtage", "Note groupe"]);
    const fidu = await dbPour(jeu.ctxFiduciaire).activite.findMany({ select: { titre: true } });
    expect(fidu.map((a) => a.titre).sort()).toEqual(["Note fiduciaire", "Note groupe"]);
    expect(await dbPour(jeu.ctxDirection).activite.count()).toBe(3);
  });

  it("un courtier ne peut pas écrire une activité fiduciaire", async () => {
    await expect(
      dbPour(jeu.ctxCourtier).activite.create({
        data: {
          clientId: jeu.client.id,
          entiteId: jeu.entites.fiduciaire.id,
          type: "note",
          titre: "Intrusion",
          date: new Date(),
          auteurId: jeu.utilisateurs.courtier.id,
        },
      }),
    ).rejects.toThrow();
    expect(await migrator.activite.count({ where: { titre: "Intrusion" } })).toBe(0);
  });

  it("tâches : la tâche fiduciaire est invisible au courtier, la tâche personnelle n'appartient qu'à son auteur", async () => {
    const courtier = await dbPour(jeu.ctxCourtier).tache.findMany({ select: { titre: true } });
    expect(courtier.map((t) => t.titre)).toEqual(["Perso courtier"]);
    const fidu = await dbPour(jeu.ctxFiduciaire).tache.findMany({ select: { titre: true } });
    expect(fidu.map((t) => t.titre)).toEqual(["Clôture"]);
  });
});

describe("documents et sensibilité (recette : un document salaire n'est visible qu'avec la permission dédiée)", () => {
  const noms = async (c: ContexteAcces) =>
    (await dbPour(c).document.findMany({ select: { nom: true } })).map((d) => d.nom).sort();

  it("la fiduciaire avec sensibilite.salaire.lire voit bilan, salaires et le document groupe", async () => {
    expect(await noms(jeu.ctxFiduciaire)).toEqual(["bilan.pdf", "groupe.pdf", "salaires.pdf"]);
  });
  it("une fiduciaire sans la permission salaire ne voit pas salaires.pdf", async () => {
    expect(await noms(jeu.ctxFiduciaireSansSalaire)).toEqual(["bilan.pdf", "groupe.pdf"]);
  });
  it("le courtier ne voit ni les documents fiduciaires ni le document salaire", async () => {
    expect(await noms(jeu.ctxCourtier)).toEqual(["groupe.pdf", "police.pdf"]);
    expect(
      await dbPour(jeu.ctxCourtier).document.findUnique({ where: { id: jeu.docs.docSalaire.id } }),
    ).toBeNull();
  });
  it("la direction voit toutes les entités mais pas le salaire sans permission individuelle", async () => {
    expect(await noms(jeu.ctxDirection)).toEqual(["bilan.pdf", "groupe.pdf", "police.pdf"]);
    expect(await noms(jeu.ctxDirectionAvecSalaire)).toEqual([
      "bilan.pdf",
      "groupe.pdf",
      "police.pdf",
      "salaires.pdf",
    ]);
  });
  it("un dépôt de document salaire est refusé sans la permission, même dans sa propre entité", async () => {
    await expect(
      dbPour(jeu.ctxFiduciaireSansSalaire).document.create({
        data: {
          clientId: jeu.client.id,
          entiteId: jeu.entites.fiduciaire.id,
          nom: "fiche-salaire.pdf",
          categorie: "salaire",
          sensibilite: "salaire",
          mimeType: "application/pdf",
          taille: 10,
          sha256: "a".repeat(64),
          cleStockage: "test/fiche-salaire",
          deposeParId: jeu.utilisateurs.fiduciaire2.id,
        },
      }),
    ).rejects.toThrow();
  });
  it("la suppression d'un document exige document.supprimer (direction oui, fiduciaire non)", async () => {
    await expect(
      dbPour(jeu.ctxFiduciaire).document.delete({ where: { id: jeu.docs.docBilan.id } }),
    ).rejects.toThrow();
    await transactionPour(jeu.ctxDirection, (tx) =>
      tx.document.delete({ where: { id: jeu.docs.docBilan.id } }),
    );
    expect(await migrator.document.count({ where: { id: jeu.docs.docBilan.id } })).toBe(0);
  });
});

describe("audit des nouvelles tables", () => {
  it("la création d'un document et d'une activité est journalisée avec le client et l'entité", async () => {
    const lignes = await migrator.journalAudit.findMany({
      where: {
        ressource: { in: ["document", "activite", "client_entite", "client_lien"] },
        action: "creation",
      },
      select: { ressource: true, clientId: true, entiteId: true },
    });
    expect(lignes.filter((l) => l.ressource === "document")).toHaveLength(4);
    expect(lignes.filter((l) => l.ressource === "activite")).toHaveLength(3);
    expect(lignes.filter((l) => l.ressource === "client_entite")).toHaveLength(2);
    expect(lignes.filter((l) => l.ressource === "client_lien")).toHaveLength(1);
    expect(lignes.every((l) => l.clientId === jeu.client.id || l.clientId === jeu.autre.id)).toBe(
      true,
    );
  });
});
