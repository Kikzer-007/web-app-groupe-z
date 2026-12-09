import type { Metadata } from "next";
import Link from "next/link";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { DetailElement } from "@/components/validation/detail-element";
import { FormulaireElement } from "@/components/validation/formulaire-element";
import { ListeFile } from "@/components/validation/liste-file";
import { exiger } from "@/lib/authz";
import {
  LIBELLES_ORIGINE_ELEMENT,
  LIBELLES_STATUT_ELEMENT,
  LIBELLES_TYPE_ELEMENT,
  schemaFiltresFile,
  STATUTS_ELEMENT,
  TYPES_ELEMENT,
} from "@/lib/validation/regles";
import { chargerElement, chargerFile } from "@/lib/validation/service";
import { creerElementAction, traiterElementAction } from "./actions";

export const metadata: Metadata = { title: "File de validation" };

const schemaRecherche = schemaFiltresFile.extend({
  message: z.string().max(200).optional(),
  erreur: z.string().max(200).optional(),
});

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/**
 * File de validation des écritures Abacus (phase 3, étape 6) : éléments
 * proposés par les règles ou saisis à la main, détail modifiable, Valider /
 * Modifier / Rejeter. Valider fige un ordre externe que Windmill consommera.
 */
export default async function PageValidation({ searchParams }: Props) {
  const { db, utilisateur } = await exiger("validation.traiter", "/validation");
  const recherche = schemaRecherche.parse(
    Object.fromEntries(
      Object.entries(await searchParams).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]),
    ),
  );
  const filtres = { statut: recherche.statut, type: recherche.type, origine: recherche.origine };
  const requete = new URLSearchParams(
    Object.entries(filtres).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : [])),
  );
  const base = `/validation?${requete.toString()}`;
  const lienDetail = (id: string) => `${base}&element=${id}`;
  const retour = recherche.element ? lienDetail(recherche.element) : base;
  const [elements, detail] = await Promise.all([
    chargerFile(db, filtres),
    recherche.element ? chargerElement(db, recherche.element) : Promise.resolve(null),
  ]);
  const peutLireOrdres = utilisateur.permissions.includes("sync.lire");

  return (
    <section aria-labelledby="titre" className="space-y-6">
      <div>
        <h1 id="titre" className="text-2xl font-semibold">
          File de validation
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Pièces comptables, adresses, débiteurs et valeurs de salaire à écrire dans Abacus. Rien ne
          part sans votre validation : valider fige un ordre que la synchronisation exécute ;
          rejeter n&apos;envoie rien.
          {peutLireOrdres ? (
            <>
              {" "}
              <Link href="/validation/ordres" className="underline">
                Ordres externes
              </Link>
            </>
          ) : null}
        </p>
      </div>
      {recherche.message ? (
        <p
          role="status"
          className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-900"
        >
          {recherche.message}
        </p>
      ) : null}
      {recherche.erreur ? (
        <p
          role="alert"
          className="border-danger/40 bg-danger/10 text-danger rounded-lg border px-3 py-2 text-sm"
        >
          {recherche.erreur}
        </p>
      ) : null}

      <form
        method="get"
        action="/validation"
        aria-label="Filtres de la file"
        className="flex flex-wrap items-end gap-2"
      >
        <div className="space-y-1">
          <Label htmlFor="filtre-statut">Statut</Label>
          <NativeSelect id="filtre-statut" name="statut" defaultValue={filtres.statut}>
            {STATUTS_ELEMENT.map((s) => (
              <NativeSelectOption key={s} value={s}>
                {LIBELLES_STATUT_ELEMENT[s]}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <div className="space-y-1">
          <Label htmlFor="filtre-type">Type</Label>
          <NativeSelect id="filtre-type" name="type" defaultValue={filtres.type ?? ""}>
            <NativeSelectOption value="">Tous</NativeSelectOption>
            {TYPES_ELEMENT.map((t) => (
              <NativeSelectOption key={t} value={t}>
                {LIBELLES_TYPE_ELEMENT[t]}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <div className="space-y-1">
          <Label htmlFor="filtre-origine">Origine</Label>
          <NativeSelect id="filtre-origine" name="origine" defaultValue={filtres.origine ?? ""}>
            <NativeSelectOption value="">Toutes</NativeSelectOption>
            {(["regle", "manuelle"] as const).map((o) => (
              <NativeSelectOption key={o} value={o}>
                {LIBELLES_ORIGINE_ELEMENT[o]}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <Button type="submit" variant="outline">
          Filtrer
        </Button>
      </form>

      <ListeFile
        elements={elements}
        lienDetail={lienDetail}
        vide={
          filtres.statut === "a_traiter"
            ? "Rien à valider."
            : `Aucun élément « ${LIBELLES_STATUT_ELEMENT[filtres.statut].toLowerCase()} ».`
        }
      />

      {detail ? (
        <DetailElement element={detail} retour={retour} action={traiterElementAction} />
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Nouvel élément</CardTitle>
          <CardDescription>
            Saisie manuelle d&apos;une pièce comptable ou d&apos;une valeur de salaire. Les adresses
            et débiteurs se proposent depuis la fiche du client (« Créer dans Abacus »).
          </CardDescription>
        </CardHeader>
        <CardContent>
          <FormulaireElement action={creerElementAction} type={recherche.nouveau} retour={base} />
        </CardContent>
      </Card>
    </section>
  );
}
