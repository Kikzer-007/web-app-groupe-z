import { describe, expect, it } from "vitest";
import { transitionsCarte } from "@/lib/opportunites/regles";
import {
  ancienneteJours,
  effacementPrevu,
  lireFiltresProspects,
  messageProspect,
  parametresProspects,
  prospectEnRetard,
  schemaOpportuniteProspect,
  schemaProspect,
} from "@/lib/prospects/regles";

/** FMS lot 5, étape 5.3 : règles des prospects. */

const ID = "0190a0b0-0000-7000-8000-000000000001";
const jour = (iso: string) => new Date(`${iso}T00:00:00Z`);

describe("prospects : règles", () => {
  it("en retard : prochaine action dépassée d'un prospect ouvert seulement", () => {
    const aujourdhui = jour("2026-12-21");
    expect(
      prospectEnRetard({ statut: "nouveau", prochaineActionLe: jour("2026-12-20") }, aujourdhui),
    ).toBe(true);
    expect(
      prospectEnRetard({ statut: "en_contact", prochaineActionLe: jour("2026-12-21") }, aujourdhui),
    ).toBe(false);
    expect(
      prospectEnRetard({ statut: "sans_suite", prochaineActionLe: jour("2026-12-01") }, aujourdhui),
    ).toBe(false);
    expect(prospectEnRetard({ statut: "nouveau", prochaineActionLe: null }, aujourdhui)).toBe(
      false,
    );
  });

  it("effacement prévu 24 mois après la dernière activité ; ancienneté en jours", () => {
    expect(effacementPrevu(jour("2026-12-21")).toISOString().slice(0, 10)).toBe("2028-12-21");
    expect(ancienneteJours(jour("2026-12-01"), jour("2026-12-21"))).toBe(20);
    expect(ancienneteJours(jour("2026-12-22"), jour("2026-12-21"))).toBe(0);
  });

  it("saisie : la raison sociale pour une société, le nom pour une personne, l'origine toujours", () => {
    const base = { origineId: ID, entite: "courtage" };
    expect(
      schemaProspect.safeParse({ ...base, type: "societe", raisonSociale: "Fictive SA" }).success,
    ).toBe(true);
    expect(schemaProspect.safeParse({ ...base, type: "societe", prenom: "Eva" }).success).toBe(
      false,
    );
    expect(
      schemaProspect.safeParse({ ...base, type: "personne", nomFamille: "Fictive" }).success,
    ).toBe(true);
    expect(
      schemaProspect.safeParse({ type: "societe", raisonSociale: "Fictive SA", entite: "courtage" })
        .success,
    ).toBe(false);
    const lu = schemaProspect.parse({
      ...base,
      type: "societe",
      raisonSociale: "X SA",
      email: " ",
      notes: "",
    });
    expect(lu.email).toBeUndefined();
    expect(lu.notes).toBeUndefined();
  });

  it("opportunité : « entité:service » du catalogue, découpé", () => {
    expect(
      schemaOpportuniteProspect.parse({
        prospectId: ID,
        service: "fiduciaire:comptabilite",
        titre: "Tenue comptable",
        montantEstime: "4800",
      }),
    ).toMatchObject({ entite: "fiduciaire", service: "comptabilite", montantEstime: 4800 });
    expect(
      schemaOpportuniteProspect.safeParse({
        prospectId: ID,
        service: "fiduciaire:inconnu",
        titre: "Essai",
      }).success,
    ).toBe(false);
  });

  it("filtres : valeurs par défaut et paramètres d'URL sans les vides", () => {
    const f = lireFiltresProspects({ vue: "nimporte", origine: "" });
    expect(f).toEqual({ vue: "mes", etat: "ouverts", entite: undefined, origine: undefined });
    expect(parametresProspects(f, { vue: "tous" })).toEqual({ vue: "tous", etat: "ouverts" });
  });

  it("une carte de prospect ne peut pas passer « signée »", () => {
    const carte = (prospectId: string | null) => ({
      statut: "offre_en_cours" as const,
      titulaire: { prospectId },
    });
    expect(transitionsCarte(carte(null))).toContain("signee");
    expect(transitionsCarte(carte(ID))).not.toContain("signee");
  });

  it("messages de la base traduits, le reste ignoré", () => {
    expect(
      messageProspect(new Error("ERROR: Un prospect se convertit en ouvrant le client.")),
    ).toBe("Un prospect se convertit en ouvrant le client.");
    expect(messageProspect(new Error("new row violates row-level security policy"))).toMatch(
      /accès/,
    );
    expect(messageProspect(new Error("autre chose"))).toBeNull();
  });
});
