import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { EntiteCode } from "@/generated/prisma/enums";
import type { CodeRoleDepart } from "@/lib/authz/permissions";
import type { UtilisateurConnecte } from "@/lib/auth/session";
import { permissionsEffectives } from "@/lib/authz/decider";
import { dbPour } from "@/lib/db";
import { prismaBase } from "@/lib/db/client";
import { bornesMois } from "@/lib/echeances/regles";
import { chargerTachesVue, creerTache } from "@/lib/taches/service";
import type { FiltresTaches, VueTaches } from "@/lib/taches/vues";
import { fermer, insererReferentiels, migrator, viderTables } from "./aide";

/** FMS lot 2, étape 2.2 : tâches d'une vue selon la portée et les filtres, sous RLS. */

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

describe("vues des tâches", () => {
  let chef: UtilisateurConnecte;
  let membre: UtilisateurConnecte;
  let externe: UtilisateurConnecte;
  const aujourdhui = new Date("2026-12-18T00:00:00Z");

  const titres = async (
    u: UtilisateurConnecte,
    filtres: FiltresTaches,
    vue: VueTaches = "liste",
    bornes?: { du: Date; au: Date },
  ) =>
    (await chargerTachesVue(dbPour(u.contexte), u.id, filtres, { vue, aujourdhui, bornes }))
      .map((t) => t.titre)
      .sort();

  beforeAll(async () => {
    await viderTables();
    const { entites, roles } = await insererReferentiels();
    const nouveau = (email: string) =>
      migrator.utilisateur.create({
        data: {
          email,
          nom: email.split("@")[0] ?? "",
          prenom: "Test",
          roles: { create: { roleId: roles.fiduciaire!.id } },
          actif: true,
        },
      });
    const [c, m, e] = await Promise.all([
      nouveau("chef@test.local"),
      nouveau("membre@test.local"),
      nouveau("externe@test.local"),
    ]);
    chef = connecte(c, "fiduciaire", ["fiduciaire"]);
    membre = connecte(m, "fiduciaire", ["fiduciaire"]);
    externe = connecte(e, "fiduciaire", ["fiduciaire"]);
    const equipe = await migrator.equipe.create({
      data: { entiteId: entites.fiduciaire.id, libelle: "Révision", responsableId: c.id },
    });
    // La fiche collaborateur naît avec le compte (trigger) : on la range dans l'équipe.
    await migrator.collaborateur.update({
      where: { utilisateurId: m.id },
      data: { equipeId: equipe.id },
    });

    const client = await migrator.client.create({
      data: {
        numeroGroupe: "Z-000007",
        type: "societe",
        nom: "Atelier Fictif Sàrl",
        statut: "actif",
        entites: { create: { entiteId: entites.fiduciaire.id, statut: "actif" } },
      },
    });
    const creer = async (u: UtilisateurConnecte, titre: string, extra: object = {}) => {
      const r = await creerTache(u, { titre, priorite: "normale", entite: "fiduciaire", ...extra });
      if (!r.ok) throw new Error(r.erreur);
      return r.id;
    };
    await creer(chef, "Chef : bilan", {
      clientId: client.id,
      echeance: new Date("2026-12-10T00:00:00Z"),
    });
    await creer(chef, "Chef : confiée au membre", {
      clientId: client.id,
      responsableId: membre.id,
      echeance: new Date("2027-01-15T00:00:00Z"),
    });
    await creer(membre, "Membre : TVA", { clientId: client.id });
    await creer(externe, "Externe : salaires", { clientId: client.id });
    await creer(membre, "Membre : perso");
    const terminee = await creer(chef, "Chef : terminée", { clientId: client.id });
    await migrator.tache.update({
      where: { id: terminee },
      data: { statut: "terminee", termineeLe: new Date() },
    });
  });

  afterAll(async () => {
    await prismaBase.$disconnect();
    await fermer();
  });

  it("portées : les miennes, confiées, mon équipe, toutes celles que je vois", async () => {
    expect(await titres(chef, {})).toEqual(["Chef : bilan"]);
    expect(await titres(chef, { portee: "confiees" })).toEqual(["Chef : confiée au membre"]);
    // Équipe : le chef et son membre ; la tâche personnelle du membre reste invisible (RLS).
    expect(await titres(chef, { portee: "equipe" })).toEqual([
      "Chef : bilan",
      "Chef : confiée au membre",
      "Membre : TVA",
    ]);
    expect(await titres(chef, { portee: "toutes" })).toEqual([
      "Chef : bilan",
      "Chef : confiée au membre",
      "Externe : salaires",
      "Membre : TVA",
    ]);
    // Le membre voit son équipe (il en fait partie), pas l'externe.
    expect(await titres(membre, { portee: "equipe" })).toEqual([
      "Chef : bilan",
      "Chef : confiée au membre",
      "Membre : TVA",
      "Membre : perso",
    ]);
    expect(await titres(externe, { portee: "equipe" })).toEqual(["Externe : salaires"]);
  });

  it("filtres : responsable, retard, statut, client, mandat inconnu", async () => {
    expect(await titres(chef, { responsable: membre.id })).toEqual([
      "Chef : confiée au membre",
      "Membre : TVA",
    ]);
    expect(await titres(chef, { portee: "toutes", retard: "1" })).toEqual(["Chef : bilan"]);
    expect(await titres(chef, { statut: "terminee" })).toEqual(["Chef : terminée"]);
    expect(await titres(chef, { portee: "toutes", client: "Z-000007" })).toHaveLength(4);
    expect(await titres(chef, { portee: "toutes", client: "Z-000099" })).toEqual([]);
    expect(await titres(chef, { portee: "toutes", mandat: "M-000001" })).toEqual([]);
    expect(await titres(chef, { portee: "toutes", entite: "courtage" })).toEqual([]);
  });

  it("le tableau ajoute les terminées récentes, le calendrier se borne au mois", async () => {
    expect(await titres(chef, {}, "tableau")).toEqual(["Chef : bilan", "Chef : terminée"]);
    expect(await titres(chef, { portee: "toutes" }, "calendrier", bornesMois("2027-01"))).toEqual([
      "Chef : confiée au membre",
    ]);
  });
});
