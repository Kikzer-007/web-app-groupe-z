import type { Metadata } from "next";
import { SlidersHorizontal } from "lucide-react";
import { FilAdministration, lireRetours, Retours } from "@/components/administration/retours";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ENTITES_UI, ORDRE_ENTITES } from "@/lib/auth/libelles";
import { exiger } from "@/lib/authz";
import { etapesDe, STATUTS_PROBABILITE_LIBRE } from "@/lib/crm/regles";
import { chargerEtapes, chargerMotifsPerte, chargerOriginesTout } from "@/lib/crm/service";
import type { LigneReferentiel } from "@/lib/crm/service";
import { transactionPour } from "@/lib/db";
import { STATUTS_OPPORTUNITE } from "@/lib/opportunites/regles";
import {
  enregistrerEtapesAction,
  enregistrerMotifAction,
  enregistrerOrigineAction,
} from "./actions";

export const metadata: Metadata = { title: "Paramètres commerciaux" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };
type Action = (formData: FormData) => Promise<void>;

/** Une liste éditable : chaque valeur se renomme, se réordonne, se désactive. */
function Liste({
  id,
  titre,
  description,
  lignes,
  action,
}: {
  id: string;
  titre: string;
  description: string;
  lignes: readonly LigneReferentiel[];
  action: Action;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>{titre}</h2>
        </CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <ul className="space-y-2" aria-label={titre}>
          {lignes.map((l) => (
            <li key={l.id}>
              <form
                action={action}
                className="grid gap-2 sm:grid-cols-[2fr_5rem_auto_auto] sm:items-end"
                aria-label={`${titre} : ${l.libelle}`}
              >
                <input type="hidden" name="id" value={l.id} />
                <div className="space-y-1">
                  <Label htmlFor={`${id}-${l.id}-libelle`} className="sr-only">
                    Libellé
                  </Label>
                  <Input
                    id={`${id}-${l.id}-libelle`}
                    name="libelle"
                    defaultValue={l.libelle}
                    maxLength={120}
                    required
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor={`${id}-${l.id}-ordre`} className="sr-only">
                    Ordre
                  </Label>
                  <Input
                    id={`${id}-${l.id}-ordre`}
                    name="ordre"
                    type="number"
                    min={0}
                    max={999}
                    defaultValue={l.ordre}
                  />
                </div>
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name="actif" defaultChecked={l.actif} />
                  Active
                  {!l.actif ? <Badge variant="outline">désactivée</Badge> : null}
                </label>
                <Button type="submit" size="sm" variant="outline">
                  Enregistrer<span className="sr-only"> {l.libelle}</span>
                </Button>
              </form>
            </li>
          ))}
        </ul>
        <form
          action={action}
          className="flex flex-wrap items-end gap-2 border-t pt-3"
          aria-label={`Ajouter : ${titre}`}
        >
          <input type="hidden" name="actif" value="on" />
          <div className="min-w-48 flex-1 space-y-1">
            <Label htmlFor={`${id}-nouveau`}>Nouvelle valeur</Label>
            <Input id={`${id}-nouveau`} name="libelle" maxLength={120} required />
          </div>
          <Button type="submit" size="sm">
            Ajouter
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

/**
 * Paramètres commerciaux (FMS lot 5, étape 5.4 ; plan § 5.5) : libellé et
 * probabilité de chaque étape du pipeline, par entité ; origines des prospects
 * et motifs de perte. Une valeur utilisée se désactive ; tout est journalisé.
 */
export default async function PageParametresCrm({ searchParams }: Props) {
  const { utilisateur } = await exiger("crm.parametrer", "/administration/crm");
  const { message, erreur } = lireRetours(await searchParams);
  const [etapes, origines, motifs] = await transactionPour(utilisateur.contexte, (tx) =>
    Promise.all([chargerEtapes(tx), chargerOriginesTout(tx), chargerMotifsPerte(tx, false)]),
  );
  const entites = ORDRE_ENTITES.filter((e) => utilisateur.entites.includes(e));

  return (
    <section aria-labelledby="titre" className="space-y-6">
      <FilAdministration pages={[{ libelle: "Paramètres commerciaux" }]} />
      <div>
        <h1 id="titre" className="flex items-center gap-3 text-3xl">
          <SlidersHorizontal aria-hidden="true" className="size-7" />
          Paramètres commerciaux
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Les étapes du pipeline de chaque entité et leur probabilité, qui pondère le montant estimé
          ; les origines des prospects et les motifs de perte. Chaque changement est journalisé.
        </p>
      </div>
      <Retours message={message} erreur={erreur} />

      <div className="grid gap-6 xl:grid-cols-3">
        {entites.map((entite) => {
          const e = etapesDe(etapes, entite);
          return (
            <Card key={entite}>
              <CardHeader>
                <CardTitle>
                  <h2>Étapes · {ENTITES_UI[entite].libelle}</h2>
                </CardTitle>
                <CardDescription>
                  « Signée » compte à 100 %, « perdue » à 0 %. Les probabilités croissent d&apos;une
                  étape à l&apos;autre.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form
                  action={enregistrerEtapesAction}
                  className="space-y-3"
                  aria-label={`Étapes du pipeline : ${ENTITES_UI[entite].libelle}`}
                >
                  <input type="hidden" name="entite" value={entite} />
                  {STATUTS_OPPORTUNITE.map((statut) => (
                    <div key={statut} className="grid grid-cols-[1fr_5.5rem] items-end gap-2">
                      <div className="space-y-1">
                        <Label htmlFor={`${entite}-${statut}-libelle`}>
                          Étape « {e[statut].libelle} »
                        </Label>
                        <Input
                          id={`${entite}-${statut}-libelle`}
                          name={`libelle_${statut}`}
                          defaultValue={e[statut].libelle}
                          maxLength={60}
                          required
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor={`${entite}-${statut}-probabilite`}>Probabilité %</Label>
                        {STATUTS_PROBABILITE_LIBRE.includes(statut) ? (
                          <Input
                            id={`${entite}-${statut}-probabilite`}
                            name={`probabilite_${statut}`}
                            type="number"
                            min={0}
                            max={100}
                            defaultValue={e[statut].probabilite}
                            required
                          />
                        ) : (
                          <Input
                            id={`${entite}-${statut}-probabilite`}
                            value={e[statut].probabilite}
                            readOnly
                            disabled
                          />
                        )}
                      </div>
                    </div>
                  ))}
                  <Button type="submit" variant="outline">
                    Enregistrer les étapes
                  </Button>
                </form>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Liste
          id="origine"
          titre="Origines des prospects"
          description="D'où vient un prospect (recommandation, site, salon…)."
          lignes={origines}
          action={enregistrerOrigineAction}
        />
        <Liste
          id="motif"
          titre="Motifs de perte"
          description="Pourquoi une opportunité est perdue ou une offre refusée."
          lignes={motifs}
          action={enregistrerMotifAction}
        />
      </div>
    </section>
  );
}
