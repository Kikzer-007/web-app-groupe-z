import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ENTITES_UI } from "@/lib/auth/libelles";
import { exiger, permissionEntite } from "@/lib/authz";

const schemaParams = z.object({ entite: z.enum(["courtage", "fiduciaire", "informatique"]) });

export async function generateMetadata({
  params,
}: {
  params: Promise<{ entite: string }>;
}): Promise<Metadata> {
  const lu = schemaParams.safeParse(await params);
  return { title: lu.success ? ENTITES_UI[lu.data.entite].libelle : "Introuvable" };
}

/** Volet d'une entité : vide en phase 0, protégé par la permission d'accès à l'entité. */
export default async function PageEntite({ params }: { params: Promise<{ entite: string }> }) {
  const lu = schemaParams.safeParse(await params);
  if (!lu.success) {
    notFound();
  }
  const code = lu.data.entite;
  await exiger(permissionEntite(code), `/${code}`);
  const ui = ENTITES_UI[code];
  return (
    <section aria-labelledby="titre">
      <h1 id="titre" className={`border-l-4 pl-3 text-2xl font-semibold ${ui.couleurBordure}`}>
        {ui.libelle}
      </h1>
      <p className="text-muted-foreground mt-2 text-sm">{ui.description}</p>
      <p className="mt-6 text-sm">
        Ce volet est vide en phase 0 : les données arrivent avec les synchronisations Windmill.
      </p>
    </section>
  );
}
