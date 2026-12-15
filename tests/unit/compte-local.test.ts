import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  decouperEmpreinte,
  domaineDe,
  etatCompteLocal,
  lienActivation,
  messageErreurMotDePasse,
  methodePourEmail,
  refusFormeMotDePasse,
  secretDeUriTotp,
  suffixeTrouve,
} from "@/lib/auth/compte-local-regles";
import { courrielFichier } from "@/lib/courriel/fichier";

/** FMS lot 0, étape 0.8 : règles du compte local (GU-3, GU-6). */

describe("méthode de connexion (GU-6)", () => {
  const domaines = ["groupe-z.ch", "netzys.ch"];
  it("Microsoft pour les domaines du tenant, compte local sinon", () => {
    expect(methodePourEmail("claire@groupe-z.ch", domaines)).toBe("microsoft");
    expect(methodePourEmail("Ines@NETZYS.CH", domaines)).toBe("microsoft");
    expect(methodePourEmail("stagiaire@exemple.test", domaines)).toBe("local");
    // Un sous-domaine n'est pas le domaine du tenant.
    expect(methodePourEmail("x@mail.groupe-z.ch", domaines)).toBe("local");
  });
  it("sans domaine configuré, tout reste Microsoft", () => {
    expect(methodePourEmail("stagiaire@exemple.test", [])).toBe("microsoft");
  });
  it("lit le domaine après le dernier @", () => {
    expect(domaineDe("a@b@Exemple.Test")).toBe("exemple.test");
    expect(domaineDe("sans-arobase")).toBe("");
  });
});

describe("mot de passe", () => {
  it("12 à 128 caractères, pas que des espaces", () => {
    expect(refusFormeMotDePasse("onze-carac")).toBe("court");
    expect(refusFormeMotDePasse("x".repeat(129))).toBe("long");
    expect(refusFormeMotDePasse(" ".repeat(12))).toBe("vide");
    expect(refusFormeMotDePasse("Marmotte-Verte-2026")).toBeNull();
  });
  it("les messages viennent d'une liste fermée de codes", () => {
    expect(messageErreurMotDePasse("compromis")).toMatch(/fuite/);
    expect(messageErreurMotDePasse("lien")).toMatch(/plus valable/);
    expect(messageErreurMotDePasse("Texte libre injecté")).toBeUndefined();
    expect(messageErreurMotDePasse(undefined)).toBeUndefined();
  });
  it("k-anonymat : seuls 5 caractères de l'empreinte sont envoyés", () => {
    // SHA-1 de « password » : 5BAA61E4C9B93F3F0682250B6CF8331B7EE68FD8
    const { prefixe, suffixe } = decouperEmpreinte("5baa61e4c9b93f3f0682250b6cf8331b7ee68fd8");
    expect(prefixe).toBe("5BAA6");
    expect(suffixe).toBe("1E4C9B93F3F0682250B6CF8331B7EE68FD8");
    const reponse =
      "0018A45C4D1DEF81644B54AB7F969B88D65:0\r\n1E4C9B93F3F0682250B6CF8331B7EE68FD8:9545824\r\n";
    expect(suffixeTrouve(reponse, suffixe)).toBe(true);
    // Une ligne de remplissage (compte 0) ne compte pas.
    expect(suffixeTrouve(reponse, "0018A45C4D1DEF81644B54AB7F969B88D65")).toBe(false);
  });
});

describe("liens et double authentification", () => {
  it("le lien mène à /activer avec le jeton", () => {
    expect(lienActivation("https://app.groupe-z.ch", "abc")).toBe(
      "https://app.groupe-z.ch/activer?jeton=abc",
    );
    expect(lienActivation("http://localhost:3000", "abc", true)).toBe(
      "http://localhost:3000/activer?jeton=abc&reinitialisation=1",
    );
  });
  it("la clé TOTP se lit dans l'URI, par groupes de quatre", () => {
    expect(
      secretDeUriTotp("otpauth://totp/Groupe%20Z:sara?secret=JBSWY3DPEHPK3PXP&issuer=Groupe%20Z"),
    ).toBe("JBSW Y3DP EHPK 3PXP");
    expect(secretDeUriTotp("pas une uri")).toBeNull();
  });
});

describe("état d'un compte local", () => {
  const maintenant = new Date("2026-12-15T10:00:00Z");
  const etat = (p: Partial<Parameters<typeof etatCompteLocal>[0]>) =>
    etatCompteLocal({
      motDePasseDefini: false,
      doubleAuthentification: false,
      invitationExpireLe: null,
      maintenant,
      ...p,
    });
  it("suit l'invitation, puis le mot de passe, puis la double authentification", () => {
    expect(etat({})).toBe("invitation_a_envoyer");
    expect(etat({ invitationExpireLe: new Date("2026-12-16T10:00:00Z") })).toBe(
      "invitation_envoyee",
    );
    expect(etat({ invitationExpireLe: new Date("2026-12-14T10:00:00Z") })).toBe(
      "invitation_expiree",
    );
    expect(etat({ motDePasseDefini: true })).toBe("double_authentification_a_configurer");
    expect(etat({ motDePasseDefini: true, doubleAuthentification: true })).toBe("actif");
  });
});

describe("courriel : fichier", () => {
  it("écrit chaque message dans le dossier, lisible par les tests", async () => {
    const dossier = await mkdtemp(path.join(tmpdir(), "courriels-"));
    try {
      const r = await courrielFichier(dossier).envoyer({
        a: "sara@exemple.test",
        sujet: "Invitation",
        texte: "Lien : http://localhost:3000/activer?jeton=x",
      });
      expect(r.fournisseur).toBe("fichier");
      const [nom] = await readdir(dossier);
      const contenu = JSON.parse(await readFile(path.join(dossier, nom!), "utf8"));
      expect(contenu).toMatchObject({ a: ["sara@exemple.test"], sujet: "Invitation" });
      expect(contenu.texte).toContain("/activer?jeton=x");
    } finally {
      await rm(dossier, { recursive: true, force: true });
    }
  });
});
