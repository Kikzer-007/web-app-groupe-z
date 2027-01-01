import type { Metadata } from "next";
import { PROPOSITIONS_MAX } from "@/lib/affectation/regles";
import { equipeDe, proposerAffectation } from "@/lib/affectation/service";
import { aCompleter } from "@/lib/mandats/portefeuille";
import { Briefcase, Lock } from "lucide-react";
import { CompletudeMandat } from "@/components/mandats/completude-mandat";
import { ParcoursMandat } from "@/components/mandats/parcours-mandat";
import { PastilleModule } from "@/components/ui/module";
import Link from "next/link";
import { DemandesFiche } from "@/components/demandes/demandes-fiche";
import { notFound } from "next/navigation";
import { z } from "zod";
import { lireRetours, Retours } from "@/components/administration/retours";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { StatutMandat } from "@/generated/prisma/enums";
import { ENTITES_UI } from "@/lib/auth/libelles";
import { exiger } from "@/lib/authz";
import { transactionPour } from "@/lib/db";
import { formaterDate, formaterDateHeure, nomCollaborateur } from "@/lib/format";
import {
  champsModifies,
  libelleExercice,
  LIBELLES_ASSURANCES,
  LIBELLES_CONTRE_PRESTATIONS,
  LIBELLES_METHODE_TVA,
  LIBELLES_MODE_FACTURATION,
  LIBELLES_PERIODICITE,
  LIBELLES_REALISE_PAR,
  LIBELLES_STATUT_MANDAT,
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
import { EquipeMandat } from "@/components/mandats/equipe-mandat";
import { ModifierMandat } from "@/components/mandats/modifier-mandat";
import { PrestationsMandat } from "@/components/mandats/prestations-mandat";
import { ProchaineEtapeMandat } from "@/components/mandats/prochaine-etape-mandat";
import { StatutMandatCarte } from "@/components/mandats/statut-mandat";

export const metadata: Metadata = { title: "Mandat" };

// MAN-16 : cinq onglets. Les demandes rejoignent le suivi, l'historique l'aperçu ;
// les anciennes adresses (`?onglet=demandes`, `?onglet=historique`) y mènent encore.
const ONGLETS = ["apercu", "prestations", "equipe", "suivi", "finances"] as const;
type Onglet = (typeof ONGLETS)[number];
const LIBELLES_ONGLET: Record<Onglet, string> = {
  apercu: "Aperçu",
  prestations: "Prestations",
  equipe: "Équipe",
  suivi: "Suivi",
  finances: "Finances",
};
const ANCIENS_ONGLETS: Readonly<Record<string, Onglet>> = {
  demandes: "suivi",
  historique: "apercu",
};

const schemaParams = z.object({ id: z.uuid() });
const schemaRecherche = z.object({
  onglet: z
    .preprocess((v) => (typeof v === "string" ? (ANCIENS_ONGLETS[v] ?? v) : v), z.enum(ONGLETS))
    .catch("apercu"),
  /** FMS lot 4, étape 4.3 : personne présélectionnée par l'aide à l'affectation. */
  propose: z.uuid().optional().catch(undefined),
  /** « Compléter les informations » : ouvre la fenêtre de modification au chargement. */
  modifier: z.literal("1").optional().catch(undefined),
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

function Ligne({ terme, children }: { terme: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(8rem,12rem)_1fr] gap-2 py-1">
      <dt className="text-muted-foreground">{terme}</dt>
      <dd className="min-w-0 [overflow-wrap:anywhere]">{children}</dd>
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
  const { onglet, propose, modifier } = schemaRecherche.parse(recherche);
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

  const manque = aCompleter(mandat);
  // MAN-19 : dire pourquoi la fiche est en lecture seule.
  const lectureSeule = termine
    ? "Mandat terminé : il ne se modifie plus."
    : peutModifier
      ? null
      : estMembre
        ? "Lecture seule : votre rôle ne permet pas de modifier ce mandat."
        : `Lecture seule : vous n'êtes pas dans l'équipe de ce mandat. Responsable : ${
            responsable ? nomCollaborateur(responsable.utilisateur) : "à désigner"
          }.`;

  const [prestations, collaborateurs, historique] = await Promise.all([
    onglet === "prestations" && peutModifier ? prestationsEntite(db, mandat.entiteId) : [],
    onglet === "equipe" && peutAttribuer ? collaborateursEntite(db, mandat.entiteId) : [],
    onglet === "apercu" ? chargerHistoriqueMandat(db, mandat.id) : [],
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
  const onglets = ONGLETS.filter((o) => o !== "finances" || voitFinances);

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
            <p className="text-muted-foreground mt-1 text-sm [overflow-wrap:anywhere]">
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
              <p className="mt-1 text-sm [overflow-wrap:anywhere]">
                <span className="text-muted-foreground">Motif : </span>
                {mandat.motifStatut}
              </p>
            ) : null}
          </div>
        </div>
        <ParcoursMandat statut={mandat.statut} />
        {lectureSeule ? (
          <p className="text-muted-foreground flex items-center gap-2 text-sm">
            <Lock aria-hidden="true" className="size-4 shrink-0" />
            {lectureSeule}
          </p>
        ) : null}
      </header>
      <ProchaineEtapeMandat
        mandat={mandat}
        peutActiver={peutModifier && transitions.includes("actif")}
        peutModifier={peutModifier}
        manque={manque}
      />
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
        <CompletudeMandat mandatId={mandat.id} manque={manque} peutModifier={peutModifier} />
      ) : null}
      {onglet === "apercu" ? (
        <>
          <Resume
            mandat={mandat}
            modifier={
              peutModifier ? (
                // Remontée quand « Compléter » ajoute `?modifier=1` : la fenêtre s'ouvre alors.
                <ModifierMandat
                  key={modifier ? "ouvert" : "ferme"}
                  mandat={mandat}
                  ouvrirAuChargement={modifier === "1"}
                />
              ) : null
            }
          />
          {peutModifier && transitions.length > 0 ? (
            <StatutMandatCarte mandat={mandat} transitions={transitions} />
          ) : null}
        </>
      ) : null}
      {onglet === "prestations" ? (
        <PrestationsMandat mandat={mandat} peutModifier={peutModifier} catalogue={prestations} />
      ) : null}
      {onglet === "equipe" ? (
        <EquipeMandat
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
      {onglet === "suivi" && utilisateur.permissions.includes("demande.saisir") ? (
        <DemandesFiche
          cible={{ mandatId: mandat.id }}
          clientId={mandat.client.id}
          retour={`/mandats/${mandat.id}?onglet=suivi`}
          utilisateur={utilisateur}
        />
      ) : null}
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
      {onglet === "apercu" ? <Historique lignes={historique} /> : null}
    </section>
  );
}

function Resume({ mandat, modifier }: { mandat: FicheMandat; modifier: React.ReactNode }) {
  const nous = nousNousOccuponsDe(
    mandat.prestations.map((p) => ({ realisePar: p.realisePar, libelle: p.prestation.libelle })),
  );
  const autres = mandat.prestations.filter((p) => p.realisePar !== "nous");
  return (
    <Card id="apercu">
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1 space-y-1.5">
          <CardTitle>Pour ce mandat, nous nous occupons de</CardTitle>
          <CardDescription className="[overflow-wrap:anywhere]">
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
        </div>
        {modifier}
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
          <p className="text-muted-foreground text-sm">
            Aucune modification visible : le journal ne montre que ce que vos droits permettent.
          </p>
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
                    <TableCell className="[overflow-wrap:anywhere]">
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
                    <TableCell className="[overflow-wrap:anywhere]">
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
