import "server-only";
import type { UtilisateurConnecte } from "@/lib/auth/session";
import { enSousOccupation, enSurcharge, lundiDe, type SeuilsCharge } from "@/lib/capacite/regles";
import { chargerGrille, cockpitOuvert } from "@/lib/capacite/service";
import type { DbTransaction } from "@/lib/db";
import { lireTotaux, periodeN1, type FiltresCockpit, type Totaux } from "./regles";

const iso = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Cockpit (FMS lot 4, étape 4.2 ; plan § 6). La base calcule et filtre
 * (`app_indicateurs_cockpit`) ; ce service choisit seulement la portée :
 * la direction (`cockpit.consulter`) toutes ses entités, un responsable
 * d'équipe ses équipes (L4-3, opérations et capacité).
 */

export type EquipeCockpit = { id: string; libelle: string; entite: string };

export type PorteeCockpit = { mode: "groupe" | "equipe"; equipes: EquipeCockpit[] };

export async function porteeCockpit(
  tx: DbTransaction,
  utilisateur: Pick<UtilisateurConnecte, "id" | "permissions">,
): Promise<PorteeCockpit | null> {
  if (!(await cockpitOuvert(tx))) return null;
  const groupe = utilisateur.permissions.includes("cockpit.consulter");
  const equipes = await tx.equipe.findMany({
    where: { actif: true, ...(groupe ? {} : { responsableId: utilisateur.id }) },
    orderBy: [{ entite: { code: "asc" } }, { libelle: "asc" }],
    select: { id: true, libelle: true, entite: { select: { code: true } } },
  });
  if (!groupe && equipes.length === 0) return null;
  return {
    mode: groupe ? "groupe" : "equipe",
    equipes: equipes.map((e) => ({ id: e.id, libelle: e.libelle, entite: e.entite.code })),
  };
}

export type Cockpit = {
  portee: PorteeCockpit;
  /** Équipe retenue (filtre de la direction, ou équipe du responsable). */
  equipe: EquipeCockpit | null;
  totaux: Totaux;
  totauxN1: Totaux;
  /** Personnes en surcharge sur les 4 semaines à venir ; sous-occupées le dernier mois clos. */
  enSurcharge: number;
  sousOccupees: number;
  seuils: SeuilsCharge;
};

async function indicateurs(
  tx: DbTransaction,
  entites: string[] | null,
  utilisateurs: string[] | null,
  du: Date,
  au: Date,
  aujourdhui: Date,
): Promise<Totaux> {
  const lignes = await tx.$queryRaw<{ code: string; valeur: unknown }[]>`
    SELECT code, valeur FROM app_indicateurs_cockpit(
      ${entites}::text[], ${utilisateurs}::text[], ${iso(du)}::date, ${iso(au)}::date,
      ${iso(aujourdhui)}::date)`;
  return lireTotaux(lignes);
}

export async function chargerCockpit(
  tx: DbTransaction,
  utilisateur: Pick<UtilisateurConnecte, "id" | "permissions">,
  filtres: FiltresCockpit,
  aujourdhui: Date,
): Promise<Cockpit | null> {
  const portee = await porteeCockpit(tx, utilisateur);
  if (!portee) return null;
  const choisie = portee.equipes.find((e) => e.id === filtres.equipe) ?? null;
  // Un responsable de plusieurs équipes les voit ensemble, sauf s'il en choisit une.
  const equipesRetenues = choisie ? [choisie] : portee.mode === "equipe" ? portee.equipes : [];
  const utilisateurs =
    equipesRetenues.length === 0
      ? null
      : (
          await tx.collaborateur.findMany({
            where: {
              equipeId: { in: equipesRetenues.map((e) => e.id) },
              statut: { not: "sorti" },
              utilisateur: { actif: true },
            },
            select: { utilisateurId: true },
          })
        ).map((c) => c.utilisateurId);
  const entites =
    portee.mode === "groupe" && filtres.entite
      ? (await tx.entite.findMany({ where: { code: filtres.entite }, select: { id: true } })).map(
          (e) => e.id,
        )
      : null;
  const n1 = periodeN1(filtres.periode);
  const [totaux, totauxN1, grille, lot5] = await Promise.all([
    indicateurs(tx, entites, utilisateurs, filtres.periode.du, filtres.periode.au, aujourdhui),
    indicateurs(tx, entites, utilisateurs, n1.du, n1.au, aujourdhui),
    chargerGrille(
      tx,
      {
        debut: lundiDe(aujourdhui),
        ...(choisie ? { equipe: choisie.id } : {}),
        ...(portee.mode === "groupe" && filtres.entite ? { entite: filtres.entite } : {}),
      },
      aujourdhui,
    ),
    // Étape 5.5 : qualité, demandes et commercial, état du jour.
    tx.$queryRaw<{ code: string; valeur: unknown }[]>`
      SELECT code, valeur FROM app_indicateurs_cockpit_lot5(
        ${entites}::text[], ${utilisateurs}::text[], ${iso(aujourdhui)}::date)`,
  ]);
  // Le responsable ne compte que ses équipes (la grille le montre aussi, lui).
  const membres = utilisateurs ? new Set(utilisateurs) : null;
  const lignes = grille.lignes.filter((l) => !membres || membres.has(l.utilisateurId));
  const quatre = [0, 1, 2, 3].map((i) =>
    iso(new Date(lundiDe(aujourdhui).getTime() + i * 7 * 86_400_000)),
  );
  return {
    portee,
    equipe:
      choisie ??
      (portee.mode === "equipe" && portee.equipes.length === 1 ? portee.equipes[0]! : null),
    totaux: { ...totaux, ...lireTotaux(lot5) },
    totauxN1,
    enSurcharge: lignes.filter((l) =>
      quatre.some((s) => {
        const semaine = l.semaines.get(s);
        return semaine ? enSurcharge(semaine, grille.seuils) : false;
      }),
    ).length,
    sousOccupees: lignes.filter((l) => enSousOccupation(l.moisPrecedent, grille.seuils)).length,
    seuils: grille.seuils,
  };
}
