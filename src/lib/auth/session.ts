import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { EntiteCode, RoleCode } from "@/generated/prisma/enums";
import { dbPour, type ContexteAcces } from "@/lib/db";
import { contexteDepuisEntetes } from "@/lib/requete/contexte";
import { permissionsEffectives } from "@/lib/authz/decider";
import { estPermission, type Permission } from "@/lib/authz/permissions";
import { auth, SESSION_DUREE_ABSOLUE_MS } from "./serveur";

/** Collaborateur connecté, tel que le reste de l'application le voit. */
export type UtilisateurConnecte = {
  id: string;
  email: string;
  prenom: string;
  nom: string;
  actif: boolean;
  role: RoleCode | null;
  entites: EntiteCode[];
  /** Permissions effectives : rôle + permissions individuelles. */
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
      actif: true,
      role: { select: { code: true, entites: { select: { entite: { select: { code: true } } } } } },
      permissions: { select: { permission: true } },
    },
  });
  if (!fiche) {
    return null;
  }
  const role = fiche.role?.code ?? null;
  const entites = fiche.role?.entites.map((e) => e.entite.code) ?? [];
  // Permissions individuelles (table permission_utilisateur) : une valeur inconnue en base est ignorée.
  const permissionsSupplementaires: Permission[] = fiche.permissions
    .map((p) => p.permission)
    .filter(estPermission);
  const permissions = permissionsEffectives({
    actif: fiche.actif,
    role,
    entites,
    permissionsSupplementaires,
  });
  const contexte: ContexteAcces =
    fiche.actif && role
      ? { type: "utilisateur", utilisateurId: fiche.id, role, entites, permissions, requete }
      : // Compte inactif ou sans rôle : contexte sans droits (RLS refuse tout).
        {
          type: "utilisateur",
          utilisateurId: fiche.id,
          role: "administrateur",
          entites: [],
          requete,
        };
  return {
    id: fiche.id,
    email: fiche.email,
    prenom: fiche.prenom,
    nom: fiche.nom,
    actif: fiche.actif,
    role,
    entites,
    permissions,
    permissionsSupplementaires,
    sessionId: session.id,
    contexte,
  };
});

/**
 * Exige un collaborateur connecté, actif et doté d'un rôle. Sinon redirige
 * vers la connexion ou la page d'attente d'activation.
 */
export async function requireUser(): Promise<UtilisateurConnecte & { role: RoleCode }> {
  const utilisateur = await getSession();
  if (!utilisateur) {
    redirect("/connexion");
  }
  if (!utilisateur.actif || !utilisateur.role) {
    redirect("/compte-en-attente");
  }
  return { ...utilisateur, role: utilisateur.role };
}
