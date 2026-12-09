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
import { LIBELLES_CATEGORIE_DOCUMENT } from "@/lib/clients/referentiels";
import { formaterDate } from "@/lib/format";
import { LIBELLES_TABLE, type LignePlan } from "@/lib/nlpd/regles";
import type { RapportEffacement } from "@/lib/nlpd/service";

/** Aperçu de l'effacement : pour chaque donnée, effacée, conservée (jusqu'à quand, pourquoi) ou pseudonymisée. */
export function PlanEffacement({ plan }: { plan: readonly LignePlan[] }) {
  return (
    <Table className="[&_td]:align-top [&_td]:break-words [&_td]:whitespace-normal">
      <TableCaption className="sr-only">Aperçu de l&apos;effacement</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>Donnée</TableHead>
          <TableHead>Décision</TableHead>
          <TableHead>Détail</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {plan.map((l, i) => {
          if (l.type === "fiche") {
            return (
              <TableRow key={i}>
                <TableCell>Fiche client</TableCell>
                <TableCell>
                  <Badge variant="secondary">Anonymisée</Badge>
                </TableCell>
                <TableCell>
                  Nom remplacé par « Client effacé N° », coordonnées et dates supprimées, statut «
                  effacé ».
                </TableCell>
              </TableRow>
            );
          }
          if (l.type === "table") {
            return (
              <TableRow key={i}>
                <TableCell>{LIBELLES_TABLE[l.table]}</TableCell>
                <TableCell>
                  <Badge variant="destructive">Effacées</Badge>
                </TableCell>
                <TableCell>
                  {l.nombre} ligne{l.nombre > 1 ? "s" : ""}
                </TableCell>
              </TableRow>
            );
          }
          if (l.type === "journal") {
            return (
              <TableRow key={i}>
                <TableCell>Journal d&apos;audit</TableCell>
                <TableCell>
                  <Badge variant="outline">Pseudonymisé</Badge>
                </TableCell>
                <TableCell>
                  {l.nombre} entrée{l.nombre > 1 ? "s" : ""} : contenus remplacés par leur
                  empreinte, événements conservés.
                </TableCell>
              </TableRow>
            );
          }
          return (
            <TableRow key={i}>
              <TableCell>
                Document « {l.nom} » ({LIBELLES_CATEGORIE_DOCUMENT[l.categorie]})
              </TableCell>
              <TableCell>
                {l.decision === "efface" ? (
                  <Badge variant="destructive">Effacé</Badge>
                ) : (
                  <Badge variant="secondary">Conservé</Badge>
                )}
              </TableCell>
              <TableCell>
                {l.decision === "conserve"
                  ? `Conservé jusqu'au ${formaterDate(l.jusquau)} (${l.baseLegale}), détaché de l'identité.`
                  : "Fichier supprimé du stockage."}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

export function RapportEffacementVue({ rapport }: { rapport: RapportEffacement }) {
  const tables = Object.entries(rapport.tables);
  return (
    <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
      <dt className="font-medium">Statut</dt>
      <dd>{rapport.statut === "termine" ? "Terminé" : "Partiel (conservation en cours)"}</dd>
      <dt className="font-medium">Fiche</dt>
      <dd>Anonymisée</dd>
      <dt className="font-medium">Lignes effacées</dt>
      <dd>
        {tables
          .map(([t, n]) => `${LIBELLES_TABLE[t as keyof typeof LIBELLES_TABLE] ?? t} : ${n}`)
          .join(" · ")}
      </dd>
      <dt className="font-medium">Documents effacés</dt>
      <dd>{rapport.documentsEffaces.length}</dd>
      <dt className="font-medium">Documents conservés</dt>
      <dd>
        {rapport.documentsConserves.length === 0
          ? "Aucun"
          : rapport.documentsConserves
              .map(
                (d) =>
                  `${LIBELLES_CATEGORIE_DOCUMENT[d.categorie as keyof typeof LIBELLES_CATEGORIE_DOCUMENT] ?? d.categorie} jusqu'au ${formaterDate(new Date(d.jusquau))} (${d.baseLegale})`,
              )
              .join(" · ")}
      </dd>
      <dt className="font-medium">Journal pseudonymisé</dt>
      <dd>{rapport.journalPseudonymise} entrées</dd>
      {rapport.fichiersNonSupprimes?.length ? (
        <>
          <dt className="text-danger font-medium">Fichiers à purger manuellement</dt>
          <dd className="text-danger">
            {rapport.fichiersNonSupprimes.length} (stockage indisponible lors de l&apos;effacement)
          </dd>
        </>
      ) : null}
    </dl>
  );
}
