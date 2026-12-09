import "server-only";
import { env } from "@/env";
import { creerStockageLocal } from "./local";
import { creerStockageS3 } from "./s3";
import type { Stockage } from "./types";

export type { Stockage } from "./types";
export { CleStockageInvalide } from "./types";

let instance: Stockage | undefined;

/** Stockage configuré par `DOCUMENTS_STOCKAGE` (local par défaut, s3 avec les variables S3_*). */
export function stockageDocuments(): Stockage {
  if (!instance) {
    instance =
      env.DOCUMENTS_STOCKAGE === "s3"
        ? creerStockageS3({
            endpoint: env.S3_ENDPOINT ?? "",
            region: env.S3_REGION ?? "",
            bucket: env.S3_BUCKET ?? "",
            accessKeyId: env.S3_ACCESS_KEY_ID ?? "",
            secretAccessKey: env.S3_SECRET_ACCESS_KEY ?? "",
          })
        : creerStockageLocal(env.DOCUMENTS_RACINE);
  }
  return instance;
}
