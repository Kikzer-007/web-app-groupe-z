import "server-only";
import { createHash } from "node:crypto";
import { env } from "@/env";
import {
  decouperEmpreinte,
  refusFormeMotDePasse,
  suffixeTrouve,
  type RefusMotDePasse,
} from "./compte-local-regles";

/**
 * Le mot de passe figure-t-il dans une fuite connue ? API « range » de Have I
 * Been Pwned : seuls les 5 premiers caractères de l'empreinte SHA-1 partent,
 * avec remplissage des réponses. En cas d'indisponibilité, la vérification est
 * ignorée (journalisée en avertissement) : la panne d'un service tiers ne doit
 * pas empêcher d'activer un compte.
 */
export async function motDePasseCompromis(motDePasse: string): Promise<boolean> {
  if (!env.AUTH_VERIFIER_FUITES) {
    return false;
  }
  const { prefixe, suffixe } = decouperEmpreinte(
    createHash("sha1").update(motDePasse, "utf8").digest("hex"),
  );
  try {
    const reponse = await fetch(`https://api.pwnedpasswords.com/range/${prefixe}`, {
      headers: { "Add-Padding": "true", "User-Agent": "groupe-z-web-app" },
      signal: AbortSignal.timeout(3000),
      cache: "no-store",
    });
    if (!reponse.ok) {
      throw new Error(`HTTP ${reponse.status}`);
    }
    return suffixeTrouve(await reponse.text(), suffixe);
  } catch (erreur) {
    console.warn(
      `[auth] vérification des mots de passe compromis indisponible : ${erreur instanceof Error ? erreur.message : String(erreur)}`,
    );
    return false;
  }
}

/** Motif de refus d'un mot de passe (forme ou fuite connue), sinon `null`. */
export async function refusMotDePasse(motDePasse: string): Promise<RefusMotDePasse | null> {
  const forme = refusFormeMotDePasse(motDePasse);
  if (forme) {
    return forme;
  }
  return (await motDePasseCompromis(motDePasse)) ? "compromis" : null;
}
