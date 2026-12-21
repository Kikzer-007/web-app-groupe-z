import type { Metadata } from "next";
import Link from "next/link";
import { z } from "zod";
import { Badge } from "@/components/ui/badge";
import { Gauge, LayoutDashboard, Grid3x3, Users } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { ChiffreCle, EnTeteModule, couleursModule } from "@/components/ui/module";
import { initiales } from "@/lib/format";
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
import { Exporter } from "@/components/ui/exporter";
import { exiger } from "@/lib/authz";
import { peutVoirGrille } from "@/lib/capacite/service";
import { transactionPour } from "@/lib/db";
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
  // FMS lot 4, étape 4.1 : la grille de capacité (direction ; responsable d'équipe, L4-3).
  const peutVoirCapacite = await transactionPour(utilisateur.contexte, (tx) =>
    peutVoirGrille(tx, utilisateur.id, utilisateur.permissions),
  );

  const absentsDuJour = fiches.filter(
    (f) =>
      f.statut === "actif" &&
      absenceDuJour(
        absences.filter((a) => a.collaborateurId === f.id),
        aujourdhui,
      ),
  ).length;
  const actifs = fiches.filter((f) => f.statut === "actif").length;

  return (
    <section
      aria-labelledby="titre"
      className="mx-auto max-w-6xl space-y-6"
      style={couleursModule("equipe")}
    >
      <EnTeteModule
        module="equipe"
        icone={<Users />}
        titre="Collaborateurs"
        description="L'annuaire du groupe : fonction, équipe et présence du jour. Ouvrez une fiche pour les compétences et les absences."
        actions={
          <>
            {utilisateur.permissions.includes("collaborateur.exporter") ? (
              <Exporter
                route="/api/collaborateurs/export"
                parametres={{ equipe: filtres.equipe, sortis: filtres.sortis }}
                description="Fonction, équipe, supérieur et rôles ; aucune donnée RH. L'export est journalisé."
              />
            ) : null}
            {peutVoirCompetences ? (
              <Link
                href="/collaborateurs/competences"
                className={buttonVariants({ variant: "outline", className: "bg-white" })}
              >
                <Grid3x3 aria-hidden="true" />
                Matrice des compétences
              </Link>
            ) : null}
            {peutVoirCapacite ? (
              <Link
                href="/collaborateurs/capacite"
                className={buttonVariants({ variant: "outline", className: "bg-white" })}
              >
                <Gauge aria-hidden="true" />
                Capacité
              </Link>
            ) : null}
            {peutVoirCapacite && !utilisateur.permissions.includes("cockpit.consulter") ? (
              // FMS lot 4, étape 4.2 : le responsable d'équipe n'a pas le Cockpit au menu (L4-3).
              <Link
                href="/cockpit"
                className={buttonVariants({ variant: "outline", className: "bg-white" })}
              >
                <LayoutDashboard aria-hidden="true" />
                Cockpit de l&apos;équipe
              </Link>
            ) : null}
          </>
        }
      />
      <div className="grid gap-3 sm:grid-cols-3">
        <ChiffreCle valeur={actifs} libelle="collaborateurs actifs" ton="module" />
        <ChiffreCle valeur={actifs - absentsDuJour} libelle="présents aujourd'hui" />
        <ChiffreCle valeur={absentsDuJour} libelle="absents aujourd'hui" ton="attention" />
      </div>

      <form
        method="get"
        className="flex flex-wrap items-end gap-3 rounded-2xl bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.04)] ring-1 ring-black/5"
        aria-label="Filtres"
      >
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
        <Button type="submit">Filtrer</Button>
      </form>

      <div className="overflow-hidden rounded-2xl bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04)] ring-1 ring-black/5">
        <Table aria-label="Annuaire des collaborateurs" className="[&_td]:py-3">
          <TableHeader>
            <TableRow className="bg-muted/60">
              <TableHead className="pl-5">Collaborateur</TableHead>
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
                  <TableCell className="pl-5">
                    <span className="flex items-center gap-3">
                      <span
                        aria-hidden="true"
                        className="grid size-9 shrink-0 place-items-center rounded-full bg-(--mt) text-xs font-semibold text-(--m)"
                      >
                        {initiales(`${f.utilisateur.prenom} ${f.utilisateur.nom}`)}
                      </span>
                      <span>
                        <Link
                          href={`/collaborateurs/${f.utilisateur.id}`}
                          className="font-medium hover:underline"
                        >
                          {f.utilisateur.nom} {f.utilisateur.prenom}
                        </Link>
                        <span className="text-muted-foreground block text-xs">
                          {f.utilisateur.email}
                        </span>
                      </span>
                    </span>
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
                      <span className="inline-flex items-center gap-1.5 text-sm">
                        <span
                          aria-hidden="true"
                          className="size-2 rounded-full bg-(--module-pipeline)"
                        />
                        Présent
                      </span>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
      <p className="text-muted-foreground text-sm">
        {fiches.length} collaborateur{fiches.length > 1 ? "s" : ""}.
      </p>
    </section>
  );
}
