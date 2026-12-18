import { Timer } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { heuresMinutes } from "@/lib/temps/regles";
import type { HeuresMandat as Heures } from "@/lib/temps/validation";

/**
 * Heures du mandat (FMS lot 2, étape 2.6, écran 9) : par prestation et par
 * personne, en heures (la valorisation en francs arrive au lot 3), face au
 * temps prévu des tâches. Chacun n'y voit que ce que la RLS lui montre.
 */
export function HeuresMandat({
  heures,
  equipeComplete,
}: {
  heures: Heures;
  equipeComplete: boolean;
}) {
  const ecart = heures.prevuMinutes ? heures.totalMinutes - heures.prevuMinutes : null;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Timer aria-hidden="true" className="size-4" />
          Heures
        </CardTitle>
        <CardDescription>
          {equipeComplete
            ? "Toutes les heures saisies sur le mandat."
            : "Vos heures sur le mandat (le responsable et la direction voient celles de toute l'équipe)."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5 text-sm">
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            ["Saisies", heuresMinutes(heures.totalMinutes)],
            ["Dont validées", heuresMinutes(heures.valideesMinutes)],
            ["Prévues (tâches)", heures.prevuMinutes ? heuresMinutes(heures.prevuMinutes) : "—"],
            [
              "Écart",
              ecart === null
                ? "—"
                : `${ecart > 0 ? "+" : ecart < 0 ? "−" : ""}${heuresMinutes(Math.abs(ecart))}`,
            ],
          ].map(([t, v]) => (
            <div key={t} className="bg-muted/40 rounded-lg px-3 py-2">
              <dt className="text-muted-foreground text-xs">{t}</dt>
              <dd className="text-lg font-semibold tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>
        {heures.totalMinutes === 0 ? (
          <p className="text-muted-foreground">Aucune heure saisie sur ce mandat.</p>
        ) : (
          <div className="grid gap-6 md:grid-cols-2">
            <table className="w-full">
              <caption className="mb-1 text-left font-medium">Par prestation</caption>
              <tbody>
                {heures.parPrestation.map((p) => (
                  <tr key={p.libelle} className="border-t">
                    <th scope="row" className="py-1.5 text-left font-normal">
                      {p.libelle}
                    </th>
                    <td className="py-1.5 text-right tabular-nums">{heuresMinutes(p.minutes)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <table className="w-full">
              <caption className="mb-1 text-left font-medium">Par personne</caption>
              <thead className="sr-only">
                <tr>
                  <th scope="col">Personne</th>
                  <th scope="col">Heures</th>
                  <th scope="col">Dont validées</th>
                </tr>
              </thead>
              <tbody>
                {heures.parPersonne.map((p) => (
                  <tr key={p.nom} className="border-t">
                    <th scope="row" className="py-1.5 text-left font-normal">
                      {p.nom}
                    </th>
                    <td className="py-1.5 text-right tabular-nums">{heuresMinutes(p.minutes)}</td>
                    <td className="text-muted-foreground py-1.5 pl-3 text-right text-xs tabular-nums">
                      {heuresMinutes(p.valideesMinutes)} validées
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
