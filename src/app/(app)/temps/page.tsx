import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Timer } from "lucide-react";
import { lireRetours, Retours } from "@/components/administration/retours";
import { OngletsTemps } from "@/components/temps/onglets-temps";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { EnTeteModule } from "@/components/ui/module";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { exiger } from "@/lib/authz";
import { aujourdhuiUtc } from "@/lib/taches/regles";
import {
  celluleEnHeures,
  cleJour,
  heuresMinutes,
  jourOuvert,
  joursDeSemaine,
  libelleJour,
  libelleSemaine,
  LIBELLES_STATUT_TEMPS,
  schemaSemaine,
  semaineDecalee,
  semaineIso,
} from "@/lib/temps/regles";
import {
  chargerChoixLignes,
  chargerSemaine,
  ligneClient,
  lignesDeLaSemaine,
  lire,
} from "@/lib/temps/service";
import { cn } from "@/lib/utils";
import { enregistrerSemaineAction, retirerSoumissionAction } from "./actions";

export const metadata: Metadata = { title: "Ma semaine" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const tous = (v: string | string[] | undefined) => (Array.isArray(v) ? v : v ? [v] : []);

/**
 * Ma semaine (FMS lot 2, étape 2.5, écran 6) : grille de la semaine, lignes =
 * client, mandat, tâche ou activité interne, colonnes = jours ; saisie au quart
 * d'heure, reprise des lignes de la semaine précédente, soumission.
 */
export default async function PageMaSemaine({ searchParams }: Props) {
  const { utilisateur } = await exiger("temps.saisir", "/temps");
  const params = await searchParams;
  const { message, erreur } = lireRetours(params);
  const aujourdhui = aujourdhuiUtc();
  const semaine = schemaSemaine.catch(semaineIso(aujourdhui)).parse(params.semaine);
  const jours = joursDeSemaine(semaine);
  const ajouts = tous(params.ajout);
  const numeroClient = typeof params.client === "string" ? params.client.trim() : "";

  const donnees = await lire(utilisateur, async (tx) => {
    const supplementaires = [...ajouts];
    let clientIntrouvable = false;
    if (numeroClient) {
      const cle = await ligneClient(tx, numeroClient, params.facturable !== "0");
      if (cle) supplementaires.push(cle);
      else clientIntrouvable = true;
    }
    if (params.reprendre === "1") {
      supplementaires.push(
        ...(await lignesDeLaSemaine(tx, utilisateur.id, semaineDecalee(semaine, -1))),
      );
    }
    const lignes = await chargerSemaine(tx, utilisateur.id, semaine, supplementaires);
    const choix = await chargerChoixLignes(tx, utilisateur.id);
    return { lignes, choix, clientIntrouvable };
  });
  const { lignes, choix } = donnees;
  const clesAffichees = new Set(lignes.map((l) => l.cle));
  // Lignes ajoutées sans heures : à garder d'un aller-retour à l'autre.
  const lignesVides = lignes.filter((l) => l.cellules.size === 0).map((l) => l.cle);

  const totalJour = jours.map((j) =>
    lignes.reduce((s, l) => s + (l.cellules.get(cleJour(j))?.minutes ?? 0), 0),
  );
  const totalSemaine = totalJour.reduce((a, b) => a + b, 0);
  const statuts = new Set(lignes.flatMap((l) => [...l.cellules.values()].map((c) => c.statut)));
  const aSoumettre = statuts.has("brouillon") || statuts.has("refuse");
  const soumise = statuts.has("soumis");
  const refus = lignes.flatMap((l) =>
    [...l.cellules.entries()]
      .filter(([, c]) => c.statut === "refuse" && c.motifRefus)
      .map(([jour, c]) => ({ libelle: l.libelle, jour, motif: c.motifRefus! })),
  );
  const ouverts = jours.map((j) => jourOuvert(j, aujourdhui));

  const lien = (s: string) => `/temps?semaine=${s}` as const;
  const choixMandats = choix.mandats.filter((c) => !clesAffichees.has(c.cle));
  const choixActivites = choix.activites.filter((c) => !clesAffichees.has(c.cle));

  return (
    <section aria-labelledby="titre" className="space-y-6">
      <EnTeteModule
        module="taches"
        icone={<Timer />}
        titre="Ma semaine"
        description="Vos heures au quart d'heure (1,5 = 1 h 30). Enregistrez au fil de la semaine, puis soumettez-la pour validation."
      />
      <OngletsTemps
        actif="semaine"
        verrouillage={utilisateur.permissions.includes("temps.verrouiller")}
      />
      <Retours message={message} erreur={erreur} />
      {donnees.clientIntrouvable ? (
        <p role="alert" className="text-danger text-sm">
          Client {numeroClient} introuvable ou hors de votre périmètre.
        </p>
      ) : null}

      <nav aria-label="Semaines" className="flex flex-wrap items-center gap-2">
        <Link
          href={lien(semaineDecalee(semaine, -1))}
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          <ChevronLeft aria-hidden="true" />
          Semaine précédente
        </Link>
        <p className="px-2 font-medium" aria-live="polite">
          {libelleSemaine(semaine)}
        </p>
        <Link
          href={lien(semaineDecalee(semaine, 1))}
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          Semaine suivante
          <ChevronRight aria-hidden="true" />
        </Link>
        {semaine !== semaineIso(aujourdhui) ? (
          <Link
            href={lien(semaineIso(aujourdhui))}
            className={buttonVariants({ variant: "ghost", size: "sm" })}
          >
            Cette semaine
          </Link>
        ) : null}
      </nav>

      {refus.length ? (
        <Card className="border-danger/40">
          <CardHeader>
            <CardTitle className="text-base">Heures refusées, à corriger</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-1 text-sm">
              {refus.map((r) => (
                <li key={`${r.libelle}-${r.jour}`}>
                  {r.libelle}, {libelleJour(new Date(`${r.jour}T00:00:00Z`))} : {r.motif}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}

      <form action={enregistrerSemaineAction} className="space-y-4">
        <input type="hidden" name="semaine" value={semaine} />
        {lignesVides.map((cle) => (
          <input key={cle} type="hidden" name="ajout" value={cle} />
        ))}
        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full min-w-[56rem] text-sm">
            <caption className="sr-only">Heures de la {libelleSemaine(semaine)}</caption>
            <thead className="bg-muted/50">
              <tr>
                <th scope="col" className="px-3 py-2 text-left font-medium">
                  Client, mandat ou activité
                </th>
                {jours.map((j, i) => (
                  <th
                    key={cleJour(j)}
                    scope="col"
                    className={cn(
                      "w-20 px-1 py-2 text-center font-medium",
                      i >= 5 && "text-muted-foreground",
                    )}
                  >
                    {libelleJour(j)}
                  </th>
                ))}
                <th scope="col" className="w-20 px-3 py-2 text-right font-medium">
                  Total
                </th>
              </tr>
            </thead>
            <tbody>
              {lignes.length === 0 ? (
                <tr>
                  <td colSpan={9} className="text-muted-foreground px-3 py-6 text-center">
                    Aucune ligne cette semaine. Ajoutez un mandat, un client ou une activité
                    ci-dessous, ou reprenez les lignes de la semaine précédente.
                  </td>
                </tr>
              ) : null}
              {lignes.map((l) => {
                const total = [...l.cellules.values()].reduce((s, c) => s + c.minutes, 0);
                return (
                  <tr key={l.cle} className="border-t">
                    <th scope="row" className="px-3 py-2 text-left align-top font-normal">
                      <span className="font-medium">{l.libelle}</span>
                      <span className="text-muted-foreground block text-xs">{l.details}</span>
                    </th>
                    {jours.map((j, i) => {
                      const cellule = l.cellules.get(cleJour(j));
                      const modifiable =
                        ouverts[i] &&
                        (!cellule || cellule.statut === "brouillon" || cellule.statut === "refuse");
                      const nomJour = `${l.libelle}, ${libelleJour(j)}`;
                      return (
                        <td key={cleJour(j)} className="px-1 py-1.5 text-center align-top">
                          {modifiable ? (
                            <Input
                              name={`h|${l.cle}|${cleJour(j)}`}
                              defaultValue={celluleEnHeures(cellule?.minutes ?? 0)}
                              inputMode="decimal"
                              aria-label={`Heures : ${nomJour}`}
                              aria-invalid={cellule?.statut === "refuse" ? true : undefined}
                              className="h-8 text-center tabular-nums"
                            />
                          ) : (
                            <span
                              className="inline-block py-1.5 tabular-nums"
                              title={
                                cellule
                                  ? LIBELLES_STATUT_TEMPS[
                                      cellule.statut as keyof typeof LIBELLES_STATUT_TEMPS
                                    ]
                                  : "Jour fermé à la saisie"
                              }
                            >
                              {cellule ? celluleEnHeures(cellule.minutes) : "—"}
                              {cellule ? (
                                <span className="sr-only">
                                  {" "}
                                  (
                                  {
                                    LIBELLES_STATUT_TEMPS[
                                      cellule.statut as keyof typeof LIBELLES_STATUT_TEMPS
                                    ]
                                  }
                                  )
                                </span>
                              ) : null}
                            </span>
                          )}
                        </td>
                      );
                    })}
                    <td className="px-3 py-2 text-right align-top tabular-nums">
                      {heuresMinutes(total)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot className="bg-muted/30 border-t font-medium">
              <tr>
                <th scope="row" className="px-3 py-2 text-left">
                  Total enregistré
                </th>
                {totalJour.map((t, i) => (
                  <td key={i} className="px-1 py-2 text-center tabular-nums">
                    {t ? heuresMinutes(t) : ""}
                  </td>
                ))}
                <td className="px-3 py-2 text-right tabular-nums">{heuresMinutes(totalSemaine)}</td>
              </tr>
            </tfoot>
          </table>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" name="intention" value="enregistrer" disabled={!lignes.length}>
            Enregistrer
          </Button>
          <Button
            type="submit"
            name="intention"
            value="soumettre"
            variant="outline"
            disabled={!lignes.length || (!aSoumettre && !lignesVides.length && soumise)}
          >
            Enregistrer et soumettre la semaine
          </Button>
          {soumise ? <Badge variant="secondary">Semaine soumise</Badge> : null}
          {statuts.has("valide") ? <Badge variant="outline">Heures validées</Badge> : null}
          <p className="text-muted-foreground text-xs">
            Saisie ouverte jusqu&apos;à la fin de la semaine en cours ; le mois précédent reste
            ouvert jusqu&apos;au 5.
          </p>
        </div>
      </form>

      {soumise ? (
        <form action={retirerSoumissionAction}>
          <input type="hidden" name="semaine" value={semaine} />
          <Button type="submit" variant="ghost" size="sm">
            Retirer la soumission pour corriger
          </Button>
        </form>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Ajouter une ligne</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-6 md:grid-cols-3">
          <form method="get" className="space-y-2">
            <input type="hidden" name="semaine" value={semaine} />
            {lignesVides.map((cle) => (
              <input key={cle} type="hidden" name="ajout" value={cle} />
            ))}
            <Label htmlFor="ajout-mandat">Un de mes mandats</Label>
            <NativeSelect id="ajout-mandat" name="ajout" className="w-full" required>
              <NativeSelectOption value="">Choisir…</NativeSelectOption>
              {choixMandats.map((c) => (
                <NativeSelectOption key={c.cle} value={c.cle}>
                  {c.libelle}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <Button type="submit" variant="outline" size="sm" disabled={!choixMandats.length}>
              Ajouter le mandat
            </Button>
          </form>
          <form method="get" className="space-y-2">
            <input type="hidden" name="semaine" value={semaine} />
            {lignesVides.map((cle) => (
              <input key={cle} type="hidden" name="ajout" value={cle} />
            ))}
            <Label htmlFor="ajout-client">Un client sans mandat (numéro)</Label>
            <Input id="ajout-client" name="client" placeholder="Z-000001" required />
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="facturable" value="0" />
              Non facturable
            </label>
            <Button type="submit" variant="outline" size="sm">
              Ajouter le client
            </Button>
          </form>
          <form method="get" className="space-y-2">
            <input type="hidden" name="semaine" value={semaine} />
            {lignesVides.map((cle) => (
              <input key={cle} type="hidden" name="ajout" value={cle} />
            ))}
            <Label htmlFor="ajout-activite">Une activité interne</Label>
            <NativeSelect id="ajout-activite" name="ajout" className="w-full" required>
              <NativeSelectOption value="">Choisir…</NativeSelectOption>
              {choixActivites.map((c) => (
                <NativeSelectOption key={c.cle} value={c.cle}>
                  {c.libelle}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <Button type="submit" variant="outline" size="sm" disabled={!choixActivites.length}>
              Ajouter l&apos;activité
            </Button>
          </form>
        </CardContent>
        <CardContent>
          <Link
            href={`/temps?semaine=${semaine}&reprendre=1`}
            className={buttonVariants({ variant: "ghost", size: "sm" })}
          >
            Reprendre les lignes de la semaine précédente
          </Link>
        </CardContent>
      </Card>
    </section>
  );
}
