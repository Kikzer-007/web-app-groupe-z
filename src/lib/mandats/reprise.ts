import type { DbTransaction } from "@/lib/db";
import type { RoleAffectation, RoleMembreMandat } from "@/generated/prisma/enums";

/**
 * Reprise des clients fiduciaires en mandats (FMS lot 1, étape 1.6 ;
 * docs/plans/fms-lot-1.md § 8). En deux temps : `planifierReprise` lit et
 * décide sans rien écrire (mode à blanc : aucun numéro de mandat consommé),
 * `appliquerReprise` écrit le plan. Idempotente : un client qui a déjà un
 * mandat dans l'entité est laissé tel quel.
 *
 * Exécutée avec le rôle de migration (hors RLS), contexte « systeme » pour
 * le journal : voir scripts/reprise-mandats.ts.
 */

/** Service texte de `client_entite.services` → codes de prestation (L1-5). */
export type Correspondance = Readonly<Record<string, readonly string[]>>;

/**
 * Correspondance du jeu fictif (seed et tests). La correspondance réelle se
 * saisit dans Mandats → Prestations (`correspondance_service`) et la reprise
 * la lit en base (`chargerCorrespondance`).
 */
export const CORRESPONDANCE_FICTIVE: Correspondance = {
  comptabilite: ["comptabilite"],
  fiscalite: ["declaration_pp"],
  salaires: ["salaires"],
  revision: ["revision"],
  conseil: ["conseil_fiscal"],
};

const ROLE_MEMBRE: Readonly<Record<RoleAffectation, RoleMembreMandat>> = {
  conseiller_principal: "responsable",
  gestionnaire: "gestionnaire",
  conseiller: "collaborateur",
};

export type MandatPrevu = {
  clientId: string;
  numeroGroupe: string;
  nomClient: string;
  statut: "actif" | "en_preparation";
  debut: Date | null;
  responsableId: string | null;
  membres: { utilisateurId: string; role: RoleMembreMandat }[];
  prestationIds: string[];
  taches: number;
  echeances: number;
};

export type PlanReprise = {
  entiteId: string;
  mandats: MandatPrevu[];
  dejaRepris: number;
  relationsTerminees: number;
  /** Tâches et échéances non rattachées des clients qui ont déjà un mandat ouvert. */
  existants: { taches: number; echeances: number };
  /** À revoir : chaque ligne dit ce qui a été décidé. */
  aRevoir: { numeroGroupe: string; motif: string }[];
};

export type Ressources = {
  entiteId: string;
  responsableDefautId: string | null;
  /** Code de prestation → id, prestations actives de l'entité. */
  prestations: ReadonlyMap<string, string>;
  /** Collaborateurs actifs ayant accès à l'entité (mêmes règles que la base). */
  eligibles: ReadonlySet<string>;
  noms: ReadonlyMap<string, string>;
};

export type RelationAReprendre = {
  clientId: string;
  numeroGroupe: string;
  nom: string;
  statut: "souhaite" | "actif" | "termine";
  depuis: Date | null;
  services: readonly string[];
  dejaUnMandat: boolean;
  affectations: readonly { utilisateurId: string; role: RoleAffectation }[];
  taches: number;
  echeances: number;
};

/**
 * Décision pour une relation client ↔ entité (fonction pure, testée dans
 * tests/unit/reprise.test.ts).
 */
export function deciderReprise(
  relation: RelationAReprendre,
  ressources: Ressources,
  correspondance: Correspondance,
  dateReprise: Date,
): { mandat: MandatPrevu | null; aRevoir: string[] } {
  if (relation.dejaUnMandat || relation.statut === "termine") {
    return { mandat: null, aRevoir: [] };
  }
  const aRevoir: string[] = [];

  // Prestations : par la correspondance, jamais inventées.
  const prestationIds = new Set<string>();
  for (const service of relation.services) {
    const codes = correspondance[service];
    if (!codes || codes.length === 0) {
      aRevoir.push(`service « ${service} » sans correspondance : non repris`);
      continue;
    }
    for (const code of codes) {
      const id = ressources.prestations.get(code);
      if (id) {
        prestationIds.add(id);
      } else {
        aRevoir.push(`prestation « ${code} » absente du référentiel (service « ${service} »)`);
      }
    }
  }

  // Équipe : affectations fiduciaires des collaborateurs éligibles.
  const membres = new Map<string, RoleMembreMandat>();
  for (const a of relation.affectations) {
    if (!ressources.eligibles.has(a.utilisateurId)) {
      aRevoir.push(
        `${ressources.noms.get(a.utilisateurId) ?? "collaborateur"} non repris (inactif ou sans accès à l'entité) : son affectation sera retirée`,
      );
      continue;
    }
    membres.set(a.utilisateurId, ROLE_MEMBRE[a.role]);
  }
  let responsableId = [...membres].find(([, role]) => role === "responsable")?.[0] ?? null;
  if (!responsableId) {
    const defaut = ressources.responsableDefautId;
    if (defaut && ressources.eligibles.has(defaut)) {
      responsableId = defaut;
      membres.set(defaut, "responsable");
      aRevoir.push(
        `sans conseiller principal : responsable par défaut de l'entité (${ressources.noms.get(defaut) ?? "?"})`,
      );
    } else {
      aRevoir.push("sans responsable possible : mandat laissé en préparation");
    }
  }

  const statut = relation.statut === "actif" && responsableId ? "actif" : "en_preparation";
  return {
    mandat: {
      clientId: relation.clientId,
      numeroGroupe: relation.numeroGroupe,
      nomClient: relation.nom,
      statut,
      debut: statut === "actif" ? (relation.depuis ?? dateReprise) : null,
      responsableId,
      membres: [...membres].map(([utilisateurId, role]) => ({ utilisateurId, role })),
      prestationIds: [...prestationIds],
      taches: relation.taches,
      echeances: relation.echeances,
    },
    aRevoir,
  };
}

/** Correspondance saisie dans Mandats → Prestations, en codes de prestation. */
export async function chargerCorrespondance(
  tx: DbTransaction,
  codeEntite: "fiduciaire" = "fiduciaire",
): Promise<Correspondance> {
  const lignes = await tx.correspondanceService.findMany({
    where: { entite: { code: codeEntite } },
    select: { service: true, prestation: { select: { code: true } } },
    orderBy: [{ service: "asc" }, { prestation: { ordre: "asc" } }],
  });
  const resultat: Record<string, string[]> = {};
  for (const l of lignes) {
    (resultat[l.service] ??= []).push(l.prestation.code);
  }
  return resultat;
}

/** Lit l'existant et décide, sans rien écrire. */
export async function planifierReprise(
  tx: DbTransaction,
  correspondance: Correspondance,
  dateReprise: Date,
  codeEntite: "fiduciaire" = "fiduciaire",
): Promise<PlanReprise> {
  const entite = await tx.entite.findUniqueOrThrow({
    where: { code: codeEntite },
    select: { id: true, responsableDefautId: true },
  });
  const [prestations, eligibles, relations] = await Promise.all([
    tx.prestation.findMany({
      where: { entiteId: entite.id, actif: true },
      select: { id: true, code: true },
    }),
    tx.utilisateur.findMany({
      where: {
        actif: true,
        OR: [
          { roles: { some: { role: { entites: { some: { entiteId: entite.id } } } } } },
          { entitesAjoutees: { some: { entiteId: entite.id } } },
        ],
      },
      select: { id: true },
    }),
    tx.clientEntite.findMany({
      where: { entiteId: entite.id, client: { statut: { not: "efface" } } },
      select: {
        clientId: true,
        statut: true,
        depuis: true,
        services: true,
        client: {
          select: {
            numeroGroupe: true,
            nom: true,
            mandats: { where: { entiteId: entite.id }, select: { id: true }, take: 1 },
            affectations: {
              where: { entiteId: entite.id },
              select: { utilisateurId: true, role: true },
            },
            _count: {
              select: {
                taches: { where: { entiteId: entite.id, mandatId: null } },
                echeances: { where: { entiteId: entite.id, mandatId: null } },
              },
            },
          },
        },
      },
      orderBy: { client: { numeroGroupe: "asc" } },
    }),
  ]);
  const personnes = await tx.utilisateur.findMany({
    where: {
      id: {
        in: [
          ...new Set([
            ...relations.flatMap((r) => r.client.affectations.map((a) => a.utilisateurId)),
            ...(entite.responsableDefautId ? [entite.responsableDefautId] : []),
          ]),
        ],
      },
    },
    select: { id: true, prenom: true, nom: true },
  });
  const ressources: Ressources = {
    entiteId: entite.id,
    responsableDefautId: entite.responsableDefautId,
    prestations: new Map(prestations.map((p) => [p.code, p.id])),
    eligibles: new Set(eligibles.map((u) => u.id)),
    noms: new Map(personnes.map((p) => [p.id, `${p.prenom} ${p.nom}`])),
  };

  const plan: PlanReprise = {
    entiteId: entite.id,
    mandats: [],
    dejaRepris: 0,
    relationsTerminees: 0,
    existants: { taches: 0, echeances: 0 },
    aRevoir: [],
  };
  const [existants] = await tx.$queryRaw<{ taches: bigint; echeances: bigint }[]>`
    SELECT
      (SELECT count(*) FROM tache WHERE mandat_id IS NULL AND entite_id = ${entite.id}
         AND client_id IS NOT NULL AND app_mandat_ouvert(client_id, entite_id) IS NOT NULL) AS taches,
      (SELECT count(*) FROM echeance WHERE mandat_id IS NULL AND entite_id = ${entite.id}
         AND app_mandat_ouvert(client_id, entite_id) IS NOT NULL) AS echeances`;
  plan.existants = {
    taches: Number(existants?.taches ?? 0),
    echeances: Number(existants?.echeances ?? 0),
  };
  for (const r of relations) {
    const relation: RelationAReprendre = {
      clientId: r.clientId,
      numeroGroupe: r.client.numeroGroupe,
      nom: r.client.nom,
      statut: r.statut,
      depuis: r.depuis,
      services: r.services,
      dejaUnMandat: r.client.mandats.length > 0,
      affectations: r.client.affectations,
      taches: r.client._count.taches,
      echeances: r.client._count.echeances,
    };
    if (relation.dejaUnMandat) {
      plan.dejaRepris += 1;
      continue;
    }
    if (relation.statut === "termine") {
      plan.relationsTerminees += 1;
      continue;
    }
    const { mandat, aRevoir } = deciderReprise(relation, ressources, correspondance, dateReprise);
    if (mandat) {
      plan.mandats.push(mandat);
    }
    plan.aRevoir.push(...aRevoir.map((motif) => ({ numeroGroupe: r.client.numeroGroupe, motif })));
  }
  return plan;
}

export type ResultatReprise = {
  crees: { numeroGroupe: string; numero: string; statut: string }[];
  tachesRattachees: number;
  echeancesRattachees: number;
};

/** Écrit le plan : mandats, équipes, prestations, rattachements. */
export async function appliquerReprise(
  tx: DbTransaction,
  plan: PlanReprise,
): Promise<ResultatReprise> {
  const resultat: ResultatReprise = { crees: [], tachesRattachees: 0, echeancesRattachees: 0 };
  for (const m of plan.mandats) {
    const mandat = await tx.mandat.create({
      data: {
        clientId: m.clientId,
        entiteId: plan.entiteId,
        remarques:
          "Repris des données existantes (FMS lot 1) : TVA, logiciels et assurances à compléter.",
        membres: { create: m.membres },
        prestations: { create: m.prestationIds.map((prestationId) => ({ prestationId })) },
      },
      select: { id: true, numero: true },
    });
    if (m.statut === "actif") {
      await tx.mandat.update({
        where: { id: mandat.id },
        data: { statut: "actif", debut: m.debut },
      });
    }
    resultat.crees.push({ numeroGroupe: m.numeroGroupe, numero: mandat.numero, statut: m.statut });
  }
  // Rattachement de tout ce qui relève d'un mandat ouvert (nouveaux et existants).
  resultat.tachesRattachees = await tx.$executeRaw`
    UPDATE tache SET mandat_id = app_mandat_ouvert(client_id, entite_id)
    WHERE mandat_id IS NULL AND entite_id = ${plan.entiteId} AND client_id IS NOT NULL
      AND app_mandat_ouvert(client_id, entite_id) IS NOT NULL`;
  resultat.echeancesRattachees = await tx.$executeRaw`
    UPDATE echeance SET mandat_id = app_mandat_ouvert(client_id, entite_id)
    WHERE mandat_id IS NULL AND entite_id = ${plan.entiteId}
      AND app_mandat_ouvert(client_id, entite_id) IS NOT NULL`;
  return resultat;
}

/** Rapport lisible (sortie du script). */
export function rapportReprise(plan: PlanReprise, resultat: ResultatReprise | null): string {
  const actifs = plan.mandats.filter((m) => m.statut === "actif").length;
  const lignes = [
    resultat
      ? "Reprise des mandats : EXÉCUTÉE"
      : "Reprise des mandats : À BLANC (rien n'est écrit)",
    "",
    `Mandats ${resultat ? "créés" : "à créer"} : ${plan.mandats.length} (${actifs} actifs, ${plan.mandats.length - actifs} en préparation)`,
    `Clients déjà repris (mandat existant) : ${plan.dejaRepris}`,
    `Relations terminées (pas de mandat) : ${plan.relationsTerminees}`,
    `Tâches ${resultat ? "rattachées" : "à rattacher"} : ${resultat?.tachesRattachees ?? plan.mandats.reduce((n, m) => n + m.taches, plan.existants.taches)}`,
    `Échéances ${resultat ? "rattachées" : "à rattacher"} : ${resultat?.echeancesRattachees ?? plan.mandats.reduce((n, m) => n + m.echeances, plan.existants.echeances)}`,
    "",
    `Cas à revoir : ${plan.aRevoir.length}`,
    ...plan.aRevoir.map((c) => `  ${c.numeroGroupe} : ${c.motif}`),
  ];
  if (resultat) {
    lignes.push(
      "",
      "Mandats créés :",
      ...resultat.crees.map((c) => `  ${c.numero} · ${c.numeroGroupe} · ${c.statut}`),
    );
  }
  return `${lignes.join("\n")}\n`;
}
