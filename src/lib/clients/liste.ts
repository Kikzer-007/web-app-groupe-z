import "server-only";
import { Prisma, transactionPour, type ContexteAcces } from "@/lib/db";
import type { EntiteCode } from "@/generated/prisma/enums";
import { interpreterRecherche, PAR_PAGE, type ParametresListe } from "./recherche";

/**
 * Recherche des clients pour la liste. Le filtrage et le tri se font en SQL
 * (pg_trgm + unaccent via `app_normaliser`), sous le contexte RLS de
 * l'appelant ; les lignes affichées sont ensuite chargées par Prisma.
 */

export type LigneClient = {
  id: string;
  numeroGroupe: string;
  nom: string;
  type: "personne" | "societe";
  statut: "prospect" | "actif" | "inactif" | "efface";
  localite: string | null;
  npa: string | null;
  email: string | null;
  ide: string | null;
  entites: { code: EntiteCode; statut: "souhaite" | "actif" | "termine" }[];
  conseillers: { id: string; prenom: string; nom: string; entite: EntiteCode }[];
};

export type ResultatListe = {
  lignes: LigneClient[];
  total: number;
  page: number;
  pages: number;
};

export async function rechercherClients(
  ctx: ContexteAcces,
  params: ParametresListe,
): Promise<ResultatListe> {
  const critere = interpreterRecherche(params.q);
  const conditions: Prisma.Sql[] = [Prisma.sql`TRUE`];
  let ordre: Prisma.Sql;

  switch (critere.type) {
    case "numero":
      conditions.push(Prisma.sql`c.numero_groupe = ${critere.valeur}`);
      break;
    case "ide":
      conditions.push(Prisma.sql`c.ide = ${critere.valeur}`);
      break;
    case "email":
      conditions.push(Prisma.sql`lower(c.email) LIKE ${`%${critere.valeur}%`}`);
      break;
    case "texte":
      conditions.push(
        Prisma.sql`(app_normaliser(c.nom) LIKE ${`%${critere.valeur}%`}
          OR app_normaliser(c.nom) % ${critere.valeur}
          OR app_normaliser(coalesce(c.localite, '')) LIKE ${`%${critere.valeur}%`})`,
      );
      break;
    case "vide":
      break;
  }
  if (params.entite) {
    conditions.push(
      Prisma.sql`EXISTS (SELECT 1 FROM client_entite ce JOIN entite e ON e.id = ce.entite_id
        WHERE ce.client_id = c.id AND e.code = ${params.entite}::"EntiteCode")`,
    );
  }
  if (params.conseiller) {
    conditions.push(
      Prisma.sql`EXISTS (SELECT 1 FROM affectation a WHERE a.client_id = c.id AND a.utilisateur_id = ${params.conseiller})`,
    );
  }
  if (params.statut) {
    conditions.push(Prisma.sql`c.statut = ${params.statut}::"ClientStatut"`);
  } else {
    conditions.push(Prisma.sql`c.statut <> 'efface'`);
  }

  if (critere.type === "texte") {
    ordre = Prisma.sql`similarity(app_normaliser(c.nom), ${critere.valeur}) DESC, c.nom ASC`;
  } else if (params.tri === "numero") {
    ordre = Prisma.sql`c.numero_groupe ASC`;
  } else if (params.tri === "recent") {
    ordre = Prisma.sql`c.created_at DESC, c.nom ASC`;
  } else {
    ordre = Prisma.sql`c.nom ASC, c.numero_groupe ASC`;
  }

  const ou = Prisma.join(conditions, " AND ");
  const decalage = (params.page - 1) * PAR_PAGE;

  return transactionPour(ctx, async (tx) => {
    const ids = await tx.$queryRaw<{ id: string; total: bigint }[]>(
      Prisma.sql`SELECT c.id, count(*) OVER () AS total FROM client c
        WHERE ${ou} ORDER BY ${ordre} LIMIT ${PAR_PAGE} OFFSET ${decalage}`,
    );
    const total = Number(ids[0]?.total ?? 0);
    const pages = Math.max(1, Math.ceil(total / PAR_PAGE));
    if (ids.length === 0) {
      return { lignes: [], total, page: params.page, pages };
    }
    const clients = await tx.client.findMany({
      where: { id: { in: ids.map((l) => l.id) } },
      select: {
        id: true,
        numeroGroupe: true,
        nom: true,
        type: true,
        statut: true,
        localite: true,
        npa: true,
        email: true,
        ide: true,
        entites: { select: { statut: true, entite: { select: { code: true } } } },
        affectations: {
          where: { role: "conseiller_principal" },
          select: {
            entite: { select: { code: true } },
            utilisateur: { select: { id: true, prenom: true, nom: true } },
          },
        },
      },
    });
    const parId = new Map(clients.map((c) => [c.id, c]));
    const lignes: LigneClient[] = [];
    for (const { id } of ids) {
      const c = parId.get(id);
      if (!c) continue;
      lignes.push({
        id: c.id,
        numeroGroupe: c.numeroGroupe,
        nom: c.nom,
        type: c.type,
        statut: c.statut,
        localite: c.localite,
        npa: c.npa,
        email: c.email,
        ide: c.ide,
        entites: c.entites.map((e) => ({ code: e.entite.code, statut: e.statut })),
        conseillers: c.affectations.map((a) => ({
          id: a.utilisateur.id,
          prenom: a.utilisateur.prenom,
          nom: a.utilisateur.nom,
          entite: a.entite.code,
        })),
      });
    }
    return { lignes, total, page: params.page, pages };
  });
}
