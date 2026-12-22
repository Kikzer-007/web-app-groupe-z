import Link from "next/link";
import { ClipboardCheck } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PastilleModule } from "@/components/ui/module";
import { formaterDate, nomCollaborateur } from "@/lib/format";

/**
 * Accueil (FMS lot 5, étape 5.5 ; plan § 6) : les contrôles que je peux
 * faire, seulement s'il y en a. Jamais sur mon propre travail (quatre yeux).
 */
export function CarteControlesAFaire({
  controles,
}: {
  controles: readonly {
    id: string;
    titre: string;
    controleDemandeLe: Date | null;
    responsable: { prenom: string; nom: string };
    client: { nom: string } | null;
  }[];
}) {
  if (controles.length === 0) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-3 text-lg">
          <PastilleModule module="mandats">
            <ClipboardCheck />
          </PastilleModule>
          Contrôles à faire
        </CardTitle>
        <CardDescription>Du travail terminé attend un second regard.</CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="space-y-2 text-sm" aria-label="Contrôles à faire">
          {controles.map((c) => (
            <li key={c.id}>
              <Link href={`/taches/${c.id}`} className="font-medium hover:underline">
                {c.titre}
              </Link>
              <span className="text-muted-foreground block text-xs">
                {c.client ? `${c.client.nom} · ` : ""}
                {nomCollaborateur(c.responsable)}
                {c.controleDemandeLe ? ` · demandé le ${formaterDate(c.controleDemandeLe)}` : ""}
              </span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
