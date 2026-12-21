import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { UtilisateurConnecte } from "@/lib/auth/session";
import { droitsDeFiche, SELECTION_DROITS } from "@/lib/authz/chargement";
import { transactionPour, type ContexteAcces } from "@/lib/db";
import { lireFiltresDemandes } from "@/lib/demandes/regles";
import {
  chargerDemandes,
  creerDemande,
  creerTacheDemande,
  enregistrerCategorie,
  modifierDemande,
} from "@/lib/demandes/service";
import { fermer, insererReferentiels, migrator, viderTables } from "./aide";

/**
 * FMS lot 5, étape 5.2 : demandes clients (L5-4). Qui voit quoi est en base
 * (RLS) ; l'échéance suit le délai de la catégorie ; la date de réponse suit
 * le statut ; « Créer la tâche » lie la tâche.
 */

const systeme: ContexteAcces = { type: "systeme", libelle: "test-demandes" };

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

const toutes = lireFiltresDemandes({ vue: "toutes", etat: "toutes" });
const iso = (d: Date) => d.toISOString().slice(0, 10);

describe("demandes clients", () => {
  const u: Record<string, UtilisateurConnecte> = {};
  const clients: Record<"a" | "b", string> = { a: "", b: "" };
  const categories: Record<"question" | "courtage", string> = { question: "", courtage: "" };
  let demandeA: string;

  const visibles = async (qui: UtilisateurConnecte) =>
    (
      await transactionPour(qui.contexte, (tx) =>
        chargerDemandes(tx, qui.id, toutes, new Date(), 500),
      )
    )
      .map((d) => d.objet)
      .sort();

  beforeAll(async () => {
    await viderTables();
    const ref = await insererReferentiels();
    const roles = {
      direction: ref.roles.direction!.id,
      fidu: ref.roles.fiduciaire!.id,
      fidu2: ref.roles.fiduciaire!.id,
      attribue: ref.roles.fiduciaire!.id,
      courtier: ref.roles.courtier!.id,
      admin: ref.roles.administrateur!.id,
    };
    for (const [cle, roleId] of Object.entries(roles)) {
      const cree = await migrator.utilisateur.create({
        data: {
          email: `${cle}@demandes.test`,
          nom: cle,
          prenom: "Test",
          actif: true,
          roles: { create: { roleId } },
        },
      });
      u[cle] = await connecte(cree.id);
    }
    // « attribue » ne voit que les clients qui lui sont affectés (aucun ici).
    await migrator.utilisateurPerimetre.create({
      data: {
        utilisateurId: u.attribue!.id,
        module: "clients",
        perimetre: "clients_attribues",
        motif: "Essai",
      },
    });
    u.attribue = await connecte(u.attribue!.id);
    for (const [cle, numero] of [
      ["a", "Z-000961"],
      ["b", "Z-000962"],
    ] as const) {
      clients[cle] = (
        await migrator.client.create({
          data: { numeroGroupe: numero, type: "societe", nom: `Client fictif ${cle} SA` },
        })
      ).id;
    }
    categories.question = (
      await migrator.categorieDemande.create({
        data: { entiteId: ref.entites.fiduciaire.id, libelle: "Question", delaiJours: 3 },
      })
    ).id;
    categories.courtage = (
      await migrator.categorieDemande.create({
        data: { entiteId: ref.entites.courtage.id, libelle: "Question", delaiJours: 2 },
      })
    ).id;
  });

  afterAll(async () => {
    await viderTables();
    await fermer();
  });

  it("saisie en une ligne : client par numéro, échéance selon le délai, moi responsable", async () => {
    const r = await creerDemande(u.fidu!, {
      clientNumero: "Z-000961",
      categorieId: categories.question,
      objet: "  Question sur la TVA (fictif)  ",
      canal: "telephone",
      priorite: "normale",
      recueLe: new Date("2026-12-18T00:00:00Z"),
    });
    expect(r.ok).toBe(true);
    demandeA = r.ok ? r.id : "";
    const d = await migrator.demandeClient.findUniqueOrThrow({ where: { id: demandeA } });
    expect(d).toMatchObject({
      objet: "Question sur la TVA (fictif)",
      clientId: clients.a,
      responsableId: u.fidu!.id,
      creeParId: u.fidu!.id,
      statut: "nouvelle",
      reponduLe: null,
    });
    // Vendredi 18.12 + 3 jours ouvrables (fériés de fin d'année non comptés).
    const [attendu] = await migrator.$queryRaw<{ d: Date }[]>`
      SELECT app_ajouter_jours_ouvrables('2026-12-18'::date, 3) AS d`;
    expect(iso(d.echeance)).toBe(iso(attendu!.d));
    expect(d.echeance > d.recueLe).toBe(true);
  });

  it("refuse un numéro inconnu, une catégorie d'une autre entité, une échéance avant réception", async () => {
    expect(
      await creerDemande(u.fidu!, {
        clientNumero: "Z-999999",
        categorieId: categories.question,
        objet: "x",
        canal: "email",
        priorite: "normale",
      }),
    ).toEqual({ ok: false, erreur: "Aucun client visible sous le numéro Z-999999." });
    expect(
      await creerDemande(u.fidu!, {
        clientId: clients.a,
        categorieId: categories.courtage,
        objet: "x",
        canal: "email",
        priorite: "normale",
      }),
    ).toEqual({ ok: false, erreur: "Vous n'avez pas accès à cette entité." });
    expect(
      await creerDemande(u.fidu!, {
        clientId: clients.a,
        categorieId: categories.question,
        objet: "x",
        canal: "email",
        priorite: "normale",
        recueLe: new Date("2026-12-18T00:00:00Z"),
        echeance: new Date("2026-12-10T00:00:00Z"),
      }),
    ).toEqual({ ok: false, erreur: "L'échéance ne peut pas précéder la réception." });
  });

  it("visibilité : responsable, clients du périmètre, direction ; pas l'autre entité", async () => {
    const r = await creerDemande(u.courtier!, {
      clientId: clients.b,
      categorieId: categories.courtage,
      objet: "Couverture ménage (fictif)",
      canal: "email",
      priorite: "normale",
    });
    expect(r.ok).toBe(true);
    // Attribuée à « attribue », qui ne voit pas le client : il la voit quand même.
    const r2 = await creerDemande(u.fidu2!, {
      clientId: clients.b,
      categorieId: categories.question,
      objet: "Attestation (fictif)",
      canal: "guichet",
      priorite: "normale",
      responsableId: u.attribue!.id,
    });
    expect(r2.ok).toBe(true);

    expect(await visibles(u.fidu!)).toEqual([
      "Attestation (fictif)",
      "Question sur la TVA (fictif)",
    ]);
    expect(await visibles(u.courtier!)).toEqual(["Couverture ménage (fictif)"]);
    expect(await visibles(u.attribue!)).toEqual(["Attestation (fictif)"]);
    expect(await visibles(u.direction!)).toHaveLength(3);
    // L'administrateur lit pour effacer (nlpd.effacer), sans aucun écran de demandes.
    expect(u.admin!.permissions).not.toContain("demande.saisir");
    expect(await visibles(u.admin!)).toHaveLength(3);
    // Hors périmètre, pas de saisie.
    expect(
      await creerDemande(u.attribue!, {
        clientId: clients.a,
        categorieId: categories.question,
        objet: "x",
        canal: "email",
        priorite: "normale",
      }),
    ).toMatchObject({ ok: false });
  });

  it("la date de réponse suit le statut ; le client ne change pas", async () => {
    const base = {
      demandeId: demandeA,
      categorieId: categories.question,
      objet: "Question sur la TVA (fictif)",
      canal: "telephone" as const,
      responsableId: u.fidu!.id,
      priorite: "normale" as const,
      echeance: new Date("2026-12-24T00:00:00Z"),
    };
    expect(
      await modifierDemande(u.fidu!, { ...base, statut: "repondue", reponse: "Réponse donnée." }),
    ).toEqual({ ok: true, id: demandeA });
    const repondue = await migrator.demandeClient.findUniqueOrThrow({ where: { id: demandeA } });
    expect(repondue.reponduLe).not.toBeNull();
    expect(repondue.reponse).toBe("Réponse donnée.");
    await modifierDemande(u.fidu!, { ...base, statut: "en_cours" });
    expect(
      (await migrator.demandeClient.findUniqueOrThrow({ where: { id: demandeA } })).reponduLe,
    ).toBeNull();
    // Un collègue d'une autre entité ne modifie rien.
    expect(await modifierDemande(u.courtier!, { ...base, statut: "classee" })).toEqual({
      ok: false,
      erreur: "Demande introuvable.",
    });
    await expect(
      migrator.demandeClient.update({ where: { id: demandeA }, data: { clientId: clients.b } }),
    ).rejects.toThrow(/Le client d'une demande ne change pas/);
  });

  it("« Créer la tâche » lie une tâche, une seule fois", async () => {
    const r = await creerTacheDemande(u.fidu!, demandeA);
    expect(r.ok).toBe(true);
    const d = await migrator.demandeClient.findUniqueOrThrow({
      where: { id: demandeA },
      include: { tache: true },
    });
    expect(d.tache).toMatchObject({
      titre: "Question sur la TVA (fictif)",
      clientId: clients.a,
      entiteId: d.entiteId,
      responsableId: u.fidu!.id,
    });
    expect(iso(d.tache!.echeance!)).toBe(iso(d.echeance));
    expect(await creerTacheDemande(u.fidu!, demandeA)).toEqual({
      ok: false,
      erreur: "Cette demande a déjà sa tâche.",
    });
  });

  it("catégories : la direction seule les tient", async () => {
    expect(
      await enregistrerCategorie(u.fidu!, {
        entite: "fiduciaire",
        libelle: "Nouvelle (fictif)",
        delaiJours: 4,
        ordre: 10,
        actif: true,
      }),
    ).toMatchObject({ ok: false });
    const r = await enregistrerCategorie(u.direction!, {
      entite: "fiduciaire",
      libelle: "  Nouvelle (fictif) ",
      delaiJours: 4,
      ordre: 10,
      actif: true,
    });
    expect(r.ok).toBe(true);
    expect(
      await enregistrerCategorie(u.direction!, {
        entite: "fiduciaire",
        libelle: "Question",
        delaiJours: 4,
        ordre: 10,
        actif: true,
      }),
    ).toEqual({ ok: false, erreur: "Une catégorie de cette entité porte déjà ce libellé." });
    // Une catégorie inactive ne sert plus à la saisie.
    await migrator.categorieDemande.update({
      where: { id: categories.question },
      data: { actif: false },
    });
    expect(
      await creerDemande(u.fidu!, {
        clientId: clients.a,
        categorieId: categories.question,
        objet: "x",
        canal: "email",
        priorite: "normale",
      }),
    ).toEqual({ ok: false, erreur: "Choisissez une catégorie active." });
    await migrator.categorieDemande.update({
      where: { id: categories.question },
      data: { actif: true },
    });
  });

  it("module fermé : plus rien de lisible", async () => {
    await migrator.module.update({ where: { code: "demandes" }, data: { actif: false } });
    try {
      const fidu = await connecte(u.fidu!.id);
      expect(fidu.permissions).not.toContain("demande.saisir");
      expect(await visibles(u.direction!)).toEqual([]);
    } finally {
      await migrator.module.update({ where: { code: "demandes" }, data: { actif: true } });
    }
  });
});
