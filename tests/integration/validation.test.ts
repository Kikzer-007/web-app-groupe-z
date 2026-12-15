import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { EntiteCode } from "@/generated/prisma/enums";
import type { CodeRoleDepart } from "@/lib/authz/permissions";
import type { UtilisateurConnecte } from "@/lib/auth/session";
import { permissionsEffectives } from "@/lib/authz/decider";
import { dbPour, type ContexteAcces } from "@/lib/db";
import { prismaBase } from "@/lib/db/client";
import { CATALOGUE_REGLES } from "@/lib/regles/catalogue";
import { traiterEvenement } from "@/lib/regles/executer";
import {
  chargerElement,
  chargerElementsClient,
  chargerFile,
  chargerOrdres,
  creerElementManuel,
  mettreAJourOrdre,
  proposerDepuisFiche,
  traiterElement,
} from "@/lib/validation/service";
import { fermer, insererReferentiels, migrator, viderTables } from "./aide";

/**
 * Phase 3, étape 6 : cycle complet de la file de validation sous RLS.
 * Règle → élément à traiter → valider, modifier ou rejeter → ordre externe
 * figé → retour de Windmill (confirmation, échec et retour dans la file).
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

const SERVICE = { type: "service" as const, libelle: "windmill" };
const PRIME = { montant: 1200, dateFacture: "2026-11-01", assureur: "Assureur Fictif" };
let compteur = 0;

describe("file de validation et ordres externes", () => {
  let fiduciaire: UtilisateurConnecte;
  let courtier: UtilisateurConnecte;
  let admin: UtilisateurConnecte;
  let entites: Awaited<ReturnType<typeof insererReferentiels>>["entites"];
  let clientId: string;

  async function evenementPrime(client: string) {
    return migrator.evenementMetier.create({
      data: {
        type: "prime_facturee",
        clientId: client,
        entiteSourceId: entites.courtage.id,
        source: "brokinsoft",
        cleExterne: `prime:${++compteur}`,
        donnees: PRIME,
        survenuLe: new Date("2026-11-15T00:00:00Z"),
      },
      select: { id: true },
    });
  }

  async function elementPropose(client = clientId): Promise<string> {
    const e = await evenementPrime(client);
    const bilan = await traiterEvenement(e.id);
    expect(bilan.declenchements).toEqual([
      { regle: "prime_facturee_piece_comptable", statut: "cree" },
    ]);
    const declenchement = await migrator.declenchementRegle.findFirstOrThrow({
      where: { evenementId: e.id },
      select: { resultatType: true, resultatId: true },
    });
    expect(declenchement.resultatType).toBe("element_validation");
    return declenchement.resultatId ?? "";
  }

  beforeAll(async () => {
    await viderTables();
    const referentiels = await insererReferentiels();
    entites = referentiels.entites;
    const creer = (email: string, role: CodeRoleDepart) =>
      migrator.utilisateur.create({
        data: {
          email,
          nom: "Test",
          prenom: email.split("@")[0] ?? "",
          roles: { create: { roleId: referentiels.roles[role]!.id } },
          actif: true,
        },
      });
    fiduciaire = connecte(await creer("fiduciaire@test.local", "fiduciaire"), "fiduciaire", [
      "fiduciaire",
    ]);
    courtier = connecte(await creer("courtier@test.local", "courtier"), "courtier", ["courtage"]);
    admin = connecte(await creer("admin@test.local", "administrateur"), "administrateur", []);
    await migrator.texteConsentement.create({
      data: {
        code: "partage_intra_groupe",
        version: 1,
        titre: "Partage intra-groupe",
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
    const texte = await migrator.texteConsentement.findFirstOrThrow({
      where: { code: "partage_intra_groupe" },
    });
    const client = await migrator.client.create({
      data: {
        numeroGroupe: "Z-000001",
        type: "societe",
        nom: "Prime SA",
        raisonSociale: "Prime SA",
        adresseRue: "Rue du Lac",
        adresseNumero: "7",
        npa: "1003",
        localite: "Lausanne",
        pays: "CH",
        langue: "fr",
        email: "contact@prime-sa.test",
        statut: "actif",
        entites: {
          create: [
            { entiteId: entites.fiduciaire.id, statut: "actif", services: ["comptabilite"] },
            { entiteId: entites.courtage.id, statut: "actif", services: ["assurances_choses"] },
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
      select: { id: true },
    });
    clientId = client.id;
  });

  afterAll(async () => {
    await prismaBase.$disconnect();
    await fermer();
  });

  it("la règle « prime facturée » (active par défaut) crée une pièce à valider, visible de la fiduciaire seulement", async () => {
    expect(
      CATALOGUE_REGLES.find((r) => r.code === "prime_facturee_piece_comptable")?.activeParDefaut,
    ).toBeUndefined();
    const id = await elementPropose();
    const file = await chargerFile(dbPour(fiduciaire.contexte), { statut: "a_traiter" });
    expect(file.map((e) => e.id)).toEqual([id]);
    expect(file[0]).toMatchObject({
      type: "piece_comptable",
      origine: "regle",
      resume: "Prime Assureur Fictif · CHF 1'200.00 · 6300 / 2000",
      echec: null,
    });
    // Le courtier (entité source de l'événement) ne voit pas la file de la fiduciaire.
    expect(await chargerFile(dbPour(courtier.contexte), { statut: "a_traiter" })).toEqual([]);
    expect(await chargerElement(dbPour(courtier.contexte), id)).toBeNull();
    const detail = await chargerElement(dbPour(fiduciaire.contexte), id);
    expect(detail?.declenchement?.regle.code).toBe("prime_facturee_piece_comptable");
    expect(detail?.declenchement?.evenement.type).toBe("prime_facturee");
  });

  it("valider fige un ordre en attente avec la charge utile, le valideur et l'horodatage ; le courtier ne peut pas valider", async () => {
    const id = await elementPropose();
    const refus = await traiterElement(courtier, { elementId: id, action: "valider" }, {});
    expect(refus).toEqual({ ok: false, erreur: "Élément introuvable ou déjà traité." });

    const resultat = await traiterElement(fiduciaire, { elementId: id, action: "valider" }, {});
    expect(resultat).toEqual({
      ok: true,
      id,
      message: "Élément validé : ordre Abacus en attente.",
    });
    const element = await migrator.elementValidation.findUniqueOrThrow({
      where: { id },
      include: { ordre: true },
    });
    expect(element).toMatchObject({
      statut: "valide",
      traiteParId: fiduciaire.id,
      donneesCorrigees: null,
    });
    expect(element.traiteLe).toBeInstanceOf(Date);
    expect(element.ordre).toMatchObject({
      systeme: "abacus",
      type: "piece_comptable",
      statut: "en_attente",
      approuveParId: fiduciaire.id,
      tentatives: 0,
      clientId,
    });
    expect(element.ordre?.chargeUtile).toEqual({
      version: 1,
      systeme: "abacus",
      type: "piece_comptable",
      client: { id: clientId, numeroGroupe: "Z-000001", nom: "Prime SA", identifiantAbacus: null },
      donnees: {
        date: "2026-11-01",
        libelle: "Prime Assureur Fictif",
        compteDebit: "6300",
        compteCredit: "2000",
        montant: 1200,
        codeTva: "exonere",
        reference: null,
      },
      element: { id, origine: "regle" },
    });
    // Déjà traité : une seconde validation est refusée.
    expect((await traiterElement(fiduciaire, { elementId: id, action: "valider" }, {})).ok).toBe(
      false,
    );
  });

  it("modifier garde le diff et envoie les données corrigées ; rejeter ne crée jamais d'ordre", async () => {
    const id = await elementPropose();
    const corrige = await traiterElement(
      fiduciaire,
      { elementId: id, action: "modifier" },
      {
        "donnees.date": "2026-11-01",
        "donnees.libelle": "Prime Assureur Fictif RC",
        "donnees.compteDebit": "6300",
        "donnees.compteCredit": "2000",
        "donnees.montant": "1'250.00",
        "donnees.codeTva": "exonere",
        "donnees.reference": "",
      },
    );
    expect(corrige).toEqual({
      ok: true,
      id,
      message: "Élément corrigé (2 champs) et validé : ordre Abacus en attente.",
    });
    const modifie = await migrator.elementValidation.findUniqueOrThrow({
      where: { id },
      include: { ordre: { select: { chargeUtile: true } } },
    });
    expect(modifie.statut).toBe("modifie");
    expect(modifie.donnees).toMatchObject({ libelle: "Prime Assureur Fictif", montant: 1200 });
    expect(modifie.donneesCorrigees).toMatchObject({
      libelle: "Prime Assureur Fictif RC",
      montant: 1250,
    });
    expect(modifie.ordre?.chargeUtile).toMatchObject({ donnees: { montant: 1250 } });

    // Une correction invalide est refusée et ne change rien.
    const autre = await elementPropose();
    const invalide = await traiterElement(
      fiduciaire,
      { elementId: autre, action: "modifier" },
      { "donnees.date": "2026-11-01", "donnees.libelle": "x", "donnees.montant": "-5" },
    );
    expect(invalide.ok).toBe(false);
    const ordresAvant = await migrator.ordreExterne.count();
    const rejet = await traiterElement(
      fiduciaire,
      { elementId: autre, action: "rejeter", motif: "Prime déjà comptabilisée" },
      {},
    );
    expect(rejet).toEqual({
      ok: true,
      id: autre,
      message: "Élément rejeté : aucun ordre n'est créé.",
    });
    expect(await migrator.ordreExterne.count()).toBe(ordresAvant);
    const rejete = await migrator.elementValidation.findUniqueOrThrow({ where: { id: autre } });
    expect(rejete).toMatchObject({
      statut: "rejete",
      motif: "Prime déjà comptabilisée",
      traiteParId: fiduciaire.id,
      ordreExterneId: null,
    });
    const journal = await migrator.journalAudit.findMany({
      where: { ressource: "element_validation", ressourceId: autre },
      orderBy: { horodatage: "asc" },
      select: { action: true, acteurType: true, acteurLibelle: true, utilisateurId: true },
    });
    expect(journal.map((j) => [j.action, j.acteurType])).toEqual([
      ["creation", "systeme"],
      ["modification", "utilisateur"],
    ]);
    expect(journal[1]?.utilisateurId).toBe(fiduciaire.id);
  });

  it("Windmill lit les ordres en attente, les prend en charge et les confirme ; un échec ramène l'élément dans la file avec le message", async () => {
    const id = await elementPropose();
    await traiterElement(fiduciaire, { elementId: id, action: "valider" }, {});
    const element = await migrator.elementValidation.findUniqueOrThrow({ where: { id } });
    const ordreId = element.ordreExterneId ?? "";

    const dbService = dbPour(SERVICE);
    const enAttente = await chargerOrdres(dbService, { statut: "en_attente", limite: 100 });
    expect(enAttente.map((o) => o.id)).toContain(ordreId);
    expect(enAttente.find((o) => o.id === ordreId)?.approuvePar).toEqual({
      prenom: "fiduciaire",
      nom: "Test",
    });

    const prise = await mettreAJourOrdre(SERVICE, ordreId, {
      statut: "pris_en_charge",
      windmillJobId: "job-1",
    });
    expect(prise).toEqual({
      ok: true,
      ordre: { id: ordreId, statut: "pris_en_charge", tentatives: 1 },
    });
    const echec = await mettreAJourOrdre(SERVICE, ordreId, {
      statut: "echec",
      message: "Compte 6300 inconnu dans le mandant",
    });
    expect(echec).toMatchObject({ ok: true, ordre: { statut: "echec", tentatives: 1 } });
    // Terminal : plus de transition.
    expect(
      await mettreAJourOrdre(SERVICE, ordreId, { statut: "confirme", identifiant: "x" }),
    ).toEqual({ ok: false, erreur: "transition_interdite", de: "echec" });
    expect(
      await mettreAJourOrdre(SERVICE, "0193a000-0000-7000-8000-000000000009", {
        statut: "pris_en_charge",
      }),
    ).toEqual({ ok: false, erreur: "introuvable" });

    // L'élément est revenu dans la file, avec le message d'Abacus.
    const file = await chargerFile(dbPour(fiduciaire.contexte), { statut: "a_traiter" });
    const revenu = file.find((e) => e.id === id);
    expect(revenu).toMatchObject({
      statut: "a_traiter",
      echec: "Compte 6300 inconnu dans le mandant",
    });
    expect(await migrator.elementValidation.findUniqueOrThrow({ where: { id } })).toMatchObject({
      traiteParId: null,
      traiteLe: null,
      ordreExterneId: ordreId,
    });

    // Revalidée après correction du compte : nouvel ordre, puis confirmation avec l'identifiant Abacus.
    const corrige = await traiterElement(
      fiduciaire,
      { elementId: id, action: "modifier" },
      {
        "donnees.date": "2026-11-01",
        "donnees.libelle": "Prime Assureur Fictif",
        "donnees.compteDebit": "6310",
        "donnees.compteCredit": "2000",
        "donnees.montant": "1200",
        "donnees.codeTva": "exonere",
      },
    );
    expect(corrige.ok).toBe(true);
    const relance = await migrator.elementValidation.findUniqueOrThrow({ where: { id } });
    expect(relance.ordreExterneId).not.toBe(ordreId);
    const confirme = await mettreAJourOrdre(SERVICE, relance.ordreExterneId ?? "", {
      statut: "confirme",
      identifiant: "P-2026-0042",
    });
    expect(confirme).toMatchObject({ ok: true, ordre: { statut: "confirme", tentatives: 1 } });
    const ordre = await migrator.ordreExterne.findUniqueOrThrow({
      where: { id: relance.ordreExterneId ?? "" },
    });
    expect(ordre.reponse).toEqual({ identifiant: "P-2026-0042" });
    expect(ordre.confirmeLe).toBeInstanceOf(Date);
    expect(ordre.chargeUtile).toMatchObject({ donnees: { compteDebit: "6310" } });

    // L'administrateur (sync.lire) voit les ordres ; le courtier, aucun.
    const vusAdmin = await chargerOrdres(dbPour(admin.contexte), { limite: 100 });
    expect(vusAdmin.map((o) => o.id)).toEqual(expect.arrayContaining([ordreId, ordre.id]));
    expect(await chargerOrdres(dbPour(courtier.contexte), { limite: 100 })).toEqual([]);
    // Le service ne modifie pas les éléments à la place d'un collaborateur : la mise à jour passe par l'ordre.
    const fiche = await chargerElementsClient(dbPour(fiduciaire.contexte), clientId);
    expect(fiche.find((e) => e.id === id)?.statut).toBe("modifie");
  });

  it("saisie manuelle : pièce ou valeur de salaire depuis l'écran, adresse et débiteur depuis la fiche", async () => {
    const piece = await creerElementManuel(
      fiduciaire,
      { clientNumero: "Z-000001", type: "piece_comptable" },
      {
        "donnees.date": "2026-12-01",
        "donnees.libelle": "Honoraires",
        "donnees.compteDebit": "1100",
        "donnees.compteCredit": "3400",
        "donnees.montant": "500",
        "donnees.codeTva": "normal",
      },
    );
    expect(piece).toMatchObject({
      ok: true,
      message: "Pièce comptable ajoutée à la file de validation.",
    });
    expect(
      await creerElementManuel(
        fiduciaire,
        { clientNumero: "Z-000999", type: "piece_comptable" },
        {},
      ),
    ).toMatchObject({ ok: false });

    const adresse = await proposerDepuisFiche(fiduciaire, clientId, "adresse_abacus");
    expect(adresse).toMatchObject({ ok: true });
    const doublon = await proposerDepuisFiche(fiduciaire, clientId, "adresse_abacus");
    expect(doublon).toEqual({
      ok: false,
      erreur: "Une proposition « Adresse Abacus » attend déjà dans la file de validation.",
    });
    const sansIdentifiant = await proposerDepuisFiche(fiduciaire, clientId, "debiteur_abacus");
    expect(sansIdentifiant).toEqual({
      ok: false,
      erreur: "Aucun identifiant Abacus sur la fiche : créez d'abord l'adresse.",
    });
    await migrator.identifiantExterne.create({
      data: { clientId, systeme: "abacus", identifiant: "A-4711", entiteId: entites.fiduciaire.id },
    });
    const debiteur = await proposerDepuisFiche(fiduciaire, clientId, "debiteur_abacus");
    expect(debiteur).toMatchObject({ ok: true });
    const elements = await migrator.elementValidation.findMany({
      where: { clientId, origine: "manuelle" },
      select: { type: true, donnees: true, creeParId: true },
      orderBy: { createdAt: "asc" },
    });
    expect(elements.map((e) => e.type)).toEqual([
      "piece_comptable",
      "adresse_abacus",
      "debiteur_abacus",
    ]);
    expect(elements[1]?.donnees).toMatchObject({ nom: "Prime SA", rue: "Rue du Lac", npa: "1003" });
    expect(elements[2]?.donnees).toEqual({
      nom: "Prime SA",
      numeroAdresse: "A-4711",
      conditionsPaiement: 30,
      devise: "CHF",
    });
    expect(elements.every((e) => e.creeParId === fiduciaire.id)).toBe(true);
    // Valider l'adresse : la charge utile porte l'identifiant Abacus connu.
    const adresseId = (
      await migrator.elementValidation.findFirstOrThrow({
        where: { clientId, type: "adresse_abacus" },
      })
    ).id;
    await traiterElement(fiduciaire, { elementId: adresseId, action: "valider" }, {});
    const ordre = await migrator.ordreExterne.findFirstOrThrow({
      where: { type: "adresse_abacus" },
    });
    expect(ordre.chargeUtile).toMatchObject({ client: { identifiantAbacus: "A-4711" } });
    // Le courtier ne peut pas proposer : RLS refuse l'insertion.
    await expect(proposerDepuisFiche(courtier, clientId, "adresse_abacus")).rejects.toThrow();
  });

  it("une valeur de salaire n'est visible et traitable qu'avec la sensibilité « salaire »", async () => {
    const salaire = await creerElementManuel(
      fiduciaire,
      { clientNumero: "Z-000001", type: "valeur_salaire" },
      {
        "donnees.matricule": "42",
        "donnees.genreSalaire": "1000",
        "donnees.montant": "500",
        "donnees.periode": "2026-11",
      },
    );
    expect(salaire.ok).toBe(true);
    const permissions = fiduciaire.permissions.filter((p) => p !== "sensibilite.salaire.lire");
    const sansSensibilite: ContexteAcces = {
      type: "utilisateur",
      utilisateurId: fiduciaire.id,
      roles: ["fiduciaire"],
      entites: ["fiduciaire"],
      permissions,
    };
    const file = await chargerFile(dbPour(sansSensibilite), {
      statut: "a_traiter",
      type: "valeur_salaire",
    });
    expect(file).toEqual([]);
    expect(
      (
        await chargerFile(dbPour(fiduciaire.contexte), {
          statut: "a_traiter",
          type: "valeur_salaire",
        })
      ).length,
    ).toBe(1);
  });
});
