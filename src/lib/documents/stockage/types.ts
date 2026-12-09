/**
 * Stockage des fichiers des documents, derrière une interface : disque local
 * (développement, Docker : volume) ou objet compatible S3 (Supabase Storage
 * à Zurich en test, stockage objet suisse en production). Les clés sont
 * opaques (`clients/<uuid>/<uuid>`), jamais le nom d'origine ; le chiffrement
 * au repos est assuré par le fournisseur.
 */
export interface Stockage {
  readonly type: "local" | "s3";
  deposer(cle: string, contenu: Uint8Array, mimeType: string): Promise<void>;
  /** `null` si la clé n'existe pas. */
  lire(cle: string): Promise<Uint8Array | null>;
  /** Silencieux si la clé n'existe pas. */
  supprimer(cle: string): Promise<void>;
}

export class CleStockageInvalide extends Error {
  constructor(cle: string) {
    super(`Clé de stockage invalide : ${cle}`);
    this.name = "CleStockageInvalide";
  }
}
