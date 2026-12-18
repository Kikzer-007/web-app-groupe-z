import { z } from "zod";
import { ENTITES_UI } from "@/lib/auth/libelles";
import { withAuthz } from "@/lib/authz";
import { LIBELLES_STATUT } from "@/lib/collaborateurs/regles";
import { SELECTION_ANNUAIRE } from "@/lib/collaborateurs/service";
import type { Prisma } from "@/lib/db";
import { lireFormat, PLAFOND_EXPORT, type Colonne } from "@/lib/export";
import { repondreExport } from "@/lib/export/serveur";

type Fiche = Prisma.CollaborateurGetPayload<{ select: typeof SELECTION_ANNUAIRE }>;

const COLONNES: Colonne<Fiche>[] = [
  { libelle: "Nom", valeur: (f) => f.utilisateur.nom, largeur: 20 },
  { libelle: "Prénom", valeur: (f) => f.utilisateur.prenom, largeur: 18 },
  { libelle: "Fonction", valeur: (f) => f.fonction, largeur: 26 },
  { libelle: "E-mail", valeur: (f) => f.utilisateur.email, largeur: 30 },
  { libelle: "Équipe", valeur: (f) => f.equipe?.libelle, largeur: 22 },
  { libelle: "Entité", valeur: (f) => (f.equipe ? ENTITES_UI[f.equipe.entite.code].libelle : "") },
  {
    libelle: "Supérieur",
    valeur: (f) => (f.superieur ? `${f.superieur.prenom} ${f.superieur.nom}` : ""),
    largeur: 22,
  },
  {
    libelle: "Rôles",
    valeur: (f) =>
      f.utilisateur.roles
        .filter((r) => r.role.actif)
        .map((r) => r.role.libelle)
        .join(", "),
    largeur: 30,
  },
  { libelle: "Statut", valeur: (f) => LIBELLES_STATUT[f.statut] },
];

const schemaFiltres = z.object({
  equipe: z.uuid().optional().catch(undefined),
  sortis: z.literal("1").optional().catch(undefined),
});

/**
 * Export de l'annuaire (FMS lot 2, étape 2.0) : les collaborateurs visibles,
 * avec les filtres de l'écran ; aucune donnée RH. Permission
 * `collaborateur.exporter`, journalisé ; RLS en plus.
 */
export const GET = withAuthz("collaborateur.exporter", async (request, { db, contexte }) => {
  const url = new URL(request.url);
  const filtres = schemaFiltres.parse(Object.fromEntries(url.searchParams));
  const lignes = await db.collaborateur.findMany({
    where: {
      utilisateur: { actif: true },
      ...(filtres.sortis ? {} : { statut: { not: "sorti" } }),
      ...(filtres.equipe ? { equipeId: filtres.equipe } : {}),
    },
    orderBy: [{ utilisateur: { nom: "asc" } }, { utilisateur: { prenom: "asc" } }],
    select: SELECTION_ANNUAIRE,
    take: PLAFOND_EXPORT,
  });
  return repondreExport({
    contexte,
    ressource: "collaborateur",
    format: lireFormat(url.searchParams),
    base: "annuaire",
    feuille: "Annuaire",
    colonnes: COLONNES,
    lignes,
    filtres,
  });
});
