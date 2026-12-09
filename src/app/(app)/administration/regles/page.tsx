import type { Metadata } from "next";
import Link from "next/link";
import { TableauRegles } from "@/components/regles/tableau-regles";
import { exiger } from "@/lib/authz";
import { chargerRegles } from "@/lib/regles/service";

export const metadata: Metadata = { title: "Règles d'automatisation" };

/**
 * Règles d'automatisation (phase 3) : liste avec compteurs de déclenchements.
 * Lecture avec `regle.lire` ; activation et seuils sur la page de la règle (`regle.gerer`).
 */
export default async function PageRegles() {
  const { db, utilisateur } = await exiger("regle.lire", "/administration/regles");
  const regles = await chargerRegles(db);
  const actives = regles.filter((r) => r.active).length;
  const peutAdministrer = utilisateur.permissions.includes("utilisateur.gerer");
  return (
    <section aria-labelledby="titre" className="space-y-6">
      <nav aria-label="Fil d'Ariane" className="text-muted-foreground text-sm">
        {peutAdministrer ? (
          <>
            <Link href="/administration" className="hover:underline">
              Administration
            </Link>
            <span aria-hidden="true"> / </span>
          </>
        ) : null}
        <span aria-current="page">Règles d&apos;automatisation</span>
      </nav>
      <div>
        <h1 id="titre" className="text-2xl font-semibold">
          Règles d&apos;automatisation
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          {actives} règle{actives > 1 ? "s" : ""} active{actives > 1 ? "s" : ""} sur {regles.length}
          . Chaque règle lit un événement d&apos;une entité et crée une tâche, une alerte ou une
          opportunité chez une autre, seulement pour un client dont le consentement « partage
          intra-groupe » est signé. Les seuils se règlent dans la page de chaque règle ; chaque
          modification est journalisée.
        </p>
      </div>
      <TableauRegles regles={regles} />
    </section>
  );
}
