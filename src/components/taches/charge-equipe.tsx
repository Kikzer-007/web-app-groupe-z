import Link from "next/link";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formaterDate, initiales, nomCollaborateur } from "@/lib/format";
import { heures, type LigneCharge } from "@/lib/taches/vues";

/**
 * Charge par personne : tâches non closes et temps prévu par semaine
 * d'échéance. Chaque nom mène à la liste de ses tâches.
 */
export function ChargeEquipe({
  lignes,
  semaines,
  lienPersonne,
}: {
  lignes: readonly LigneCharge[];
  semaines: readonly Date[];
  lienPersonne: (responsableId: string) => string;
}) {
  if (lignes.length === 0) {
    return (
      <p className="text-muted-foreground text-sm">Aucune tâche ouverte dans cette sélection.</p>
    );
  }
  return (
    <Table aria-label="Charge par personne">
      <TableHeader>
        <TableRow>
          <TableHead>Collaborateur</TableHead>
          <TableHead className="text-right">Ouvertes</TableHead>
          <TableHead className="text-right">En retard</TableHead>
          <TableHead className="text-right">Chez le client</TableHead>
          <TableHead className="text-right">En attente</TableHead>
          <TableHead className="text-right">Prévu en retard</TableHead>
          {semaines.map((lundi, i) => (
            <TableHead key={lundi.toISOString()} className="text-right">
              {i === 0 ? "Cette semaine" : `Sem. du ${formaterDate(lundi).slice(0, 5)}`}
            </TableHead>
          ))}
          <TableHead className="text-right">Sans échéance</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {lignes.map((l) => (
          <TableRow key={l.responsable.id}>
            <TableCell>
              <Link
                href={lienPersonne(l.responsable.id)}
                className="inline-flex items-center gap-2 font-medium hover:underline"
              >
                <span
                  aria-hidden="true"
                  className="grid size-6 place-items-center rounded-full bg-(--module-taches-teinte) text-[0.6rem] font-semibold text-(--module-taches)"
                >
                  {initiales(nomCollaborateur(l.responsable))}
                </span>
                {nomCollaborateur(l.responsable)}
              </Link>
              {l.sansDuree > 0 ? (
                <p className="text-muted-foreground text-xs">
                  {l.sansDuree} tâche{l.sansDuree > 1 ? "s" : ""} sans durée prévue
                </p>
              ) : null}
            </TableCell>
            <TableCell className="text-right tabular-nums">{l.ouvertes}</TableCell>
            <TableCell
              className={`text-right tabular-nums ${l.enRetard > 0 ? "text-danger font-medium" : ""}`}
            >
              {l.enRetard}
            </TableCell>
            <TableCell className="text-right tabular-nums">{l.chezClient}</TableCell>
            <TableCell className="text-right tabular-nums">{l.enAttente}</TableCell>
            <TableCell className="text-right tabular-nums">{heures(l.minutesEnRetard)}</TableCell>
            {l.minutesParSemaine.map((m, i) => (
              <TableCell key={i} className="text-right tabular-nums">
                {heures(m)}
              </TableCell>
            ))}
            <TableCell className="text-right tabular-nums">
              {heures(l.minutesSansEcheance)}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
