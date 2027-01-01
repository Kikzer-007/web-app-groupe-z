import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { FilAdministration, lireRetours, Retours } from "@/components/administration/retours";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { LIBELLES_PERIMETRES, PERIMETRES_ADMIS } from "@/lib/administration/acces";
import { ENTITES_UI } from "@/lib/auth/libelles";
import { exiger } from "@/lib/authz";
import {
  CATALOGUE_PERMISSIONS,
  CODES_MODULES,
  LIBELLES_ACTION,
  MODULES,
  permissionsDuModule,
  type CodeModule,
} from "@/lib/authz/catalogue";
import { ENTITES } from "@/lib/authz/permissions";
import { modifierRole } from "../actions";

export const metadata: Metadata = { title: "Rôle" };

type Props = {
  params: Promise<{ code: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const schemaParams = z.object({ code: z.string().regex(/^[a-z][a-z_]{1,39}$/) });

/** Édition d'un rôle (FMS lot 0, étape 0.5, écran 3) : super-administrateur. */
export default async function PageRole({ params, searchParams }: Props) {
  const lu = schemaParams.safeParse(await params);
  if (!lu.success) {
    notFound();
  }
  const { db } = await exiger("role.gerer", `/administration/roles/${lu.data.code}`);
  const role = await db.role.findUnique({
    where: { code: lu.data.code },
    select: {
      code: true,
      libelle: true,
      description: true,
      actif: true,
      systeme: true,
      permissions: { select: { permission: true } },
      entites: { select: { entite: { select: { code: true } } } },
      perimetres: { select: { module: true, perimetre: true } },
      _count: { select: { utilisateurs: true } },
    },
  });
  if (!role) {
    notFound();
  }
  const { message, erreur } = lireRetours(await searchParams);
  const detenues = new Set(role.permissions.map((p) => p.permission));
  const entites = new Set(role.entites.map((e) => e.entite.code));
  const perimetreDe = (module: string) =>
    role.perimetres.find((p) => p.module === module)?.perimetre ?? "entite";

  return (
    <section aria-labelledby="titre" className="space-y-6">
      <FilAdministration
        pages={[{ libelle: "Rôles", href: "/administration/roles" }, { libelle: role.libelle }]}
      />
      <div className="min-w-0">
        <h1 id="titre" className="text-3xl break-words">
          {role.libelle}
          {role.systeme ? (
            <Badge variant="outline" className="ml-3 align-middle">
              Système
            </Badge>
          ) : null}
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          <code>{role.code}</code> · {role._count.utilisateurs} collaborateur
          {role._count.utilisateurs > 1 ? "s" : ""}. Les changements valent dès la requête suivante
          de chacun, et sont journalisés.
        </p>
      </div>
      <Retours message={message} erreur={erreur} />

      <form action={modifierRole} className="space-y-6">
        <input type="hidden" name="code" value={role.code} />
        <Card>
          <CardHeader>
            <CardTitle>Rôle</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="libelle">Libellé</Label>
              <Input
                id="libelle"
                name="libelle"
                defaultValue={role.libelle}
                required
                minLength={2}
                maxLength={80}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="description">Description</Label>
              <Input
                id="description"
                name="description"
                defaultValue={role.description ?? ""}
                maxLength={500}
              />
            </div>
            <div className="flex items-center gap-2">
              <Checkbox id="actif" name="actif" defaultChecked={role.actif} />
              <Label htmlFor="actif">Rôle actif</Label>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Entités</CardTitle>
            <CardDescription>Le rôle ouvre ces entités à ceux qui l&apos;ont.</CardDescription>
          </CardHeader>
          <CardContent>
            <fieldset className="flex flex-wrap gap-4">
              <legend className="sr-only">Entités du rôle</legend>
              {ENTITES.map((code) => (
                <div key={code} className="flex items-center gap-2">
                  <Checkbox
                    id={`entite-${code}`}
                    name="entites"
                    value={code}
                    defaultChecked={entites.has(code)}
                  />
                  <Label htmlFor={`entite-${code}`} className="font-normal">
                    {ENTITES_UI[code].libelle}
                  </Label>
                </div>
              ))}
            </fieldset>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Permissions et périmètres par module</CardTitle>
            <CardDescription>
              « Gérer les rôles » ne se met pas dans un rôle : elle vient du statut de
              super-administrateur.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            {CODES_MODULES.map((module: CodeModule) => {
              const permissions = permissionsDuModule(module).filter(
                (p) => !CATALOGUE_PERMISSIONS[p].reserveeSuperAdmin,
              );
              const admis = PERIMETRES_ADMIS[module];
              if (permissions.length === 0 && !admis) {
                return null;
              }
              return (
                <fieldset key={module} className="border-border rounded-lg border p-4">
                  <legend className="px-1 text-sm font-semibold">{MODULES[module].libelle}</legend>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {permissions.map((p) => (
                      <div key={p} className="flex items-start gap-2">
                        <Checkbox
                          id={`permission-${p}`}
                          name="permissions"
                          value={p}
                          defaultChecked={detenues.has(p)}
                        />
                        <Label htmlFor={`permission-${p}`} className="font-normal">
                          {CATALOGUE_PERMISSIONS[p].libelle}
                          <span className="text-muted-foreground block text-xs">
                            {LIBELLES_ACTION[CATALOGUE_PERMISSIONS[p].action]} · <code>{p}</code>
                          </span>
                        </Label>
                      </div>
                    ))}
                  </div>
                  {admis ? (
                    <div className="mt-3 max-w-xs space-y-1.5">
                      <Label htmlFor={`perimetre-${module}`}>Périmètre</Label>
                      <NativeSelect
                        id={`perimetre-${module}`}
                        name={`perimetre-${module}`}
                        defaultValue={perimetreDe(module)}
                        className="w-full"
                      >
                        {admis.map((p) => (
                          <NativeSelectOption key={p} value={p}>
                            {LIBELLES_PERIMETRES[p]}
                          </NativeSelectOption>
                        ))}
                      </NativeSelect>
                    </div>
                  ) : null}
                </fieldset>
              );
            })}
          </CardContent>
        </Card>

        <Button type="submit">Enregistrer le rôle</Button>
      </form>
    </section>
  );
}
