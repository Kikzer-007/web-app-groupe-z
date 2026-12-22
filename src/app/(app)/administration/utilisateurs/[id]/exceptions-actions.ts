"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { LIBELLES_PERIMETRES, perimetreAdmis } from "@/lib/administration/acces";
import { MESSAGES_REFUS, peutAttribuer, type Attribution } from "@/lib/administration/regles";
import { avecAutorisation } from "@/lib/authz";
import { SELECTION_DROITS } from "@/lib/authz/chargement";
import { ENTITES_UI } from "@/lib/auth/libelles";
import { MODULES, type CodeModule } from "@/lib/authz/catalogue";
import { ENTITES, estPermission, LIBELLES_PERMISSIONS } from "@/lib/authz/permissions";
import { transactionPour, type DbContextuel } from "@/lib/db";

/**
 * Exceptions individuelles de la fiche d'accès (FMS lot 0, étape 0.5) :
 * restrictions, entités ajoutées, périmètres, duplication vers un autre
 * collaborateur. Chaque action : `utilisateur.gerer`, validation zod,
 * peutAttribuer (la base applique les mêmes règles en RLS), écriture
 * journalisée par les triggers d'audit, retour sur la fiche.
 */

/** Libellé d'une permission pour les messages (« Consulter les collaborateurs »). */
function libellePermission(code: string): string {
  return estPermission(code) ? LIBELLES_PERMISSIONS[code] : code;
}

function retour(utilisateurId: string, cle: "message" | "erreur", texte: string): never {
  revalidatePath("/administration/utilisateurs");
  revalidatePath("/administration/acces");
  redirect(
    `/administration/utilisateurs/${encodeURIComponent(utilisateurId)}?${cle}=${encodeURIComponent(texte)}`,
  );
}

const motif = z
  .string()
  .trim()
  .min(3, "Indiquez le motif (3 caractères au moins)")
  .max(500, "Motif trop long (500 caractères au plus)");

/** Lit un formulaire ; en cas d'erreur, revient sur la fiche avec le message. */
function lire<T extends z.ZodTypeAny>(schema: T, formData: FormData): z.infer<T> {
  const lu = schema.safeParse(Object.fromEntries(formData));
  if (!lu.success) {
    const utilisateurId = String(formData.get("utilisateurId") ?? "");
    if (!utilisateurId) {
      redirect("/administration/utilisateurs");
    }
    retour(
      utilisateurId,
      "erreur",
      lu.error.issues.map((i) => i.message).join(" ") || "Saisie invalide.",
    );
  }
  return lu.data;
}

/** Message lisible pour un refus de la base (RLS, contrainte). */
function messageBase(erreur: unknown): string {
  const texte = erreur instanceof Error ? erreur.message : String(erreur);
  if (/row-level security|42501/i.test(texte)) {
    return "Refusé : cette attribution dépasse vos propres droits.";
  }
  if (/check constraint|23514/i.test(texte)) {
    return "Refusé : valeur non admise.";
  }
  return "L'enregistrement a échoué.";
}

async function cible(db: DbContextuel, utilisateurId: string) {
  return db.utilisateur.findUnique({
    where: { id: utilisateurId },
    select: { id: true, superAdmin: true },
  });
}

/** Vérifie peutAttribuer pour la cible ; revient sur la fiche si refusé. */
async function verifier(
  db: DbContextuel,
  acteur: Parameters<typeof peutAttribuer>[0],
  utilisateurId: string,
  attribution: Attribution,
): Promise<void> {
  const fiche = await cible(db, utilisateurId);
  if (!fiche) {
    retour(utilisateurId, "erreur", "Collaborateur introuvable.");
  }
  const refus = peutAttribuer(acteur, fiche, attribution);
  if (refus) {
    retour(utilisateurId, "erreur", MESSAGES_REFUS[refus]);
  }
}

// --- Restriction -------------------------------------------------------------

const schemaRestriction = z.object({
  utilisateurId: z.string().min(1),
  permission: z.string().refine(estPermission, "Permission inconnue"),
  motif,
});

/** Retire une permission, quels que soient les rôles (remplace un octroi existant). */
export async function restreindrePermission(formData: FormData): Promise<void> {
  const saisie = lire(schemaRestriction, formData);
  let erreur: string | null = null;
  await avecAutorisation(
    "utilisateur.gerer",
    async ({ db, utilisateur }) => {
      await verifier(db, utilisateur, saisie.utilisateurId, {
        type: "restriction",
        permission: saisie.permission,
      });
      try {
        await db.permissionUtilisateur.upsert({
          where: {
            utilisateurId_permission: {
              utilisateurId: saisie.utilisateurId,
              permission: saisie.permission,
            },
          },
          create: {
            utilisateurId: saisie.utilisateurId,
            permission: saisie.permission,
            effet: "restriction",
            motif: saisie.motif,
            accordeeParId: utilisateur.id,
          },
          update: { effet: "restriction", motif: saisie.motif, accordeeParId: utilisateur.id },
        });
      } catch (e) {
        erreur = messageBase(e);
      }
    },
    `/administration/utilisateurs/${saisie.utilisateurId}`,
  );
  retour(
    saisie.utilisateurId,
    erreur ? "erreur" : "message",
    erreur ?? `Permission « ${libellePermission(saisie.permission)} » restreinte.`,
  );
}

// --- Entités ajoutées --------------------------------------------------------

const schemaEntite = z.object({
  utilisateurId: z.string().min(1),
  entite: z.enum(ENTITES as [string, ...string[]]),
  motif,
});

export async function ajouterEntite(formData: FormData): Promise<void> {
  const saisie = lire(schemaEntite, formData);
  let erreur: string | null = null;
  await avecAutorisation(
    "utilisateur.gerer",
    async ({ db, utilisateur }) => {
      await verifier(db, utilisateur, saisie.utilisateurId, { type: "entite" });
      const entite = await db.entite.findFirst({
        where: { code: saisie.entite as (typeof ENTITES)[number] },
        select: { id: true },
      });
      if (!entite) {
        erreur = "Entité inconnue.";
        return;
      }
      try {
        await db.utilisateurEntite.upsert({
          where: {
            utilisateurId_entiteId: { utilisateurId: saisie.utilisateurId, entiteId: entite.id },
          },
          create: {
            utilisateurId: saisie.utilisateurId,
            entiteId: entite.id,
            motif: saisie.motif,
            attribueParId: utilisateur.id,
          },
          update: { motif: saisie.motif, attribueParId: utilisateur.id },
        });
      } catch (e) {
        erreur = messageBase(e);
      }
    },
    `/administration/utilisateurs/${saisie.utilisateurId}`,
  );
  retour(
    saisie.utilisateurId,
    erreur ? "erreur" : "message",
    erreur ??
      `Entité « ${ENTITES_UI[saisie.entite as (typeof ENTITES)[number]].libelle} » ajoutée.`,
  );
}

const schemaRetrait = z.object({ utilisateurId: z.string().min(1), id: z.string().min(1) });

export async function retirerEntite(formData: FormData): Promise<void> {
  const { utilisateurId, id } = lire(schemaRetrait, formData);
  let retiree = 0;
  await avecAutorisation(
    "utilisateur.gerer",
    async ({ db, utilisateur }) => {
      await verifier(db, utilisateur, utilisateurId, { type: "entite" });
      retiree = (await db.utilisateurEntite.deleteMany({ where: { id, utilisateurId } })).count;
    },
    `/administration/utilisateurs/${utilisateurId}`,
  );
  retour(
    utilisateurId,
    retiree ? "message" : "erreur",
    retiree ? "Entité retirée." : "Retrait refusé ou déjà fait.",
  );
}

// --- Périmètres --------------------------------------------------------------

/** `choix` = « module:perimetre » (une seule liste dans le formulaire). */
const schemaPerimetre = z
  .object({
    utilisateurId: z.string().min(1),
    choix: z.string().regex(/^[a-z_]+:[a-z_]+$/, "Choisissez un périmètre."),
    motif,
  })
  .transform(({ choix, ...reste }) => {
    const [module = "", perimetre = ""] = choix.split(":");
    return { ...reste, module, perimetre };
  })
  .refine((s) => perimetreAdmis(s.module, s.perimetre), {
    message: "Périmètre non admis pour ce module.",
  });

export async function definirPerimetre(formData: FormData): Promise<void> {
  const saisie = lire(schemaPerimetre, formData);
  if (!perimetreAdmis(saisie.module, saisie.perimetre)) {
    retour(saisie.utilisateurId, "erreur", "Périmètre non admis pour ce module.");
  }
  const perimetre = saisie.perimetre;
  let erreur: string | null = null;
  await avecAutorisation(
    "utilisateur.gerer",
    async ({ db, utilisateur }) => {
      await verifier(db, utilisateur, saisie.utilisateurId, {
        type: "perimetre",
        module: saisie.module,
        perimetre,
      });
      try {
        await db.utilisateurPerimetre.upsert({
          where: {
            utilisateurId_module: { utilisateurId: saisie.utilisateurId, module: saisie.module },
          },
          create: {
            utilisateurId: saisie.utilisateurId,
            module: saisie.module,
            perimetre,
            motif: saisie.motif,
            attribueParId: utilisateur.id,
          },
          update: { perimetre, motif: saisie.motif, attribueParId: utilisateur.id },
        });
      } catch (e) {
        erreur = messageBase(e);
      }
    },
    `/administration/utilisateurs/${saisie.utilisateurId}`,
  );
  const nomModule = MODULES[saisie.module as CodeModule]?.libelle ?? saisie.module;
  retour(
    saisie.utilisateurId,
    erreur ? "erreur" : "message",
    erreur ??
      `Périmètre enregistré : ${nomModule}, ${LIBELLES_PERIMETRES[perimetre].toLowerCase()}.`,
  );
}

export async function retirerPerimetre(formData: FormData): Promise<void> {
  const { utilisateurId, id } = lire(schemaRetrait, formData);
  let retire = 0;
  await avecAutorisation(
    "utilisateur.gerer",
    async ({ db, utilisateur }) => {
      const ligne = await db.utilisateurPerimetre.findFirst({
        where: { id, utilisateurId },
        select: { module: true, perimetre: true },
      });
      if (!ligne) {
        return;
      }
      await verifier(db, utilisateur, utilisateurId, { type: "perimetre", ...ligne });
      // La base refuse aussi le retrait si le périmètre des rôles, qui le
      // remplacerait, est plus large que celui de l'acteur.
      retire = (await db.utilisateurPerimetre.deleteMany({ where: { id, utilisateurId } })).count;
    },
    `/administration/utilisateurs/${utilisateurId}`,
  );
  retour(
    utilisateurId,
    retire ? "message" : "erreur",
    retire
      ? "Périmètre retiré : celui des rôles s'applique."
      : "Retrait refusé : le périmètre des rôles serait plus large que le vôtre.",
  );
}

// --- Duplication ------------------------------------------------------------

const schemaDuplication = z.object({
  utilisateurId: z.string().min(1),
  cibleId: z.string().min(1),
  motif,
});

/**
 * Copie vers un autre collaborateur les rôles, entités ajoutées, octrois,
 * restrictions et périmètres (pas le statut de super-administrateur). Tout ou
 * rien : la première attribution refusée annule la copie.
 */
export async function dupliquerAcces(formData: FormData): Promise<void> {
  const saisie = lire(schemaDuplication, formData);
  if (saisie.cibleId === saisie.utilisateurId) {
    retour(saisie.utilisateurId, "erreur", "Choisissez un autre collaborateur.");
  }
  let erreur: string | null = null;
  let nomCible = "";
  await avecAutorisation(
    "utilisateur.gerer",
    async ({ contexte, utilisateur }) => {
      erreur = await transactionPour(contexte, async (tx) => {
        const [source, destination] = await Promise.all([
          tx.utilisateur.findUnique({
            where: { id: saisie.utilisateurId },
            select: {
              ...SELECTION_DROITS,
              prenom: true,
              nom: true,
              roles: { select: { roleId: true } },
              entitesAjoutees: { select: { entiteId: true } },
            },
          }),
          tx.utilisateur.findUnique({
            where: { id: saisie.cibleId },
            select: { id: true, prenom: true, nom: true, superAdmin: true },
          }),
        ]);
        if (!source || !destination) {
          return "Collaborateur introuvable.";
        }
        nomCible = `${destination.prenom} ${destination.nom}`;
        const attributions: Attribution[] = [
          ...source.roles.map(() => ({ type: "role" }) as const),
          ...source.entitesAjoutees.map(() => ({ type: "entite" }) as const),
          ...source.permissions.map((p) =>
            p.effet === "restriction"
              ? ({ type: "restriction", permission: p.permission } as const)
              : ({ type: "octroi", permission: p.permission } as const),
          ),
          ...(source.perimetres ?? []).map((p) => ({ type: "perimetre", ...p }) as const),
        ];
        for (const a of attributions) {
          const refus =
            peutAttribuer(utilisateur, source, a.type === "perimetre" ? { type: "role" } : a) ??
            peutAttribuer(utilisateur, destination, a);
          if (refus) {
            return `Copie annulée : ${MESSAGES_REFUS[refus]}${"permission" in a ? ` (« ${libellePermission(a.permission)} »)` : ""}`;
          }
        }
        const motifCopie = `Copie des accès de ${source.prenom} ${source.nom} : ${saisie.motif}`;
        await tx.utilisateurRole.createMany({
          data: source.roles.map((r) => ({
            utilisateurId: destination.id,
            roleId: r.roleId,
            attribueParId: utilisateur.id,
            motif: motifCopie,
          })),
          skipDuplicates: true,
        });
        await tx.utilisateurEntite.createMany({
          data: source.entitesAjoutees.map((e) => ({
            utilisateurId: destination.id,
            entiteId: e.entiteId,
            motif: motifCopie,
            attribueParId: utilisateur.id,
          })),
          skipDuplicates: true,
        });
        for (const p of source.permissions) {
          const effet = p.effet ?? "octroi";
          await tx.permissionUtilisateur.upsert({
            where: {
              utilisateurId_permission: { utilisateurId: destination.id, permission: p.permission },
            },
            create: {
              utilisateurId: destination.id,
              permission: p.permission,
              effet,
              motif: motifCopie,
              accordeeParId: utilisateur.id,
            },
            update: { effet, motif: motifCopie, accordeeParId: utilisateur.id },
          });
        }
        for (const p of source.perimetres ?? []) {
          await tx.utilisateurPerimetre.upsert({
            where: { utilisateurId_module: { utilisateurId: destination.id, module: p.module } },
            create: {
              utilisateurId: destination.id,
              module: p.module,
              perimetre: p.perimetre,
              motif: motifCopie,
              attribueParId: utilisateur.id,
            },
            update: { perimetre: p.perimetre, motif: motifCopie, attribueParId: utilisateur.id },
          });
        }
        return null;
      }).catch((e: unknown) => messageBase(e));
    },
    `/administration/utilisateurs/${saisie.utilisateurId}`,
  );
  if (erreur) {
    retour(saisie.utilisateurId, "erreur", erreur);
  }
  retour(saisie.cibleId, "message", `Accès copiés vers ${nomCible}.`);
}
