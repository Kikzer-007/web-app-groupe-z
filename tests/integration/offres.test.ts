import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { EntiteCode } from "@/generated/prisma/enums";
import type { UtilisateurConnecte } from "@/lib/auth/session";
import { permissionsEffectives } from "@/lib/authz/decider";
import type { CodeRoleDepart } from "@/lib/authz/permissions";
import { schemaEtapes, schemaReferentiel } from "@/lib/crm/regles";
import { enregistrerEtapes, enregistrerReferentiel } from "@/lib/crm/service";
import { dbPour, transactionPour } from "@/lib/db";
import {
  lireFiltresOffres,
  schemaLigneOffre,
  schemaNouvelleOffre,
  schemaStatutOffre,
} from "@/lib/offres/regles";
import {
  changerStatutOffre,
  chargerOffres,
  creerOffre,
  enregistrerLigneOffre,
  expirerOffres,
  modifierEnteteOffre,
  preparerMandat,
  supprimerOffre,
} from "@/lib/offres/service";
import { chargerPipeline } from "@/lib/opportunites/service";
import { effacerProspect } from "@/lib/prospects/service";
import { fermer, insererReferentiels, migrator, viderTables } from "./aide";

/**
 * FMS lot 5, étape 5.4 : offres et référentiels du pipeline. Numéro, total et
 * cycle de vie sont tenus par la base ; l'opportunité suit l'offre ; une offre
 * acceptée de la fiduciaire prépare le mandat ; RLS par entité ; expiration
 * quotidienne ; journal pseudonymisé à l'effacement.
 */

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

const toutes = lireFiltresOffres({ vue: "toutes", etat: "toutes" });
const jour = (decalage: number) => {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() + decalage);
  return d;
};

describe("offres", () => {
  let courtier: UtilisateurConnecte;
  let fiduciaire: UtilisateurConnecte;
  let direction: UtilisateurConnecte;
  let admin: UtilisateurConnecte;
  let entites: Awaited<ReturnType<typeof insererReferentiels>>["entites"];
  let clientId: string;
  let comptabilite: string;
  let declaration: string;
  let prix: string;

  const opportunite = (data: {
    entite: EntiteCode;
    responsableId: string;
    clientId?: string;
    prospectId?: string;
    service: string;
    titre: string;
  }) =>
    migrator.opportunite.create({
      data: {
        clientId: data.clientId ?? null,
        prospectId: data.prospectId ?? null,
        entiteId: entites[data.entite].id,
        service: data.service,
        titre: data.titre,
        origine: "manuelle",
        responsableId: data.responsableId,
      },
      select: { id: true },
    });
  const ligne = (offreId: string, champs: Record<string, unknown>) =>
    schemaLigneOffre.parse({ offreId, unite: "forfait", quantite: "1", ...champs });
  const statut = (offreId: string, champs: Record<string, unknown>) =>
    schemaStatutOffre.parse({ offreId, ...champs });
  const visibles = async (qui: UtilisateurConnecte) =>
    (await transactionPour(qui.contexte, (tx) => chargerOffres(tx, qui.id, toutes, 500))).map(
      (o) => o.numero,
    );

  beforeAll(async () => {
    await viderTables();
    const referentiels = await insererReferentiels();
    entites = referentiels.entites;
    const creer = (email: string, role: CodeRoleDepart) =>
      migrator.utilisateur.create({
        data: {
          email,
          nom: "Test",
          prenom: role,
          roles: { create: { roleId: referentiels.roles[role]!.id } },
          actif: true,
        },
      });
    courtier = connecte(await creer("courtier@offres.test", "courtier"), "courtier", ["courtage"]);
    fiduciaire = connecte(await creer("fiduciaire@offres.test", "fiduciaire"), "fiduciaire", [
      "fiduciaire",
    ]);
    direction = connecte(await creer("direction@offres.test", "direction"), "direction", [
      "courtage",
      "fiduciaire",
      "informatique",
    ]);
    admin = connecte(await creer("admin@offres.test", "administrateur"), "administrateur", []);
    const client = await migrator.client.create({
      data: {
        numeroGroupe: "Z-000001",
        type: "societe",
        nom: "Menuiserie Fictive Sàrl",
        statut: "actif",
        entites: { create: [{ entiteId: entites.courtage.id, statut: "actif" }] },
      },
    });
    clientId = client.id;
    comptabilite = (
      await migrator.prestation.create({
        data: {
          code: "comptabilite_test",
          libelle: "Tenue de comptabilité",
          entiteId: entites.fiduciaire.id,
          unite: "heure",
          tarifHoraireVente: 140,
        },
      })
    ).id;
    declaration = (
      await migrator.prestation.create({
        data: {
          code: "declaration_test",
          libelle: "Déclaration d'impôt",
          entiteId: entites.fiduciaire.id,
          unite: "forfait",
        },
      })
    ).id;
    prix = (await migrator.motifPerte.findUniqueOrThrow({ where: { code: "prix" } })).id;
  });

  afterAll(async () => {
    await fermer();
  });

  it("une offre naît en brouillon, numérotée ; le total se calcule ; l'envoi fait suivre l'opportunité", async () => {
    const o = await opportunite({
      entite: "fiduciaire",
      clientId,
      responsableId: fiduciaire.id,
      service: "comptabilite",
      titre: "Comptabilité",
    });
    const cree = await creerOffre(fiduciaire, schemaNouvelleOffre.parse({ opportuniteId: o.id }));
    expect(cree).toMatchObject({ ok: true });
    if (!cree.ok) return;
    const offre = await migrator.offre.findUniqueOrThrow({ where: { id: cree.id } });
    expect(offre.numero).toMatch(new RegExp(`^O-${new Date().getUTCFullYear()}-\\d{4}$`));
    expect(offre).toMatchObject({ statut: "brouillon", entiteId: entites.fiduciaire.id });
    expect((await migrator.opportunite.findUniqueOrThrow({ where: { id: o.id } })).statut).toBe(
      "offre_en_cours",
    );

    // Envoyer sans ligne : refusé.
    expect(await changerStatutOffre(fiduciaire, statut(cree.id, { action: "envoyer" }))).toEqual({
      ok: false,
      erreur: "Ajoutez au moins une ligne avant d'envoyer l'offre.",
    });
    expect(
      await enregistrerLigneOffre(
        fiduciaire,
        ligne(cree.id, {
          prestationId: comptabilite,
          quantite: "10",
          unite: "heure",
          prixUnitaire: "140",
        }),
      ),
    ).toMatchObject({ ok: true });
    expect(
      await enregistrerLigneOffre(
        fiduciaire,
        ligne(cree.id, { prestationId: declaration, prixUnitaire: "1'250.50" }),
      ),
    ).toMatchObject({ ok: true });
    const lignes = await migrator.offreLigne.findMany({
      where: { offreId: cree.id },
      orderBy: { ordre: "asc" },
    });
    expect(lignes.map((l) => [l.libelle, Number(l.montant)])).toEqual([
      ["Tenue de comptabilité", 1400],
      ["Déclaration d'impôt", 1250.5],
    ]);
    expect(
      Number((await migrator.offre.findUniqueOrThrow({ where: { id: cree.id } })).montantTotal),
    ).toBe(2650.5);

    // Le total ne se saisit pas.
    await migrator.$executeRaw`UPDATE offre SET montant_total = 1 WHERE id = ${cree.id}`;
    expect(
      Number((await migrator.offre.findUniqueOrThrow({ where: { id: cree.id } })).montantTotal),
    ).toBe(2650.5);

    expect(
      await changerStatutOffre(fiduciaire, statut(cree.id, { action: "envoyer" })),
    ).toMatchObject({ ok: true });
    const envoyee = await migrator.offre.findUniqueOrThrow({ where: { id: cree.id } });
    expect(envoyee.statut).toBe("envoyee");
    expect(envoyee.envoyeeLe?.toISOString().slice(0, 10)).toBe(jour(0).toISOString().slice(0, 10));
    expect(envoyee.relanceLe?.toISOString().slice(0, 10)).toBe(jour(10).toISOString().slice(0, 10));
    expect(
      Number((await migrator.opportunite.findUniqueOrThrow({ where: { id: o.id } })).montantEstime),
    ).toBe(2650.5);

    // Envoyée : ni ligne ni en-tête ne changent.
    expect(
      await enregistrerLigneOffre(
        fiduciaire,
        ligne(cree.id, { libelle: "Supplément", prixUnitaire: "100" }),
      ),
    ).toEqual({
      ok: false,
      erreur: "Une offre envoyée ne se modifie plus : revenez au brouillon.",
    });
    expect(
      await modifierEnteteOffre(fiduciaire, {
        offreId: cree.id,
        dateOffre: jour(0),
        valableJusqua: jour(60),
        introduction: "Autre",
        responsableId: fiduciaire.id,
      }),
    ).toEqual({
      ok: false,
      erreur: "Une offre envoyée ne se modifie plus : revenez au brouillon.",
    });
    expect(await supprimerOffre(fiduciaire, cree.id)).toEqual({
      ok: false,
      erreur: "Seul un brouillon se supprime.",
    });
  });

  it("chacun voit les offres de ses entités ; la direction toutes", async () => {
    expect(await visibles(fiduciaire)).toHaveLength(1);
    expect(await visibles(courtier)).toEqual([]);
    expect(await visibles(direction)).toHaveLength(1);
    const [offre] = await migrator.offre.findMany();
    expect(
      await dbPour(courtier.contexte).offreLigne.count({ where: { offreId: offre!.id } }),
    ).toBe(0);
  });

  it("acceptée : l'opportunité est signée, le service ajouté, puis le mandat se prépare avec son budget", async () => {
    const [offre] = await migrator.offre.findMany({ where: { statut: "envoyee" } });
    expect(
      await changerStatutOffre(fiduciaire, statut(offre!.id, { action: "accepter" })),
    ).toMatchObject({ ok: true, message: expect.stringContaining("signée") });
    expect(
      (await migrator.opportunite.findUniqueOrThrow({ where: { id: offre!.opportuniteId } }))
        .statut,
    ).toBe("signee");
    expect(
      await migrator.clientEntite.findFirst({
        where: { clientId, entiteId: entites.fiduciaire.id },
        select: { statut: true },
      }),
    ).not.toBeNull();

    // Le courtier n'y a pas accès.
    expect((await preparerMandat(courtier, offre!.id)).ok).toBe(false);
    const prepare = await preparerMandat(fiduciaire, offre!.id);
    expect(prepare).toMatchObject({ ok: true });
    if (!prepare.ok) return;
    const mandat = await migrator.mandat.findUniqueOrThrow({
      where: { id: prepare.id },
      include: { prestations: true, membres: true },
    });
    expect(mandat).toMatchObject({ statut: "en_preparation", clientId });
    expect(mandat.prestations.map((p) => p.prestationId).sort()).toEqual(
      [comptabilite, declaration].sort(),
    );
    expect(mandat.membres).toEqual([
      expect.objectContaining({ utilisateurId: fiduciaire.id, role: "responsable" }),
    ]);
    const budget = await migrator.budgetMandat.findMany({
      where: { mandatId: mandat.id },
      orderBy: { montant: "asc" },
    });
    expect(
      budget.map((b) => [
        b.prestationId,
        b.minutes,
        Number(b.montant),
        b.tarifHoraire && Number(b.tarifHoraire),
      ]),
    ).toEqual([
      [declaration, null, 1250.5, null],
      [comptabilite, 600, 1400, 140],
    ]);
    expect((await migrator.offre.findUniqueOrThrow({ where: { id: offre!.id } })).mandatId).toBe(
      mandat.id,
    );
    expect(await preparerMandat(fiduciaire, offre!.id)).toEqual({
      ok: false,
      erreur: "Le mandat est déjà préparé.",
    });
  });

  it("refusée : motif requis ; l'opportunité est perdue si aucune autre offre n'est en cours", async () => {
    const o = await opportunite({
      entite: "fiduciaire",
      clientId,
      responsableId: fiduciaire.id,
      service: "fiscalite",
      titre: "Fiscalité",
    });
    const cree = await creerOffre(fiduciaire, schemaNouvelleOffre.parse({ opportuniteId: o.id }));
    if (!cree.ok) throw new Error(cree.erreur);
    await enregistrerLigneOffre(
      fiduciaire,
      ligne(cree.id, { libelle: "Conseil", prixUnitaire: "500" }),
    );
    await changerStatutOffre(fiduciaire, statut(cree.id, { action: "envoyer" }));
    expect(schemaStatutOffre.safeParse({ offreId: cree.id, action: "refuser" }).success).toBe(
      false,
    );
    expect(
      await changerStatutOffre(
        fiduciaire,
        statut(cree.id, {
          action: "refuser",
          motifRefusId: prix,
          motifRefus: "Trop cher",
          perdreOpportunite: "on",
        }),
      ),
    ).toMatchObject({ ok: true, message: "Offre refusée. L'opportunité est perdue." });
    expect(
      await migrator.opportunite.findUniqueOrThrow({
        where: { id: o.id },
        select: { statut: true, motifPerteId: true, motifPerte: true },
      }),
    ).toEqual({ statut: "perdue", motifPerteId: prix, motifPerte: "Trop cher" });
    // Opportunité close : plus de nouvelle offre.
    expect(
      await creerOffre(fiduciaire, schemaNouvelleOffre.parse({ opportuniteId: o.id })),
    ).toEqual({ ok: false, erreur: "Cette opportunité est close : plus de nouvelle offre." });
  });

  it("l'offre d'un prospect ne s'accepte pas avant l'ouverture du client", async () => {
    const origine = await migrator.origineProspect.findFirstOrThrow();
    const prospect = await migrator.prospect.create({
      data: {
        type: "societe",
        raisonSociale: "Garage Fictif SA",
        nom: "",
        entiteId: entites.fiduciaire.id,
        origineId: origine.id,
        responsableId: fiduciaire.id,
      },
    });
    const o = await opportunite({
      entite: "fiduciaire",
      prospectId: prospect.id,
      responsableId: fiduciaire.id,
      service: "salaires",
      titre: "Salaires",
    });
    const cree = await creerOffre(fiduciaire, schemaNouvelleOffre.parse({ opportuniteId: o.id }));
    if (!cree.ok) throw new Error(cree.erreur);
    await enregistrerLigneOffre(
      fiduciaire,
      ligne(cree.id, { libelle: "Salaires", prixUnitaire: "900" }),
    );
    await changerStatutOffre(fiduciaire, statut(cree.id, { action: "envoyer" }));
    expect(await changerStatutOffre(fiduciaire, statut(cree.id, { action: "accepter" }))).toEqual({
      ok: false,
      erreur: "Ouvrez d'abord le client : une offre acceptée porte un client.",
    });

    // Effacement du prospect : ses offres partent, leur journal ne garde qu'une empreinte.
    expect(
      await migrator.journalAudit.count({ where: { ressource: "offre", ressourceId: cree.id } }),
    ).toBeGreaterThan(0);
    expect((await effacerProspect(admin, prospect.id)).ok).toBe(true);
    expect(await migrator.offre.count({ where: { id: cree.id } })).toBe(0);
    const journal = await migrator.journalAudit.findMany({
      where: { ressource: "offre", ressourceId: cree.id },
      select: { avant: true, apres: true },
    });
    expect(journal.length).toBeGreaterThan(0);
    for (const j of journal) {
      for (const v of [j.avant, j.apres]) {
        if (v !== null) expect(Object.keys(v as object)).toEqual(["empreinte"]);
      }
    }
    expect(
      JSON.stringify(
        await migrator.journalAudit.findMany({
          where: { ressource: "offre_ligne" },
          select: { avant: true, apres: true },
        }),
      ),
    ).not.toMatch(/"libelle":"Salaires"/);
  });

  it("une offre envoyée dont la validité est passée expire chaque nuit", async () => {
    const o = await opportunite({
      entite: "courtage",
      clientId,
      responsableId: courtier.id,
      service: "hypotheques",
      titre: "Hypothèque",
    });
    const cree = await creerOffre(courtier, schemaNouvelleOffre.parse({ opportuniteId: o.id }));
    if (!cree.ok) throw new Error(cree.erreur);
    await modifierEnteteOffre(courtier, {
      offreId: cree.id,
      dateOffre: jour(-40),
      valableJusqua: jour(-10),
      introduction: undefined,
      responsableId: courtier.id,
    });
    await enregistrerLigneOffre(
      courtier,
      ligne(cree.id, { libelle: "Analyse", prixUnitaire: "300" }),
    );
    await changerStatutOffre(courtier, statut(cree.id, { action: "envoyer" }));
    expect(await expirerOffres()).toEqual({ offres: 1 });
    expect((await migrator.offre.findUniqueOrThrow({ where: { id: cree.id } })).statut).toBe(
      "expiree",
    );
    expect(await expirerOffres()).toEqual({ offres: 0 });
    // Une offre expirée peut encore être acceptée.
    expect(
      await changerStatutOffre(courtier, statut(cree.id, { action: "accepter" })),
    ).toMatchObject({ ok: true });
  });

  it("la direction règle les étapes et les motifs ; un collaborateur non", async () => {
    const etapes = schemaEtapes.parse({
      entite: "courtage",
      libelle_detectee: "Piste",
      libelle_proposee: "Rendez-vous",
      libelle_offre_en_cours: "Offre",
      libelle_signee: "Gagnée",
      libelle_perdue: "Perdue",
      probabilite_detectee: "5",
      probabilite_proposee: "25",
      probabilite_offre_en_cours: "70",
    });
    expect((await enregistrerEtapes(courtier, etapes)).ok).toBe(false);
    expect(await enregistrerEtapes(direction, etapes)).toMatchObject({ ok: true });
    const o = await opportunite({
      entite: "courtage",
      clientId,
      responsableId: courtier.id,
      service: "assurances_choses",
      titre: "Choses",
    });
    await migrator.opportunite.update({
      where: { id: o.id },
      data: { statut: "proposee", montantEstime: 1000 },
    });
    const pipeline = await chargerPipeline(dbPour(courtier.contexte), courtier, {});
    expect(pipeline.libelles.detectee).toBe("Piste");
    const proposee = pipeline.colonnes.find((c) => c.statut === "proposee")!;
    expect(proposee.libelle).toBe("Rendez-vous");
    expect(proposee.pondere).toBe(250);

    const motif = schemaReferentiel.parse({ libelle: "Délai trop long", actif: "on" });
    expect((await enregistrerReferentiel(fiduciaire, "motif", motif)).ok).toBe(false);
    const cree = await enregistrerReferentiel(direction, "motif", motif);
    expect(cree).toMatchObject({ ok: true });
    expect(
      await migrator.motifPerte.findFirst({
        where: { libelle: "Délai trop long" },
        select: { code: true, actif: true },
      }),
    ).toEqual({ code: "delai_trop_long", actif: true });
    // Un motif inactif ne se choisit plus.
    if (cree.ok) {
      await enregistrerReferentiel(
        direction,
        "motif",
        schemaReferentiel.parse({ id: cree.id, libelle: "Délai trop long" }),
      );
      await expect(
        migrator.opportunite.update({
          where: { id: o.id },
          data: { statut: "perdue", motifPerteId: cree.id },
        }),
      ).rejects.toThrow(/Choisissez un motif de perte actif/);
      await migrator.motifPerte.delete({ where: { id: cree.id } });
    }
  });

  it("module Prospects fermé : plus d'offre lisible, plus de nouvelle offre", async () => {
    expect((await visibles(direction)).length).toBeGreaterThan(0);
    await migrator.module.update({ where: { code: "prospects" }, data: { actif: false } });
    try {
      expect(await visibles(direction)).toEqual([]);
      const o = await opportunite({
        entite: "fiduciaire",
        clientId,
        responsableId: fiduciaire.id,
        service: "comptabilite",
        titre: "Module fermé (test)",
      });
      const cree = await creerOffre(
        fiduciaire,
        schemaNouvelleOffre.parse({ opportuniteId: o.id }),
      ).catch(() => ({ ok: false }));
      expect(cree.ok).toBe(false);
    } finally {
      await migrator.module.update({ where: { code: "prospects" }, data: { actif: true } });
    }
  });
});
