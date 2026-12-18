import Link from "next/link";
import { Timer } from "lucide-react";
import { saisirTempsTacheAction } from "@/app/(app)/temps/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formaterDate } from "@/lib/format";
import { cleJour, heuresMinutes, LIBELLES_STATUT_TEMPS } from "@/lib/temps/regles";

type Saisie = {
  id: string;
  date: Date;
  minutes: number;
  statut: keyof typeof LIBELLES_STATUT_TEMPS;
  facturable: boolean;
  commentaire: string | null;
};

/**
 * Temps d'une tâche (FMS lot 2, étape 2.5, écran 2) : mes heures sur la tâche,
 * comparées au temps prévu, et la saisie rapide « Saisir du temps ».
 */
export function TempsTache({
  tacheId,
  chemin,
  saisies,
  dureePrevueMinutes,
  aujourdhui,
  peutSaisir,
  surClient,
}: {
  tacheId: string;
  chemin: string;
  saisies: readonly Saisie[];
  dureePrevueMinutes: number | null;
  aujourdhui: Date;
  peutSaisir: boolean;
  surClient: boolean;
}) {
  const total = saisies.reduce((s, x) => s + x.minutes, 0);
  return (
    <Card className="self-start">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Timer aria-hidden="true" className="size-4" />
          Temps
        </CardTitle>
        <CardDescription>
          Mes heures : {heuresMinutes(total)}
          {dureePrevueMinutes ? ` sur ${heuresMinutes(dureePrevueMinutes)} prévues` : ""}.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {saisies.length ? (
          <ul className="space-y-1" aria-label="Mes heures sur la tâche">
            {saisies.map((s) => (
              <li key={s.id} className="flex items-baseline justify-between gap-2">
                <span>
                  {formaterDate(s.date)} · {heuresMinutes(s.minutes)}
                  {s.facturable ? "" : " · non facturable"}
                </span>
                <Badge variant={s.statut === "refuse" ? "destructive" : "outline"}>
                  {LIBELLES_STATUT_TEMPS[s.statut]}
                </Badge>
              </li>
            ))}
          </ul>
        ) : null}
        {!surClient ? (
          <p className="text-muted-foreground">
            Tâche sans client : le temps se saisit dans{" "}
            <Link href="/temps" className="underline">
              Ma semaine
            </Link>
            , sur une activité interne.
          </p>
        ) : peutSaisir ? (
          <details className="group">
            <summary className="text-primary cursor-pointer font-medium">Saisir du temps</summary>
            <form action={saisirTempsTacheAction} className="mt-3 space-y-3">
              <input type="hidden" name="retour" value={chemin} />
              <input type="hidden" name="tacheId" value={tacheId} />
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="temps-date">Date</Label>
                  <Input
                    id="temps-date"
                    name="date"
                    type="date"
                    defaultValue={cleJour(aujourdhui)}
                    required
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="temps-duree">Heures</Label>
                  <Input
                    id="temps-duree"
                    name="duree"
                    inputMode="decimal"
                    placeholder="1,5"
                    aria-describedby="temps-duree-aide"
                    required
                  />
                </div>
              </div>
              <p id="temps-duree-aide" className="text-muted-foreground text-xs">
                Au quart d&apos;heure : 0,25 · 1,5 · 1:30.
              </p>
              <label className="flex items-center gap-2">
                <input type="checkbox" name="facturable" value="1" defaultChecked />
                Facturable
              </label>
              <div className="space-y-1">
                <Label htmlFor="temps-commentaire">Commentaire (facultatif)</Label>
                <Textarea id="temps-commentaire" name="commentaire" rows={2} maxLength={1000} />
              </div>
              <Button type="submit" size="sm">
                Enregistrer le temps
              </Button>
            </form>
          </details>
        ) : null}
      </CardContent>
    </Card>
  );
}
