import type { Metadata } from "next";
import { Propositions } from "@/components/affectation/propositions";
import { PROPOSITIONS_MAX, type Candidat } from "@/lib/affectation/regles";
import { equipeDe, proposerAffectation } from "@/lib/affectation/service";
import { aCompleter } from "@/lib/mandats/portefeuille";
import { Briefcase } from "lucide-react";
import { CompletudeMandat } from "@/components/mandats/completude-mandat";
import { ParcoursMandat } from "@/components/mandats/parcours-mandat";
import { PastilleModule } from "@/components/ui/module";
import Link from "next/link";
import { DemandesFiche } from "@/components/demandes/demandes-fiche";
import { notFound } from "next/navigation";
import { z } from "zod";
import { lireRetours, Retours } from "@/components/administration/retours";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import type { StatutMandat } from "@/generated/prisma/enums";
import { ENTITES_UI } from "@/lib/auth/libelles";
import { exiger } from "@/lib/authz";
import { transactionPour } from "@/lib/db";
import { formaterDate, formaterDateHeure, nomCollaborateur } from "@/lib/format";
import {
  champsModifies,
  estEnCours,
  libelleExercice,
  LIBELLES_ACTION_STATUT,
  LIBELLES_ASSURANCES,
  LIBELLES_CONTRE_PRESTATIONS,
  LIBELLES_METHODE_TVA,
  LIBELLES_MODE_FACTURATION,
  LIBELLES_PERIODICITE,
  LIBELLES_REALISE_PAR,
  LIBELLES_ROLE_MEMBRE,
  LIBELLES_STATUT_MANDAT,
  MOIS,
  motifRequis,
  nousNousOccuponsDe,
  TRANSITIONS_MANDAT,
} from "@/lib/mandats/regles";
import {
  chargerHistoriqueMandat,
  chargerMandat,
  chargerSuiviMandat,
  collaborateursEntite,
  prestationsEntite,
  type FicheMandat,
} from "@/lib/mandats/service";
import { cn } from "@/lib/utils";
import { LIBELLES_STATUT_ECHEANCE, LIBELLES_TYPE_ECHEANCE } from "@/lib/echeances/regles";
import { aujourdhuiUtc, LIBELLES_STATUT_TACHE } from "@/lib/taches/regles";
import { ProcessusMandat, type Apercu } from "@/components/processus/processus-mandat";
import { HeuresMandat } from "@/components/temps/heures-mandat";
import { chargerHeuresMandat } from "@/lib/temps/validation";
import { BudgetMandat } from "@/components/finances/budget-mandat";
import { HonorairesMandat } from "@/components/finances/honoraires";
import { RentabiliteMandat } from "@/components/finances/rentabilite";
import { lireAnnee } from "@/lib/finances/regles";
import {
  chargerBudgetMandat,
  chargerHonorairesMandat,
  chargerRentabiliteMandat,
  moduleOuvert,
} from "@/lib/finances/service";
import type { UtilisateurConnecte } from "@/lib/auth/session";
import {
  chargerModelesLancables,
  chargerProcessusMandat,
  lire,
  previsualiserLancement,
} from "@/lib/processus/service";
import {
  ajouterMembre,
  ajouterPrestation,
  changerStatut,
  designerResponsable,
  enregistrerApercu,
  modifierPrestation,
  retirerMembre,
  retirerPrestation,
} from "./actions";

export const metadata: Metadata = { title: "Mandat" };

const ONGLETS = [
  "apercu",
  "prestations",
  "equipe",
  "suivi",
  "demandes",
  "finances",
  "historique",
] as const;
type Onglet = (typeof ONGLETS)[number];
const LIBELLES_ONGLET: Record<Onglet, string> = {
  apercu: "Aperçu",
  prestations: "Prestations",
  equipe: "Équipe",
  suivi: "Tâches et échéances",
  demandes: "Demandes",
  finances: "Finances",
  historique: "Historique",
};

const schemaParams = z.object({ id: z.uuid() });
const schemaRecherche = z.object({
  onglet: z.enum(ONGLETS).catch("apercu"),
  /** FMS lot 4, étape 4.3 : personne présélectionnée par l'aide à l'affectation. */
  propose: z.uuid().optional().catch(undefined),
});
/** Lancement d'un processus (onglet suivi) : modèle choisi, puis période. */
const schemaLancer = z.object({
  lancer: z.uuid().optional().catch(undefined),
  periode: z.string().max(10).optional().catch(undefined),
});

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const VARIANTE_STATUT: Record<StatutMandat, "default" | "secondary" | "outline" | "destructive"> = {
  en_preparation: "outline",
  actif: "default",
  suspendu: "secondary",
  en_resiliation: "destructive",
  termine: "outline",
};

const jour = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : "");

function Champ({
  id,
  libelle,
  children,
  aide,
}: {
  id: string;
  libelle: string;
  children: React.ReactNode;
  aide?: string;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{libelle}</Label>
      {children}
      {aide ? <p className="text-muted-foreground text-xs">{aide}</p> : null}
    </div>
  );
}

function Choix<T extends string>({
  id,
  name,
  valeur,
  libelles,
  vide,
  disabled,
}: {
  id: string;
  name: string;
  valeur: T | null;
  libelles: Readonly<Record<T, string>>;
  vide?: string;
  disabled?: boolean;
}) {
  return (
    <NativeSelect
      id={id}
      name={name}
      defaultValue={valeur ?? ""}
      className="w-full"
      disabled={disabled}
    >
      {vide !== undefined ? <NativeSelectOption value="">{vide}</NativeSelectOption> : null}
      {(Object.entries(libelles) as [T, string][]).map(([code, libelle]) => (
        <NativeSelectOption key={code} value={code}>
          {libelle}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
}

function Ligne({ terme, children }: { terme: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[12rem_1fr] gap-2 py-1">
      <dt className="text-muted-foreground">{terme}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/**
 * Fiche mandat (FMS lot 1, étape 1.3, écran 2). La base ne renvoie le mandat
 * que dans le périmètre « mandats » ; les formulaires s'affichent selon les
 * droits apparents, la base tranche à l'enregistrement (L1-4).
 */
export default async function PageMandat({ params, searchParams }: Props) {
  const lu = schemaParams.safeParse(await params);
  if (!lu.success) {
    notFound();
  }
  const { db, utilisateur } = await exiger("mandat.consulter", `/mandats/${lu.data.id}`);
  const mandat = await chargerMandat(db, lu.data.id);
  if (!mandat) {
    notFound();
  }
  const recherche = await searchParams;
  const { onglet, propose } = schemaRecherche.parse(recherche);
  const { message, erreur } = lireRetours(recherche);

  const a = (p: Parameters<typeof utilisateur.permissions.includes>[0]) =>
    utilisateur.permissions.includes(p);
  const responsable = mandat.membres.find((m) => m.role === "responsable");
  const estResponsable = responsable?.utilisateurId === utilisateur.id;
  const estMembre = mandat.membres.some((m) => m.utilisateurId === utilisateur.id);
  const tout = utilisateur.perimetres["mandats"] === "tout";
  const createurEnPreparation =
    mandat.statut === "en_preparation" && mandat.creeParId === utilisateur.id;
  const termine = mandat.statut === "termine";
  // Miroir des fonctions de la base (app_peut_modifier_mandat, app_peut_attribuer_mandat).
  const peutModifier =
    !termine && a("mandat.modifier") && (estMembre || tout || createurEnPreparation);
  const peutAttribuer =
    !termine && (a("mandat.attribuer") || estResponsable || createurEnPreparation);
  const peutTerminer = a("mandat.cloturer") || estResponsable;
  const transitions = TRANSITIONS_MANDAT[mandat.statut].filter(
    (s) => s !== "termine" || peutTerminer,
  );

  const [prestations, collaborateurs, historique] = await Promise.all([
    onglet === "prestations" && peutModifier ? prestationsEntite(db, mandat.entiteId) : [],
    onglet === "equipe" && peutAttribuer ? collaborateursEntite(db, mandat.entiteId) : [],
    onglet === "historique" ? chargerHistoriqueMandat(db, mandat.id) : [],
  ]);
  const suivi = onglet === "suivi" ? await chargerSuiviMandat(db, mandat.id) : null;
  // FMS lot 4, étape 4.3 : aide à l'affectation (prestations réalisées par nous, équipe du responsable).
  const membresActuels = mandat.membres.map((m) => m.utilisateurId);
  const prestationsNous = mandat.prestations
    .filter((p) => p.realisePar === "nous")
    .map((p) => p.prestationId);
  const propositions =
    onglet === "equipe" && peutAttribuer && collaborateurs.length > 0
      ? await transactionPour(utilisateur.contexte, async (tx) =>
          proposerAffectation(tx, {
            prestationIds: prestationsNous,
            equipeId: await equipeDe(tx, responsable?.utilisateurId),
            parmi: collaborateurs.map((c) => c.id),
            exclure: membresActuels,
            aujourdhui: aujourdhuiUtc(),
            limite: PROPOSITIONS_MAX,
          }),
        )
      : [];
  // FMS lot 2, étape 2.3 : miroir de app_processus_lancable.
  const peutLancer =
    a("processus.lancer") && !termine && mandat.statut !== "suspendu" && (estMembre || tout);
  const processus =
    onglet === "suivi"
      ? await chargerProcessusOnglet(utilisateur, mandat, schemaLancer.parse(recherche), peutLancer)
      : null;

  // FMS lot 2, étape 2.6 : heures du mandat (RLS : les siennes, ou l'équipe
  // pour le responsable et la direction).
  const voitHeures =
    utilisateur.permissions.includes("temps.saisir") ||
    utilisateur.permissions.includes("temps.consulter");
  const heures =
    onglet === "suivi" && voitHeures
      ? await lire(utilisateur, (tx) => chargerHeuresMandat(tx, mandat.id))
      : null;
  const equipeComplete = estResponsable || utilisateur.permissions.includes("temps.consulter");

  // FMS lot 3 : budget (étape 3.0), pour le responsable du mandat et qui tient
  // ou contrôle les finances (RLS de budget_mandat) ; honoraires (étape 3.1),
  // aussi pour qui les saisit (back-office). Module fermé : rien.
  const voitBudget = estResponsable || a("budget.gerer") || a("rentabilite.consulter");
  const peutSaisirHonoraires = a("honoraire.saisir");
  const voitFinances = (voitBudget || peutSaisirHonoraires) && (await moduleOuvert(db, "finances"));
  const peutGererBudget = !termine && (estResponsable || a("budget.gerer"));
  const annee = lireAnnee(recherche["annee"], aujourdhuiUtc());
  const finances =
    onglet === "finances" && voitFinances
      ? await lire(utilisateur, async (tx) => ({
          budget: voitBudget ? await chargerBudgetMandat(tx, mandat.id, annee) : null,
          // Étape 3.3 : la base ne rend rien à qui n'est ni responsable ni direction.
          rentabilite: voitBudget ? await chargerRentabiliteMandat(tx, mandat.id, annee) : null,
          honoraires: await chargerHonorairesMandat(tx, mandat.id, annee),
          prestations: (
            await tx.mandatPrestation.findMany({
              where: { mandatId: mandat.id },
              select: { prestation: { select: { id: true, libelle: true, ordre: true } } },
              orderBy: { prestation: { ordre: "asc" } },
            })
          ).map((p) => p.prestation),
        }))
      : null;
  const onglets = ONGLETS.filter(
    (o) =>
      (o !== "finances" || voitFinances) &&
      (o !== "demandes" || utilisateur.permissions.includes("demande.saisir")),
  );

  return (
    <section aria-labelledby="titre" className="mx-auto max-w-6xl space-y-6">
      <nav aria-label="Fil d'Ariane" className="text-muted-foreground text-sm">
        <Link href="/clients" className="hover:underline">
          Clients
        </Link>
        <span aria-hidden="true"> / </span>
        <Link
          href={`/clients/${mandat.client.id}?onglet=${mandat.entite.code}`}
          className="hover:underline"
        >
          {mandat.client.nom}
        </Link>
        <span aria-hidden="true"> / </span>
        <span aria-current="page">Mandat {mandat.numero}</span>
      </nav>
      <header className="space-y-6 rounded-2xl bg-white p-6 shadow-[0_1px_2px_rgba(0,0,0,0.04)] ring-1 ring-black/5">
        <div className="flex flex-wrap items-center gap-5">
          <PastilleModule module="mandats" taille="lg">
            <Briefcase />
          </PastilleModule>
          <div className="min-w-0 flex-1">
            <h1 id="titre" className="text-3xl">
              Mandat {mandat.numero}
              <Badge variant={VARIANTE_STATUT[mandat.statut]} className="ml-3 align-middle">
                {LIBELLES_STATUT_MANDAT[mandat.statut]}
              </Badge>
            </h1>
            <p className="text-muted-foreground mt-1 text-sm">
              {[
                `${mandat.client.nom} (${mandat.client.numeroGroupe})`,
                ENTITES_UI[mandat.entite.code].libelle,
                responsable
                  ? `responsable : ${nomCollaborateur(responsable.utilisateur)}`
                  : "sans responsable",
                mandat.debut ? `depuis le ${formaterDate(mandat.debut)}` : null,
                mandat.fin ? `jusqu'au ${formaterDate(mandat.fin)}` : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
            {mandat.motifStatut && mandat.statut !== "actif" ? (
              <p className="mt-1 text-sm">
                <span className="text-muted-foreground">Motif : </span>
                {mandat.motifStatut}
              </p>
            ) : null}
          </div>
        </div>
        <ParcoursMandat statut={mandat.statut} />
      </header>
      <Retours message={message} erreur={erreur} />

      <nav aria-label="Sections du mandat">
        <ul className="flex w-fit max-w-full flex-wrap gap-1 rounded-full bg-white p-1 shadow-[0_1px_2px_rgba(0,0,0,0.04)] ring-1 ring-black/5">
          {onglets.map((o) => (
            <li key={o}>
              <Link
                href={`/mandats/${mandat.id}?onglet=${o}`}
                aria-current={o === onglet ? "page" : undefined}
                className={cn(
                  "inline-block rounded-full px-4 py-1.5 text-sm font-medium transition-colors",
                  o === onglet
                    ? "bg-(--module-mandats) text-white"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted",
                )}
              >
                {LIBELLES_ONGLET[o]}
                {o === "prestations" ? ` (${mandat.prestations.length})` : null}
                {o === "equipe" ? ` (${mandat.membres.length})` : null}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {onglet === "apercu" && mandat.statut !== "termine" ? (
        <CompletudeMandat
          mandatId={mandat.id}
          manque={aCompleter(mandat)}
          peutModifier={peutModifier}
        />
      ) : null}
      {onglet === "apercu" ? (
        <>
          <Resume mandat={mandat} />
          {peutModifier && transitions.length > 0 ? (
            <CycleDeVie mandat={mandat} transitions={transitions} />
          ) : null}
          {peutModifier ? <FormulaireApercu mandat={mandat} /> : null}
        </>
      ) : null}
      {onglet === "prestations" ? (
        <Prestations mandat={mandat} peutModifier={peutModifier} catalogue={prestations} />
      ) : null}
      {onglet === "equipe" ? (
        <Equipe
          mandat={mandat}
          peutAttribuer={peutAttribuer}
          collaborateurs={collaborateurs}
          propositions={propositions}
          sansPrestation={prestationsNous.length === 0}
          propose={propose}
        />
      ) : null}
      {processus ? (
        <ProcessusMandat
          mandatId={mandat.id}
          peutLancer={peutLancer}
          aujourdhui={processus.aujourdhui}
          processus={processus.lances}
          modeles={processus.modeles}
          choix={processus.choix}
          apercu={processus.apercu}
          personnes={
            new Map<string, { prenom: string; nom: string }>([
              [utilisateur.id, { prenom: utilisateur.prenom, nom: utilisateur.nom }],
              ...mandat.membres.map((m): [string, { prenom: string; nom: string }] => [
                m.utilisateurId,
                m.utilisateur,
              ]),
            ])
          }
        />
      ) : null}
      {heures ? <HeuresMandat heures={heures} equipeComplete={equipeComplete} /> : null}
      {suivi ? <Suivi suivi={suivi} clientId={mandat.client.id} /> : null}
      {finances?.rentabilite ? (
        <RentabiliteMandat annee={annee} rentabilite={finances.rentabilite} />
      ) : null}
      {finances?.budget ? (
        <BudgetMandat
          mandatId={mandat.id}
          annee={annee}
          budget={finances.budget}
          peutGerer={peutGererBudget}
          modeFacturation={mandat.modeFacturation}
        />
      ) : null}
      {finances ? (
        <HonorairesMandat
          mandatId={mandat.id}
          annee={annee}
          honoraires={finances.honoraires}
          prestations={finances.prestations}
          peutSaisir={peutSaisirHonoraires}
          navigationAnnee={!finances.budget}
        />
      ) : onglet === "finances" ? (
        <p className="text-muted-foreground text-sm">
          Les finances de ce mandat sont réservées à son responsable, à la direction et au
          back-office.
        </p>
      ) : null}
      {onglet === "demandes" ? (
        <DemandesFiche
          cible={{ mandatId: mandat.id }}
          clientId={mandat.client.id}
          retour={`/mandats/${mandat.id}?onglet=demandes`}
          utilisateur={utilisateur}
        />
      ) : null}
      {onglet === "historique" ? <Historique lignes={historique} /> : null}
    </section>
  );
}

function Resume({ mandat }: { mandat: FicheMandat }) {
  const nous = nousNousOccuponsDe(
    mandat.prestations.map((p) => ({ realisePar: p.realisePar, libelle: p.prestation.libelle })),
  );
  const autres = mandat.prestations.filter((p) => p.realisePar !== "nous");
  return (
    <Card>
      <CardHeader>
        <CardTitle>Pour ce mandat, nous nous occupons de</CardTitle>
        <CardDescription>
          {nous.length > 0
            ? nous.join(", ")
            : "Aucune prestation réalisée par nous pour l'instant."}
          {autres.length > 0
            ? ` — par ailleurs : ${autres
                .map(
                  (p) =>
                    `${p.prestation.libelle} (${LIBELLES_REALISE_PAR[p.realisePar].toLowerCase()})`,
                )
                .join(", ")}.`
            : null}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <dl className="text-sm">
          <Ligne terme="Facturation">
            {mandat.modeFacturation ? LIBELLES_MODE_FACTURATION[mandat.modeFacturation] : "—"}
          </Ligne>
          <Ligne terme="Exercice">{libelleExercice(mandat.exerciceMoisDebut)}</Ligne>
          <Ligne terme="Fréquence comptable">
            {mandat.frequenceComptable ? LIBELLES_PERIODICITE[mandat.frequenceComptable] : "—"}
          </Ligne>
          <Ligne terme="TVA">
            {mandat.tvaAssujetti === null
              ? "Non renseigné"
              : mandat.tvaAssujetti
                ? [
                    "Assujetti",
                    mandat.tvaMethode ? LIBELLES_METHODE_TVA[mandat.tvaMethode] : null,
                    mandat.tvaContrePrestations
                      ? LIBELLES_CONTRE_PRESTATIONS[mandat.tvaContrePrestations]
                      : null,
                    mandat.tvaPeriodicite
                      ? `décompte ${LIBELLES_PERIODICITE[mandat.tvaPeriodicite].toLowerCase()}`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")
                : "Non assujetti"}
          </Ligne>
          <Ligne terme="Logiciels">
            {[
              mandat.logicielClient ? `client : ${mandat.logicielClient}` : null,
              mandat.logicielTenue ? `tenue : ${mandat.logicielTenue}` : null,
              mandat.logicielsRemarque,
            ]
              .filter(Boolean)
              .join(" · ") || "—"}
          </Ligne>
          <Ligne terme="Assurances">{LIBELLES_ASSURANCES[mandat.assurances]}</Ligne>
          {mandat.remarques ? (
            <Ligne terme="Remarques">
              <span className="whitespace-pre-line">{mandat.remarques}</span>
            </Ligne>
          ) : null}
          <Ligne terme="Créé">
            {formaterDate(mandat.createdAt)}
            {mandat.creePar ? ` par ${nomCollaborateur(mandat.creePar)}` : null}
          </Ligne>
        </dl>
      </CardContent>
    </Card>
  );
}

function CycleDeVie({
  mandat,
  transitions,
}: {
  mandat: FicheMandat;
  transitions: readonly StatutMandat[];
}) {
  const aujourdhui = jour(new Date());
  return (
    <Card id="statut">
      <CardHeader>
        <CardTitle>Statut</CardTitle>
        <CardDescription>
          {mandat.statut === "en_preparation"
            ? "Activer le mandat exige un responsable et une date de début."
            : "Suspendre, résilier ou terminer exige un motif ; terminer, une date de fin."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {transitions.map((statut) => (
          <form
            key={statut}
            action={changerStatut}
            className="grid items-end gap-3 sm:grid-cols-[1fr_10rem_auto]"
            aria-label={LIBELLES_ACTION_STATUT[statut]}
          >
            <input type="hidden" name="mandatId" value={mandat.id} />
            <input type="hidden" name="statut" value={statut} />
            {motifRequis(statut) ? (
              <Champ id={`motif-${statut}`} libelle={`Motif (${LIBELLES_STATUT_MANDAT[statut]})`}>
                <Input id={`motif-${statut}`} name="motif" required minLength={3} maxLength={500} />
              </Champ>
            ) : (
              <div />
            )}
            {statut === "actif" ? (
              <Champ id={`debut-${statut}`} libelle="Début">
                <Input
                  id={`debut-${statut}`}
                  name="debut"
                  type="date"
                  required
                  defaultValue={jour(mandat.debut) || aujourdhui}
                />
              </Champ>
            ) : statut === "termine" ? (
              <Champ id={`fin-${statut}`} libelle="Fin">
                <Input
                  id={`fin-${statut}`}
                  name="fin"
                  type="date"
                  required
                  defaultValue={aujourdhui}
                />
              </Champ>
            ) : (
              <div />
            )}
            <Button
              type="submit"
              variant={statut === "termine" || statut === "en_resiliation" ? "outline" : "default"}
            >
              {LIBELLES_ACTION_STATUT[statut]}
            </Button>
          </form>
        ))}
      </CardContent>
    </Card>
  );
}

function FormulaireApercu({ mandat }: { mandat: FicheMandat }) {
  return (
    <Card id="apercu">
      <CardHeader>
        <CardTitle>Modifier le mandat</CardTitle>
      </CardHeader>
      <CardContent>
        <form action={enregistrerApercu} className="grid items-end gap-4 sm:grid-cols-2">
          <input type="hidden" name="mandatId" value={mandat.id} />
          <Champ id="modeFacturation" libelle="Mode de facturation">
            <Choix
              id="modeFacturation"
              name="modeFacturation"
              valeur={mandat.modeFacturation}
              libelles={LIBELLES_MODE_FACTURATION}
              vide="Non renseigné"
            />
          </Champ>
          <Champ id="exerciceMoisDebut" libelle="Début de l'exercice">
            <NativeSelect
              id="exerciceMoisDebut"
              name="exerciceMoisDebut"
              defaultValue={String(mandat.exerciceMoisDebut)}
              className="w-full"
            >
              {MOIS.map((m, i) => (
                <NativeSelectOption key={m} value={String(i + 1)}>
                  {m}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Champ>
          <Champ id="frequenceComptable" libelle="Fréquence comptable">
            <Choix
              id="frequenceComptable"
              name="frequenceComptable"
              valeur={mandat.frequenceComptable}
              libelles={LIBELLES_PERIODICITE}
              vide="Non renseignée"
            />
          </Champ>
          <Champ id="assurances" libelle="Assurances">
            <Choix
              id="assurances"
              name="assurances"
              valeur={mandat.assurances}
              libelles={LIBELLES_ASSURANCES}
            />
          </Champ>
          <fieldset className="border-border grid gap-4 rounded-lg border p-3 sm:col-span-2 sm:grid-cols-2">
            <legend className="px-1 text-sm font-medium">TVA</legend>
            <Champ id="tvaAssujetti" libelle="Assujetti">
              <NativeSelect
                id="tvaAssujetti"
                name="tvaAssujetti"
                defaultValue={
                  mandat.tvaAssujetti === null ? "" : mandat.tvaAssujetti ? "oui" : "non"
                }
                className="w-full"
              >
                <NativeSelectOption value="">Non renseigné</NativeSelectOption>
                <NativeSelectOption value="oui">Oui</NativeSelectOption>
                <NativeSelectOption value="non">Non</NativeSelectOption>
              </NativeSelect>
            </Champ>
            <Champ id="tvaMethode" libelle="Méthode" aide="Seulement pour un client assujetti.">
              <Choix
                id="tvaMethode"
                name="tvaMethode"
                valeur={mandat.tvaMethode}
                libelles={LIBELLES_METHODE_TVA}
                vide="—"
              />
            </Champ>
            <Champ id="tvaContrePrestations" libelle="Contre-prestations">
              <Choix
                id="tvaContrePrestations"
                name="tvaContrePrestations"
                valeur={mandat.tvaContrePrestations}
                libelles={LIBELLES_CONTRE_PRESTATIONS}
                vide="—"
              />
            </Champ>
            <Champ id="tvaPeriodicite" libelle="Périodicité des décomptes">
              <Choix
                id="tvaPeriodicite"
                name="tvaPeriodicite"
                valeur={mandat.tvaPeriodicite}
                libelles={LIBELLES_PERIODICITE}
                vide="—"
              />
            </Champ>
          </fieldset>
          <Champ id="logicielClient" libelle="Logiciel du client">
            <Input
              id="logicielClient"
              name="logicielClient"
              defaultValue={mandat.logicielClient ?? ""}
              maxLength={120}
            />
          </Champ>
          <Champ id="logicielTenue" libelle="Logiciel de tenue (chez nous)">
            <Input
              id="logicielTenue"
              name="logicielTenue"
              defaultValue={mandat.logicielTenue ?? ""}
              maxLength={120}
            />
          </Champ>
          <div className="sm:col-span-2">
            <Champ id="logicielsRemarque" libelle="Remarque sur les logiciels">
              <Input
                id="logicielsRemarque"
                name="logicielsRemarque"
                defaultValue={mandat.logicielsRemarque ?? ""}
                maxLength={500}
              />
            </Champ>
          </div>
          <div className="sm:col-span-2">
            <Champ id="remarques" libelle="Remarques">
              <Textarea
                id="remarques"
                name="remarques"
                defaultValue={mandat.remarques ?? ""}
                maxLength={2000}
                rows={3}
              />
            </Champ>
          </div>
          <div>
            <Button type="submit">Enregistrer</Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function Prestations({
  mandat,
  peutModifier,
  catalogue,
}: {
  mandat: FicheMandat;
  peutModifier: boolean;
  catalogue: readonly { id: string; libelle: string }[];
}) {
  const presentes = new Set(mandat.prestations.map((p) => p.prestationId));
  const ajoutables = catalogue.filter((p) => !presentes.has(p.id));
  return (
    <Card>
      <CardHeader>
        <CardTitle>Prestations</CardTitle>
        <CardDescription>
          Ce que couvre le mandat et qui le fait : nous, le client ou un tiers.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {mandat.prestations.length === 0 ? (
          <p className="text-muted-foreground text-sm">Aucune prestation.</p>
        ) : (
          <Table aria-label="Prestations du mandat" className="[&_td]:whitespace-normal">
            <TableHeader>
              <TableRow>
                <TableHead>Prestation</TableHead>
                <TableHead>Réalisée par</TableHead>
                <TableHead>Fréquence</TableHead>
                <TableHead>Remarque</TableHead>
                {peutModifier ? <TableHead className="sr-only">Actions</TableHead> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {mandat.prestations.map((p) =>
                peutModifier ? (
                  <TableRow key={p.id}>
                    <TableCell>{p.prestation.libelle}</TableCell>
                    <TableCell colSpan={3}>
                      <form
                        action={modifierPrestation}
                        className="grid items-center gap-2 sm:grid-cols-[10rem_10rem_1fr_auto]"
                      >
                        <input type="hidden" name="mandatId" value={mandat.id} />
                        <input type="hidden" name="prestationId" value={p.prestationId} />
                        <NativeSelect
                          name="realisePar"
                          defaultValue={p.realisePar}
                          aria-label={`Réalisée par : ${p.prestation.libelle}`}
                        >
                          {Object.entries(LIBELLES_REALISE_PAR).map(([code, libelle]) => (
                            <NativeSelectOption key={code} value={code}>
                              {libelle}
                            </NativeSelectOption>
                          ))}
                        </NativeSelect>
                        <NativeSelect
                          name="frequence"
                          defaultValue={p.frequence ?? ""}
                          aria-label={`Fréquence : ${p.prestation.libelle}`}
                        >
                          <NativeSelectOption value="">—</NativeSelectOption>
                          {Object.entries(LIBELLES_PERIODICITE).map(([code, libelle]) => (
                            <NativeSelectOption key={code} value={code}>
                              {libelle}
                            </NativeSelectOption>
                          ))}
                        </NativeSelect>
                        <Input
                          name="remarque"
                          defaultValue={p.remarque ?? ""}
                          maxLength={500}
                          aria-label={`Remarque : ${p.prestation.libelle}`}
                        />
                        <Button type="submit" variant="outline" size="sm">
                          Enregistrer
                        </Button>
                      </form>
                    </TableCell>
                    <TableCell>
                      <form action={retirerPrestation}>
                        <input type="hidden" name="mandatId" value={mandat.id} />
                        <input type="hidden" name="id" value={p.id} />
                        <Button
                          type="submit"
                          variant="ghost"
                          size="sm"
                          aria-label={`Retirer ${p.prestation.libelle}`}
                        >
                          Retirer
                        </Button>
                      </form>
                    </TableCell>
                  </TableRow>
                ) : (
                  <TableRow key={p.id}>
                    <TableCell>{p.prestation.libelle}</TableCell>
                    <TableCell>{LIBELLES_REALISE_PAR[p.realisePar]}</TableCell>
                    <TableCell>{p.frequence ? LIBELLES_PERIODICITE[p.frequence] : "—"}</TableCell>
                    <TableCell>{p.remarque ?? "—"}</TableCell>
                  </TableRow>
                ),
              )}
            </TableBody>
          </Table>
        )}
        {peutModifier && ajoutables.length > 0 ? (
          <form
            action={ajouterPrestation}
            className="grid items-end gap-3 sm:grid-cols-[1fr_10rem_10rem_auto]"
            aria-label="Ajouter une prestation"
          >
            <input type="hidden" name="mandatId" value={mandat.id} />
            <Champ id="nouvelle-prestation" libelle="Ajouter une prestation">
              <NativeSelect
                id="nouvelle-prestation"
                name="prestationId"
                className="w-full"
                required
              >
                {ajoutables.map((p) => (
                  <NativeSelectOption key={p.id} value={p.id}>
                    {p.libelle}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Champ>
            <Champ id="nouvelle-realise-par" libelle="Réalisée par">
              <Choix
                id="nouvelle-realise-par"
                name="realisePar"
                valeur="nous"
                libelles={LIBELLES_REALISE_PAR}
              />
            </Champ>
            <Champ id="nouvelle-frequence" libelle="Fréquence">
              <Choix
                id="nouvelle-frequence"
                name="frequence"
                valeur={null}
                libelles={LIBELLES_PERIODICITE}
                vide="—"
              />
            </Champ>
            <Button type="submit">Ajouter</Button>
          </form>
        ) : null}
      </CardContent>
    </Card>
  );
}

function Equipe({
  mandat,
  peutAttribuer,
  collaborateurs,
  propositions,
  sansPrestation,
  propose,
}: {
  mandat: FicheMandat;
  peutAttribuer: boolean;
  collaborateurs: readonly { id: string; prenom: string; nom: string }[];
  propositions: readonly Candidat[];
  sansPrestation: boolean;
  propose: string | undefined;
}) {
  const membres = new Set(mandat.membres.map((m) => m.utilisateurId));
  const ajoutables = collaborateurs.filter((c) => !membres.has(c.id));
  const enCours = estEnCours(mandat.statut);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Équipe</CardTitle>
        <CardDescription>
          L&apos;équipe modifie le mandat ; le responsable et la direction changent l&apos;équipe et
          le clôturent.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {mandat.membres.length === 0 ? (
          <p className="text-muted-foreground text-sm">Aucun membre.</p>
        ) : (
          <Table aria-label="Équipe du mandat">
            <TableHeader>
              <TableRow>
                <TableHead>Collaborateur</TableHead>
                <TableHead>Rôle</TableHead>
                <TableHead>Depuis</TableHead>
                {peutAttribuer ? <TableHead className="sr-only">Actions</TableHead> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {mandat.membres.map((m) => (
                <TableRow key={m.id}>
                  <TableCell>
                    <Link href={`/collaborateurs/${m.utilisateurId}`} className="hover:underline">
                      {nomCollaborateur(m.utilisateur)}
                    </Link>
                    {m.utilisateur.actif ? null : (
                      <Badge variant="outline" className="ml-2">
                        Inactif
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell>{LIBELLES_ROLE_MEMBRE[m.role]}</TableCell>
                  <TableCell>{formaterDate(m.depuis)}</TableCell>
                  {peutAttribuer ? (
                    <TableCell className="text-right">
                      {m.role === "responsable" && enCours ? null : (
                        <form action={retirerMembre}>
                          <input type="hidden" name="mandatId" value={mandat.id} />
                          <input type="hidden" name="id" value={m.id} />
                          <Button
                            type="submit"
                            variant="ghost"
                            size="sm"
                            aria-label={`Retirer ${nomCollaborateur(m.utilisateur)}`}
                          >
                            Retirer
                          </Button>
                        </form>
                      )}
                    </TableCell>
                  ) : null}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        {peutAttribuer && collaborateurs.length > 0 ? (
          <div className="grid gap-6 sm:grid-cols-2">
            {ajoutables.length > 0 ? (
              <form action={ajouterMembre} className="space-y-3" aria-label="Ajouter un membre">
                <input type="hidden" name="mandatId" value={mandat.id} />
                <Champ id="nouveau-membre" libelle="Ajouter un membre">
                  <NativeSelect
                    // Remonté quand « Proposer » change la présélection (navigation sur la même page).
                    key={propose ?? "aucun"}
                    id="nouveau-membre"
                    name="utilisateurId"
                    className="w-full"
                    defaultValue={
                      propose && ajoutables.some((c) => c.id === propose) ? propose : undefined
                    }
                    required
                  >
                    {ajoutables.map((c) => (
                      <NativeSelectOption key={c.id} value={c.id}>
                        {c.nom} {c.prenom}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </Champ>
                <Champ id="nouveau-role" libelle="Rôle">
                  <NativeSelect
                    id="nouveau-role"
                    name="role"
                    defaultValue="collaborateur"
                    className="w-full"
                  >
                    <NativeSelectOption value="gestionnaire">Gestionnaire</NativeSelectOption>
                    <NativeSelectOption value="collaborateur">Collaborateur</NativeSelectOption>
                    <NativeSelectOption value="controleur">Contrôleur</NativeSelectOption>
                  </NativeSelect>
                </Champ>
                <Button type="submit">Ajouter</Button>
                <Propositions
                  id="propositions-membre"
                  candidats={propositions}
                  sansPrestation={sansPrestation}
                  lien={(uid) =>
                    `/mandats/${mandat.id}?onglet=equipe&propose=${uid}#nouveau-membre`
                  }
                />
              </form>
            ) : null}
            <form
              action={designerResponsable}
              className="space-y-3"
              aria-label="Désigner le responsable"
            >
              <input type="hidden" name="mandatId" value={mandat.id} />
              <Champ
                id="nouveau-responsable"
                libelle="Désigner le responsable"
                aide="L'ancien responsable reste dans l'équipe comme gestionnaire."
              >
                <NativeSelect
                  id="nouveau-responsable"
                  name="utilisateurId"
                  className="w-full"
                  defaultValue={mandat.membres.find((m) => m.role === "responsable")?.utilisateurId}
                  required
                >
                  {collaborateurs.map((c) => (
                    <NativeSelectOption key={c.id} value={c.id}>
                      {c.nom} {c.prenom}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </Champ>
              <Button type="submit" variant="outline">
                Désigner
              </Button>
            </form>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

const LIBELLES_RESSOURCE: Record<string, string> = {
  mandat: "Mandat",
  mandat_prestation: "Prestation",
  mandat_membre: "Équipe",
};
const LIBELLES_ACTION: Record<string, string> = {
  creation: "ajout",
  modification: "modification",
  suppression: "retrait",
};

function Historique({ lignes }: { lignes: Awaited<ReturnType<typeof chargerHistoriqueMandat>> }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Historique</CardTitle>
        <CardDescription>
          Modifications du mandat, de ses prestations et de son équipe, selon vos droits sur le
          journal.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {lignes.length === 0 ? (
          <p className="text-muted-foreground text-sm">Aucune ligne visible.</p>
        ) : (
          <Table aria-label="Historique du mandat" className="[&_td]:whitespace-normal">
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Auteur</TableHead>
                <TableHead>Changement</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {lignes.map((l) => {
                const champs = l.action === "modification" ? champsModifies(l.avant, l.apres) : [];
                return (
                  <TableRow key={l.id}>
                    <TableCell className="whitespace-nowrap">
                      {formaterDateHeure(l.horodatage)}
                    </TableCell>
                    <TableCell>
                      {l.utilisateur
                        ? nomCollaborateur(l.utilisateur)
                        : (l.acteurLibelle ?? l.acteurType)}
                    </TableCell>
                    <TableCell>
                      {LIBELLES_RESSOURCE[l.ressource] ?? l.ressource} :{" "}
                      {l.ressource === "mandat" && l.action === "creation"
                        ? "création"
                        : (LIBELLES_ACTION[l.action] ?? l.action)}
                      {champs.length > 0 ? ` (${champs.join(", ")})` : null}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

/** Processus du mandat, modèles lançables, et aperçu du lancement demandé. */
async function chargerProcessusOnglet(
  utilisateur: UtilisateurConnecte,
  mandat: FicheMandat,
  demande: z.infer<typeof schemaLancer>,
  peutLancer: boolean,
) {
  const aujourdhui = aujourdhuiUtc();
  return lire(utilisateur, async (tx) => {
    const lances = await chargerProcessusMandat(tx, mandat.id);
    const modeles = peutLancer ? await chargerModelesLancables(tx, mandat.entiteId) : [];
    const choix = modeles.find((m) => m.id === demande.lancer) ?? null;
    let apercu: Apercu | null = null;
    if (choix && demande.periode) {
      const resultat = await previsualiserLancement(
        tx,
        utilisateur,
        { mandatId: mandat.id, modeleId: choix.id, periode: demande.periode },
        aujourdhui,
      );
      apercu = resultat.ok
        ? {
            ok: true,
            modeleId: choix.id,
            periode: demande.periode,
            taches: resultat.plan.taches,
            ignorees: resultat.plan.ignorees,
          }
        : resultat;
    }
    return { aujourdhui, lances, modeles, choix, apercu };
  });
}

function Suivi({
  suivi,
  clientId,
}: {
  suivi: Awaited<ReturnType<typeof chargerSuiviMandat>>;
  clientId: string;
}) {
  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>Tâches</CardTitle>
          <CardDescription>
            Rattachées au mandat ; une tâche fiduciaire du client s&apos;y rattache à sa création.{" "}
            <Link href={`/clients/${clientId}?onglet=taches`} className="underline">
              Tâches du client
            </Link>
          </CardDescription>
        </CardHeader>
        <CardContent>
          {suivi.taches.length === 0 ? (
            <p className="text-muted-foreground text-sm">Aucune tâche rattachée.</p>
          ) : (
            <Table aria-label="Tâches du mandat" className="[&_td]:whitespace-normal">
              <TableHeader>
                <TableRow>
                  <TableHead>Tâche</TableHead>
                  <TableHead>Échéance</TableHead>
                  <TableHead>Statut</TableHead>
                  <TableHead>Responsable</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {suivi.taches.map((t) => (
                  <TableRow key={t.id}>
                    <TableCell>
                      <Link href={`/taches/${t.id}`} className="underline">
                        {t.titre}
                      </Link>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      {t.echeance ? formaterDate(t.echeance) : "—"}
                    </TableCell>
                    <TableCell>{LIBELLES_STATUT_TACHE[t.statut]}</TableCell>
                    <TableCell>{nomCollaborateur(t.responsable)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Échéances</CardTitle>
          <CardDescription>
            <Link href={`/clients/${clientId}?onglet=fiduciaire`} className="underline">
              Dossier fiduciaire du client
            </Link>
          </CardDescription>
        </CardHeader>
        <CardContent>
          {suivi.echeances.length === 0 ? (
            <p className="text-muted-foreground text-sm">Aucune échéance rattachée.</p>
          ) : (
            <Table aria-label="Échéances du mandat" className="[&_td]:whitespace-normal">
              <TableHeader>
                <TableRow>
                  <TableHead>Échéance</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Statut</TableHead>
                  <TableHead>Responsable</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {suivi.echeances.map((e) => (
                  <TableRow key={e.id}>
                    <TableCell>
                      {e.libelle}
                      <span className="text-muted-foreground block text-xs">
                        {LIBELLES_TYPE_ECHEANCE[e.type]}
                      </span>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">{formaterDate(e.date)}</TableCell>
                    <TableCell>{LIBELLES_STATUT_ECHEANCE[e.statut]}</TableCell>
                    <TableCell>{nomCollaborateur(e.responsable)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
