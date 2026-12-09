import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { ENTITES_UI } from "@/lib/auth/libelles";
import {
  LIBELLES_CANAL,
  LIBELLES_DESTINATAIRE,
  LIBELLES_STATUT_DEMANDE,
  LIBELLES_STATUT_ECHEANCE,
  LIBELLES_STATUT_RELANCE,
  LIBELLES_TYPE_ECHEANCE,
  STATUTS_ECHEANCE,
} from "@/lib/echeances/regles";
import type { EcheanceChargee } from "@/lib/echeances/service";
import { formaterDate, formaterDateHeure, nomCollaborateur } from "@/lib/format";
import type { Collaborateur } from "./formulaire-echeance";

/** Détail d'une échéance : modification, état des relances, pièces liées. */
export function DetailEcheance({
  echeance,
  retour,
  action,
  collaborateurs,
}: {
  echeance: EcheanceChargee;
  retour: string;
  action: (formData: FormData) => Promise<void>;
  collaborateurs: readonly Collaborateur[];
}) {
  const e = echeance;
  return (
    <Card aria-labelledby="titre-detail">
      <CardHeader>
        <CardTitle>
          <h2 id="titre-detail">
            {e.libelle} — {formaterDate(e.date)}
          </h2>
        </CardTitle>
        <CardDescription className="flex flex-wrap items-center gap-2">
          <Link href={`/clients/${e.client.id}`} className="underline">
            {e.client.nom}
          </Link>
          <Badge
            variant="outline"
            className={`border-l-2 ${ENTITES_UI[e.entite.code].couleurBordure}`}
          >
            {ENTITES_UI[e.entite.code].libelle}
          </Badge>
          <span>{LIBELLES_TYPE_ECHEANCE[e.type]}</span>
          <Badge variant="secondary">{LIBELLES_STATUT_ECHEANCE[e.statut]}</Badge>
          {e.referenceExterne ? <span>réf. {e.referenceExterne}</span> : null}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-6 lg:grid-cols-2">
        <form
          action={action}
          className="grid gap-3 md:grid-cols-2"
          aria-label="Modifier l'échéance"
        >
          <input type="hidden" name="retour" value={retour} />
          <input type="hidden" name="echeanceId" value={e.id} />
          <div className="space-y-1 md:col-span-2">
            <Label htmlFor="mod-libelle">Libellé</Label>
            <Input
              id="mod-libelle"
              name="libelle"
              required
              minLength={3}
              maxLength={200}
              defaultValue={e.libelle}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="mod-date">Date</Label>
            <Input
              id="mod-date"
              name="date"
              type="date"
              required
              defaultValue={e.date.toISOString().slice(0, 10)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="mod-statut">Statut</Label>
            <NativeSelect id="mod-statut" name="statut" className="w-full" defaultValue={e.statut}>
              {STATUTS_ECHEANCE.map((s) => (
                <NativeSelectOption key={s} value={s}>
                  {LIBELLES_STATUT_ECHEANCE[s]}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
          <div className="space-y-1 md:col-span-2">
            <Label htmlFor="mod-responsable">Responsable</Label>
            <NativeSelect
              id="mod-responsable"
              name="responsableId"
              className="w-full"
              defaultValue={e.responsableId}
            >
              {collaborateurs.map((c) => (
                <NativeSelectOption key={c.id} value={c.id}>
                  {c.prenom} {c.nom}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
          <fieldset className="flex flex-wrap gap-4 text-sm md:col-span-2">
            <legend className="mb-1 text-sm font-medium">Relances automatiques</legend>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                name="relancesClient"
                value="1"
                defaultChecked={e.relancesClient}
              />
              Client
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                name="relancesCollaborateur"
                value="1"
                defaultChecked={e.relancesCollaborateur}
              />
              Collaborateur
            </label>
          </fieldset>
          <div className="space-y-1 md:col-span-2">
            <Label htmlFor="mod-notes">Notes</Label>
            <Textarea
              id="mod-notes"
              name="notes"
              rows={2}
              maxLength={2000}
              defaultValue={e.notes ?? ""}
            />
          </div>
          <div className="md:col-span-2">
            <Button type="submit">Enregistrer l&apos;échéance</Button>
          </div>
        </form>
        <div className="space-y-4 text-sm">
          <div>
            <h3 className="font-medium">Relances</h3>
            <p className="text-muted-foreground text-xs">
              Responsable : {nomCollaborateur(e.responsable)}. Les relances sont envoyées chaque
              matin par le cron ; une relance au client exige son adresse e-mail.
            </p>
            {e.relances.length === 0 ? (
              <p className="text-muted-foreground mt-2">Aucune relance planifiée.</p>
            ) : (
              <ul className="divide-border mt-2 divide-y" aria-label="Relances de l'échéance">
                {e.relances.map((r) => (
                  <li
                    key={r.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-1.5"
                  >
                    <span>
                      {LIBELLES_DESTINATAIRE[r.destinataire]} ·{" "}
                      {r.joursAvant === 0 ? "jour J" : `J-${r.joursAvant}`} ·{" "}
                      <span className="font-mono text-xs">{formaterDate(r.prevueLe)}</span> ·{" "}
                      {LIBELLES_CANAL[r.canal]}
                    </span>
                    <span className="flex items-center gap-2">
                      <Badge
                        variant={
                          r.statut === "envoyee"
                            ? "default"
                            : r.statut === "echec"
                              ? "destructive"
                              : "outline"
                        }
                      >
                        {LIBELLES_STATUT_RELANCE[r.statut]}
                      </Badge>
                      {r.envoyeeLe ? (
                        <span className="text-muted-foreground text-xs">
                          {formaterDateHeure(r.envoyeeLe)}
                        </span>
                      ) : null}
                      {r.statut === "echec" && r.message ? (
                        <span className="text-danger text-xs">{r.message}</span>
                      ) : null}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {e.demandes.length > 0 ? (
            <div>
              <h3 className="font-medium">Pièces demandées pour cette échéance</h3>
              <ul className="mt-1 list-disc pl-5" aria-label="Pièces liées">
                {e.demandes.map((d) => (
                  <li key={d.id}>
                    {d.libelle} — {LIBELLES_STATUT_DEMANDE[d.statut]}
                  </li>
                ))}
              </ul>
              <Link href={`/clients/${e.client.id}?onglet=pieces`} className="text-xs underline">
                Ouvrir la collecte de pièces
              </Link>
            </div>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}
