import { createHash, createHmac } from "node:crypto";
import { estCleValide } from "../regles";
import { CleStockageInvalide, type Stockage } from "./types";

/**
 * Stockage objet compatible S3 (Supabase Storage, Exoscale SOS, Infomaniak…)
 * avec signature AWS Signature Version 4 calculée ici, sans SDK : trois
 * opérations (PUT, GET, DELETE) sur des clés simples ne justifient pas une
 * dépendance de plusieurs dizaines de paquets. La signature est vérifiée
 * unitairement contre le vecteur de test publié par AWS.
 *
 * Adressage par chemin (`<endpoint>/<bucket>/<cle>`), accepté par tous les
 * fournisseurs compatibles.
 */
export type ConfigurationS3 = {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  /** Injectables pour les tests. */
  fetch?: typeof fetch;
  maintenant?: () => Date;
};

function sha256Hex(donnees: Uint8Array | string): string {
  return createHash("sha256").update(donnees).digest("hex");
}

function hmac(cle: Uint8Array | string, donnees: string): Buffer {
  return createHmac("sha256", cle).update(donnees, "utf8").digest();
}

/** Encodage RFC 3986 d'un segment de chemin (S3 attend un encodage simple). */
function encoderSegment(segment: string): string {
  return encodeURIComponent(segment).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

function dateAmz(date: Date): { amz: string; jour: string } {
  const iso = date
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
  return { amz: iso, jour: iso.slice(0, 8) };
}

export type RequeteASigner = {
  methode: "GET" | "PUT" | "DELETE" | "HEAD";
  url: URL;
  /** En-têtes envoyés, dont `x-amz-content-sha256` et `x-amz-date` ; `host` est ajouté. */
  entetes: Record<string, string>;
  region: string;
  service?: string;
  accessKeyId: string;
  secretAccessKey: string;
};

/** Calcule l'en-tête `Authorization` SigV4 d'une requête (fonction pure, testée). */
export function signerSigV4(requete: RequeteASigner): string {
  const service = requete.service ?? "s3";
  const entetes: Record<string, string> = { host: requete.url.host };
  for (const [nom, valeur] of Object.entries(requete.entetes)) {
    entetes[nom.toLowerCase()] = valeur.trim().replace(/\s+/g, " ");
  }
  const amzDate = entetes["x-amz-date"];
  const empreinteCorps = entetes["x-amz-content-sha256"];
  if (!amzDate || !empreinteCorps) {
    throw new Error("Signature S3 : x-amz-date et x-amz-content-sha256 sont requis");
  }
  const noms = Object.keys(entetes).sort();
  const entetesCanoniques = noms.map((n) => `${n}:${entetes[n]}\n`).join("");
  const entetesSignes = noms.join(";");
  const cheminCanonique =
    requete.url.pathname === "/"
      ? "/"
      : requete.url.pathname
          .split("/")
          .map((s) => encoderSegment(decodeURIComponent(s)))
          .join("/");
  const parametres = [...requete.url.searchParams.entries()]
    .map(([c, v]) => [encoderSegment(c), encoderSegment(v)] as const)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([c, v]) => `${c}=${v}`)
    .join("&");
  const requeteCanonique = [
    requete.methode,
    cheminCanonique,
    parametres,
    entetesCanoniques,
    entetesSignes,
    empreinteCorps,
  ].join("\n");
  const jour = amzDate.slice(0, 8);
  const portee = `${jour}/${requete.region}/${service}/aws4_request`;
  const aSigner = ["AWS4-HMAC-SHA256", amzDate, portee, sha256Hex(requeteCanonique)].join("\n");
  const cleDate = hmac(`AWS4${requete.secretAccessKey}`, jour);
  const cleRegion = hmac(cleDate, requete.region);
  const cleService = hmac(cleRegion, service);
  const cleSignature = hmac(cleService, "aws4_request");
  const signature = hmac(cleSignature, aSigner).toString("hex");
  return `AWS4-HMAC-SHA256 Credential=${requete.accessKeyId}/${portee}, SignedHeaders=${entetesSignes}, Signature=${signature}`;
}

export function creerStockageS3(config: ConfigurationS3): Stockage {
  for (const cle of ["endpoint", "region", "bucket", "accessKeyId", "secretAccessKey"] as const) {
    if (!config[cle]) {
      throw new Error(`Stockage S3 : configuration incomplète (${cle})`);
    }
  }
  const appeler = config.fetch ?? fetch;
  const maintenant = config.maintenant ?? (() => new Date());
  const base = config.endpoint.replace(/\/+$/, "");

  function urlDe(cle: string): URL {
    if (!estCleValide(cle)) {
      throw new CleStockageInvalide(cle);
    }
    return new URL(`${base}/${encoderSegment(config.bucket)}/${cle}`);
  }

  async function requeter(
    methode: "GET" | "PUT" | "DELETE",
    cle: string,
    corps?: Uint8Array,
    mimeType?: string,
  ): Promise<Response> {
    const url = urlDe(cle);
    const entetes: Record<string, string> = {
      "x-amz-date": dateAmz(maintenant()).amz,
      "x-amz-content-sha256": sha256Hex(corps ?? ""),
    };
    if (corps && mimeType) {
      entetes["content-type"] = mimeType;
    }
    const autorisation = signerSigV4({
      methode,
      url,
      entetes,
      region: config.region,
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    });
    return appeler(url, {
      method: methode,
      headers: { ...entetes, Authorization: autorisation },
      body: corps ? new Uint8Array(corps) : undefined,
    });
  }

  return {
    type: "s3",
    async deposer(cle, contenu, mimeType) {
      const reponse = await requeter("PUT", cle, contenu, mimeType);
      if (!reponse.ok) {
        throw new Error(`Stockage S3 : dépôt refusé (${reponse.status})`);
      }
    },
    async lire(cle) {
      const reponse = await requeter("GET", cle);
      if (reponse.status === 404) {
        return null;
      }
      if (!reponse.ok) {
        throw new Error(`Stockage S3 : lecture refusée (${reponse.status})`);
      }
      return new Uint8Array(await reponse.arrayBuffer());
    },
    async supprimer(cle) {
      const reponse = await requeter("DELETE", cle);
      if (!reponse.ok && reponse.status !== 404) {
        throw new Error(`Stockage S3 : suppression refusée (${reponse.status})`);
      }
    },
  };
}
