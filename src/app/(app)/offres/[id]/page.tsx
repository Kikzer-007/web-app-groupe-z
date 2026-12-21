import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { lireRetours, Retours } from "@/components/administration/retours";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ENTITES_UI } from "@/lib/auth/libelles";
import { exiger } from "@/lib/authz";
import { chargerMotifsPerte } from "@/lib/crm/service";
import { transactionPour } from "@/lib/db";
import { formaterDate, formaterMontant, nomCollaborateur } from "@/lib/format";
import {
  actionsOffre,
  LIBELLES_STATUT_OFFRE,
  LIBELLES_UNITE,
  offreARelancer,
  type ActionOffre,
} from "@/lib/offres/regles";
import {
  chargerOffre,
  chargerPrestationsOffre,
  chargerResponsablesOffre,
} from "@/lib/offres/service";
import { aujourdhuiUtc } from "@/lib/taches/regles";
import {
  changerStatutOffreAction,
  enregistrerLigneOffreAction,
  modifierEnteteOffreAction,
  preparerMandatAction,
  reporterRelanceAction,
  supprimerLigneOffreAction,
  supprimerOffreAction,
} from "../actions";

export const metadata: Metadata = { title: "Offre" };

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const iso = (d: Date) => d.toISOString().slice(0, 10);
const nombre = (v: { toString(): string }) => Number(v.toString());

const BOUTONS: Readonly<Record<Exclude<ActionOffre, "refuser">, string>> = {
  envoyer: "Marquer envoyée",
  brouillon: "Revenir au brouillon",
  accepter: "Marquer acceptée",
  expirer: "Marquer expirée",
};

/** Champs d'une ligne (ajout et modification). */
function ChampsLigne({
  prefixe,
  prestations,
  valeurs,
}: {
  prefixe: string;
  prestations: readonly { id: string; libelle: string }[];
  valeurs?: {
    prestationId: string | null;
    libelle: string;
    quantite: number;
    unite: "heure" | "forfait";
    prixUnitaire: number;
    remarque: string | null;
  };
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
      <div className="space-y-1.5 lg:col-span-2">
        <Label htmlFor={`${prefixe}-prestation`}>Prestation</Label>
        <NativeSelect
          id={`${prefixe}-prestation`}
          name="prestationId"
          defaultValue={valeurs?.prestationId ?? ""}
          className="w-full"
        >
          <NativeSelectOption value="">Aucune (texte libre)</NativeSelectOption>
          {prestations.map((p) => (
            <NativeSelectOption key={p.id} value={p.id}>
              {p.libelle}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <div className="space-y-1.5 lg:col-span-4">
        <Label htmlFor={`${prefixe}-libelle`}>Libellé imprimé</Label>
        <Input
          id={`${prefixe}-libelle`}
          name="libelle"
          maxLength={200}
          defaultValue={valeurs?.libelle ?? ""}
          placeholder="Par défaut, celui de la prestation"
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${prefixe}-quantite`}>Quantité</Label>
        <Input
          id={`${prefixe}-quantite`}
          name="quantite"
          inputMode="decimal"
          required
          defaultValue={valeurs ? String(valeurs.quantite) : "1"}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${prefixe}-unite`}>Unité</Label>
        <NativeSelect
          id={`${prefixe}-unite`}
          name="unite"
          defaultValue={valeurs?.unite ?? "forfait"}
          className="w-full"
        >
          <NativeSelectOption value="forfait">Forfait</NativeSelectOption>
          <NativeSelectOption value="heure">Heure</NativeSelectOption>
        </NativeSelect>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${prefixe}-prix`}>Prix unitaire (CHF)</Label>
        <Input
          id={`${prefixe}-prix`}
          name="prixUnitaire"
          inputMode="decimal"
          required
          defaultValue={valeurs ? String(valeurs.prixUnitaire) : ""}
        />
      </div>
      <div className="space-y-1.5 lg:col-span-3">
        <Label htmlFor={`${prefixe}-remarque`}>Remarque</Label>
        <Input
          id={`${prefixe}-remarque`}
          name="remarque"
          maxLength={500}
          defaultValue={valeurs?.remarque ?? ""}
        />
      </div>
    </div>
  );
}

/**
 * Fiche d'une offre (FMS lot 5, étape 5.4) : lignes (en brouillon), en-tête,
 * suivi (envoyer, relancer, accepter, refuser), PDF, et pour la fiduciaire
 * « Préparer le mandat » une fois l'offre acceptée.
 */
export default async function PageOffre({ params, searchParams }: Props) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const chemin = `/offres/${id}`;
  const { utilisateur } = await exiger("offre.gerer", chemin);
  const { message, erreur } = lireRetours(await searchParams);
  const donnees = await transactionPour(utilisateur.contexte, async (tx) => {
    const offre = await chargerOffre(tx, id);
    if (!offre) return null;
    const [prestations, responsables, motifs] = await Promise.all([
      chargerPrestationsOffre(tx, offre.entite.code),
      chargerResponsablesOffre(tx),
      chargerMotifsPerte(tx),
    ]);
    return { offre, prestations, responsables, motifs };
  });
  if (!donnees) notFound();
  const { offre, prestations, responsables, motifs } = donnees;
  const brouillon = offre.statut === "brouillon";
  const actions = actionsOffre(offre.statut);
  const o = offre.opportunite;
  const titulaire = o.client
    ? { nom: o.client.nom, href: `/clients/${o.client.id}`, numero: o.client.numeroGroupe }
    : {
        nom: o.prospect?.nom ?? "Prospect",
        href: o.prospectId ? `/prospects/${o.prospectId}` : "/prospects",
        numero: null,
      };
  const peutPreparer =
    offre.entite.code === "fiduciaire" &&
    offre.statut === "acceptee" &&
    !offre.mandat &&
    o.clientId !== null &&
    utilisateur.permissions.includes("mandat.creer");
  const aujourdhui = aujourdhuiUtc();

  return (
    <section aria-labelledby="titre" className="mx-auto max-w-6xl space-y-6">
      <nav aria-label="Fil d'Ariane" className="text-muted-foreground text-sm">
        <Link href="/offres" className="hover:underline">
          Offres
        </Link>
        <span aria-hidden="true"> / </span>
        <span aria-current="page">{offre.numero}</span>
      </nav>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 id="titre" className="text-3xl">
            Offre {offre.numero}
          </h1>
          <p className="text-muted-foreground mt-1 flex flex-wrap items-center gap-2 text-sm">
            <Badge variant="secondary">{LIBELLES_STATUT_OFFRE[offre.statut]}</Badge>
            {offreARelancer(offre, aujourdhui) ? (
              <Badge variant="destructive">À relancer</Badge>
            ) : null}
            <span>
              <Link href={titulaire.href} className="text-foreground font-medium hover:underline">
                {titulaire.nom}
              </Link>
              {titulaire.numero ? ` (${titulaire.numero})` : " (prospect)"} · {o.titre} ·{" "}
              {ENTITES_UI[offre.entite.code].libelle} · suivie par{" "}
              {nomCollaborateur(offre.responsable)}
            </span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            href={`/api/offres/${offre.id}/pdf`}
            className={buttonVariants({ variant: "outline" })}
            target="_blank"
            rel="noopener"
          >
            PDF de l&apos;offre
          </a>
          {peutPreparer ? (
            <form action={preparerMandatAction}>
              <input type="hidden" name="retour" value={chemin} />
              <input type="hidden" name="offreId" value={offre.id} />
              <Button type="submit">Préparer le mandat</Button>
            </form>
          ) : null}
          {offre.mandat ? (
            <Link href={`/mandats/${offre.mandat.id}`} className={buttonVariants()}>
              Mandat {offre.mandat.numero}
            </Link>
          ) : null}
        </div>
      </div>
      <Retours message={message} erreur={erreur} />
      {offre.statut === "refusee" ? (
        <p className="rounded-xl bg-white px-4 py-3 text-sm ring-1 ring-black/5">
          Refusée le {offre.reponduLe ? formaterDate(offre.reponduLe) : "—"} :{" "}
          {[offre.motifRefusRef?.libelle, offre.motifRefus].filter(Boolean).join(" — ")}
        </p>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>
            <h2>Lignes</h2>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {offre.lignes.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              Aucune ligne : ajoutez les prestations proposées.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <Table aria-label="Lignes de l'offre" className="[&_td]:whitespace-normal">
                <TableHeader>
                  <TableRow>
                    <TableHead>Prestation</TableHead>
                    <TableHead className="text-right">Quantité</TableHead>
                    <TableHead className="text-right">Prix</TableHead>
                    <TableHead className="text-right">Montant</TableHead>
                    {brouillon ? <TableHead className="sr-only">Actions</TableHead> : null}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {offre.lignes.map((l, i) => (
                    <TableRow key={l.id}>
                      <TableCell>
                        {l.libelle}
                        {l.remarque ? (
                          <span className="text-muted-foreground block text-xs">{l.remarque}</span>
                        ) : null}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {nombre(l.quantite)} {LIBELLES_UNITE[l.unite]}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formaterMontant(nombre(l.prixUnitaire))}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formaterMontant(nombre(l.montant))}
                      </TableCell>
                      {brouillon ? (
                        <TableCell className="text-right">
                          <details className="inline-block text-left">
                            <summary className="cursor-pointer text-sm underline">
                              Modifier<span className="sr-only"> la ligne {i + 1}</span>
                            </summary>
                            <form
                              action={enregistrerLigneOffreAction}
                              className="mt-3 w-[min(60rem,80vw)] space-y-3"
                              aria-label={`Modifier la ligne ${i + 1}`}
                            >
                              <input type="hidden" name="retour" value={chemin} />
                              <input type="hidden" name="offreId" value={offre.id} />
                              <input type="hidden" name="ligneId" value={l.id} />
                              <ChampsLigne
                                prefixe={`ligne-${l.id}`}
                                prestations={prestations}
                                valeurs={{
                                  prestationId: l.prestationId,
                                  libelle: l.libelle,
                                  quantite: nombre(l.quantite),
                                  unite: l.unite,
                                  prixUnitaire: nombre(l.prixUnitaire),
                                  remarque: l.remarque,
                                }}
                              />
                              <Button type="submit" size="sm">
                                Enregistrer la ligne
                              </Button>
                            </form>
                          </details>
                          <form action={supprimerLigneOffreAction} className="ml-3 inline-block">
                            <input type="hidden" name="retour" value={chemin} />
                            <input type="hidden" name="offreId" value={offre.id} />
                            <input type="hidden" name="ligneId" value={l.id} />
                            <Button type="submit" size="sm" variant="ghost">
                              Retirer<span className="sr-only"> la ligne {i + 1}</span>
                            </Button>
                          </form>
                        </TableCell>
                      ) : null}
                    </TableRow>
                  ))}
                </TableBody>
                <TableFooter>
                  <TableRow>
                    <TableCell colSpan={3} className="font-medium">
                      Total
                    </TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">
                      {formaterMontant(nombre(offre.montantTotal), { devise: true })}
                    </TableCell>
                    {brouillon ? <TableCell /> : null}
                  </TableRow>
                </TableFooter>
              </Table>
            </div>
          )}
          {brouillon ? (
            <form
              action={enregistrerLigneOffreAction}
              className="bg-muted/40 space-y-3 rounded-xl p-4"
              aria-label="Ajouter une ligne"
            >
              <input type="hidden" name="retour" value={chemin} />
              <input type="hidden" name="offreId" value={offre.id} />
              <ChampsLigne prefixe="nouvelle-ligne" prestations={prestations} />
              <Button type="submit">Ajouter la ligne</Button>
            </form>
          ) : actions.includes("brouillon") ? (
            <p className="text-muted-foreground text-xs">
              Une offre envoyée ne se modifie plus : revenez au brouillon pour la corriger.
            </p>
          ) : null}
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>
              <h2>En-tête</h2>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {brouillon ? (
              <form
                action={modifierEnteteOffreAction}
                className="space-y-3"
                aria-label="En-tête de l'offre"
              >
                <input type="hidden" name="retour" value={chemin} />
                <input type="hidden" name="offreId" value={offre.id} />
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="entete-date">Date de l&apos;offre</Label>
                    <Input
                      id="entete-date"
                      name="dateOffre"
                      type="date"
                      required
                      defaultValue={iso(offre.dateOffre)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="entete-validite">Valable jusqu&apos;au</Label>
                    <Input
                      id="entete-validite"
                      name="valableJusqua"
                      type="date"
                      required
                      defaultValue={iso(offre.valableJusqua)}
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="entete-responsable">Responsable</Label>
                  <NativeSelect
                    id="entete-responsable"
                    name="responsableId"
                    defaultValue={offre.responsableId}
                    className="w-full"
                  >
                    {responsables.map((r) => (
                      <NativeSelectOption key={r.id} value={r.id}>
                        {nomCollaborateur(r)}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="entete-intro">Introduction (imprimée)</Label>
                  <Textarea
                    id="entete-intro"
                    name="introduction"
                    rows={4}
                    maxLength={2000}
                    defaultValue={offre.introduction ?? ""}
                  />
                </div>
                <Button type="submit" variant="outline">
                  Enregistrer l&apos;en-tête
                </Button>
              </form>
            ) : (
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
                <dt className="text-muted-foreground">Date</dt>
                <dd>{formaterDate(offre.dateOffre)}</dd>
                <dt className="text-muted-foreground">Valable jusqu&apos;au</dt>
                <dd>{formaterDate(offre.valableJusqua)}</dd>
                <dt className="text-muted-foreground">Envoyée le</dt>
                <dd>{offre.envoyeeLe ? formaterDate(offre.envoyeeLe) : "—"}</dd>
                <dt className="text-muted-foreground">Introduction</dt>
                <dd className="whitespace-pre-line">{offre.introduction ?? "—"}</dd>
              </dl>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>
              <h2>Suivi</h2>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            {actions.length === 0 ? (
              <p className="text-muted-foreground">
                {offre.statut === "acceptee"
                  ? `Acceptée le ${offre.reponduLe ? formaterDate(offre.reponduLe) : "—"} : l'opportunité est signée.`
                  : "Offre close."}
              </p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              {actions
                .filter((a): a is Exclude<ActionOffre, "refuser"> => a !== "refuser")
                .map((a) => (
                  <form key={a} action={changerStatutOffreAction}>
                    <input type="hidden" name="retour" value={chemin} />
                    <input type="hidden" name="offreId" value={offre.id} />
                    <input type="hidden" name="action" value={a} />
                    <Button
                      type="submit"
                      variant={a === "envoyer" || a === "accepter" ? "default" : "outline"}
                    >
                      {BOUTONS[a]}
                    </Button>
                  </form>
                ))}
            </div>
            {offre.statut === "envoyee" && !o.clientId ? (
              <p className="text-muted-foreground text-xs">
                Pour l&apos;accepter, ouvrez d&apos;abord le client depuis la fiche du prospect.
              </p>
            ) : null}
            {offre.statut === "envoyee" ? (
              <form
                action={reporterRelanceAction}
                className="flex flex-wrap items-end gap-2"
                aria-label="Relance"
              >
                <input type="hidden" name="retour" value={chemin} />
                <input type="hidden" name="offreId" value={offre.id} />
                <div className="space-y-1.5">
                  <Label htmlFor="relance">Relancer le</Label>
                  <Input
                    id="relance"
                    name="relanceLe"
                    type="date"
                    required
                    defaultValue={offre.relanceLe ? iso(offre.relanceLe) : ""}
                  />
                </div>
                <Button type="submit" variant="outline">
                  Reporter la relance
                </Button>
              </form>
            ) : null}
            {actions.includes("refuser") ? (
              <details>
                <summary className="cursor-pointer font-medium">Marquer refusée</summary>
                <form
                  action={changerStatutOffreAction}
                  className="mt-3 space-y-3"
                  aria-label="Refus de l'offre"
                >
                  <input type="hidden" name="retour" value={chemin} />
                  <input type="hidden" name="offreId" value={offre.id} />
                  <input type="hidden" name="action" value="refuser" />
                  <div className="space-y-1.5">
                    <Label htmlFor="refus-motif">Motif</Label>
                    <NativeSelect id="refus-motif" name="motifRefusId" required className="w-full">
                      <NativeSelectOption value="">Choisir…</NativeSelectOption>
                      {motifs.map((m) => (
                        <NativeSelectOption key={m.id} value={m.id}>
                          {m.libelle}
                        </NativeSelectOption>
                      ))}
                    </NativeSelect>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="refus-precision">Précision</Label>
                    <Input id="refus-precision" name="motifRefus" maxLength={500} />
                  </div>
                  <label className="flex items-center gap-2">
                    <input type="checkbox" name="perdreOpportunite" defaultChecked />
                    L&apos;opportunité est perdue
                  </label>
                  <Button type="submit" variant="outline">
                    Confirmer le refus
                  </Button>
                </form>
              </details>
            ) : null}
            {brouillon ? (
              <form action={supprimerOffreAction}>
                <input type="hidden" name="retour" value={chemin} />
                <input type="hidden" name="offreId" value={offre.id} />
                <Button type="submit" variant="ghost" size="sm">
                  Supprimer le brouillon
                </Button>
              </form>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </section>
  );
}
