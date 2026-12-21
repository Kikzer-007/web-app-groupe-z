import type { Metadata } from "next";
import Link from "next/link";
import { FileText } from "lucide-react";
import { lireRetours, Retours } from "@/components/administration/retours";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Exporter } from "@/components/ui/exporter";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { couleursModule, EnTeteModule } from "@/components/ui/module";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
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
import { formaterDate, formaterMontant, nomCollaborateur } from "@/lib/format";
import {
  ajouterJours,
  ETATS_OFFRES,
  JOURS_VALIDITE,
  LIBELLES_ETAT_OFFRES,
  LIBELLES_STATUT_OFFRE,
  lireFiltresOffres,
  offreARelancer,
  parametresOffres,
} from "@/lib/offres/regles";
import { chargerOffres, chargerOpportunitesOuvertes } from "@/lib/offres/service";
import { aujourdhuiUtc } from "@/lib/taches/regles";
import { cn } from "@/lib/utils";
import { creerOffreAction } from "./actions";

export const metadata: Metadata = { title: "Offres" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const PLAFOND = 200;
const iso = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Offres (FMS lot 5, étape 5.4 ; plan § 6) : les propositions chiffrées,
 * celles à relancer d'abord. Une offre naît d'une opportunité ouverte.
 */
export default async function PageOffres({ searchParams }: Props) {
  const parametres = await searchParams;
  const { utilisateur } = await exiger("offre.gerer", "/offres");
  const { message, erreur } = lireRetours(parametres);
  const filtres = lireFiltresOffres(parametres);
  const aujourdhui = aujourdhuiUtc();
  const [offres, opportunites] = await transactionPour(utilisateur.contexte, (tx) =>
    Promise.all([
      chargerOffres(tx, utilisateur.id, filtres, PLAFOND, aujourdhui),
      chargerOpportunitesOuvertes(tx, utilisateur.entites),
    ]),
  );
  const entites = ORDRE_ENTITES.filter((e) => utilisateur.entites.includes(e));
  const chemin = `/offres?${new URLSearchParams(parametresOffres(filtres)).toString()}`;
  const lien = (r: Parameters<typeof parametresOffres>[1]) =>
    `/offres?${new URLSearchParams(parametresOffres(filtres, r)).toString()}`;
  const onglet = (actif: boolean) =>
    cn(
      "rounded-full px-3 py-1.5 text-sm ring-1 ring-black/10",
      actif ? "bg-[var(--m)] text-white" : "bg-white hover:bg-[var(--mt)]",
    );
  const nomTitulaire = (o: { client: { nom: string } | null; prospect: { nom: string } | null }) =>
    o.client?.nom ?? o.prospect?.nom ?? "Prospect";

  return (
    <section
      aria-labelledby="titre"
      className="mx-auto max-w-7xl space-y-6"
      style={couleursModule("pipeline")}
    >
      <EnTeteModule
        module="pipeline"
        icone={<FileText />}
        titre="Offres"
        description="Les propositions chiffrées : brouillon, envoyée, puis acceptée ou refusée. Les offres à relancer d'abord ; l'envoi au client reste manuel (PDF)."
        actions={
          <div className="flex flex-wrap gap-2">
            <Exporter
              route="/api/offres/export"
              parametres={parametresOffres(filtres)}
              description="Une ligne par offre de la liste affichée. L'export est journalisé."
            />
            <Exporter
              route="/api/offres/export"
              libelle="Exporter les lignes"
              parametres={{ ...parametresOffres(filtres), niveau: "lignes" }}
              description="Une ligne par ligne d'offre de la liste affichée. L'export est journalisé."
            />
          </div>
        }
      />
      <Retours message={message} erreur={erreur} />

      <details
        id="nouvelle-offre"
        className="rounded-2xl bg-white p-4 ring-1 ring-black/5"
        open={filtres.opportunite !== undefined || erreur !== undefined}
      >
        <summary className="cursor-pointer font-medium">Nouvelle offre</summary>
        {opportunites.length === 0 ? (
          <p className="text-muted-foreground mt-3 text-sm">
            Aucune opportunité ouverte dans vos entités : une offre naît d&apos;une opportunité du
            pipeline.
          </p>
        ) : (
          <form
            action={creerOffreAction}
            className="mt-4 grid gap-3 sm:grid-cols-2"
            aria-label="Nouvelle offre"
          >
            <input type="hidden" name="retour" value={chemin} />
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="offre-opportunite">Opportunité</Label>
              <NativeSelect
                id="offre-opportunite"
                name="opportuniteId"
                required
                defaultValue={filtres.opportunite ?? ""}
                className="w-full"
              >
                <NativeSelectOption value="">Choisir…</NativeSelectOption>
                {opportunites.map((o) => (
                  <NativeSelectOption key={o.id} value={o.id}>
                    {nomTitulaire(o)}
                    {o.prospectId ? " (prospect)" : ""} — {o.titre} ·{" "}
                    {ENTITES_UI[o.entite.code].libelle}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="offre-validite">Valable jusqu&apos;au</Label>
              <Input
                id="offre-validite"
                name="valableJusqua"
                type="date"
                defaultValue={iso(ajouterJours(aujourdhui, JOURS_VALIDITE))}
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="offre-intro">Introduction (imprimée sur l&apos;offre)</Label>
              <Textarea id="offre-intro" name="introduction" rows={3} maxLength={2000} />
            </div>
            <div>
              <Button type="submit">Créer le brouillon</Button>
            </div>
          </form>
        )}
      </details>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <nav aria-label="Vues des offres" className="flex flex-wrap gap-2">
          <Link
            href={lien({ vue: "mes" })}
            className={onglet(filtres.vue === "mes")}
            aria-current={filtres.vue === "mes" ? "page" : undefined}
          >
            Mes offres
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
              {ETATS_OFFRES.map((e) => (
                <NativeSelectOption key={e} value={e}>
                  {LIBELLES_ETAT_OFFRES[e]}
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
          <Button type="submit" variant="outline">
            Filtrer
          </Button>
        </form>
      </div>

      {offres.length === 0 ? (
        <p className="text-muted-foreground rounded-2xl bg-white p-6 text-sm ring-1 ring-black/5">
          {filtres.vue === "mes"
            ? "Aucune offre ne vous est attribuée dans cette liste."
            : "Aucune offre ne correspond."}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-2xl bg-white ring-1 ring-black/5">
          <Table
            aria-label={filtres.vue === "mes" ? "Mes offres" : "Toutes les offres"}
            className="[&_td]:whitespace-normal"
          >
            <TableHeader>
              <TableRow className="bg-muted/60">
                <TableHead className="pl-5">Offre</TableHead>
                <TableHead>Client ou prospect</TableHead>
                <TableHead>Responsable</TableHead>
                <TableHead className="text-right">Montant</TableHead>
                <TableHead>Validité</TableHead>
                <TableHead>Statut</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {offres.map((o) => (
                <TableRow key={o.id}>
                  <TableCell className="pl-5">
                    <Link
                      href={`/offres/${o.id}`}
                      className="font-mono font-medium hover:underline"
                    >
                      {o.numero}
                    </Link>
                    <span className="text-muted-foreground block text-xs">
                      {o.opportunite.titre} · {ENTITES_UI[o.entite.code].libelle}
                    </span>
                  </TableCell>
                  <TableCell>
                    {nomTitulaire(o.opportunite)}
                    {o.opportunite.client ? (
                      <span className="text-muted-foreground block font-mono text-xs">
                        {o.opportunite.client.numeroGroupe}
                      </span>
                    ) : (
                      <Badge variant="outline" className="ml-1.5">
                        Prospect
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell>{nomCollaborateur(o.responsable)}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formaterMontant(Number(o.montantTotal), { devise: true })}
                  </TableCell>
                  <TableCell>{formaterDate(o.valableJusqua)}</TableCell>
                  <TableCell>
                    <Badge variant={o.statut === "acceptee" ? "default" : "secondary"}>
                      {LIBELLES_STATUT_OFFRE[o.statut]}
                    </Badge>
                    {offreARelancer(o, aujourdhui) ? (
                      <Badge variant="destructive" className="ml-1.5">
                        À relancer
                      </Badge>
                    ) : o.relanceLe && o.statut === "envoyee" ? (
                      <span className="text-muted-foreground block text-xs">
                        relance le {formaterDate(o.relanceLe)}
                      </span>
                    ) : null}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {offres.length === PLAFOND ? (
        <p className="text-muted-foreground text-sm">
          Les {PLAFOND} premières ; filtrez ou exportez pour le reste.
        </p>
      ) : null}
    </section>
  );
}
