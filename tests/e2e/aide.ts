import { expect, type Page } from "@playwright/test";

export const OIDC_MOCK = process.env["OIDC_MOCK_ISSUER"] ?? "http://localhost:9400";

/** Choisit le compte que le serveur OIDC fictif « connectera », avec ou sans MFA. */
export async function choisirCompteFictif(
  email: string,
  options: { mfa?: boolean } = {},
): Promise<void> {
  const reponse = await fetch(
    `${OIDC_MOCK}/_connexion-sous?email=${encodeURIComponent(email)}&mfa=${options.mfa === false ? 0 : 1}`,
  );
  if (!reponse.ok) {
    throw new Error(`Compte fictif inconnu : ${email}`);
  }
}

/** Parcours de connexion complet depuis la page de connexion. */
export async function seConnecter(
  page: Page,
  email: string,
  options: { mfa?: boolean } = {},
): Promise<void> {
  await choisirCompteFictif(email, options);
  await page.goto("/connexion");
  await page.getByRole("button", { name: "Se connecter avec Microsoft" }).click();
  await page.waitForLoadState("networkidle");
}

export async function attendreAccueil(page: Page, prenom: string): Promise<void> {
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(prenom);
}
