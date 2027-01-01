import type { Metadata } from "next";
import Link from "next/link";
import { lireRetours, Retours } from "@/components/administration/retours";
import { OngletsMandats } from "@/components/mandats/onglets-mandats";
import { Badge } from "@/components/ui/badge";
import { BoutonEnvoi } from "@/components/ui/bouton-envoi";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import type { EntiteCode, Periodicite, UnitePrestation } from "@/generated/prisma/enums";
import { ENTITES_UI, ORDRE_ENTITES } from "@/lib/auth/libelles";
import { exiger, requireUser } from "@/lib/authz";
import { SERVICES_PAR_ENTITE } from "@/lib/clients/referentiels";
import { LIBELLES_PERIODICITE } from "@/lib/mandats/regles";
import { formaterChf, LIBELLES_UNITE } from "@/lib/referentiels/schemas";
import { enregistrerCorrespondance, enregistrerPrestation } from "./actions";

export const metadata: Metadata = { title: "Prestations" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

type Prestation = {
  id: string;
  code: string;
  libelle: string;
  unite: UnitePrestation;
  tarifHoraireVente: { toString(): string } | null;
  ordre: number;
  actif: boolean;
  famille: string | null;
  description: string | null;
  periodicite: Periodicite | null;
};

const SANS_FAMILLE = "Sans famille";

/**
 * Catalogue des prestations (FMS lot 1, menu Mandats → Prestations) : lu par
 * les fiduciaires (`mandat.consulter`) et le référentiel ; modifié avec
 * `referentiel.gerer` (direction, administrateur). Commun aux trois entités.
 * La correspondance des anciens services (L1-5) sert à la reprise des mandats.
 */
export default async function PagePrestations({ searchParams }: Props) {
  const connecte = await requireUser();
  const peutGerer = connecte.permissions.includes("referentiel.gerer");
  const { db } = await exiger(
    peutGerer ? "referentiel.gerer" : "mandat.consulter",
    "/mandats/prestations",
  );
  const parametres = await searchParams;
  const { message, erreur } = lireRetours(parametres);
  const demandee = typeof parametres["entite"] === "string" ? parametres["entite"] : "";
  const entite: EntiteCode = (ORDRE_ENTITES as readonly string[]).includes(demandee)
    ? (demandee as EntiteCode)
    : "fiduciaire";

  const [prestations, correspondances] = await Promise.all([
    db.prestation.findMany({
      where: { entite: { code: entite } },
      orderBy: [{ famille: "asc" }, { ordre: "asc" }, { libelle: "asc" }],
      select: {
        id: true,
        code: true,
        libelle: true,
        unite: true,
        tarifHoraireVente: true,
        ordre: true,
        actif: true,
        famille: true,
        description: true,
        periodicite: true,
      },
    }),
    db.correspondanceService.findMany({
      where: { entite: { code: entite } },
      select: { service: true, prestationId: true },
    }),
  ]);
  const familles = [...new Set(prestations.map((p) => p.famille).filter((f) => f !== null))];
  const groupes = new Map<string, Prestation[]>();
  for (const p of prestations) {
    const cle = p.famille ?? SANS_FAMILLE;
    groupes.set(cle, [...(groupes.get(cle) ?? []), p]);
  }
  const services = SERVICES_PAR_ENTITE[entite];

  return (
    <section aria-labelledby="titre" className="space-y-6">
      <div>
        <h1 id="titre" className="text-2xl font-semibold">
          Mandats
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Catalogue des prestations vendues par chaque entité.{" "}
          {peutGerer
            ? "Une prestation ne se supprime pas : désactivée, elle reste sur les mandats qui l'utilisent."
            : "La direction tient ce catalogue."}
        </p>
      </div>
      <OngletsMandats courant="prestations" />
      <Retours message={message} erreur={erreur} />

      <nav aria-label="Entité du catalogue" className="flex flex-wrap gap-2">
        {ORDRE_ENTITES.map((e) => (
          <Link
            key={e}
            href={`/mandats/prestations?entite=${e}`}
            aria-current={e === entite ? "page" : undefined}
            className={
              e === entite
                ? "bg-action text-action-foreground rounded-full px-3 py-1 text-sm font-medium"
                : "border-border hover:bg-muted rounded-full border px-3 py-1 text-sm"
            }
          >
            {ENTITES_UI[e].libelle}
          </Link>
        ))}
      </nav>

      <Card id="catalogue">
        <CardHeader>
          <CardTitle>Prestations · {ENTITES_UI[entite].libelle}</CardTitle>
          <CardDescription>
            Regroupées par famille. Le tarif est le tarif horaire de vente par défaut.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {prestations.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              Aucune prestation pour l&apos;instant.
              {peutGerer
                ? " Ajoutez la première avec « Nouvelle prestation » ci-dessous."
                : " La direction complète ce catalogue."}
            </p>
          ) : (
            [...groupes].map(([famille, lignes]) => (
              <div key={famille} className="space-y-1">
                <h2 className="text-sm font-semibold">{famille}</h2>
                <ul aria-label={`Prestations : ${famille}`}>
                  {lignes.map((p) => (
                    <li key={p.id} className="border-border border-b py-3 last:border-b-0">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="min-w-0 font-medium [overflow-wrap:anywhere]">
                          {p.libelle}
                        </span>
                        {p.actif ? null : <Badge variant="destructive">Désactivée</Badge>}
                        <span className="text-muted-foreground text-sm">
                          {LIBELLES_UNITE[p.unite]} · {formaterChf(p.tarifHoraireVente)}
                          {p.periodicite ? ` · ${LIBELLES_PERIODICITE[p.periodicite]}` : ""} ·{" "}
                          {p.code}
                        </span>
                      </div>
                      {p.description ? (
                        <p className="text-muted-foreground mt-1 text-sm [overflow-wrap:anywhere]">
                          {p.description}
                        </p>
                      ) : null}
                      {peutGerer ? (
                        <details className="mt-2">
                          <summary className="text-primary cursor-pointer text-sm hover:underline">
                            Modifier<span className="sr-only"> {p.libelle}</span>
                          </summary>
                          <div className="mt-3">
                            <FormPrestation entite={entite} familles={familles} prestation={p} />
                          </div>
                        </details>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </div>
            ))
          )}
          {peutGerer ? (
            <details className="border-border rounded-lg border p-3">
              <summary className="cursor-pointer text-sm font-medium">Nouvelle prestation</summary>
              <div className="mt-3">
                <FormPrestation entite={entite} familles={familles} />
              </div>
            </details>
          ) : null}
        </CardContent>
      </Card>

      <Card id="correspondance">
        <CardHeader>
          <CardTitle>Correspondance des anciens services</CardTitle>
          <CardDescription>
            Pour la reprise des mandats : chaque service de la fiche client (texte) devient les
            prestations cochées. Un service sans prestation n&apos;est pas repris et figure dans le
            rapport.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ul aria-label="Correspondance des services" className="space-y-4">
            {services.map((s) => {
              const cochees = new Set(
                correspondances.filter((c) => c.service === s.code).map((c) => c.prestationId),
              );
              const choix = prestations.filter((p) => p.actif || cochees.has(p.id));
              return (
                <li key={s.code} className="border-border rounded-lg border p-3">
                  {peutGerer ? (
                    <form action={enregistrerCorrespondance} className="space-y-3">
                      <input type="hidden" name="entite" value={entite} />
                      <input type="hidden" name="service" value={s.code} />
                      <fieldset className="space-y-2">
                        <legend className="text-sm font-medium">{s.libelle}</legend>
                        {choix.length === 0 ? (
                          <p className="text-muted-foreground text-sm">
                            Aucune prestation active : activez-en une dans le catalogue ci-dessus.
                          </p>
                        ) : (
                          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                            {choix.map((p) => (
                              <div key={p.id} className="flex min-w-0 items-start gap-2">
                                <Checkbox
                                  id={`corr-${s.code}-${p.id}`}
                                  name="prestationIds"
                                  value={p.id}
                                  defaultChecked={cochees.has(p.id)}
                                />
                                <Label
                                  htmlFor={`corr-${s.code}-${p.id}`}
                                  className="min-w-0 font-normal [overflow-wrap:anywhere]"
                                >
                                  {p.libelle}
                                </Label>
                              </div>
                            ))}
                          </div>
                        )}
                      </fieldset>
                      <BoutonEnvoi size="sm" variant="outline">
                        Enregistrer
                        <span className="sr-only"> la correspondance de {s.libelle}</span>
                      </BoutonEnvoi>
                    </form>
                  ) : (
                    <p className="text-sm">
                      <span className="font-medium">{s.libelle}</span> :{" "}
                      {cochees.size === 0
                        ? "non repris"
                        : prestations
                            .filter((p) => cochees.has(p.id))
                            .map((p) => p.libelle)
                            .join(", ")}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        </CardContent>
      </Card>
    </section>
  );
}

function FormPrestation({
  entite,
  familles,
  prestation,
}: {
  entite: EntiteCode;
  familles: string[];
  prestation?: Prestation;
}) {
  const p = prestation ? `prestation-${prestation.id}` : "prestation-nouvelle";
  return (
    <form action={enregistrerPrestation} className="grid items-start gap-3 sm:grid-cols-4">
      {prestation ? <input type="hidden" name="id" value={prestation.id} /> : null}
      <input type="hidden" name="entite" value={entite} />
      <div className="space-y-1.5">
        <Label htmlFor={`${p}-code`}>Code</Label>
        <Input
          id={`${p}-code`}
          name="code"
          defaultValue={prestation?.code}
          readOnly={Boolean(prestation)}
          required
          pattern="[a-z][a-z0-9_]{1,39}"
          maxLength={40}
          title="Minuscules, chiffres et « _ », 2 à 40 caractères, en commençant par une lettre."
          aria-describedby={`${p}-code-aide`}
        />
        <p id={`${p}-code-aide`} className="text-muted-foreground text-xs">
          {prestation ? "Ne change plus." : "Minuscules et « _ » ; ne change plus."}
        </p>
      </div>
      <div className="space-y-1.5 sm:col-span-2">
        <Label htmlFor={`${p}-libelle`}>Libellé</Label>
        <Input
          id={`${p}-libelle`}
          name="libelle"
          defaultValue={prestation?.libelle}
          required
          minLength={2}
          maxLength={120}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${p}-famille`}>Famille</Label>
        <Input
          id={`${p}-famille`}
          name="famille"
          defaultValue={prestation?.famille ?? ""}
          maxLength={60}
          list={`${p}-familles`}
        />
        <datalist id={`${p}-familles`}>
          {familles.map((f) => (
            <option key={f} value={f} />
          ))}
        </datalist>
      </div>
      <div className="space-y-1.5 sm:col-span-4">
        <Label htmlFor={`${p}-description`}>Description</Label>
        <textarea
          id={`${p}-description`}
          name="description"
          defaultValue={prestation?.description ?? ""}
          maxLength={1000}
          rows={2}
          className="border-input bg-background w-full rounded-md border px-3 py-2 text-sm"
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${p}-periodicite`}>Périodicité</Label>
        <NativeSelect
          id={`${p}-periodicite`}
          name="periodicite"
          defaultValue={prestation?.periodicite ?? ""}
          className="w-full"
        >
          <NativeSelectOption value="">Ponctuelle ou variable</NativeSelectOption>
          {Object.entries(LIBELLES_PERIODICITE).map(([code, libelle]) => (
            <NativeSelectOption key={code} value={code}>
              {libelle}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${p}-unite`}>Unité</Label>
        <NativeSelect
          id={`${p}-unite`}
          name="unite"
          defaultValue={prestation?.unite ?? "heure"}
          className="w-full"
        >
          {Object.entries(LIBELLES_UNITE).map(([code, libelle]) => (
            <NativeSelectOption key={code} value={code}>
              {libelle}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${p}-tarif`}>Tarif horaire de vente (CHF)</Label>
        <Input
          id={`${p}-tarif`}
          name="tarifHoraireVente"
          inputMode="decimal"
          pattern="[0-9'’ ]{1,9}([.,][0-9]{1,2})?"
          title="Tarif en CHF, par exemple 140 ou 142.50."
          placeholder="ex. 140"
          aria-describedby={`${p}-tarif-aide`}
          defaultValue={prestation?.tarifHoraireVente?.toString() ?? ""}
        />
        <p id={`${p}-tarif-aide`} className="text-muted-foreground text-xs">
          Facultatif ; jusqu&apos;à 999&apos;999.99.
        </p>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${p}-ordre`}>Ordre</Label>
        <Input
          id={`${p}-ordre`}
          name="ordre"
          type="number"
          min={0}
          max={9999}
          step={1}
          defaultValue={prestation?.ordre ?? 0}
        />
      </div>
      <div className="flex items-center gap-2 self-end pb-2">
        <Checkbox id={`${p}-actif`} name="actif" defaultChecked={prestation?.actif ?? true} />
        <Label htmlFor={`${p}-actif`}>Active</Label>
      </div>
      <div className="sm:col-span-4">
        <BoutonEnvoi size="sm">
          {prestation ? "Enregistrer la prestation" : "Ajouter la prestation"}
        </BoutonEnvoi>
      </div>
    </form>
  );
}
