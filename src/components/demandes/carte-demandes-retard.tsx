import Link from "next/link";
import { Inbox } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PastilleModule } from "@/components/ui/module";
import { formaterDate } from "@/lib/format";

/**
 * Accueil (FMS lot 5, étape 5.2 ; plan § 6 et § 7) : mes demandes en retard,
 * seulement s'il y en a. Pas de tâche ni d'e-mail.
 */
export function CarteDemandesEnRetard({
  demandes,
}: {
  demandes: readonly {
    id: string;
    objet: string;
    echeance: Date;
    client: { nom: string };
  }[];
}) {
  if (demandes.length === 0) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-3 text-lg">
          <PastilleModule module="taches">
            <Inbox />
          </PastilleModule>
          Mes demandes en retard
        </CardTitle>
        <CardDescription>Des clients attendent une réponse : échéance passée.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <ul className="space-y-2 text-sm" aria-label="Mes demandes en retard">
          {demandes.map((d) => (
            <li key={d.id}>
              <Link href={`/demandes/${d.id}`} className="font-medium hover:underline">
                {d.objet}
              </Link>
              <span className="text-muted-foreground block text-xs">
                {d.client.nom} · échéance le {formaterDate(d.echeance)}
              </span>
            </li>
          ))}
        </ul>
        <Link
          href="/demandes?vue=mes&retard=1"
          className="inline-block text-sm font-medium text-(--module-taches) hover:underline"
        >
          Toutes mes demandes en retard
        </Link>
      </CardContent>
    </Card>
  );
}
