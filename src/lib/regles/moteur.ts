import type {
  ActionRegle,
  EntiteCode,
  Priorite,
  StatutDeclenchement,
  TypeEvenement,
} from "@/generated/prisma/enums";
import { normaliserTexte } from "@/lib/clients/normaliser";
import { formaterDate, formaterMontant } from "@/lib/format";
import { resumerEvenement } from "./evenements";
import { estCodeRegle, validerParametres, type CodeRegle, type Parametres } from "./parametres";

/**
 * Moteur de règles (phase 3, étape 2) : évaluation pure d'une règle sur un
 * événement. Aucune base ici : `executer.ts` charge le contexte, appelle
 * `evaluer()` et écrit les déclenchements et leurs résultats. Chaque règle du
 * catalogue a sa condition et son action, rattachées par son code ; la
 * condition est documentée dans docs/plans/phase-3.md §5.
 *
 * Principe fixe (brief) : aucune règle ne produit quoi que ce soit sans
 * consentement « partage intra-groupe » signé. Ce test précède toute condition.
 */

export type RegleEvaluable = {
  code: string;
  libelle: string;
  typeEvenement: TypeEvenement;
  action: ActionRegle;
  entiteCible: EntiteCode;
  parametres: unknown;
};

export type EvenementEvaluable = {
  type: TypeEvenement;
  donnees: Record<string, unknown>;
  survenuLe: Date;
};

export type ContexteEvaluation = {
  client: { nom: string; type: "personne" | "societe" };
  /** Consentement « partage intra-groupe » signé et non révoqué. */
  consentementPartage: boolean;
  /** Services détenus, par entité dont la relation est active. */
  servicesActifs: Readonly<Partial<Record<EntiteCode, readonly string[]>>>;
  /** Événements antérieurs du client, le plus récent en premier, hors celui évalué. */
  evenementsAnterieurs: ReadonlyArray<EvenementEvaluable>;
  /** Jour courant (UTC minuit, fuseau de Zurich). */
  aujourdhui: Date;
};

export type ResultatRegle =
  | {
      type: "tache";
      titre: string;
      description: string;
      echeance: Date | null;
      priorite: Priorite;
    }
  | {
      type: "opportunite";
      service: string;
      titre: string;
      description: string;
      montantEstime: number | null;
    }
  | {
      /** Pièce comptable pour la file de validation (table de l'étape 6). */
      type: "element_validation";
      libelle: string;
      montant: number;
      compteDebit: string;
      compteCredit: string;
      codeTva: string;
      date: string;
      reference: string | null;
    };

export type Decision =
  | { statut: "cree"; resultats: ResultatRegle[]; details: Record<string, unknown> }
  | {
      statut: Extract<StatutDeclenchement, "ignore_sans_consentement" | "ignore_condition">;
      message: string;
      details?: Record<string, unknown>;
    }
  | { statut: "erreur"; message: string };

const ignorer = (
  statut: "ignore_sans_consentement" | "ignore_condition",
  message: string,
  details?: Record<string, unknown>,
): Decision => (details ? { statut, message, details } : { statut, message });
const creer = (resultats: ResultatRegle[], details: Record<string, unknown> = {}): Decision => ({
  statut: "cree",
  resultats,
  details,
});
const erreur = (message: string): Decision => ({ statut: "erreur", message });

/** « AAAA-MM-JJ » (données validées) → Date UTC minuit ; sinon la date de l'événement. */
function dateDe(valeur: unknown, defaut: Date): Date {
  if (typeof valeur === "string" && /^\d{4}-\d{2}-\d{2}$/.test(valeur)) {
    const d = new Date(`${valeur}T00:00:00Z`);
    if (!Number.isNaN(d.getTime())) return d;
  }
  return defaut;
}

export function ajouterJours(date: Date, jours: number): Date {
  const d = new Date(date);
  d.setUTCDate(d.getUTCDate() + jours);
  d.setUTCHours(0, 0, 0, 0);
  return d;
}

const chf = (v: unknown) => (typeof v === "number" ? formaterMontant(v, { devise: true }) : "");
const texte = (v: unknown) => (typeof v === "string" ? v : "");
const nombre = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** Un libellé libre (branche, classement) correspond-il à l'une des valeurs paramétrées ? */
export function libelleCorrespond(valeur: string, attendus: readonly string[]): boolean {
  const v = normaliserTexte(valeur);
  if (!v) return false;
  return attendus.some((a) => {
    const n = normaliserTexte(a);
    return n.length > 0 && (v === n || v.split(" ").includes(n) || v.includes(n));
  });
}

function aServiceActif(ctx: ContexteEvaluation, entite: EntiteCode, service?: string): boolean {
  const services = ctx.servicesActifs[entite];
  if (!services) return false;
  return service ? services.includes(service) : services.length > 0;
}

/** Le client est-il déjà servi par l'entité ? (relation active, avec ou sans service précisé) */
function relationActive(ctx: ContexteEvaluation, entite: EntiteCode): boolean {
  return ctx.servicesActifs[entite] !== undefined;
}

type Evaluateur<C extends CodeRegle> = (
  p: Parametres<C>,
  e: EvenementEvaluable,
  ctx: ContexteEvaluation,
) => Decision;

function tacheMouvementSalarie(
  p: Parametres<"mouvement_salarie_annonce_lpp_laa">,
  e: EvenementEvaluable,
  sens: "entrée" | "sortie",
): Decision {
  const nom = texte(e.donnees["nom"]);
  const date = dateDe(e.donnees[sens === "entrée" ? "dateEntree" : "dateSortie"], e.survenuLe);
  return creer(
    [
      {
        type: "tache",
        titre: `Annonce LPP et LAA : ${sens} de ${nom}, ${formaterDate(date)}`,
        description: `Annoncer la ${sens} de ${nom} à la caisse LPP et à l'assureur LAA. ${resumerEvenement(e.type, e.donnees)}.`,
        echeance: ajouterJours(e.survenuLe, p.delaiJours),
        priorite: p.priorite,
      },
    ],
    { delaiJours: p.delaiJours },
  );
}

function tacheMateriel(
  p: Parametres<"materiel_facture_assurance_choses">,
  e: EvenementEvaluable,
  titre: string,
  consigne: string,
): Decision {
  const montant = nombre(e.donnees["montant"]) ?? 0;
  if (montant < p.seuilMontant) {
    return ignorer(
      "ignore_condition",
      `Montant ${chf(montant)} sous le seuil de ${chf(p.seuilMontant)}`,
      {
        montant,
        seuil: p.seuilMontant,
      },
    );
  }
  const facture = texte(e.donnees["numeroFacture"]);
  return creer(
    [
      {
        type: "tache",
        titre: `${titre} : matériel facturé ${chf(montant)}`,
        description:
          `${consigne}${facture ? ` Facture ${facture}.` : ""} ${texte(e.donnees["description"])}`.trim(),
        echeance: ajouterJours(e.survenuLe, p.delaiJours),
        priorite: p.priorite,
      },
    ],
    { montant, seuil: p.seuilMontant },
  );
}

function opportuniteForfaitNetzys(
  p: Parametres<"nouvelle_societe_forfait_netzys">,
  e: EvenementEvaluable,
  ctx: ContexteEvaluation,
): Decision {
  if (relationActive(ctx, "informatique")) {
    return ignorer("ignore_condition", "Le client est déjà suivi par Netzys");
  }
  return creer([
    {
      type: "opportunite",
      service: p.service,
      titre: "Forfait informatique Netzys",
      description: `${resumerEvenement(e.type, e.donnees)}. Proposer le forfait : postes de travail, Microsoft 365 ou kSuite, sauvegarde, sécurité.`,
      montantEstime: null,
    },
  ]);
}

function opportuniteAuditSecurite(
  p: Parametres<"assurance_cyber_audit_securite">,
  e: EvenementEvaluable,
): Decision {
  const branche = texte(e.donnees["branche"]);
  if (!libelleCorrespond(branche, p.branches)) {
    return ignorer(
      "ignore_condition",
      `Branche « ${branche} » hors des branches ${p.branches.join(", ")}`,
      {
        branche,
      },
    );
  }
  const police = texte(e.donnees["numeroPolice"]);
  return creer(
    [
      {
        type: "opportunite",
        service: p.service,
        titre: "Audit de sécurité",
        description: `${resumerEvenement(e.type, e.donnees)}${police ? ` (police ${police})` : ""}. Proposer un audit de sécurité Netzys.`,
        montantEstime: null,
      },
    ],
    { branche },
  );
}

function tacheSalarieInformatique(
  p: Parametres<"entree_salarie_poste_travail">,
  e: EvenementEvaluable,
  ctx: ContexteEvaluation,
  sens: "entrée" | "sortie",
): Decision {
  if (p.exigerServiceInformatique && !aServiceActif(ctx, "informatique")) {
    return ignorer("ignore_condition", "Le client n'a pas de service informatique actif");
  }
  const nom = texte(e.donnees["nom"]);
  const date = dateDe(e.donnees[sens === "entrée" ? "dateEntree" : "dateSortie"], e.survenuLe);
  return creer(
    [
      {
        type: "tache",
        titre:
          sens === "entrée"
            ? `Poste de travail et comptes pour ${nom}`
            : `Retrait des accès de ${nom}`,
        description:
          sens === "entrée"
            ? `Préparer le poste de travail et les comptes de ${nom}, qui entre le ${formaterDate(date)}.`
            : `Retirer les accès de ${nom}, qui quitte l'entreprise le ${formaterDate(date)}.`,
        echeance: ajouterJours(date, -p.joursAvant),
        priorite: p.priorite,
      },
    ],
    { joursAvant: p.joursAvant },
  );
}

const EVALUATEURS: { [C in CodeRegle]: Evaluateur<C> } = {
  premier_salarie_assurances: (p, e, ctx) => {
    const apres = nombre(e.donnees["nombreSalariesApres"]);
    const premier =
      apres !== null
        ? apres === 1
        : !ctx.evenementsAnterieurs.some((a) => a.type === "salarie_entree");
    if (!premier) {
      return ignorer("ignore_condition", "Ce n'est pas le premier salarié du client", {
        nombreSalariesApres: apres,
      });
    }
    const nom = texte(e.donnees["nom"]);
    const date = dateDe(e.donnees["dateEntree"], e.survenuLe);
    return creer(
      p.couvertures.map((couverture) => ({
        type: "opportunite" as const,
        service: p.service,
        titre: `${couverture} : premier salarié`,
        description: `Premier salarié engagé (${nom}, le ${formaterDate(date)}). Proposer ${couverture}.`,
        montantEstime: null,
      })),
      { nombreSalariesApres: apres, couvertures: p.couvertures },
    );
  },
  mouvement_salarie_annonce_lpp_laa: (p, e) => tacheMouvementSalarie(p, e, "entrée"),
  sortie_salarie_annonce_lpp_laa: (p, e) => tacheMouvementSalarie(p, e, "sortie"),
  actif_immobilise_assurance_bien: (p, e) => {
    const valeur = nombre(e.donnees["valeur"]) ?? 0;
    if (valeur < p.seuilValeur) {
      return ignorer(
        "ignore_condition",
        `Valeur ${chf(valeur)} sous le seuil de ${chf(p.seuilValeur)}`,
        {
          valeur,
          seuil: p.seuilValeur,
        },
      );
    }
    const libelle = texte(e.donnees["libelle"]);
    return creer(
      [
        {
          type: "opportunite",
          service: p.service,
          titre: `Assurer ${libelle}`,
          description: `Actif immobilisé le ${formaterDate(dateDe(e.donnees["dateAcquisition"], e.survenuLe))} pour ${chf(valeur)}${e.donnees["categorie"] ? ` (${texte(e.donnees["categorie"])})` : ""}. Vérifier la couverture d'assurance de choses.`,
          montantEstime: null,
        },
      ],
      { valeur, seuil: p.seuilValeur },
    );
  },
  hausse_chiffre_affaires_sommes_assurees: (p, e, ctx) => {
    const montant = nombre(e.donnees["montant"]) ?? 0;
    const precedent = ctx.evenementsAnterieurs.find((a) => a.type === "chiffre_affaires_periode");
    const reference =
      nombre(e.donnees["montantPrecedent"]) ?? nombre(precedent?.donnees["montant"]);
    if (reference === null) {
      return ignorer("ignore_condition", "Aucune période de comparaison", { montant });
    }
    if (reference <= 0) {
      return ignorer("ignore_condition", "Période de comparaison sans chiffre d'affaires", {
        montant,
        reference,
      });
    }
    const hausse = Math.round(((montant - reference) / reference) * 1000) / 10;
    if (hausse < p.haussePourcent) {
      return ignorer(
        "ignore_condition",
        `Variation de ${hausse} % sous le seuil de ${p.haussePourcent} %`,
        {
          montant,
          reference,
          haussePourcent: hausse,
          seuil: p.haussePourcent,
        },
      );
    }
    const periode = texte(e.donnees["periode"]);
    return creer(
      [
        {
          type: "tache",
          titre: `Revue des sommes assurées : chiffre d'affaires ${periode} en hausse de ${hausse} %`,
          description: `Le chiffre d'affaires ${periode} atteint ${chf(montant)} contre ${chf(reference)} pour la période de comparaison. Revoir les sommes assurées et les franchises.`,
          echeance: ajouterJours(e.survenuLe, p.delaiJours),
          priorite: p.priorite,
        },
      ],
      { montant, reference, haussePourcent: hausse, seuil: p.haussePourcent },
    );
  },
  sinistre_important_alerte_fiduciaire: (p, e, ctx) => {
    const montant = nombre(e.donnees["montantAnnonce"]) ?? 0;
    if (montant < p.seuilMontant) {
      return ignorer(
        "ignore_condition",
        `Montant ${chf(montant)} sous le seuil de ${chf(p.seuilMontant)}`,
        {
          montant,
          seuil: p.seuilMontant,
        },
      );
    }
    return creer(
      [
        {
          type: "tache",
          titre: `Alerte : sinistre important (${chf(montant)})`,
          description: `${resumerEvenement(e.type, e.donnees)}${e.donnees["branche"] ? `, branche ${texte(e.donnees["branche"])}` : ""}. Vérifier l'incidence comptable et fiscale (provision, indemnité, TVA).`,
          echeance: ctx.aujourdhui,
          priorite: "haute",
        },
      ],
      { montant, seuil: p.seuilMontant },
    );
  },
  prime_facturee_piece_comptable: (p, e, ctx) => {
    if (p.exigerMandatComptabilite && !aServiceActif(ctx, "fiduciaire", "comptabilite")) {
      return ignorer("ignore_condition", "Le client n'a pas de mandat comptabilité actif");
    }
    const montant = nombre(e.donnees["montant"]) ?? 0;
    return creer(
      [
        {
          type: "element_validation",
          libelle: `Prime ${texte(e.donnees["assureur"])} ${texte(e.donnees["branche"])}`
            .replace(/\s+/g, " ")
            .trim(),
          montant,
          compteDebit: p.compteDebit,
          compteCredit: p.compteCredit,
          codeTva: p.codeTva,
          date: texte(e.donnees["dateFacture"]),
          reference: texte(e.donnees["reference"]) || texte(e.donnees["numeroPolice"]) || null,
        },
      ],
      { montant },
    );
  },
  nouvelle_societe_forfait_netzys: opportuniteForfaitNetzys,
  nouveau_mandat_forfait_netzys: opportuniteForfaitNetzys,
  entree_salarie_poste_travail: (p, e, ctx) => tacheSalarieInformatique(p, e, ctx, "entrée"),
  sortie_salarie_retrait_acces: (p, e, ctx) => tacheSalarieInformatique(p, e, ctx, "sortie"),
  assurance_cyber_audit_securite: opportuniteAuditSecurite,
  assurance_cyber_renouvelee_audit_securite: opportuniteAuditSecurite,
  audit_securite_assurance_cyber: (p, e) => {
    const score = nombre(e.donnees["score"]);
    return creer([
      {
        type: "opportunite",
        service: p.service,
        titre: "Assurance cyber",
        description:
          `${resumerEvenement(e.type, e.donnees)}${score !== null ? ` (score ${score}/100)` : ""}. ${texte(e.donnees["resultat"])} Proposer une assurance cyber.`.replace(
            /\s+/g,
            " ",
          ),
        montantEstime: null,
      },
    ]);
  },
  materiel_facture_assurance_choses: (p, e) =>
    tacheMateriel(
      p,
      e,
      "Mise à jour de l'assurance choses",
      "Mettre à jour l'inventaire assuré et la somme d'assurance de choses.",
    ),
  materiel_facture_immobilisation: (p, e) =>
    tacheMateriel(
      p,
      e,
      "Immobilisation",
      "Immobiliser le matériel et poser son plan d'amortissement.",
    ),
  ticket_incident_securite_sinistre_cyber: (p, e, ctx) => {
    const classement = texte(e.donnees["classement"]);
    if (!libelleCorrespond(classement, p.classements)) {
      return ignorer(
        "ignore_condition",
        `Classement « ${classement} » hors des classements ${p.classements.join(", ")}`,
        {
          classement,
        },
      );
    }
    const url = texte(e.donnees["url"]);
    return creer(
      [
        {
          type: "tache",
          titre: `Alerte : incident de sécurité (ticket ${texte(e.donnees["numeroTicket"])})`,
          description: `${texte(e.donnees["titre"]) || "Incident de sécurité signalé par Netzys"}. Vérifier avec le client s'il faut déclarer un sinistre cyber.${url ? ` Ticket : ${url}` : ""}`,
          echeance: ctx.aujourdhui,
          priorite: "haute",
        },
      ],
      { classement },
    );
  },
};

/** Action attendue par le moteur pour chaque code (contrôle de cohérence avec la base). */
export function actionAttendue(resultats: ResultatRegle[]): ActionRegle | null {
  const premier = resultats[0];
  if (!premier) return null;
  if (premier.type === "opportunite") return "opportunite";
  if (premier.type === "element_validation") return "piece_validation";
  return premier.priorite === "haute" && premier.titre.startsWith("Alerte") ? "alerte" : "tache";
}

/**
 * Évalue une règle sur un événement. L'ordre est fixe : règle connue et
 * paramètres valides, type d'événement attendu, consentement, puis condition.
 */
export function evaluer(
  regle: RegleEvaluable,
  evenement: EvenementEvaluable,
  ctx: ContexteEvaluation,
): Decision {
  if (!estCodeRegle(regle.code)) {
    return erreur(`Règle « ${regle.code} » inconnue du moteur`);
  }
  if (regle.typeEvenement !== evenement.type) {
    return erreur(
      `La règle attend un événement « ${regle.typeEvenement} », reçu « ${evenement.type} »`,
    );
  }
  const parametres = validerParametres(regle.code, regle.parametres);
  if (!parametres.ok) {
    const champs = Object.entries(parametres.erreurs)
      .map(([c, m]) => `${c} : ${m}`)
      .join(" ; ");
    return erreur(`Paramètres invalides (${champs})`);
  }
  if (!ctx.consentementPartage) {
    return ignorer(
      "ignore_sans_consentement",
      "Pas de consentement « partage intra-groupe » signé",
    );
  }
  const evaluateur = EVALUATEURS[regle.code] as Evaluateur<CodeRegle>;
  return evaluateur(parametres.parametres as Parametres<CodeRegle>, evenement, ctx);
}
