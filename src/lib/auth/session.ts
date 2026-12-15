import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { EntiteCode, MethodeConnexion, Perimetre } from "@/generated/prisma/enums";
import { dbPour, type ContexteAcces } from "@/lib/db";
import { contexteDepuisEntetes } from "@/lib/requete/contexte";
import { droitsDeFiche, permissionsIndividuelles, SELECTION_DROITS } from "@/lib/authz/chargement";
import { estPermission, type Permission } from "@/lib/authz/permissions";
import { auth, SESSION_DUREE_ABSOLUE_MS } from "./serveur";

/** Collaborateur connecté, tel que le reste de l'application le voit. */
export type UtilisateurConnecte = {
  id: string;
  email: string;
  prenom: string;
  nom: string;
  actif: boolean;
  /** Codes des rôles actifs (plusieurs possibles) ; vide : compte en attente. */
  roles: string[];
  /** Libellés des rôles actifs, pour l'affichage. */
  libellesRoles: string[];
  entites: EntiteCode[];
  /** Permissions effectives : rôles + octrois − restrictions − modules désactivés. */
  permissions: Permission[];
  /** Périmètres hors défaut (« entite »), par module. */
  perimetres: Record<string, Perimetre>;
  /** Super-administrateur (étape 0.4). */
  superAdmin: boolean;
  /** Microsoft ou compte local (étape 0.8, GU-6). */
  methodeConnexion: MethodeConnexion;
  /**
   * Compte local connecté par mot de passe mais sans double authentification
   * configurée : aucun droit tant qu'elle ne l'est pas (GU-3).
   */
  doubleAuthentificationAConfigurer: boolean;
  permissionsSupplementaires: Permission[];
  sessionId: string;
  /** Contexte d'accès à passer à dbPour() / transactionPour(). */
  contexte: ContexteAcces;
};

/**
 * Session courante, ou `null`. Mise en cache par requête (React `cache`).
 *
 * Applique la durée absolue de 12 h : une session plus ancienne est révoquée
 * même si elle a été rafraîchie entre-temps.
 */
export const getSession = cache(async (): Promise<UtilisateurConnecte | null> => {
  const entetes = await headers();
  const resultat = await auth.api.getSession({ headers: entetes });
  if (!resultat) {
    return null;
  }
  const { session, user } = resultat;
  if (Date.now() - new Date(session.createdAt).getTime() > SESSION_DUREE_ABSOLUE_MS) {
    await auth.api.signOut({ headers: entetes }).catch(() => undefined);
    return null;
  }
  const requete = contexteDepuisEntetes(entetes);
  const db = dbPour({ type: "systeme", libelle: "session", requete });
  const [fiche, modulesInactifs] = await Promise.all([
    db.utilisateur.findUnique({
      where: { id: user.id },
      select: {
        id: true,
        email: true,
        prenom: true,
        nom: true,
        methodeConnexion: true,
        ...SELECTION_DROITS,
      },
    }),
    db.module.findMany({ where: { actif: false }, select: { code: true } }),
  ]);
  if (!fiche) {
    return null;
  }
  // Double authentification d'un compte local pas encore configurée : la
  // session ne sert qu'à la configurer (aucun droit, RLS refuse tout).
  const doubleAuthentificationAConfigurer =
    fiche.methodeConnexion === "local" &&
    !(user as { twoFactorEnabled?: boolean | null }).twoFactorEnabled;
  // Droits relus à chaque requête : calculerDroits (compte inactif ou sans
  // rôle actif : aucun droit, et RLS refuse tout).
  const droits = droitsDeFiche(
    fiche,
    modulesInactifs.map((m) => m.code),
  );
  const { roles, entites, permissions, perimetres, superAdmin } = doubleAuthentificationAConfigurer
    ? { roles: [], entites: [], permissions: [], perimetres: {}, superAdmin: false }
    : droits;
  const libellesRoles = fiche.roles
    .filter(({ role }) => fiche.actif && role.actif)
    .map(({ role }) => role.libelle)
    .sort((a, b) => a.localeCompare(b, "fr"));
  // Octrois individuels (table permission_utilisateur) : une valeur inconnue en base est ignorée.
  const permissionsSupplementaires: Permission[] = permissionsIndividuelles(fiche, "octroi").filter(
    estPermission,
  );
  const contexte: ContexteAcces = {
    type: "utilisateur",
    utilisateurId: fiche.id,
    roles,
    entites,
    permissions,
    perimetres,
    requete,
  };
  return {
    id: fiche.id,
    email: fiche.email,
    prenom: fiche.prenom,
    nom: fiche.nom,
    actif: fiche.actif,
    roles,
    libellesRoles,
    entites,
    permissions,
    perimetres,
    superAdmin,
    methodeConnexion: fiche.methodeConnexion,
    doubleAuthentificationAConfigurer,
    permissionsSupplementaires: doubleAuthentificationAConfigurer ? [] : permissionsSupplementaires,
    sessionId: session.id,
    contexte,
  };
});

/**
 * Exige un collaborateur connecté, actif et doté d'au moins un rôle actif.
 * Sinon redirige vers la connexion ou la page d'attente d'activation.
 */
export async function requireUser(): Promise<UtilisateurConnecte> {
  const utilisateur = await getSession();
  if (!utilisateur) {
    redirect("/connexion");
  }
  if (utilisateur.doubleAuthentificationAConfigurer) {
    redirect("/compte/double-authentification");
  }
  if (!utilisateur.actif || (utilisateur.roles.length === 0 && !utilisateur.superAdmin)) {
    redirect("/compte-en-attente");
  }
  return utilisateur;
}
