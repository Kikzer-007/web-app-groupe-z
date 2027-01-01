import type { Metadata } from "next";
import Link from "next/link";
import { FilAdministration } from "@/components/administration/retours";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { sansConnexionDepuis } from "@/lib/administration/acces";
import { Exporter } from "@/components/ui/exporter";
import { exiger } from "@/lib/authz";
import { formaterDateHeure } from "@/lib/format";

export const metadata: Metadata = { title: "Revue des accès" };

const JOURS = 90;

/**
 * Revue des accès (FMS lot 0, étape 0.5, écran 6) : export CSV « qui a accès
 * à quoi » et comptes actifs sans connexion depuis 90 jours.
 */
export default async function PageRevue() {
  const { db, utilisateur: acteur } = await exiger("utilisateur.gerer", "/administration/revue");
  const comptes = await db.utilisateur.findMany({
    where: { actif: true, ...(acteur.superAdmin ? {} : { superAdmin: false }) },
    orderBy: [{ derniereConnexion: { sort: "asc", nulls: "first" } }, { nom: "asc" }],
    select: {
      id: true,
      prenom: true,
      nom: true,
      email: true,
      derniereConnexion: true,
      roles: { select: { role: { select: { libelle: true } } } },
    },
  });
  const maintenant = new Date();
  const dormants = comptes.filter((c) =>
    sansConnexionDepuis(c.derniereConnexion, maintenant, JOURS),
  );

  return (
    <section aria-labelledby="titre" className="space-y-6">
      <FilAdministration pages={[{ libelle: "Revue des accès" }]} />
      <div>
        <h1 id="titre" className="text-3xl">
          Revue des accès
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          À faire régulièrement : vérifier qui a accès à quoi, et désactiver les comptes qui ne
          servent plus.
        </p>
      </div>
      <div className="space-y-2">
        <Exporter
          route="/api/administration/revue-acces"
          libelle="Exporter « qui a accès à quoi »"
          className="w-fit"
        />
        <p className="text-muted-foreground text-xs">
          Une ligne par collaborateur et par permission, avec son origine, ses restrictions et le
          périmètre. L&apos;export est journalisé.
        </p>
      </div>

      <h2 className="text-lg font-semibold">
        Comptes actifs sans connexion depuis {JOURS} jours{" "}
        <Badge variant={dormants.length > 0 ? "destructive" : "secondary"}>{dormants.length}</Badge>
      </h2>
      {dormants.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          Aucun compte actif sans connexion depuis {JOURS} jours.
        </p>
      ) : (
        <Table aria-label={`Comptes actifs sans connexion depuis ${JOURS} jours`}>
          <TableHeader>
            <TableRow>
              <TableHead>Collaborateur</TableHead>
              <TableHead>Rôles</TableHead>
              <TableHead>Dernière connexion</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {dormants.map((c) => (
              <TableRow key={c.id}>
                <TableCell>
                  <Link
                    href={`/administration/utilisateurs/${c.id}`}
                    className="font-medium hover:underline"
                  >
                    {c.nom} {c.prenom}
                  </Link>
                  <span className="text-muted-foreground block text-xs">{c.email}</span>
                </TableCell>
                <TableCell>{c.roles.map((r) => r.role.libelle).join(", ") || "—"}</TableCell>
                <TableCell>
                  {c.derniereConnexion ? formaterDateHeure(c.derniereConnexion) : "jamais"}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </section>
  );
}
