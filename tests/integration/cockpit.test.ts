import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { UtilisateurConnecte } from "@/lib/auth/session";
import { droitsDeFiche, SELECTION_DROITS } from "@/lib/authz/chargement";
import { lireFiltresCockpit } from "@/lib/cockpit/regles";
import { chargerCockpit } from "@/lib/cockpit/service";
import { transactionPour, type ContexteAcces } from "@/lib/db";
import { FILTRE_A_COMPLETER } from "@/lib/mandats/portefeuille";
import { fermer, insererReferentiels, migrator, viderTables } from "./aide";

/**
 * FMS lot 4, étape 4.2 : indicateurs du Cockpit. La base renvoie des totaux
 * et décide de la portée : la direction ses entités (finances comprises),
 * un responsable d'équipe les opérations et la capacité de son équipe.
 */

const systeme: ContexteAcces = { type: "systeme", libelle: "test-cockpit" };

const lire = <T>(u: UtilisateurConnecte, fn: Parameters<typeof transactionPour<T>>[1]) =>
  transactionPour(u.contexte, fn);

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

const d = (iso: string) => new Date(`${iso}T00:00:00Z`);
const AUJOURDHUI = d("2026-03-04");
const MARS = lireFiltresCockpit({ type: "mois", p: "2026-03" }, AUJOURDHUI);

describe("cockpit", () => {
  const u: Record<string, UtilisateurConnecte> = {};
  let equipeId: string;

  beforeAll(async () => {
    await viderTables();
    const ref = await insererReferentiels();
    const entiteId = ref.entites.fiduciaire.id;
    for (const [cle, role] of [
      ["direction", "direction"],
      ["resp", "fiduciaire"],
      ["membre", "fiduciaire"],
      ["collegue", "fiduciaire"],
    ] as const) {
      const cree = await migrator.utilisateur.create({
        data: {
          email: `${cle}@cockpit.test`,
          nom: "Test",
          prenom: cle,
          actif: true,
          roles: { create: { roleId: ref.roles[role]!.id } },
        },
      });
      u[cle] = await connecte(cree.id);
    }
    equipeId = (
      await migrator.equipe.create({
        data: { entiteId, libelle: "Révision (test)", responsableId: u.resp!.id },
      })
    ).id;
    await migrator.collaborateur.update({
      where: { utilisateurId: u.membre!.id },
      data: { equipeId },
    });
    const client = await migrator.client.create({
      data: { numeroGroupe: "Z-000907", type: "societe", nom: "Garage Fictif SA" },
    });
    // Un mandat complet et actif, un mandat à compléter.
    const actif = await migrator.mandat.create({
      data: {
        clientId: client.id,
        entiteId,
        modeFacturation: "forfait",
        tvaAssujetti: false,
        logicielTenue: "Logiciel fictif",
        assurances: "externe",
      },
    });
    await migrator.mandatMembre.create({
      data: { mandatId: actif.id, utilisateurId: u.resp!.id, role: "responsable" },
    });
    await migrator.mandat.update({
      where: { id: actif.id },
      data: { statut: "actif", debut: d("2026-01-01") },
    });
    const autre = await migrator.client.create({
      data: { numeroGroupe: "Z-000908", type: "societe", nom: "Boulangerie Fictive Sàrl" },
    });
    await migrator.mandat.create({ data: { clientId: autre.id, entiteId } });
    // Tâches : en retard (membre, collègue), en attente du client (ne compte
    // pas dans le retard), terminée dans la période.
    await migrator.tache.createMany({
      data: [
        { responsableId: u.membre!.id, statut: "a_faire" as const, echeance: d("2026-03-02") },
        {
          responsableId: u.membre!.id,
          statut: "attente_client" as const,
          echeance: d("2026-03-01"),
        },
        { responsableId: u.collegue!.id, statut: "en_cours" as const, echeance: d("2026-02-27") },
        {
          responsableId: u.membre!.id,
          statut: "terminee" as const,
          echeance: d("2026-03-03"),
          termineeLe: new Date("2026-03-03T10:00:00Z"),
        },
      ].map((t, i) => ({ ...t, titre: `Tâche ${i + 1} (test)`, entiteId, creeParId: u.resp!.id })),
    });
  });

  afterAll(async () => {
    await migrator.module.update({ where: { code: "cockpit" }, data: { actif: true } });
    await viderTables();
    await fermer();
  });

  it("direction : toutes ses entités, finances et portefeuille compris ; comparaison N-1", async () => {
    const c = await lire(u.direction!, (tx) => chargerCockpit(tx, u.direction!, MARS, AUJOURDHUI));
    expect(c?.portee.mode).toBe("groupe");
    expect(c?.totaux).toMatchObject({
      taches_ouvertes: 3,
      taches_en_retard: 2,
      taches_attente_client: 1,
      taches_terminees: 1,
      mandats_actifs: 1,
      mandats_sans_responsable: 1,
      honoraires: 0,
    });
    expect(c?.totauxN1.taches_terminees).toBe(0);
    // Même définition de « à compléter » en base et dans le portefeuille.
    expect(c?.totaux.mandats_a_completer).toBe(
      await migrator.mandat.count({ where: FILTRE_A_COMPLETER }),
    );
    expect(c?.totaux.mandats_a_completer).toBe(1);
    // Filtre d'équipe : les tâches de ses membres seulement.
    const equipe = await lire(u.direction!, (tx) =>
      chargerCockpit(tx, u.direction!, { ...MARS, equipe: equipeId }, AUJOURDHUI),
    );
    expect(equipe?.totaux.taches_en_retard).toBe(1);
    expect(equipe?.equipe?.libelle).toBe("Révision (test)");
  });

  it("responsable d'équipe : opérations et capacité de son équipe, ni finances ni portefeuille", async () => {
    const c = await lire(u.resp!, (tx) => chargerCockpit(tx, u.resp!, MARS, AUJOURDHUI));
    expect(c?.portee.mode).toBe("equipe");
    expect(c?.totaux.taches_en_retard).toBe(1);
    expect(c?.totaux.taches_ouvertes).toBe(2);
    expect(c?.totaux).toHaveProperty("capacite_minutes");
    for (const code of [
      "honoraires",
      "mandats_actifs",
      "collaborateurs_sans_cout",
      "mois_non_verrouilles",
    ]) {
      expect(c?.totaux).not.toHaveProperty(code);
    }
  });

  it("refus : un collègue n'a pas de cockpit ; la base ne répond pas à un appel direct", async () => {
    expect(
      await lire(u.collegue!, (tx) => chargerCockpit(tx, u.collegue!, MARS, AUJOURDHUI)),
    ).toBeNull();
    const lignes = await lire(
      u.collegue!,
      (tx) =>
        tx.$queryRaw<unknown[]>`SELECT * FROM app_indicateurs_cockpit(
        NULL, ${[u.membre!.id]}::text[], '2026-03-01'::date, '2026-03-31'::date, '2026-03-04'::date)`,
    );
    expect(lignes).toEqual([]);
    // Le responsable ne peut pas élargir à une personne hors de son équipe.
    const elargi = await lire(
      u.resp!,
      (tx) =>
        tx.$queryRaw<unknown[]>`SELECT * FROM app_indicateurs_cockpit(
        NULL, ${[u.membre!.id, u.collegue!.id]}::text[], '2026-03-01'::date, '2026-03-31'::date,
        '2026-03-04'::date)`,
    );
    expect(elargi).toEqual([]);
  });

  it("module fermé : aucun cockpit, même pour la direction", async () => {
    await migrator.module.update({ where: { code: "cockpit" }, data: { actif: false } });
    try {
      const direction = await connecte(u.direction!.id);
      expect(
        await lire(direction, (tx) => chargerCockpit(tx, direction, MARS, AUJOURDHUI)),
      ).toBeNull();
    } finally {
      await migrator.module.update({ where: { code: "cockpit" }, data: { actif: true } });
    }
  });
});
