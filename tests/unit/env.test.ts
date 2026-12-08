import { afterEach, describe, expect, it, vi } from "vitest";

describe("env", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("charge des valeurs valides", async () => {
    vi.stubEnv("APP_URL", "https://test.example.ch");
    vi.stubEnv("DATABASE_URL", "postgresql://u:p@localhost:5432/db");
    const { env } = await import("@/env");
    expect(env.APP_URL).toBe("https://test.example.ch");
  });

  it("refuse de démarrer avec une URL invalide", async () => {
    vi.stubEnv("APP_URL", "pas-une-url");
    vi.stubEnv("DATABASE_URL", "postgresql://u:p@localhost:5432/db");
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
