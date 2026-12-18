import type { Metadata } from "next";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { exiger } from "@/lib/authz";

export const metadata: Metadata = { title: "Journal d'audit" };

const ACTIONS: readonly [string, string][] = [
  ["connexion", "Connexion"],
  ["deconnexion", "Déconnexion"],
  ["connexion_refusee", "Connexion refusée"],
  ["acces_refuse", "Accès refusé"],
  ["lecture", "Lecture et export"],
  ["creation", "Création"],
  ["modification", "Modification"],
  ["suppression", "Suppression"],
];

/**
 * Journal d'audit : la consultation à l'écran reste prévue hors phase 0
 * (docs/idees.md) ; l'export CSV / Excel arrive avec le FMS lot 2, étape 2.0
 * (permission `audit.exporter`).
 */
export default async function PageJournal() {
  const { utilisateur } = await exiger("audit.lire_tout", "/journal");
  const peutExporter = utilisateur.permissions.includes("audit.exporter");
  const maintenant = new Date();
  const aujourdhui = maintenant.toISOString().slice(0, 10);
  const ilYa30Jours = new Date(maintenant.getTime() - 30 * 86_400_000).toISOString().slice(0, 10);
  return (
    <section aria-labelledby="titre" className="max-w-3xl space-y-6">
      <div>
        <h1 id="titre" className="text-3xl">
          Journal d&apos;audit
        </h1>
        <p className="text-muted-foreground mt-2 text-sm">
          Le journal est alimenté en continu : connexions, refus, lectures, exports et
          modifications. La consultation à l&apos;écran viendra plus tard ; en attendant, exportez
          une période.
        </p>
      </div>
      {peutExporter ? (
        <form
          method="get"
          action="/api/journal/export"
          aria-label="Exporter le journal"
          className="space-y-4 rounded-2xl bg-white p-5 ring-1 ring-black/5"
        >
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="journal-du">Du</Label>
              <Input id="journal-du" name="du" type="date" defaultValue={ilYa30Jours} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="journal-au">Au</Label>
              <Input id="journal-au" name="au" type="date" defaultValue={aujourdhui} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="journal-action">Action</Label>
              <NativeSelect id="journal-action" name="action" defaultValue="">
                <NativeSelectOption value="">Toutes</NativeSelectOption>
                {ACTIONS.map(([valeur, libelle]) => (
                  <NativeSelectOption key={valeur} value={valeur}>
                    {libelle}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" name="format" value="xlsx">
              <Download aria-hidden="true" />
              Exporter en Excel
            </Button>
            <Button type="submit" name="format" value="csv" variant="outline">
              Exporter en CSV
            </Button>
          </div>
          <p className="text-muted-foreground text-xs">
            Métadonnées seulement (qui, quand, quoi, sur quel client) : les valeurs modifiées ne
            sont pas exportées. 5000 lignes au plus, les plus récentes d&apos;abord. L&apos;export
            est lui-même journalisé.
          </p>
        </form>
      ) : (
        <p className="text-muted-foreground text-sm">
          L&apos;export du journal demande la permission « Exporter le journal d&apos;audit ».
        </p>
      )}
    </section>
  );
}
