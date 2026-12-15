import { z } from "zod";

/**
 * Variables d'environnement validées au démarrage.
 *
 * L'application refuse de démarrer si une variable obligatoire manque ou est
 * mal formée. Les secrets ne vivent qu'ici (jamais dans le code, jamais dans
 * le dépôt). Voir `.env.example` et le README pour la liste commentée.
 */
/** "true"/"false"/"1"/"0" → booléen. */
const booleen = z
  .union([z.boolean(), z.enum(["true", "false", "1", "0"])])
  .transform((v) => v === true || v === "true" || v === "1");

/** Une variable présente mais vide (`CLE=` dans un fichier .env) vaut « absente ». */
const optionnelle = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (v === "" ? undefined : v), schema.optional());

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_URL: z.url().default("http://localhost:3000"),
  /** Connexion du rôle d'exécution `groupez_app` (soumis à RLS). */
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),

  /** Secret de signature et de chiffrement des sessions (>= 32 caractères). */
  AUTH_SECRET: z.string().min(32),
  /**
   * Fournisseur OpenID Connect des collaborateurs : `entra` (production, test)
   * ou `mock` (développement et tests automatisés, jamais en production).
   */
  AUTH_OIDC_FOURNISSEUR: z.enum(["entra", "mock"]).default("entra"),
  /** Exiger la revendication `amr` prouvant une authentification forte. */
  AUTH_MFA_EXIGER: booleen.default(true),
  /** Requêtes par minute et par adresse IP sur /api/auth/* (better-auth). Relevée pour les tests e2e. */
  AUTH_LIMITE_PAR_MINUTE: z.coerce.number().int().min(1).max(10_000).default(30),
  /**
   * Domaines du tenant Microsoft (séparés par des virgules), ex. `groupe-z.ch`.
   * Une adresse de ces domaines se connecte par Microsoft ; toute autre adresse
   * reçoit un compte local (GU-6). Vide : aucun compte local ne peut être créé.
   */
  AUTH_DOMAINES_MICROSOFT: z
    .string()
    .default("")
    .transform((v) =>
      v
        .split(",")
        .map((d) => d.trim().toLowerCase().replace(/^@/, ""))
        .filter(Boolean),
    ),
  /**
   * Refuser les mots de passe connus comme compromis (API Have I Been Pwned,
   * k-anonymat : seuls 5 caractères de l'empreinte SHA-1 quittent le serveur).
   */
  AUTH_VERIFIER_FUITES: booleen.default(true),
  ENTRA_TENANT_ID: optionnelle(z.string().min(1)),
  ENTRA_CLIENT_ID: optionnelle(z.string().min(1)),
  ENTRA_CLIENT_SECRET: optionnelle(z.string().min(1)),
  /** URL de l'émetteur du serveur OIDC fictif (scripts/oidc-mock.ts). */
  OIDC_MOCK_ISSUER: z.url().default("http://localhost:9400"),

  /** Version affichée par /api/integration/health (commit, tag) ; "dev" sinon. */
  APP_VERSION: z
    .string()
    .trim()
    .min(1)
    .default(process.env["VERCEL_GIT_COMMIT_SHA"]?.slice(0, 7) ?? "dev"),
  /**
   * Jeton de service des appels Windmill → /api/integration/* (>= 32 caractères,
   * `openssl rand -base64 48`). Absent : toutes les routes d'intégration répondent 503.
   */
  INTEGRATION_SERVICE_TOKEN: optionnelle(z.string().min(32)),
  /** Ancien jeton encore accepté pendant une rotation ; à retirer ensuite. */
  INTEGRATION_SERVICE_TOKEN_PRECEDENT: optionnelle(z.string().min(32)),
  /** Requêtes par minute et par adresse IP sur /api/integration/*. */
  INTEGRATION_LIMITE_PAR_MINUTE: z.coerce.number().int().min(1).max(10_000).default(120),
  /** Secret du cron Vercel (`GET /api/cron/regles`) ; absent : route en 503. */
  CRON_SECRET: optionnelle(z.string().min(32)),

  /**
   * Envoi d'e-mails (src/lib/courriel) : `journal` (rien n'est envoyé, une ligne
   * de log), `fichier` (chaque message écrit dans COURRIEL_DOSSIER, pour le
   * développement et les tests) ou `microsoft-graph` (boîte Microsoft 365 dédiée).
   */
  COURRIEL_FOURNISSEUR: z.enum(["journal", "fichier", "microsoft-graph"]).default("journal"),
  /** Dossier des courriels du fournisseur `fichier` (développement et tests, jamais en production). */
  COURRIEL_DOSSIER: z.string().trim().min(1).default("./courriels-dev"),
  /** Adresse de la boîte d'envoi (expéditeur), ex. notifications@groupe-z.ch. */
  COURRIEL_EXPEDITEUR: optionnelle(z.email()),
  GRAPH_TENANT_ID: optionnelle(z.string().min(1)),
  GRAPH_CLIENT_ID: optionnelle(z.string().min(1)),
  GRAPH_CLIENT_SECRET: optionnelle(z.string().min(1)),

  /**
   * Fichiers des documents (src/lib/documents/stockage) : `local` (disque,
   * `DOCUMENTS_RACINE`) ou `s3` (stockage objet compatible S3, variables S3_*).
   */
  DOCUMENTS_STOCKAGE: z.enum(["local", "s3"]).default("local"),
  /** Dossier des fichiers en stockage local (hors dépôt ; volume Docker en production). */
  DOCUMENTS_RACINE: z.string().trim().min(1).default("./stockage-documents"),
  /** Point d'accès S3, ex. https://<projet>.storage.supabase.co/storage/v1/s3 */
  S3_ENDPOINT: optionnelle(z.url()),
  S3_REGION: optionnelle(z.string().min(1)),
  S3_BUCKET: optionnelle(z.string().min(1)),
  S3_ACCESS_KEY_ID: optionnelle(z.string().min(1)),
  S3_SECRET_ACCESS_KEY: optionnelle(z.string().min(1)),
});

const schemaVerifie = schema.superRefine((e, ctx) => {
  if (e.AUTH_OIDC_FOURNISSEUR === "entra") {
    for (const cle of ["ENTRA_TENANT_ID", "ENTRA_CLIENT_ID", "ENTRA_CLIENT_SECRET"] as const) {
      if (!e[cle]) {
        ctx.addIssue({
          code: "custom",
          path: [cle],
          message: "requis avec AUTH_OIDC_FOURNISSEUR=entra",
        });
      }
    }
  }
  if (e.COURRIEL_FOURNISSEUR === "microsoft-graph") {
    for (const cle of [
      "COURRIEL_EXPEDITEUR",
      "GRAPH_TENANT_ID",
      "GRAPH_CLIENT_ID",
      "GRAPH_CLIENT_SECRET",
    ] as const) {
      if (!e[cle]) {
        ctx.addIssue({
          code: "custom",
          path: [cle],
          message: "requis avec COURRIEL_FOURNISSEUR=microsoft-graph",
        });
      }
    }
  }
  if (e.DOCUMENTS_STOCKAGE === "s3") {
    for (const cle of [
      "S3_ENDPOINT",
      "S3_REGION",
      "S3_BUCKET",
      "S3_ACCESS_KEY_ID",
      "S3_SECRET_ACCESS_KEY",
    ] as const) {
      if (!e[cle]) {
        ctx.addIssue({ code: "custom", path: [cle], message: "requis avec DOCUMENTS_STOCKAGE=s3" });
      }
    }
  }
  if (e.COURRIEL_FOURNISSEUR === "fichier" && e.APP_ENV === "production") {
    ctx.addIssue({
      code: "custom",
      path: ["COURRIEL_FOURNISSEUR"],
      message: "le fournisseur de courriel « fichier » est interdit en production",
    });
  }
  // APP_ENV et non NODE_ENV : `next build` et `next start` posent NODE_ENV=production même pour l'environnement de test.
  if (e.AUTH_OIDC_FOURNISSEUR === "mock" && e.APP_ENV === "production") {
    ctx.addIssue({
      code: "custom",
      path: ["AUTH_OIDC_FOURNISSEUR"],
      message: "le fournisseur OIDC fictif est interdit en production",
    });
  }
});

export type Env = z.infer<typeof schemaVerifie>;

function charger(): Env {
  const resultat = schemaVerifie.safeParse(process.env);
  if (!resultat.success) {
    const details = resultat.error.issues
      .map((i) => `  - ${i.path.join(".") || "(racine)"} : ${i.message}`)
      .join("\n");
    throw new Error(`Variables d'environnement invalides :\n${details}`);
  }
  return resultat.data;
}

export const env: Env = charger();
