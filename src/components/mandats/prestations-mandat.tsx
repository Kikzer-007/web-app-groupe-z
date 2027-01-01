import { Pencil, Plus, Trash2 } from "lucide-react";
import {
  ajouterPrestation,
  modifierPrestation,
  retirerPrestation,
} from "@/app/(app)/mandats/[id]/actions";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Confirmation } from "@/components/ui/confirmation";
import { Fenetre } from "@/components/ui/fenetre";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { LIBELLES_PERIODICITE, LIBELLES_REALISE_PAR } from "@/lib/mandats/regles";
import type { FicheMandat } from "@/lib/mandats/service";

type LignePrestation = FicheMandat["prestations"][number];

/** Réalisée par, fréquence et remarque : communs à l'ajout et à la modification. */
function ChampsPrestation({ prefixe, ligne }: { prefixe: string; ligne?: LignePrestation }) {
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor={`${prefixe}-realise-par`}>Réalisée par</Label>
          <NativeSelect
            id={`${prefixe}-realise-par`}
            name="realisePar"
            defaultValue={ligne?.realisePar ?? "nous"}
            className="w-full"
          >
            {Object.entries(LIBELLES_REALISE_PAR).map(([code, libelle]) => (
              <NativeSelectOption key={code} value={code}>
                {libelle}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${prefixe}-frequence`}>Fréquence</Label>
          <NativeSelect
            id={`${prefixe}-frequence`}
            name="frequence"
            defaultValue={ligne?.frequence ?? ""}
            className="w-full"
          >
            <NativeSelectOption value="">Non précisée</NativeSelectOption>
            {Object.entries(LIBELLES_PERIODICITE).map(([code, libelle]) => (
              <NativeSelectOption key={code} value={code}>
                {libelle}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${prefixe}-remarque`}>Remarque (facultatif)</Label>
        <Input
          id={`${prefixe}-remarque`}
          name="remarque"
          defaultValue={ligne?.remarque ?? ""}
          maxLength={500}
          placeholder="ex. pièces reçues par e-mail chaque mois"
        />
      </div>
    </>
  );
}

/**
 * Onglet Prestations de la fiche mandat (refonte UX, MAN-35 à 41) : lignes en
 * lecture ; chaque ligne se modifie dans une fenêtre (crayon) et se retire après
 * confirmation ; « Ajouter une prestation » ouvre une fenêtre.
 */
export function PrestationsMandat({
  mandat,
  peutModifier,
  catalogue,
}: {
  mandat: FicheMandat;
  peutModifier: boolean;
  catalogue: readonly { id: string; libelle: string }[];
}) {
  const presentes = new Set(mandat.prestations.map((p) => p.prestationId));
  const ajoutables = catalogue.filter((p) => !presentes.has(p.id));
  const cacheMandat = <input type="hidden" name="mandatId" value={mandat.id} />;
  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <CardTitle>Prestations</CardTitle>
          <CardDescription>
            Ce que couvre le mandat et qui le fait : nous, le client ou un tiers.
          </CardDescription>
        </div>
        {peutModifier && ajoutables.length > 0 ? (
          <Fenetre
            declencheur={{ libelle: "Ajouter une prestation", icone: <Plus aria-hidden="true" /> }}
            titre="Ajouter une prestation"
            description="Choisissez la prestation et qui la réalise."
            action={ajouterPrestation}
            cache={cacheMandat}
            libelleValider="Ajouter la prestation"
            libelleEnCours="Ajout…"
          >
            <div className="space-y-1.5">
              <Label htmlFor="nouvelle-prestation">Prestation</Label>
              <NativeSelect
                id="nouvelle-prestation"
                name="prestationId"
                className="w-full"
                defaultValue=""
                required
              >
                <NativeSelectOption value="" disabled>
                  Choisir…
                </NativeSelectOption>
                {ajoutables.map((p) => (
                  <NativeSelectOption key={p.id} value={p.id}>
                    {p.libelle}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
            <ChampsPrestation prefixe="nouvelle" />
          </Fenetre>
        ) : peutModifier && catalogue.length > 0 ? (
          <p className="text-muted-foreground max-w-56 text-xs">
            Toutes les prestations du catalogue sont déjà dans ce mandat.
          </p>
        ) : null}
      </CardHeader>
      <CardContent>
        {mandat.prestations.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            Aucune prestation.
            {peutModifier ? " Ajoutez celles que couvre le mandat." : null}
          </p>
        ) : (
          <Table aria-label="Prestations du mandat" className="[&_td]:whitespace-normal">
            <TableHeader>
              <TableRow>
                <TableHead>Prestation</TableHead>
                <TableHead>Réalisée par</TableHead>
                <TableHead>Fréquence</TableHead>
                <TableHead>Remarque</TableHead>
                {peutModifier ? (
                  <TableHead className="w-24">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                ) : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {mandat.prestations.map((p) => (
                <TableRow key={p.id}>
                  <TableCell className="font-medium [overflow-wrap:anywhere]">
                    {p.prestation.libelle}
                  </TableCell>
                  <TableCell>{LIBELLES_REALISE_PAR[p.realisePar]}</TableCell>
                  <TableCell>{p.frequence ? LIBELLES_PERIODICITE[p.frequence] : "—"}</TableCell>
                  <TableCell className="text-muted-foreground max-w-xs [overflow-wrap:anywhere]">
                    {p.remarque ?? "—"}
                  </TableCell>
                  {peutModifier ? (
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        <Fenetre
                          declencheur={{
                            libelle: `Modifier ${p.prestation.libelle}`,
                            icone: <Pencil aria-hidden="true" />,
                            variante: "ghost",
                            iconeSeule: true,
                          }}
                          titre={`Modifier « ${p.prestation.libelle} »`}
                          action={modifierPrestation}
                          cache={
                            <>
                              {cacheMandat}
                              <input type="hidden" name="prestationId" value={p.prestationId} />
                            </>
                          }
                          libelleValider="Enregistrer"
                          libelleEnCours="Enregistrement…"
                        >
                          <ChampsPrestation prefixe={`p-${p.id}`} ligne={p} />
                        </Fenetre>
                        <Confirmation
                          declencheur={{
                            libelle: `Retirer ${p.prestation.libelle}`,
                            icone: <Trash2 aria-hidden="true" />,
                            variante: "ghost",
                            iconeSeule: true,
                          }}
                          titre={`Retirer « ${p.prestation.libelle} » ?`}
                          message="La prestation ne fera plus partie du mandat. Le retrait reste visible dans l'historique ; vous pourrez la rajouter."
                          action={retirerPrestation}
                          cache={
                            <>
                              {cacheMandat}
                              <input type="hidden" name="id" value={p.id} />
                            </>
                          }
                          libelleConfirmer="Retirer la prestation"
                          libelleEnCours="Retrait…"
                        />
                      </div>
                    </TableCell>
                  ) : null}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
