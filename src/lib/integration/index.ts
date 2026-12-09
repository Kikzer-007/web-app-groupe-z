import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { env } from "@/env";
import { journaliserEvenement } from "@/lib/audit";
import type { ContexteAcces } from "@/lib/db";
import { contexteDepuisEntetes } from "@/lib/requete/contexte";
import { entetesLimite, limiteur } from "@/lib/securite/limiteur";
import { verifierJetonService, type VerificationJeton } from "./jeton";

export { verifierJetonService, extraireJeton, type VerificationJeton } from "./jeton";

/** Nom de l'acteur de service dans le journal d'audit et les politiques RLS. */
export const ACTEUR_INTEGRATION = "windmill";

const REGLES_INTEGRATION = { max: env.INTEGRATION_LIMITE_PAR_MINUTE, fenetreMs: 60_000 };

export type ContexteIntegration = {
  contexte: ContexteAcces & { type: "service" };
  generation: Extract<VerificationJeton, { ok: true }>["generation"];
  requeteId?: string;
};

type Handler<P> = (
  request: NextRequest,
  contexte: ContexteIntegration,
  params: P,
) => Promise<Response> | Response;

function reponseErreur(statut: number, erreur: string, entetes: Record<string, string> = {}) {
  return NextResponse.json(
    { erreur },
    { status: statut, headers: { "Cache-Control": "no-store", ...entetes } },
  );
}

/**
 * Enveloppe des routes `/api/integration/*` appelées par Windmill.
 *
 * - limitation de débit par adresse IP (en-têtes RateLimit-*) ;
 * - jeton de service `Authorization: Bearer …`, comparé en temps constant, avec
 *   rotation (jeton courant + jeton précédent) ;
 * - tout refus est journalisé (acteur `service`, action `acces_refuse`) ;
 * - les cookies de session sont ignorés : un collaborateur connecté ne devient
 *   jamais un service, et inversement.
 */
export function withServiceToken<P = Record<string, never>>(handler: Handler<P>) {
  return async (
    request: NextRequest,
    contexteRoute?: { params: Promise<P> },
  ): Promise<Response> => {
    const requete = contexteDepuisEntetes(request.headers);
    const contexte: ContexteAcces & { type: "service" } = {
      type: "service",
      libelle: ACTEUR_INTEGRATION,
      requete,
    };
    const ressource = new URL(request.url).pathname;

    const limite = limiteur("integration", REGLES_INTEGRATION).consommer(requete.ip ?? "inconnue");
    const entetes = entetesLimite(limite, REGLES_INTEGRATION);
    if (!limite.autorise) {
      await journaliserEvenement(contexte, {
        action: "acces_refuse",
        ressource,
        details: { raison: "debit_depasse" },
      });
      return reponseErreur(429, "debit_depasse", entetes);
    }

    const verification = verifierJetonService(request.headers.get("authorization"), {
      courant: env.INTEGRATION_SERVICE_TOKEN,
      precedent: env.INTEGRATION_SERVICE_TOKEN_PRECEDENT,
    });
    if (!verification.ok) {
      await journaliserEvenement(contexte, {
        action: "acces_refuse",
        ressource,
        details: { raison: verification.raison },
      });
      const statut = verification.raison === "service_desactive" ? 503 : 401;
      return reponseErreur(statut, verification.raison, {
        ...entetes,
        ...(statut === 401 ? { "WWW-Authenticate": 'Bearer realm="integration"' } : {}),
      });
    }

    const params = contexteRoute ? await contexteRoute.params : ({} as P);
    const reponse = await handler(
      request,
      { contexte, generation: verification.generation, requeteId: requete.requeteId },
      params,
    );
    for (const [k, v] of Object.entries(entetes)) reponse.headers.set(k, v);
    reponse.headers.set("Cache-Control", "no-store");
    return reponse;
  };
}

/**
 * Enveloppe des routes `/api/cron/*` appelées par le planificateur Vercel
 * (`vercel.json`), qui envoie `Authorization: Bearer <CRON_SECRET>`. Même
 * vérification en temps constant que le jeton de service, sans rotation ; sans
 * la variable la route répond 503. Le traitement tourne sous l'acteur
 * `systeme` fourni par l'appelant (ex. « moteur-regles »).
 */
export function withCronSecret(
  acteur: string,
  handler: (
    request: NextRequest,
    contexte: ContexteAcces & { type: "systeme" },
  ) => Promise<Response>,
) {
  return async (request: NextRequest): Promise<Response> => {
    const requete = contexteDepuisEntetes(request.headers);
    const contexte: ContexteAcces & { type: "systeme" } = {
      type: "systeme",
      libelle: acteur,
      requete,
    };
    const verification = verifierJetonService(request.headers.get("authorization"), {
      courant: env.CRON_SECRET,
    });
    if (!verification.ok) {
      await journaliserEvenement(contexte, {
        action: "acces_refuse",
        ressource: new URL(request.url).pathname,
        details: { raison: verification.raison },
      });
      return reponseErreur(
        verification.raison === "service_desactive" ? 503 : 401,
        verification.raison,
      );
    }
    const reponse = await handler(request, contexte);
    reponse.headers.set("Cache-Control", "no-store");
    return reponse;
  };
}
