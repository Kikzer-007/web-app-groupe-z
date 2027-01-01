import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { permissionsAccordables } from "@/lib/administration/regles";
import { journaliserLecture } from "@/lib/audit";
import { ENTITES_UI } from "@/lib/auth/libelles";
import { exiger, LIBELLES_PERMISSIONS, estPermission } from "@/lib/authz";
import type { Prisma } from "@/lib/db";
import { droitsDeFiche, rolesCharges, SELECTION_DROITS } from "@/lib/authz/chargement";

import { formaterDateHeure } from "@/lib/format";
import { inviterCompteLocal, modifierCompte } from "./actions";
import { etatCompteLocal, LIBELLES_ETAT_COMPTE_LOCAL } from "@/lib/auth/compte-local-regles";
import { detaillerDroits, LIBELLES_PERIMETRES } from "@/lib/administration/acces";
import { MODULES, type CodeModule } from "@/lib/authz/catalogue";
import { ENTITES } from "@/lib/authz/permissions";
import {
  BandeauEtatCompte,
  DroitsEffectifs,
  Duplication,
  EntitesAjoutees,
  Historique,
  Perimetres,
  PermissionsIndividuelles,
  type LigneHistorique,
} from "./sections-acces";

const schemaParams = z.object({ id: z.string().min(1).max(64) });
const schemaRecherche = z.object({ message: z.string().optional(), erreur: z.string().optional() });

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export const metadata: Metadata = { title: "Comptes et accès" };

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
  // Compte inactif (ADM-07) : aucun droit ; on montre, replié, ce que donneront ses rôles.
  const droitsAffiches = fiche.actif
    ? droitsDetailles
    : detaillerDroits({ ...fiche, actif: true }, inactifs);
  const aUnRoleActif = fiche.roles.some(({ role }) => role.actif);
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
          Comptes et accès
        </Link>
        <span aria-hidden="true"> / </span>
        <span aria-current="page" className="break-words">
          {nomComplet}
        </span>
      </nav>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 id="titre" className="text-3xl break-words">
            {nomComplet}
            {fiche.superAdmin ? (
              <Badge variant="secondary" className="ml-3 align-middle">
                Super-administrateur
              </Badge>
            ) : null}
          </h1>
          <p className="text-muted-foreground mt-1 text-sm [overflow-wrap:anywhere]">
            {fiche.email} ·{" "}
            {fiche.methodeConnexion === "local" ? "compte local" : "compte Microsoft"} · compte créé
            le {formaterDateHeure(fiche.createdAt)} · dernière connexion :{" "}
            {fiche.derniereConnexion ? formaterDateHeure(fiche.derniereConnexion) : "jamais"}
          </p>
        </div>
        {/* Action secondaire (ADM-14) : hors du flux de la fiche. */}
        <Duplication
          utilisateurId={fiche.id}
          nomSource={nomComplet}
          collegues={collegues}
          resume={{
            roles: fiche.roles.map(({ role }) => role.libelle),
            entites: fiche.entitesAjoutees.length,
            octrois: fiche.permissions.filter((p) => p.effet !== "restriction").length,
            restrictions: fiche.permissions.filter((p) => p.effet === "restriction").length,
            perimetres: fiche.perimetres.length,
          }}
        />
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

      {fiche.superAdmin ? null : (
        <BandeauEtatCompte
          utilisateurId={fiche.id}
          actif={fiche.actif}
          roles={[...codesAttribues]}
          aUnRoleActif={aUnRoleActif}
          estSoiMeme={estSoiMeme}
        />
      )}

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
        <Card id="compte-et-roles" className="scroll-mt-6">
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
                {roles.length === 0 ? (
                  <p className="text-muted-foreground text-sm">
                    Aucun rôle actif.{" "}
                    <Link href="/administration/roles" className="underline">
                      Créer un rôle
                    </Link>
                  </p>
                ) : null}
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

      <DroitsEffectifs
        droits={droitsAffiches}
        perimetres={droitsEffectifs.perimetres}
        compteInactif={!fiche.actif}
        sansRole={!aUnRoleActif}
      />

      <PermissionsIndividuelles
        utilisateurId={fiche.id}
        lignes={fiche.permissions}
        accordables={accordables}
        restreignables={restreignables}
        compteInactif={!fiche.actif}
      />

      <Perimetres
        utilisateurId={fiche.id}
        lignes={fiche.perimetres}
        effectifs={droitsEffectifs.perimetres}
      />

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
      case "permission_utilisateur": {
        const code = texte("permission");
        detail = `${texte("effet") === "restriction" ? "restriction" : "octroi"} « ${estPermission(code) ? LIBELLES_PERMISSIONS[code] : code} »`;
        break;
      }
      case "utilisateur_entite":
        detail = noms.entites.get(texte("entite_id")) ?? "";
        break;
      case "utilisateur_perimetre": {
        const p = texte("perimetre");
        const m = texte("module");
        detail = `${m in MODULES ? MODULES[m as CodeModule].libelle : m} : ${p in LIBELLES_PERIMETRES ? LIBELLES_PERIMETRES[p as keyof typeof LIBELLES_PERIMETRES] : p}`;
        break;
      }
      case "utilisateur": {
        const changes = ["actif", "super_admin", "nom", "prenom", "email"].filter(
          (c) => avant && apres && JSON.stringify(avant[c]) !== JSON.stringify(apres[c]),
        );
        detail = changes.map((c) => decrireChangement(c, avant?.[c], apres?.[c])).join(" ; ");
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

const LIBELLES_CHAMPS: Readonly<Record<string, string>> = {
  nom: "Nom",
  prenom: "Prénom",
  email: "E-mail",
};

/** Changement d'un champ du compte, en clair (ADM-22 : « Compte activé »). */
function decrireChangement(champ: string, avant: unknown, apres: unknown): string {
  if (champ === "actif") {
    return apres === true ? "Compte activé" : "Compte désactivé";
  }
  if (champ === "super_admin") {
    return apres === true
      ? "Statut de super-administrateur accordé"
      : "Statut de super-administrateur retiré";
  }
  const valeur = (v: unknown) => (typeof v === "string" && v ? v : "—");
  return `${LIBELLES_CHAMPS[champ] ?? champ} : ${valeur(avant)} → ${valeur(apres)}`;
}
