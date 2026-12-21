import type { Metadata } from "next";
import Link from "next/link";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { EntiteCode } from "@/generated/prisma/enums";
import { ENTITES_UI, ORDRE_ENTITES } from "@/lib/auth/libelles";
import { Exporter } from "@/components/ui/exporter";
import { exiger } from "@/lib/authz";

export const metadata: Metadata = { title: "Matrice des compétences" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const schemaFiltres = z.object({
  entite: z.enum(["courtage", "fiduciaire", "informatique"]).optional().catch(undefined),
});

/**
 * Matrice des compétences (FMS lot 0, étape 0.7, écran 8) : collaborateurs
 * visibles en lignes, prestations actives en colonnes, niveau dans la case.
 */
export default async function PageCompetences({ searchParams }: Props) {
  const { db, utilisateur } = await exiger("competence.consulter", "/collaborateurs/competences");
  const filtres = schemaFiltres.parse(await searchParams);
  const entite: EntiteCode = filtres.entite ?? "fiduciaire";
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
        id: true,
        utilisateur: { select: { id: true, prenom: true, nom: true } },
        competences: { select: { prestationId: true, niveauId: true } },
      },
    }),
  ]);
  const niveau = new Map(niveaux.map((n) => [n.id, n]));
  // Seuls ceux qui ont au moins une évaluation dans l'entité, ou tous si aucune.
  const ids = new Set(prestations.map((p) => p.id));
  const evalues = fiches.filter((f) => f.competences.some((c) => ids.has(c.prestationId)));
  const lignes = evalues.length > 0 ? evalues : fiches;

  return (
    <section aria-labelledby="titre" className="space-y-6">
      <nav aria-label="Fil d'Ariane" className="text-muted-foreground text-sm">
        <Link href="/collaborateurs" className="hover:underline">
          Collaborateurs
        </Link>
        <span aria-hidden="true"> / </span>
        <span aria-current="page">Compétences</span>
      </nav>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 id="titre" className="text-3xl">
            Matrice des compétences
          </h1>
          <p className="text-muted-foreground mt-1 text-sm">
            Niveau de chaque collaborateur sur les prestations de l&apos;entité, de{" "}
            {niveaux[0]?.libelle.toLowerCase() ?? "—"} ({niveaux[0]?.rang ?? 0}) à{" "}
            {niveaux.at(-1)?.libelle.toLowerCase() ?? "—"} ({niveaux.at(-1)?.rang ?? 0}). Les
            collaborateurs sans aucune évaluation dans l&apos;entité sont masqués.
          </p>
        </div>
        {utilisateur.permissions.includes("collaborateur.exporter") ? (
          <Exporter
            route="/api/collaborateurs/competences/export"
            parametres={{ entite }}
            description="La matrice de l'entité affichée. L'export est journalisé."
          />
        ) : null}
      </div>
      <form method="get" className="flex flex-wrap items-end gap-4" aria-label="Filtres">
        <div className="space-y-1.5">
          <Label htmlFor="filtre-entite">Entité</Label>
          <NativeSelect id="filtre-entite" name="entite" defaultValue={entite}>
            {ORDRE_ENTITES.map((e) => (
              <NativeSelectOption key={e} value={e}>
                {ENTITES_UI[e].libelle}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <Button type="submit" variant="outline">
          Afficher
        </Button>
      </form>
      {prestations.length === 0 ? (
        <p className="text-muted-foreground text-sm">Aucune prestation active dans cette entité.</p>
      ) : (
        <Table aria-label="Matrice des compétences" className="[&_th]:whitespace-normal">
          <TableHeader>
            <TableRow>
              <TableHead>Collaborateur</TableHead>
              {prestations.map((p) => (
                <TableHead key={p.id} className="text-center text-xs">
                  {p.libelle}
                  {/* FMS lot 4, étape 4.3 : qui est compétent et disponible pour cette prestation. */}
                  <Link
                    href={`/collaborateurs/competences/affectation?prestation=${p.id}`}
                    className="mt-1 block font-normal underline-offset-2 hover:underline"
                    aria-label={`Qui est disponible pour ${p.libelle} ?`}
                  >
                    Disponibles
                  </Link>
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {lignes.map((f) => (
              <TableRow key={f.id}>
                <TableCell className="whitespace-nowrap">
                  <Link
                    href={`/collaborateurs/${f.utilisateur.id}#competences`}
                    className="font-medium hover:underline"
                  >
                    {f.utilisateur.nom} {f.utilisateur.prenom}
                  </Link>
                </TableCell>
                {prestations.map((p) => {
                  const n = niveau.get(
                    f.competences.find((c) => c.prestationId === p.id)?.niveauId ?? "",
                  );
                  return (
                    <TableCell key={p.id} className="text-center text-xs">
                      {n ? (
                        <span title={n.libelle}>
                          <span aria-hidden="true">{n.rang}</span>
                          <span className="sr-only">{n.libelle}</span>
                        </span>
                      ) : (
                        <span className="text-muted-foreground" title="Non évalué">
                          <span aria-hidden="true">—</span>
                          <span className="sr-only">Non évalué</span>
                        </span>
                      )}
                    </TableCell>
                  );
                })}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </section>
  );
}
