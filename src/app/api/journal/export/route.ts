import { z } from "zod";
import { ENTITES_UI } from "@/lib/auth/libelles";
import { withAuthz } from "@/lib/authz";
import { lireFormat, PLAFOND_EXPORT, type Colonne } from "@/lib/export";
import { repondreExport } from "@/lib/export/serveur";

const ACTIONS = [
  "connexion",
  "deconnexion",
  "connexion_refusee",
  "acces_refuse",
  "lecture",
  "creation",
  "modification",
  "suppression",
] as const;
const jour = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .optional()
  .catch(undefined);
const schemaFiltres = z.object({
  du: jour,
  au: jour,
  action: z.enum(ACTIONS).optional().catch(undefined),
  ressource: z.string().max(64).optional().catch(undefined),
});

const SELECTION = {
  horodatage: true,
  acteurType: true,
  acteurLibelle: true,
  action: true,
  ressource: true,
  ressourceId: true,
  ip: true,
  utilisateur: { select: { prenom: true, nom: true, email: true } },
  client: { select: { numeroGroupe: true, nom: true } },
  entite: { select: { code: true } },
} as const;

type Ligne = {
  horodatage: Date;
  acteurType: string;
  acteurLibelle: string | null;
  action: string;
  ressource: string;
  ressourceId: string | null;
  ip: string | null;
  utilisateur: { prenom: string; nom: string; email: string } | null;
  client: { numeroGroupe: string; nom: string } | null;
  entite: { code: keyof typeof ENTITES_UI } | null;
};

const COLONNES: Colonne<Ligne>[] = [
  { libelle: "Horodatage", type: "dateHeure", valeur: (l) => l.horodatage, largeur: 18 },
  {
    libelle: "Acteur",
    valeur: (l) =>
      l.utilisateur
        ? `${l.utilisateur.prenom} ${l.utilisateur.nom} <${l.utilisateur.email}>`
        : `${l.acteurType}${l.acteurLibelle ? ` (${l.acteurLibelle})` : ""}`,
    largeur: 36,
  },
  { libelle: "Action", valeur: (l) => l.action, largeur: 18 },
  { libelle: "Ressource", valeur: (l) => l.ressource, largeur: 22 },
  { libelle: "Identifiant", valeur: (l) => l.ressourceId, largeur: 24 },
  { libelle: "N° client", valeur: (l) => l.client?.numeroGroupe },
  { libelle: "Client", valeur: (l) => l.client?.nom, largeur: 26 },
  { libelle: "Entité", valeur: (l) => (l.entite ? ENTITES_UI[l.entite.code].libelle : "") },
  { libelle: "Adresse IP", valeur: (l) => l.ip },
];

/**
 * Export du journal d'audit (FMS lot 2, étape 2.0) : métadonnées seulement,
 * sans les valeurs avant / après (elles peuvent contenir des données
 * personnelles). 30 derniers jours par défaut, filtres `du`, `au`, `action`,
 * `ressource`. Permission `audit.exporter` ; RLS limite aux lignes lisibles.
 * L'export lui-même est journalisé.
 */
export const GET = withAuthz("audit.exporter", async (request, { db, contexte }) => {
  const url = new URL(request.url);
  const filtres = schemaFiltres.parse(Object.fromEntries(url.searchParams));
  const du = filtres.du
    ? new Date(`${filtres.du}T00:00:00Z`)
    : new Date(Date.now() - 30 * 86_400_000);
  const au = filtres.au ? new Date(`${filtres.au}T00:00:00Z`) : undefined;
  if (au) au.setUTCDate(au.getUTCDate() + 1);
  const lignes = await db.journalAudit.findMany({
    where: {
      horodatage: { gte: du, ...(au ? { lt: au } : {}) },
      ...(filtres.action ? { action: filtres.action } : {}),
      ...(filtres.ressource ? { ressource: filtres.ressource } : {}),
    },
    select: SELECTION,
    orderBy: { horodatage: "desc" },
    take: PLAFOND_EXPORT,
  });
  return repondreExport({
    contexte,
    ressource: "journal_audit",
    format: lireFormat(url.searchParams),
    base: "journal-audit",
    feuille: "Journal d'audit",
    colonnes: COLONNES,
    lignes: lignes as Ligne[],
    filtres: { ...filtres, du: du.toISOString().slice(0, 10) },
  });
});
