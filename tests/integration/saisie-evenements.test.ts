import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { EntiteCode } from "@/generated/prisma/enums";
import type { CodeRoleDepart } from "@/lib/authz/permissions";
import type { UtilisateurConnecte } from "@/lib/auth/session";
import { permissionsEffectives } from "@/lib/authz/decider";
import { dbPour } from "@/lib/db";
import { prismaBase } from "@/lib/db/client";
import { CATALOGUE_REGLES } from "@/lib/regles/catalogue";
import {
  activerRegle,
  chargerEvenementsClient,
  chargerRegle,
  chargerRegles,
  modifierParametresRegle,
  resumerBilan,
  signalerEvenement,
} from "@/lib/regles/service";
import { fermer, insererReferentiels, migrator, viderTables } from "./aide";

/** Phase 3, étape 3 : signalement d'un événement depuis la fiche et administration des règles, sous RLS. */

function connecte(
  u: { id: string; email: string },
  role: CodeRoleDepart,
  entites: EntiteCode[],
): UtilisateurConnecte {
  const permissions = permissionsEffectives({ actif: true, role, entites });
  return {
    id: u.id,
    email: u.email,
    prenom: "Test",
    nom: role,
    actif: true,
    roles: [role],
    entites,
    permissions,
    libellesRoles: [role],
    perimetres: {},
    superAdmin: false,
    methodeConnexion: "microsoft",
    doubleAuthentificationAConfigurer: false,
    permissionsSupplementaires: [],
    sessionId: "session-test",
    contexte: { type: "utilisateur", utilisateurId: u.id, roles: [role], entites, permissions },
  };
}

const formulaire = (valeurs: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(valeurs)) fd.set(k, v);
  return fd;
};

let courtier: UtilisateurConnecte;
let fiduciaire: UtilisateurConnecte;
let direction: UtilisateurConnecte;
let clientId: string;

beforeAll(async () => {
  await viderTables();
  const { entites, roles } = await insererReferentiels();
  const creer = (email: string, role: CodeRoleDepart) =>
    migrator.utilisateur.create({
      data: {
        email,
        nom: "Test",
        prenom: role,
        roles: { create: { roleId: roles[role]!.id } },
        actif: true,
      },
    });
  courtier = connecte(await creer("courtier@test.local", "courtier"), "courtier", ["courtage"]);
  fiduciaire = connecte(await creer("fiduciaire@test.local", "fiduciaire"), "fiduciaire", [
    "fiduciaire",
  ]);
  direction = connecte(await creer("direction@test.local", "direction"), "direction", [
    "courtage",
    "fiduciaire",
    "informatique",
  ]);
  const texte = await migrator.texteConsentement.create({
    data: {
      code: "partage_intra_groupe",
      version: 1,
      titre: "Partage",
      contenu: "x",
      publieLe: new Date("2026-01-01"),
    },
  });
  const client = await migrator.client.create({
    data: {
      numeroGroupe: "Z-000001",
      type: "societe",
      nom: "Saisie Fictive SA",
      statut: "actif",
      entites: {
        create: [
          { entiteId: entites.fiduciaire.id, statut: "actif", services: ["salaires"] },
          { entiteId: entites.courtage.id, statut: "actif", services: ["assurances_choses"] },
        ],
      },
      affectations: {
        create: [
          {
            entiteId: entites.fiduciaire.id,
            utilisateurId: fiduciaire.id,
            role: "conseiller_principal",
          },
          {
            entiteId: entites.courtage.id,
            utilisateurId: courtier.id,
            role: "conseiller_principal",
          },
        ],
      },
      consentements: {
        create: {
          texteId: texte.id,
          statut: "signe",
          empreinteTexte: "x",
          signeLe: new Date("2026-01-10"),
        },
      },
    },
  });
  clientId = client.id;
  for (const r of CATALOGUE_REGLES) {
    await migrator.regle.create({
      data: {
        code: r.code,
        libelle: r.libelle,
        description: r.description,
        typeEvenement: r.typeEvenement,
        entiteSourceId: entites[r.entiteSource].id,
        entiteCibleId: entites[r.entiteCible].id,
        action: r.action,
        parametres: r.parametres,
        ordre: r.ordre,
        active: r.activeParDefaut ?? true,
      },
    });
  }
});

afterAll(async () => {
  await prismaBase.$disconnect();
  await fermer();
});

describe("signalement d'un événement", () => {
  it("un fiduciaire signale une entrée de salarié : événement « saisie » à son nom, règles déclenchées, visible par le courtier cible", async () => {
    const resultat = await signalerEvenement(fiduciaire, {
      clientId,
      type: "salarie_entree",
      formData: formulaire({
        nom: "Anna Exemple",
        dateEntree: "20.11.2026",
        nombreSalariesApres: "1",
      }),
    });
    expect(resultat.ok).toBe(true);
    if (!resultat.ok) return;
    expect(resultat.bilan.statut).toBe("traite");
    expect(resumerBilan(resultat.bilan)).toBe(
      "Événement enregistré : 2 règles déclenchées, 1 ignorée.",
    );
    const evenement = await migrator.evenementMetier.findUniqueOrThrow({
      where: { id: resultat.evenementId },
    });
    expect(evenement).toMatchObject({
      source: "saisie",
      saisiParId: fiduciaire.id,
      survenuLe: new Date("2026-11-20T00:00:00Z"),
      statutTraitement: "traite",
    });
    expect(evenement.cleExterne).toMatch(/^saisie:[0-9a-f-]{36}$/);
    const vusParFiduciaire = await chargerEvenementsClient(dbPour(fiduciaire.contexte), clientId);
    expect(vusParFiduciaire).toHaveLength(1);
    expect(vusParFiduciaire[0]?.saisiPar?.id).toBe(fiduciaire.id);
    expect(vusParFiduciaire[0]?.declenchements.map((d) => [d.regle.code, d.statut])).toEqual([
      ["premier_salarie_assurances", "cree"],
      ["mouvement_salarie_annonce_lpp_laa", "cree"],
      ["entree_salarie_poste_travail", "ignore_condition"],
    ]);
    const vusParCourtier = await chargerEvenementsClient(dbPour(courtier.contexte), clientId);
    expect(vusParCourtier).toHaveLength(1);
    // Le courtier (cible) ne voit que les déclenchements vers son entité.
    expect(vusParCourtier[0]?.declenchements.map((d) => d.regle.code)).toEqual([
      "premier_salarie_assurances",
      "mouvement_salarie_annonce_lpp_laa",
    ]);
    expect(await dbPour(courtier.contexte).opportunite.count({ where: { clientId } })).toBe(3);
  });

  it("refuse un type hors des entités du collaborateur, et des données invalides, sans rien écrire", async () => {
    const hors = await signalerEvenement(courtier, {
      clientId,
      type: "salarie_sortie",
      formData: formulaire({ nom: "X", dateSortie: "2026-12-01" }),
    });
    expect(hors).toMatchObject({ ok: false, erreur: expect.stringContaining("votre entité") });
    const invalide = await signalerEvenement(courtier, {
      clientId,
      type: "sinistre_annonce",
      formData: formulaire({ dateSinistre: "", montantAnnonce: "abc" }),
    });
    expect(invalide.ok).toBe(false);
    if (!invalide.ok) expect(invalide.erreurs).toHaveProperty("dateSinistre");
    expect(await migrator.evenementMetier.count()).toBe(1);
  });
});

describe("administration des règles", () => {
  it("la liste compte les déclenchements et la direction règle un seuil et désactive une règle", async () => {
    const regles = await chargerRegles(dbPour(direction.contexte));
    expect(regles).toHaveLength(CATALOGUE_REGLES.length);
    const premier = regles.find((r) => r.code === "premier_salarie_assurances");
    expect(premier).toMatchObject({ declenchements30Jours: 1, declenchementsTotal: 1 });
    expect(premier?.dernierDeclenchement).not.toBeNull();
    // Depuis l'étape 6, la règle « prime facturée » est livrée active (file de validation).
    expect(regles.find((r) => r.code === "prime_facturee_piece_comptable")?.active).toBe(true);

    expect(
      await modifierParametresRegle(direction, "actif_immobilise_assurance_bien", {
        seuilValeur: 7500,
        service: "assurances_choses",
      }),
    ).toEqual({ ok: true });
    expect(await activerRegle(direction, "mouvement_salarie_annonce_lpp_laa", false)).toEqual({
      ok: true,
    });
    const detail = await chargerRegle(
      dbPour(direction.contexte),
      "actif_immobilise_assurance_bien",
    );
    expect(detail?.regle).toMatchObject({
      parametres: { seuilValeur: 7500, service: "assurances_choses" },
      modifieeParId: direction.id,
    });
    const desactivee = await migrator.regle.findUniqueOrThrow({
      where: { code: "mouvement_salarie_annonce_lpp_laa" },
    });
    expect(desactivee.active).toBe(false);
    // Journalisé avec l'auteur.
    const journal = await migrator.journalAudit.findFirst({
      where: { ressource: "regle", action: "modification", utilisateurId: direction.id },
    });
    expect(journal).not.toBeNull();
  });

  it("un courtier lit les règles et leurs déclenchements vers son entité, mais ne les modifie pas", async () => {
    const regles = await chargerRegles(dbPour(courtier.contexte));
    expect(regles).toHaveLength(CATALOGUE_REGLES.length);
    expect(regles.find((r) => r.code === "premier_salarie_assurances")?.declenchementsTotal).toBe(
      1,
    );
    expect(regles.find((r) => r.code === "entree_salarie_poste_travail")?.declenchementsTotal).toBe(
      0,
    );
    await expect(
      modifierParametresRegle(courtier, "actif_immobilise_assurance_bien", {
        seuilValeur: 1,
        service: "assurances_choses",
      }),
    ).rejects.toThrow();
    await expect(activerRegle(courtier, "premier_salarie_assurances", false)).rejects.toThrow();
  });
});
