import type { Metadata } from "next";
import Link from "next/link";
import { Target } from "lucide-react";
import { lireRetours, Retours } from "@/components/administration/retours";
import { FormulaireProspect } from "@/components/prospects/formulaire-prospect";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Exporter } from "@/components/ui/exporter";
import { Label } from "@/components/ui/label";
import { couleursModule, EnTeteModule } from "@/components/ui/module";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ENTITES_UI, ORDRE_ENTITES } from "@/lib/auth/libelles";
import { exiger } from "@/lib/authz";
import { transactionPour } from "@/lib/db";
import { formaterDate, nomCollaborateur } from "@/lib/format";
import {
  ancienneteJours,
  ETATS_PROSPECTS,
  LIBELLES_ETAT_PROSPECTS,
  LIBELLES_STATUT_PROSPECT,
  lireFiltresProspects,
  parametresProspects,
  prospectEnRetard,
} from "@/lib/prospects/regles";
import {
  chargerOrigines,
  chargerProspects,
  chargerResponsablesProspect,
} from "@/lib/prospects/service";
import { aujourdhuiUtc } from "@/lib/taches/regles";
import { cn } from "@/lib/utils";
import { enregistrerProspectAction } from "./actions";

export const metadata: Metadata = { title: "Prospects" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const PLAFOND = 200;

/**
 * Prospects (FMS lot 5, étape 5.3 ; plan § 6) : qui pourrait devenir client.
 * Origine, responsable, ancienneté et prochaine action, les retards d'abord.
 */
export default async function PageProspects({ searchParams }: Props) {
  const parametres = await searchParams;
  const { utilisateur } = await exiger("prospect.gerer", "/prospects");
  const { message, erreur } = lireRetours(parametres);
  const filtres = lireFiltresProspects(parametres);
  const [prospects, origines, responsables] = await transactionPour(utilisateur.contexte, (tx) =>
    Promise.all([
      chargerProspects(tx, utilisateur.id, filtres, PLAFOND),
      chargerOrigines(tx),
      chargerResponsablesProspect(tx),
    ]),
  );
  const aujourdhui = aujourdhuiUtc();
  const maintenant = new Date();
  const entites = ORDRE_ENTITES.filter((e) => utilisateur.entites.includes(e));
  const chemin = `/prospects?${new URLSearchParams(parametresProspects(filtres)).toString()}`;
  const lien = (r: Parameters<typeof parametresProspects>[1]) =>
    `/prospects?${new URLSearchParams(parametresProspects(filtres, r)).toString()}`;
  const onglet = (actif: boolean) =>
    cn(
      "rounded-full px-3 py-1.5 text-sm ring-1 ring-black/10",
      actif ? "bg-[var(--m)] text-white" : "bg-white hover:bg-[var(--mt)]",
    );

  return (
    <section
      aria-labelledby="titre"
      className="mx-auto max-w-7xl space-y-6"
      style={couleursModule("pipeline")}
    >
      <EnTeteModule
        module="pipeline"
        icone={<Target />}
        titre="Prospects"
        description="Qui pourrait devenir client : sans numéro de groupe ni consentement. Les prochaines actions dépassées d'abord ; à la signature, on ouvre le client."
        actions={
          <Exporter
            route="/api/prospects/export"
            parametres={parametresProspects(filtres)}
            description="Les prospects de la liste affichée. L'export est journalisé."
          />
        }
      />
      <Retours message={message} erreur={erreur} />

      {entites.length > 0 && origines.length > 0 ? (
        <details
          id="nouveau-prospect"
          className="rounded-2xl bg-white p-4 ring-1 ring-black/5"
          open={erreur !== undefined && erreur !== null}
        >
          <summary className="cursor-pointer font-medium">Nouveau prospect</summary>
          <div className="mt-4">
            <FormulaireProspect
              action={enregistrerProspectAction}
              retour={chemin}
              valeurs={{ type: "societe" }}
              entites={entites}
              origines={origines}
              responsables={responsables}
              libelle="Nouveau prospect"
            />
          </div>
        </details>
      ) : null}

      <div className="flex flex-wrap items-end justify-between gap-3">
        <nav aria-label="Vues des prospects" className="flex flex-wrap gap-2">
          <Link
            href={lien({ vue: "mes" })}
            className={onglet(filtres.vue === "mes")}
            aria-current={filtres.vue === "mes" ? "page" : undefined}
          >
            Mes prospects
          </Link>
          <Link
            href={lien({ vue: "tous" })}
            className={onglet(filtres.vue === "tous")}
            aria-current={filtres.vue === "tous" ? "page" : undefined}
          >
            Tous
          </Link>
        </nav>
        <form method="get" className="flex flex-wrap items-end gap-3" aria-label="Filtres">
          <input type="hidden" name="vue" value={filtres.vue} />
          <div className="space-y-1.5">
            <Label htmlFor="filtre-etat">État</Label>
            <NativeSelect id="filtre-etat" name="etat" defaultValue={filtres.etat}>
              {ETATS_PROSPECTS.map((e) => (
                <NativeSelectOption key={e} value={e}>
                  {LIBELLES_ETAT_PROSPECTS[e]}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="filtre-entite">Entité</Label>
            <NativeSelect id="filtre-entite" name="entite" defaultValue={filtres.entite ?? ""}>
              <NativeSelectOption value="">Toutes</NativeSelectOption>
              {entites.map((e) => (
                <NativeSelectOption key={e} value={e}>
                  {ENTITES_UI[e].libelle}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="filtre-origine">Origine</Label>
            <NativeSelect id="filtre-origine" name="origine" defaultValue={filtres.origine ?? ""}>
              <NativeSelectOption value="">Toutes</NativeSelectOption>
              {origines.map((o) => (
                <NativeSelectOption key={o.id} value={o.id}>
                  {o.libelle}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
          <Button type="submit" variant="outline">
            Filtrer
          </Button>
        </form>
      </div>

      {prospects.length === 0 ? (
        <p className="text-muted-foreground rounded-2xl bg-white p-6 text-sm ring-1 ring-black/5">
          {filtres.vue === "mes"
            ? "Aucun prospect ne vous est attribué dans cette liste."
            : "Aucun prospect ne correspond."}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-2xl bg-white ring-1 ring-black/5">
          <Table
            aria-label={filtres.vue === "mes" ? "Mes prospects" : "Tous les prospects"}
            className="[&_td]:whitespace-normal"
          >
            <TableHeader>
              <TableRow className="bg-muted/60">
                <TableHead className="pl-5">Prospect</TableHead>
                <TableHead>Origine</TableHead>
                <TableHead>Responsable</TableHead>
                <TableHead>Depuis</TableHead>
                <TableHead>Prochaine action</TableHead>
                <TableHead>Statut</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {prospects.map((p) => (
                <TableRow key={p.id}>
                  <TableCell className="pl-5">
                    <Link href={`/prospects/${p.id}`} className="font-medium hover:underline">
                      {p.nom}
                    </Link>
                    <span className="text-muted-foreground block text-xs">
                      {ENTITES_UI[p.entite.code].libelle}
                      {p.localite ? ` · ${p.localite}` : ""}
                      {p._count.opportunites > 0
                        ? ` · ${p._count.opportunites} opportunité(s)`
                        : ""}
                    </span>
                  </TableCell>
                  <TableCell>
                    {p.origine?.libelle ?? "—"}
                    {p.recommandePar ? (
                      <span className="text-muted-foreground block text-xs">
                        par {p.recommandePar}
                      </span>
                    ) : null}
                  </TableCell>
                  <TableCell>{nomCollaborateur(p.responsable)}</TableCell>
                  <TableCell>{ancienneteJours(p.createdAt, maintenant)} j</TableCell>
                  <TableCell>
                    {p.prochaineAction ?? (p.prochaineActionLe ? "À faire" : "—")}
                    {p.prochaineActionLe ? (
                      <span className="text-muted-foreground block text-xs">
                        le {formaterDate(p.prochaineActionLe)}
                        {prospectEnRetard(p, aujourdhui) ? (
                          <Badge variant="destructive" className="ml-2">
                            En retard
                          </Badge>
                        ) : null}
                      </span>
                    ) : null}
                  </TableCell>
                  <TableCell>
                    <Badge variant={p.statut === "nouveau" ? "default" : "secondary"}>
                      {LIBELLES_STATUT_PROSPECT[p.statut]}
                    </Badge>
                    {p.client ? (
                      <Link
                        href={`/clients/${p.client.id}`}
                        className="text-muted-foreground block font-mono text-xs hover:underline"
                      >
                        {p.client.numeroGroupe}
                      </Link>
                    ) : null}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {prospects.length === PLAFOND ? (
        <p className="text-muted-foreground text-sm">
          Les {PLAFOND} premiers ; filtrez ou exportez pour le reste.
        </p>
      ) : null}
    </section>
  );
}
