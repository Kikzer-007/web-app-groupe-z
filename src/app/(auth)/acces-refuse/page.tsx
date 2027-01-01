import type { Metadata } from "next";
import Link from "next/link";
import { LockKeyhole } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ENTITES_UI } from "@/lib/auth/libelles";
import { CATALOGUE_PERMISSIONS } from "@/lib/authz/catalogue";
import type { EntiteCode } from "@/generated/prisma/enums";
import { BoutonPagePrecedente } from "./bouton-page-precedente";

export const metadata: Metadata = { title: "Accès refusé" };

/**
 * Phrase compréhensible pour la permission manquante (ADM-05) : le libellé du
 * catalogue, ou l'entité pour un accès d'entité ; sinon une phrase générique.
 */
function expliquer(permission: string): string {
  const entite = /^entite\.([a-z]+)\.acceder$/.exec(permission)?.[1];
  if (entite && Object.hasOwn(ENTITES_UI, entite)) {
    return `Cette page concerne ${ENTITES_UI[entite as EntiteCode].libelle}, une entité à laquelle votre rôle ne donne pas accès.`;
  }
  if (Object.hasOwn(CATALOGUE_PERMISSIONS, permission)) {
    const libelle = CATALOGUE_PERMISSIONS[permission as keyof typeof CATALOGUE_PERMISSIONS].libelle;
    return `Cette page demande le droit « ${libelle} », que votre rôle ne comprend pas.`;
  }
  return "Cette page est réservée à certains rôles.";
}

export default async function PageAccesRefuse({
  searchParams,
}: {
  searchParams: Promise<{ permission?: string | string[] }>;
}) {
  const params = await searchParams;
  const permission = typeof params.permission === "string" ? params.permission.slice(0, 100) : "";
  return (
    <main id="contenu" className="flex flex-1 items-center justify-center p-6">
      <section
        className="border-border bg-background w-full max-w-md rounded-3xl border p-8 shadow-sm"
        aria-labelledby="titre"
      >
        <span
          aria-hidden="true"
          className="bg-muted text-muted-foreground grid size-11 place-items-center rounded-xl"
        >
          <LockKeyhole className="size-5" />
        </span>
        <h1 id="titre" className="mt-4 text-2xl font-semibold">
          Accès refusé
        </h1>
        <p className="mt-3 text-sm">
          {permission ? expliquer(permission) : "Cette page est réservée à certains rôles."}
        </p>
        <p className="text-muted-foreground mt-2 text-sm">
          Si vous en avez besoin pour votre travail, demandez à un administrateur d&apos;ajuster
          votre rôle.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Button asChild>
            <Link href="/">Retour à l&apos;accueil</Link>
          </Button>
          <BoutonPagePrecedente />
        </div>
        {permission ? (
          <details className="text-muted-foreground mt-6 text-xs">
            <summary className="cursor-pointer">Détails pour l&apos;administrateur</summary>
            <p className="mt-2 [overflow-wrap:anywhere]">
              Permission demandée : <code>{permission}</code>
            </p>
          </details>
        ) : null}
      </section>
    </main>
  );
}
