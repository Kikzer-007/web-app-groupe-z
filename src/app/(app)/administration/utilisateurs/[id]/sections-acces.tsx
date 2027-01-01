import { Copy, Plus, ShieldMinus, Lightbulb, UserX } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { BoutonEnvoi } from "@/components/ui/bouton-envoi";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Confirmation } from "@/components/ui/confirmation";
import { Fenetre, type Declencheur } from "@/components/ui/fenetre";
import { FenetreGuidee } from "@/components/ui/fenetre-guidee";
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
import type { EntiteCode, Perimetre } from "@/generated/prisma/enums";
import {
  decrireOrigine,
  LIBELLES_PERIMETRES,
  PERIMETRES_ADMIS,
  type DroitDetaille,
} from "@/lib/administration/acces";
import { CATALOGUE_PERMISSIONS, MODULES, type CodeModule } from "@/lib/authz/catalogue";
import { estPermission, LIBELLES_PERMISSIONS } from "@/lib/authz/permissions";
import { ENTITES_UI } from "@/lib/auth/libelles";
import { formaterDate, formaterDateHeure } from "@/lib/format";
import { accorderPermission, modifierCompte, retirerPermission } from "./actions";
import {
  ajouterEntite,
  definirPerimetre,
  dupliquerAcces,
  restreindrePermission,
  retirerEntite,
  retirerPerimetre,
} from "./exceptions-actions";

/**
 * Sections de la fiche d'accès (FMS lot 0, étape 0.5 ; refonte UX) : chaque
 * section montre sa liste et un bouton « + … » qui ouvre une fenêtre ; les
 * retraits demandent une confirmation. Composants serveur : les fenêtres
 * (composants client) reçoivent les Server Actions en props.
 */

function ChampMotif({ id, aide }: { id: string; aide: string }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>Motif</Label>
      <Textarea
        id={id}
        name="motif"
        required
        minLength={3}
        maxLength={500}
        rows={2}
        aria-describedby={`${id}-aide`}
      />
      <p id={`${id}-aide`} className="text-muted-foreground text-xs">
        {aide}
      </p>
    </div>
  );
}

/** Libellé d'une permission, le code technique en infobulle (ADM-20). */
function NomPermission({ code }: { code: string }) {
  return <span title={code}>{estPermission(code) ? LIBELLES_PERMISSIONS[code] : code}</span>;
}

/**
 * Bouton « Retirer » d'une ligne : texte visible court, étiquette accessible
 * complète (plusieurs boutons « Retirer » sur la page).
 */
function boutonRetirer(etiquette: string, libelle = "Retirer"): Declencheur {
  return { libelle, libelleAccessible: etiquette, taille: "sm", variante: "outline" };
}

/**
 * Compte inactif ou sans rôle (ADM-07, ADM-08) : ce que cela veut dire, et la
 * prochaine étape. Teinte pleine et bordure, icône en tête.
 */
export function BandeauEtatCompte({
  utilisateurId,
  actif,
  roles,
  aUnRoleActif,
  estSoiMeme,
}: {
  utilisateurId: string;
  actif: boolean;
  /** Codes de tous les rôles attribués (renvoyés tels quels à l'activation). */
  roles: readonly string[];
  aUnRoleActif: boolean;
  estSoiMeme: boolean;
}) {
  const sansRole = !aUnRoleActif;
  if (actif && !sansRole) {
    return null;
  }
  const titre = !actif ? "Compte inactif : aucun droit actuellement" : "Compte sans rôle";
  const etape =
    sansRole && !actif
      ? "Choisir un rôle puis activer le compte."
      : sansRole
        ? "Choisir un rôle : sans rôle, le compte ne peut rien ouvrir."
        : "Activer le compte : ses rôles s'appliqueront dès sa prochaine connexion.";
  return (
    <aside
      aria-label="Prochaine étape"
      className="flex flex-wrap items-center gap-4 rounded-2xl border border-amber-300 bg-amber-50 p-5"
    >
      <span
        aria-hidden="true"
        className="grid size-11 shrink-0 place-items-center rounded-xl bg-white text-amber-800"
      >
        {!actif ? <UserX className="size-5" /> : <Lightbulb className="size-5" />}
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-heading text-base font-semibold">{titre}</p>
        <p className="text-sm">
          <span className="text-muted-foreground">Prochaine étape : </span>
          {etape}
        </p>
      </div>
      {estSoiMeme ? null : !actif && !sansRole ? (
        <form action={modifierCompte}>
          <input type="hidden" name="utilisateurId" value={utilisateurId} />
          <input type="hidden" name="actif" value="on" />
          {roles.map((code) => (
            <input key={code} type="hidden" name="roles" value={code} />
          ))}
          <BoutonEnvoi libelleEnCours="Activation…">Activer le compte</BoutonEnvoi>
        </form>
      ) : (
        <a href="#compte-et-roles" className="text-sm font-medium underline underline-offset-4">
          Choisir un rôle
        </a>
      )}
    </aside>
  );
}

/** Droits effectifs, par module, avec l'origine de chaque permission. */
export function DroitsEffectifs({
  droits,
  perimetres,
  compteInactif = false,
  sansRole = false,
}: {
  droits: readonly DroitDetaille[];
  perimetres: Readonly<Record<string, Perimetre>>;
  /**
   * Compte inactif (ADM-07) : `droits` sont ceux que donneront les rôles une
   * fois le compte activé ; le tableau est replié.
   */
  compteInactif?: boolean;
  /** Aucun rôle actif attribué : explique un tableau vide. */
  sansRole?: boolean;
}) {
  const modules = [...new Set(droits.map((d) => d.module))];
  const tableau =
    droits.length === 0 ? (
      <p className="text-muted-foreground text-sm">
        {sansRole
          ? "Aucun droit : le collaborateur n'a aucun rôle actif. Attribuez-lui un rôle (section Rôles) pour lui ouvrir l'application."
          : compteInactif
            ? "Aucun droit, même une fois le compte activé : ses rôles ne donnent aucune permission."
            : "Aucun droit : ses rôles ne donnent aucune permission. Accordez une permission ci-dessous ou changez ses rôles."}
      </p>
    ) : (
      <Table
        aria-label={compteInactif ? "Droits une fois le compte activé" : "Droits effectifs"}
        className="[&_td]:whitespace-normal [&_th]:whitespace-normal"
      >
        <TableHeader>
          <TableRow>
            <TableHead>Module</TableHead>
            <TableHead>Permission</TableHead>
            <TableHead>État</TableHead>
            <TableHead>Origine</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {modules.flatMap((module) =>
            droits
              .filter((d) => d.module === module)
              .map((d, i) => (
                <TableRow key={d.permission}>
                  <TableCell className="align-top">
                    {i === 0 ? (
                      <>
                        <span className="font-medium">{MODULES[module].libelle}</span>
                        {perimetres[module] ? (
                          <span className="text-muted-foreground block text-xs">
                            Périmètre : {LIBELLES_PERIMETRES[perimetres[module]]}
                          </span>
                        ) : null}
                      </>
                    ) : null}
                  </TableCell>
                  <TableCell className="align-top">
                    <span title={d.permission}>{CATALOGUE_PERMISSIONS[d.permission].libelle}</span>
                  </TableCell>
                  <TableCell className="align-top">
                    {d.effectif ? (
                      <Badge variant="secondary">Accordée</Badge>
                    ) : d.moduleInactif ? (
                      <Badge variant="outline">Module désactivé</Badge>
                    ) : (
                      <Badge variant="destructive">Restreinte</Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-muted-foreground align-top text-sm">
                    {d.origines.map((o) => decrireOrigine(o, formaterDate)).join(" ; ")}
                    {d.restriction ? (
                      <span className="block">
                        restreinte
                        {d.restriction.le ? ` le ${formaterDate(d.restriction.le)}` : ""}
                        {d.restriction.par ? ` par ${d.restriction.par}` : ""}
                        {d.restriction.motif ? ` : ${d.restriction.motif}` : ""}
                      </span>
                    ) : null}
                  </TableCell>
                </TableRow>
              )),
          )}
        </TableBody>
      </Table>
    );
  return (
    <Card>
      <CardHeader>
        <CardTitle>Droits effectifs</CardTitle>
        <CardDescription>
          {compteInactif
            ? "Le compte est inactif : il n'a aucun droit tant qu'il n'est pas activé."
            : "Ce que le collaborateur peut faire, et d'où vient chaque droit : rôle, octroi individuel ou statut. Une restriction retire la permission, quels que soient les rôles ; un module désactivé la retire à tous."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {compteInactif ? (
          <details>
            <summary className="cursor-pointer text-sm font-medium">
              Voir les droits que donneront ses rôles une fois le compte activé
            </summary>
            <div className="mt-3">{tableau}</div>
          </details>
        ) : (
          tableau
        )}
      </CardContent>
    </Card>
  );
}

export type PermissionIndividuelle = {
  id: string;
  permission: string;
  effet: "octroi" | "restriction";
  motif: string;
  createdAt: Date;
  accordeePar: { prenom: string; nom: string } | null;
};

/** Octrois et restrictions individuels, avec « + Accorder » et « Restreindre ». */
export function PermissionsIndividuelles({
  utilisateurId,
  lignes,
  accordables,
  restreignables,
  compteInactif,
}: {
  utilisateurId: string;
  lignes: readonly PermissionIndividuelle[];
  accordables: readonly (keyof typeof CATALOGUE_PERMISSIONS)[];
  restreignables: readonly (keyof typeof CATALOGUE_PERMISSIONS)[];
  compteInactif: boolean;
}) {
  const cacheId = <input type="hidden" name="utilisateurId" value={utilisateurId} />;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Permissions individuelles</CardTitle>
        <CardDescription>
          Accordées en plus du rôle, avec un motif. Elles sont appliquées par la base de données
          (documents sensibles) et visibles dans le journal d&apos;audit. Les permissions nLPD ne
          s&apos;accordent pas individuellement.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {lignes.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            Aucune permission individuelle : ses droits viennent de ses rôles. Utilisez « Accorder
            une permission » pour en ajouter une avec un motif.
          </p>
        ) : (
          <ul className="divide-border divide-y" aria-label="Permissions individuelles accordées">
            {lignes.map((p) => {
              const libelle = estPermission(p.permission)
                ? LIBELLES_PERMISSIONS[p.permission]
                : p.permission;
              const restriction = p.effet === "restriction";
              return (
                <li key={p.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                  <div className="min-w-0 flex-1 text-sm break-words">
                    <p className="font-medium">
                      {restriction ? (
                        <Badge variant="destructive" className="mr-2">
                          Retirée
                        </Badge>
                      ) : null}
                      <NomPermission code={p.permission} />
                    </p>
                    <p className="text-muted-foreground mt-0.5">
                      Motif : {p.motif}
                      {" · "}
                      {restriction ? "retirée" : "accordée"} le {formaterDateHeure(p.createdAt)}
                      {p.accordeePar ? ` par ${p.accordeePar.prenom} ${p.accordeePar.nom}` : ""}
                    </p>
                  </div>
                  <Confirmation
                    declencheur={boutonRetirer(`Retirer la permission « ${libelle} »`)}
                    titre={restriction ? "Lever la restriction ?" : "Retirer la permission ?"}
                    message={
                      restriction
                        ? `« ${libelle} » ne sera plus retirée : le collaborateur la retrouve si l'un de ses rôles la donne.`
                        : `Le collaborateur perd « ${libelle} », sauf si l'un de ses rôles la donne déjà. Le retrait est journalisé.`
                    }
                    action={retirerPermission}
                    cache={
                      <>
                        {cacheId}
                        <input type="hidden" name="id" value={p.id} />
                      </>
                    }
                    libelleConfirmer={
                      restriction ? "Lever la restriction" : "Retirer la permission"
                    }
                    libelleEnCours="Retrait…"
                  />
                </li>
              );
            })}
          </ul>
        )}

        <div className="flex flex-wrap items-center gap-3">
          {accordables.length > 0 ? (
            <Fenetre
              declencheur={{
                libelle: "Accorder une permission",
                icone: <Plus aria-hidden="true" />,
              }}
              titre="Accorder une permission"
              description="En plus de ce que donnent ses rôles."
              action={accorderPermission}
              cache={cacheId}
              libelleValider="Accorder"
              libelleEnCours="Enregistrement…"
            >
              <div className="space-y-1.5">
                <Label htmlFor="permission">Permission</Label>
                <NativeSelect id="permission" name="permission" className="w-full" required>
                  <NativeSelectOption value="">Choisir…</NativeSelectOption>
                  {accordables.map((p) => (
                    <NativeSelectOption key={p} value={p}>
                      {LIBELLES_PERMISSIONS[p]}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </div>
              <ChampMotif
                id="motif"
                aide="Obligatoire : pourquoi ce collaborateur a besoin de cette permission (conservé dans le journal d'audit)."
              />
            </Fenetre>
          ) : (
            <p className="text-muted-foreground text-sm">
              Toutes les permissions accordables sont déjà portées par le rôle ou accordées.
            </p>
          )}
          {restreignables.length > 0 ? (
            <Fenetre
              declencheur={{
                libelle: "Restreindre une permission",
                icone: <ShieldMinus aria-hidden="true" />,
                variante: "ghost",
              }}
              titre="Restreindre une permission"
              description="La permission est retirée, quels que soient ses rôles."
              action={restreindrePermission}
              cache={cacheId}
              libelleValider="Restreindre"
              libelleEnCours="Enregistrement…"
              destructif
            >
              <div className="space-y-1.5">
                <Label htmlFor="permission-restreinte">Permission à retirer</Label>
                <NativeSelect
                  id="permission-restreinte"
                  name="permission"
                  className="w-full"
                  required
                >
                  <NativeSelectOption value="">Choisir…</NativeSelectOption>
                  {restreignables.map((p) => (
                    <NativeSelectOption key={p} value={p}>
                      {CATALOGUE_PERMISSIONS[p].libelle}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </div>
              <ChampMotif
                id="motif-restriction"
                aide="Obligatoire : pourquoi retirer cette permission malgré le rôle (conservé dans le journal)."
              />
            </Fenetre>
          ) : (
            // ADM-32 : rien à restreindre, on dit pourquoi au lieu d'un formulaire vide.
            <p className="text-muted-foreground text-sm">
              {compteInactif
                ? "Rien à restreindre : le compte inactif n'a aucun droit."
                : "Rien à restreindre : le collaborateur n'a aucune permission effective."}
            </p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

export type EntiteAjoutee = {
  id: string;
  motif: string;
  createdAt: Date;
  entite: { code: EntiteCode };
  attribuePar: { prenom: string; nom: string } | null;
};

export function EntitesAjoutees({
  utilisateurId,
  lignes,
  disponibles,
}: {
  utilisateurId: string;
  lignes: readonly EntiteAjoutee[];
  disponibles: readonly EntiteCode[];
}) {
  const cacheId = <input type="hidden" name="utilisateurId" value={utilisateurId} />;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Entités ajoutées</CardTitle>
        <CardDescription>
          En plus des entités de ses rôles, avec un motif (remplacement, renfort).
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {lignes.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            Aucune entité ajoutée : il voit les entités de ses rôles.
            {disponibles.length > 0
              ? " Utilisez « Ajouter une entité » pour en ouvrir une autre."
              : ""}
          </p>
        ) : (
          <ul className="divide-border divide-y" aria-label="Entités ajoutées">
            {lignes.map((l) => {
              const nom = ENTITES_UI[l.entite.code].libelle;
              return (
                <li key={l.id} className="flex flex-wrap items-start justify-between gap-3 py-2">
                  <div className="min-w-0 flex-1 text-sm break-words">
                    <Badge variant="outline">{nom}</Badge>
                    <p className="text-muted-foreground mt-1">
                      Motif : {l.motif} · ajoutée le {formaterDateHeure(l.createdAt)}
                      {l.attribuePar ? ` par ${l.attribuePar.prenom} ${l.attribuePar.nom}` : ""}
                    </p>
                  </div>
                  <Confirmation
                    declencheur={boutonRetirer(`Retirer l'entité ${nom}`)}
                    titre={`Retirer l'entité ${nom} ?`}
                    message={`Le collaborateur n'aura plus accès à ${nom}, sauf si l'un de ses rôles la donne. Le retrait est journalisé.`}
                    action={retirerEntite}
                    cache={
                      <>
                        {cacheId}
                        <input type="hidden" name="id" value={l.id} />
                      </>
                    }
                    libelleConfirmer="Retirer l'entité"
                    libelleEnCours="Retrait…"
                  />
                </li>
              );
            })}
          </ul>
        )}
        {disponibles.length > 0 ? (
          <Fenetre
            declencheur={{ libelle: "Ajouter une entité", icone: <Plus aria-hidden="true" /> }}
            titre="Ajouter une entité"
            description="En plus des entités de ses rôles."
            action={ajouterEntite}
            cache={cacheId}
            libelleValider="Ajouter l'entité"
            libelleEnCours="Ajout…"
          >
            <div className="space-y-1.5">
              <Label htmlFor="entite-ajoutee">Entité</Label>
              <NativeSelect id="entite-ajoutee" name="entite" className="w-full" required>
                <NativeSelectOption value="">Choisir…</NativeSelectOption>
                {disponibles.map((code) => (
                  <NativeSelectOption key={code} value={code}>
                    {ENTITES_UI[code].libelle}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
            <ChampMotif id="motif-entite" aide="Obligatoire (conservé dans le journal)." />
          </Fenetre>
        ) : (
          <p className="text-muted-foreground text-sm">
            Le collaborateur a déjà toutes les entités.
          </p>
        )}
      </CardContent>
    </Card>
  );
}

export type PerimetreIndividuel = {
  id: string;
  module: string;
  perimetre: Perimetre;
  motif: string;
  createdAt: Date;
  attribuePar: { prenom: string; nom: string } | null;
};

export function Perimetres({
  utilisateurId,
  lignes,
  effectifs,
}: {
  utilisateurId: string;
  lignes: readonly PerimetreIndividuel[];
  effectifs: Readonly<Record<string, Perimetre>>;
}) {
  const choix = (Object.entries(PERIMETRES_ADMIS) as [CodeModule, readonly Perimetre[]][]).flatMap(
    ([module, perimetres]) => perimetres.map((perimetre) => ({ module, perimetre })),
  );
  const cacheId = <input type="hidden" name="utilisateurId" value={utilisateurId} />;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Périmètres</CardTitle>
        <CardDescription>
          Étendue des données visibles dans un module. Sans périmètre individuel, celui des rôles
          s&apos;applique (« ses entités » par défaut).
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <ul className="space-y-1 text-sm" aria-label="Périmètres effectifs">
          {(Object.keys(PERIMETRES_ADMIS) as CodeModule[]).map((module) => (
            <li key={module}>
              <span className="font-medium">{MODULES[module].libelle}</span> :{" "}
              {LIBELLES_PERIMETRES[effectifs[module] ?? "entite"]}
            </li>
          ))}
        </ul>
        {lignes.length > 0 ? (
          <ul className="divide-border divide-y" aria-label="Périmètres individuels">
            {lignes.map((l) => {
              const nomModule = MODULES[l.module as CodeModule]?.libelle ?? l.module;
              return (
                <li key={l.id} className="flex flex-wrap items-start justify-between gap-3 py-2">
                  <div className="min-w-0 flex-1 text-sm break-words">
                    <p className="font-medium">
                      {nomModule} : {LIBELLES_PERIMETRES[l.perimetre]}
                    </p>
                    <p className="text-muted-foreground">
                      Motif : {l.motif} · le {formaterDateHeure(l.createdAt)}
                      {l.attribuePar ? ` par ${l.attribuePar.prenom} ${l.attribuePar.nom}` : ""}
                    </p>
                  </div>
                  <Confirmation
                    declencheur={boutonRetirer(`Retirer le périmètre ${nomModule}`)}
                    titre={`Retirer le périmètre ${nomModule} ?`}
                    message="Le périmètre de ses rôles s'appliquera à nouveau pour ce module. Le retrait est journalisé."
                    action={retirerPerimetre}
                    cache={
                      <>
                        {cacheId}
                        <input type="hidden" name="id" value={l.id} />
                      </>
                    }
                    libelleConfirmer="Retirer le périmètre"
                    libelleEnCours="Retrait…"
                  />
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-muted-foreground text-sm">
            Aucun périmètre individuel : celui de ses rôles s&apos;applique. Utilisez « Définir un
            périmètre » pour l&apos;élargir ou le réduire dans un module.
          </p>
        )}
        <Fenetre
          declencheur={{ libelle: "Définir un périmètre", icone: <Plus aria-hidden="true" /> }}
          titre="Définir un périmètre individuel"
          description="Remplace, pour un module, le périmètre donné par ses rôles."
          action={definirPerimetre}
          cache={cacheId}
          libelleValider="Enregistrer le périmètre"
          libelleEnCours="Enregistrement…"
        >
          <div className="space-y-1.5">
            <Label htmlFor="choix-perimetre">Module et périmètre</Label>
            <NativeSelect id="choix-perimetre" name="choix" className="w-full" required>
              <NativeSelectOption value="">Choisir…</NativeSelectOption>
              {choix.map(({ module, perimetre }) => (
                <NativeSelectOption key={`${module}:${perimetre}`} value={`${module}:${perimetre}`}>
                  {MODULES[module].libelle} : {LIBELLES_PERIMETRES[perimetre]}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
          <ChampMotif id="motif-perimetre" aide="Obligatoire (conservé dans le journal)." />
        </Fenetre>
      </CardContent>
    </Card>
  );
}

/**
 * Duplication des accès (ADM-14, ADM-25) : action secondaire, fenêtre guidée
 * sans destinataire présélectionné, puis récapitulatif de ce qui sera copié.
 */
export function Duplication({
  utilisateurId,
  nomSource,
  collegues,
  resume,
}: {
  utilisateurId: string;
  nomSource: string;
  collegues: readonly { id: string; prenom: string; nom: string }[];
  resume: {
    roles: readonly string[];
    entites: number;
    octrois: number;
    restrictions: number;
    perimetres: number;
  };
}) {
  if (collegues.length === 0) {
    return null;
  }
  const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? "s" : ""}`;
  return (
    <FenetreGuidee
      declencheur={{
        libelle: "Dupliquer les accès",
        icone: <Copy aria-hidden="true" />,
        variante: "outline",
      }}
      titre="Dupliquer les accès"
      couleur="var(--module-gestion)"
      action={dupliquerAcces}
      cache={<input type="hidden" name="utilisateurId" value={utilisateurId} />}
      libelleValider="Copier les accès"
      libelleEnCours="Copie…"
      etapes={[
        {
          titre: "Vers qui ?",
          explication: `Les accès de ${nomSource} s'ajoutent à ceux du collaborateur choisi.`,
          contenu: (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="cible-duplication">Collaborateur qui reçoit les accès</Label>
                <NativeSelect id="cible-duplication" name="cibleId" className="w-full" required>
                  <NativeSelectOption value="">Choisir…</NativeSelectOption>
                  {collegues.map((c) => (
                    <NativeSelectOption key={c.id} value={c.id}>
                      {c.nom} {c.prenom}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </div>
              <ChampMotif
                id="motif-duplication"
                aide="Obligatoire : repris sur chaque attribution copiée."
              />
            </>
          ),
        },
        {
          titre: "Vérifier",
          explication:
            "Tout ou rien : si une attribution dépasse vos droits, rien n'est copié. Le statut de super-administrateur n'est jamais copié.",
          contenu: (
            <ul className="space-y-1.5 text-sm" aria-label="Ce qui sera copié">
              <li>
                <span className="font-medium">Rôles :</span>{" "}
                {resume.roles.length > 0 ? resume.roles.join(", ") : "aucun"}
              </li>
              <li>
                <span className="font-medium">Entités ajoutées :</span> {resume.entites}
              </li>
              <li>
                <span className="font-medium">Permissions accordées :</span>{" "}
                {pluriel(resume.octrois, "octroi")}, {pluriel(resume.restrictions, "restriction")}
              </li>
              <li>
                <span className="font-medium">Périmètres individuels :</span> {resume.perimetres}
              </li>
            </ul>
          ),
        },
      ]}
    />
  );
}

export type LigneHistorique = {
  id: string;
  horodatage: Date;
  action: string;
  ressource: string;
  acteur: string;
  detail: string;
};

const LIBELLES_RESSOURCES: Readonly<Record<string, string>> = {
  utilisateur: "Compte",
  utilisateur_role: "Rôle",
  permission_utilisateur: "Permission individuelle",
  utilisateur_entite: "Entité ajoutée",
  utilisateur_perimetre: "Périmètre",
};

const LIBELLES_ACTIONS: Readonly<Record<string, string>> = {
  creation: "ajout",
  modification: "modification",
  suppression: "retrait",
  lecture: "consultation",
};

export function Historique({ lignes }: { lignes: readonly LigneHistorique[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Historique des accès</CardTitle>
        <CardDescription>
          Les 30 derniers changements du compte et de ses attributions (journal d&apos;audit).
        </CardDescription>
      </CardHeader>
      <CardContent>
        {lignes.length === 0 ? (
          <p className="text-muted-foreground text-sm">Aucun changement journalisé.</p>
        ) : (
          <Table
            aria-label="Historique des accès"
            className="[&_td]:whitespace-normal [&_th]:whitespace-normal"
          >
            <TableHeader>
              <TableRow>
                <TableHead>Quand</TableHead>
                <TableHead>Quoi</TableHead>
                <TableHead>Détail</TableHead>
                <TableHead>Par</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {lignes.map((l) => (
                <TableRow key={l.id}>
                  <TableCell className="whitespace-nowrap">
                    {formaterDateHeure(l.horodatage)}
                  </TableCell>
                  <TableCell>
                    {LIBELLES_RESSOURCES[l.ressource] ?? l.ressource} :{" "}
                    {LIBELLES_ACTIONS[l.action] ?? l.action}
                  </TableCell>
                  <TableCell className="text-muted-foreground text-sm">{l.detail}</TableCell>
                  <TableCell className="text-sm">{l.acteur}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
