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
import { formaterDateHeure } from "@/lib/format";
import { LIBELLES_ACTION_REGLE, LIBELLES_TYPE_EVENEMENT } from "@/lib/regles/evenements";
import { resumerParametres } from "@/lib/regles/saisie";
import type { RegleChargee } from "@/lib/regles/service";

/** Liste des règles d'automatisation avec leurs compteurs de déclenchements. */
export function TableauRegles({ regles }: { regles: readonly RegleChargee[] }) {
  return (
    <Table>
      <TableCaption className="sr-only">Règles d&apos;automatisation</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>Règle</TableHead>
          <TableHead>Événement</TableHead>
          <TableHead>Source → cible</TableHead>
          <TableHead>Action</TableHead>
          <TableHead>Paramètres</TableHead>
          <TableHead>État</TableHead>
          <TableHead className="text-right">30 jours / total</TableHead>
          <TableHead>Dernier déclenchement</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {regles.map((r) => (
          <TableRow key={r.id}>
            <TableCell>
              <Link href={`/administration/regles/${r.code}`} className="font-medium underline">
                {r.libelle}
              </Link>
            </TableCell>
            <TableCell>{LIBELLES_TYPE_EVENEMENT[r.typeEvenement]}</TableCell>
            <TableCell>
              {ENTITES_UI[r.entiteSource.code].libelle} → {ENTITES_UI[r.entiteCible.code].libelle}
            </TableCell>
            <TableCell>{LIBELLES_ACTION_REGLE[r.action]}</TableCell>
            <TableCell className="text-muted-foreground max-w-xs text-xs">
              {resumerParametres(r.code, r.parametres)}
            </TableCell>
            <TableCell>
              <Badge variant={r.active ? "default" : "secondary"}>
                {r.active ? "Active" : "Inactive"}
              </Badge>
            </TableCell>
            <TableCell className="text-right tabular-nums">
              {r.declenchements30Jours} / {r.declenchementsTotal}
            </TableCell>
            <TableCell className="text-muted-foreground text-xs">
              {r.dernierDeclenchement ? formaterDateHeure(r.dernierDeclenchement) : "—"}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
