import type { Metadata } from "next";
import Link from "next/link";
import { Download } from "lucide-react";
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
        <h1 id="titre" className="text-2xl font-semibold">
          Revue des accès
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          À faire régulièrement : vérifier qui a accès à quoi, et désactiver les comptes qui ne
          servent plus.
        </p>
      </div>
      <p>
        <a
          href="/api/administration/revue-acces"
          download="revue-acces.csv"
          className="text-primary inline-flex items-center gap-2 font-medium hover:underline"
        >
          <Download className="size-4" aria-hidden="true" />
          Exporter « qui a accès à quoi » (CSV)
        </a>
        <span className="text-muted-foreground block text-xs">
          Une ligne par collaborateur et par permission, avec son origine, ses restrictions et le
          périmètre. L&apos;export est journalisé.
        </span>
      </p>

      <h2 className="text-lg font-semibold">
        Comptes actifs sans connexion depuis {JOURS} jours{" "}
        <Badge variant={dormants.length > 0 ? "destructive" : "secondary"}>{dormants.length}</Badge>
      </h2>
      {dormants.length === 0 ? (
        <p className="text-muted-foreground text-sm">Aucun.</p>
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
