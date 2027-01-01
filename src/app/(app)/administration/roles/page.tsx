import type { Metadata } from "next";
import Link from "next/link";
import { FilAdministration, lireRetours, Retours } from "@/components/administration/retours";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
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
import { exiger } from "@/lib/authz";
import { creerRole } from "./actions";

export const metadata: Metadata = { title: "Rôles" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** Rôles (FMS lot 0, étape 0.5, écran 3) : réservé au super-administrateur. */
export default async function PageRoles({ searchParams }: Props) {
  const { db } = await exiger("role.gerer", "/administration/roles");
  const { message, erreur } = lireRetours(await searchParams);
  const roles = await db.role.findMany({
    orderBy: [{ actif: "desc" }, { libelle: "asc" }],
    select: {
      code: true,
      libelle: true,
      description: true,
      actif: true,
      systeme: true,
      _count: { select: { permissions: true, utilisateurs: true } },
    },
  });
  return (
    <section aria-labelledby="titre" className="space-y-6">
      <FilAdministration pages={[{ libelle: "Rôles" }]} />
      <div>
        <h1 id="titre" className="text-3xl">
          Rôles
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Un rôle regroupe des permissions, des entités et des périmètres. Les rôles de départ
          (système) se modifient mais ne se suppriment pas ; un rôle désactivé ne donne plus rien.
        </p>
      </div>
      <Retours message={message} erreur={erreur} />

      <Table aria-label="Liste des rôles">
        <TableHeader>
          <TableRow>
            <TableHead>Rôle</TableHead>
            <TableHead>Code</TableHead>
            <TableHead className="text-right">Permissions</TableHead>
            <TableHead className="text-right">Collaborateurs</TableHead>
            <TableHead>État</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {roles.map((r) => (
            <TableRow key={r.code}>
              <TableCell className="min-w-56 whitespace-normal">
                <Link
                  href={`/administration/roles/${r.code}`}
                  className="font-medium hover:underline"
                >
                  {r.libelle}
                </Link>
                {r.systeme ? (
                  <Badge variant="outline" className="ml-2">
                    Système
                  </Badge>
                ) : null}
                {r.description ? (
                  <span className="text-muted-foreground block text-xs">{r.description}</span>
                ) : null}
              </TableCell>
              <TableCell>
                <code className="text-xs">{r.code}</code>
              </TableCell>
              <TableCell className="text-right">{r._count.permissions}</TableCell>
              <TableCell className="text-right">{r._count.utilisateurs}</TableCell>
              <TableCell>
                {r.actif ? (
                  <Badge variant="secondary">Actif</Badge>
                ) : (
                  <Badge variant="destructive">Désactivé</Badge>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>

      <Card>
        <CardHeader>
          <CardTitle>Créer un rôle</CardTitle>
          <CardDescription>
            Vide, ou copie d&apos;un rôle existant (duplication) à ajuster ensuite.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form action={creerRole} className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="libelle">Libellé</Label>
              <Input id="libelle" name="libelle" required minLength={2} maxLength={80} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="code">Code</Label>
              <Input
                id="code"
                name="code"
                required
                pattern="[a-z][a-z_]{1,39}"
                maxLength={40}
                title="Lettres minuscules et « _ », 2 à 40 caractères, en commençant par une lettre."
                autoComplete="off"
                spellCheck={false}
                aria-describedby="code-aide"
              />
              <p id="code-aide" className="text-muted-foreground text-xs">
                Minuscules et « _ », par exemple <code>assistant_courtage</code>. Ne change plus.
              </p>
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="description">Description (facultative)</Label>
              <Input id="description" name="description" maxLength={500} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="modele">Copier les droits de</Label>
              <NativeSelect id="modele" name="modele" className="w-full">
                <NativeSelectOption value="">Aucun : rôle vide</NativeSelectOption>
                {roles.map((r) => (
                  <NativeSelectOption key={r.code} value={r.code}>
                    {r.libelle}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
            <div className="flex items-end">
              <Button type="submit">Créer le rôle</Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </section>
  );
}
