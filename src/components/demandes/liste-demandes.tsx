import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { StatutDemande } from "@/generated/prisma/enums";
import { formaterDate, nomCollaborateur } from "@/lib/format";
import { demandeEnRetard, LIBELLES_STATUT_DEMANDE } from "@/lib/demandes/regles";

export type DemandeListee = {
  id: string;
  objet: string;
  statut: StatutDemande;
  recueLe: Date;
  echeance: Date;
  client: { id: string; nom: string; numeroGroupe: string };
  categorie: { libelle: string };
  responsable: { prenom: string; nom: string };
  tache: { id: string } | null;
};

const VARIANTE: Readonly<Record<StatutDemande, "default" | "secondary" | "outline">> = {
  nouvelle: "default",
  en_cours: "secondary",
  attente_client: "outline",
  repondue: "secondary",
  classee: "outline",
};

/** Liste de demandes (FMS lot 5, étape 5.2) : retards signalés, échéance d'abord. */
export function ListeDemandes({
  demandes,
  aujourdhui,
  libelle,
  sansClient = false,
}: {
  demandes: readonly DemandeListee[];
  aujourdhui: Date;
  libelle: string;
  sansClient?: boolean;
}) {
  return (
    <div className="overflow-x-auto rounded-2xl bg-white ring-1 ring-black/5">
      <Table aria-label={libelle} className="[&_td]:whitespace-normal">
        <TableHeader>
          <TableRow className="bg-muted/60">
            <TableHead className="pl-5">Échéance</TableHead>
            <TableHead>Demande</TableHead>
            {sansClient ? null : <TableHead>Client</TableHead>}
            <TableHead>Responsable</TableHead>
            <TableHead>Statut</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {demandes.map((d) => {
            const retard = demandeEnRetard(d, aujourdhui);
            return (
              <TableRow key={d.id}>
                <TableCell className="pl-5">
                  {formaterDate(d.echeance)}
                  {retard ? (
                    <Badge variant="destructive" className="ml-2">
                      En retard
                    </Badge>
                  ) : null}
                </TableCell>
                <TableCell>
                  <Link
                    href={`/demandes/${d.id}`}
                    className="font-medium [overflow-wrap:anywhere] hover:underline"
                  >
                    {d.objet}
                  </Link>
                  <span className="text-muted-foreground block text-xs">
                    {d.categorie.libelle} · reçue le {formaterDate(d.recueLe)}
                    {d.tache ? " · tâche liée" : ""}
                  </span>
                </TableCell>
                {sansClient ? null : (
                  <TableCell>
                    <Link href={`/clients/${d.client.id}`} className="hover:underline">
                      {d.client.nom}
                    </Link>
                    <span className="text-muted-foreground block font-mono text-xs">
                      {d.client.numeroGroupe}
                    </span>
                  </TableCell>
                )}
                <TableCell>{nomCollaborateur(d.responsable)}</TableCell>
                <TableCell>
                  <Badge variant={VARIANTE[d.statut]}>{LIBELLES_STATUT_DEMANDE[d.statut]}</Badge>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
