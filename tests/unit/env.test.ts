import { afterEach, describe, expect, it, vi } from "vitest";

describe("env", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("charge des valeurs valides", async () => {
    vi.stubEnv("APP_URL", "https://test.example.ch");
    vi.stubEnv("DATABASE_URL", "postgresql://u:p@localhost:5432/db");
    vi.stubEnv("AUTH_SECRET", "x".repeat(32));
    vi.stubEnv("AUTH_OIDC_FOURNISSEUR", "mock");
    const { env } = await import("@/env");
    expect(env.APP_URL).toBe("https://test.example.ch");
  });

  it("refuse de démarrer avec une URL invalide", async () => {
    vi.stubEnv("APP_URL", "pas-une-url");
    vi.stubEnv("DATABASE_URL", "postgresql://u:p@localhost:5432/db");
    vi.stubEnv("AUTH_SECRET", "x".repeat(32));
    vi.stubEnv("AUTH_OIDC_FOURNISSEUR", "mock");
    await expect(import("@/env")).rejects.toThrow(/APP_URL/);
  });
});

describe("env — base de données", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("exige DATABASE_URL", async () => {
    vi.stubEnv("DATABASE_URL", "");
    await expect(import("@/env")).rejects.toThrow(/DATABASE_URL/);
  });

  it("refuse un protocole autre que postgres", async () => {
    vi.stubEnv("DATABASE_URL", "mysql://u:p@localhost/db");
    await expect(import("@/env")).rejects.toThrow(/DATABASE_URL/);
  });
});

describe("env — authentification", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  const base = () => {
    vi.stubEnv("DATABASE_URL", "postgresql://u:p@localhost:5432/db");
    vi.stubEnv("AUTH_SECRET", "x".repeat(32));
  };

  it("exige les identifiants Entra avec le fournisseur entra", async () => {
    base();
    vi.stubEnv("AUTH_OIDC_FOURNISSEUR", "entra");
    await expect(import("@/env")).rejects.toThrow(/ENTRA_TENANT_ID/);
  });

  it("refuse un secret trop court", async () => {
    base();
    vi.stubEnv("AUTH_SECRET", "court");
    vi.stubEnv("AUTH_OIDC_FOURNISSEUR", "mock");
    await expect(import("@/env")).rejects.toThrow(/AUTH_SECRET/);
  });

  it("interdit le fournisseur fictif en production", async () => {
    base();
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("AUTH_OIDC_FOURNISSEUR", "mock");
    await expect(import("@/env")).rejects.toThrow(/interdit en production/);
  });

  it("traite une variable vide (CLE= dans .env) comme absente", async () => {
    base();
    vi.stubEnv("AUTH_OIDC_FOURNISSEUR", "mock");
    vi.stubEnv("INTEGRATION_SERVICE_TOKEN", "");
    vi.stubEnv("INTEGRATION_SERVICE_TOKEN_PRECEDENT", "");
    vi.stubEnv("ENTRA_TENANT_ID", "");
    const { env } = await import("@/env");
    expect(env.INTEGRATION_SERVICE_TOKEN).toBeUndefined();
    expect(env.ENTRA_TENANT_ID).toBeUndefined();
  });

  it("refuse un jeton d'intégration trop court", async () => {
    base();
    vi.stubEnv("AUTH_OIDC_FOURNISSEUR", "mock");
    vi.stubEnv("INTEGRATION_SERVICE_TOKEN", "court");
    await expect(import("@/env")).rejects.toThrow(/INTEGRATION_SERVICE_TOKEN/);
  });

  it("lit AUTH_MFA_EXIGER comme un booléen", async () => {
    base();
    vi.stubEnv("AUTH_OIDC_FOURNISSEUR", "mock");
    vi.stubEnv("AUTH_MFA_EXIGER", "false");
    const { env } = await import("@/env");
    expect(env.AUTH_MFA_EXIGER).toBe(false);
  });
});

describe("env — courriel", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  const base = () => {
    vi.stubEnv("DATABASE_URL", "postgresql://u:p@localhost:5432/db");
    vi.stubEnv("AUTH_SECRET", "x".repeat(32));
    vi.stubEnv("AUTH_OIDC_FOURNISSEUR", "mock");
  };

  it("utilise le fournisseur journal par défaut", async () => {
    base();
    const { env } = await import("@/env");
    expect(env.COURRIEL_FOURNISSEUR).toBe("journal");
  });

  it("exige l'expéditeur et les identifiants Graph avec microsoft-graph", async () => {
    base();
    vi.stubEnv("COURRIEL_FOURNISSEUR", "microsoft-graph");
    vi.stubEnv("GRAPH_TENANT_ID", "t");
    await expect(import("@/env")).rejects.toThrow(/COURRIEL_EXPEDITEUR[\s\S]*GRAPH_CLIENT_ID/);
  });

  it("refuse un expéditeur qui n'est pas une adresse", async () => {
    base();
    vi.stubEnv("COURRIEL_EXPEDITEUR", "pas-une-adresse");
    await expect(import("@/env")).rejects.toThrow(/COURRIEL_EXPEDITEUR/);
  });
});

describe("env — documents", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  const base = () => {
    vi.stubEnv("DATABASE_URL", "postgresql://u:p@localhost:5432/db");
    vi.stubEnv("AUTH_SECRET", "x".repeat(32));
    vi.stubEnv("AUTH_OIDC_FOURNISSEUR", "mock");
  };

  it("stocke sur disque par défaut", async () => {
    base();
    const { env } = await import("@/env");
    expect(env.DOCUMENTS_STOCKAGE).toBe("local");
    expect(env.DOCUMENTS_RACINE).toBe("./stockage-documents");
  });

  it("exige les variables S3 avec DOCUMENTS_STOCKAGE=s3", async () => {
    base();
    vi.stubEnv("DOCUMENTS_STOCKAGE", "s3");
    vi.stubEnv("S3_ENDPOINT", "https://projet.storage.supabase.co/storage/v1/s3");
    await expect(import("@/env")).rejects.toThrow(/S3_REGION[\s\S]*S3_SECRET_ACCESS_KEY/);
  });
});
