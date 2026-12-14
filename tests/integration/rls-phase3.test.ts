import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { EntiteCode } from "@/generated/prisma/enums";
import type { CodeRoleDepart } from "@/lib/authz/permissions";
import { permissionsEffectives } from "@/lib/authz/decider";
import { dbPour, type ContexteAcces } from "@/lib/db";
import { fermer, insererReferentiels, migrator, viderTables } from "./aide";

/**
 * Phase 3, étape 1 : cloisonnement des événements métier, règles,
 * déclenchements et opportunités, appliqué par la base.
 * - règles : référentiel groupe, lecture pour tous, écriture avec regle.gerer ;
 * - événements : entité source, puis entité cible une fois une règle déclenchée ;
 * - déclenchements : écrits par le moteur (acteur systeme) seulement ;
 * - opportunités : entité cible ; le recommandeur d'une autre entité lit et crée, ne modifie pas.
 */

function ctx(u: { id: string }, role: CodeRoleDepart, entites: EntiteCode[]): ContexteAcces {
  return {
    type: "utilisateur",
    utilisateurId: u.id,
    roles: [role],
    entites,
    permissions: permissionsEffectives({ actif: true, role, entites }),
  };
}

const systeme: ContexteAcces = { type: "systeme", libelle: "moteur-regles" };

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
  const informaticien = await creer("informaticien@test.local", "informaticien");
  const direction = await creer("direction@test.local", "direction");
  const admin = await creer("admin@test.local", "administrateur");

  const client = await migrator.client.create({
    data: {
      numeroGroupe: "Z-000001",
      type: "societe",
      nom: "Menuiserie Fictive Sàrl",
      raisonSociale: "Menuiserie Fictive Sàrl",
      statut: "actif",
      entites: {
        create: [
          {
            entiteId: entites.fiduciaire.id,
            statut: "actif",
            services: ["comptabilite", "salaires"],
          },
          { entiteId: entites.courtage.id, statut: "actif", services: ["assurances_choses"] },
        ],
      },
    },
  });
  const regle = await migrator.regle.create({
    data: {
      code: "premier_salarie_assurances",
      libelle: "Premier salarié",
      description: "test",
      typeEvenement: "salarie_entree",
      entiteSourceId: entites.fiduciaire.id,
      entiteCibleId: entites.courtage.id,
      action: "opportunite",
      parametres: { service: "assurances_personnes" },
    },
  });
  const evenementAbacus = await migrator.evenementMetier.create({
    data: {
      type: "salarie_entree",
      clientId: client.id,
      entiteSourceId: entites.fiduciaire.id,
      source: "abacus",
      cleExterne: "abacus:1",
      donnees: { nom: "Anna Exemple", dateEntree: "2026-02-01", nombreSalariesApres: 1 },
      survenuLe: new Date("2026-02-01T00:00:00Z"),
    },
  });
  return {
    entites,
    client,
    regle,
    evenementAbacus,
    utilisateurs: { courtier, fiduciaire, informaticien, direction, admin },
    ctxCourtier: ctx(courtier, "courtier", ["courtage"]),
    ctxFiduciaire: ctx(fiduciaire, "fiduciaire", ["fiduciaire"]),
    ctxInformaticien: ctx(informaticien, "informaticien", ["informatique"]),
    ctxDirection: ctx(direction, "direction", ["courtage", "fiduciaire", "informatique"]),
    ctxAdmin: ctx(admin, "administrateur", []),
  };
}

type Jeu = Awaited<ReturnType<typeof preparer>>;
let jeu: Jeu;
beforeAll(async () => {
  jeu = await preparer();
});
afterAll(fermer);

describe("règles", () => {
  it("tout collaborateur lit les règles, même l'administrateur", async () => {
    expect(await dbPour(jeu.ctxCourtier).regle.count()).toBe(1);
    expect(await dbPour(jeu.ctxAdmin).regle.count()).toBe(1);
  });

  it("seul un détenteur de regle.gerer change un seuil ou désactive une règle", async () => {
    await expect(
      dbPour(jeu.ctxCourtier).regle.update({
        where: { id: jeu.regle.id },
        data: { active: false },
      }),
    ).rejects.toThrow();
    await dbPour(jeu.ctxDirection).regle.update({
      where: { id: jeu.regle.id },
      data: {
        parametres: { service: "assurances_personnes", seuil: 1 },
        modifieeParId: jeu.utilisateurs.direction.id,
      },
    });
    const apres = await migrator.regle.findUniqueOrThrow({ where: { id: jeu.regle.id } });
    expect(apres.active).toBe(true);
    expect(apres.parametres).toEqual({ service: "assurances_personnes", seuil: 1 });
  });

  it("la base refuse un code de règle mal formé", async () => {
    await expect(
      dbPour(jeu.ctxDirection).regle.create({
        data: {
          code: "Code Invalide",
          libelle: "x",
          description: "x",
          typeEvenement: "salarie_sortie",
          entiteSourceId: jeu.entites.fiduciaire.id,
          entiteCibleId: jeu.entites.courtage.id,
          action: "tache",
          parametres: {},
        },
      }),
    ).rejects.toThrow();
  });
});

describe("événements métier", () => {
  it("l'entité source voit l'événement ; l'entité cible pas encore ; l'administrateur seulement avec nLPD", async () => {
    expect(await dbPour(jeu.ctxFiduciaire).evenementMetier.count()).toBe(1);
    expect(await dbPour(jeu.ctxCourtier).evenementMetier.count()).toBe(0);
    expect(await dbPour(jeu.ctxInformaticien).evenementMetier.count()).toBe(0);
    expect(await dbPour(jeu.ctxDirection).evenementMetier.count()).toBe(1);
    // Comme en phase 1 : l'administrateur ne lit les données d'un client que pour l'export nLPD (Q18).
    expect(await dbPour(jeu.ctxAdmin).evenementMetier.count()).toBe(1);
    const adminSansNlpd = { ...jeu.ctxAdmin, permissions: ["utilisateur.gerer"] } as ContexteAcces;
    expect(await dbPour(adminSansNlpd).evenementMetier.count()).toBe(0);
  });

  it("un fiduciaire saisit un événement de sa propre entité, pas d'une autre, et jamais comme « abacus »", async () => {
    const db = dbPour(jeu.ctxFiduciaire);
    const saisi = await db.evenementMetier.create({
      data: {
        type: "actif_immobilise",
        clientId: jeu.client.id,
        entiteSourceId: jeu.entites.fiduciaire.id,
        source: "saisie",
        cleExterne: "saisie:1",
        donnees: { libelle: "Machine", valeur: 12000, dateAcquisition: "2026-03-01" },
        survenuLe: new Date("2026-03-01T00:00:00Z"),
        saisiParId: jeu.utilisateurs.fiduciaire.id,
      },
    });
    expect(saisi.statutTraitement).toBe("a_traiter");
    await expect(
      db.evenementMetier.create({
        data: {
          type: "sinistre_annonce",
          clientId: jeu.client.id,
          entiteSourceId: jeu.entites.courtage.id,
          source: "saisie",
          cleExterne: "saisie:2",
          donnees: {},
          survenuLe: new Date(),
        },
      }),
    ).rejects.toThrow();
    await expect(
      db.evenementMetier.create({
        data: {
          type: "salarie_sortie",
          clientId: jeu.client.id,
          entiteSourceId: jeu.entites.fiduciaire.id,
          source: "abacus",
          cleExterne: "abacus:forge",
          donnees: {},
          survenuLe: new Date(),
        },
      }),
    ).rejects.toThrow();
  });

  it("un collaborateur ne modifie pas le statut de traitement ; le moteur (systeme) oui", async () => {
    await expect(
      dbPour(jeu.ctxFiduciaire).evenementMetier.update({
        where: { id: jeu.evenementAbacus.id },
        data: { statutTraitement: "traite" },
      }),
    ).rejects.toThrow();
    await dbPour(systeme).evenementMetier.update({
      where: { id: jeu.evenementAbacus.id },
      data: { statutTraitement: "traite", traiteLe: new Date() },
    });
  });

  it("la même clé externe ne s'enregistre pas deux fois pour une source", async () => {
    await expect(
      dbPour(systeme).evenementMetier.create({
        data: {
          type: "salarie_entree",
          clientId: jeu.client.id,
          entiteSourceId: jeu.entites.fiduciaire.id,
          source: "abacus",
          cleExterne: "abacus:1",
          donnees: {},
          survenuLe: new Date(),
        },
      }),
    ).rejects.toThrow();
  });
});

describe("déclenchements et visibilité croisée", () => {
  it("seul le moteur écrit un déclenchement ; la base exige un résultat quand il est « créé »", async () => {
    await expect(
      dbPour(jeu.ctxFiduciaire).declenchementRegle.create({
        data: {
          regleId: jeu.regle.id,
          evenementId: jeu.evenementAbacus.id,
          clientId: jeu.client.id,
          entiteCibleId: jeu.entites.courtage.id,
          statut: "ignore_condition",
        },
      }),
    ).rejects.toThrow();
    await expect(
      dbPour(systeme).declenchementRegle.create({
        data: {
          regleId: jeu.regle.id,
          evenementId: jeu.evenementAbacus.id,
          clientId: jeu.client.id,
          entiteCibleId: jeu.entites.courtage.id,
          statut: "cree",
        },
      }),
    ).rejects.toThrow();
  });

  it("une fois une opportunité créée pour le courtage, le courtier voit le déclenchement et l'événement", async () => {
    const db = dbPour(systeme);
    const opportunite = await db.opportunite.create({
      data: {
        clientId: jeu.client.id,
        entiteId: jeu.entites.courtage.id,
        service: "assurances_personnes",
        titre: "LAA",
        origine: "regle",
        responsableId: jeu.utilisateurs.courtier.id,
      },
    });
    const declenchement = await db.declenchementRegle.create({
      data: {
        regleId: jeu.regle.id,
        evenementId: jeu.evenementAbacus.id,
        clientId: jeu.client.id,
        entiteCibleId: jeu.entites.courtage.id,
        statut: "cree",
        resultatType: "opportunite",
        resultatId: opportunite.id,
      },
    });
    await db.opportunite.update({
      where: { id: opportunite.id },
      data: { declenchementId: declenchement.id },
    });

    expect(await dbPour(jeu.ctxCourtier).evenementMetier.count()).toBe(1);
    expect(await dbPour(jeu.ctxCourtier).declenchementRegle.count()).toBe(1);
    // L'entité source voit aussi ce que son événement a déclenché.
    expect(await dbPour(jeu.ctxFiduciaire).declenchementRegle.count()).toBe(1);
    // Une entité tierce ne voit ni l'un ni l'autre.
    expect(await dbPour(jeu.ctxInformaticien).evenementMetier.count()).toBe(0);
    expect(await dbPour(jeu.ctxInformaticien).declenchementRegle.count()).toBe(0);
    // Le fiduciaire ne voit pas l'opportunité du courtage.
    expect(await dbPour(jeu.ctxFiduciaire).opportunite.count()).toBe(0);
    expect(await dbPour(jeu.ctxCourtier).opportunite.count()).toBe(1);
  });
});

describe("opportunités", () => {
  it("un courtier crée et fait avancer une opportunité de son entité ; une perte exige un motif", async () => {
    const db = dbPour(jeu.ctxCourtier);
    const o = await db.opportunite.create({
      data: {
        clientId: jeu.client.id,
        entiteId: jeu.entites.courtage.id,
        service: "assurances_choses",
        titre: "Assurer la machine",
        origine: "manuelle",
        responsableId: jeu.utilisateurs.courtier.id,
        montantEstime: 1250.5,
      },
    });
    await db.opportunite.update({ where: { id: o.id }, data: { statut: "proposee" } });
    await expect(
      db.opportunite.update({ where: { id: o.id }, data: { statut: "perdue" } }),
    ).rejects.toThrow();
    await db.opportunite.update({
      where: { id: o.id },
      data: { statut: "perdue", motifPerte: "Déjà assuré ailleurs" },
    });
  });

  it("un fiduciaire recommande une opportunité au courtage, la lit, mais ne la modifie pas", async () => {
    const dbFidu = dbPour(jeu.ctxFiduciaire);
    const o = await dbFidu.opportunite.create({
      data: {
        clientId: jeu.client.id,
        entiteId: jeu.entites.courtage.id,
        service: "prevoyance_lpp",
        titre: "Revoir la LPP",
        origine: "recommandation",
        recommandeParId: jeu.utilisateurs.fiduciaire.id,
        responsableId: jeu.utilisateurs.courtier.id,
      },
    });
    expect(await dbFidu.opportunite.count({ where: { id: o.id } })).toBe(1);
    await expect(
      dbFidu.opportunite.update({ where: { id: o.id }, data: { statut: "signee" } }),
    ).rejects.toThrow();
    await dbPour(jeu.ctxCourtier).opportunite.update({
      where: { id: o.id },
      data: { statut: "proposee" },
    });
    // Sans se déclarer recommandeur, impossible de créer pour une autre entité.
    await expect(
      dbFidu.opportunite.create({
        data: {
          clientId: jeu.client.id,
          entiteId: jeu.entites.courtage.id,
          service: "hypotheques",
          titre: "Intrusion",
          origine: "manuelle",
          responsableId: jeu.utilisateurs.courtier.id,
        },
      }),
    ).rejects.toThrow();
  });

  it("le journal d'audit trace les créations avec l'acteur du contexte", async () => {
    const lignes = await migrator.journalAudit.findMany({
      where: { ressource: "opportunite", action: "creation" },
      select: { acteurType: true, acteurLibelle: true, utilisateurId: true },
    });
    expect(lignes.length).toBeGreaterThanOrEqual(3);
    expect(
      lignes.some((l) => l.acteurType === "systeme" && l.acteurLibelle === "moteur-regles"),
    ).toBe(true);
    expect(lignes.some((l) => l.utilisateurId === jeu.utilisateurs.courtier.id)).toBe(true);
  });
});

describe("responsable par défaut d'une entité", () => {
  it("l'administrateur le règle, un courtier non", async () => {
    await dbPour(jeu.ctxAdmin).entite.update({
      where: { id: jeu.entites.courtage.id },
      data: { responsableDefautId: jeu.utilisateurs.courtier.id },
    });
    await expect(
      dbPour(jeu.ctxCourtier).entite.update({
        where: { id: jeu.entites.courtage.id },
        data: { responsableDefautId: null },
      }),
    ).rejects.toThrow();
    const e = await migrator.entite.findUniqueOrThrow({ where: { id: jeu.entites.courtage.id } });
    expect(e.responsableDefautId).toBe(jeu.utilisateurs.courtier.id);
  });
});
