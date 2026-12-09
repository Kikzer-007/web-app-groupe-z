import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ENTITES_UI } from "@/lib/auth/libelles";
import { formaterDate, formaterDateHeure, nomCollaborateur } from "@/lib/format";
import { LIBELLES_TYPE_EVENEMENT } from "@/lib/regles/evenements";
import {
  CHAMPS_ELEMENT,
  differences,
  LIBELLES_ORIGINE_ELEMENT,
  LIBELLES_STATUT_ELEMENT,
  LIBELLES_STATUT_ORDRE,
  LIBELLES_TYPE_ELEMENT,
  messageEchec,
} from "@/lib/validation/regles";
import type { ElementCharge } from "@/lib/validation/service";
import { ChampsElement } from "./champs-element";

/**
 * Détail d'un élément : origine (règle et événement source, ou saisie),
 * données proposées modifiables, Valider / Modifier / Rejeter ; une fois
 * traité, le diff conservé, le valideur et l'état de l'ordre externe.
 */
export function DetailElement({
  element,
  retour,
  action,
}: {
  element: ElementCharge;
  retour: string;
  action: (formData: FormData) => Promise<void>;
}) {
  const e = element;
  const donnees = e.donnees as Record<string, unknown>;
  const corrigees = e.donneesCorrigees as Record<string, unknown> | null;
  const diff = corrigees ? differences(donnees, corrigees) : [];
  const libelles = Object.fromEntries(CHAMPS_ELEMENT[e.type].map((c) => [c.nom, c.libelle]));
  const echec = e.ordre?.statut === "echec" ? messageEchec(e.ordre.reponse) : null;
  const identifiant =
    e.ordre?.statut === "confirme" && e.ordre.reponse && typeof e.ordre.reponse === "object"
      ? String((e.ordre.reponse as { identifiant?: unknown }).identifiant ?? "")
      : "";
  return (
    <Card aria-labelledby="titre-detail">
      <CardHeader>
        <CardTitle>
          <h2 id="titre-detail">
            {LIBELLES_TYPE_ELEMENT[e.type]} — {e.client.nom}
          </h2>
        </CardTitle>
        <CardDescription className="flex flex-wrap items-center gap-2">
          <Link href={`/clients/${e.client.id}`} className="underline">
            {e.client.numeroGroupe}
          </Link>
          <Badge
            variant="outline"
            className={`border-l-2 ${ENTITES_UI[e.entite.code].couleurBordure}`}
          >
            {ENTITES_UI[e.entite.code].libelle}
          </Badge>
          <Badge variant="secondary">{LIBELLES_STATUT_ELEMENT[e.statut]}</Badge>
          <span>{LIBELLES_ORIGINE_ELEMENT[e.origine]}</span>
          {e.declenchement ? (
            <span>
              · règle{" "}
              <Link
                href={`/administration/regles/${e.declenchement.regle.code}`}
                className="underline"
              >
                {e.declenchement.regle.libelle}
              </Link>
              {e.declenchement.evenement ? (
                <>
                  {" "}
                  · événement « {LIBELLES_TYPE_EVENEMENT[e.declenchement.evenement.type]} » du{" "}
                  {formaterDate(e.declenchement.evenement.survenuLe)}
                </>
              ) : null}
            </span>
          ) : e.creePar ? (
            <span>· saisi par {nomCollaborateur(e.creePar)}</span>
          ) : null}
          <span>· créé le {formaterDateHeure(e.createdAt)}</span>
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {echec ? (
          <p
            role="alert"
            className="border-danger/40 bg-danger/10 text-danger rounded-lg border px-3 py-2 text-sm"
          >
            L&apos;écriture dans Abacus a échoué : {echec}. Corrigez puis validez à nouveau, ou
            rejetez.
          </p>
        ) : null}
        {e.statut === "a_traiter" ? (
          <form action={action} className="space-y-4" aria-label="Traiter l'élément">
            <input type="hidden" name="elementId" value={e.id} />
            <input type="hidden" name="retour" value={retour} />
            <div className="grid gap-3 md:grid-cols-2">
              <ChampsElement type={e.type} valeurs={donnees} prefixe="element" />
            </div>
            <div className="flex flex-wrap gap-3">
              <Button type="submit" name="action" value="valider">
                Valider
              </Button>
              <Button type="submit" name="action" value="modifier" variant="outline">
                Modifier et valider
              </Button>
            </div>
            <div className="border-border space-y-2 rounded-lg border p-3">
              <Label htmlFor="element-motif">Motif du rejet</Label>
              <Textarea id="element-motif" name="motif" rows={2} maxLength={500} />
              <Button type="submit" name="action" value="rejeter" variant="destructive">
                Rejeter
              </Button>
            </div>
          </form>
        ) : (
          <div className="space-y-4 text-sm">
            <dl className="grid gap-x-6 gap-y-1 md:grid-cols-2">
              {CHAMPS_ELEMENT[e.type].map((c) => (
                <div key={c.nom} className="grid grid-cols-[10rem_1fr] gap-2">
                  <dt className="text-muted-foreground">{c.libelle}</dt>
                  <dd>{String((corrigees ?? donnees)[c.nom] ?? "—")}</dd>
                </div>
              ))}
            </dl>
            {diff.length > 0 ? (
              <table className="w-full text-sm" aria-label="Champs corrigés">
                <caption className="text-left font-medium">Champs corrigés par le valideur</caption>
                <thead>
                  <tr className="text-muted-foreground text-left text-xs">
                    <th scope="col" className="py-1">
                      Champ
                    </th>
                    <th scope="col" className="py-1">
                      Proposé
                    </th>
                    <th scope="col" className="py-1">
                      Envoyé
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {diff.map((d) => (
                    <tr key={d.champ} className="border-border border-t">
                      <td className="py-1">{libelles[d.champ] ?? d.champ}</td>
                      <td className="py-1">{d.avant || "—"}</td>
                      <td className="py-1 font-medium">{d.apres || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : null}
            <p>
              {e.statut === "rejete" ? "Rejeté" : "Validé"} par {nomCollaborateur(e.traitePar)}
              {e.traiteLe ? ` le ${formaterDateHeure(e.traiteLe)}` : ""}
              {e.motif ? ` — motif : ${e.motif}` : ""}.
            </p>
            {e.ordre ? (
              <p>
                Ordre Abacus :{" "}
                <Badge variant="outline">{LIBELLES_STATUT_ORDRE[e.ordre.statut]}</Badge> ·{" "}
                {e.ordre.tentatives} tentative{e.ordre.tentatives > 1 ? "s" : ""}
                {identifiant ? ` · n° Abacus ${identifiant}` : ""}
                {e.ordre.confirmeLe
                  ? ` · confirmé le ${formaterDateHeure(e.ordre.confirmeLe)}`
                  : ""}
                {echec ? ` · ${echec}` : ""}
              </p>
            ) : null}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
