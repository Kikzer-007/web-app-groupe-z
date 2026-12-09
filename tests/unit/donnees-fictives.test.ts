import { describe, expect, it } from "vitest";
import { genererJeuFictif } from "../../prisma/donnees-fictives";

const FIXES = [
  { email: "courtier@groupe-z.test", prenom: "Claire", nom: "Courtier", role: "courtier" as const },
  { email: "admin@groupe-z.test", prenom: "Alex", nom: "Admin", role: "administrateur" as const },
];

describe("genererJeuFictif", () => {
  it("est reproductible : deux appels avec la même graine donnent le même jeu", () => {
    const a = genererJeuFictif(FIXES);
    const b = genererJeuFictif(FIXES);
    expect(b).toEqual(a);
    const c = genererJeuFictif(FIXES, { graine: 1 });
    expect(c.clients[0]?.nom).not.toBe(a.clients[0]?.nom);
  });

  it("n'utilise que le domaine réservé groupe-z.test et des e-mails uniques", () => {
    const { collaborateurs } = genererJeuFictif(FIXES);
    const emails = collaborateurs.map((c) => c.email);
    expect(new Set(emails).size).toBe(emails.length);
    expect(emails.every((e) => e.endsWith("@groupe-z.test"))).toBe(true);
    expect(emails.every((e) => /^[a-z.-]+@groupe-z\.test$/.test(e))).toBe(true);
  });

  it("couvre tous les rôles métier et garde les comptes fixes actifs", () => {
    const { collaborateurs } = genererJeuFictif(FIXES);
    const roles = new Set(collaborateurs.map((c) => c.role));
    for (const r of [
      "courtier",
      "fiduciaire",
      "informaticien",
      "back_office",
      "direction",
      "administrateur",
    ]) {
      expect(roles.has(r as never)).toBe(true);
    }
    expect(
      collaborateurs.filter((c) => FIXES.some((f) => f.email === c.email)).every((c) => c.actif),
    ).toBe(true);
    expect(collaborateurs.length).toBe(FIXES.length + 12);
  });

  it("numérote les clients Z-000001… et produit des affectations cohérentes", () => {
    const jeu = genererJeuFictif(FIXES, { nombreClients: 25 });
    expect(jeu.clients.map((c) => c.numeroGroupe)).toEqual(
      Array.from({ length: 25 }, (_, i) => `Z-${String(i + 1).padStart(6, "0")}`),
    );
    const numeros = new Set(jeu.clients.map((c) => c.numeroGroupe));
    const emails = new Set(jeu.collaborateurs.map((c) => c.email));
    for (const a of jeu.affectations) {
      expect(numeros.has(a.numeroGroupe)).toBe(true);
      expect(emails.has(a.emailCollaborateur)).toBe(true);
    }
    // Un seul conseiller principal par client et par entité.
    const principaux = jeu.affectations.filter((a) => a.role === "conseiller_principal");
    const cles = principaux.map((a) => `${a.numeroGroupe}/${a.entite}`);
    expect(new Set(cles).size).toBe(cles.length);
    // Jamais deux affectations identiques (contrainte unique en base).
    const toutes = jeu.affectations.map(
      (a) => `${a.emailCollaborateur}/${a.numeroGroupe}/${a.entite}`,
    );
    expect(new Set(toutes).size).toBe(toutes.length);
    // Chaque client est suivi par au moins une entité.
    expect(new Set(jeu.affectations.map((a) => a.numeroGroupe)).size).toBe(25);
  });

  it("n'affecte un client à un collaborateur que dans une entité de son rôle", () => {
    const jeu = genererJeuFictif(FIXES);
    const parEmail = new Map(jeu.collaborateurs.map((c) => [c.email, c]));
    const entitesParRole: Record<string, string[]> = {
      courtier: ["courtage"],
      fiduciaire: ["fiduciaire"],
      informaticien: ["informatique"],
      back_office: ["courtage", "fiduciaire", "informatique"],
    };
    for (const a of jeu.affectations) {
      const c = parEmail.get(a.emailCollaborateur)!;
      expect(c.actif).toBe(true);
      expect(entitesParRole[c.role]).toContain(a.entite);
    }
  });

  it("produit des sociétés avec IDE valide et unique, des personnes avec date de naissance", () => {
    const jeu = genererJeuFictif(FIXES);
    const societes = jeu.clients.filter((c) => c.type === "societe");
    const personnes = jeu.clients.filter((c) => c.type === "personne");
    expect(societes.length).toBeGreaterThan(10);
    expect(personnes.length).toBeGreaterThan(10);
    const ides = societes.map((c) => c.ide);
    expect(ides.every((i) => i && /^CHE-\d{3}\.\d{3}\.\d{3}$/.test(i))).toBe(true);
    expect(new Set(ides).size).toBe(ides.length);
    expect(
      personnes.every((c) => c.dateNaissance instanceof Date && c.prenom && c.nomFamille),
    ).toBe(true);
    const emails = jeu.clients.map((c) => c.email).filter(Boolean);
    expect(new Set(emails).size).toBe(emails.length);
    expect(emails.every((e) => e!.endsWith(".test"))).toBe(true);
  });

  it("génère entités servies, liens et identifiants cohérents avec les clients", () => {
    const jeu = genererJeuFictif(FIXES);
    const numeros = new Set(jeu.clients.map((c) => c.numeroGroupe));
    const entitesAffectees = new Set(jeu.affectations.map((a) => `${a.numeroGroupe}/${a.entite}`));
    expect(jeu.clientEntites.length).toBe(entitesAffectees.size);
    for (const ce of jeu.clientEntites) {
      expect(entitesAffectees.has(`${ce.numeroGroupe}/${ce.entite}`)).toBe(true);
      expect(ce.services.length).toBeGreaterThan(0);
    }
    expect(jeu.liens.length).toBeGreaterThan(0);
    for (const l of jeu.liens) {
      expect(numeros.has(l.numeroSource) && numeros.has(l.numeroCible)).toBe(true);
      expect(l.numeroSource).not.toBe(l.numeroCible);
    }
    const clesId = jeu.identifiants.map((i) => `${i.systeme}/${i.identifiant}`);
    expect(new Set(clesId).size).toBe(clesId.length);
  });
});

describe("données fictives de la phase 3", () => {
  it("ne donne des consentements qu'aux clients actifs, un par client et par texte", () => {
    const jeu = genererJeuFictif(FIXES);
    const actifs = new Set(
      jeu.clients.filter((c) => c.statut === "actif").map((c) => c.numeroGroupe),
    );
    const cles = jeu.consentements.map((c) => `${c.numeroGroupe}/${c.code}`);
    expect(new Set(cles).size).toBe(cles.length);
    expect(jeu.consentements.every((c) => actifs.has(c.numeroGroupe))).toBe(true);
    expect(
      jeu.consentements.some((c) => c.code === "partage_intra_groupe" && c.statut === "signe"),
    ).toBe(true);
    expect(jeu.consentements.some((c) => c.statut === "refuse")).toBe(true);
  });

  it("produit des événements valides, uniques par source et clé, pour des sociétés actives", () => {
    const jeu = genererJeuFictif(FIXES);
    expect(jeu.evenements.length).toBeGreaterThan(5);
    const cles = jeu.evenements.map((e) => `${e.source}/${e.cleExterne}`);
    expect(new Set(cles).size).toBe(cles.length);
    const societes = new Map(jeu.clients.map((c) => [c.numeroGroupe, c]));
    for (const e of jeu.evenements) {
      const client = societes.get(e.numeroGroupe);
      expect(client?.type).toBe("societe");
      expect(client?.statut).toBe("actif");
      expect(e.survenuLe).toMatch(/^2026-\d{2}-\d{2}$/);
      expect(Object.keys(e.donnees).length).toBeGreaterThan(0);
    }
  });
});
