import "server-only";
import type { DbContextuel } from "@/lib/db";
import { SELECTION_DROITS } from "@/lib/authz/chargement";
import { droitsDeFiche } from "@/lib/authz/chargement";
import { detaillerDroits, type CollaborateurRevue } from "./acces";

/**
 * Données de la revue des accès (FMS lot 0, étape 0.5, écran 6) : tous les
 * collaborateurs que l'acteur administre (un administrateur ne voit pas les
 * super-administrateurs), avec leurs droits détaillés.
 */
export async function chargerRevue(
  db: DbContextuel,
  acteur: { superAdmin: boolean },
): Promise<CollaborateurRevue[]> {
  const [modules, fiches] = await Promise.all([
    db.module.findMany({ where: { actif: false }, select: { code: true } }),
    db.utilisateur.findMany({
      where: acteur.superAdmin ? {} : { superAdmin: false },
      orderBy: [{ nom: "asc" }, { prenom: "asc" }],
      select: {
        email: true,
        prenom: true,
        nom: true,
        derniereConnexion: true,
        ...SELECTION_DROITS,
        permissions: {
          select: {
            permission: true,
            effet: true,
            motif: true,
            createdAt: true,
            accordeePar: { select: { prenom: true, nom: true } },
          },
        },
      },
    }),
  ]);
  const inactifs = modules.map((m) => m.code);
  return fiches.map((f) => {
    const droits = droitsDeFiche(f, inactifs);
    return {
      email: f.email,
      prenom: f.prenom,
      nom: f.nom,
      actif: f.actif,
      superAdmin: f.superAdmin,
      derniereConnexion: f.derniereConnexion,
      roles: f.roles.filter(({ role }) => role.actif).map(({ role }) => role.libelle),
      entites: droits.entites,
      perimetres: droits.perimetres,
      droits: detaillerDroits(f, inactifs),
    };
  });
}
