import type { Metadata } from "next";
import { exiger } from "@/lib/authz";

export const metadata: Metadata = { title: "Journal d'audit" };

export default async function PageJournal() {
  await exiger("audit.lire_tout", "/journal");
  return (
    <section aria-labelledby="titre">
      <h1 id="titre" className="text-2xl font-semibold">
        Journal d&apos;audit
      </h1>
      <p className="text-muted-foreground mt-2 text-sm">
        Consultation et export du journal : prévus hors phase 0 (docs/idees.md). Le journal est
        alimenté dès maintenant (connexions, refus, lectures, modifications).
      </p>
    </section>
  );
}
