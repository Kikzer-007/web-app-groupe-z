import type { ComponentProps, ReactNode } from "react";
import Link from "next/link";
import {
  Check,
  CircleCheck,
  CircleDashed,
  CircleMinus,
  CircleX,
  ExternalLink,
  MessageSquareText,
  Minus,
  Paperclip,
  Plus,
  Send,
  Trash,
  TriangleExclamationPoint,
  X,
  type LucideIcon,
} from "lucide-react";
import type { TypeAffiliation } from "@/generated/prisma/enums";
import { LienPicto } from "@/components/acces/liste-acces";
import { BoutonEnvoi } from "@/components/ui/bouton-envoi";
import { Button } from "@/components/ui/button";
import { Fenetre } from "@/components/ui/fenetre";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { LIBELLES_CATEGORIE_DOCUMENT } from "@/lib/clients/referentiels";
import type { DocumentListe } from "@/lib/documents/service";
import {
  estExterne,
  formaterTaux,
  LIBELLES_ETAT_PIECE,
  LIBELLES_PLACEMENT,
  LIBELLES_TYPE_AFFILIATION,
  PLACEMENTS,
  resumerPieces,
  SIGLES_TYPE_AFFILIATION,
  TYPES_AFFILIATION,
  TYPES_SANS_TAUX,
  type EtatPiece,
} from "@/lib/dossier/regles";
import type { AffiliationChargee, DossierPermanent as Dossier } from "@/lib/dossier/service";
import { formaterDate, nomCollaborateur } from "@/lib/format";
import { cn } from "@/lib/utils";
import { BoutonConfirme, LigneRepliable } from "./ligne-repliable";

type Action = (formData: FormData) => Promise<void>;

/** Picto et couleur de chaque état de pièce. */
const ETAT_UI: Record<EtatPiece, { icone: LucideIcon; couleur: string }> = {
  fournie: { icone: CircleCheck, couleur: "text-emerald-600" },
  manquante: { icone: CircleX, couleur: "text-danger" },
  a_verifier: { icone: CircleDashed, couleur: "text-muted-foreground" },
  non_concernee: { icone: CircleMinus, couleur: "text-muted-foreground/60" },
};

/** Changements d'état en un clic (le crayon garde le document et la remarque). */
const ETATS_RAPIDES: ReadonlyArray<{
  etat: Exclude<EtatPiece, "a_verifier">;
  icone: LucideIcon;
  libelle: string;
  survol: string;
}> = [
  { etat: "fournie", icone: Check, libelle: "Marquer fournie", survol: "hover:text-emerald-700" },
  { etat: "manquante", icone: X, libelle: "Marquer manquante", survol: "hover:text-danger" },
  { etat: "non_concernee", icone: Minus, libelle: "Marquer non concernée", survol: "" },
];

/**
 * Dossier permanent de la fiduciaire (onglet Fiduciaire de la fiche) :
 * numéros d'entreprise, assurances sociales (les externes sont signalées,
 * sans autre effet) et pièces permanentes selon la liste de la direction.
 * Lignes compactes ; les actions sont des pictos, le crayon ouvre le
 * formulaire sous la ligne.
 */
export function DossierPermanent({
  clientId,
  ide,
  dossier,
  coffres = {},
  documents,
  peutGerer,
  peutDemander,
  actions,
}: {
  clientId: string;
  ide: string | null;
  dossier: Dossier;
  /** Lien Bitwarden par assurance (accès liés, module Accès). */
  coffres?: Readonly<Record<string, string>>;
  documents: readonly DocumentListe[];
  peutGerer: boolean;
  peutDemander: boolean;
  actions: {
    donnees: Action;
    affiliation: Action;
    supprimerAffiliation: Action;
    piece: Action;
    demanderPiece: Action;
  };
}) {
  return (
    <section id="dossier" aria-labelledby="titre-dossier" className="space-y-4">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="titre-dossier" className="text-lg font-semibold">
          Dossier permanent
        </h2>
        <p className="text-muted-foreground text-xs">Visible par la fiduciaire seulement</p>
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <div className="space-y-4">
          <NumerosEntreprise
            clientId={clientId}
            ide={ide}
            donnees={dossier.donnees}
            peutGerer={peutGerer}
            action={actions.donnees}
          />
          <AssurancesSociales
            clientId={clientId}
            affiliations={dossier.affiliations}
            coffres={coffres}
            peutGerer={peutGerer}
            actions={{ enregistrer: actions.affiliation, supprimer: actions.supprimerAffiliation }}
          />
        </div>
        <PiecesPermanentes
          clientId={clientId}
          dossier={dossier}
          documents={documents}
          peutGerer={peutGerer}
          peutDemander={peutDemander}
          actions={{ piece: actions.piece, demander: actions.demanderPiece }}
        />
      </div>
    </section>
  );
}

function Bloc({
  titre,
  id,
  entete,
  children,
}: {
  titre: string;
  id: string;
  entete?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="border-border rounded-xl border">
      <div className="border-border flex items-center gap-2 border-b px-3 py-2">
        <h3 id={id} className="text-sm font-semibold">
          {titre}
        </h3>
        {entete}
      </div>
      <div className="px-3 py-2">{children}</div>
    </section>
  );
}

function BoutonIcone({
  libelle,
  icone: Icone,
  className,
  presse,
}: {
  libelle: string;
  icone: LucideIcon;
  className?: string;
  presse?: boolean;
}) {
  return (
    <Button
      type="submit"
      variant="ghost"
      size="icon-xs"
      aria-label={libelle}
      title={libelle}
      aria-pressed={presse}
      className={cn("text-muted-foreground", className)}
    >
      <Icone aria-hidden="true" />
    </Button>
  );
}

// ---------------------------------------------------------------------------
// Numéros d'entreprise
// ---------------------------------------------------------------------------

const CHAMPS_NUMEROS = [
  // `max` : mêmes limites que `schemaDonneesEntreprise`.
  { nom: "numeroRc", libelle: "Registre du commerce", exemple: "CH-550.1.234.567-8", max: 40 },
  { nom: "numeroRee", libelle: "REE", exemple: "12345678", max: 40 },
  { nom: "caisseCompensation", libelle: "Caisse AVS", exemple: "Caisse AVS", max: 120 },
  { nom: "numeroMembreAvs", libelle: "N° de membre AVS", exemple: "123.456", max: 40 },
  { nom: "communeTravail", libelle: "Commune de travail", exemple: "Lausanne", max: 80 },
] as const;

function NumerosEntreprise({
  clientId,
  ide,
  donnees,
  peutGerer,
  action,
}: {
  clientId: string;
  ide: string | null;
  donnees: Dossier["donnees"];
  peutGerer: boolean;
  action: Action;
}) {
  const valeurs = (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm sm:grid-cols-3">
      <Champ libelle="IDE" valeur={ide} />
      {CHAMPS_NUMEROS.map((c) => (
        <Champ key={c.nom} libelle={c.libelle} valeur={donnees?.[c.nom] ?? null} />
      ))}
    </dl>
  );
  return (
    <Bloc titre="Numéros d'entreprise" id="titre-numeros">
      <LigneRepliable
        contenu={valeurs}
        libelleModifier="Modifier les numéros d'entreprise"
        edition={
          peutGerer ? (
            <form action={action} className="grid gap-2 sm:grid-cols-2">
              <input type="hidden" name="clientId" value={clientId} />
              {CHAMPS_NUMEROS.map((c) => (
                <div key={c.nom} className="space-y-1">
                  <Label htmlFor={`numeros-${c.nom}`} className="text-xs">
                    {c.libelle}
                  </Label>
                  <Input
                    id={`numeros-${c.nom}`}
                    name={c.nom}
                    defaultValue={donnees?.[c.nom] ?? ""}
                    placeholder={c.exemple}
                    maxLength={c.max}
                  />
                </div>
              ))}
              <div className="flex items-end justify-end">
                <Button type="submit" size="sm">
                  Enregistrer
                </Button>
              </div>
            </form>
          ) : undefined
        }
      />
      {donnees ? (
        <p className="text-muted-foreground mt-1.5 text-[0.7rem]">
          Modifié le {formaterDate(donnees.updatedAt)} par {nomCollaborateur(donnees.modifiePar)}
        </p>
      ) : null}
    </Bloc>
  );
}

function Champ({ libelle, valeur }: { libelle: string; valeur: string | null }) {
  return (
    <div className="min-w-0">
      <dt className="text-muted-foreground text-[0.7rem]">{libelle}</dt>
      <dd className={cn("truncate", !valeur && "text-muted-foreground/60")}>{valeur ?? "—"}</dd>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Assurances sociales
// ---------------------------------------------------------------------------

function AssurancesSociales({
  clientId,
  affiliations,
  coffres,
  peutGerer,
  actions,
}: {
  clientId: string;
  affiliations: readonly AffiliationChargee[];
  coffres: Readonly<Record<string, string>>;
  peutGerer: boolean;
  actions: { enregistrer: Action; supprimer: Action };
}) {
  const externes = affiliations.filter(estExterne).length;
  return (
    <Bloc
      titre="Assurances sociales"
      id="titre-affiliations"
      entete={
        externes > 0 ? (
          <span
            className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[0.7rem] font-medium text-amber-900"
            title="Assurances placées hors du groupe"
          >
            <TriangleExclamationPoint className="size-3" aria-hidden="true" />
            {externes} externe{externes > 1 ? "s" : ""}
          </span>
        ) : null
      }
    >
      {affiliations.length === 0 ? (
        <p className="text-muted-foreground py-1 text-sm">
          Aucune assurance saisie.
          {peutGerer ? " « Ajouter une assurance » ci-dessous en enregistre une." : ""}
        </p>
      ) : (
        <ul className="divide-border -my-1 divide-y" aria-label="Assurances sociales">
          {affiliations.map((a) => (
            <li key={a.id}>
              <LigneRepliable
                className={cn("py-1.5", estExterne(a) && "-mx-3 bg-amber-50/70 px-3")}
                libelleModifier={`Modifier ${LIBELLES_TYPE_AFFILIATION[a.type]}`}
                contenu={<ResumeAffiliation affiliation={a} coffre={coffres[a.id]} />}
                actions={
                  peutGerer ? (
                    <form action={actions.supprimer}>
                      <input type="hidden" name="clientId" value={clientId} />
                      <input type="hidden" name="id" value={a.id} />
                      <BoutonConfirme
                        libelle={`Supprimer ${LIBELLES_TYPE_AFFILIATION[a.type]} (${a.assureur})`}
                        question={`Supprimer ${LIBELLES_TYPE_AFFILIATION[a.type]} (${a.assureur}) ?`}
                      >
                        <Trash aria-hidden="true" />
                      </BoutonConfirme>
                    </form>
                  ) : undefined
                }
                edition={
                  peutGerer ? (
                    <FormulaireAffiliation
                      clientId={clientId}
                      affiliation={a}
                      action={actions.enregistrer}
                    />
                  ) : undefined
                }
              />
            </li>
          ))}
        </ul>
      )}
      {peutGerer ? (
        <div className="border-border mt-2 border-t pt-2">
          <Fenetre
            declencheur={{
              libelle: "Ajouter une assurance",
              icone: <Plus aria-hidden="true" />,
              variante: "ghost",
              taille: "sm",
            }}
            titre="Ajouter une assurance"
            description="Assurance sociale du client : assureur, numéros, taux."
            action={actions.enregistrer}
            cache={<input type="hidden" name="clientId" value={clientId} />}
            libelleValider="Ajouter l'assurance"
            libelleEnCours="Ajout…"
            large
          >
            <ChampsAffiliation />
          </Fenetre>
        </div>
      ) : null}
    </Bloc>
  );
}

function ResumeAffiliation({
  affiliation: a,
  coffre,
}: {
  affiliation: AffiliationChargee;
  coffre?: string | undefined;
}) {
  const taux = TYPES_SANS_TAUX.includes(a.type)
    ? null
    : `${formaterTaux(a.tauxEmploye)} / ${formaterTaux(a.tauxEmployeur)}`;
  return (
    <div className="flex min-w-0 items-center gap-2 text-sm">
      <abbr
        title={LIBELLES_TYPE_AFFILIATION[a.type]}
        className="bg-muted w-11 shrink-0 rounded px-1 py-0.5 text-center text-[0.7rem] font-semibold no-underline"
      >
        {SIGLES_TYPE_AFFILIATION[a.type]}
      </abbr>
      <span className="min-w-0 flex-1 truncate">
        <span className="font-medium">{a.assureur}</span>
        {a.numeroContrat ? (
          <span className="text-muted-foreground"> · contrat {a.numeroContrat}</span>
        ) : null}
        {a.remarque ? <span className="text-muted-foreground"> · {a.remarque}</span> : null}
      </span>
      {taux ? (
        <span
          className="text-muted-foreground shrink-0 text-xs tabular-nums"
          title="Taux employé / employeur"
        >
          {taux}
        </span>
      ) : null}
      {a.lien ? (
        <a
          href={a.lien}
          target="_blank"
          rel="noopener noreferrer"
          className="text-action hover:bg-muted shrink-0 rounded p-0.5"
          title={`Ouvrir ${a.lien} (nouvel onglet)`}
        >
          <ExternalLink className="size-3.5" aria-hidden="true" />
          <span className="sr-only">Ouvrir le site de {a.assureur} (nouvel onglet)</span>
        </a>
      ) : null}
      {coffre ? (
        <LienPicto
          href={coffre}
          libelle={`Accès ${a.assureur} dans Bitwarden (nouvel onglet)`}
          icone="coffre"
        />
      ) : null}
      {estExterne(a) ? (
        <span title="Externe : placée hors du groupe" className="shrink-0 text-amber-600">
          <TriangleExclamationPoint className="size-4" aria-hidden="true" />
          <span className="sr-only">Externe</span>
        </span>
      ) : a.placement === "groupe" ? (
        <span title="Chez nous (courtage du groupe)" className="shrink-0 text-emerald-600">
          <CircleCheck className="size-4" aria-hidden="true" />
          <span className="sr-only">Chez nous</span>
        </span>
      ) : null}
    </div>
  );
}

function FormulaireAffiliation({
  clientId,
  affiliation,
  action,
}: {
  clientId: string;
  affiliation: AffiliationChargee;
  action: Action;
}) {
  return (
    <form action={action} className="space-y-2" aria-label="Modifier l'assurance">
      <input type="hidden" name="clientId" value={clientId} />
      <input type="hidden" name="id" value={affiliation.id} />
      <ChampsAffiliation affiliation={affiliation} />
      <div className="flex justify-end">
        <BoutonEnvoi size="sm" libelleEnCours="Enregistrement…">
          Enregistrer
        </BoutonEnvoi>
      </div>
    </form>
  );
}

/** Taux en pour cent, même règle que `schemaTaux` (100 % au plus, vérifié au serveur). */
const PROPS_TAUX: ComponentProps<"input"> = {
  inputMode: "decimal",
  placeholder: "1,25",
  maxLength: 10,
  pattern: "\\s*\\d{1,3}([.,]\\d{1,3})?\\s*%?\\s*",
  title: "Un nombre en pour cent, 3 décimales au plus (ex. 1,25)",
};

/** Champs d'une assurance sociale (modification sous la ligne, ajout en fenêtre). */
function ChampsAffiliation({ affiliation }: { affiliation?: AffiliationChargee }) {
  const p = affiliation ? `affiliation-${affiliation.id}` : "affiliation-nouvelle";
  const taux = (v: string | null | undefined) => (v ? v.replace(".", ",") : "");
  const champ = (
    nom: string,
    libelle: string,
    valeur: string | null | undefined,
    extra: ComponentProps<"input"> = {},
    large = false,
  ) => (
    <div className={cn("space-y-1", large && "sm:col-span-2")}>
      <Label htmlFor={`${p}-${nom}`} className="text-xs">
        {libelle}
      </Label>
      <Input id={`${p}-${nom}`} name={nom} defaultValue={valeur ?? ""} maxLength={40} {...extra} />
    </div>
  );
  return (
    <div className="grid gap-2 sm:grid-cols-3">
      <div className="space-y-1">
        <Label htmlFor={`${p}-type`} className="text-xs">
          Type
        </Label>
        <NativeSelect
          id={`${p}-type`}
          name="type"
          className="w-full"
          required
          defaultValue={affiliation?.type ?? ""}
        >
          <NativeSelectOption value="" disabled>
            Choisir
          </NativeSelectOption>
          {TYPES_AFFILIATION.map((t: TypeAffiliation) => (
            <NativeSelectOption key={t} value={t}>
              {LIBELLES_TYPE_AFFILIATION[t]}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      {champ("assureur", "Assureur", affiliation?.assureur, {
        required: true,
        minLength: 2,
        maxLength: 200,
      })}
      <div className="space-y-1">
        <Label htmlFor={`${p}-placement`} className="text-xs">
          Placée
        </Label>
        <NativeSelect
          id={`${p}-placement`}
          name="placement"
          className="w-full"
          defaultValue={affiliation?.placement ?? "inconnu"}
        >
          {PLACEMENTS.map((pl) => (
            <NativeSelectOption key={pl} value={pl}>
              {LIBELLES_PLACEMENT[pl]}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      {champ("numeroAssureur", "N° d'assureur", affiliation?.numeroAssureur)}
      {champ("numeroClient", "N° de client", affiliation?.numeroClient)}
      {champ("numeroContrat", "N° de contrat", affiliation?.numeroContrat)}
      {champ("tauxEmploye", "Taux employé (%)", taux(affiliation?.tauxEmploye), PROPS_TAUX)}
      {champ("tauxEmployeur", "Taux employeur (%)", taux(affiliation?.tauxEmployeur), PROPS_TAUX)}
      {champ(
        "lien",
        "Lien (portail de l'assureur)",
        affiliation?.lien,
        {
          inputMode: "url",
          placeholder: "https://www.assureur.ch",
          maxLength: 500,
        },
        true,
      )}
      {champ("remarque", "Remarque", affiliation?.remarque, { maxLength: 500 })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Pièces permanentes
// ---------------------------------------------------------------------------

function PiecesPermanentes({
  clientId,
  dossier,
  documents,
  peutGerer,
  peutDemander,
  actions,
}: {
  clientId: string;
  dossier: Dossier;
  documents: readonly DocumentListe[];
  peutGerer: boolean;
  peutDemander: boolean;
  actions: { piece: Action; demander: Action };
}) {
  const { lignes, comptes } = resumerPieces(dossier.rubriques, dossier.pieces);
  const pourcent = comptes.attendues === 0 ? 0 : (comptes.fournie / comptes.attendues) * 100;
  return (
    <Bloc
      titre="Pièces permanentes"
      id="titre-pieces-permanentes"
      entete={
        <div className="ml-auto flex items-center gap-2">
          <span className="text-muted-foreground text-xs tabular-nums">
            {comptes.fournie} / {comptes.attendues}
          </span>
          <div
            className="bg-muted h-1.5 w-20 overflow-hidden rounded-full"
            role="progressbar"
            aria-label="Pièces fournies"
            aria-valuemin={0}
            aria-valuemax={comptes.attendues}
            aria-valuenow={comptes.fournie}
          >
            <div className="h-full bg-emerald-600" style={{ width: `${pourcent}%` }} />
          </div>
        </div>
      }
    >
      {lignes.length === 0 ? (
        <p className="text-muted-foreground py-1 text-sm">
          Aucune rubrique active : la liste se définit dans Administration, « Pièces du dossier
          permanent ».
        </p>
      ) : (
        <ul className="divide-border -my-1 divide-y" aria-label="Pièces permanentes">
          {lignes.map(({ rubrique, piece, etat }) => {
            const document = piece?.document && !piece.document.supprimeLe ? piece.document : null;
            const { icone: IconeEtat, couleur } = ETAT_UI[etat];
            const aDemander = peutDemander && (etat === "manquante" || etat === "a_verifier");
            return (
              <li key={rubrique.id}>
                <LigneRepliable
                  className="py-1.5"
                  libelleModifier={`Détails : ${rubrique.libelle}`}
                  contenu={
                    <div className="flex min-w-0 items-center gap-2 text-sm">
                      <span title={LIBELLES_ETAT_PIECE[etat]} className={cn("shrink-0", couleur)}>
                        <IconeEtat className="size-4" aria-hidden="true" />
                        <span className="sr-only">{LIBELLES_ETAT_PIECE[etat]} :</span>
                      </span>
                      <span
                        className={cn(
                          "min-w-0 truncate",
                          etat === "non_concernee" && "text-muted-foreground line-through",
                        )}
                        title={
                          [rubrique.description, piece?.remarque].filter(Boolean).join(" — ") ||
                          undefined
                        }
                      >
                        {rubrique.libelle}
                        {!rubrique.active ? (
                          <span className="text-muted-foreground"> (retirée)</span>
                        ) : null}
                      </span>
                      {document ? (
                        <Link
                          href={`/api/documents/${document.id}`}
                          className="text-action shrink-0"
                          title={`Ouvrir ${document.nom}`}
                        >
                          <Paperclip className="size-3.5" aria-hidden="true" />
                          <span className="sr-only">Ouvrir {document.nom}</span>
                        </Link>
                      ) : null}
                      {piece?.remarque ? (
                        <span
                          className="text-muted-foreground shrink-0"
                          title={`Remarque : ${piece.remarque}`}
                        >
                          <MessageSquareText className="size-3.5" aria-hidden="true" />
                          <span className="sr-only">Remarque : {piece.remarque}</span>
                        </span>
                      ) : null}
                    </div>
                  }
                  actions={
                    <>
                      {peutGerer
                        ? ETATS_RAPIDES.map((r) => (
                            <form key={r.etat} action={actions.piece}>
                              <input type="hidden" name="clientId" value={clientId} />
                              <input type="hidden" name="rubriqueId" value={rubrique.id} />
                              <input
                                type="hidden"
                                name="etat"
                                value={etat === r.etat ? "a_verifier" : r.etat}
                              />
                              {r.etat === "fournie" && document ? (
                                <input type="hidden" name="documentId" value={document.id} />
                              ) : null}
                              {piece?.remarque ? (
                                <input type="hidden" name="remarque" value={piece.remarque} />
                              ) : null}
                              <BoutonIcone
                                libelle={
                                  etat === r.etat
                                    ? `Remettre « à vérifier » : ${rubrique.libelle}`
                                    : `${r.libelle} : ${rubrique.libelle}`
                                }
                                icone={r.icone}
                                presse={etat === r.etat}
                                className={cn(
                                  r.survol,
                                  etat === r.etat && cn("bg-muted", ETAT_UI[r.etat].couleur),
                                )}
                              />
                            </form>
                          ))
                        : null}
                      {aDemander ? (
                        <form action={actions.demander}>
                          <input type="hidden" name="clientId" value={clientId} />
                          <input type="hidden" name="entite" value="fiduciaire" />
                          <input type="hidden" name="libelle" value={rubrique.libelle} />
                          <input
                            type="hidden"
                            name="categorieAttendue"
                            value={rubrique.categorieDocument}
                          />
                          <BoutonIcone
                            libelle={`Demander au client : ${rubrique.libelle}`}
                            icone={Send}
                            className="hover:text-action"
                          />
                        </form>
                      ) : null}
                    </>
                  }
                  edition={
                    peutGerer ? (
                      <FormulairePiece
                        clientId={clientId}
                        rubrique={rubrique}
                        etat={etat}
                        documentId={document?.id}
                        remarque={piece?.remarque ?? null}
                        majLe={piece ? piece.updatedAt : null}
                        majPar={piece ? nomCollaborateur(piece.modifiePar) : null}
                        documents={documents}
                        action={actions.piece}
                      />
                    ) : undefined
                  }
                />
              </li>
            );
          })}
        </ul>
      )}
    </Bloc>
  );
}

function FormulairePiece({
  clientId,
  rubrique,
  etat,
  documentId,
  remarque,
  majLe,
  majPar,
  documents,
  action,
}: {
  clientId: string;
  rubrique: Dossier["rubriques"][number];
  etat: EtatPiece;
  documentId: string | undefined;
  remarque: string | null;
  majLe: Date | null;
  majPar: string | null;
  documents: readonly DocumentListe[];
  action: Action;
}) {
  const candidats = documents.toSorted(
    (a, b) =>
      Number(b.categorie === rubrique.categorieDocument) -
      Number(a.categorie === rubrique.categorieDocument),
  );
  const p = `piece-${rubrique.id}`;
  return (
    <form
      action={action}
      className="grid gap-2 sm:grid-cols-2"
      aria-label={`Détails : ${rubrique.libelle}`}
    >
      <input type="hidden" name="clientId" value={clientId} />
      <input type="hidden" name="rubriqueId" value={rubrique.id} />
      <div className="space-y-1">
        <Label htmlFor={`${p}-etat`} className="text-xs">
          État
        </Label>
        <NativeSelect id={`${p}-etat`} name="etat" className="w-full" defaultValue={etat}>
          {(["a_verifier", "fournie", "manquante", "non_concernee"] as const).map((e) => (
            <NativeSelectOption key={e} value={e}>
              {LIBELLES_ETAT_PIECE[e]}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <div className="space-y-1">
        <Label htmlFor={`${p}-document`} className="text-xs">
          Document (si fournie)
        </Label>
        <NativeSelect
          id={`${p}-document`}
          name="documentId"
          className="w-full"
          defaultValue={documentId ?? ""}
        >
          <NativeSelectOption value="">Aucun</NativeSelectOption>
          {candidats.map((d) => (
            <NativeSelectOption key={d.id} value={d.id}>
              {d.nom} ({LIBELLES_CATEGORIE_DOCUMENT[d.categorie]})
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <div className="space-y-1 sm:col-span-2">
        <Label htmlFor={`${p}-remarque`} className="text-xs">
          Remarque
        </Label>
        <Input id={`${p}-remarque`} name="remarque" maxLength={500} defaultValue={remarque ?? ""} />
      </div>
      <div className="flex items-center justify-between gap-2 sm:col-span-2">
        <p className="text-muted-foreground text-[0.7rem]">
          {rubrique.description ? `${rubrique.description}. ` : ""}
          {majLe ? `Mis à jour le ${formaterDate(majLe)} par ${majPar}.` : ""}
        </p>
        <Button type="submit" size="sm">
          Enregistrer
        </Button>
      </div>
    </form>
  );
}
