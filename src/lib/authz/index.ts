import "server-only";
import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { journaliserEvenement } from "@/lib/audit";
import { dbPour, type ContexteAcces, type DbContextuel } from "@/lib/db";
import { getSession, requireUser, type UtilisateurConnecte } from "@/lib/auth/session";
import { decider, type Decision } from "./decider";
import type { Permission } from "./permissions";

export { decider, deciderToutes, type Acteur, type Decision } from "./decider";
export {
  estPermission,
  LIBELLES_PERMISSIONS,
  PERMISSIONS_INDIVIDUELLES,
  ROLES_DE_DEPART,
  permissionEntite,
  type Permission,
  type PermissionEntite,
} from "./permissions";
export { getSession, requireUser, type UtilisateurConnecte } from "@/lib/auth/session";

/** Levée par `exiger()` et `avecAutorisation()` quand l'accès est refusé. */
export class AccesRefuse extends Error {
  constructor(
    public readonly permission: Permission,
    public readonly raison: Exclude<Decision, { ok: true }>["raison"],
  ) {
    super(`Accès refusé : ${permission} (${raison})`);
    this.name = "AccesRefuse";
  }
}

async function journaliserRefus(
  utilisateur: UtilisateurConnecte,
  permission: Permission,
  raison: string,
  ressource: string,
): Promise<void> {
  await journaliserEvenement(utilisateur.contexte, {
    action: "acces_refuse",
    ressource,
    details: { permission, raison, roles: utilisateur.roles },
  });
}

/**
 * Vérifie une permission pour l'utilisateur connecté et renvoie son contexte
 * d'accès. Tout refus est journalisé avant d'être signalé.
 */
export async function autoriser(
  utilisateur: UtilisateurConnecte,
  permission: Permission,
  ressource?: string,
): Promise<Decision> {
  const decision = decider(utilisateur, permission);
  if (!decision.ok) {
    await journaliserRefus(utilisateur, permission, decision.raison, ressource ?? permission);
  }
  return decision;
}

/** Pages (composants serveur) : exige la permission, sinon redirige vers /acces-refuse. */
export async function exiger(
  permission: Permission,
  ressource?: string,
): Promise<AutorisationAccordee> {
  const utilisateur = await requireUser();
  const decision = await autoriser(utilisateur, permission, ressource);
  if (!decision.ok) {
    redirect(`/acces-refuse?permission=${encodeURIComponent(permission)}`);
  }
  return { utilisateur, contexte: utilisateur.contexte, db: dbPour(utilisateur.contexte) };
}

export type AutorisationAccordee = {
  utilisateur: UtilisateurConnecte;
  contexte: ContexteAcces;
  db: DbContextuel;
};

/**
 * Server Actions : exécute `action` si la permission est accordée, lève
 * `AccesRefuse` sinon (après journalisation).
 */
export async function avecAutorisation<T>(
  permission: Permission,
  action: (acces: AutorisationAccordee) => Promise<T>,
  ressource?: string,
): Promise<T> {
  const utilisateur = await getSession();
  if (!utilisateur) {
    redirect("/connexion");
  }
  const decision = await autoriser(utilisateur, permission, ressource);
  if (!decision.ok) {
    throw new AccesRefuse(permission, decision.raison);
  }
  return action({ utilisateur, contexte: utilisateur.contexte, db: dbPour(utilisateur.contexte) });
}

type ParamsRoute = { params: Promise<Record<string, string | string[]>> };

export type HandlerAutorise<P extends ParamsRoute = ParamsRoute> = (
  request: Request,
  acces: AutorisationAccordee & { params: Awaited<P["params"]> },
) => Promise<Response> | Response;

type ParamsDe<P extends ParamsRoute> = Awaited<P["params"]>;

/**
 * Route Handlers : enveloppe obligatoire (règle ESLint `route-protegee`).
 *
 * - sans session : 401 ;
 * - permission refusée : 403, refus journalisé ;
 * - la permission peut dépendre des paramètres de route (ex. l'entité dans l'URL).
 */
export function withAuthz<P extends ParamsRoute = ParamsRoute>(
  permission: Permission | ((params: ParamsDe<P>) => Permission | null),
  handler: HandlerAutorise<P>,
) {
  return async (request: Request, contexteRoute: P): Promise<Response> => {
    const utilisateur = await getSession();
    if (!utilisateur) {
      return NextResponse.json({ erreur: "non_authentifie" }, { status: 401 });
    }
    const params = (await contexteRoute.params) as ParamsDe<P>;
    const perm = typeof permission === "function" ? permission(params) : permission;
    if (perm === null) {
      return NextResponse.json({ erreur: "ressource_inconnue" }, { status: 404 });
    }
    const decision = await autoriser(utilisateur, perm, new URL(request.url).pathname);
    if (!decision.ok) {
      return NextResponse.json(
        { erreur: "acces_refuse", raison: decision.raison },
        { status: 403 },
      );
    }
    return handler(request, {
      utilisateur,
      contexte: utilisateur.contexte,
      db: dbPour(utilisateur.contexte),
      params,
    });
  };
}
