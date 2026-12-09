import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import {
  cleStockage,
  detecterType,
  dispositionContenu,
  estCleValide,
  extensionDe,
  formaterTaille,
  nettoyerNom,
  peutAfficherEnLigne,
  schemaDepot,
  sensibiliteAutorisee,
  TAILLE_MAX_OCTETS,
  verifierFichier,
} from "@/lib/documents/regles";
import { creerStockageLocal } from "@/lib/documents/stockage/local";
import { creerStockageS3, signerSigV4 } from "@/lib/documents/stockage/s3";

/** Phase 1, étape 7 : règles des documents, stockage local, signature S3. */

const PDF = new TextEncoder().encode("%PDF-1.7\n%âãÏÓ\n1 0 obj\n<<>>\nendobj\n");
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46]);
const ZIP = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0, 0, 0]);
const OLE = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0]);
const WEBP = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x24, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20,
]);

describe("documents : type réel", () => {
  it("reconnaît les signatures binaires quand l'extension concorde", () => {
    expect(detecterType(PDF, "Police.PDF")).toBe("application/pdf");
    expect(detecterType(PNG, "scan.png")).toBe("image/png");
    expect(detecterType(JPEG, "photo.jpeg")).toBe("image/jpeg");
    expect(detecterType(WEBP, "photo.webp")).toBe("image/webp");
    expect(detecterType(ZIP, "contrat.docx")).toBe(
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    );
    expect(detecterType(ZIP, "comptes.xlsx")).toBe(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    expect(detecterType(OLE, "ancien.doc")).toBe("application/msword");
    expect(detecterType(OLE, "ancien.xls")).toBe("application/vnd.ms-excel");
    expect(detecterType(new TextEncoder().encode("a;b\n1;2\n"), "export.csv")).toBe("text/csv");
    expect(detecterType(new TextEncoder().encode("Bonjour\tà tous\r\n"), "note.txt")).toBe(
      "text/plain",
    );
  });

  it("refuse un contenu qui ne correspond pas à l'extension", () => {
    expect(detecterType(PDF, "piege.exe")).toBeNull();
    expect(detecterType(PDF, "faux.png")).toBeNull();
    expect(detecterType(ZIP, "archive.zip")).toBeNull();
    expect(detecterType(ZIP, "faux.pdf")).toBeNull();
    expect(detecterType(OLE, "faux.docx")).toBeNull();
    expect(detecterType(new TextEncoder().encode("<html>"), "page.html")).toBeNull();
    expect(detecterType(new Uint8Array([0x4d, 0x5a, 0x90, 0]), "binaire.txt")).toBeNull();
    expect(detecterType(new Uint8Array([0xff, 0xfe, 0x41]), "utf16.txt")).toBeNull();
    expect(detecterType(new Uint8Array(0), "vide.txt")).toBeNull();
  });

  it("extrait l'extension et sait ce qui s'affiche en ligne", () => {
    expect(extensionDe("C:\\Users\\x\\Rapport.Final.PDF")).toBe("pdf");
    expect(extensionDe("sans-extension")).toBe("");
    expect(extensionDe(".env")).toBe("");
    expect(peutAfficherEnLigne("application/pdf")).toBe(true);
    expect(peutAfficherEnLigne("image/png")).toBe(true);
    expect(peutAfficherEnLigne("application/msword")).toBe(false);
    expect(peutAfficherEnLigne("text/html")).toBe(false);
  });
});

describe("documents : nom, taille, sensibilité", () => {
  it("nettoie le nom affiché sans toucher à la clé de stockage", () => {
    expect(nettoyerNom("../../etc/passwd")).toBe("etc/passwd".split("/").pop());
    expect(nettoyerNom("C:\\Users\\x\\  Décompte   AVS <2026>.pdf")).toBe("Décompte AVS 2026.pdf");
    expect(nettoyerNom("\u0000\u001f")).toBe("document");
    expect(nettoyerNom("...secret.txt")).toBe("secret.txt");
    const long = `${"a".repeat(200)}.pdf`;
    expect(nettoyerNom(long)).toHaveLength(150);
    expect(nettoyerNom(long).endsWith(".pdf")).toBe(true);
    expect(nettoyerNom("e\u0301te\u0301.pdf")).toBe("été.pdf");
  });

  it("formate la taille et l'en-tête Content-Disposition", () => {
    expect(formaterTaille(512)).toBe("512 o");
    expect(formaterTaille(350 * 1024)).toBe("350 ko");
    expect(formaterTaille(1.25 * 1024 * 1024)).toBe("1.3 Mo");
    expect(formaterTaille(2 * 1024 * 1024)).toBe("2 Mo");
    expect(dispositionContenu('Décompte "AVS".pdf', "attachment")).toBe(
      `attachment; filename="D_compte _AVS_.pdf"; filename*=UTF-8''D%C3%A9compte%20%22AVS%22.pdf`,
    );
    expect(dispositionContenu("a.pdf", "inline")).toMatch(/^inline; /);
  });

  it("interdit d'abaisser la sensibilité sous celle de la catégorie", () => {
    expect(sensibiliteAutorisee("salaire", "normale")).toBe(false);
    expect(sensibiliteAutorisee("salaire", "salaire")).toBe(true);
    expect(sensibiliteAutorisee("fiscal", "sante")).toBe(false);
    expect(sensibiliteAutorisee("correspondance", "normale")).toBe(true);
    expect(sensibiliteAutorisee("correspondance", "salaire")).toBe(true);
  });

  it("valide le formulaire de dépôt et déduit la sensibilité de la catégorie", () => {
    const clientId = "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b";
    const lu = schemaDepot.safeParse({
      clientId,
      categorie: "salaire",
      sensibilite: "",
      entite: "",
    });
    expect(lu.success && lu.data.sensibilite).toBe("salaire");
    expect(lu.success && lu.data.entite).toBeUndefined();
    const abaisse = schemaDepot.safeParse({
      clientId,
      categorie: "salaire",
      sensibilite: "normale",
    });
    expect(abaisse.success).toBe(false);
    const scan = schemaDepot.safeParse({ clientId, categorie: "autre", consentementId: clientId });
    expect(scan.success).toBe(false);
    expect(
      schemaDepot.safeParse({ clientId, categorie: "consentement", consentementId: clientId })
        .success,
    ).toBe(true);
    expect(schemaDepot.safeParse({ clientId, categorie: "inconnue" }).success).toBe(false);
  });

  it("contrôle taille, vide et type avant toute écriture", () => {
    expect(verifierFichier({ nom: "a.pdf", octets: new Uint8Array(0) })).toEqual({
      ok: false,
      erreur: "Le fichier est vide.",
    });
    const trop = verifierFichier({ nom: "a.pdf", octets: new Uint8Array(TAILLE_MAX_OCTETS + 1) });
    expect(trop.ok).toBe(false);
    expect(!trop.ok && trop.erreur).toMatch(/25 Mo/);
    const limite = verifierFichier({ nom: "a.pdf", octets: new Uint8Array(TAILLE_MAX_OCTETS) });
    expect(limite.ok).toBe(false); // des zéros ne sont pas un PDF
    const ok = verifierFichier({ nom: " ../Rapport.pdf ", octets: PDF });
    expect(ok).toEqual({ ok: true, nom: "Rapport.pdf", mimeType: "application/pdf" });
  });

  it("construit et valide les clés de stockage", () => {
    const cle = cleStockage(
      "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b",
      "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5c",
    );
    expect(estCleValide(cle)).toBe(true);
    expect(estCleValide("clients/../x")).toBe(false);
    expect(estCleValide("clients/0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b/rapport.pdf")).toBe(false);
    expect(estCleValide(`${cle}/`)).toBe(false);
  });
});

describe("documents : stockage local", () => {
  let racine: string;
  afterAll(async () => {
    if (racine) {
      await rm(racine, { recursive: true, force: true });
    }
  });

  it("dépose, lit et supprime sous une clé opaque, sans fichier temporaire résiduel", async () => {
    racine = await mkdtemp(path.join(tmpdir(), "groupez-docs-"));
    const stockage = creerStockageLocal(racine);
    const cle = cleStockage(
      "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b",
      "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5c",
    );
    expect(await stockage.lire(cle)).toBeNull();
    await stockage.deposer(cle, PDF, "application/pdf");
    expect(Buffer.from((await stockage.lire(cle)) ?? []).equals(Buffer.from(PDF))).toBe(true);
    const fichiers = await readdir(
      path.join(racine, "clients", "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b"),
    );
    expect(fichiers).toEqual(["0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5c"]);
    await stockage.supprimer(cle);
    expect(await stockage.lire(cle)).toBeNull();
    await stockage.supprimer(cle); // idempotent
  });

  it("refuse toute clé hors motif (traversée de répertoire)", async () => {
    const stockage = creerStockageLocal(racine);
    await expect(stockage.lire("../../etc/passwd")).rejects.toThrow(/Clé de stockage invalide/);
    await expect(stockage.deposer("clients/x/y", PDF, "application/pdf")).rejects.toThrow(
      /Clé de stockage invalide/,
    );
  });
});

describe("documents : stockage S3 (signature v4)", () => {
  const identifiants = {
    accessKeyId: "AKIAIOSFODNN7EXAMPLE",
    secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
  };

  it("reproduit le vecteur de test AWS « GET Object »", () => {
    const autorisation = signerSigV4({
      methode: "GET",
      url: new URL("https://examplebucket.s3.amazonaws.com/test.txt"),
      entetes: {
        Range: "bytes=0-9",
        "x-amz-content-sha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
        "x-amz-date": "20130524T000000Z",
      },
      region: "us-east-1",
      ...identifiants,
    });
    expect(autorisation).toBe(
      "AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request, SignedHeaders=host;range;x-amz-content-sha256;x-amz-date, Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41",
    );
  });

  it("reproduit le vecteur de test AWS « PUT Object » (chemin encodé)", () => {
    const autorisation = signerSigV4({
      methode: "PUT",
      url: new URL("https://examplebucket.s3.amazonaws.com/test$file.text"),
      entetes: {
        Date: "Fri, 24 May 2013 00:00:00 GMT",
        "x-amz-content-sha256": "44ce7dd67c959e0d3524ffac1771dfbba87d2b6b4b4e99e42034a8b803f8b072",
        "x-amz-date": "20130524T000000Z",
        "x-amz-storage-class": "REDUCED_REDUNDANCY",
      },
      region: "us-east-1",
      ...identifiants,
    });
    expect(autorisation).toMatch(
      /Signature=98ad721746da40c64f1a55b78f14c238d841ea1380cd77a1b5971af0ece108bd$/,
    );
  });

  it("adresse le bucket par chemin, signe chaque appel et traduit les réponses", async () => {
    const appels: { url: string; init: RequestInit }[] = [];
    let reponse: Response = new Response(null, { status: 200 });
    const stockage = creerStockageS3({
      endpoint: "https://projet.storage.supabase.co/storage/v1/s3/",
      region: "eu-central-2",
      bucket: "documents",
      ...identifiants,
      maintenant: () => new Date("2026-12-09T10:00:00Z"),
      fetch: async (url, init) => {
        appels.push({ url: String(url), init: init ?? {} });
        return reponse;
      },
    });
    const cle = cleStockage(
      "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b",
      "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5c",
    );
    await stockage.deposer(cle, PDF, "application/pdf");
    expect(appels[0]?.url).toBe(
      `https://projet.storage.supabase.co/storage/v1/s3/documents/${cle}`,
    );
    expect(appels[0]?.init.method).toBe("PUT");
    const entetes = appels[0]?.init.headers as Record<string, string>;
    expect(entetes["content-type"]).toBe("application/pdf");
    expect(entetes["x-amz-date"]).toBe("20261209T100000Z");
    expect(entetes["Authorization"]).toMatch(
      /^AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE\/20261209\/eu-central-2\/s3\/aws4_request, SignedHeaders=content-type;host;x-amz-content-sha256;x-amz-date, Signature=[0-9a-f]{64}$/,
    );

    reponse = new Response(PDF, { status: 200 });
    const lu = await stockage.lire(cle);
    expect(appels[1]?.init.method).toBe("GET");
    expect(Buffer.from(lu ?? []).equals(Buffer.from(PDF))).toBe(true);

    reponse = new Response(null, { status: 404 });
    expect(await stockage.lire(cle)).toBeNull();
    await stockage.supprimer(cle); // 404 toléré

    reponse = new Response(null, { status: 403 });
    await expect(stockage.deposer(cle, PDF, "application/pdf")).rejects.toThrow(/403/);
    await expect(stockage.lire(cle)).rejects.toThrow(/403/);
    await expect(stockage.lire("clients/../x")).rejects.toThrow(/Clé de stockage invalide/);
  });

  it("refuse une configuration incomplète", () => {
    expect(() =>
      creerStockageS3({ endpoint: "https://s3.test", region: "r", bucket: "", ...identifiants }),
    ).toThrow(/bucket/);
  });
});
