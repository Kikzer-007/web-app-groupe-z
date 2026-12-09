import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { estCleValide } from "../regles";
import { CleStockageInvalide, type Stockage } from "./types";

/**
 * Stockage sur disque : `<racine>/<cle>`. La clé est validée contre un motif
 * strict (aucune traversée possible) et l'écriture est atomique (fichier
 * temporaire puis renommage).
 */
export function creerStockageLocal(racine: string): Stockage {
  const base = path.resolve(racine);

  function chemin(cle: string): string {
    if (!estCleValide(cle)) {
      throw new CleStockageInvalide(cle);
    }
    const complet = path.resolve(base, cle);
    if (!complet.startsWith(base + path.sep)) {
      throw new CleStockageInvalide(cle);
    }
    return complet;
  }

  return {
    type: "local",
    async deposer(cle, contenu) {
      const cible = chemin(cle);
      await mkdir(path.dirname(cible), { recursive: true });
      const temporaire = `${cible}.${process.pid}.${Date.now()}.tmp`;
      await writeFile(temporaire, contenu, { mode: 0o600, flag: "wx" });
      await rename(temporaire, cible);
    },
    async lire(cle) {
      try {
        return new Uint8Array(await readFile(chemin(cle)));
      } catch (erreur) {
        if ((erreur as NodeJS.ErrnoException).code === "ENOENT") {
          return null;
        }
        throw erreur;
      }
    },
    async supprimer(cle) {
      await rm(chemin(cle), { force: true });
    },
  };
}
