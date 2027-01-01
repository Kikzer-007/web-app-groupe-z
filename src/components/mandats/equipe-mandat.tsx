import Link from "next/link";
import { Trash2, UserCog, UserPlus } from "lucide-react";
import {
  ajouterMembre,
  designerResponsable,
  retirerMembre,
} from "@/app/(app)/mandats/[id]/actions";
import { Propositions } from "@/components/affectation/propositions";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Confirmation } from "@/components/ui/confirmation";
import { Fenetre } from "@/components/ui/fenetre";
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
import type { Candidat } from "@/lib/affectation/regles";
import { formaterDate, nomCollaborateur } from "@/lib/format";
import { estEnCours, LIBELLES_ROLE_MEMBRE } from "@/lib/mandats/regles";
import type { FicheMandat } from "@/lib/mandats/service";

/** Rôles d'un membre ajouté, avec ce qu'ils veulent dire (une ligne chacun). */
const ROLES = [
  {
    code: "gestionnaire",
    aide: "Suit le dossier au quotidien avec le responsable.",
  },
  {
    code: "collaborateur",
    aide: "Réalise les travaux courants du mandat.",
  },
  {
    code: "controleur",
    aide: "Relit et contrôle les travaux avant leur envoi.",
  },
] as const;

type Collaborateur = { id: string; prenom: string; nom: string };

/**
 * Onglet Équipe de la fiche mandat (refonte UX, MAN-42 à 47) : la liste en
 * lecture ; « Ajouter un membre » et « Changer de responsable » ouvrent une
 * fenêtre (aucune personne présélectionnée, sauf celle que propose l'aide à
 * l'affectation) ; retirer un membre se confirme.
 */
export function EquipeMandat({
  mandat,
  peutAttribuer,
  collaborateurs,
  propositions,
  sansPrestation,
  propose,
}: {
  mandat: FicheMandat;
  peutAttribuer: boolean;
  collaborateurs: readonly Collaborateur[];
  propositions: readonly Candidat[];
  sansPrestation: boolean;
  propose: string | undefined;
}) {
  const membres = new Set(mandat.membres.map((m) => m.utilisateurId));
  const ajoutables = collaborateurs.filter((c) => !membres.has(c.id));
  const responsable = mandat.membres.find((m) => m.role === "responsable");
  const candidatsResponsable = collaborateurs.filter((c) => c.id !== responsable?.utilisateurId);
  const enCours = estEnCours(mandat.statut);
  const proposeValide = propose && ajoutables.some((c) => c.id === propose) ? propose : undefined;
  const cacheMandat = <input type="hidden" name="mandatId" value={mandat.id} />;
  const gerer = peutAttribuer && collaborateurs.length > 0;

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <CardTitle>Équipe</CardTitle>
          <CardDescription>
            L&apos;équipe modifie le mandat ; le responsable et la direction changent l&apos;équipe
            et le clôturent.
          </CardDescription>
        </div>
        {gerer ? (
          <div className="flex flex-wrap gap-2">
            {candidatsResponsable.length > 0 ? (
              <Fenetre
                declencheur={{
                  libelle: responsable ? "Changer de responsable" : "Désigner le responsable",
                  icone: <UserCog aria-hidden="true" />,
                }}
                titre={responsable ? "Changer de responsable" : "Désigner le responsable"}
                description={
                  responsable
                    ? `Responsable actuel : ${nomCollaborateur(responsable.utilisateur)}. Il reste dans l'équipe comme gestionnaire.`
                    : "Le responsable pilote le mandat, change l'équipe et peut le terminer."
                }
                action={designerResponsable}
                cache={cacheMandat}
                libelleValider="Désigner"
                libelleEnCours="Enregistrement…"
              >
                <div className="space-y-1.5">
                  <Label htmlFor="nouveau-responsable">Nouveau responsable</Label>
                  <NativeSelect
                    id="nouveau-responsable"
                    name="utilisateurId"
                    className="w-full"
                    defaultValue=""
                    required
                  >
                    <NativeSelectOption value="" disabled>
                      Choisir…
                    </NativeSelectOption>
                    {candidatsResponsable.map((c) => (
                      <NativeSelectOption key={c.id} value={c.id}>
                        {c.nom} {c.prenom}
                        {membres.has(c.id) ? " (déjà dans l'équipe)" : ""}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </div>
              </Fenetre>
            ) : null}
            {ajoutables.length > 0 ? (
              <Fenetre
                // Remontée quand « Proposer » change la présélection : la fenêtre se rouvre.
                key={proposeValide ?? "aucun"}
                declencheur={{
                  libelle: "Ajouter un membre",
                  icone: <UserPlus aria-hidden="true" />,
                }}
                titre="Ajouter un membre"
                description="Choisissez la personne et son rôle dans le mandat."
                action={ajouterMembre}
                cache={cacheMandat}
                libelleValider="Ajouter à l'équipe"
                libelleEnCours="Ajout…"
                ouvrirAuChargement={Boolean(proposeValide)}
                large
              >
                <div className="space-y-1.5">
                  <Label htmlFor="nouveau-membre">Collaborateur</Label>
                  <NativeSelect
                    id="nouveau-membre"
                    name="utilisateurId"
                    className="w-full"
                    defaultValue={proposeValide ?? ""}
                    required
                  >
                    <NativeSelectOption value="" disabled>
                      Choisir…
                    </NativeSelectOption>
                    {ajoutables.map((c) => (
                      <NativeSelectOption key={c.id} value={c.id}>
                        {c.nom} {c.prenom}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </div>
                <fieldset className="space-y-2">
                  <legend className="mb-1.5 text-sm font-medium">Rôle</legend>
                  {ROLES.map((r) => (
                    <div
                      key={r.code}
                      className="border-border has-checked:border-foreground flex items-start gap-3 rounded-lg border px-3 py-2 text-sm"
                    >
                      <input
                        id={`nouveau-role-${r.code}`}
                        type="radio"
                        name="role"
                        value={r.code}
                        defaultChecked={r.code === "collaborateur"}
                        aria-describedby={`nouveau-role-${r.code}-aide`}
                        className="mt-1"
                      />
                      <div>
                        <Label htmlFor={`nouveau-role-${r.code}`} className="cursor-pointer">
                          {LIBELLES_ROLE_MEMBRE[r.code]}
                        </Label>
                        <p id={`nouveau-role-${r.code}-aide`} className="text-muted-foreground">
                          {r.aide}
                        </p>
                      </div>
                    </div>
                  ))}
                  <p className="text-muted-foreground text-xs">
                    Tout membre peut modifier le mandat ; les tâches d&apos;un processus vont au
                    membre qui tient le rôle prévu par l&apos;étape.
                  </p>
                </fieldset>
                <Propositions
                  id="propositions-membre"
                  candidats={propositions}
                  sansPrestation={sansPrestation}
                  lien={(uid) => `/mandats/${mandat.id}?onglet=equipe&propose=${uid}`}
                />
              </Fenetre>
            ) : null}
          </div>
        ) : null}
      </CardHeader>
      <CardContent>
        {mandat.membres.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            Aucun membre dans l&apos;équipe.
            {gerer
              ? " Commencez par « Désigner le responsable » : il pilote le mandat et peut l'activer."
              : null}
          </p>
        ) : (
          <Table aria-label="Équipe du mandat">
            <TableHeader>
              <TableRow>
                <TableHead>Collaborateur</TableHead>
                <TableHead>Rôle</TableHead>
                <TableHead>Depuis</TableHead>
                {peutAttribuer ? (
                  <TableHead className="w-16">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                ) : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {mandat.membres.map((m) => {
                const nom = nomCollaborateur(m.utilisateur);
                return (
                  <TableRow key={m.id}>
                    <TableCell className="whitespace-normal">
                      <Link
                        href={`/collaborateurs/${m.utilisateurId}`}
                        className="[overflow-wrap:anywhere] hover:underline"
                      >
                        {nom}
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
                          <Confirmation
                            declencheur={{
                              libelle: `Retirer ${nom}`,
                              icone: <Trash2 aria-hidden="true" />,
                              variante: "ghost",
                              iconeSeule: true,
                            }}
                            titre={`Retirer ${nom} de l'équipe ?`}
                            message={
                              m.role === "responsable"
                                ? "Le mandat n'aura plus de responsable : il faudra en désigner un avant de l'activer."
                                : "Cette personne ne fera plus partie de l'équipe et ne pourra plus modifier le mandat, sauf droits plus larges."
                            }
                            action={retirerMembre}
                            cache={
                              <>
                                {cacheMandat}
                                <input type="hidden" name="id" value={m.id} />
                              </>
                            }
                            libelleConfirmer="Retirer de l'équipe"
                            libelleEnCours="Retrait…"
                          />
                        )}
                      </TableCell>
                    ) : null}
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
