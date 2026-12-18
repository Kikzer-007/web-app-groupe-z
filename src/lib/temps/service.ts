import "server-only";
import type { UtilisateurConnecte } from "@/lib/auth/session";
import { ORDRE_ENTITES } from "@/lib/auth/libelles";
import { transactionPour, type DbTransaction } from "@/lib/db";
import {
  cleJour,
  cleLigne,
  joursDeSemaine,
  lireCellule,
  lireCleLigne,
  lundiDeSemaine,
  type LigneTemps,
  type SaisieTempsTache,
} from "./regles";

/**
 * Saisie du temps (FMS lot 2, étape 2.5), sous RLS : chacun écrit et lit ses
 * heures. La base contrôle les jours ouverts, les statuts, les 24 heures par
 * jour et la cohérence client, mandat, tâche.
 */

export type Resultat = { ok: true; id: string } | { ok: false; erreur: string };

const MESSAGES_BASE = [
  "Une saisie soumise ou validée ne se modifie plus.",
  "Une saisie soumise ou validée ne se supprime pas.",
  "Ce jour n'est plus ouvert à la saisie.",
  "Ce jour n'est pas ouvert à la saisie (au plus la semaine en cours ; le mois précédent jusqu'au 5).",
  "Plus de 24 heures saisies sur une journée.",
  "Le temps se saisit sur une tâche d'un client.",
  "Le mandat n'est pas celui de ce client.",
] as const;

function messageBase(erreur: unknown): string | null {
  const texte = erreur instanceof Error ? erreur.message : String(erreur);
  if (/row-level security/.test(texte)) {
    return "Vous ne pouvez pas saisir de temps sur ce client ou ce mandat.";
  }
  return MESSAGES_BASE.find((m) => texte.includes(m)) ?? null;
}

async function avecMessages(operation: () => Promise<Resultat>): Promise<Resultat> {
  try {
    return await operation();
  } catch (erreur) {
    const message = messageBase(erreur);
    if (message) return { ok: false, erreur: message };
    throw erreur;
  }
}

/** Lecture sous le contexte de l'utilisateur, dans une transaction. */
export function lire<T>(utilisateur: UtilisateurConnecte, fn: (tx: DbTransaction) => Promise<T>) {
  return transactionPour(utilisateur.contexte, fn);
}

/** Entité d'une ligne sans mandat ni tâche : la première de l'utilisateur. */
async function entiteParDefaut(tx: DbTransaction, utilisateur: UtilisateurConnecte) {
  const code = ORDRE_ENTITES.find((e) => utilisateur.entites.includes(e));
  if (!code) return null;
  return (await tx.entite.findUnique({ where: { code }, select: { id: true } }))?.id ?? null;
}

const SELECTION_SAISIE = {
  id: true,
  date: true,
  minutes: true,
  statut: true,
  motifRefus: true,
  clientId: true,
  mandatId: true,
  tacheId: true,
  prestationId: true,
  activiteId: true,
  facturable: true,
} as const;

// ---------------------------------------------------------------------------
// Ma semaine

export type LigneSemaine = LigneTemps & {
  cle: string;
  libelle: string;
  details: string;
  /** Minutes et statut par jour (« 2026-12-14 »). */
  cellules: Map<string, { minutes: number; statut: string; motifRefus: string | null }>;
};

/**
 * Lignes de la semaine : celles qui ont des heures, puis celles demandées
 * (`ajouts`, clés de ligne), avec leurs libellés.
 */
export async function chargerSemaine(
  tx: DbTransaction,
  utilisateurId: string,
  semaine: string,
  ajouts: readonly string[] = [],
) {
  const jours = joursDeSemaine(semaine);
  const saisies = await tx.saisieTemps.findMany({
    where: {
      utilisateurId,
      date: { gte: jours[0]!, lte: jours[6]! },
      clientEfface: false,
    },
    select: SELECTION_SAISIE,
    orderBy: [{ createdAt: "asc" }],
  });
  const lignes = new Map<string, LigneSemaine>();
  const ajouter = (l: LigneTemps) => {
    const cle = cleLigne(l);
    if (!lignes.has(cle)) {
      lignes.set(cle, { ...l, cle, libelle: "", details: "", cellules: new Map() });
    }
    return lignes.get(cle)!;
  };
  for (const s of saisies) {
    ajouter(s).cellules.set(cleJour(s.date), {
      minutes: s.minutes,
      statut: s.statut,
      motifRefus: s.motifRefus,
    });
  }
  for (const cle of ajouts) {
    const l = lireCleLigne(cle);
    if (l) ajouter(l);
  }

  // Libellés (RLS : un objet invisible fait disparaître la ligne ajoutée).
  const ids = (champ: keyof LigneTemps) => [
    ...new Set(
      [...lignes.values()].map((l) => l[champ]).filter((v): v is string => typeof v === "string"),
    ),
  ];
  const [clients, mandats, taches, prestations, activites] = [
    await tx.client.findMany({
      where: { id: { in: ids("clientId") } },
      select: { id: true, nom: true, numeroGroupe: true },
    }),
    await tx.mandat.findMany({
      where: { id: { in: ids("mandatId") } },
      select: {
        id: true,
        numero: true,
        client: { select: { id: true, nom: true, numeroGroupe: true } },
      },
    }),
    await tx.tache.findMany({
      where: { id: { in: ids("tacheId") } },
      select: {
        id: true,
        titre: true,
        client: { select: { id: true, nom: true, numeroGroupe: true } },
      },
    }),
    await tx.prestation.findMany({
      where: { id: { in: ids("prestationId") } },
      select: { id: true, libelle: true },
    }),
    await tx.activiteInterne.findMany({
      where: { id: { in: ids("activiteId") } },
      select: { id: true, libelle: true },
    }),
  ];
  const par = <T extends { id: string }>(liste: T[]) => new Map(liste.map((x) => [x.id, x]));
  const [c, m, t, p, a] = [
    par(clients),
    par(mandats),
    par(taches),
    par(prestations),
    par(activites),
  ];

  const resultat: LigneSemaine[] = [];
  for (const l of lignes.values()) {
    const avecHeures = l.cellules.size > 0;
    if (l.activiteId) {
      const activite = a.get(l.activiteId);
      if (!activite && !avecHeures) continue;
      l.libelle = activite?.libelle ?? "Activité interne";
      l.details = "Activité interne";
    } else {
      const mandat = l.mandatId ? m.get(l.mandatId) : undefined;
      const tache = l.tacheId ? t.get(l.tacheId) : undefined;
      const client =
        (l.clientId ? c.get(l.clientId) : undefined) ?? mandat?.client ?? tache?.client;
      if (!client && !avecHeures) continue;
      l.libelle = client ? `${client.nom} (${client.numeroGroupe})` : "Client";
      l.details = [
        mandat?.numero,
        l.prestationId ? p.get(l.prestationId)?.libelle : undefined,
        tache ? `Tâche : ${tache.titre}` : undefined,
        l.facturable ? "facturable" : "non facturable",
      ]
        .filter(Boolean)
        .join(" · ");
    }
    resultat.push(l);
  }
  return resultat;
}

/** Choix pour « Ajouter une ligne » : mes mandats (× prestations réalisées par nous), activités. */
export async function chargerChoixLignes(tx: DbTransaction, utilisateurId: string) {
  const mandats = await tx.mandat.findMany({
    where: { statut: { not: "termine" }, membres: { some: { utilisateurId } } },
    select: {
      id: true,
      numero: true,
      clientId: true,
      client: { select: { nom: true } },
      prestations: {
        where: { realisePar: "nous" },
        select: { prestation: { select: { id: true, libelle: true } } },
      },
    },
    orderBy: { client: { nom: "asc" } },
  });
  const activites = await tx.activiteInterne.findMany({
    where: { actif: true },
    select: { id: true, libelle: true },
    orderBy: [{ ordre: "asc" }, { libelle: "asc" }],
  });
  const lignesMandats = mandats.flatMap((d) => {
    const base = { clientId: d.clientId, mandatId: d.id, tacheId: null, activiteId: null };
    const libelle = `${d.client.nom} · ${d.numero}`;
    return [
      { cle: cleLigne({ ...base, prestationId: null, facturable: true }), libelle },
      ...d.prestations.map((p) => ({
        cle: cleLigne({ ...base, prestationId: p.prestation.id, facturable: true }),
        libelle: `${libelle} · ${p.prestation.libelle}`,
      })),
    ];
  });
  const lignesActivites = activites.map((a) => ({
    cle: cleLigne({
      clientId: null,
      mandatId: null,
      tacheId: null,
      prestationId: null,
      activiteId: a.id,
      facturable: false,
    }),
    libelle: a.libelle,
  }));
  return { mandats: lignesMandats, activites: lignesActivites };
}

/** Clé de ligne pour un client saisi par son numéro (« Z-000123 »), s'il est lisible. */
export async function ligneClient(tx: DbTransaction, numero: string, facturable: boolean) {
  const client = await tx.client.findUnique({
    where: { numeroGroupe: numero },
    select: { id: true },
  });
  return client
    ? cleLigne({
        clientId: client.id,
        mandatId: null,
        tacheId: null,
        prestationId: null,
        activiteId: null,
        facturable,
      })
    : null;
}

/** Clés des lignes de la semaine précédente (pour « Reprendre les lignes »). */
export async function lignesDeLaSemaine(tx: DbTransaction, utilisateurId: string, semaine: string) {
  const jours = joursDeSemaine(semaine);
  const saisies = await tx.saisieTemps.findMany({
    where: { utilisateurId, date: { gte: jours[0]!, lte: jours[6]! }, clientEfface: false },
    select: SELECTION_SAISIE,
  });
  return [...new Set(saisies.map((s) => cleLigne(s)))];
}

/**
 * Enregistre la grille : chaque cellule modifiable (brouillon, refusée ou
 * vide) est créée, modifiée ou supprimée ; les cellules soumises ou validées
 * ne bougent pas. `soumettre` soumet ensuite toute la semaine.
 */
export async function enregistrerSemaine(
  utilisateur: UtilisateurConnecte,
  donnees: {
    semaine: string;
    cellules: readonly { cle: string; jour: string; valeur: string }[];
    soumettre: boolean;
  },
): Promise<Resultat & { soumises?: number }> {
  const lundi = lundiDeSemaine(donnees.semaine);
  if (!lundi) return { ok: false, erreur: "Semaine invalide." };
  const jours = new Set(joursDeSemaine(donnees.semaine).map(cleJour));

  // Lecture des valeurs avant toute écriture : une saisie invalide n'écrit rien.
  const lues: { ligne: LigneTemps; jour: string; minutes: number }[] = [];
  for (const c of donnees.cellules) {
    const ligne = lireCleLigne(c.cle);
    if (!ligne || !jours.has(c.jour))
      return { ok: false, erreur: "Grille invalide : rechargez la page." };
    const minutes = lireCellule(c.valeur);
    if (minutes === null) {
      return {
        ok: false,
        erreur: `« ${c.valeur} » le ${c.jour.split("-").reverse().join(".")} : heures au quart d'heure (ex. 1,5 ou 1:30).`,
      };
    }
    lues.push({ ligne, jour: c.jour, minutes });
  }

  return avecMessages(() =>
    transactionPour(utilisateur.contexte, async (tx) => {
      const entiteId = await entiteParDefaut(tx, utilisateur);
      if (!entiteId) return { ok: false, erreur: "Aucune entité : saisie impossible." };
      const existantes = await tx.saisieTemps.findMany({
        where: {
          utilisateurId: utilisateur.id,
          date: { gte: lundi, lte: joursDeSemaine(donnees.semaine)[6]! },
          clientEfface: false,
        },
        select: SELECTION_SAISIE,
      });
      const parCellule = new Map(existantes.map((s) => [`${cleLigne(s)}|${cleJour(s.date)}`, s]));
      for (const { ligne, jour, minutes } of lues) {
        const existante = parCellule.get(`${cleLigne(ligne)}|${jour}`);
        if (existante && existante.statut !== "brouillon" && existante.statut !== "refuse") {
          continue; // soumise ou validée : en lecture seule
        }
        if (existante && existante.minutes === minutes) continue;
        if (existante && minutes === 0) {
          await tx.saisieTemps.delete({ where: { id: existante.id } });
        } else if (existante) {
          await tx.saisieTemps.update({ where: { id: existante.id }, data: { minutes } });
        } else if (minutes > 0) {
          await tx.saisieTemps.create({
            data: {
              ...ligne,
              utilisateurId: utilisateur.id,
              date: new Date(`${jour}T00:00:00Z`),
              minutes,
              entiteId,
            },
          });
        }
      }
      let soumises = 0;
      if (donnees.soumettre) {
        soumises = (
          await tx.saisieTemps.updateMany({
            where: {
              utilisateurId: utilisateur.id,
              date: { gte: lundi, lte: joursDeSemaine(donnees.semaine)[6]! },
              statut: { in: ["brouillon", "refuse"] },
            },
            data: { statut: "soumis" },
          })
        ).count;
      }
      return { ok: true, id: donnees.semaine, soumises };
    }),
  );
}

/** Retire la soumission de la semaine (avant validation). */
export async function retirerSoumission(
  utilisateur: UtilisateurConnecte,
  semaine: string,
): Promise<Resultat> {
  const jours = joursDeSemaine(semaine);
  return avecMessages(() =>
    transactionPour(utilisateur.contexte, async (tx) => {
      await tx.saisieTemps.updateMany({
        where: {
          utilisateurId: utilisateur.id,
          date: { gte: jours[0]!, lte: jours[6]! },
          statut: "soumis",
        },
        data: { statut: "brouillon" },
      });
      return { ok: true, id: semaine };
    }),
  );
}

// ---------------------------------------------------------------------------
// Depuis une tâche

/** Ajoute du temps sur une tâche (cumulé avec la cellule du jour si elle existe). */
export async function saisirTempsTache(
  utilisateur: UtilisateurConnecte,
  saisie: SaisieTempsTache,
): Promise<Resultat> {
  return avecMessages(() =>
    transactionPour(utilisateur.contexte, async (tx) => {
      const tache = await tx.tache.findUnique({
        where: { id: saisie.tacheId },
        select: { id: true, clientId: true, mandatId: true, entiteId: true },
      });
      if (!tache) return { ok: false, erreur: "Tâche introuvable." };
      if (!tache.clientId)
        return { ok: false, erreur: "Le temps se saisit sur une tâche d'un client." };
      const entiteId = tache.entiteId ?? (await entiteParDefaut(tx, utilisateur));
      if (!entiteId) return { ok: false, erreur: "Aucune entité : saisie impossible." };
      const date = new Date(`${saisie.date}T00:00:00Z`);
      const ligne = {
        clientId: tache.clientId,
        mandatId: tache.mandatId,
        tacheId: tache.id,
        prestationId: null,
        activiteId: null,
        facturable: saisie.facturable,
      };
      const existante = await tx.saisieTemps.findFirst({
        where: { ...ligne, utilisateurId: utilisateur.id, date, clientEfface: false },
        select: { id: true, minutes: true, statut: true, commentaire: true },
      });
      if (existante) {
        if (existante.statut !== "brouillon" && existante.statut !== "refuse") {
          return { ok: false, erreur: "Ce jour est déjà soumis pour cette tâche." };
        }
        await tx.saisieTemps.update({
          where: { id: existante.id },
          data: {
            minutes: existante.minutes + saisie.duree,
            commentaire:
              [existante.commentaire, saisie.commentaire]
                .filter(Boolean)
                .join(" / ")
                .slice(0, 1000) || null,
          },
        });
        return { ok: true, id: existante.id };
      }
      const cree = await tx.saisieTemps.create({
        data: {
          ...ligne,
          utilisateurId: utilisateur.id,
          entiteId,
          date,
          minutes: saisie.duree,
          commentaire: saisie.commentaire ?? null,
        },
        select: { id: true },
      });
      return { ok: true, id: cree.id };
    }),
  );
}

/** Mes heures sur une tâche. */
export async function chargerTempsTache(tx: DbTransaction, tacheId: string, utilisateurId: string) {
  return tx.saisieTemps.findMany({
    where: { tacheId, utilisateurId },
    select: {
      id: true,
      date: true,
      minutes: true,
      statut: true,
      facturable: true,
      commentaire: true,
      utilisateur: { select: { prenom: true, nom: true } },
    },
    orderBy: [{ date: "desc" }],
  });
}
