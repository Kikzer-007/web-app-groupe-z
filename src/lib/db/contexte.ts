import type { EntiteCode } from "@/generated/prisma/enums";

/**
 * Contexte d'accès posé sur chaque transaction PostgreSQL.
 *
 * C'est la seule information que les politiques Row Level Security connaissent
 * de l'appelant : identité, rôles, entités et permissions, et de quoi tracer la
 * requête dans le journal d'audit (triggers SQL).
 */
export type ContexteAcces =
  | {
      type: "utilisateur";
      utilisateurId: string;
      /** Codes des rôles actifs ; vide pour un compte en attente (aucun droit). */
      roles: readonly string[];
      entites: readonly EntiteCode[];
      /**
       * Permissions effectives (calculerDroits : rôles + octrois individuels),
       * lues par les politiques RLS (`app_a_permission`).
       */
      permissions: readonly string[];
      /** Périmètres hors défaut par module (calculerDroits) ; absent : « entite ». */
      perimetres?: Readonly<Record<string, string>>;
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
  "app.roles": string;
  "app.entites": string;
  "app.permissions": string;
  "app.perimetres": string;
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
        "app.roles": [...new Set(ctx.roles)].sort().join(","),
        "app.entites": [...new Set(ctx.entites)].sort().join(","),
        "app.permissions": [...new Set(ctx.permissions)].sort().join(","),
        "app.perimetres": Object.entries(ctx.perimetres ?? {})
          .filter(([, perimetre]) => perimetre !== "entite")
          .map(([module, perimetre]) => `${module}:${perimetre}`)
          .sort()
          .join(","),
        ...communs,
      };
    case "service":
      return {
        "app.acteur_type": "service",
        "app.acteur_libelle": ctx.libelle,
        "app.utilisateur_id": "",
        "app.roles": "",
        "app.entites": "courtage,fiduciaire,informatique",
        "app.permissions": "",
        "app.perimetres": "",
        ...communs,
      };
    case "systeme":
      return {
        "app.acteur_type": "systeme",
        "app.acteur_libelle": ctx.libelle,
        "app.utilisateur_id": "",
        "app.roles": "",
        "app.entites": "courtage,fiduciaire,informatique",
        "app.permissions": "",
        "app.perimetres": "",
        ...communs,
      };
  }
}
