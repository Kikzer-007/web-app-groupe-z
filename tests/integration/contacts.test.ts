import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { droitsDeFiche, SELECTION_DROITS } from "@/lib/authz/chargement";
import { transactionPour, type ContexteAcces, type DbTransaction } from "@/lib/db";
import { fermer, insererReferentiels, migrator, viderTables } from "./aide";

/**
 * FMS lot 1, étape 1.7 : contacts des clients, vérifiés en base
 * (docs/plans/fms-lot-1.md § 4.4 et § 9, point 9).
 */

const systeme: ContexteAcces = { type: "systeme", libelle: "test-contacts" };

async function contexteDe(utilisateurId: string): Promise<ContexteAcces> {
  const [fiche, inactifs] = await transactionPour(systeme, (tx) =>
    Promise.all([
      tx.utilisateur.findUniqueOrThrow({ where: { id: utilisateurId }, select: SELECTION_DROITS }),
      tx.module.findMany({ where: { actif: false }, select: { code: true } }),
    ]),
  );
  const droits = droitsDeFiche(
    fiche,
    inactifs.map((m) => m.code),
  );
  return { type: "utilisateur", utilisateurId, ...droits };
}

describe("contacts des clients", () => {
  let ref: Awaited<ReturnType<typeof insererReferentiels>>;
  const u: Record<string, string> = {};
  const c: Record<string, string> = {};

  const en = async <T>(cle: string, fn: (tx: DbTransaction) => Promise<T>) =>
    transactionPour(await contexteDe(u[cle]!), fn);

  /** Comme l'action : contact et lien dans la même transaction. */
  const creer = (cle: string, clientId: string, nom: string, principal = false) =>
    en(cle, async (tx) => {
      const contact = await tx.contact.create({
        data: { nom, creeParId: u[cle]! },
        select: { id: true },
      });
      const lien = await tx.contactClient.create({
        data: { contactId: contact.id, clientId, role: "comptabilite", principal },
        select: { id: true },
      });
      return { contactId: contact.id, lienId: lien.id };
    });

  beforeAll(async () => {
    await viderTables();
    ref = await insererReferentiels();
    for (const [cle, role] of [
      ["courtier", "courtier"],
      ["fiduciaire", "fiduciaire"],
      ["attribue", "courtier"],
      ["admin", "administrateur"],
    ] as const) {
      u[cle] = (
        await migrator.utilisateur.create({
          data: {
            email: `${cle}@contacts.test`,
            nom: "Test",
            prenom: cle,
            actif: true,
            roles: { create: [{ roleId: ref.roles[role]!.id }] },
          },
        })
      ).id;
    }
    // « attribue » ne voit que les clients qui lui sont affectés.
    await migrator.utilisateurPerimetre.create({
      data: {
        utilisateurId: u["attribue"]!,
        module: "clients",
        perimetre: "clients_attribues",
        motif: "Essai",
      },
    });
    for (const [cle, numero, entite] of [
      ["a", "Z-000801", "courtage"],
      ["b", "Z-000802", "fiduciaire"],
    ] as const) {
      c[cle] = (
        await migrator.client.create({
          data: {
            numeroGroupe: numero,
            type: "societe",
            nom: `Société ${cle}`,
            entites: { create: [{ entiteId: ref.entites[entite].id, statut: "actif" }] },
          },
        })
      ).id;
    }
  });

  afterAll(async () => {
    await viderTables();
    await fermer();
  });

  it("créé par le courtier, visible de la fiduciaire ; pas hors périmètre ni sans droit", async () => {
    const { contactId } = await creer("courtier", c["a"]!, "Comptable", true);
    expect(
      await en("fiduciaire", (tx) => tx.contactClient.count({ where: { clientId: c["a"]! } })),
    ).toBe(1);
    expect(
      await en("fiduciaire", (tx) => tx.contact.findUnique({ where: { id: contactId } })),
    ).not.toBeNull();
    expect(await en("attribue", (tx) => tx.contact.findUnique({ where: { id: contactId } }))).toBe(
      null,
    );
    // L'administrateur lit les contacts comme les fiches (nLPD), sans les gérer.
    expect(await en("admin", (tx) => tx.contact.count())).toBe(1);
    await expect(creer("admin", c["a"]!, "Refusé")).rejects.toThrow(/row-level security/);
    // Hors périmètre : ni lier ni créer sur un client invisible.
    await expect(creer("attribue", c["a"]!, "Refusé")).rejects.toThrow(/row-level security/);
    // Le journal porte le client.
    expect(
      await migrator.journalAudit.count({
        where: { ressource: "contact_client", clientId: c["a"]!, action: "creation" },
      }),
    ).toBe(1);
  });

  it("un seul contact principal par client", async () => {
    await expect(creer("courtier", c["a"]!, "Deuxième", true)).rejects.toThrow(
      /contact_client_un_principal/,
    );
  });

  it("partagé entre deux clients ; retiré du dernier, il est effacé", async () => {
    const { contactId, lienId } = await creer("fiduciaire", c["b"]!, "Gérant");
    const lienA = await en("courtier", (tx) =>
      tx.contactClient.create({
        data: { contactId, clientId: c["a"]!, role: "direction" },
        select: { id: true },
      }),
    );
    // Retiré de B : il reste sur A.
    await en("fiduciaire", (tx) => tx.contactClient.delete({ where: { id: lienId } }));
    expect(await migrator.contact.count({ where: { id: contactId } })).toBe(1);
    // Retiré de A : plus lié à personne, effacé (sans droit de suppression sur contact).
    await en("courtier", (tx) => tx.contactClient.delete({ where: { id: lienA.id } }));
    expect(await migrator.contact.count({ where: { id: contactId } })).toBe(0);
  });

  it("modification : avec contact.gerer et un client visible seulement", async () => {
    const { contactId } = await creer("courtier", c["b"]!, "Ancien nom");
    await en("fiduciaire", (tx) =>
      tx.contact.update({ where: { id: contactId }, data: { nom: "Nouveau nom" } }),
    );
    expect((await migrator.contact.findUniqueOrThrow({ where: { id: contactId } })).nom).toBe(
      "Nouveau nom",
    );
    const refuse = await en("attribue", (tx) =>
      tx.contact.updateMany({ where: { id: contactId }, data: { nom: "Pirate" } }),
    );
    expect(refuse.count).toBe(0);
  });
});
