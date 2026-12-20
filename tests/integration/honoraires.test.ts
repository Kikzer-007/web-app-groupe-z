import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { UtilisateurConnecte } from "@/lib/auth/session";
import { droitsDeFiche, SELECTION_DROITS } from "@/lib/authz/chargement";
import { transactionPour, type ContexteAcces } from "@/lib/db";
import { schemaHonoraire, totalHonoraires } from "@/lib/finances/regles";
import {
  changerStatutHonoraire,
  chargerHonoraires,
  chargerHonorairesMandat,
  enregistrerHonoraire,
  lire,
  messageHonoraire,
} from "@/lib/finances/service";
import { fermer, insererReferentiels, migrator, viderTables } from "./aide";

/**
 * FMS lot 3, étape 3.1 : honoraires facturés, vérifiés en base (qui les
 * saisit, qui les lit, entité posée par la base, prestation du mandat,
 * numéro unique, annulation hors total, journal, module fermé).
 */

const systeme: ContexteAcces = { type: "systeme", libelle: "test-honoraires" };

async function connecte(utilisateurId: string): Promise<UtilisateurConnecte> {
  const fiche = await transactionPour(systeme, (tx) =>
    tx.utilisateur.findUniqueOrThrow({
      where: { id: utilisateurId },
      select: { ...SELECTION_DROITS, email: true, prenom: true, nom: true },
    }),
  );
  const inactifs = await migrator.module.findMany({ where: { actif: false } });
  const { roles, entites, permissions, perimetres } = droitsDeFiche(
    fiche,
    inactifs.map((m) => m.code),
  );
  return {
    id: utilisateurId,
    email: fiche.email,
    prenom: fiche.prenom,
    nom: fiche.nom,
    actif: true,
    roles,
    entites,
    permissions,
    libellesRoles: roles,
    perimetres,
    superAdmin: false,
    methodeConnexion: "microsoft",
    doubleAuthentificationAConfigurer: false,
    permissionsSupplementaires: [],
    sessionId: "session-test",
    contexte: { type: "utilisateur", utilisateurId, roles, entites, permissions, perimetres },
  };
}

const saisie = (brut: Record<string, string>) => schemaHonoraire.parse(brut);

async function ecrire(
  u: UtilisateurConnecte,
  fn: Parameters<typeof lire<unknown>>[1],
): Promise<string | null> {
  return lire(u, fn).then(
    () => null,
    (e: unknown) => messageHonoraire(e),
  );
}

describe("honoraires facturés", () => {
  const u: Record<string, UtilisateurConnecte> = {};
  let mandatId: string;
  let comptabilite: string;
  let tva: string;

  beforeAll(async () => {
    await viderTables();
    const ref = await insererReferentiels();
    for (const [cle, role] of [
      ["direction", "direction"],
      ["backoffice", "back_office"],
      ["resp", "fiduciaire"],
      ["membre", "fiduciaire"],
      ["courtier", "courtier"],
    ] as const) {
      const cree = await migrator.utilisateur.create({
        data: {
          email: `${cle}@honoraires.test`,
          nom: "Test",
          prenom: cle,
          actif: true,
          roles: { create: { roleId: ref.roles[role]!.id } },
        },
      });
      u[cle] = await connecte(cree.id);
    }
    const clientId = (
      await migrator.client.create({
        data: { numeroGroupe: "Z-000902", type: "societe", nom: "Fiduciaire Fictive Sàrl" },
      })
    ).id;
    const prestation = async (code: string) =>
      (
        await migrator.prestation.create({
          data: { code, libelle: code, entiteId: ref.entites.fiduciaire.id },
        })
      ).id;
    comptabilite = await prestation("comptabilite");
    tva = await prestation("tva");
    mandatId = (
      await migrator.mandat.create({
        data: {
          clientId,
          entiteId: ref.entites.fiduciaire.id,
          modeFacturation: "temps_passe",
          membres: {
            create: [
              { utilisateurId: u.resp!.id, role: "responsable" },
              { utilisateurId: u.membre!.id, role: "collaborateur" },
            ],
          },
          prestations: { create: [{ prestationId: comptabilite }] },
        },
      })
    ).id;
  });

  afterAll(async () => {
    await viderTables();
    await fermer();
  });

  it("le back-office saisit par numéro de mandat ; la base pose l'entité et l'auteur", async () => {
    const numero = (await migrator.mandat.findUniqueOrThrow({ where: { id: mandatId } })).numero;
    expect(
      await ecrire(u.backoffice!, (tx) =>
        enregistrerHonoraire(
          tx,
          saisie({
            mandatNumero: numero.toLowerCase(),
            dateFacture: "2026-03-31",
            montant: "1'200",
            numeroFacture: "FZ-2026-0001",
          }),
        ),
      ),
    ).toBeNull();
    const [h] = await lire(u.backoffice!, (tx) => chargerHonorairesMandat(tx, mandatId, 2026));
    expect(h).toMatchObject({ statut: "facture", numeroFacture: "FZ-2026-0001", source: "saisie" });
    expect(h!.entite.code).toBe("fiduciaire");
    expect(h!.modifiePar?.prenom).toBe("backoffice");
    // La direction saisit une note de crédit, sur une prestation du mandat.
    expect(
      await ecrire(u.direction!, (tx) =>
        enregistrerHonoraire(
          tx,
          saisie({
            mandatId,
            dateFacture: "2026-04-15",
            montant: "-200",
            prestationId: comptabilite,
            periodeDu: "2026-01-01",
            periodeAu: "2026-03-31",
          }),
        ),
      ),
    ).toBeNull();
    const liste = await lire(u.direction!, (tx) => chargerHonoraires(tx, { annee: 2026 }, 100));
    expect(totalHonoraires(liste)).toBe(1000);
  });

  it("le responsable lit les honoraires de son mandat sans pouvoir en saisir ; un membre et un courtier ne voient rien", async () => {
    expect(await lire(u.resp!, (tx) => tx.honoraire.count())).toBe(2);
    expect(
      await ecrire(u.resp!, (tx) =>
        enregistrerHonoraire(tx, saisie({ mandatId, dateFacture: "2026-05-01", montant: "10" })),
      ),
    ).toMatch(/Modification refusée/);
    expect(await lire(u.membre!, (tx) => tx.honoraire.count())).toBe(0);
    expect(await lire(u.courtier!, (tx) => tx.honoraire.count())).toBe(0);
    expect(
      await ecrire(u.courtier!, (tx) =>
        enregistrerHonoraire(tx, saisie({ mandatId, dateFacture: "2026-05-01", montant: "10" })),
      ),
    ).toBe("Aucun mandat visible ne porte ce numéro.");
  });

  it("refuse une prestation hors du mandat, un numéro de facture en double, un montant nul", async () => {
    expect(
      await ecrire(u.direction!, (tx) =>
        enregistrerHonoraire(
          tx,
          saisie({ mandatId, dateFacture: "2026-05-01", montant: "10", prestationId: tva }),
        ),
      ),
    ).toBe("Cette prestation ne fait pas partie du mandat.");
    expect(
      await ecrire(u.direction!, (tx) =>
        enregistrerHonoraire(
          tx,
          saisie({
            mandatId,
            dateFacture: "2026-05-01",
            montant: "10",
            numeroFacture: "FZ-2026-0001",
          }),
        ),
      ),
    ).toBe("Ce numéro de facture existe déjà pour cette entité.");
    expect(
      schemaHonoraire.safeParse({ mandatId, dateFacture: "2026-05-01", montant: "0" }).success,
    ).toBe(false);
  });

  it("une facture annulée reste visible et sort du total ; le journal masque le montant", async () => {
    const [facture] = await lire(u.backoffice!, (tx) =>
      tx.honoraire.findMany({ where: { numeroFacture: "FZ-2026-0001" } }),
    );
    expect(
      await ecrire(u.backoffice!, (tx) => changerStatutHonoraire(tx, facture!.id, "annule")),
    ).toBeNull();
    const liste = await lire(u.direction!, (tx) => chargerHonoraires(tx, { annee: 2026 }, 100));
    expect(liste).toHaveLength(2);
    expect(totalHonoraires(liste)).toBe(-200);
    const filtre = await lire(u.direction!, (tx) =>
      chargerHonoraires(tx, { annee: 2026, statut: "annule" }, 100),
    );
    expect(filtre.map((l) => l.numeroFacture)).toEqual(["FZ-2026-0001"]);
    const journal = await migrator.journalAudit.findMany({ where: { ressource: "honoraire" } });
    expect(journal.length).toBeGreaterThanOrEqual(3);
    const texte = JSON.stringify(journal.map((j) => [j.avant, j.apres]));
    expect(texte).not.toContain("1200");
    expect(texte).toContain("(masqué)");
    expect(journal.every((j) => j.clientId !== null)).toBe(true);
  });

  it("un module fermé cache les honoraires et refuse la saisie", async () => {
    await migrator.module.update({ where: { code: "finances" }, data: { actif: false } });
    try {
      const direction = await connecte(u.direction!.id);
      expect(direction.permissions).not.toContain("honoraire.saisir");
      expect(await lire(direction, (tx) => tx.honoraire.count())).toBe(0);
      expect(await lire(u.resp!, (tx) => tx.honoraire.count())).toBe(0);
      expect(
        await ecrire(u.backoffice!, (tx) =>
          enregistrerHonoraire(tx, saisie({ mandatId, dateFacture: "2026-06-01", montant: "5" })),
        ),
      ).toMatch(/Modification refusée/);
    } finally {
      await migrator.module.update({ where: { code: "finances" }, data: { actif: true } });
    }
  });
});
