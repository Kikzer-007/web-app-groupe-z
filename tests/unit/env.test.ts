import { afterEach, describe, expect, it, vi } from "vitest";

describe("env", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("charge des valeurs valides", async () => {
    vi.stubEnv("APP_URL", "https://test.example.ch");
    const { env } = await import("@/env");
    expect(env.APP_URL).toBe("https://test.example.ch");
  });

  it("refuse de démarrer avec une URL invalide", async () => {
    vi.stubEnv("APP_URL", "pas-une-url");
    await expect(import("@/env")).rejects.toThrow(/APP_URL/);
  });
});
