import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { permissionsAccordables } from "@/lib/administration/regles";
import { journaliserLecture } from "@/lib/audit";
import { ENTITES_UI } from "@/lib/auth/libelles";
import { exiger, LIBELLES_PERMISSIONS, estPermission } from "@/lib/authz";
import { droitsDeFiche, rolesCharges, SELECTION_DROITS } from "@/lib/authz/chargement";
import type { Permission, PermissionEntite } from "@/lib/authz";

type PermissionIndividuelle = Exclude<Permission, PermissionEntite>;
import { formaterDateHeure } from "@/lib/format";
import { accorderPermission, modifierCompte, retirerPermission } from "./actions";

const schemaParams = z.object({ id: z.string().min(1).max(64) });
const schemaRecherche = z.object({ message: z.string().optional(), erreur: z.string().optional() });

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export const metadata: Metadata = { title: "Collaborateur" };

export default async function PageUtilisateur({ params, searchParams }: Props) {
  const lu = schemaParams.safeParse(await params);
  if (!lu.success) {
    notFound();
  }
  const {
    db,
    contexte,
    utilisateur: acteur,
  } = await exiger("utilisateur.gerer", `/administration/utilisateurs/${lu.data.id}`);
  const fiche = await db.utilisateur.findUnique({
    where: { id: lu.data.id },
    select: {
      id: true,
      nom: true,
      prenom: true,
      email: true,
      actif: true,
      superAdmin: true,
      derniereConnexion: true,
      createdAt: true,
      roles: SELECTION_DROITS.roles,
      permissions: {
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          permission: true,
          effet: true,
          motif: true,
          createdAt: true,
          accordeePar: { select: { nom: true, prenom: true } },
        },
      },
    },
  });
  // Un administrateur ne voit pas la fiche d'un super-administrateur (D5).
  if (!fiche || (fiche.superAdmin && !acteur.superAdmin)) {
    notFound();
  }
  await journaliserLecture(contexte, { ressource: "utilisateur", ressourceId: fiche.id });

  const retours = schemaRecherche.safeParse(await searchParams);
  const message = retours.success ? retours.data.message : undefined;
  const erreur = retours.success ? retours.data.erreur : undefined;
  const roles = await db.role.findMany({
    where: { OR: [{ actif: true }, { utilisateurs: { some: { utilisateurId: fiche.id } } }] },
    orderBy: { libelle: "asc" },
    select: { code: true, libelle: true, actif: true },
  });
  const codesAttribues = new Set(fiche.roles.map(({ role }) => role.code));
  // Permissions et entités portées par les rôles (sans les octrois individuels).
  const droitsDesRoles = droitsDeFiche({ actif: true, roles: fiche.roles, permissions: [] });
  const accordables = permissionsAccordables(
    rolesCharges({ actif: true, roles: fiche.roles, permissions: [] }).flatMap(
      (r) => r.permissions,
    ),
    fiche.permissions.map((p) => p.permission),
    acteur,
  );
  const estSoiMeme = fiche.id === acteur.id;
  const nomComplet = `${fiche.prenom} ${fiche.nom}`;

  return (
    <section aria-labelledby="titre" className="space-y-6">
      <nav aria-label="Fil d'Ariane" className="text-muted-foreground text-sm">
        <Link href="/administration" className="hover:underline">
          Administration
        </Link>
        <span aria-hidden="true"> / </span>
        <Link href="/administration/utilisateurs" className="hover:underline">
          Collaborateurs
        </Link>
        <span aria-hidden="true"> / </span>
        <span aria-current="page">{nomComplet}</span>
      </nav>
      <div>
        <h1 id="titre" className="text-2xl font-semibold">
          {nomComplet}
          {fiche.superAdmin ? (
            <Badge variant="secondary" className="ml-3 align-middle">
              Super-administrateur
            </Badge>
          ) : null}
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          {fiche.email} · compte créé le {formaterDateHeure(fiche.createdAt)} · dernière connexion :{" "}
          {fiche.derniereConnexion ? formaterDateHeure(fiche.derniereConnexion) : "jamais"}
        </p>
      </div>

      {message ? (
        <p
          role="status"
          className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-900"
        >
          {message}
        </p>
      ) : null}
      {erreur ? (
        <p
          role="alert"
          className="border-danger/40 bg-danger/10 text-danger rounded-lg border px-3 py-2 text-sm"
        >
          {erreur}
        </p>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Compte et rôles</CardTitle>
            <CardDescription>
              Les rôles fixent les entités accessibles et les permissions de base ; plusieurs rôles
              s&apos;additionnent. Sans rôle ou inactif, un compte ne peut rien ouvrir.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form action={modifierCompte} className="space-y-4">
              <input type="hidden" name="utilisateurId" value={fiche.id} />
              <fieldset className="space-y-2" disabled={estSoiMeme}>
                <legend className="text-sm font-medium">Rôles</legend>
                {roles.map((r) => (
                  <div key={r.code} className="flex items-center gap-2">
                    <Checkbox
                      id={`role-${r.code}`}
                      name="roles"
                      value={r.code}
                      defaultChecked={codesAttribues.has(r.code)}
                    />
                    <Label htmlFor={`role-${r.code}`} className="font-normal">
                      {r.libelle}
                      {r.actif ? null : (
                        <span className="text-muted-foreground text-xs"> (rôle désactivé)</span>
                      )}
                    </Label>
                  </div>
                ))}
              </fieldset>
              {estSoiMeme
                ? [...codesAttribues].map((code) => (
                    <input key={code} type="hidden" name="roles" value={code} />
                  ))
                : null}
              <div className="flex items-center gap-2">
                <Checkbox
                  id="actif"
                  name="actif"
                  defaultChecked={fiche.actif}
                  disabled={estSoiMeme}
                />
                <Label htmlFor="actif">Compte actif</Label>
                {estSoiMeme ? <input type="hidden" name="actif" value="on" /> : null}
              </div>
              {estSoiMeme ? (
                <p className="text-muted-foreground text-xs">
                  Vous ne pouvez pas modifier vos propres rôles ni désactiver votre compte.
                </p>
              ) : null}
              <div role="group" className="flex flex-wrap gap-1" aria-label="Entités des rôles">
                {droitsDesRoles.entites.map((code) => (
                  <Badge
                    key={code}
                    variant="outline"
                    className={`border-l-2 ${ENTITES_UI[code].couleurBordure}`}
                  >
                    {ENTITES_UI[code].libelle}
                  </Badge>
                ))}
              </div>
              <Button type="submit" disabled={estSoiMeme}>
                Enregistrer le compte
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Permissions des rôles</CardTitle>
            <CardDescription>
              Portées automatiquement par{" "}
              {droitsDesRoles.roles.length > 1 ? "les rôles attribués" : "le rôle attribué"}.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {droitsDesRoles.roles.length > 0 ? (
              <ul className="space-y-1 text-sm" aria-label="Permissions des rôles">
                {droitsDesRoles.permissions
                  .filter((p): p is PermissionIndividuelle => estPermission(p))
                  .map((p) => (
                    <li key={p} className="flex items-baseline gap-2">
                      <span>{LIBELLES_PERMISSIONS[p]}</span>
                      <code className="text-muted-foreground text-xs">{p}</code>
                    </li>
                  ))}
              </ul>
            ) : (
              <p className="text-muted-foreground text-sm">Aucun rôle attribué.</p>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Permissions individuelles</CardTitle>
          <CardDescription>
            Accordées en plus du rôle, avec un motif. Elles sont appliquées par la base de données
            (documents sensibles) et visibles dans le journal d&apos;audit. Les permissions nLPD ne
            s&apos;accordent pas individuellement.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {fiche.permissions.length === 0 ? (
            <p className="text-muted-foreground text-sm">Aucune permission individuelle.</p>
          ) : (
            <ul className="divide-border divide-y" aria-label="Permissions individuelles accordées">
              {fiche.permissions.map((p) => (
                <li key={p.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                  <div className="text-sm">
                    <p className="font-medium">
                      {p.effet === "restriction" ? (
                        <Badge variant="destructive" className="mr-2">
                          Retirée
                        </Badge>
                      ) : null}
                      {estPermission(p.permission)
                        ? LIBELLES_PERMISSIONS[p.permission]
                        : p.permission}{" "}
                      <code className="text-muted-foreground text-xs">{p.permission}</code>
                    </p>
                    <p className="text-muted-foreground mt-0.5">
                      Motif : {p.motif}
                      {" · "}
                      {p.effet === "restriction" ? "retirée" : "accordée"} le{" "}
                      {formaterDateHeure(p.createdAt)}
                      {p.accordeePar ? ` par ${p.accordeePar.prenom} ${p.accordeePar.nom}` : ""}
                    </p>
                  </div>
                  <form action={retirerPermission}>
                    <input type="hidden" name="utilisateurId" value={fiche.id} />
                    <input type="hidden" name="id" value={p.id} />
                    <Button type="submit" variant="outline" size="sm">
                      Retirer
                      <span className="sr-only"> la permission {p.permission}</span>
                    </Button>
                  </form>
                </li>
              ))}
            </ul>
          )}

          <form
            action={accorderPermission}
            className="border-border space-y-4 rounded-lg border p-4"
          >
            <h2 className="text-base font-semibold">Accorder une permission</h2>
            <input type="hidden" name="utilisateurId" value={fiche.id} />
            <div className="space-y-1.5">
              <Label htmlFor="permission">Permission</Label>
              <NativeSelect
                id="permission"
                name="permission"
                className="w-full"
                required
                disabled={accordables.length === 0}
              >
                {accordables.map((p) => (
                  <NativeSelectOption key={p} value={p}>
                    {LIBELLES_PERMISSIONS[p]} ({p})
                  </NativeSelectOption>
                ))}
              </NativeSelect>
              {accordables.length === 0 ? (
                <p className="text-muted-foreground text-xs">
                  Toutes les permissions accordables sont déjà portées par le rôle ou accordées.
                </p>
              ) : null}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="motif">Motif</Label>
              <Textarea
                id="motif"
                name="motif"
                required
                minLength={3}
                maxLength={500}
                rows={2}
                aria-describedby="motif-aide"
              />
              <p id="motif-aide" className="text-muted-foreground text-xs">
                Obligatoire : pourquoi ce collaborateur a besoin de cette permission (conservé dans
                le journal d&apos;audit).
              </p>
            </div>
            <Button type="submit" disabled={accordables.length === 0}>
              Accorder
            </Button>
          </form>
        </CardContent>
      </Card>
    </section>
  );
}
