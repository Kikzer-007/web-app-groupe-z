import { describe, expect, it } from "vitest";
import {
  demandeEnRetard,
  lireFiltresDemandes,
  messageDemande,
  parametresDemandes,
  schemaNouvelleDemande,
} from "@/lib/demandes/regles";

/** FMS lot 5, étape 5.2 : règles des demandes clients. */

const d = (iso: string) => new Date(`${iso}T00:00:00Z`);
const UUID = "0b9e7c2a-4f6d-4c1e-9a3b-2d5f8e7c6a1b";

describe("demandes : retard", () => {
  it("en retard : ouverte et échéance passée", () => {
    const auj = d("2026-12-21");
    expect(demandeEnRetard({ statut: "nouvelle", echeance: d("2026-12-18") }, auj)).toBe(true);
    expect(demandeEnRetard({ statut: "attente_client", echeance: d("2026-12-20") }, auj)).toBe(
      true,
    );
    expect(demandeEnRetard({ statut: "en_cours", echeance: d("2026-12-21") }, auj)).toBe(false);
    expect(demandeEnRetard({ statut: "repondue", echeance: d("2026-12-01") }, auj)).toBe(false);
    expect(demandeEnRetard({ statut: "classee", echeance: d("2026-12-01") }, auj)).toBe(false);
  });
});

describe("demandes : saisie en une ligne", () => {
  const base = { categorieId: UUID, objet: " Attestation ", canal: "email" };

  it("normalise le numéro groupe saisi à la main", () => {
    for (const saisi of ["Z-000123", "z123", "123", " Z-123 "]) {
      const lu = schemaNouvelleDemande.parse({ ...base, clientNumero: saisi });
      expect(lu.clientNumero).toBe("Z-000123");
    }
    expect(schemaNouvelleDemande.safeParse({ ...base, clientNumero: "Dupont" }).success).toBe(
      false,
    );
  });

  it("champs vides du formulaire : absents ; priorité normale par défaut", () => {
    const lu = schemaNouvelleDemande.parse({
      ...base,
      clientId: UUID,
      clientNumero: "",
      detail: "  ",
      recueLe: "",
      echeance: "",
      responsableId: "",
    });
    expect(lu).toMatchObject({ objet: "Attestation", priorite: "normale" });
    expect(lu.detail).toBeUndefined();
    expect(lu.echeance).toBeUndefined();
    expect(lu.responsableId).toBeUndefined();
  });

  it("objet obligatoire, canal connu", () => {
    const r = schemaNouvelleDemande.safeParse({ ...base, clientId: UUID, objet: " " });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toBe("Objet obligatoire");
    expect(schemaNouvelleDemande.safeParse({ ...base, clientId: UUID, canal: "fax" }).success).toBe(
      false,
    );
  });
});

describe("demandes : filtres de liste", () => {
  it("par défaut : mes demandes ouvertes", () => {
    expect(lireFiltresDemandes({})).toEqual({
      vue: "mes",
      etat: "ouvertes",
      categorie: undefined,
      retard: false,
    });
  });

  it("valeurs inconnues ignorées ; aller-retour des paramètres", () => {
    const f = lireFiltresDemandes(
      new URLSearchParams({ vue: "toutes", etat: "x", categorie: "pas-un-uuid", retard: "1" }),
    );
    expect(f).toEqual({ vue: "toutes", etat: "ouvertes", categorie: undefined, retard: true });
    expect(parametresDemandes(f)).toEqual({ vue: "toutes", etat: "ouvertes", retard: "1" });
    expect(parametresDemandes(f, { vue: "mes" })).toMatchObject({ vue: "mes" });
    expect(lireFiltresDemandes(parametresDemandes(f))).toEqual(f);
  });
});

describe("demandes : messages de la base", () => {
  it("traduit les règles et la RLS", () => {
    expect(messageDemande(new Error("ERROR: Le client d'une demande ne change pas."))).toBe(
      "Le client d'une demande ne change pas.",
    );
    expect(messageDemande(new Error('violates check constraint "demande_client_echeance"'))).toBe(
      "L'échéance ne peut pas précéder la réception.",
    );
    expect(messageDemande(new Error("new row violates row-level security policy"))).toBe(
      "Vous n'avez pas accès à ce client ou à cette entité.",
    );
    expect(messageDemande(new Error("autre"))).toBeNull();
  });
});
