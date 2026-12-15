import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ENTITES_UI } from "@/lib/auth/libelles";
import { exiger } from "@/lib/authz";
import { lireRetours, Retours } from "@/components/administration/retours";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { creerCompte } from "./actions";
import { droitsDeFiche, SELECTION_DROITS } from "@/lib/authz/chargement";
import { formaterDateHeure } from "@/lib/format";

export const metadata: Metadata = { title: "Collaborateurs" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function PageUtilisateurs({ searchParams }: Props) {
  const { db, utilisateur: acteur } = await exiger(
    "utilisateur.gerer",
    "/administration/utilisateurs",
  );
  const utilisateurs = await db.utilisateur.findMany({
    // Un administrateur ne voit pas les super-administrateurs (D5).
    where: acteur.superAdmin ? {} : { superAdmin: false },
    orderBy: [{ actif: "desc" }, { nom: "asc" }, { prenom: "asc" }],
    select: {
      id: true,
      nom: true,
      prenom: true,
      email: true,
      derniereConnexion: true,
      ...SELECTION_DROITS,
      _count: { select: { permissions: true } },
    },
  });
  const { message, erreur } = lireRetours(await searchParams);
  const rolesActifs = await db.role.findMany({
    where: { actif: true },
    orderBy: { libelle: "asc" },
    select: { code: true, libelle: true },
  });
  return (
    <section aria-labelledby="titre">
      <nav aria-label="Fil d'Ariane" className="text-muted-foreground text-sm">
        <Link href="/administration" className="hover:underline">
          Administration
        </Link>
        <span aria-hidden="true"> / </span>
        <span aria-current="page">Collaborateurs</span>
      </nav>
      <h1 id="titre" className="mt-2 text-2xl font-semibold">
        Collaborateurs
      </h1>
      <p className="text-muted-foreground mt-2 text-sm">
        Un compte est créé à la première connexion Microsoft et reste inactif jusqu&apos;à son
        activation ici. Ouvrez un collaborateur pour changer son rôle, l&apos;activer ou lui
        accorder une permission individuelle.
      </p>
      <div className="mt-4">
        <Retours message={message} erreur={erreur} />
      </div>
      <Table className="mt-6">
        <TableCaption className="sr-only">Liste des collaborateurs</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead>Nom</TableHead>
            <TableHead>E-mail</TableHead>
            <TableHead>Rôles</TableHead>
            <TableHead>Entités</TableHead>
            <TableHead>Statut</TableHead>
            <TableHead>Dernière connexion</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {utilisateurs.map((u) => (
            <TableRow key={u.id}>
              <TableCell>
                <Link
                  href={`/administration/utilisateurs/${u.id}`}
                  className="font-medium hover:underline"
                >
                  {u.nom} {u.prenom}
                </Link>
                {u._count.permissions > 0 ? (
                  <span className="text-muted-foreground ml-2 text-xs">
                    +{u._count.permissions} permission{u._count.permissions > 1 ? "s" : ""}
                  </span>
                ) : null}
              </TableCell>
              <TableCell className="text-muted-foreground">{u.email}</TableCell>
              <TableCell>
                {u.superAdmin ? (
                  <Badge variant="secondary" className="mr-2">
                    Super-administrateur
                  </Badge>
                ) : null}
                {u.roles.length > 0
                  ? u.roles
                      .map(({ role }) => role.libelle)
                      .sort((a, b) => a.localeCompare(b, "fr"))
                      .join(", ")
                  : u.superAdmin
                    ? null
                    : "—"}
              </TableCell>
              <TableCell>
                <span className="flex flex-wrap gap-1">
                  {droitsDeFiche({ ...u, actif: true }).entites.map((code) => (
                    <Badge
                      key={code}
                      variant="outline"
                      className={`border-l-2 ${ENTITES_UI[code].couleurBordure}`}
                    >
                      {ENTITES_UI[code].libelle}
                    </Badge>
                  ))}
                </span>
              </TableCell>
              <TableCell>
                {u.actif ? (
                  <Badge variant="secondary">Actif</Badge>
                ) : (
                  <Badge variant="destructive">Inactif</Badge>
                )}
              </TableCell>
              <TableCell className="text-muted-foreground">
                {u.derniereConnexion ? formaterDateHeure(u.derniereConnexion) : "jamais"}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>

      <Card className="mt-8">
        <CardHeader>
          <CardTitle>Créer un compte à l&apos;avance</CardTitle>
          <CardDescription>
            Pour un nouveau collaborateur : une adresse du groupe se connectera avec Microsoft (la
            fiche est reprise à sa première connexion) ; toute autre adresse reçoit un compte local
            et une invitation par e-mail (mot de passe et double authentification). Sans case «
            actif », le compte reste en attente d&apos;activation.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form action={creerCompte} className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="nouveau-prenom">Prénom</Label>
              <Input id="nouveau-prenom" name="prenom" required maxLength={100} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="nouveau-nom">Nom</Label>
              <Input id="nouveau-nom" name="nom" required maxLength={100} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="nouveau-email">E-mail</Label>
              <Input id="nouveau-email" name="email" type="email" required maxLength={200} />
            </div>
            <fieldset className="space-y-2 sm:col-span-2">
              <legend className="text-sm font-medium">Rôles</legend>
              <div className="flex flex-wrap gap-4">
                {rolesActifs.map((r) => (
                  <div key={r.code} className="flex items-center gap-2">
                    <Checkbox id={`nouveau-role-${r.code}`} name="roles" value={r.code} />
                    <Label htmlFor={`nouveau-role-${r.code}`} className="font-normal">
                      {r.libelle}
                    </Label>
                  </div>
                ))}
              </div>
            </fieldset>
            <div className="flex items-center gap-2">
              <Checkbox id="nouveau-actif" name="actif" />
              <Label htmlFor="nouveau-actif">Compte actif</Label>
            </div>
            <div>
              <Button type="submit">Créer le compte</Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </section>
  );
}
