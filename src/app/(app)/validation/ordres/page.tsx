import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { TableauOrdres } from "@/components/validation/tableau-ordres";
import { exiger } from "@/lib/authz";
import {
  LIBELLES_STATUT_ORDRE,
  LIBELLES_SYSTEME_ORDRE,
  schemaFiltresOrdres,
  STATUTS_ORDRE,
} from "@/lib/validation/regles";
import { chargerOrdres } from "@/lib/validation/service";

export const metadata: Metadata = { title: "Ordres externes" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/**
 * Ordres externes (`sync.lire`) : ce que la synchronisation doit écrire dans
 * les systèmes maîtres, avec la réponse reçue. Rejoindra l'écran des
 * synchronisations à la reprise de la phase 2.
 */
export default async function PageOrdres({ searchParams }: Props) {
  const { db, utilisateur } = await exiger("sync.lire", "/validation/ordres");
  const filtres = schemaFiltresOrdres.parse(
    Object.fromEntries(
      Object.entries(await searchParams).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]),
    ),
  );
  const ordres = await chargerOrdres(db, { ...filtres, limite: 200 });
  const peutAdministrer = utilisateur.permissions.includes("utilisateur.gerer");
  const peutValider = utilisateur.permissions.includes("validation.traiter");
  return (
    <section aria-labelledby="titre" className="space-y-6">
      <nav aria-label="Fil d'Ariane" className="text-muted-foreground text-sm">
        {peutAdministrer ? (
          <>
            <Link href="/administration" className="hover:underline">
              Administration
            </Link>
            <span aria-hidden="true"> / </span>
          </>
        ) : peutValider ? (
          <>
            <Link href="/validation" className="hover:underline">
              File de validation
            </Link>
            <span aria-hidden="true"> / </span>
          </>
        ) : null}
        <span aria-current="page">Ordres externes</span>
      </nav>
      <div>
        <h1 id="titre" className="text-2xl font-semibold">
          Ordres externes
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Écritures validées dans la web-app et destinées aux systèmes maîtres (Abacus, Zammad). Le
          script Windmill les lit par l&apos;API d&apos;intégration, les exécute puis enregistre la
          réponse ; un échec ramène l&apos;élément dans la file de validation.
        </p>
      </div>
      <form
        method="get"
        action="/validation/ordres"
        aria-label="Filtres des ordres"
        className="flex flex-wrap items-end gap-2"
      >
        <div className="space-y-1">
          <Label htmlFor="filtre-statut">Statut</Label>
          <NativeSelect id="filtre-statut" name="statut" defaultValue={filtres.statut ?? ""}>
            <NativeSelectOption value="">Tous</NativeSelectOption>
            {STATUTS_ORDRE.map((s) => (
              <NativeSelectOption key={s} value={s}>
                {LIBELLES_STATUT_ORDRE[s]}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <div className="space-y-1">
          <Label htmlFor="filtre-systeme">Système</Label>
          <NativeSelect id="filtre-systeme" name="systeme" defaultValue={filtres.systeme ?? ""}>
            <NativeSelectOption value="">Tous</NativeSelectOption>
            {(["abacus", "zammad"] as const).map((s) => (
              <NativeSelectOption key={s} value={s}>
                {LIBELLES_SYSTEME_ORDRE[s]}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <Button type="submit" variant="outline">
          Filtrer
        </Button>
      </form>
      <TableauOrdres ordres={ordres} />
    </section>
  );
}
