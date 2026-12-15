import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { EntiteCode } from "@/generated/prisma/enums";
import type { CodeRoleDepart } from "@/lib/authz/permissions";
import type { UtilisateurConnecte } from "@/lib/auth/session";
import { permissionsEffectives } from "@/lib/authz/decider";
import { ouvrirClient } from "@/lib/clients/ouverture";
import { dbPour, type ContexteAcces } from "@/lib/db";
import { prismaBase } from "@/lib/db/client";
import { CATALOGUE_REGLES } from "@/lib/regles/catalogue";
import {
  emettreEvenementInterne,
  executerEnAttente,
  traiterEvenement,
} from "@/lib/regles/executer";
import { chargerMesTaches } from "@/lib/taches/service";
import { fermer, insererReferentiels, migrator, viderTables } from "./aide";

/**
 * Phase 3, étape 2 : le moteur de règles sur la base. Règles du catalogue,
 * consentement, destinataire, idempotence, reprise, événement interne à
 * l'ouverture d'une société, journal d'audit sous l'acteur « moteur-regles ».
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

type Entites = Awaited<ReturnType<typeof insererReferentiels>>["entites"];
let entites: Entites;
let courtier: UtilisateurConnecte;
let fiduciaire: UtilisateurConnecte;
let informaticien: UtilisateurConnecte;
let texteIntraGroupe: { id: string; contenu: string };
let compteurCle = 0;

async function creerClient(options: {
  nom: string;
  consentement: "signe" | "revoque" | "aucun";
  services?: Partial<Record<EntiteCode, string[]>>;
  affectations?: Partial<Record<EntiteCode, string>>;
}) {
  const services = options.services ?? {
    fiduciaire: ["comptabilite", "salaires"],
    courtage: ["assurances_choses"],
  };
  const client = await migrator.client.create({
    data: {
      numeroGroupe: `Z-${String(++compteurCle).padStart(6, "0")}`,
      type: "societe",
      nom: options.nom,
      raisonSociale: options.nom,
      statut: "actif",
      entites: {
        create: (Object.entries(services) as [EntiteCode, string[]][]).map(([code, s]) => ({
          entiteId: entites[code].id,
          statut: "actif",
          services: s,
        })),
      },
      affectations: {
        create: (Object.entries(options.affectations ?? {}) as [EntiteCode, string][]).map(
          ([code, utilisateurId]) => ({
            entiteId: entites[code].id,
            utilisateurId,
            role: "conseiller_principal",
          }),
        ),
      },
      consentements:
        options.consentement === "aucun"
          ? undefined
          : {
              create: {
                texteId: texteIntraGroupe.id,
                statut: options.consentement,
                empreinteTexte: "x",
                signeLe: new Date("2026-01-10"),
                revoqueLe: options.consentement === "revoque" ? new Date("2026-06-01") : null,
                motifRevocation: options.consentement === "revoque" ? "Demande du client" : null,
              },
            },
    },
    select: { id: true, numeroGroupe: true },
  });
  return client;
}

async function creerEvenement(
  clientId: string,
  type: (typeof CATALOGUE_REGLES)[number]["typeEvenement"],
  donnees: Record<string, unknown>,
  survenuLe = "2026-11-15",
) {
  const source = entites[CATALOGUE_REGLES.find((r) => r.typeEvenement === type)!.entiteSource];
  return migrator.evenementMetier.create({
    data: {
      type,
      clientId,
      entiteSourceId: source.id,
      source: "abacus",
      cleExterne: `test:${++compteurCle}`,
      donnees: donnees as object,
      survenuLe: new Date(`${survenuLe}T00:00:00Z`),
    },
    select: { id: true },
  });
}

const ENTREE = { nom: "Anna Exemple", dateEntree: "2026-11-20", nombreSalariesApres: 1 };

beforeAll(async () => {
  await viderTables();
  const ref = await insererReferentiels();
  entites = ref.entites;
  const creer = (email: string, role: CodeRoleDepart) =>
    migrator.utilisateur.create({
      data: {
        email,
        nom: "Test",
        prenom: role,
        roles: { create: { roleId: ref.roles[role]!.id } },
        actif: true,
      },
    });
  courtier = connecte(await creer("courtier@test.local", "courtier"), "courtier", ["courtage"]);
  fiduciaire = connecte(await creer("fiduciaire@test.local", "fiduciaire"), "fiduciaire", [
    "fiduciaire",
  ]);
  informaticien = connecte(
    await creer("informaticien@test.local", "informaticien"),
    "informaticien",
    ["informatique"],
  );
  await creer("admin@test.local", "administrateur");
  texteIntraGroupe = await migrator.texteConsentement.create({
    data: {
      code: "partage_intra_groupe",
      version: 1,
      titre: "Partage intra-groupe",
      contenu: "Texte de test.",
      publieLe: new Date("2026-01-01"),
    },
    select: { id: true, contenu: true },
  });
  await migrator.texteConsentement.create({
    data: {
      code: "traitement_donnees",
      version: 1,
      titre: "Traitement des données",
      contenu: "Texte de test.",
      publieLe: new Date("2026-01-01"),
    },
  });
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
  await migrator.$executeRawUnsafe("SELECT setval('client_numero_groupe_seq', 1000, false)");
});

beforeEach(async () => {
  // Responsable par défaut de chaque entité remis à zéro : chaque test le pose s'il en a besoin.
  await migrator.entite.updateMany({ data: { responsableDefautId: null } });
});

afterAll(async () => {
  await prismaBase.$disconnect();
  await fermer();
});

describe("moteur de règles", () => {
  it("premier salarié : trois opportunités chez le courtier affecté, une tâche d'annonce, Netzys ignoré faute de service", async () => {
    const client = await creerClient({
      nom: "Menuiserie Fictive Sàrl",
      consentement: "signe",
      affectations: { courtage: courtier.id, fiduciaire: fiduciaire.id },
    });
    const evenement = await creerEvenement(client.id, "salarie_entree", ENTREE);
    const bilan = await traiterEvenement(evenement.id);
    expect(bilan.statut).toBe("traite");
    expect(Object.fromEntries(bilan.declenchements.map((d) => [d.regle, d.statut]))).toEqual({
      premier_salarie_assurances: "cree",
      mouvement_salarie_annonce_lpp_laa: "cree",
      entree_salarie_poste_travail: "ignore_condition",
    });

    const opportunites = await dbPour(courtier.contexte).opportunite.findMany({
      where: { clientId: client.id },
      orderBy: { titre: "asc" },
    });
    expect(opportunites.map((o) => o.titre)).toEqual([
      "LAA : premier salarié",
      "LPP : premier salarié",
      "Perte de gain maladie : premier salarié",
    ]);
    expect(opportunites[0]).toMatchObject({
      statut: "detectee",
      origine: "regle",
      responsableId: courtier.id,
      service: "assurances_personnes",
    });
    expect(opportunites[0]?.declenchementId).toBeTruthy();

    const taches = await chargerMesTaches(dbPour(courtier.contexte), courtier.id);
    expect(taches.miennes.map((t) => t.titre)).toEqual([
      "Annonce LPP et LAA : entrée de Anna Exemple, 20.11.2026",
    ]);
    expect(taches.miennes[0]?.creePar).toBeNull();
    expect(taches.miennes[0]?.declenchement?.regle.libelle).toBe(
      "Entrée ou sortie de salarié → annonce LPP et LAA",
    );
    expect(taches.miennes[0]?.echeance?.toISOString()).toBe("2026-11-25T00:00:00.000Z");

    // L'informaticien ne voit rien : rien n'a été créé pour son entité.
    expect(
      await dbPour(informaticien.contexte).opportunite.count({ where: { clientId: client.id } }),
    ).toBe(0);
    // Le courtier voit maintenant l'événement fiduciaire qui a déclenché une règle vers lui.
    expect(
      await dbPour(courtier.contexte).evenementMetier.count({ where: { id: evenement.id } }),
    ).toBe(1);

    const traite = await migrator.evenementMetier.findUniqueOrThrow({
      where: { id: evenement.id },
    });
    expect(traite.statutTraitement).toBe("traite");
    expect(traite.traiteLe).not.toBeNull();
    const declenchement = await migrator.declenchementRegle.findFirstOrThrow({
      where: { evenementId: evenement.id, regle: { code: "premier_salarie_assurances" } },
    });
    expect(declenchement).toMatchObject({
      statut: "cree",
      resultatType: "opportunite",
      resultatId: expect.any(String),
    });
    expect(declenchement.details).toMatchObject({
      destinataire: "affectation",
      nombreSalariesApres: 1,
    });
  });

  it("consentement révoqué : toutes les règles sont ignorées, rien n'est créé", async () => {
    const client = await creerClient({
      nom: "Révoquée SA",
      consentement: "revoque",
      affectations: { courtage: courtier.id },
    });
    const evenement = await creerEvenement(client.id, "salarie_entree", ENTREE);
    const bilan = await traiterEvenement(evenement.id);
    expect(bilan.statut).toBe("traite");
    expect(bilan.declenchements).toHaveLength(3);
    expect(bilan.declenchements.every((d) => d.statut === "ignore_sans_consentement")).toBe(true);
    expect(await migrator.opportunite.count({ where: { clientId: client.id } })).toBe(0);
    expect(await migrator.tache.count({ where: { clientId: client.id } })).toBe(0);
    // Sans déclenchement « cree », l'entité cible ne voit toujours pas l'événement.
    expect(
      await dbPour(courtier.contexte).evenementMetier.count({ where: { id: evenement.id } }),
    ).toBe(0);
  });

  it("rejouer un événement traité ne duplique rien ; un déclenchement en erreur est repris", async () => {
    const client = await creerClient({
      nom: "Sans courtier Sàrl",
      consentement: "signe",
      affectations: { fiduciaire: fiduciaire.id },
    });
    const evenement = await creerEvenement(client.id, "actif_immobilise", {
      libelle: "Machine",
      valeur: 9000,
      dateAcquisition: "2026-11-01",
    });
    const premier = await traiterEvenement(evenement.id);
    expect(premier.statut).toBe("erreur");
    expect(premier.declenchements[0]).toMatchObject({
      regle: "actif_immobilise_assurance_bien",
      statut: "erreur",
      message: expect.stringContaining("Aucun destinataire"),
    });
    expect(
      (await migrator.evenementMetier.findUniqueOrThrow({ where: { id: evenement.id } })).erreur,
    ).toContain("Aucun destinataire");

    // Le responsable par défaut de l'entité cible est posé : la reprise aboutit.
    await migrator.entite.update({
      where: { code: "courtage" },
      data: { responsableDefautId: courtier.id },
    });
    const reprise = await executerEnAttente();
    expect(reprise).toMatchObject({ evenements: 1, traites: 1, erreurs: 0, crees: 1 });
    const opportunites = await migrator.opportunite.findMany({ where: { clientId: client.id } });
    expect(opportunites).toHaveLength(1);
    expect(opportunites[0]).toMatchObject({ titre: "Assurer Machine", responsableId: courtier.id });
    const declenchement = await migrator.declenchementRegle.findFirstOrThrow({
      where: { evenementId: evenement.id },
    });
    expect(declenchement.details).toMatchObject({ destinataire: "responsable_defaut" });

    // Troisième passage : plus rien à faire, et toujours une seule opportunité.
    expect(await traiterEvenement(evenement.id)).toMatchObject({ statut: "traite" });
    expect(await executerEnAttente()).toMatchObject({ evenements: 0 });
    expect(await migrator.opportunite.count({ where: { clientId: client.id } })).toBe(1);
    expect(await migrator.declenchementRegle.count({ where: { evenementId: evenement.id } })).toBe(
      1,
    );
  });

  it("le seuil et le service d'une règle se lisent en base : un paramètre modifié change la décision", async () => {
    const client = await creerClient({
      nom: "Seuil SA",
      consentement: "signe",
      affectations: { courtage: courtier.id },
    });
    await migrator.regle.update({
      where: { code: "actif_immobilise_assurance_bien" },
      data: { parametres: { seuilValeur: 50000, service: "assurances_choses" } },
    });
    const evenement = await creerEvenement(client.id, "actif_immobilise", {
      libelle: "Camion",
      valeur: 30000,
      dateAcquisition: "2026-11-01",
    });
    const bilan = await traiterEvenement(evenement.id);
    expect(bilan.declenchements[0]).toMatchObject({
      statut: "ignore_condition",
      message: expect.stringContaining("CHF 50'000.00"),
    });
    await migrator.regle.update({
      where: { code: "actif_immobilise_assurance_bien" },
      data: { parametres: { seuilValeur: 5000, service: "assurances_choses" } },
    });
    // Une règle désactivée n'est pas évaluée.
    await migrator.regle.update({
      where: { code: "mouvement_salarie_annonce_lpp_laa" },
      data: { active: false },
    });
    const entree = await creerEvenement(client.id, "salarie_entree", {
      ...ENTREE,
      nombreSalariesApres: 4,
    });
    const bilanEntree = await traiterEvenement(entree.id);
    expect(bilanEntree.declenchements.map((d) => d.regle)).not.toContain(
      "mouvement_salarie_annonce_lpp_laa",
    );
    await migrator.regle.update({
      where: { code: "mouvement_salarie_annonce_lpp_laa" },
      data: { active: true },
    });
  });

  it("alerte et règle à deux cibles : sinistre important chez le fiduciaire, matériel facturé chez le courtier et le fiduciaire", async () => {
    const client = await creerClient({
      nom: "Deux Cibles SA",
      consentement: "signe",
      services: {
        fiduciaire: ["comptabilite"],
        courtage: ["assurances_choses"],
        informatique: ["materiel"],
      },
      affectations: {
        courtage: courtier.id,
        fiduciaire: fiduciaire.id,
        informatique: informaticien.id,
      },
    });
    const sinistre = await creerEvenement(client.id, "sinistre_annonce", {
      dateSinistre: "2026-11-02",
      montantAnnonce: 80000,
    });
    await traiterEvenement(sinistre.id);
    const alerte = await dbPour(fiduciaire.contexte).tache.findFirstOrThrow({
      where: { clientId: client.id },
    });
    expect(alerte).toMatchObject({
      titre: "Alerte : sinistre important (CHF 80'000.00)",
      priorite: "haute",
      responsableId: fiduciaire.id,
    });
    expect(await dbPour(courtier.contexte).tache.count({ where: { clientId: client.id } })).toBe(0);

    const materiel = await creerEvenement(client.id, "materiel_facture", {
      montant: 6000,
      dateFacture: "2026-11-12",
    });
    const bilan = await traiterEvenement(materiel.id);
    expect(bilan.declenchements.map((d) => [d.regle, d.statut])).toEqual([
      ["materiel_facture_assurance_choses", "cree"],
      ["materiel_facture_immobilisation", "cree"],
    ]);
    expect(
      (await dbPour(courtier.contexte).tache.findMany({ where: { clientId: client.id } })).map(
        (t) => t.titre,
      ),
    ).toEqual(["Mise à jour de l'assurance choses : matériel facturé CHF 6'000.00"]);
    expect(
      (
        await dbPour(fiduciaire.contexte).tache.findMany({
          where: { clientId: client.id },
          orderBy: { titre: "asc" },
        })
      ).map((t) => t.titre),
    ).toEqual([
      "Alerte : sinistre important (CHF 80'000.00)",
      "Immobilisation : matériel facturé CHF 6'000.00",
    ]);
    // L'informaticien, entité source du matériel facturé, ne voit pas les tâches des autres entités.
    expect(
      await dbPour(informaticien.contexte).tache.count({ where: { clientId: client.id } }),
    ).toBe(0);
  });

  it("prime facturée : la règle est active et propose une pièce comptable dans la file de validation de la fiduciaire", async () => {
    const client = await creerClient({
      nom: "Prime SA",
      consentement: "signe",
      affectations: { fiduciaire: fiduciaire.id },
    });
    const prime = { montant: 1200, dateFacture: "2026-11-01", assureur: "Assureur Fictif" };
    const e = await creerEvenement(client.id, "prime_facturee", prime);
    const bilan = await traiterEvenement(e.id);
    expect(bilan.statut).toBe("traite");
    expect(bilan.declenchements).toEqual([
      { regle: "prime_facturee_piece_comptable", statut: "cree" },
    ]);
    const element = await migrator.elementValidation.findFirstOrThrow({
      where: { clientId: client.id },
      include: { declenchement: { select: { resultatType: true, resultatId: true } } },
    });
    expect(element).toMatchObject({
      type: "piece_comptable",
      origine: "regle",
      statut: "a_traiter",
      entiteId: entites.fiduciaire.id,
      donnees: { montant: 1200, compteDebit: "6300", compteCredit: "2000", codeTva: "exonere" },
    });
    expect(element.declenchement).toEqual({
      resultatType: "element_validation",
      resultatId: element.id,
    });
    // Sans mandat comptabilité, la règle est ignorée.
    const sansMandat = await creerClient({
      nom: "Sans Mandat SA",
      consentement: "signe",
      services: { courtage: ["assurances_choses"] },
    });
    const e2 = await creerEvenement(sansMandat.id, "prime_facturee", prime);
    expect((await traiterEvenement(e2.id)).declenchements[0]?.statut).toBe("ignore_condition");
  });

  it("ouvrir une société crée l'événement interne « société créée » et l'opportunité Netzys quand le consentement est signé", async () => {
    await migrator.entite.update({
      where: { code: "informatique" },
      data: { responsableDefautId: informaticien.id },
    });
    const ouverture = await ouvrirClient(fiduciaire, {
      type: "societe",
      raisonSociale: "Toute Neuve Sàrl",
      formeJuridique: "sarl",
      langue: "fr",
      entites: [{ entite: "fiduciaire", services: ["comptabilite"] }],
      consentement: true,
    } as Parameters<typeof ouvrirClient>[1]);
    expect(ouverture.ok).toBe(true);
    if (!ouverture.ok) return;
    const evenement = await migrator.evenementMetier.findUniqueOrThrow({
      where: {
        source_cleExterne: { source: "webapp", cleExterne: `client:${ouverture.id}:societe_creee` },
      },
      include: { declenchements: true },
    });
    expect(evenement.type).toBe("societe_creee");
    expect(evenement.statutTraitement).toBe("traite");
    // Le consentement intra-groupe n'est pas encore signé à l'ouverture : règle ignorée, sans doublon au rejeu.
    expect(evenement.declenchements.map((d) => d.statut)).toEqual(["ignore_sans_consentement"]);
    const rejeu = await emettreEvenementInterne({
      type: "societe_creee",
      clientId: ouverture.id,
      cleExterne: `client:${ouverture.id}:societe_creee`,
      donnees: {},
    });
    expect(rejeu.nouveau).toBe(false);

    // Même événement pour un client consentant : l'opportunité arrive chez le responsable Netzys par défaut.
    const consentant = await creerClient({
      nom: "Consentante SA",
      consentement: "signe",
      services: { fiduciaire: ["comptabilite"] },
    });
    const emis = await emettreEvenementInterne({
      type: "societe_creee",
      clientId: consentant.id,
      cleExterne: `client:${consentant.id}:societe_creee`,
      donnees: { raisonSociale: "Consentante SA" },
    });
    expect(emis.nouveau).toBe(true);
    expect(emis.bilan?.declenchements).toEqual([
      { regle: "nouvelle_societe_forfait_netzys", statut: "cree" },
    ]);
    const opportunite = await dbPour(informaticien.contexte).opportunite.findFirstOrThrow({
      where: { clientId: consentant.id },
    });
    expect(opportunite).toMatchObject({
      titre: "Forfait informatique Netzys",
      service: "infogerance",
      responsableId: informaticien.id,
    });
  });

  it("le journal d'audit attribue les créations au moteur, acteur systeme « moteur-regles »", async () => {
    const lignes = await migrator.journalAudit.findMany({
      where: {
        ressource: { in: ["opportunite", "tache", "declenchement_regle"] },
        action: "creation",
      },
      select: { acteurType: true, acteurLibelle: true, utilisateurId: true },
      distinct: ["acteurType", "acteurLibelle"],
    });
    expect(lignes).toEqual([
      { acteurType: "systeme", acteurLibelle: "moteur-regles", utilisateurId: null },
    ]);
  });

  it("un collaborateur ne peut pas écrire un déclenchement, même pour sa propre entité", async () => {
    const client = await creerClient({ nom: "Triche SA", consentement: "signe" });
    const evenement = await creerEvenement(client.id, "salarie_sortie", {
      nom: "X",
      dateSortie: "2026-11-01",
    });
    const regle = await migrator.regle.findUniqueOrThrow({
      where: { code: "sortie_salarie_annonce_lpp_laa" },
    });
    await expect(
      dbPour(courtier.contexte).declenchementRegle.create({
        data: {
          regleId: regle.id,
          evenementId: evenement.id,
          clientId: client.id,
          entiteCibleId: entites.courtage.id,
          statut: "ignore_condition",
        },
      }),
    ).rejects.toThrow();
    const ctxService: ContexteAcces = { type: "service", libelle: "windmill" };
    // Le service d'intégration (Windmill) ne traite pas non plus : il dépose l'événement, le moteur décide.
    expect(await dbPour(ctxService).evenementMetier.count({ where: { id: evenement.id } })).toBe(1);
  });
});
