import type { EntiteCode, RoleCode } from "@/generated/prisma/enums";
import { MATRICE } from "@/lib/authz/permissions";

/**
 * Contexte d'accès posé sur chaque transaction PostgreSQL.
 *
 * C'est la seule information que les politiques Row Level Security connaissent
 * de l'appelant : identité, rôle, entités autorisées, et de quoi tracer la
 * requête dans le journal d'audit (triggers SQL).
 */
export type ContexteAcces =
  | {
      type: "utilisateur";
      utilisateurId: string;
      role: RoleCode;
      entites: readonly EntiteCode[];
      /**
       * Permissions effectives (src/lib/authz : rôle + individuelles), lues par les
       * politiques RLS de sensibilité et nLPD. Absentes : celles du rôle seul.
       */
      permissions?: readonly string[];
      requete?: ContexteRequete;
    }
  | {
      /** Appel de Windmill via /api/integration/*, authentifié par jeton de service. */
      type: "service";
      libelle: string;
      requete?: ContexteRequete;
    }
  | {
      /**
       * Tâches internes : seed, maintenance, moteur de règles (« moteur-regles »).
       * Jamais pour agir au nom d'un utilisateur : une requête HTTP n'obtient ce
       * contexte qu'après son propre contrôle d'accès, pour un traitement à part.
       */
      type: "systeme";
      libelle: string;
      requete?: ContexteRequete;
    };

export type ContexteRequete = {
  requeteId?: string;
  ip?: string;
  userAgent?: string;
};

/** Paramètres de session PostgreSQL (`SET LOCAL app.*`) dérivés du contexte. */
export type ParametresSession = {
  "app.acteur_type": "utilisateur" | "service" | "systeme";
  "app.acteur_libelle": string;
  "app.utilisateur_id": string;
  "app.role": string;
  "app.entites": string;
  "app.permissions": string;
  "app.requete_id": string;
  "app.ip": string;
  "app.user_agent": string;
};

export function parametresPour(ctx: ContexteAcces): ParametresSession {
  const requete = ctx.requete ?? {};
  const communs = {
    "app.requete_id": requete.requeteId ?? "",
    "app.ip": requete.ip ?? "",
    "app.user_agent": (requete.userAgent ?? "").slice(0, 512),
  };
  switch (ctx.type) {
    case "utilisateur":
      return {
        "app.acteur_type": "utilisateur",
        "app.acteur_libelle": "",
        "app.utilisateur_id": ctx.utilisateurId,
        "app.role": ctx.role,
        "app.entites": [...new Set(ctx.entites)].sort().join(","),
        "app.permissions": [...new Set(ctx.permissions ?? MATRICE[ctx.role])].sort().join(","),
        ...communs,
      };
    case "service":
      return {
        "app.acteur_type": "service",
        "app.acteur_libelle": ctx.libelle,
        "app.utilisateur_id": "",
        "app.role": "service",
        "app.entites": "courtage,fiduciaire,informatique",
        "app.permissions": "",
        ...communs,
      };
    case "systeme":
      return {
        "app.acteur_type": "systeme",
        "app.acteur_libelle": ctx.libelle,
        "app.utilisateur_id": "",
        "app.role": "systeme",
        "app.entites": "courtage,fiduciaire,informatique",
        "app.permissions": "",
        ...communs,
      };
  }
}
