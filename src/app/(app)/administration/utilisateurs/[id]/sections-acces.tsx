import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
import { ENTITES_UI } from "@/lib/auth/libelles";
import { formaterDate, formaterDateHeure } from "@/lib/format";
import {
  ajouterEntite,
  definirPerimetre,
  dupliquerAcces,
  restreindrePermission,
  retirerEntite,
  retirerPerimetre,
} from "./exceptions-actions";

/**
 * Sections de la fiche d'accès (FMS lot 0, étape 0.5) : droits effectifs avec
 * leur origine, restrictions, entités ajoutées, périmètres, duplication,
 * historique. Composants serveur, formulaires sans JavaScript.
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

/** Droits effectifs, par module, avec l'origine de chaque permission. */
export function DroitsEffectifs({
  droits,
  perimetres,
}: {
  droits: readonly DroitDetaille[];
  perimetres: Readonly<Record<string, Perimetre>>;
}) {
  const modules = [...new Set(droits.map((d) => d.module))];
  return (
    <Card>
      <CardHeader>
        <CardTitle>Droits effectifs</CardTitle>
        <CardDescription>
          Ce que le collaborateur peut faire, et d&apos;où vient chaque droit : rôle, octroi
          individuel ou statut. Une restriction retire la permission, quels que soient les rôles ;
          un module désactivé la retire à tous.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {droits.length === 0 ? (
          <p className="text-muted-foreground text-sm">Aucun droit.</p>
        ) : (
          <Table
            aria-label="Droits effectifs"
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
                        {CATALOGUE_PERMISSIONS[d.permission].libelle}{" "}
                        <code className="text-muted-foreground text-xs">{d.permission}</code>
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
        )}
      </CardContent>
    </Card>
  );
}

/** Restreindre une permission détenue. */
export function FormulaireRestriction({
  utilisateurId,
  restreignables,
}: {
  utilisateurId: string;
  restreignables: readonly (keyof typeof CATALOGUE_PERMISSIONS)[];
}) {
  return (
    <form action={restreindrePermission} className="border-border space-y-4 rounded-lg border p-4">
      <h2 className="text-base font-semibold">Restreindre une permission</h2>
      <input type="hidden" name="utilisateurId" value={utilisateurId} />
      <div className="space-y-1.5">
        <Label htmlFor="permission-restreinte">Permission à retirer</Label>
        <NativeSelect
          id="permission-restreinte"
          name="permission"
          className="w-full"
          required
          disabled={restreignables.length === 0}
        >
          {restreignables.map((p) => (
            <NativeSelectOption key={p} value={p}>
              {CATALOGUE_PERMISSIONS[p].libelle} ({p})
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <ChampMotif
        id="motif-restriction"
        aide="Obligatoire : pourquoi retirer cette permission malgré le rôle (conservé dans le journal)."
      />
      <Button type="submit" variant="outline" disabled={restreignables.length === 0}>
        Restreindre
      </Button>
    </form>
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
          <p className="text-muted-foreground text-sm">Aucune entité ajoutée.</p>
        ) : (
          <ul className="divide-border divide-y" aria-label="Entités ajoutées">
            {lignes.map((l) => (
              <li key={l.id} className="flex flex-wrap items-start justify-between gap-3 py-2">
                <div className="text-sm">
                  <Badge
                    variant="outline"
                    className={`border-l-2 ${ENTITES_UI[l.entite.code].couleurBordure}`}
                  >
                    {ENTITES_UI[l.entite.code].libelle}
                  </Badge>
                  <p className="text-muted-foreground mt-1">
                    Motif : {l.motif} · ajoutée le {formaterDateHeure(l.createdAt)}
                    {l.attribuePar ? ` par ${l.attribuePar.prenom} ${l.attribuePar.nom}` : ""}
                  </p>
                </div>
                <form action={retirerEntite}>
                  <input type="hidden" name="utilisateurId" value={utilisateurId} />
                  <input type="hidden" name="id" value={l.id} />
                  <Button type="submit" variant="outline" size="sm">
                    Retirer
                    <span className="sr-only">
                      {" "}
                      l&apos;entité {ENTITES_UI[l.entite.code].libelle}
                    </span>
                  </Button>
                </form>
              </li>
            ))}
          </ul>
        )}
        {disponibles.length > 0 ? (
          <form action={ajouterEntite} className="border-border space-y-4 rounded-lg border p-4">
            <h2 className="text-base font-semibold">Ajouter une entité</h2>
            <input type="hidden" name="utilisateurId" value={utilisateurId} />
            <div className="space-y-1.5">
              <Label htmlFor="entite-ajoutee">Entité</Label>
              <NativeSelect id="entite-ajoutee" name="entite" className="w-full" required>
                {disponibles.map((code) => (
                  <NativeSelectOption key={code} value={code}>
                    {ENTITES_UI[code].libelle}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
            <ChampMotif id="motif-entite" aide="Obligatoire (conservé dans le journal)." />
            <Button type="submit" variant="outline">
              Ajouter l&apos;entité
            </Button>
          </form>
        ) : null}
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
            {lignes.map((l) => (
              <li key={l.id} className="flex flex-wrap items-start justify-between gap-3 py-2">
                <div className="text-sm">
                  <p className="font-medium">
                    {MODULES[l.module as CodeModule]?.libelle ?? l.module} :{" "}
                    {LIBELLES_PERIMETRES[l.perimetre]}
                  </p>
                  <p className="text-muted-foreground">
                    Motif : {l.motif} · le {formaterDateHeure(l.createdAt)}
                    {l.attribuePar ? ` par ${l.attribuePar.prenom} ${l.attribuePar.nom}` : ""}
                  </p>
                </div>
                <form action={retirerPerimetre}>
                  <input type="hidden" name="utilisateurId" value={utilisateurId} />
                  <input type="hidden" name="id" value={l.id} />
                  <Button type="submit" variant="outline" size="sm">
                    Retirer<span className="sr-only"> le périmètre {l.module}</span>
                  </Button>
                </form>
              </li>
            ))}
          </ul>
        ) : null}
        <form action={definirPerimetre} className="border-border space-y-4 rounded-lg border p-4">
          <h2 className="text-base font-semibold">Définir un périmètre individuel</h2>
          <input type="hidden" name="utilisateurId" value={utilisateurId} />
          <div className="space-y-1.5">
            <Label htmlFor="choix-perimetre">Module et périmètre</Label>
            <NativeSelect id="choix-perimetre" name="choix" className="w-full" required>
              {choix.map(({ module, perimetre }) => (
                <NativeSelectOption key={`${module}:${perimetre}`} value={`${module}:${perimetre}`}>
                  {MODULES[module].libelle} : {LIBELLES_PERIMETRES[perimetre]}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
          <ChampMotif id="motif-perimetre" aide="Obligatoire (conservé dans le journal)." />
          <Button type="submit" variant="outline">
            Enregistrer le périmètre
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

export function Duplication({
  utilisateurId,
  collegues,
}: {
  utilisateurId: string;
  collegues: readonly { id: string; prenom: string; nom: string }[];
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Dupliquer vers un autre collaborateur</CardTitle>
        <CardDescription>
          Copie les rôles, entités ajoutées, octrois, restrictions et périmètres (pas le statut de
          super-administrateur). Tout ou rien : si une attribution dépasse vos droits, rien
          n&apos;est copié.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form action={dupliquerAcces} className="space-y-4">
          <input type="hidden" name="utilisateurId" value={utilisateurId} />
          <div className="space-y-1.5">
            <Label htmlFor="cible-duplication">Collaborateur qui reçoit les accès</Label>
            <NativeSelect id="cible-duplication" name="cibleId" className="w-full" required>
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
          <Button type="submit" variant="outline" disabled={collegues.length === 0}>
            Dupliquer les accès
          </Button>
        </form>
      </CardContent>
    </Card>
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
