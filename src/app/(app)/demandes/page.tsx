import type { Metadata } from "next";
import Link from "next/link";
import { Inbox } from "lucide-react";
import { lireRetours, Retours } from "@/components/administration/retours";
import { ListeDemandes } from "@/components/demandes/liste-demandes";
import { SaisieDemande } from "@/components/demandes/saisie-demande";
import { Button } from "@/components/ui/button";
import { Exporter } from "@/components/ui/exporter";
import { Label } from "@/components/ui/label";
import { couleursModule, EnTeteModule } from "@/components/ui/module";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { exiger } from "@/lib/authz";
import { transactionPour } from "@/lib/db";
import {
  ETATS_LISTE,
  LIBELLES_ETAT_LISTE,
  lireFiltresDemandes,
  parametresDemandes,
} from "@/lib/demandes/regles";
import { chargerCategories, chargerDemandes } from "@/lib/demandes/service";
import { ENTITES_UI } from "@/lib/auth/libelles";
import { aujourdhuiUtc } from "@/lib/taches/regles";
import { cn } from "@/lib/utils";
import { creerDemandeAction } from "./actions";

export const metadata: Metadata = { title: "Demandes clients" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const PLAFOND = 200;

/**
 * Demandes clients (FMS lot 5, étape 5.2 ; plan § 6, L5-4) : « Mes
 * demandes » (attribuées à moi) et « Toutes » (ce que la RLS laisse voir :
 * mes clients, et tout pour `demande.consulter_tout`). Les ouvertes par
 * échéance, donc les retards en tête ; saisie en une ligne.
 */
export default async function PageDemandes({ searchParams }: Props) {
  const parametres = await searchParams;
  const { utilisateur } = await exiger("demande.saisir", "/demandes");
  const { message, erreur } = lireRetours(parametres);
  const filtres = lireFiltresDemandes(parametres);
  const aujourdhui = aujourdhuiUtc();
  const [demandes, categories] = await transactionPour(utilisateur.contexte, (tx) =>
    Promise.all([
      chargerDemandes(tx, utilisateur.id, filtres, aujourdhui, PLAFOND),
      chargerCategories(tx, utilisateur, true),
    ]),
  );
  const chemin = `/demandes?${new URLSearchParams(parametresDemandes(filtres)).toString()}`;
  const lien = (r: Parameters<typeof parametresDemandes>[1]) =>
    `/demandes?${new URLSearchParams(parametresDemandes(filtres, r)).toString()}`;
  const onglet = (actif: boolean) =>
    cn(
      "rounded-full px-3 py-1.5 text-sm ring-1 ring-black/10",
      actif ? "bg-[var(--m)] text-white" : "bg-white hover:bg-[var(--mt)]",
    );

  return (
    <section
      aria-labelledby="titre"
      className="mx-auto max-w-7xl space-y-6"
      style={couleursModule("taches")}
    >
      <EnTeteModule
        module="taches"
        icone={<Inbox />}
        titre="Demandes clients"
        description="Ce que les clients nous ont demandé, jusqu'à la réponse. Les retards d'abord ; le travail qui suit devient une tâche liée."
        actions={
          <Exporter
            route="/api/demandes/export"
            parametres={parametresDemandes(filtres)}
            description="Les demandes de la liste affichée. L'export est journalisé."
          />
        }
      />
      <Retours message={message} erreur={erreur} />

      <section
        aria-labelledby="titre-saisie"
        className="rounded-2xl bg-white p-4 ring-1 ring-black/5"
      >
        <h2 id="titre-saisie" className="mb-3 font-medium">
          Nouvelle demande
        </h2>
        {categories.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            Aucune catégorie active : la direction les tient dans « Catégories de demandes ».
          </p>
        ) : (
          <SaisieDemande action={creerDemandeAction} retour={chemin} categories={categories} />
        )}
      </section>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <nav aria-label="Vues des demandes" className="flex flex-wrap gap-2">
          <Link
            href={lien({ vue: "mes" })}
            className={onglet(filtres.vue === "mes")}
            aria-current={filtres.vue === "mes" ? "page" : undefined}
          >
            Mes demandes
          </Link>
          <Link
            href={lien({ vue: "toutes" })}
            className={onglet(filtres.vue === "toutes")}
            aria-current={filtres.vue === "toutes" ? "page" : undefined}
          >
            Toutes
          </Link>
        </nav>
        <form method="get" className="flex flex-wrap items-end gap-3" aria-label="Filtres">
          <input type="hidden" name="vue" value={filtres.vue} />
          <div className="space-y-1.5">
            <Label htmlFor="filtre-etat">État</Label>
            <NativeSelect id="filtre-etat" name="etat" defaultValue={filtres.etat}>
              {ETATS_LISTE.map((e) => (
                <NativeSelectOption key={e} value={e}>
                  {LIBELLES_ETAT_LISTE[e]}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="filtre-categorie">Catégorie</Label>
            <NativeSelect
              id="filtre-categorie"
              name="categorie"
              defaultValue={filtres.categorie ?? ""}
            >
              <NativeSelectOption value="">Toutes</NativeSelectOption>
              {categories.map((c) => (
                <NativeSelectOption key={c.id} value={c.id}>
                  {c.libelle} ({ENTITES_UI[c.entite.code].libelle})
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
          <label className="flex items-center gap-2 pb-2 text-sm">
            <input type="checkbox" name="retard" value="1" defaultChecked={filtres.retard} />
            En retard seulement
          </label>
          <Button type="submit" variant="outline">
            Filtrer
          </Button>
        </form>
      </div>

      {demandes.length === 0 ? (
        <p className="text-muted-foreground rounded-2xl bg-white p-6 text-sm ring-1 ring-black/5">
          {filtres.vue === "mes"
            ? "Aucune demande ne vous est attribuée dans cette liste."
            : "Aucune demande ne correspond."}
        </p>
      ) : (
        <>
          <ListeDemandes
            demandes={demandes}
            aujourdhui={aujourdhui}
            libelle={filtres.vue === "mes" ? "Mes demandes" : "Toutes les demandes"}
          />
          {demandes.length === PLAFOND ? (
            <p className="text-muted-foreground text-sm">
              Les {PLAFOND} premières ; filtrez ou exportez pour le reste.
            </p>
          ) : null}
        </>
      )}
    </section>
  );
}
