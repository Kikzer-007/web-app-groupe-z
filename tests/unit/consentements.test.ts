import { describe, expect, it } from "vitest";
import {
  aujourdhuiUtc,
  codesProposables,
  empreinteTexte,
  etatConsentement,
  libelleEtat,
  schemaRevocation,
  schemaSignature,
  transitionAutorisee,
  versionEnVigueur,
  type ConsentementResume,
} from "@/lib/consentements/regles";
import { decouperContenu } from "@/lib/consentements/pdf";

const id = "0193b7c0-0000-7000-8000-000000000001";
const textes = [
  { code: "traitement_donnees" as const, version: 1 },
  { code: "traitement_donnees" as const, version: 2 },
  { code: "communication" as const, version: 1 },
];

function consentement(
  partiel: Partial<ConsentementResume> & { version?: number },
): ConsentementResume {
  return {
    statut: "a_signer",
    createdAt: new Date("2026-12-01T10:00:00Z"),
    texte: { code: "traitement_donnees", version: partiel.version ?? 2 },
    ...partiel,
  };
}

describe("consentements : cycle de vie", () => {
  it("n'autorise que les transitions prévues", () => {
    expect(transitionAutorisee("a_signer", "signer")).toBe(true);
    expect(transitionAutorisee("a_signer", "refuser")).toBe(true);
    expect(transitionAutorisee("a_signer", "revoquer")).toBe(false);
    expect(transitionAutorisee("signe", "revoquer")).toBe(true);
    expect(transitionAutorisee("signe", "signer")).toBe(false);
    expect(transitionAutorisee("refuse", "signer")).toBe(false);
    expect(transitionAutorisee("revoque", "signer")).toBe(false);
  });

  it("calcule une empreinte SHA-256 stable du texte", () => {
    expect(empreinteTexte("Texte")).toBe(empreinteTexte("Texte"));
    expect(empreinteTexte("Texte")).toMatch(/^[0-9a-f]{64}$/);
    expect(empreinteTexte("Texte")).not.toBe(empreinteTexte("Texte."));
  });
});

describe("consentements : saisies", () => {
  it("accepte une date ISO (champ date) ou suisse, refuse le futur et l'invalide", () => {
    expect(
      schemaSignature.parse({ clientId: id, consentementId: id, signeLe: "2026-12-01" }).signeLe,
    ).toEqual(new Date("2026-12-01T00:00:00Z"));
    expect(
      schemaSignature.parse({ clientId: id, consentementId: id, signeLe: "01.12.2026" }).signeLe,
    ).toEqual(new Date("2026-12-01T00:00:00Z"));
    const demain = new Date(aujourdhuiUtc().getTime() + 86_400_000).toISOString().slice(0, 10);
    const futur = schemaSignature.safeParse({ clientId: id, consentementId: id, signeLe: demain });
    expect(futur.success).toBe(false);
    expect(futur.error?.issues[0]?.message).toMatch(/futur/);
    expect(
      schemaSignature.safeParse({ clientId: id, consentementId: id, signeLe: "2026-02-30" })
        .success,
    ).toBe(false);
    expect(
      schemaSignature.safeParse({ clientId: id, consentementId: id, signeLe: "hier" }).success,
    ).toBe(false);
  });

  it("exige un motif de révocation d'au moins 3 caractères", () => {
    const base = { clientId: id, consentementId: id, revoqueLe: "2026-12-01" };
    expect(schemaRevocation.safeParse({ ...base, motif: "  " }).success).toBe(false);
    expect(schemaRevocation.safeParse({ ...base }).success).toBe(false);
    expect(schemaRevocation.safeParse({ ...base, motif: "ab" }).success).toBe(false);
    expect(schemaRevocation.parse({ ...base, motif: "  Demande du client  " }).motif).toBe(
      "Demande du client",
    );
  });
});

describe("consentements : état affiché", () => {
  it("renvoie « aucun » sans consentement et la version en vigueur par code", () => {
    expect(etatConsentement([], textes, "traitement_donnees")).toEqual({ statut: "aucun" });
    expect(versionEnVigueur(textes, "traitement_donnees")).toBe(2);
    expect(versionEnVigueur(textes, "partage_intra_groupe")).toBeNull();
  });

  it("prend le consentement le plus récent et sa date", () => {
    const liste = [
      consentement({
        statut: "signe",
        version: 1,
        signeLe: new Date("2026-11-01T00:00:00Z"),
        createdAt: new Date("2026-10-01T00:00:00Z"),
      }),
      consentement({ statut: "a_signer", version: 2, createdAt: new Date("2026-12-01T00:00:00Z") }),
    ];
    expect(etatConsentement(liste, textes, "traitement_donnees")).toEqual({
      statut: "a_signer",
      version: 2,
      date: null,
      aRenouveler: false,
    });
  });

  it("signale « à renouveler » quand une version plus récente du texte est en vigueur", () => {
    const signeV1 = consentement({
      statut: "signe",
      version: 1,
      signeLe: new Date("2026-11-01T00:00:00Z"),
    });
    const etat = etatConsentement([signeV1], textes, "traitement_donnees");
    expect(etat).toMatchObject({ statut: "signe", version: 1, aRenouveler: true });
    expect(libelleEtat(etat)).toBe("Signé · v1 · à renouveler");
    const signeV2 = consentement({ statut: "signe", version: 2, signeLe: new Date() });
    expect(etatConsentement([signeV2], textes, "traitement_donnees")).toMatchObject({
      aRenouveler: false,
    });
    expect(libelleEtat({ statut: "aucun" })).toBe("Aucun consentement");
    expect(libelleEtat({ statut: "revoque", version: 2, date: null, aRenouveler: false })).toBe(
      "Révoqué · v2",
    );
  });

  it("propose un nouveau consentement sauf en attente ou déjà signé sur la version en vigueur", () => {
    expect(codesProposables([], textes)).toEqual(["traitement_donnees", "communication"]);
    expect(codesProposables([consentement({ statut: "a_signer", version: 2 })], textes)).toEqual([
      "communication",
    ]);
    expect(codesProposables([consentement({ statut: "signe", version: 2 })], textes)).toEqual([
      "communication",
    ]);
    // Signé sur l'ancienne version : à renouveler, donc proposé.
    expect(codesProposables([consentement({ statut: "signe", version: 1 })], textes)).toEqual([
      "traitement_donnees",
      "communication",
    ]);
    expect(codesProposables([consentement({ statut: "refuse", version: 2 })], textes)).toEqual([
      "traitement_donnees",
      "communication",
    ]);
  });
});

describe("consentements : PDF", () => {
  it("découpe le markdown minimal en titres et paragraphes", () => {
    expect(
      decouperContenu("## Titre\n\nPremier paragraphe\nsur deux lignes.\n\n\nSecond.\n"),
    ).toEqual([
      { type: "titre", texte: "Titre" },
      { type: "paragraphe", texte: "Premier paragraphe sur deux lignes." },
      { type: "paragraphe", texte: "Second." },
    ]);
  });
});
