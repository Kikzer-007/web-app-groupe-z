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
import type { Prisma } from "@/lib/db";
import { droitsDeFiche, rolesCharges, SELECTION_DROITS } from "@/lib/authz/chargement";

import { formaterDateHeure } from "@/lib/format";
import {
  accorderPermission,
  inviterCompteLocal,
  modifierCompte,
  retirerPermission,
} from "./actions";
import { etatCompteLocal, LIBELLES_ETAT_COMPTE_LOCAL } from "@/lib/auth/compte-local-regles";
import { detaillerDroits, LIBELLES_PERIMETRES } from "@/lib/administration/acces";
import { ENTITES } from "@/lib/authz/permissions";
import {
  DroitsEffectifs,
  Duplication,
  EntitesAjoutees,
  FormulaireRestriction,
  Historique,
  Perimetres,
  type LigneHistorique,
} from "./sections-acces";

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
      methodeConnexion: true,
      invitationExpireLe: true,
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
      entitesAjoutees: {
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          motif: true,
          createdAt: true,
          entite: { select: { code: true } },
          attribuePar: { select: { prenom: true, nom: true } },
        },
      },
      perimetres: {
        orderBy: { module: "asc" },
        select: {
          id: true,
          module: true,
          perimetre: true,
          motif: true,
          createdAt: true,
          attribuePar: { select: { prenom: true, nom: true } },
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
  const [roles, modulesInactifs, collegues, historique, entitesRef] = await Promise.all([
    db.role.findMany({
      where: { OR: [{ actif: true }, { utilisateurs: { some: { utilisateurId: fiche.id } } }] },
      orderBy: { libelle: "asc" },
      select: { id: true, code: true, libelle: true, actif: true },
    }),
    db.module.findMany({ where: { actif: false }, select: { code: true } }),
    db.utilisateur.findMany({
      where: { id: { not: fiche.id }, ...(acteur.superAdmin ? {} : { superAdmin: false }) },
      orderBy: [{ nom: "asc" }, { prenom: "asc" }],
      select: { id: true, prenom: true, nom: true },
    }),
    chargerHistorique(db, fiche.id),
    db.entite.findMany({ select: { id: true, code: true } }),
  ]);
  const inactifs = modulesInactifs.map((m) => m.code);
  const droitsDetailles = detaillerDroits(fiche, inactifs);
  const droitsEffectifs = droitsDeFiche(fiche, inactifs);
  const restreignables = droitsDetailles.filter((d) => d.effectif).map((d) => d.permission);
  const lignesHistorique = decrireHistorique(historique, {
    roles: new Map(roles.map((r) => [r.id, r.libelle])),
    entites: new Map(entitesRef.map((e) => [e.id, ENTITES_UI[e.code].libelle])),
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
  // Compte local (étape 0.8) : état d'activation lu dans les tables d'authentification.
  const compteLocal =
    fiche.methodeConnexion === "local"
      ? await (async () => {
          const [motDePasse, compte] = await Promise.all([
            db.authAccount.count({ where: { userId: fiche.id, providerId: "credential" } }),
            db.authUser.findUnique({
              where: { id: fiche.id },
              select: { twoFactorEnabled: true },
            }),
          ]);
          const motDePasseDefini = motDePasse > 0;
          return {
            motDePasseDefini,
            etat: etatCompteLocal({
              motDePasseDefini,
              doubleAuthentification: compte?.twoFactorEnabled ?? false,
              invitationExpireLe: fiche.invitationExpireLe,
              maintenant: new Date(),
            }),
          };
        })()
      : null;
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
          {fiche.email} · {fiche.methodeConnexion === "local" ? "compte local" : "compte Microsoft"}{" "}
          · compte créé le {formaterDateHeure(fiche.createdAt)} · dernière connexion :{" "}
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

      {compteLocal ? (
        <Card id="connexion-locale">
          <CardHeader>
            <CardTitle>Connexion par e-mail et mot de passe</CardTitle>
            <CardDescription>
              {LIBELLES_ETAT_COMPTE_LOCAL[compteLocal.etat]}
              {compteLocal.etat === "invitation_envoyee" && fiche.invitationExpireLe
                ? ` (lien valable jusqu'au ${formaterDateHeure(fiche.invitationExpireLe)})`
                : ""}
              .
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-3">
            {compteLocal.motDePasseDefini ? (
              <form action={inviterCompteLocal}>
                <input type="hidden" name="utilisateurId" value={fiche.id} />
                <input type="hidden" name="reinitialiser" value="1" />
                <Button type="submit" variant="outline">
                  Réinitialiser l&apos;accès
                </Button>
                <p className="text-muted-foreground mt-2 max-w-md text-xs">
                  Retire le mot de passe, la double authentification et les sessions ouvertes, puis
                  envoie une nouvelle invitation (téléphone perdu, codes de secours épuisés).
                </p>
              </form>
            ) : (
              <form action={inviterCompteLocal}>
                <input type="hidden" name="utilisateurId" value={fiche.id} />
                <Button type="submit">
                  {compteLocal.etat === "invitation_a_envoyer"
                    ? "Envoyer l'invitation"
                    : "Renvoyer l'invitation"}
                </Button>
              </form>
            )}
          </CardContent>
        </Card>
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

        <EntitesAjoutees
          utilisateurId={fiche.id}
          lignes={fiche.entitesAjoutees}
          disponibles={ENTITES.filter((e) => !droitsEffectifs.entites.includes(e))}
        />
      </div>

      <DroitsEffectifs droits={droitsDetailles} perimetres={droitsEffectifs.perimetres} />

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

          <FormulaireRestriction utilisateurId={fiche.id} restreignables={restreignables} />
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Perimetres
          utilisateurId={fiche.id}
          lignes={fiche.perimetres}
          effectifs={droitsEffectifs.perimetres}
        />
        <Duplication utilisateurId={fiche.id} collegues={collegues} />
      </div>

      <Historique lignes={lignesHistorique} />
    </section>
  );
}

const RESSOURCES_ATTRIBUTION = [
  "utilisateur_role",
  "permission_utilisateur",
  "utilisateur_entite",
  "utilisateur_perimetre",
] as const;

/** Changements du compte et de ses attributions (journal ; RLS : `audit.lire_tout`). */
function chargerHistorique(db: Awaited<ReturnType<typeof exiger>>["db"], id: string) {
  const parUtilisateur = (champ: "avant" | "apres") =>
    RESSOURCES_ATTRIBUTION.map((ressource): Prisma.JournalAuditWhereInput => ({
      ressource,
      [champ]: { path: ["utilisateur_id"], equals: id },
    }));
  return db.journalAudit.findMany({
    where: {
      OR: [
        { ressource: "utilisateur", ressourceId: id, action: { in: ["creation", "modification"] } },
        ...parUtilisateur("apres"),
        ...parUtilisateur("avant"),
      ],
    },
    orderBy: { horodatage: "desc" },
    take: 30,
    select: {
      id: true,
      horodatage: true,
      action: true,
      ressource: true,
      acteurLibelle: true,
      avant: true,
      apres: true,
      utilisateur: { select: { prenom: true, nom: true } },
    },
  });
}

type Ligne = Record<string, unknown> | null;

function decrireHistorique(
  lignes: Awaited<ReturnType<typeof chargerHistorique>>,
  noms: { roles: Map<string, string>; entites: Map<string, string> },
): LigneHistorique[] {
  return lignes.map((l) => {
    const avant = (l.avant ?? null) as Ligne;
    const apres = (l.apres ?? null) as Ligne;
    const valeur = apres ?? avant ?? {};
    const texte = (cle: string) => (typeof valeur[cle] === "string" ? (valeur[cle] as string) : "");
    let detail = "";
    switch (l.ressource) {
      case "utilisateur_role":
        detail = noms.roles.get(texte("role_id")) ?? "rôle supprimé";
        break;
      case "permission_utilisateur":
        detail = `${texte("effet") === "restriction" ? "restriction" : "octroi"} ${texte("permission")}`;
        break;
      case "utilisateur_entite":
        detail = noms.entites.get(texte("entite_id")) ?? "";
        break;
      case "utilisateur_perimetre": {
        const p = texte("perimetre");
        detail = `${texte("module")} : ${p in LIBELLES_PERIMETRES ? LIBELLES_PERIMETRES[p as keyof typeof LIBELLES_PERIMETRES] : p}`;
        break;
      }
      case "utilisateur": {
        const changes = ["actif", "super_admin", "nom", "prenom", "email"].filter(
          (c) => avant && apres && JSON.stringify(avant[c]) !== JSON.stringify(apres[c]),
        );
        detail = changes
          .map((c) => `${c} : ${JSON.stringify(avant?.[c])} → ${JSON.stringify(apres?.[c])}`)
          .join(", ");
        break;
      }
    }
    const motif = texte("motif");
    return {
      id: l.id,
      horodatage: l.horodatage,
      action: l.action,
      ressource: l.ressource,
      acteur: l.utilisateur
        ? `${l.utilisateur.prenom} ${l.utilisateur.nom}`
        : (l.acteurLibelle ?? "système"),
      detail: motif ? `${detail} (${motif})` : detail,
    };
  });
}
