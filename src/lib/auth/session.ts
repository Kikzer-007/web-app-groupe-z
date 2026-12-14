import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { EntiteCode } from "@/generated/prisma/enums";
import { dbPour, type ContexteAcces } from "@/lib/db";
import { contexteDepuisEntetes } from "@/lib/requete/contexte";
import { droitsDeFiche, SELECTION_DROITS } from "@/lib/authz/chargement";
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
  /** Permissions effectives : union des rôles + permissions individuelles. */
  permissions: Permission[];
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
  const fiche = await dbPour({
    type: "systeme",
    libelle: "session",
    requete,
  }).utilisateur.findUnique({
    where: { id: user.id },
    select: {
      id: true,
      email: true,
      prenom: true,
      nom: true,
      ...SELECTION_DROITS,
    },
  });
  if (!fiche) {
    return null;
  }
  // Rôles, entités et permissions : calculerDroits (compte inactif ou sans
  // rôle actif : aucun droit, et RLS refuse tout).
  const { roles, entites, permissions } = droitsDeFiche(fiche);
  const libellesRoles = fiche.roles
    .filter(({ role }) => fiche.actif && role.actif)
    .map(({ role }) => role.libelle)
    .sort((a, b) => a.localeCompare(b, "fr"));
  // Permissions individuelles (table permission_utilisateur) : une valeur inconnue en base est ignorée.
  const permissionsSupplementaires: Permission[] = fiche.permissions
    .map((p) => p.permission)
    .filter(estPermission);
  const contexte: ContexteAcces = {
    type: "utilisateur",
    utilisateurId: fiche.id,
    roles,
    entites,
    permissions,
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
    permissionsSupplementaires,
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
  if (!utilisateur.actif || utilisateur.roles.length === 0) {
    redirect("/compte-en-attente");
  }
  return utilisateur;
}
