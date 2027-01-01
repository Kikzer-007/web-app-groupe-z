import type { Metadata } from "next";
import Link from "next/link";
import { FilAdministration, lireRetours, Retours } from "@/components/administration/retours";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
import { LIBELLES_RECURRENCE } from "@/lib/processus/regles";
import { chargerModeles, lire } from "@/lib/processus/service";
import { FormModele } from "./formulaires";

export const metadata: Metadata = { title: "Modèles de processus" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/**
 * Modèles de processus (FMS lot 2, étape 2.3, écran 3) : liste et création.
 * Permission `processus.gerer`.
 */
export default async function PageModelesProcessus({ searchParams }: Props) {
  const { db, utilisateur } = await exiger("processus.gerer", "/administration/processus");
  const { message, erreur } = lireRetours(await searchParams);
  const [modeles, prestations] = await Promise.all([
    lire(utilisateur, (tx) => chargerModeles(tx)),
    db.prestation.findMany({
      where: { actif: true },
      select: { id: true, libelle: true, entite: { select: { code: true } } },
      orderBy: { libelle: "asc" },
    }),
  ]);

  return (
    <section aria-labelledby="titre" className="space-y-6">
      <FilAdministration pages={[{ libelle: "Modèles de processus" }]} />
      <div>
        <h1 id="titre" className="text-3xl">
          Modèles de processus
        </h1>
        <p className="text-muted-foreground mt-1 max-w-3xl text-sm">
          Une suite d&apos;étapes type (bouclement, décompte TVA, salaires…) qui se lance sur un
          mandat pour une période : chaque étape devient une tâche, confiée au membre de
          l&apos;équipe du mandat qui a le rôle demandé, avec ses dépendances et ses délais.
        </p>
      </div>
      <Retours message={message} erreur={erreur} />

      <Card>
        <CardHeader>
          <CardTitle>Modèles</CardTitle>
          <CardDescription>
            Un modèle désactivé ne se lance plus ; les processus déjà lancés continuent.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {modeles.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              Aucun modèle pour l&apos;instant : créez le premier avec le formulaire « Nouveau
              modèle » ci-dessous.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Modèle</TableHead>
                  <TableHead>Entité</TableHead>
                  <TableHead>Rythme</TableHead>
                  <TableHead className="text-right">Étapes</TableHead>
                  <TableHead className="text-right">Lancés</TableHead>
                  <TableHead>État</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {modeles.map((m) => (
                  <TableRow key={m.id}>
                    <TableCell className="min-w-56 whitespace-normal">
                      <Link
                        href={`/administration/processus/${m.id}`}
                        className="font-medium hover:underline"
                      >
                        {m.libelle}
                      </Link>
                      {m.prestation ? (
                        <span className="text-muted-foreground block text-xs">
                          {m.prestation.libelle}
                        </span>
                      ) : null}
                    </TableCell>
                    <TableCell>{ENTITES_UI[m.entite.code].libelle}</TableCell>
                    <TableCell>
                      {LIBELLES_RECURRENCE[m.recurrence]}
                      {m.lancement !== "manuel" ? (
                        <span className="text-muted-foreground block text-xs">
                          lancement automatique
                        </span>
                      ) : null}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{m._count.etapes}</TableCell>
                    <TableCell className="text-right tabular-nums">{m._count.processus}</TableCell>
                    <TableCell>
                      {m.actif ? (
                        <Badge variant="secondary">Actif</Badge>
                      ) : (
                        <Badge variant="destructive">Désactivé</Badge>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Nouveau modèle</CardTitle>
          <CardDescription>
            Les étapes s&apos;ajoutent ensuite sur la fiche du modèle.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <FormModele
            prestations={prestations.map((p) => ({
              id: p.id,
              libelle: p.libelle,
              entite: p.entite.code,
            }))}
            entites={utilisateur.entites}
          />
        </CardContent>
      </Card>
    </section>
  );
}
