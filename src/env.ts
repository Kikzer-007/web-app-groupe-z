import { z } from "zod";

/**
 * Variables d'environnement validées au démarrage.
 *
 * L'application refuse de démarrer si une variable obligatoire manque ou est
 * mal formée. Les secrets ne vivent qu'ici (jamais dans le code, jamais dans
 * le dépôt). Voir `.env.example` et le README pour la liste commentée.
 */
const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_URL: z.url().default("http://localhost:3000"),
  /** Connexion du rôle d'exécution `groupez_app` (soumis à RLS). */
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
});

export type Env = z.infer<typeof schema>;

function charger(): Env {
  const resultat = schema.safeParse(process.env);
  if (!resultat.success) {
    const details = resultat.error.issues
      .map((i) => `  - ${i.path.join(".") || "(racine)"} : ${i.message}`)
      .join("\n");
    throw new Error(`Variables d'environnement invalides :\n${details}`);
  }
  return resultat.data;
}

export const env: Env = charger();
