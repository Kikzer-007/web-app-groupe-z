import { z } from "zod";
import { ENTITES_UI } from "@/lib/auth/libelles";
import { withAuthz } from "@/lib/authz";
import { lireFormat, PLAFOND_EXPORT, type Colonne } from "@/lib/export";
import { repondreExport } from "@/lib/export/serveur";

const schemaFiltres = z.object({
  entite: z.enum(["courtage", "fiduciaire", "informatique"]).catch("fiduciaire"),
});

type Fiche = {
  utilisateur: { prenom: string; nom: string };
  competences: { prestationId: string; niveauId: string }[];
};

/**
 * Export de la matrice des compétences d'une entité (FMS lot 2, étape 2.0) :
 * une ligne par collaborateur évalué, une colonne par prestation active,
 * le niveau (rang et libellé) dans la case. Permission
 * `collaborateur.exporter`, journalisé.
 */
export const GET = withAuthz("collaborateur.exporter", async (request, { db, contexte }) => {
  const url = new URL(request.url);
  const { entite } = schemaFiltres.parse(Object.fromEntries(url.searchParams));
  const [prestations, niveaux, fiches] = await Promise.all([
    db.prestation.findMany({
      where: { actif: true, entite: { code: entite } },
      orderBy: [{ ordre: "asc" }, { libelle: "asc" }],
      select: { id: true, libelle: true },
    }),
    db.niveauCompetence.findMany({ orderBy: { rang: "asc" } }),
    db.collaborateur.findMany({
      where: { utilisateur: { actif: true }, statut: { not: "sorti" } },
      orderBy: [{ utilisateur: { nom: "asc" } }, { utilisateur: { prenom: "asc" } }],
      select: {
        utilisateur: { select: { prenom: true, nom: true } },
        competences: { select: { prestationId: true, niveauId: true } },
      },
      take: PLAFOND_EXPORT,
    }),
  ]);
  const niveau = new Map(niveaux.map((n) => [n.id, `${n.rang} – ${n.libelle}`]));
  const ids = new Set(prestations.map((p) => p.id));
  const lignes: Fiche[] = fiches.filter((f) => f.competences.some((c) => ids.has(c.prestationId)));
  const colonnes: Colonne<Fiche>[] = [
    {
      libelle: "Collaborateur",
      valeur: (f) => `${f.utilisateur.nom} ${f.utilisateur.prenom}`,
      largeur: 26,
    },
    ...prestations.map((p): Colonne<Fiche> => ({
      libelle: p.libelle,
      valeur: (f) => {
        const c = f.competences.find((x) => x.prestationId === p.id);
        return c ? (niveau.get(c.niveauId) ?? "") : "";
      },
      largeur: Math.min(Math.max(p.libelle.length + 2, 14), 30),
    })),
  ];
  return repondreExport({
    contexte,
    ressource: "competence",
    format: lireFormat(url.searchParams),
    base: `competences-${entite}`,
    feuille: `Compétences ${ENTITES_UI[entite].libelle}`,
    colonnes,
    lignes,
    filtres: { entite },
  });
});
