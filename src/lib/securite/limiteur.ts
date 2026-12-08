/**
 * Limitation de débit en mémoire (fenêtre glissante approchée par compteurs).
 *
 * Suffisant pour une instance unique (Docker) ; sur Vercel chaque instance a
 * son propre compteur, ce qui reste une protection par instance. Un stockage
 * partagé (table PostgreSQL ou Redis) remplacera ce module si besoin, avec la
 * même interface : voir docs/decisions.md.
 */
export type ReglesLimite = {
  /** Nombre maximal de requêtes par fenêtre. */
  max: number;
  fenetreMs: number;
};

export type DecisionLimite = {
  autorise: boolean;
  restant: number;
  /** Horodatage (ms) auquel la fenêtre se réinitialise. */
  reinitialisation: number;
  /** Secondes à attendre si refusé (en-tête Retry-After). */
  attenteS: number;
};

type Compteur = { debut: number; nombre: number };

export class Limiteur {
  private readonly compteurs = new Map<string, Compteur>();
  private dernierNettoyage = 0;

  constructor(private readonly regles: ReglesLimite) {}

  consommer(cle: string, maintenant: number = Date.now()): DecisionLimite {
    this.nettoyer(maintenant);
    const { max, fenetreMs } = this.regles;
    let c = this.compteurs.get(cle);
    if (!c || maintenant - c.debut >= fenetreMs) {
      c = { debut: maintenant, nombre: 0 };
      this.compteurs.set(cle, c);
    }
    const reinitialisation = c.debut + fenetreMs;
    if (c.nombre >= max) {
      return {
        autorise: false,
        restant: 0,
        reinitialisation,
        attenteS: Math.max(1, Math.ceil((reinitialisation - maintenant) / 1000)),
      };
    }
    c.nombre += 1;
    return { autorise: true, restant: max - c.nombre, reinitialisation, attenteS: 0 };
  }

  /** Purge les fenêtres expirées, au plus une fois par fenêtre, pour borner la mémoire. */
  private nettoyer(maintenant: number): void {
    if (maintenant - this.dernierNettoyage < this.regles.fenetreMs) return;
    this.dernierNettoyage = maintenant;
    for (const [cle, c] of this.compteurs) {
      if (maintenant - c.debut >= this.regles.fenetreMs) this.compteurs.delete(cle);
    }
  }

  get taille(): number {
    return this.compteurs.size;
  }
}

/** En-têtes standard (draft IETF RateLimit) à joindre à la réponse. */
export function entetesLimite(
  decision: DecisionLimite,
  regles: ReglesLimite,
): Record<string, string> {
  const entetes: Record<string, string> = {
    "RateLimit-Limit": String(regles.max),
    "RateLimit-Remaining": String(decision.restant),
    "RateLimit-Reset": String(
      Math.max(0, Math.ceil((decision.reinitialisation - Date.now()) / 1000)),
    ),
  };
  if (!decision.autorise) entetes["Retry-After"] = String(decision.attenteS);
  return entetes;
}

/**
 * Limiteurs partagés par nom. Conservés sur `globalThis` pour survivre au
 * rechargement à chaud de Next.js en développement.
 */
const registre =
  (globalThis as { __groupezLimiteurs?: Map<string, Limiteur> }).__groupezLimiteurs ??
  new Map<string, Limiteur>();
(globalThis as { __groupezLimiteurs?: Map<string, Limiteur> }).__groupezLimiteurs = registre;

export function limiteur(nom: string, regles: ReglesLimite): Limiteur {
  let l = registre.get(nom);
  if (!l) {
    l = new Limiteur(regles);
    registre.set(nom, l);
  }
  return l;
}
