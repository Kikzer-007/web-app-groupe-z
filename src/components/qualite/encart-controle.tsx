import { ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { formaterDateHeure, nomCollaborateur } from "@/lib/format";
import { LIBELLES_ETAT, LIBELLES_REPONSE, LIBELLES_RESULTAT, REPONSES } from "@/lib/qualite/regles";
import type { ControleTache } from "@/lib/qualite/service";

type Action = (formData: FormData) => Promise<void>;

/**
 * Encart Contrôle de la fiche d'une tâche (FMS lot 5, étape 5.0 ; L5-1,
 * L5-2) : état, demande du responsable, formulaire du contrôleur (quatre yeux,
 * vérifiés en base), historique. Rien ne se termine sans contrôle validé.
 */
export function EncartControle({
  tacheId,
  chemin,
  controle,
  estResponsable,
  close,
  reglage,
  actions,
}: {
  tacheId: string;
  chemin: string;
  /** Null : la tâche ne demande pas de contrôle. */
  controle: ControleTache | null;
  estResponsable: boolean;
  close: boolean;
  /** Marquer ou démarquer « contrôle requis » ; absent sans le droit. */
  reglage?: { listes: readonly { id: string; libelle: string }[]; checklistId: string | null };
  actions: { enregistrer: Action; demander: Action; changer: Action };
}) {
  if (!controle && !reglage) return null;
  const variante =
    controle?.etat === "valide"
      ? "default"
      : controle?.etat === "a_corriger"
        ? "destructive"
        : "secondary";
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ShieldCheck aria-hidden="true" className="size-5" />
          <h2>Contrôle</h2>
        </CardTitle>
        <CardDescription>
          {controle ? (
            <Badge variant={variante}>{LIBELLES_ETAT[controle.etat]}</Badge>
          ) : (
            "Cette tâche ne demande pas de contrôle."
          )}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {controle &&
        !close &&
        estResponsable &&
        controle.etat !== "valide" &&
        controle.etat !== "demande" ? (
          <form action={actions.demander}>
            <input type="hidden" name="retour" value={chemin} />
            <input type="hidden" name="tacheId" value={tacheId} />
            <p className="text-muted-foreground mb-2">
              Quand le travail est prêt, demandez le contrôle : une autre personne le vérifie avant
              que vous puissiez terminer la tâche.
            </p>
            <Button type="submit" variant="outline">
              Demander le contrôle
            </Button>
          </form>
        ) : null}

        {controle?.peutControler ? (
          <form
            action={actions.enregistrer}
            className="space-y-3 rounded-lg border p-3"
            aria-label="Contrôler la tâche"
          >
            <input type="hidden" name="retour" value={chemin} />
            <input type="hidden" name="tacheId" value={tacheId} />
            {controle.checklist ? (
              <fieldset className="space-y-3">
                <legend className="font-medium">{controle.checklist.libelle}</legend>
                {controle.checklist.points.map((p, i) => (
                  <fieldset key={p.id} className="space-y-1">
                    <legend>
                      {i + 1}. {p.libelle}
                      {p.obligatoire ? null : (
                        <span className="text-muted-foreground"> (facultatif)</span>
                      )}
                    </legend>
                    <div className="flex flex-wrap gap-x-4 gap-y-1">
                      {REPONSES.map((r) => (
                        <label key={r} className="flex items-center gap-1.5">
                          <input type="radio" name={`point-${p.id}`} value={r} required />
                          {LIBELLES_REPONSE[r]}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                ))}
              </fieldset>
            ) : null}
            <div className="space-y-1.5">
              <Label htmlFor="controle-commentaire">Commentaire</Label>
              <Textarea
                id="controle-commentaire"
                name="commentaire"
                rows={3}
                maxLength={2000}
                aria-describedby="controle-commentaire-aide"
              />
              <p id="controle-commentaire-aide" className="text-muted-foreground text-xs">
                Obligatoire pour « À corriger » si aucun point n&apos;est non conforme.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" name="resultat" value="valide">
                Valider
              </Button>
              <Button type="submit" name="resultat" value="a_corriger" variant="outline">
                À corriger
              </Button>
            </div>
          </form>
        ) : controle && !close && !estResponsable && controle.etat !== "valide" ? (
          <p className="text-muted-foreground">
            Le contrôle revient à un contrôleur ou au responsable du mandat, à une personne au
            niveau « Peut contrôler » sur la prestation, ou à la direction ; jamais à qui a fait le
            travail.
          </p>
        ) : null}

        {controle && controle.controles.length > 0 ? (
          <div className="space-y-2">
            <h3 className="font-medium">Contrôles faits</h3>
            <ol className="space-y-2">
              {controle.controles.map((c) => (
                <li key={c.id} className="rounded-lg border p-2">
                  <p>
                    <Badge variant={c.resultat === "valide" ? "default" : "destructive"}>
                      {LIBELLES_RESULTAT[c.resultat]}
                    </Badge>{" "}
                    par {nomCollaborateur(c.controleur)}, le {formaterDateHeure(c.createdAt)}
                  </p>
                  {c.commentaire ? (
                    <p className="mt-1 whitespace-pre-line">{c.commentaire}</p>
                  ) : null}
                  {c.points.length > 0 ? (
                    <details className="mt-1">
                      <summary className="cursor-pointer underline">
                        {c.checklistLibelle ?? "Liste de contrôle"} :{" "}
                        {c.points.filter((p) => p.reponse === "non_conforme").length} point(s) non
                        conforme(s)
                      </summary>
                      <ul className="mt-1 space-y-0.5">
                        {c.points.map((p) => (
                          <li key={p.libelle}>
                            {LIBELLES_REPONSE[p.reponse]} — {p.libelle}
                          </li>
                        ))}
                      </ul>
                    </details>
                  ) : null}
                </li>
              ))}
            </ol>
          </div>
        ) : null}

        {reglage && !close ? (
          <details>
            <summary className="cursor-pointer underline">
              {controle ? "Changer le contrôle requis" : "Exiger un contrôle"}
            </summary>
            <form action={actions.changer} className="mt-2 space-y-2" aria-label="Contrôle requis">
              <input type="hidden" name="retour" value={chemin} />
              <input type="hidden" name="tacheId" value={tacheId} />
              <label className="flex items-center gap-2">
                <input type="checkbox" name="controleRequis" defaultChecked={Boolean(controle)} />
                Contrôle à quatre yeux requis
              </label>
              <Label htmlFor="controle-liste">Liste de contrôle</Label>
              <NativeSelect
                id="controle-liste"
                name="checklistId"
                defaultValue={reglage.checklistId ?? ""}
                className="w-full"
              >
                <NativeSelectOption value="">Sans liste (commentaire seul)</NativeSelectOption>
                {reglage.listes.map((l) => (
                  <NativeSelectOption key={l.id} value={l.id}>
                    {l.libelle}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
              <Button type="submit" size="sm">
                Enregistrer
              </Button>
            </form>
          </details>
        ) : null}
      </CardContent>
    </Card>
  );
}
