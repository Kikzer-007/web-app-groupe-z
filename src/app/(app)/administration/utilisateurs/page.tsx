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
import { creerCompte } from "./actions";
import { NouveauCollaborateur } from "./nouveau-collaborateur";
import { droitsDeFiche, SELECTION_DROITS } from "@/lib/authz/chargement";
import { formaterDateHeure } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Comptes et accès" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/**
 * Comptes et accès (administration des collaborateurs). Les comptes à activer
 * (inactifs ou sans rôle actif) viennent en premier (ADM-01) ;
 * `?statut=attente` n'affiche qu'eux (lien de la carte de l'administration).
 */
export default async function PageUtilisateurs({ searchParams }: Props) {
  const { db, utilisateur: acteur } = await exiger(
    "utilisateur.gerer",
    "/administration/utilisateurs",
  );
  const parametres = await searchParams;
  const seulementAttente = parametres["statut"] === "attente";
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
  const { message, erreur } = lireRetours(parametres);
  const rolesActifs = await db.role.findMany({
    where: { actif: true },
    orderBy: { libelle: "asc" },
    select: { code: true, libelle: true, description: true },
  });
  // Même définition que la carte de l'administration : inactif, ou sans rôle actif.
  const aActiver = (u: (typeof utilisateurs)[number]) =>
    !u.superAdmin && (!u.actif || !u.roles.some(({ role }) => role.actif));
  const enAttente = utilisateurs.filter(aActiver);
  const autres = utilisateurs.filter((u) => !aActiver(u));

  return (
    <section aria-labelledby="titre" className="space-y-6">
      <div>
        <nav aria-label="Fil d'Ariane" className="text-muted-foreground text-sm">
          <Link href="/administration" className="hover:underline">
            Administration
          </Link>
          <span aria-hidden="true"> / </span>
          <span aria-current="page">Comptes et accès</span>
        </nav>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl">
            <h1 id="titre" className="text-3xl">
              Comptes et accès
            </h1>
            <p className="text-muted-foreground mt-2 text-sm">
              Un compte est créé à la première connexion Microsoft et reste inactif jusqu&apos;à son
              activation ici. Ouvrez un compte pour changer son rôle, l&apos;activer ou lui accorder
              une permission individuelle.
            </p>
          </div>
          <NouveauCollaborateur action={creerCompte} roles={rolesActifs} />
        </div>
      </div>

      <Retours message={message} erreur={erreur} />

      <nav aria-label="Filtrer les comptes" className="flex flex-wrap gap-2">
        <Filtre href="/administration/utilisateurs" actif={!seulementAttente}>
          Tous ({utilisateurs.length})
        </Filtre>
        <Filtre href="/administration/utilisateurs?statut=attente" actif={seulementAttente}>
          À activer ({enAttente.length})
        </Filtre>
      </nav>

      {enAttente.length > 0 ? (
        <section aria-labelledby="titre-attente" className="space-y-2">
          <h2 id="titre-attente" className="text-lg font-semibold">
            À activer ({enAttente.length})
          </h2>
          <p className="text-muted-foreground text-sm">
            Ces comptes ne peuvent rien ouvrir : choisissez un rôle puis activez-les depuis leur
            fiche.
          </p>
          <TableComptes legende="Comptes à activer" lignes={enAttente} />
        </section>
      ) : seulementAttente ? (
        <p className="text-muted-foreground text-sm">Aucun compte à activer.</p>
      ) : null}

      {seulementAttente ? null : (
        <section aria-labelledby="titre-actifs" className="space-y-2">
          <h2 id="titre-actifs" className="text-lg font-semibold">
            Comptes actifs ({autres.length})
          </h2>
          {autres.length > 0 ? (
            <TableComptes legende="Comptes actifs" lignes={autres} />
          ) : (
            <p className="text-muted-foreground text-sm">
              Aucun compte actif pour l&apos;instant : activez un compte ci-dessus ou créez-en un
              avec « Nouveau collaborateur ».
            </p>
          )}
        </section>
      )}
    </section>
  );
}

function Filtre({
  href,
  actif,
  children,
}: {
  href: string;
  actif: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={actif ? "page" : undefined}
      className={cn(
        "rounded-full border px-3 py-1 text-sm transition",
        actif
          ? "border-primary bg-primary text-primary-foreground"
          : "border-border hover:bg-muted bg-white",
      )}
    >
      {children}
    </Link>
  );
}

type LigneCompte = {
  id: string;
  nom: string;
  prenom: string;
  email: string;
  derniereConnexion: Date | null;
  actif: boolean;
  superAdmin: boolean;
  _count: { permissions: number };
} & Parameters<typeof droitsDeFiche>[0];

function TableComptes({ legende, lignes }: { legende: string; lignes: readonly LigneCompte[] }) {
  return (
    <Table>
      <TableCaption className="sr-only">{legende}</TableCaption>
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
        {lignes.map((u) => {
          const sansRole = !u.roles.some(({ role }) => role.actif);
          return (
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
              <TableCell className="text-muted-foreground max-w-64 truncate" title={u.email}>
                {u.email}
              </TableCell>
              <TableCell className="min-w-40 whitespace-normal">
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
                    <Badge key={code} variant="outline">
                      {ENTITES_UI[code].libelle}
                    </Badge>
                  ))}
                </span>
              </TableCell>
              <TableCell>
                {!u.actif ? (
                  <Badge variant="destructive">Inactif</Badge>
                ) : sansRole && !u.superAdmin ? (
                  <Badge variant="outline">Sans rôle</Badge>
                ) : (
                  <Badge variant="secondary">Actif</Badge>
                )}
              </TableCell>
              <TableCell className="text-muted-foreground">
                {u.derniereConnexion ? formaterDateHeure(u.derniereConnexion) : "jamais"}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
