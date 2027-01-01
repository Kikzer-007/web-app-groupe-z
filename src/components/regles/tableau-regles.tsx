import Link from "next/link";
import { CircleCheck, CirclePause } from "lucide-react";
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
import { LIBELLES_ACTION_REGLE } from "@/lib/regles/evenements";
import type { RegleChargee } from "@/lib/regles/service";

/**
 * Liste des règles d'automatisation avec leurs compteurs de déclenchements.
 * Refonte UX (ADM-15) : l'état vient juste après le nom ; l'événement (déjà dit
 * par le nom) et les paramètres (détaillés dans la page de la règle) sont retirés
 * pour que le tableau tienne dans la largeur.
 */
export function TableauRegles({ regles }: { regles: readonly RegleChargee[] }) {
  if (regles.length === 0) {
    return (
      <p className="text-muted-foreground text-sm">
        Aucune règle d&apos;automatisation n&apos;est encore définie.
      </p>
    );
  }
  return (
    <Table>
      <TableCaption className="sr-only">Règles d&apos;automatisation</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>Règle</TableHead>
          <TableHead>État</TableHead>
          <TableHead>Source → cible</TableHead>
          <TableHead>Action</TableHead>
          <TableHead className="text-right">30 jours / total</TableHead>
          <TableHead>Dernier déclenchement</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {regles.map((r) => (
          <TableRow key={r.id}>
            <TableCell className="min-w-48 whitespace-normal">
              <Link href={`/administration/regles/${r.code}`} className="font-medium underline">
                {r.libelle}
              </Link>
            </TableCell>
            <TableCell>
              <PastilleEtat active={r.active} />
            </TableCell>
            <TableCell>
              {ENTITES_UI[r.entiteSource.code].libelle} → {ENTITES_UI[r.entiteCible.code].libelle}
            </TableCell>
            <TableCell>{LIBELLES_ACTION_REGLE[r.action]}</TableCell>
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

/** État d'une règle : icône et libellé, pour ne pas dépendre de la couleur seule. */
export function PastilleEtat({ active }: { active: boolean }) {
  return active ? (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-900">
      <CircleCheck className="size-3.5" aria-hidden="true" />
      Active
    </span>
  ) : (
    <span className="border-border bg-muted text-muted-foreground inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium">
      <CirclePause className="size-3.5" aria-hidden="true" />
      Inactive
    </span>
  );
}
