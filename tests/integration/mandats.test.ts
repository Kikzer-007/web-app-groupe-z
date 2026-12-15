import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { droitsDeFiche, SELECTION_DROITS } from "@/lib/authz/chargement";
import { dbPour, transactionPour, type ContexteAcces } from "@/lib/db";
import { filtreMandats, lireFiltres } from "@/lib/mandats/portefeuille";
import { chargerPortefeuille } from "@/lib/mandats/service";
import { fermer, insererReferentiels, migrator, viderTables } from "./aide";

/**
 * FMS lot 1, étape 1.2 : mandats, prestations et équipe, vérifiés en base
 * (docs/plans/fms-lot-1.md § 4, 5 et 9). Chaque règle est testée par son
 * refus : la base, pas l'écran, est la dernière barrière.
 */

const systeme: ContexteAcces = { type: "systeme", libelle: "test-mandats" };
type ContexteUtilisateur = Extract<ContexteAcces, { type: "utilisateur" }>;

async function contexteDe(utilisateurId: string): Promise<ContexteUtilisateur> {
  const [fiche, inactifs] = await transactionPour(systeme, (tx) =>
    Promise.all([
      tx.utilisateur.findUniqueOrThrow({ where: { id: utilisateurId }, select: SELECTION_DROITS }),
      tx.module.findMany({ where: { actif: false }, select: { code: true } }),
    ]),
  );
  const { roles, entites, permissions, perimetres } = droitsDeFiche(
    fiche,
    inactifs.map((m) => m.code),
  );
  return { type: "utilisateur", utilisateurId, roles, entites, permissions, perimetres };
}

describe("mandats", () => {
  let ref: Awaited<ReturnType<typeof insererReferentiels>>;
  const u: Record<string, string> = {};
  let client: string;
  let autreClient: string;
  let comptabilite: string;
  let bouclement: string;
  let prestationCourtage: string;

  const creerUtilisateur = async (cle: string, roles: string[]) => {
    u[cle] = (
      await migrator.utilisateur.create({
        data: {
          email: `${cle}@mandats.test`,
          nom: "Test",
          prenom: cle,
          actif: true,
          roles: { create: roles.map((code) => ({ roleId: ref.roles[code]!.id })) },
        },
      })
    ).id;
  };
  const db = async (cle: string) => dbPour(await contexteDe(u[cle]!));

  /** Mandat préparé par `cle`, avec `responsable` et d'autres membres. */
  const preparer = async (
    cle: string,
    options: { client?: string; responsable?: string; membres?: string[] } = {},
  ) =>
    (await db(cle)).mandat.create({
      data: {
        clientId: options.client ?? client,
        entiteId: ref.entites.fiduciaire.id,
        creeParId: u[cle]!,
        membres: {
          create: [
            ...(options.responsable
              ? [{ utilisateurId: u[options.responsable]!, role: "responsable" as const }]
              : []),
            ...(options.membres ?? []).map((m) => ({
              utilisateurId: u[m]!,
              role: "collaborateur" as const,
            })),
          ],
        },
      },
    });

  const activer = async (cle: string, id: string) =>
    (await db(cle)).mandat.update({
      where: { id },
      data: { statut: "actif", debut: new Date("2026-01-01") },
    });

  beforeAll(async () => {
    await viderTables();
    ref = await insererReferentiels();
    await creerUtilisateur("resp", ["fiduciaire"]);
    await creerUtilisateur("membre", ["fiduciaire"]);
    await creerUtilisateur("collegue", ["fiduciaire"]);
    await creerUtilisateur("courtier", ["courtier"]);
    await creerUtilisateur("backoffice", ["back_office"]);
    await creerUtilisateur("direction", ["direction"]);
    await creerUtilisateur("admin", ["administrateur"]);
    client = (
      await migrator.client.create({
        data: { numeroGroupe: "Z-000501", type: "societe", nom: "Atelier Fictif SA" },
      })
    ).id;
    autreClient = (
      await migrator.client.create({
        data: { numeroGroupe: "Z-000502", type: "societe", nom: "Bureau Fictif Sàrl" },
      })
    ).id;
    const prestation = async (code: string, entite: "fiduciaire" | "courtage") =>
      (
        await migrator.prestation.create({
          data: { code, libelle: code, entiteId: ref.entites[entite].id },
        })
      ).id;
    comptabilite = await prestation("comptabilite", "fiduciaire");
    bouclement = await prestation("bouclement", "fiduciaire");
    prestationCourtage = await prestation("analyse", "courtage");
  });

  afterAll(async () => {
    await viderTables();
    await fermer();
  });

  describe("création et numérotation", () => {
    it("un fiduciaire prépare un mandat numéroté M-000000 ; jamais créé déjà actif", async () => {
      const mandat = await preparer("resp", { responsable: "resp" });
      expect(mandat.numero).toMatch(/^M-\d{6}$/);
      expect(mandat.statut).toBe("en_preparation");
      await expect(
        (await db("resp")).mandat.create({
          data: {
            clientId: autreClient,
            entiteId: ref.entites.fiduciaire.id,
            creeParId: u["resp"]!,
            statut: "actif",
            debut: new Date("2026-01-01"),
          },
        }),
      ).rejects.toThrow();
      await migrator.mandat.delete({ where: { id: mandat.id } });
    });

    it("un courtier ne crée ni ne voit un mandat fiduciaire ; le back-office le lit seulement", async () => {
      const mandat = await preparer("resp", { responsable: "resp" });
      await expect(preparer("courtier", { client: autreClient })).rejects.toThrow();
      expect(await (await db("courtier")).mandat.count()).toBe(0);
      expect(await (await db("courtier")).mandatMembre.count()).toBe(0);
      expect(await (await db("backoffice")).mandat.count({ where: { id: mandat.id } })).toBe(1);
      const { count } = await (
        await db("backoffice")
      ).mandat.updateMany({ where: { id: mandat.id }, data: { remarques: "Essai" } });
      expect(count).toBe(0);
      // L'administrateur ne lit pas les données clients…
      expect(await (await db("admin")).mandat.count()).toBe(1); // …sauf par la nLPD.
      await migrator.mandat.delete({ where: { id: mandat.id } });
    });
  });

  describe("garde-fous", () => {
    it("un seul mandat en cours par client et par entité ; un nouveau après la fin", async () => {
      const premier = await preparer("resp", { responsable: "resp" });
      await expect(preparer("resp", { responsable: "resp" })).rejects.toThrow();
      await activer("resp", premier.id);
      await (
        await db("resp")
      ).mandat.update({
        where: { id: premier.id },
        data: { statut: "termine", fin: new Date("2026-06-30"), motifStatut: "Fin du mandat" },
      });
      const second = await preparer("resp", { responsable: "resp" });
      expect(second.numero).not.toBe(premier.numero);
      await migrator.mandat.deleteMany({ where: { id: { in: [premier.id, second.id] } } });
    });

    it("pas d'activation sans responsable ; prestation et membre de l'entité seulement", async () => {
      const mandat = await preparer("resp", { membres: ["membre"] });
      await expect(activer("resp", mandat.id)).rejects.toThrow();
      const base = await db("resp");
      await base.mandatPrestation.create({
        data: { mandatId: mandat.id, prestationId: comptabilite },
      });
      await expect(
        base.mandatPrestation.create({
          data: { mandatId: mandat.id, prestationId: prestationCourtage },
        }),
      ).rejects.toThrow();
      await expect(
        base.mandatMembre.create({
          data: { mandatId: mandat.id, utilisateurId: u["courtier"]!, role: "collaborateur" },
        }),
      ).rejects.toThrow();
      await migrator.mandat.delete({ where: { id: mandat.id } });
    });

    it("transitions admises, motif obligatoire, mandat terminé figé", async () => {
      const mandat = await preparer("resp", { responsable: "resp" });
      const base = await db("resp");
      await expect(
        base.mandat.update({
          where: { id: mandat.id },
          data: { statut: "suspendu", motifStatut: "Essai" },
        }),
      ).rejects.toThrow(); // en préparation → suspendu
      await activer("resp", mandat.id);
      await expect(
        base.mandat.update({ where: { id: mandat.id }, data: { statut: "suspendu" } }),
      ).rejects.toThrow(); // sans motif
      await base.mandat.update({
        where: { id: mandat.id },
        data: { statut: "suspendu", motifStatut: "Décision du client" },
      });
      await base.mandat.update({
        where: { id: mandat.id },
        data: { statut: "termine", fin: new Date("2026-12-31"), motifStatut: "Résiliation" },
      });
      const { count } = await base.mandat.updateMany({
        where: { id: mandat.id },
        data: { remarques: "Après coup" },
      });
      expect(count).toBe(0);
      await expect(
        migrator.$transaction(async (tx) => {
          await tx.$executeRaw`SELECT set_config('app.acteur_type', 'utilisateur', true)`;
          await tx.mandat.update({ where: { id: mandat.id }, data: { statut: "actif" } });
        }),
      ).rejects.toThrow(); // même sans RLS, le trigger refuse
      await migrator.mandat.delete({ where: { id: mandat.id } });
    });
  });

  describe("l'équipe modifie, le responsable et la direction attribuent et clôturent (L1-4)", () => {
    let mandat: string;

    beforeAll(async () => {
      mandat = (await preparer("resp", { responsable: "resp", membres: ["membre"] })).id;
      await activer("resp", mandat);
    });
    afterAll(async () => {
      await migrator.mandat.delete({ where: { id: mandat } });
    });

    const modifier = async (cle: string) =>
      (
        await (
          await db(cle)
        ).mandat.updateMany({ where: { id: mandat }, data: { remarques: `par ${cle}` } })
      ).count;

    it("un membre modifie ; un collègue de la fiduciaire lit sans modifier", async () => {
      expect(await modifier("membre")).toBe(1);
      expect(await modifier("collegue")).toBe(0);
      expect(await (await db("collegue")).mandat.count({ where: { id: mandat } })).toBe(1);
      expect(await modifier("direction")).toBe(1);
      const { count } = await (
        await db("collegue")
      ).mandatPrestation.deleteMany({ where: { mandatId: mandat } });
      expect(count).toBe(0);
      await (
        await db("membre")
      ).mandatPrestation.create({ data: { mandatId: mandat, prestationId: bouclement } });
    });

    it("seuls le responsable et la direction changent l'équipe", async () => {
      await expect(
        (await db("membre")).mandatMembre.create({
          data: { mandatId: mandat, utilisateurId: u["collegue"]!, role: "collaborateur" },
        }),
      ).rejects.toThrow();
      const ajout = await (
        await db("resp")
      ).mandatMembre.create({
        data: { mandatId: mandat, utilisateurId: u["collegue"]!, role: "controleur" },
      });
      await (await db("direction")).mandatMembre.delete({ where: { id: ajout.id } });
    });

    it("le responsable se remplace, il ne se retire pas d'un mandat en cours", async () => {
      const base = await db("resp");
      const responsable = await base.mandatMembre.findFirstOrThrow({
        where: { mandatId: mandat, role: "responsable" },
      });
      await expect(base.mandatMembre.delete({ where: { id: responsable.id } })).rejects.toThrow();
      await expect(
        base.mandatMembre.update({
          where: { id: responsable.id },
          data: { role: "collaborateur" },
        }),
      ).rejects.toThrow();
      // Remplacement par la direction : la ligne change de personne.
      const direction = await db("direction");
      await direction.mandatMembre.deleteMany({
        where: { mandatId: mandat, utilisateurId: u["collegue"]! },
      });
      await direction.mandatMembre.update({
        where: { id: responsable.id },
        data: { utilisateurId: u["collegue"]! },
      });
      await direction.mandatMembre.update({
        where: { id: responsable.id },
        data: { utilisateurId: u["resp"]! },
      });
    });

    it("un membre ne termine pas le mandat ; le responsable oui", async () => {
      await expect(
        (await db("membre")).mandat.update({
          where: { id: mandat },
          data: { statut: "termine", fin: new Date("2026-12-31"), motifStatut: "Essai" },
        }),
      ).rejects.toThrow();
      await (
        await db("resp")
      ).mandat.update({
        where: { id: mandat },
        data: { statut: "en_resiliation", motifStatut: "Résiliation reçue" },
      });
      await (
        await db("resp")
      ).mandat.update({
        where: { id: mandat },
        data: { statut: "termine", fin: new Date("2026-12-31"), motifStatut: "Fin" },
      });
    });
  });

  describe("relation client ↔ entité", () => {
    it("suit le mandat : souhaitée, active, terminée", async () => {
      const relation = () =>
        migrator.clientEntite.findUnique({
          where: {
            clientId_entiteId: { clientId: autreClient, entiteId: ref.entites.fiduciaire.id },
          },
        });
      const mandat = await preparer("resp", { client: autreClient, responsable: "resp" });
      expect((await relation())?.statut).toBe("souhaite");
      await activer("resp", mandat.id);
      expect((await relation())?.statut).toBe("actif");
      await (
        await db("direction")
      ).mandat.update({
        where: { id: mandat.id },
        data: { statut: "termine", fin: new Date("2026-09-30"), motifStatut: "Fin" },
      });
      const fin = await relation();
      expect(fin?.statut).toBe("termine");
      expect(fin?.jusqua?.toISOString().slice(0, 10)).toBe("2026-09-30");
      await migrator.mandat.delete({ where: { id: mandat.id } });
      await migrator.clientEntite.deleteMany({ where: { clientId: autreClient } });
    });
  });

  describe("périmètre « mandats attribués »", () => {
    it("ne montre que les mandats dont on est membre (et celui qu'on prépare)", async () => {
      const avecMembre = await preparer("resp", { responsable: "resp", membres: ["membre"] });
      const sansMembre = await preparer("resp", { client: autreClient, responsable: "resp" });
      await migrator.utilisateurPerimetre.create({
        data: {
          utilisateurId: u["membre"]!,
          module: "mandats",
          perimetre: "mandats_attribues",
          motif: "Test du périmètre",
        },
      });
      const visibles = await (await db("membre")).mandat.findMany({ select: { id: true } });
      expect(visibles.map((m) => m.id)).toEqual([avecMembre.id]);
      expect(await (await db("collegue")).mandat.count()).toBe(2); // périmètre « entité »
      // Préparé par lui, il le voit avant d'y être membre.
      const prepare = await migrator.client.create({
        data: { numeroGroupe: "Z-000503", type: "societe", nom: "Cabinet Fictif SA" },
      });
      const sien = await preparer("membre", { client: prepare.id });
      expect(await (await db("membre")).mandat.count({ where: { id: sien.id } })).toBe(1);
      await migrator.utilisateurPerimetre.deleteMany({ where: { utilisateurId: u["membre"]! } });
      await migrator.mandat.deleteMany({
        where: { id: { in: [avecMembre.id, sansMembre.id, sien.id] } },
      });
      await migrator.client.delete({ where: { id: prepare.id } });
    });
  });

  describe("affectations dérivées de l'équipe (étape 1.4)", () => {
    const affectations = async (clientId: string) =>
      (
        await migrator.affectation.findMany({
          where: { clientId, entiteId: ref.entites.fiduciaire.id },
          select: { utilisateurId: true, role: true },
        })
      )
        .map((a) => `${Object.keys(u).find((k) => u[k] === a.utilisateurId)}:${a.role}`)
        .sort();

    it("l'équipe remplace les affectations saisies ; la saisie manuelle est alors refusée", async () => {
      const prepare = await migrator.client.create({
        data: { numeroGroupe: "Z-000504", type: "societe", nom: "Comptoir Fictif SA" },
      });
      // Avant tout mandat : affectations saisies (ouverture du client).
      await (
        await db("collegue")
      ).affectation.create({
        data: {
          utilisateurId: u["collegue"]!,
          clientId: prepare.id,
          entiteId: ref.entites.fiduciaire.id,
          role: "conseiller_principal",
        },
      });
      const mandat = await preparer("resp", {
        client: prepare.id,
        responsable: "resp",
        membres: ["membre"],
      });
      expect(await affectations(prepare.id)).toEqual([
        "membre:conseiller",
        "resp:conseiller_principal",
      ]);

      await expect(
        (await db("collegue")).affectation.create({
          data: {
            utilisateurId: u["collegue"]!,
            clientId: prepare.id,
            entiteId: ref.entites.fiduciaire.id,
            role: "conseiller",
          },
        }),
      ).rejects.toThrow(/suivent l'équipe de son mandat/);
      await expect(
        (await db("resp")).affectation.deleteMany({ where: { clientId: prepare.id } }),
      ).rejects.toThrow(/suivent l'équipe de son mandat/);

      // Changer l'équipe met les affectations à jour.
      const base = await db("resp");
      const membre = await base.mandatMembre.findFirstOrThrow({
        where: { mandatId: mandat.id, utilisateurId: u["membre"]! },
      });
      await base.mandatMembre.update({ where: { id: membre.id }, data: { role: "gestionnaire" } });
      await base.mandatMembre.create({
        data: { mandatId: mandat.id, utilisateurId: u["collegue"]!, role: "controleur" },
      });
      expect(await affectations(prepare.id)).toEqual([
        "collegue:conseiller",
        "membre:gestionnaire",
        "resp:conseiller_principal",
      ]);
      await base.mandatMembre.delete({ where: { id: membre.id } });
      expect(await affectations(prepare.id)).toEqual([
        "collegue:conseiller",
        "resp:conseiller_principal",
      ]);

      // Le périmètre « clients attribués » suit : le membre retiré ne voit plus le client.
      for (const cle of ["membre", "collegue"]) {
        await migrator.utilisateurPerimetre.create({
          data: {
            utilisateurId: u[cle]!,
            module: "clients",
            perimetre: "clients_attribues",
            motif: "Test du périmètre",
          },
        });
      }
      expect(await (await db("membre")).client.count({ where: { id: prepare.id } })).toBe(0);
      expect(await (await db("collegue")).client.count({ where: { id: prepare.id } })).toBe(1);
      await migrator.utilisateurPerimetre.deleteMany({
        where: { utilisateurId: { in: [u["membre"]!, u["collegue"]!] } },
      });

      // Mandat terminé : les dernières affectations restent ; la saisie redevient libre.
      await activer("resp", mandat.id);
      await base.mandat.update({
        where: { id: mandat.id },
        data: { statut: "termine", fin: new Date("2026-12-31"), motifStatut: "Fin" },
      });
      expect(await affectations(prepare.id)).toEqual([
        "collegue:conseiller",
        "resp:conseiller_principal",
      ]);
      await (
        await db("collegue")
      ).affectation.deleteMany({ where: { clientId: prepare.id, utilisateurId: u["collegue"]! } });

      await migrator.mandat.delete({ where: { id: mandat.id } });
      await migrator.client.delete({ where: { id: prepare.id } });
    });
  });

  describe("portefeuille (étape 1.5)", () => {
    it("les filtres s'exécutent sous RLS et restreignent le périmètre", async () => {
      const equipe = await migrator.equipe.create({
        data: { entiteId: ref.entites.fiduciaire.id, libelle: "Équipe portefeuille" },
      });
      await migrator.collaborateur.updateMany({
        where: { utilisateurId: u["membre"]! },
        data: { equipeId: equipe.id },
      });
      const premier = await preparer("resp", { responsable: "resp", membres: ["membre"] });
      const second = await preparer("resp", { client: autreClient, responsable: "resp" });
      await migrator.mandat.update({
        where: { id: second.id },
        data: { exerciceMoisDebut: 7 },
      });
      await (
        await db("resp")
      ).mandatPrestation.create({
        data: { mandatId: second.id, prestationId: comptabilite, realisePar: "client" },
      });
      const ids = async (cle: string, parametres: Record<string, string>) =>
        (
          await chargerPortefeuille(
            await db(cle),
            filtreMandats(lireFiltres(parametres), u[cle]!),
            1,
            50,
          )
        ).lignes
          .map((m) => m.numero)
          .sort();
      const tous = [premier.numero, second.numero].sort();
      expect(await ids("resp", {})).toEqual(tous);
      expect(await ids("membre", {})).toEqual([premier.numero]);
      expect(await ids("membre", { vue: "tous" })).toEqual(tous);
      expect(await ids("collegue", { vue: "tous", equipe: equipe.id })).toEqual([premier.numero]);
      expect(await ids("resp", { exercice: "7" })).toEqual([second.numero]);
      expect(await ids("resp", { realisePar: "client" })).toEqual([second.numero]);
      expect(await ids("resp", { q: second.numero.replace("-", "").toLowerCase() })).toEqual([
        second.numero,
      ]);
      expect(await ids("resp", { q: "atelier" })).toEqual([premier.numero]);
      expect(await ids("courtier", { vue: "tous" })).toEqual([]);

      await migrator.mandat.deleteMany({ where: { id: { in: [premier.id, second.id] } } });
      await migrator.collaborateur.updateMany({
        where: { utilisateurId: u["membre"]! },
        data: { equipeId: null },
      });
      await migrator.equipe.delete({ where: { id: equipe.id } });
    });
  });

  describe("module Mandats désactivé (recette, point 11)", () => {
    it("mandats fermés ; fiche client et tâches rattachées restent accessibles", async () => {
      const dedie = await migrator.client.create({
        data: {
          numeroGroupe: "Z-000911",
          type: "societe",
          nom: "Module Coupé SA",
          entites: { create: [{ entiteId: ref.entites.fiduciaire.id, statut: "actif" }] },
        },
      });
      const mandat = await preparer("resp", { client: dedie.id, responsable: "resp" });
      await activer("resp", mandat.id);
      const membre = u["resp"]!;
      const tache = await migrator.tache.create({
        data: {
          titre: "Bouclement (module coupé)",
          clientId: mandat.clientId,
          entiteId: mandat.entiteId,
          responsableId: membre,
          creeParId: membre,
        },
      });
      expect(tache.mandatId).toBe(mandat.id);
      expect(await dbPour(await contexteDe(membre)).mandat.count()).toBeGreaterThan(0);
      await migrator.module.update({ where: { code: "mandats" }, data: { actif: false } });
      try {
        const contexte = await contexteDe(membre);
        expect(contexte.permissions.filter((p) => p.startsWith("mandat."))).toEqual([]);
        const base = dbPour(contexte);
        // La base ferme la lecture des mandats, de leurs prestations et de leur équipe.
        expect(await base.mandat.count()).toBe(0);
        expect(await base.mandatMembre.count()).toBe(0);
        expect(await base.mandatPrestation.count()).toBe(0);
        // La fiche client et la tâche restent lisibles ; le rattachement est conservé.
        expect(await base.client.findUnique({ where: { id: mandat.clientId } })).not.toBeNull();
        expect((await base.tache.findUnique({ where: { id: tache.id } }))?.mandatId).toBe(
          mandat.id,
        );
      } finally {
        await migrator.module.update({ where: { code: "mandats" }, data: { actif: true } });
        await migrator.tache.delete({ where: { id: tache.id } });
      }
      expect(await dbPour(await contexteDe(membre)).mandat.count()).toBeGreaterThan(0);
    });
  });

  describe("traçabilité et nLPD", () => {
    it("chaque écriture est journalisée avec le client, l'entité et l'auteur", async () => {
      const mandat = await preparer("resp", { responsable: "resp" });
      const journal = await migrator.journalAudit.findFirstOrThrow({
        where: { ressource: "mandat", ressourceId: mandat.id, action: "creation" },
      });
      expect(journal.clientId).toBe(client);
      expect(journal.entiteId).toBe(ref.entites.fiduciaire.id);
      expect(journal.utilisateurId).toBe(u["resp"]);
      expect(
        await migrator.journalAudit.count({
          where: { ressource: "mandat_membre", action: "creation", clientId: client },
        }),
      ).toBeGreaterThan(0);
      // L'effacement nLPD retire le mandat, même en cours.
      await activer("resp", mandat.id);
      const { count } = await (
        await db("admin")
      ).mandat.deleteMany({ where: { clientId: client } });
      expect(count).toBe(1);
      expect(await (await db("resp")).mandat.deleteMany({})).toEqual({ count: 0 });
    });
  });
});
