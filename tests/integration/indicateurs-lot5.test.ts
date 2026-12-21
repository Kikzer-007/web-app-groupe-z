import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { UtilisateurConnecte } from "@/lib/auth/session";
import { droitsDeFiche, SELECTION_DROITS } from "@/lib/authz/chargement";
import { lireFiltresCockpit } from "@/lib/cockpit/regles";
import { chargerCockpit } from "@/lib/cockpit/service";
import { chargerIndicateursCommerciaux } from "@/lib/crm/service";
import { transactionPour, type ContexteAcces } from "@/lib/db";
import { chargerControlesAFaire } from "@/lib/qualite/service";
import { aujourdhuiUtc } from "@/lib/taches/regles";
import { fermer, insererReferentiels, migrator, viderTables } from "./aide";

/**
 * FMS lot 5, étape 5.5 : tuiles Qualité et Commercial du Cockpit, offres à
 * relancer, indicateurs commerciaux (`crm.consulter`) et contrôles à faire.
 * La base calcule et décide de la portée.
 */

const systeme: ContexteAcces = { type: "systeme", libelle: "test-indicateurs" };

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

const AUJOURDHUI = aujourdhuiUtc();
const jour = (decalage: number) => new Date(AUJOURDHUI.getTime() + decalage * 86_400_000);
const ANNEE = lireFiltresCockpit({ type: "annee" }, AUJOURDHUI);

describe("indicateurs du lot 5", () => {
  const u: Record<string, UtilisateurConnecte> = {};
  let tacheId: string;

  beforeAll(async () => {
    await viderTables();
    await migrator.$executeRawUnsafe("DELETE FROM prospect");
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
          email: `${cle}@indicateurs.test`,
          nom: "Test",
          prenom: cle,
          actif: true,
          roles: { create: { roleId: ref.roles[role]!.id } },
        },
      });
      u[cle] = await connecte(cree.id);
    }
    const equipeId = (
      await migrator.equipe.create({
        data: { entiteId, libelle: "Révision (test)", responsableId: u.resp!.id },
      })
    ).id;
    await migrator.collaborateur.update({
      where: { utilisateurId: u.membre!.id },
      data: { equipeId },
    });
    const client = await migrator.client.create({
      data: {
        numeroGroupe: "Z-000917",
        type: "societe",
        nom: "Imprimerie Fictive SA",
        statut: "actif",
        entites: { create: [{ entiteId, statut: "actif" }] },
      },
    });
    // Qualité : un contrôle demandé sur le travail du membre ; un autre, d'un collègue.
    tacheId = (
      await migrator.tache.create({
        data: {
          titre: "Bouclement (test)",
          responsableId: u.membre!.id,
          entiteId,
          clientId: client.id,
          controleRequis: true,
          controleDemandeLe: jour(-2),
          creeParId: u.resp!.id,
        },
      })
    ).id;
    await migrator.tache.create({
      data: {
        titre: "TVA (test)",
        responsableId: u.collegue!.id,
        entiteId,
        clientId: client.id,
        controleRequis: true,
        controleDemandeLe: jour(-1),
        creeParId: u.resp!.id,
      },
    });
    // Demandes : une en retard (membre), une à temps.
    const categorie = await migrator.categorieDemande.create({
      data: { entiteId, libelle: "Attestation (test)", delaiJours: 5 },
    });
    for (const [responsableId, echeance] of [
      [u.membre!.id, jour(-3)],
      [u.collegue!.id, jour(5)],
    ] as const) {
      await migrator.demandeClient.create({
        data: {
          clientId: client.id,
          entiteId,
          categorieId: categorie.id,
          objet: "Attestation (test)",
          canal: "email",
          recueLe: jour(-10),
          responsableId,
          echeance,
        },
      });
    }
    // Commercial : une opportunité proposée (1'000 × 30 %), une signée, une perdue pour le prix.
    const opportunite = (statut: "proposee" | "signee" | "perdue", montant: number) =>
      migrator.opportunite
        .create({
          data: {
            clientId: client.id,
            entiteId,
            service: "comptabilite",
            titre: `Opportunité ${statut} (test)`,
            origine: "manuelle",
            responsableId: u.resp!.id,
            montantEstime: montant,
          },
        })
        .then(async (o) => {
          // Sans précision : le motif du référentiel suffit (contrainte corrigée en 5.5).
          const prix = await migrator.motifPerte.findUniqueOrThrow({ where: { code: "prix" } });
          await migrator.opportunite.update({
            where: { id: o.id },
            data: { statut, ...(statut === "perdue" ? { motifPerteId: prix.id } : {}) },
          });
          return o;
        });
    const proposee = await opportunite("proposee", 1000);
    await opportunite("signee", 5000);
    await opportunite("perdue", 2000);
    // Une offre envoyée, à relancer.
    const offre = await migrator.offre.create({
      data: {
        opportuniteId: proposee.id,
        entiteId: "",
        responsableId: u.resp!.id,
        valableJusqua: jour(30),
      },
    });
    await migrator.offreLigne.create({
      data: {
        offreId: offre.id,
        ordre: 1,
        libelle: "Comptabilité",
        quantite: 1,
        prixUnitaire: 800,
      },
    });
    await migrator.offre.update({ where: { id: offre.id }, data: { statut: "envoyee" } });
    await migrator.offre.update({ where: { id: offre.id }, data: { relanceLe: jour(-1) } });
    // Prospects : deux nouveaux (un salon, un sans origine), dont un converti.
    const salon = await migrator.origineProspect.findUniqueOrThrow({ where: { code: "salon" } });
    await migrator.prospect.create({
      data: {
        type: "societe",
        raisonSociale: "Atelier Fictif Sàrl",
        nom: "",
        entiteId,
        origineId: salon.id,
        responsableId: u.resp!.id,
      },
    });
    await migrator.prospect.create({
      data: {
        type: "societe",
        raisonSociale: "Imprimerie Fictive SA",
        nom: "",
        entiteId,
        responsableId: u.resp!.id,
        statut: "converti",
        clientId: client.id,
        convertiLe: new Date(),
      },
    });
  });

  afterAll(async () => {
    await viderTables();
    await migrator.$executeRawUnsafe("DELETE FROM prospect");
    await fermer();
  });

  it("direction : tuiles Qualité et Commercial, offres à relancer à décider", async () => {
    const c = await lire(u.direction!, (tx) => chargerCockpit(tx, u.direction!, ANNEE, AUJOURDHUI));
    expect(c?.totaux).toMatchObject({
      controles_en_attente: 2,
      anomalies_ouvertes: 0,
      demandes_en_retard: 1,
      pipeline_pondere: 300,
      offres_attente: 1,
      offres_attente_montant: 800,
      offres_a_relancer: 1,
    });
  });

  it("responsable d'équipe : contrôles et demandes de son équipe, rien de commercial", async () => {
    const c = await lire(u.resp!, (tx) => chargerCockpit(tx, u.resp!, ANNEE, AUJOURDHUI));
    expect(c?.totaux).toMatchObject({ controles_en_attente: 1, demandes_en_retard: 1 });
    for (const code of [
      "anomalies_ouvertes",
      "pipeline_pondere",
      "offres_attente",
      "offres_a_relancer",
    ]) {
      expect(c?.totaux).not.toHaveProperty(code);
    }
    // Un collègue sans équipe : rien, même en appelant la base directement.
    const lignes = await lire(
      u.collegue!,
      (tx) =>
        tx.$queryRaw<unknown[]>`SELECT * FROM app_indicateurs_cockpit_lot5(
          NULL, ${[u.membre!.id]}::text[], ${AUJOURDHUI}::date)`,
    );
    expect(lignes).toEqual([]);
  });

  it("indicateurs commerciaux : la direction les voit, un fiduciaire non", async () => {
    const { actuel, precedent } = await lire(u.direction!, (tx) =>
      chargerIndicateursCommerciaux(tx, ANNEE),
    );
    expect(actuel.prospectsNouveaux).toBe(2);
    expect(actuel.prospectsParOrigine.map((d) => [d.cle, d.nombre]).sort()).toEqual([
      ["Salon ou événement", 1],
      ["Sans origine", 1],
    ]);
    expect(actuel.tauxConversion).toBe(0.5);
    expect(actuel.offresEnvoyees).toEqual({ nombre: 1, montant: 800 });
    expect(actuel.signatures).toEqual({ nombre: 1, montant: 5000 });
    expect(actuel.delaiSignature).not.toBeNull();
    expect(actuel.pertes).toEqual([{ cle: "Prix", nombre: 1, montant: 2000 }]);
    expect(actuel.pipelinePondere).toBe(300);
    expect(precedent.prospectsNouveaux).toBe(0);

    const refuse = await lire(u.resp!, (tx) => chargerIndicateursCommerciaux(tx, ANNEE));
    expect(refuse.actuel.prospectsNouveaux).toBe(0);
    expect(refuse.actuel.pipelinePondere).toBe(0);
  });

  it("contrôles à faire : jamais son propre travail", async () => {
    const direction = await lire(u.direction!, (tx) => chargerControlesAFaire(tx));
    expect(direction.map((t) => t.titre)).toEqual(["Bouclement (test)", "TVA (test)"]);
    const membre = await lire(u.membre!, (tx) => chargerControlesAFaire(tx));
    expect(membre.map((t) => t.id)).not.toContain(tacheId);
  });
});
