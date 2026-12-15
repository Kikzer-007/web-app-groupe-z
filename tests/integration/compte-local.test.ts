import { readdir, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { envoyerInvitation } from "@/lib/auth/invitation";
import { auth } from "@/lib/auth/serveur";
import type { ContexteAcces } from "@/lib/db";
import { fermer, insererReferentiels, migrator, viderTables } from "./aide";

/**
 * FMS lot 0, étape 0.8 : compte local avec double authentification (GU-3,
 * GU-6), vérifié contre la base et better-auth. Mots de passe fictifs, propres
 * à ce test.
 */

const DOSSIER = path.resolve(process.env["COURRIEL_DOSSIER"] ?? "./courriels-test");
const MOT_DE_PASSE = "Essai-Integration-Local-2026";
const systeme: ContexteAcces = { type: "systeme", libelle: "test-compte-local" };

async function dernierLien(email: string): Promise<string | null> {
  const fichiers = (await readdir(DOSSIER).catch(() => [])).sort().reverse();
  for (const f of fichiers) {
    const m = JSON.parse(await readFile(path.join(DOSSIER, f), "utf8"));
    if (m.a.includes(email)) {
      return m.texte.match(/jeton=([\w-]+)/)?.[1] ?? null;
    }
  }
  return null;
}

async function erreurDe(promesse: Promise<unknown>): Promise<string | null> {
  try {
    await promesse;
    return null;
  } catch (e) {
    return (e as { body?: { code?: string } }).body?.code ?? String(e);
  }
}

describe("compte local", () => {
  let local: { id: string; email: string };
  let microsoft: { id: string; email: string };

  beforeAll(async () => {
    await viderTables();
    await rm(DOSSIER, { recursive: true, force: true });
    const ref = await insererReferentiels();
    const creer = (email: string, methode: "local" | "microsoft") =>
      migrator.utilisateur.create({
        data: {
          email,
          prenom: "Essai",
          nom: methode,
          actif: true,
          methodeConnexion: methode,
          roles: { create: [{ roleId: ref.roles["courtier"]!.id }] },
        },
        select: { id: true, email: true },
      });
    local = await creer("sara@exemple.test", "local");
    microsoft = await creer("claire@groupe-z.test", "microsoft");
  });

  afterAll(async () => {
    await viderTables();
    await rm(DOSSIER, { recursive: true, force: true });
    await fermer();
  });

  it("la méthode de connexion est figée et cohérente", async () => {
    await expect(
      migrator.utilisateur.update({
        where: { id: local.id },
        data: { methodeConnexion: "microsoft" },
      }),
    ).rejects.toThrow(/ne se modifie pas/);
    await expect(
      migrator.utilisateur.update({
        where: { id: microsoft.id },
        data: { invitationExpireLe: new Date() },
      }),
    ).rejects.toThrow();
  });

  it("l'invitation n'existe que pour un compte local", async () => {
    expect(await envoyerInvitation(systeme, microsoft.id)).toMatchObject({ ok: false });
    const r = await envoyerInvitation(systeme, local.id);
    expect(r.ok).toBe(true);
    const fiche = await migrator.utilisateur.findUniqueOrThrow({ where: { id: local.id } });
    expect(fiche.invitationExpireLe!.getTime() - Date.now()).toBeGreaterThan(71 * 3600 * 1000);
    // Le jeton n'est pas stocké en clair.
    const jeton = await dernierLien(local.email);
    expect(jeton).toBeTruthy();
    const lignes = await migrator.authVerification.findMany({ where: { value: local.id } });
    expect(lignes).toHaveLength(1);
    expect(lignes[0]!.identifier).not.toContain(jeton!);
  });

  it("le lien d'activation définit le mot de passe, une seule fois", async () => {
    const jeton = (await dernierLien(local.email))!;
    expect(
      await erreurDe(auth.api.resetPassword({ body: { token: jeton, newPassword: "court" } })),
    ).toBe("MOT_DE_PASSE_COURT");
    await auth.api.resetPassword({ body: { token: jeton, newPassword: MOT_DE_PASSE } });
    expect(
      await migrator.authAccount.count({ where: { userId: local.id, providerId: "credential" } }),
    ).toBe(1);
    expect(
      (await migrator.utilisateur.findUniqueOrThrow({ where: { id: local.id } }))
        .invitationExpireLe,
    ).toBeNull();
    expect(
      await erreurDe(auth.api.resetPassword({ body: { token: jeton, newPassword: MOT_DE_PASSE } })),
    ).toBe("INVALID_TOKEN");
    // Une seconde invitation est refusée : le compte est activé.
    expect(await envoyerInvitation(systeme, local.id)).toMatchObject({ ok: false });
  });

  it("le mot de passe ouvre une session ; un compte Microsoft n'en a jamais", async () => {
    const r = await auth.api.signInEmail({
      body: { email: local.email, password: MOT_DE_PASSE },
      headers: new Headers(),
    });
    expect("token" in r && r.token).toBeTruthy();
    expect(
      await erreurDe(
        auth.api.signInEmail({
          body: { email: microsoft.email, password: MOT_DE_PASSE },
          headers: new Headers(),
        }),
      ),
    ).toBe("INVALID_EMAIL_OR_PASSWORD");
  });

  it("une seule méthode par compte (GU-6) : la base d'authentification refuse le mélange", async () => {
    const interne = await auth.$context;
    await expect(
      interne.internalAdapter.createAccount({
        userId: local.id,
        providerId: "microsoft-entra-id",
        accountId: "oid-pirate",
      }),
    ).rejects.toThrow();
    await migrator.authUser.create({
      data: { id: microsoft.id, email: microsoft.email, name: "Claire", emailVerified: true },
    });
    await expect(
      interne.internalAdapter.createAccount({
        userId: microsoft.id,
        providerId: "credential",
        accountId: microsoft.id,
        password: "x",
      }),
    ).rejects.toThrow();
  });

  it("« mot de passe oublié » n'envoie rien pour un compte Microsoft", async () => {
    const avant = (await readdir(DOSSIER)).length;
    await auth.api.requestPasswordReset({ body: { email: microsoft.email } });
    expect((await readdir(DOSSIER)).length).toBe(avant);
    await auth.api.requestPasswordReset({ body: { email: local.email } });
    expect((await readdir(DOSSIER)).length).toBe(avant + 1);
  });

  it("cinq échecs verrouillent l'adresse, même avec le bon mot de passe", async () => {
    const essai = (password: string) =>
      erreurDe(
        auth.api.signInEmail({ body: { email: local.email, password }, headers: new Headers() }),
      );
    for (let i = 0; i < 5; i += 1) {
      expect(await essai(`Mauvais-mot-de-passe-${i}`)).toBe("INVALID_EMAIL_OR_PASSWORD");
    }
    expect(await essai(MOT_DE_PASSE)).toBe("VERROUILLE");
    // Même réponse pour une adresse inconnue : rien ne dit si elle existe.
    const inconnue = (password: string) =>
      erreurDe(
        auth.api.signInEmail({
          body: { email: "personne@exemple.test", password },
          headers: new Headers(),
        }),
      );
    for (let i = 0; i < 5; i += 1) {
      expect(await inconnue(`Mauvais-${i}-mot-de-passe`)).toBe("INVALID_EMAIL_OR_PASSWORD");
    }
    expect(await inconnue("Encore-un-essai-2026")).toBe("VERROUILLE");
    const journal = await migrator.journalAudit.count({
      where: { action: "connexion_refusee", ressource: "connexion_locale" },
    });
    // 10 ici, plus l'essai sur le compte Microsoft du test précédent.
    expect(journal).toBe(11);
  });

  it("« réinitialiser l'accès » retire mot de passe, double authentification et sessions", async () => {
    await migrator.authTwoFactor.create({
      data: { id: "2fa-essai", userId: local.id, secret: "s", backupCodes: "c" },
    });
    await migrator.authUser.update({ where: { id: local.id }, data: { twoFactorEnabled: true } });
    expect(await migrator.authSession.count({ where: { userId: local.id } })).toBeGreaterThan(0);
    const r = await envoyerInvitation(systeme, local.id, { reinitialiser: true });
    expect(r.ok).toBe(true);
    expect(await migrator.authAccount.count({ where: { userId: local.id } })).toBe(0);
    expect(await migrator.authTwoFactor.count({ where: { userId: local.id } })).toBe(0);
    expect(await migrator.authSession.count({ where: { userId: local.id } })).toBe(0);
    expect(
      (await migrator.authUser.findUniqueOrThrow({ where: { id: local.id } })).twoFactorEnabled,
    ).toBe(false);
    const evenements = await migrator.journalAudit.findMany({
      where: { ressource: "invitation_compte", ressourceId: local.id },
      orderBy: { horodatage: "asc" },
    });
    expect(evenements.map((e) => (e.apres as { evenement: string }).evenement)).toEqual([
      "invitation_envoyee",
      "acces_reinitialise",
    ]);
  });

  it("les points d'entrée fermés répondent 403", async () => {
    expect(
      await erreurDe(
        auth.api.signUpEmail({
          body: { email: "pirate@exemple.test", password: MOT_DE_PASSE, name: "Pirate" },
        }),
      ),
    ).toBe("FERME");
  });
});
