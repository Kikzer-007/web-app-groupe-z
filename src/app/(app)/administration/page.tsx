import type { Metadata } from "next";
import { exiger } from "@/lib/authz";

export const metadata: Metadata = { title: "Administration" };

export default async function PageAdministration() {
  await exiger("utilisateur.gerer", "/administration");
  return (
    <section aria-labelledby="titre">
      <h1 id="titre" className="text-2xl font-semibold">
        Administration
      </h1>
      <p className="text-muted-foreground mt-2 text-sm">
        Gestion des collaborateurs, rôles et affectations. Écran prévu hors phase 0 (docs/idees.md)
        ; en attendant, l&apos;activation des comptes se fait par le seed ou en SQL.
      </p>
    </section>
  );
}
