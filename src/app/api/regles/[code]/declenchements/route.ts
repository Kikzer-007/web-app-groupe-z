import { withAuthz } from "@/lib/authz";
import { lireFormat, type Colonne } from "@/lib/export";
import { repondreExport } from "@/lib/export/serveur";
import { resumerEvenement } from "@/lib/regles/evenements";
import { chargerRegle } from "@/lib/regles/service";

/**
 * Export des déclenchements d'une règle (ceux que RLS laisse voir),
 * permission `regle.lire`. CSV (point-virgule, UTF-8 avec BOM) ou Excel
 * (`?format=xlsx`, FMS lot 2, étape 2.0) ; journalisé.
 */
const CODE = /^[a-z][a-z0-9_]{2,63}$/;

type Declenchement = NonNullable<
  Awaited<ReturnType<typeof chargerRegle>>
>["declenchements"][number];

const COLONNES: Colonne<Declenchement>[] = [
  { libelle: "Horodatage", type: "dateHeure", valeur: (d) => d.createdAt, largeur: 18 },
  { libelle: "Client", valeur: (d) => d.client.nom, largeur: 28 },
  { libelle: "Numéro groupe", valeur: (d) => d.client.numeroGroupe },
  {
    libelle: "Événement",
    valeur: (d) =>
      resumerEvenement(d.evenement.type, (d.evenement.donnees ?? {}) as Record<string, unknown>),
    largeur: 36,
  },
  { libelle: "Survenu le", type: "date", valeur: (d) => d.evenement.survenuLe },
  { libelle: "Statut", valeur: (d) => d.statut },
  { libelle: "Message", valeur: (d) => d.message ?? "", largeur: 30 },
  { libelle: "Détails", valeur: (d) => (d.details ? JSON.stringify(d.details) : ""), largeur: 30 },
];

export const GET = withAuthz<{ params: Promise<{ code: string }> }>(
  "regle.lire",
  async (request, { db, contexte, params }) => {
    if (!CODE.test(params.code)) {
      return new Response("Règle inconnue", { status: 404 });
    }
    const charge = await chargerRegle(db, params.code, 5000);
    if (!charge) {
      return new Response("Règle inconnue", { status: 404 });
    }
    return repondreExport({
      contexte,
      ressource: "declenchement",
      format: lireFormat(new URL(request.url).searchParams),
      base: `declenchements-${charge.regle.code}`,
      feuille: "Déclenchements",
      colonnes: COLONNES,
      lignes: charge.declenchements,
      filtres: { regle: charge.regle.code },
    });
  },
);
