import type { Metadata } from "next";
import Link from "next/link";
import { z } from "zod";
import { FilAdministration } from "@/components/administration/retours";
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
import {
  LIBELLES_NIVEAUX,
  LIBELLES_PERIMETRES,
  ligneMatrice,
  type CaseMatrice,
} from "@/lib/administration/acces";
import { ENTITES_UI } from "@/lib/auth/libelles";
import { exiger } from "@/lib/authz";
import { CODES_MODULES, MODULES } from "@/lib/authz/catalogue";
import { droitsDeFiche, SELECTION_DROITS } from "@/lib/authz/chargement";
import { ENTITES } from "@/lib/authz/permissions";

export const metadata: Metadata = { title: "Matrice des accès" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const schemaFiltres = z.object({
  entite: z
    .enum(ENTITES as [string, ...string[]])
    .optional()
    .catch(undefined),
  role: z
    .string()
    .regex(/^[a-z][a-z_]{1,39}$/)
    .optional()
    .catch(undefined),
});

/** Picto et texte d'une case : lisible sans la couleur. */
function Case({ valeur }: { valeur: CaseMatrice }) {
  const signe = { aucun: "—", lecture: "L", gestion: "G" }[valeur.niveau];
  const fond = {
    aucun: "text-muted-foreground",
    lecture: "bg-sky-50 text-sky-900",
    gestion: "bg-emerald-50 text-emerald-900",
  }[valeur.niveau];
  const description = [
    LIBELLES_NIVEAUX[valeur.niveau],
    valeur.personnalise ? "personnalisé" : null,
    valeur.perimetre ? `périmètre : ${LIBELLES_PERIMETRES[valeur.perimetre]}` : null,
  ]
    .filter(Boolean)
    .join(", ");
  return (
    <span
      className={`inline-flex min-w-8 items-center justify-center gap-0.5 rounded px-1.5 py-0.5 text-xs font-semibold ${fond}`}
      title={description}
    >
      <span aria-hidden="true">
        {signe}
        {valeur.personnalise ? "*" : ""}
        {valeur.perimetre ? "◐" : ""}
      </span>
      <span className="sr-only">{description}</span>
    </span>
  );
}

/**
 * Matrice des accès (FMS lot 0, étape 0.5, écran 1) : collaborateurs en
 * lignes, modules actifs en colonnes ; clic sur un nom → fiche d'accès.
 */
export default async function PageMatrice({ searchParams }: Props) {
  const { db, utilisateur: acteur } = await exiger("utilisateur.gerer", "/administration/acces");
  const filtres = schemaFiltres.parse(await searchParams);
  const [modules, roles, fiches] = await Promise.all([
    db.module.findMany({ select: { code: true, actif: true } }),
    db.role.findMany({ orderBy: { libelle: "asc" }, select: { code: true, libelle: true } }),
    db.utilisateur.findMany({
      where: {
        ...(acteur.superAdmin ? {} : { superAdmin: false }),
        ...(filtres.role ? { roles: { some: { role: { code: filtres.role } } } } : {}),
      },
      orderBy: [{ actif: "desc" }, { nom: "asc" }, { prenom: "asc" }],
      select: { id: true, prenom: true, nom: true, ...SELECTION_DROITS },
    }),
  ]);
  const inactifs = modules.filter((m) => !m.actif).map((m) => m.code);
  const colonnes = CODES_MODULES.filter((m) => !inactifs.includes(m));
  const lignes = fiches
    .map((f) => ({ fiche: f, droits: droitsDeFiche(f, inactifs) }))
    .filter(
      ({ droits }) =>
        !filtres.entite || droits.entites.includes(filtres.entite as (typeof ENTITES)[number]),
    );

  return (
    <section aria-labelledby="titre" className="space-y-6">
      <FilAdministration pages={[{ libelle: "Matrice des accès" }]} />
      <div>
        <h1 id="titre" className="text-3xl">
          Matrice des accès
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Droits effectifs par module : L lecture, G gestion, — aucun accès ; * exception
          individuelle (octroi, restriction ou périmètre) ; ◐ périmètre limité ou élargi. Ouvrez un
          collaborateur pour le détail et l&apos;origine de chaque droit.
        </p>
      </div>

      <form method="get" className="flex flex-wrap items-end gap-4" aria-label="Filtres">
        <div className="space-y-1.5">
          <Label htmlFor="filtre-entite">Entité</Label>
          <NativeSelect id="filtre-entite" name="entite" defaultValue={filtres.entite ?? ""}>
            <NativeSelectOption value="">Toutes</NativeSelectOption>
            {ENTITES.map((e) => (
              <NativeSelectOption key={e} value={e}>
                {ENTITES_UI[e].libelle}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="filtre-role">Rôle</Label>
          <NativeSelect id="filtre-role" name="role" defaultValue={filtres.role ?? ""}>
            <NativeSelectOption value="">Tous</NativeSelectOption>
            {roles.map((r) => (
              <NativeSelectOption key={r.code} value={r.code}>
                {r.libelle}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <Button type="submit" variant="outline">
          Filtrer
        </Button>
      </form>

      {lignes.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          Aucun collaborateur ne correspond à ces filtres.{" "}
          <Link href="/administration/acces" className="underline">
            Retirer les filtres
          </Link>
        </p>
      ) : (
        <div className="overflow-x-auto">
          <Table aria-label="Matrice des accès">
            <TableHeader>
              <TableRow>
                <TableHead className="bg-background sticky left-0">Collaborateur</TableHead>
                {colonnes.map((m) => (
                  <TableHead key={m} className="text-center text-xs whitespace-normal">
                    {MODULES[m].libelle}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {lignes.map(({ fiche, droits }) => {
                const ligne = ligneMatrice(droits, fiche, colonnes);
                return (
                  <TableRow key={fiche.id}>
                    <TableCell className="bg-background sticky left-0 whitespace-nowrap">
                      <Link
                        href={`/administration/utilisateurs/${fiche.id}`}
                        className="font-medium hover:underline"
                      >
                        {fiche.nom} {fiche.prenom}
                      </Link>
                      {!fiche.actif ? (
                        <span className="text-muted-foreground ml-1 text-xs">(inactif)</span>
                      ) : null}
                      {fiche.superAdmin ? (
                        <span className="text-muted-foreground ml-1 text-xs">(super-admin)</span>
                      ) : null}
                    </TableCell>
                    {colonnes.map((m) => (
                      <TableCell key={m} className="text-center">
                        <Case valeur={ligne[m]} />
                      </TableCell>
                    ))}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
      {lignes.length > 0 ? (
        <p className="text-muted-foreground text-sm">
          {lignes.length} collaborateur{lignes.length > 1 ? "s" : ""}.
        </p>
      ) : null}
    </section>
  );
}
