import type { Metadata } from "next";
import Link from "next/link";
import { z } from "zod";
import { Badge } from "@/components/ui/badge";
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
import { ENTITES_UI } from "@/lib/auth/libelles";
import { exiger } from "@/lib/authz";
import {
  absenceDuJour,
  jourIso,
  LIBELLES_STATUT,
  libelleAbsencePublique,
} from "@/lib/collaborateurs/regles";
import { absencesPubliques, SELECTION_ANNUAIRE } from "@/lib/collaborateurs/service";

export const metadata: Metadata = { title: "Collaborateurs" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const schemaFiltres = z.object({
  equipe: z.uuid().optional().catch(undefined),
  sortis: z.literal("1").optional().catch(undefined),
});

/**
 * Annuaire des collaborateurs (FMS lot 0, étape 0.7, écran 8) : ceux du
 * périmètre « collaborateurs » de l'utilisateur (ses entités par défaut).
 */
export default async function PageCollaborateurs({ searchParams }: Props) {
  const { db, utilisateur } = await exiger("collaborateur.consulter", "/collaborateurs");
  const filtres = schemaFiltres.parse(await searchParams);
  const aujourdhui = jourIso();
  const [fiches, equipes, absences] = await Promise.all([
    db.collaborateur.findMany({
      where: {
        utilisateur: { actif: true },
        ...(filtres.sortis ? {} : { statut: { not: "sorti" } }),
        ...(filtres.equipe ? { equipeId: filtres.equipe } : {}),
      },
      orderBy: [{ utilisateur: { nom: "asc" } }, { utilisateur: { prenom: "asc" } }],
      select: SELECTION_ANNUAIRE,
    }),
    db.equipe.findMany({
      where: { actif: true },
      orderBy: [{ entite: { code: "asc" } }, { libelle: "asc" }],
      select: { id: true, libelle: true, entite: { select: { code: true } } },
    }),
    absencesPubliques(db, aujourdhui, aujourdhui),
  ]);
  const peutVoirCompetences = utilisateur.permissions.includes("competence.consulter");

  return (
    <section aria-labelledby="titre" className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 id="titre" className="text-2xl font-semibold">
            Collaborateurs
          </h1>
          <p className="text-muted-foreground mt-1 text-sm">
            Annuaire du groupe : fonction, équipe et présence du jour. Ouvrez une fiche pour les
            compétences et les absences.
          </p>
        </div>
        {peutVoirCompetences ? (
          <Link href="/collaborateurs/competences" className="text-primary text-sm hover:underline">
            Matrice des compétences
          </Link>
        ) : null}
      </div>

      <form method="get" className="flex flex-wrap items-end gap-4" aria-label="Filtres">
        <div className="space-y-1.5">
          <Label htmlFor="filtre-equipe">Équipe</Label>
          <NativeSelect id="filtre-equipe" name="equipe" defaultValue={filtres.equipe ?? ""}>
            <NativeSelectOption value="">Toutes</NativeSelectOption>
            {equipes.map((e) => (
              <NativeSelectOption key={e.id} value={e.id}>
                {e.libelle} ({ENTITES_UI[e.entite.code].libelle})
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="filtre-sortis">Collaborateurs sortis</Label>
          <NativeSelect id="filtre-sortis" name="sortis" defaultValue={filtres.sortis ?? ""}>
            <NativeSelectOption value="">Masqués</NativeSelectOption>
            <NativeSelectOption value="1">Affichés</NativeSelectOption>
          </NativeSelect>
        </div>
        <Button type="submit" variant="outline">
          Filtrer
        </Button>
      </form>

      <Table aria-label="Annuaire des collaborateurs">
        <TableHeader>
          <TableRow>
            <TableHead>Collaborateur</TableHead>
            <TableHead>Fonction</TableHead>
            <TableHead>Équipe</TableHead>
            <TableHead>Rôles</TableHead>
            <TableHead>Aujourd&apos;hui</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {fiches.map((f) => {
            const absence = absenceDuJour(
              absences.filter((a) => a.collaborateurId === f.id),
              aujourdhui,
            );
            return (
              <TableRow key={f.id}>
                <TableCell>
                  <Link
                    href={`/collaborateurs/${f.utilisateur.id}`}
                    className="font-medium hover:underline"
                  >
                    {f.utilisateur.nom} {f.utilisateur.prenom}
                  </Link>
                  <span className="text-muted-foreground block text-xs">{f.utilisateur.email}</span>
                </TableCell>
                <TableCell>{f.fonction ?? "—"}</TableCell>
                <TableCell>
                  {f.equipe
                    ? `${f.equipe.libelle} (${ENTITES_UI[f.equipe.entite.code].libelle})`
                    : "—"}
                </TableCell>
                <TableCell>
                  {f.utilisateur.roles
                    .filter((r) => r.role.actif)
                    .map((r) => r.role.libelle)
                    .join(", ") || "—"}
                </TableCell>
                <TableCell>
                  {f.statut !== "actif" ? (
                    <Badge variant="outline">{LIBELLES_STATUT[f.statut]}</Badge>
                  ) : absence ? (
                    <Badge variant="secondary">{libelleAbsencePublique(absence.taux)}</Badge>
                  ) : (
                    <span className="text-muted-foreground text-sm">Présent</span>
                  )}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
      <p className="text-muted-foreground text-sm">
        {fiches.length} collaborateur{fiches.length > 1 ? "s" : ""}.
      </p>
    </section>
  );
}
