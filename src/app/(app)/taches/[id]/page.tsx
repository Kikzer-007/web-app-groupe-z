import type { Metadata } from "next";
import Link from "next/link";
import { libellePeriode } from "@/lib/processus/regles";
import { notFound } from "next/navigation";
import { z } from "zod";
import {
  Check,
  CornerDownRight,
  Hourglass,
  Link2,
  ListChecks,
  MessageSquare,
  Pencil,
  Plus,
  Trash2,
  Unlink,
} from "lucide-react";
import { lireRetours, Retours } from "@/components/administration/retours";
import { AnnulerTache, ChampsStatut } from "@/components/taches/actions-tache";
import { BandeauEtapeTache } from "@/components/taches/bandeau-etape-tache";
import { FormulaireTache } from "@/components/taches/formulaire-tache";
import { TempsTache } from "@/components/temps/temps-tache";
import { BoutonEnvoi } from "@/components/ui/bouton-envoi";
import { Fenetre } from "@/components/ui/fenetre";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PastilleModule, couleursModule } from "@/components/ui/module";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import type { TacheStatut } from "@/generated/prisma/enums";
import { ENTITES_UI } from "@/lib/auth/libelles";
import { Propositions } from "@/components/affectation/propositions";
import { EncartControle } from "@/components/qualite/encart-controle";
import { EncartCorrection } from "@/components/qualite/encart-correction";
import {
  chargerControleTache,
  chargerCorrection,
  peutChangerControleRequis,
} from "@/lib/qualite/service";
import { PROPOSITIONS_MAX } from "@/lib/affectation/regles";
import { contexteTache, proposerAffectation, proposerControleurs } from "@/lib/affectation/service";
import { exiger } from "@/lib/authz";
import { transactionPour } from "@/lib/db";
import { formaterDate, formaterDateHeure, nomCollaborateur } from "@/lib/format";
import {
  aujourdhuiUtc,
  commentaireModifiable,
  dureeEnHeures,
  estClose,
  estEchue,
  formaterDuree,
  joursDepuis,
  LIBELLES_PRIORITE,
  LIBELLES_STATUT_TACHE,
  libelleTransition,
  PRIORITES,
  transitionsDepuis,
} from "@/lib/taches/regles";
import {
  chargerCollaborateurs,
  chargerTache,
  chargerTachesBloquantesPossibles,
} from "@/lib/taches/service";
import { chargerTempsTache, lire as lireTemps } from "@/lib/temps/service";
import {
  ajouterDependanceAction,
  changerControleRequisAction,
  changerStatutTacheAction,
  demanderControleAction,
  enregistrerControleAction,
  traiterAnomalieAction,
  commenterTacheAction,
  creerTacheAction,
  modifierCommentaireAction,
  modifierTacheAction,
  retirerDependanceAction,
  supprimerCommentaireAction,
} from "../actions";

export const metadata: Metadata = { title: "Tâche" };

const schemaParams = z.object({ id: z.uuid() });

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const VARIANTE_STATUT: Record<TacheStatut, "default" | "secondary" | "outline" | "destructive"> = {
  a_faire: "outline",
  en_cours: "default",
  en_attente: "secondary",
  attente_client: "secondary",
  terminee: "secondary",
  annulee: "outline",
};

const jour = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : "");

function Ligne({ terme, children }: { terme: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[10rem_1fr] gap-2 py-1">
      <dt className="text-muted-foreground">{terme}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function Champ({
  id,
  libelle,
  aide,
  className,
  children,
}: {
  id: string;
  libelle: string;
  aide?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={`space-y-1.5 ${className ?? ""}`}>
      <Label htmlFor={id}>{libelle}</Label>
      {children}
      {aide ? (
        <p id={`${id}-aide`} className="text-muted-foreground text-xs">
          {aide}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Fiche d'une tâche (FMS lot 2, étape 2.1) : détail, changement de statut,
 * modification et réassignation, dépendances, commentaires. La base ne renvoie
 * la tâche que si l'utilisateur la voit (RLS) et tranche chaque écriture.
 */
export default async function PageTache({ params, searchParams }: Props) {
  const lu = schemaParams.safeParse(await params);
  if (!lu.success) {
    notFound();
  }
  const chemin = `/taches/${lu.data.id}`;
  const { db, utilisateur } = await exiger("tache.gerer", chemin);
  const tache = await chargerTache(db, lu.data.id);
  if (!tache) {
    notFound();
  }
  const recherche = await searchParams;
  const { message, erreur } = lireRetours(recherche);
  const propose = z.uuid().safeParse(recherche["propose"]).data;
  const close = estClose(tache.statut);
  const [collaborateurs, possibles] = await Promise.all([
    chargerCollaborateurs(db),
    close
      ? Promise.resolve([])
      : chargerTachesBloquantesPossibles(
          db,
          tache,
          tache.bloqueePar.map((d) => d.bloqueePar.id),
        ),
  ]);
  const peutSaisirTemps = utilisateur.permissions.includes("temps.saisir");
  const temps = peutSaisirTemps
    ? await lireTemps(utilisateur, (tx) => chargerTempsTache(tx, tache.id, utilisateur.id))
    : [];
  const responsables =
    tache.responsable && !collaborateurs.some((c) => c.id === tache.responsableId)
      ? [tache.responsable, ...collaborateurs]
      : collaborateurs;

  // FMS lot 4, étape 4.3 : aide à la réassignation (prestation, équipe du responsable du mandat).
  const affectation = close
    ? null
    : await transactionPour(utilisateur.contexte, async (tx) => {
        const ctx = await contexteTache(tx, tache);
        return {
          sansPrestation: ctx.prestationIds.length === 0,
          candidats: await proposerAffectation(tx, {
            ...ctx,
            parmi: responsables.map((c) => c.id),
            exclure: [tache.responsableId],
            aujourdhui: aujourdhuiUtc(),
            limite: PROPOSITIONS_MAX,
          }),
        };
      });

  // FMS lot 5, étape 5.0 : contrôle à quatre yeux (droits et blocage vérifiés en base).
  const qualite = await transactionPour(utilisateur.contexte, async (tx) => {
    const [controle, correction, peutChanger] = await Promise.all([
      chargerControleTache(tx, tache),
      chargerCorrection(tx, tache.id),
      close ? false : peutChangerControleRequis(tx, tache, utilisateur),
    ]);
    const listes = peutChanger
      ? await tx.checklistModele.findMany({
          where: { actif: true },
          orderBy: { libelle: "asc" },
          select: { id: true, libelle: true },
        })
      : [];
    return {
      controle,
      controleurs:
        controle && !close && controle.etat !== "valide"
          ? await proposerControleurs(tx, tache, aujourdhuiUtc())
          : [],
      correction,
      reglage: peutChanger ? { listes, checklistId: tache.checklistId } : undefined,
    };
  });
  const traiter = {
    utilisateurId: utilisateur.id,
    tout: utilisateur.permissions.includes("qualite.consulter"),
  };
  const terminaisonBloquee = qualite.controle !== null && qualite.controle.etat !== "valide";
  const transitions = transitionsDepuis(tache.statut);
  const estResponsable = tache.responsableId === utilisateur.id;
  // Bandeau « Prochaine étape » : remplace le bouton « Terminer » grisé tant
  // que le contrôle à quatre yeux n'est pas validé.
  const etapeControle =
    terminaisonBloquee && !close && qualite.controle
      ? qualite.controle.etat === "demande"
        ? qualite.controle.peutControler
          ? {
              titre: "contrôler la tâche",
              detail:
                "Répondez à chaque point dans l'encart « Contrôle », puis validez ou renvoyez à corriger.",
              demander: false,
            }
          : {
              titre: "attendre le contrôle",
              detail:
                "Une autre personne vérifie le travail. La tâche pourra être terminée après sa validation.",
              demander: false,
            }
        : estResponsable
          ? {
              titre:
                qualite.controle.etat === "a_corriger"
                  ? "corriger, puis redemander le contrôle"
                  : "demander le contrôle",
              detail:
                "Quand le travail est prêt, une autre personne le vérifie ; vous pourrez ensuite terminer la tâche.",
              demander: true,
            }
          : {
              titre: "attendre la demande de contrôle",
              detail: `${nomCollaborateur(tache.responsable)} demande le contrôle quand le travail est prêt ; la tâche se termine après sa validation.`,
              demander: false,
            }
      : null;

  const maintenant = new Date();
  const aujourdhui = aujourdhuiUtc(maintenant);
  const echue = estEchue(tache, aujourdhui);
  const bloquantesOuvertes = tache.bloqueePar.filter((d) => !estClose(d.bloqueePar.statut));
  const joursClient = tache.attenteClientDepuis
    ? joursDepuis(aujourdhuiUtc(tache.attenteClientDepuis), aujourdhui)
    : null;

  return (
    <section
      aria-labelledby="titre"
      className="mx-auto max-w-6xl space-y-6"
      style={couleursModule("taches")}
    >
      <nav aria-label="Fil d'Ariane" className="text-muted-foreground text-sm">
        <Link href="/taches" className="hover:underline">
          Mes tâches
        </Link>
        <span aria-hidden="true"> / </span>
        <span aria-current="page">{tache.titre}</span>
      </nav>

      <header className="space-y-4 rounded-2xl bg-white p-6 shadow-[0_1px_2px_rgba(0,0,0,0.04)] ring-1 ring-black/5">
        <div className="flex flex-wrap items-start gap-5">
          <PastilleModule module="taches" taille="lg">
            <ListChecks />
          </PastilleModule>
          <div className="min-w-0 flex-1">
            <h1 id="titre" className="text-3xl">
              {tache.titre}
              <Badge variant={VARIANTE_STATUT[tache.statut]} className="ml-3 align-middle">
                {LIBELLES_STATUT_TACHE[tache.statut]}
              </Badge>
            </h1>
            <p className="text-muted-foreground mt-1 text-sm">
              {[
                `responsable : ${nomCollaborateur(tache.responsable)}`,
                tache.echeance
                  ? `${echue ? "échue depuis le" : "échéance le"} ${formaterDate(tache.echeance)}`
                  : "sans échéance",
                tache.entite ? ENTITES_UI[tache.entite.code].libelle : "Groupe",
              ].join(" · ")}
            </p>
          </div>
        </div>
        {etapeControle ? (
          <BandeauEtapeTache
            titre={etapeControle.titre}
            detail={etapeControle.detail}
            action={
              etapeControle.demander ? (
                <form action={demanderControleAction}>
                  <input type="hidden" name="retour" value={chemin} />
                  <input type="hidden" name="tacheId" value={tache.id} />
                  <BoutonEnvoi libelleEnCours="Demande…">Demander le contrôle</BoutonEnvoi>
                </form>
              ) : undefined
            }
          />
        ) : null}
        <div
          className="flex flex-wrap items-center gap-2"
          aria-label="Actions sur la tâche"
          role="group"
        >
          {transitions.includes("terminee") && !terminaisonBloquee ? (
            <form action={changerStatutTacheAction}>
              <ChampsStatut tache={tache} retour={chemin} vers="terminee" />
              <BoutonEnvoi libelleEnCours="Terminer…">
                <Check aria-hidden="true" />
                Terminer
              </BoutonEnvoi>
            </form>
          ) : null}
          {transitions
            .filter((vers) => vers !== "terminee" && vers !== "annulee")
            .map((vers) => (
              <form key={vers} action={changerStatutTacheAction}>
                <ChampsStatut tache={tache} retour={chemin} vers={vers} />
                <BoutonEnvoi variant="outline">{libelleTransition(tache.statut, vers)}</BoutonEnvoi>
              </form>
            ))}
          <Fenetre
            declencheur={{
              libelle: "Modifier",
              icone: <Pencil aria-hidden="true" />,
              variante: "outline",
            }}
            titre="Modifier la tâche"
            description="Le nouveau responsable retrouve la tâche dans ses tâches ; vous la voyez dans « Confiées à d'autres » si vous l'avez créée."
            action={modifierTacheAction}
            cache={
              <>
                <input type="hidden" name="retour" value={chemin} />
                <input type="hidden" name="tacheId" value={tache.id} />
              </>
            }
            libelleValider="Enregistrer"
            libelleEnCours="Enregistrement…"
            ouvrirAuChargement={Boolean(propose)}
            large
          >
            <div className="grid gap-4 md:grid-cols-2">
              <Champ id="modif-titre" libelle="Titre" className="md:col-span-2">
                <Input
                  id="modif-titre"
                  name="titre"
                  defaultValue={tache.titre}
                  required
                  maxLength={200}
                />
              </Champ>
              <Champ id="modif-responsable" libelle="Responsable">
                <NativeSelect
                  // Remonté quand « Proposer » change la présélection (navigation sur la même page).
                  key={propose ?? "aucun"}
                  id="modif-responsable"
                  name="responsableId"
                  defaultValue={
                    propose && responsables.some((c) => c.id === propose)
                      ? propose
                      : tache.responsableId
                  }
                  className="w-full"
                >
                  {responsables.map((c) => (
                    <NativeSelectOption key={c.id} value={c.id}>
                      {c.prenom} {c.nom}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </Champ>
              <Champ id="modif-priorite" libelle="Priorité">
                <NativeSelect
                  id="modif-priorite"
                  name="priorite"
                  defaultValue={tache.priorite}
                  className="w-full"
                >
                  {PRIORITES.map((p) => (
                    <NativeSelectOption key={p} value={p}>
                      {LIBELLES_PRIORITE[p]}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </Champ>
              <Champ id="modif-echeance" libelle="Échéance">
                <Input
                  id="modif-echeance"
                  name="echeance"
                  type="date"
                  defaultValue={jour(tache.echeance)}
                />
              </Champ>
              <Champ
                id="modif-duree"
                libelle="Durée prévue (heures)"
                aide="Au quart d'heure : 0,25, 1,5 ou 1:30."
              >
                <Input
                  id="modif-duree"
                  name="dureePrevue"
                  inputMode="decimal"
                  aria-describedby="modif-duree-aide"
                  defaultValue={
                    tache.dureePrevueMinutes ? dureeEnHeures(tache.dureePrevueMinutes) : ""
                  }
                />
              </Champ>
              <Champ
                id="modif-delai"
                libelle="Délai au déblocage (jours ouvrables)"
                aide="Quand la dernière tâche bloquante se termine, l'échéance devient ce nombre de jours ouvrables plus tard."
                className="md:col-span-2"
              >
                <Input
                  id="modif-delai"
                  name="delaiDeblocage"
                  type="number"
                  min={0}
                  max={365}
                  aria-describedby="modif-delai-aide"
                  defaultValue={tache.delaiDeblocageJours ?? ""}
                />
              </Champ>
              <Champ id="modif-description" libelle="Description" className="md:col-span-2">
                <Textarea
                  id="modif-description"
                  name="description"
                  rows={3}
                  maxLength={5000}
                  defaultValue={tache.description ?? ""}
                />
              </Champ>
            </div>
            {affectation ? (
              <Propositions
                id="propositions-responsable"
                titre="Propositions de responsable"
                candidats={affectation.candidats}
                sansPrestation={affectation.sansPrestation}
                lien={(uid) => `${chemin}?propose=${uid}`}
              />
            ) : null}
          </Fenetre>
          <FormulaireTache
            action={creerTacheAction}
            retour={chemin}
            prefixe="suite"
            titre="Créer une suite"
            declencheur={{
              libelle: "Créer une suite",
              icone: <CornerDownRight aria-hidden="true" />,
              variante: "outline",
            }}
            clientId={tache.client?.id}
            clientLibelle={
              tache.client ? `${tache.client.nom} (${tache.client.numeroGroupe})` : undefined
            }
            mandatId={tache.mandat?.id}
            mandatLibelle={tache.mandat?.numero}
            entites={utilisateur.entites}
            entiteParDefaut={
              tache.entite && utilisateur.entites.includes(tache.entite.code)
                ? tache.entite.code
                : ""
            }
            collaborateurs={responsables}
            responsableParDefaut={tache.responsableId}
          />
          {transitions.includes("annulee") ? (
            <AnnulerTache
              tache={tache}
              retour={chemin}
              action={changerStatutTacheAction}
              taille="default"
            />
          ) : null}
        </div>
        {tache.statut === "en_attente" ? (
          <p className="bg-muted rounded-lg px-3 py-2 text-sm">
            En attente de {bloquantesOuvertes.length} tâche
            {bloquantesOuvertes.length > 1 ? "s" : ""} : elle repassera « à faire » dès que
            {bloquantesOuvertes.length > 1 ? " elles seront terminées" : " celle-ci sera terminée"}
            {tache.delaiDeblocageJours !== null
              ? `, avec une échéance à ${tache.delaiDeblocageJours} jour${tache.delaiDeblocageJours > 1 ? "s" : ""} ouvrable${tache.delaiDeblocageJours > 1 ? "s" : ""}`
              : ""}
            .
          </p>
        ) : null}
        {tache.statut === "attente_client" && tache.attenteClientDepuis ? (
          <p className="flex items-center gap-2 rounded-lg bg-(--module-echeances-teinte) px-3 py-2 text-sm">
            <Hourglass aria-hidden="true" className="size-4 text-(--module-echeances)" />
            Chez le client depuis le {formaterDate(tache.attenteClientDepuis)}
            {joursClient ? ` (${joursClient} jour${joursClient > 1 ? "s" : ""})` : ""}. Cette
            attente ne compte pas dans le retard.
          </p>
        ) : null}
      </header>
      <Retours message={message} erreur={erreur} />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>Détail</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="text-sm">
                <Ligne terme="Client">
                  {tache.client ? (
                    <Link href={`/clients/${tache.client.id}`} className="underline">
                      {tache.client.nom} ({tache.client.numeroGroupe})
                    </Link>
                  ) : (
                    "Aucun (tâche interne)"
                  )}
                </Ligne>
                {tache.mandat ? (
                  <Ligne terme="Mandat">
                    <Link href={`/mandats/${tache.mandat.id}`} className="underline">
                      {tache.mandat.numero}
                    </Link>
                  </Ligne>
                ) : null}
                {tache.processus ? (
                  <Ligne terme="Processus">
                    <Link
                      href={`/taches?vue=liste&portee=toutes&processus=${tache.processus.id}`}
                      className="underline"
                    >
                      {tache.processus.modele.libelle}, {libellePeriode(tache.processus.periode)}
                    </Link>
                  </Ligne>
                ) : null}
                <Ligne terme="Priorité">{LIBELLES_PRIORITE[tache.priorite]}</Ligne>
                <Ligne terme="Durée prévue">
                  {tache.dureePrevueMinutes ? formaterDuree(tache.dureePrevueMinutes) : "—"}
                </Ligne>
                <Ligne terme="Créée">
                  le {formaterDateHeure(tache.createdAt)}
                  {tache.creePar ? ` par ${nomCollaborateur(tache.creePar)}` : ""}
                  {tache.declenchement ? ` (règle « ${tache.declenchement.regle.libelle} »)` : ""}
                </Ligne>
                {tache.debloqueeLe ? (
                  <Ligne terme="Débloquée">le {formaterDateHeure(tache.debloqueeLe)}</Ligne>
                ) : null}
                {tache.termineeLe ? (
                  <Ligne terme="Terminée">le {formaterDateHeure(tache.termineeLe)}</Ligne>
                ) : null}
              </dl>
              {tache.description ? (
                <p className="mt-4 text-sm whitespace-pre-line">{tache.description}</p>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <MessageSquare aria-hidden="true" className="size-4" />
                Commentaires
              </CardTitle>
              <CardDescription>
                Visibles par tous ceux qui voient la tâche. Vous pouvez corriger ou effacer le vôtre
                pendant 15 minutes.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {tache.commentaires.length === 0 ? (
                <p className="text-muted-foreground text-sm">Aucun commentaire.</p>
              ) : (
                <ol className="space-y-3" aria-label="Commentaires de la tâche">
                  {tache.commentaires.map((c) => {
                    const modifiable = commentaireModifiable(c, utilisateur.id, maintenant);
                    return (
                      <li key={c.id} className="bg-muted/50 rounded-lg px-3 py-2.5 text-sm">
                        <p className="text-muted-foreground text-xs">
                          <span className="text-foreground font-medium">
                            {nomCollaborateur(c.auteur)}
                          </span>{" "}
                          · {formaterDateHeure(c.createdAt)}
                          {c.updatedAt.getTime() - c.createdAt.getTime() > 1000 ? " · modifié" : ""}
                        </p>
                        <p className="mt-1 whitespace-pre-line">{c.texte}</p>
                        {modifiable ? (
                          <details className="mt-2">
                            <summary className="text-muted-foreground cursor-pointer text-xs underline">
                              Modifier ou effacer
                            </summary>
                            <form action={modifierCommentaireAction} className="mt-2 space-y-2">
                              <input type="hidden" name="retour" value={chemin} />
                              <input type="hidden" name="commentaireId" value={c.id} />
                              <Label htmlFor={`commentaire-${c.id}`} className="sr-only">
                                Texte du commentaire
                              </Label>
                              <Textarea
                                id={`commentaire-${c.id}`}
                                name="texte"
                                defaultValue={c.texte}
                                rows={3}
                                maxLength={5000}
                                required
                              />
                              <Button type="submit" size="sm" variant="outline">
                                Enregistrer
                              </Button>
                            </form>
                            <form action={supprimerCommentaireAction} className="mt-2">
                              <input type="hidden" name="retour" value={chemin} />
                              <input type="hidden" name="commentaireId" value={c.id} />
                              <Button type="submit" size="sm" variant="ghost">
                                <Trash2 aria-hidden="true" />
                                Effacer le commentaire
                              </Button>
                            </form>
                          </details>
                        ) : null}
                      </li>
                    );
                  })}
                </ol>
              )}
              <form action={commenterTacheAction} className="space-y-2">
                <input type="hidden" name="retour" value={chemin} />
                <input type="hidden" name="tacheId" value={tache.id} />
                <Label htmlFor="nouveau-commentaire">Votre commentaire</Label>
                <Textarea
                  id="nouveau-commentaire"
                  name="texte"
                  rows={3}
                  maxLength={5000}
                  required
                />
                <BoutonEnvoi variant="outline" libelleEnCours="Envoi…">
                  Commenter
                </BoutonEnvoi>
              </form>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6 self-start">
          {qualite.correction ? (
            <EncartCorrection
              correction={qualite.correction}
              chemin={chemin}
              traiter={traiter}
              action={traiterAnomalieAction}
            />
          ) : null}
          <EncartControle
            tacheId={tache.id}
            chemin={chemin}
            controle={qualite.controle}
            controleurs={qualite.controleurs}
            estResponsable={estResponsable}
            close={close}
            reglage={qualite.reglage}
            traiter={traiter}
            demandeDansBandeau={Boolean(etapeControle?.demander)}
            actions={{
              traiter: traiterAnomalieAction,
              enregistrer: enregistrerControleAction,
              demander: demanderControleAction,
              changer: changerControleRequisAction,
            }}
          />
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Link2 aria-hidden="true" className="size-4" />
                Dépendances
              </CardTitle>
              <CardDescription>
                Une tâche bloquée reste « en attente », hors de « Mes tâches », jusqu&apos;à la fin
                des tâches qui la bloquent.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5 text-sm">
              <div className="space-y-2">
                <h2 className="font-medium">Bloquée par</h2>
                {tache.bloqueePar.length === 0 ? (
                  <p className="text-muted-foreground">Aucune tâche.</p>
                ) : (
                  <ul className="space-y-2" aria-label="Tâches qui bloquent celle-ci">
                    {tache.bloqueePar.map((d) => (
                      <li key={d.id} className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <Link href={`/taches/${d.bloqueePar.id}`} className="underline">
                            {d.bloqueePar.titre}
                          </Link>
                          <p className="text-muted-foreground text-xs">
                            {LIBELLES_STATUT_TACHE[d.bloqueePar.statut]} ·{" "}
                            {nomCollaborateur(d.bloqueePar.responsable)}
                            {d.bloqueePar.echeance
                              ? ` · ${formaterDate(d.bloqueePar.echeance)}`
                              : ""}
                          </p>
                        </div>
                        {close ? null : (
                          <form action={retirerDependanceAction}>
                            <input type="hidden" name="retour" value={chemin} />
                            <input type="hidden" name="dependanceId" value={d.id} />
                            <Button type="submit" size="icon-sm" variant="ghost">
                              <Unlink aria-hidden="true" />
                              <span className="sr-only">
                                Retirer le blocage par « {d.bloqueePar.titre} »
                              </span>
                            </Button>
                          </form>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                {!close && possibles.length > 0 ? (
                  <Fenetre
                    declencheur={{
                      libelle: "Ajouter une tâche bloquante",
                      icone: <Plus aria-hidden="true" />,
                      variante: "outline",
                      taille: "sm",
                    }}
                    titre="Ajouter une tâche bloquante"
                    description="Cette tâche passe « en attente » jusqu'à la fin de celle que vous choisissez."
                    action={ajouterDependanceAction}
                    cache={
                      <>
                        <input type="hidden" name="retour" value={chemin} />
                        <input type="hidden" name="tacheId" value={tache.id} />
                      </>
                    }
                    libelleValider="Ajouter"
                    libelleEnCours="Ajout…"
                  >
                    <Champ id="bloquee-par" libelle="Tâche qui bloque celle-ci">
                      <NativeSelect
                        id="bloquee-par"
                        name="bloqueeParId"
                        defaultValue=""
                        className="w-full"
                        required
                      >
                        <NativeSelectOption value="" disabled>
                          Choisir une tâche…
                        </NativeSelectOption>
                        {possibles.map((p) => (
                          <NativeSelectOption key={p.id} value={p.id}>
                            {p.titre}
                            {p.echeance ? ` (${formaterDate(p.echeance)})` : ""}
                          </NativeSelectOption>
                        ))}
                      </NativeSelect>
                    </Champ>
                  </Fenetre>
                ) : null}
              </div>
              <div className="space-y-2">
                <h2 className="font-medium">Débloque</h2>
                {tache.debloque.length === 0 ? (
                  <p className="text-muted-foreground">Aucune tâche.</p>
                ) : (
                  <ul className="space-y-2" aria-label="Tâches débloquées par celle-ci">
                    {tache.debloque.map((d) => (
                      <li key={d.id}>
                        <Link href={`/taches/${d.tache.id}`} className="underline">
                          {d.tache.titre}
                        </Link>
                        <p className="text-muted-foreground text-xs">
                          {LIBELLES_STATUT_TACHE[d.tache.statut]} ·{" "}
                          {nomCollaborateur(d.tache.responsable)}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </CardContent>
          </Card>
          {peutSaisirTemps ? (
            <TempsTache
              tacheId={tache.id}
              chemin={chemin}
              saisies={temps}
              dureePrevueMinutes={tache.dureePrevueMinutes}
              aujourdhui={aujourdhui}
              peutSaisir={tache.statut !== "annulee"}
              surClient={Boolean(tache.client)}
            />
          ) : null}
        </div>
      </div>
    </section>
  );
}
