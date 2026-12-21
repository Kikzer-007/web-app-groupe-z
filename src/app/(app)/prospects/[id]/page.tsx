import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { lireRetours, Retours } from "@/components/administration/retours";
import { FormulaireProspect } from "@/components/prospects/formulaire-prospect";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  NativeSelect,
  NativeSelectOptGroup,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { ENTITES_UI, ORDRE_ENTITES } from "@/lib/auth/libelles";
import { exiger } from "@/lib/authz";
import { SERVICES_PAR_ENTITE } from "@/lib/clients/referentiels";
import { transactionPour } from "@/lib/db";
import { formaterDate, formaterMontant, nomCollaborateur } from "@/lib/format";
import { libelleService, LIBELLES_STATUT_OPPORTUNITE } from "@/lib/opportunites/regles";
import { LIBELLES_STATUT_OFFRE } from "@/lib/offres/regles";
import {
  effacementPrevu,
  LIBELLES_STATUT_PROSPECT,
  prospectEnRetard,
  STATUTS_PROSPECT_OUVERTS,
} from "@/lib/prospects/regles";
import {
  chargerOrigines,
  chargerProspect,
  chargerResponsablesProspect,
} from "@/lib/prospects/service";
import { aujourdhuiUtc } from "@/lib/taches/regles";
import {
  classerSansSuiteAction,
  creerOpportuniteProspectAction,
  enregistrerProspectAction,
  reprendreContactAction,
} from "../actions";

/** Une offre naît d'une opportunité ouverte (étape 5.4). */
const STATUTS_OUVERTS_OFFRE: ReadonlySet<string> = new Set([
  "detectee",
  "proposee",
  "offre_en_cours",
]);

export const metadata: Metadata = { title: "Prospect" };

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/**
 * Fiche d'un prospect (FMS lot 5, étape 5.3) : ses données, ses opportunités,
 * « Nouvelle opportunité », « Sans suite », et « Ouvrir le client » à la
 * signature (formulaire d'ouverture prérempli, doublons contrôlés).
 */
export default async function PageProspect({ params, searchParams }: Props) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const chemin = `/prospects/${id}`;
  const { utilisateur } = await exiger("prospect.gerer", chemin);
  const { message, erreur } = lireRetours(await searchParams);
  const [prospect, origines, responsables] = await transactionPour(utilisateur.contexte, (tx) =>
    Promise.all([chargerProspect(tx, id), chargerOrigines(tx), chargerResponsablesProspect(tx)]),
  );
  if (!prospect) notFound();
  const ouvert = STATUTS_PROSPECT_OUVERTS.includes(prospect.statut);
  const entites = ORDRE_ENTITES.filter((e) => utilisateur.entites.includes(e));
  const peutOpportunite = ouvert && utilisateur.permissions.includes("opportunite.gerer");
  const peutOffre = utilisateur.permissions.includes("offre.gerer");
  const peutOuvrir =
    prospect.statut !== "converti" && utilisateur.permissions.includes("client.ecrire");
  const aujourdhui = aujourdhuiUtc();

  return (
    <section aria-labelledby="titre" className="mx-auto max-w-6xl space-y-6">
      <nav aria-label="Fil d'Ariane" className="text-muted-foreground text-sm">
        <Link href="/prospects" className="hover:underline">
          Prospects
        </Link>
        <span aria-hidden="true"> / </span>
        <span aria-current="page">{prospect.nom}</span>
      </nav>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 id="titre" className="text-3xl">
            {prospect.nom}
          </h1>
          <p className="text-muted-foreground mt-1 flex flex-wrap items-center gap-2 text-sm">
            <Badge variant="secondary">{LIBELLES_STATUT_PROSPECT[prospect.statut]}</Badge>
            {prospectEnRetard(prospect, aujourdhui) ? (
              <Badge variant="destructive">Action en retard</Badge>
            ) : null}
            <span>
              {ENTITES_UI[prospect.entite.code].libelle} ·{" "}
              {prospect.origine?.libelle ?? "origine non renseignée"}
              {" · suivi par "}
              {nomCollaborateur(prospect.responsable)}
            </span>
          </p>
        </div>
        {peutOuvrir ? (
          <Link href={`/clients/nouveau?prospect=${prospect.id}`} className={buttonVariants()}>
            Ouvrir le client
          </Link>
        ) : null}
      </div>
      <Retours message={message} erreur={erreur} />

      {prospect.statut === "converti" && prospect.client ? (
        <p role="note" className="rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-950">
          Converti le {formaterDate(prospect.convertiLe!)} : le suivi continue sur la fiche du
          client{" "}
          <Link href={`/clients/${prospect.client.id}`} className="font-medium underline">
            {prospect.client.nom} ({prospect.client.numeroGroupe})
          </Link>
          .
        </p>
      ) : null}
      {prospect.statut === "sans_suite" ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white px-4 py-3 text-sm ring-1 ring-black/5">
          <p>Sans suite : {prospect.motifSansSuite}</p>
          <form action={reprendreContactAction}>
            <input type="hidden" name="retour" value={chemin} />
            <input type="hidden" name="prospectId" value={prospect.id} />
            <Button type="submit" variant="outline" size="sm">
              Reprendre le contact
            </Button>
          </form>
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
        <Card>
          <CardHeader>
            <CardTitle>
              <h2>Fiche</h2>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {prospect.statut === "converti" ? (
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
                <dt className="text-muted-foreground">Contact</dt>
                <dd>{prospect.contact ?? "—"}</dd>
                <dt className="text-muted-foreground">E-mail</dt>
                <dd>{prospect.email ?? "—"}</dd>
                <dt className="text-muted-foreground">Téléphone</dt>
                <dd>{prospect.telephone ?? "—"}</dd>
                <dt className="text-muted-foreground">Recommandé par</dt>
                <dd>{prospect.recommandePar ?? "—"}</dd>
              </dl>
            ) : (
              <FormulaireProspect
                action={enregistrerProspectAction}
                retour={chemin}
                valeurs={{
                  prospectId: prospect.id,
                  type: prospect.type,
                  prenom: prospect.prenom,
                  nomFamille: prospect.nomFamille,
                  raisonSociale: prospect.raisonSociale,
                  contact: prospect.contact,
                  email: prospect.email,
                  telephone: prospect.telephone,
                  localite: prospect.localite,
                  entite: prospect.entite.code,
                  origineId: prospect.origineId,
                  recommandePar: prospect.recommandePar,
                  responsableId: prospect.responsableId,
                  prochaineAction: prospect.prochaineAction,
                  prochaineActionLe: prospect.prochaineActionLe,
                  notes: prospect.notes,
                }}
                entites={
                  entites.includes(prospect.entite.code)
                    ? entites
                    : [prospect.entite.code, ...entites]
                }
                origines={origines}
                responsables={responsables}
                libelle="Modifier le prospect"
              />
            )}
          </CardContent>
        </Card>

        <div className="space-y-6 self-start">
          <Card>
            <CardHeader>
              <CardTitle>
                <h2>Opportunités</h2>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              {prospect.opportunites.length === 0 ? (
                <p className="text-muted-foreground">Aucune opportunité.</p>
              ) : (
                <ul className="space-y-2" aria-label="Opportunités du prospect">
                  {prospect.opportunites.map((o) => (
                    <li key={o.id}>
                      <span className="font-medium">{o.titre}</span>
                      <span className="text-muted-foreground block text-xs">
                        {ENTITES_UI[o.entite.code].libelle} ·{" "}
                        {libelleService(o.entite.code, o.service)} ·{" "}
                        {LIBELLES_STATUT_OPPORTUNITE[o.statut]}
                        {o.montantEstime !== null
                          ? ` · ${formaterMontant(Number(o.montantEstime), { devise: true })}`
                          : ""}
                      </span>
                      {o.offres.length > 0 || (peutOffre && STATUTS_OUVERTS_OFFRE.has(o.statut)) ? (
                        <span className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs">
                          {o.offres.map((f) => (
                            <Link key={f.id} href={`/offres/${f.id}`} className="underline">
                              Offre {f.numero} ({LIBELLES_STATUT_OFFRE[f.statut]})
                            </Link>
                          ))}
                          {peutOffre && STATUTS_OUVERTS_OFFRE.has(o.statut) ? (
                            <Link
                              href={`/offres?opportunite=${o.id}#nouvelle-offre`}
                              className="font-medium underline"
                            >
                              Créer l&apos;offre<span className="sr-only"> : {o.titre}</span>
                            </Link>
                          ) : null}
                        </span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
              {prospect.opportunites.length > 0 ? (
                <Link href="/pipeline" className="text-sm underline">
                  Voir le pipeline
                </Link>
              ) : null}
              {peutOpportunite && entites.length > 0 ? (
                <details>
                  <summary className="cursor-pointer font-medium">Nouvelle opportunité</summary>
                  <form
                    action={creerOpportuniteProspectAction}
                    className="mt-3 space-y-3"
                    aria-label="Nouvelle opportunité"
                  >
                    <input type="hidden" name="retour" value={chemin} />
                    <input type="hidden" name="prospectId" value={prospect.id} />
                    <div className="space-y-1.5">
                      <Label htmlFor="opp-service">Service</Label>
                      <NativeSelect id="opp-service" name="service" required className="w-full">
                        <NativeSelectOption value="">Choisir…</NativeSelectOption>
                        {entites.map((e) => (
                          <NativeSelectOptGroup key={e} label={ENTITES_UI[e].libelle}>
                            {SERVICES_PAR_ENTITE[e].map((s) => (
                              <NativeSelectOption key={s.code} value={`${e}:${s.code}`}>
                                {s.libelle}
                              </NativeSelectOption>
                            ))}
                          </NativeSelectOptGroup>
                        ))}
                      </NativeSelect>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="opp-titre">Titre</Label>
                      <Input id="opp-titre" name="titre" minLength={3} maxLength={200} required />
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <Label htmlFor="opp-montant">Montant estimé (CHF)</Label>
                        <Input
                          id="opp-montant"
                          name="montantEstime"
                          type="number"
                          min={0}
                          step="0.05"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="opp-suivi">Suivi le</Label>
                        <Input id="opp-suivi" name="echeanceSuivi" type="date" />
                      </div>
                    </div>
                    <Button type="submit">Créer l&apos;opportunité</Button>
                  </form>
                </details>
              ) : null}
            </CardContent>
          </Card>

          {ouvert ? (
            <Card>
              <CardHeader>
                <CardTitle>
                  <h2>Sans suite</h2>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <form
                  action={classerSansSuiteAction}
                  className="space-y-3"
                  aria-label="Classer sans suite"
                >
                  <input type="hidden" name="retour" value={chemin} />
                  <input type="hidden" name="prospectId" value={prospect.id} />
                  <div className="space-y-1.5">
                    <Label htmlFor="motif">Motif</Label>
                    <Input id="motif" name="motif" minLength={3} maxLength={500} required />
                  </div>
                  <Button type="submit" variant="outline">
                    Classer sans suite
                  </Button>
                </form>
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardHeader>
              <CardTitle>
                <h2>Conservation</h2>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <p>
                Créé le {formaterDate(prospect.createdAt)}
                {prospect.creePar ? ` par ${nomCollaborateur(prospect.creePar)}` : ""}
                {prospect.numeroReserve ? ` · numéro réservé ${prospect.numeroReserve}` : ""}.
              </p>
              {prospect.statut === "converti" ? (
                <p className="text-muted-foreground">Converti : il suit les règles du client.</p>
              ) : (
                <p className="text-muted-foreground">
                  Sans activité, il sera effacé le{" "}
                  {formaterDate(effacementPrevu(prospect.derniereActiviteLe))} (24 mois). Une
                  demande d&apos;accès ou d&apos;effacement se traite dans Administration → nLPD.
                </p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </section>
  );
}
