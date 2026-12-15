import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Connexion impossible" };

const MESSAGES: Record<string, string> = {
  mfa_requise:
    "Votre connexion n'a pas été validée par une authentification à deux facteurs. Reconnectez-vous en utilisant Microsoft Authenticator ou votre clé de sécurité.",
  compte_local:
    "Ce compte se connecte par e-mail et mot de passe, pas par Microsoft. Utilisez le formulaire de la page de connexion.",
  methode_non_autorisee: "Seule la connexion par le compte Microsoft du groupe est autorisée.",
  access_denied: "Vous avez annulé la connexion ou l'accès a été refusé par Microsoft.",
  indisponible: "Le service d'authentification est momentanément indisponible.",
};

export default async function PageErreurConnexion({
  searchParams,
}: {
  searchParams: Promise<{ error?: string | string[] }>;
}) {
  const params = await searchParams;
  const code = typeof params.error === "string" ? params.error : "";
  const message =
    MESSAGES[code] ?? "La connexion a échoué. Réessayez ou contactez le support informatique.";
  return (
    <main id="contenu" className="flex flex-1 items-center justify-center p-6">
      <section
        className="border-border bg-background w-full max-w-md rounded-xl border p-8 shadow-sm"
        aria-labelledby="titre"
      >
        <h1 id="titre" className="text-danger text-2xl font-semibold">
          Connexion impossible
        </h1>
        <p className="mt-3 text-sm">{message}</p>
        {code ? (
          <p className="text-muted-foreground mt-2 font-mono text-xs">Code : {code}</p>
        ) : null}
        <Button asChild className="mt-6">
          <Link href="/connexion">Retour à la connexion</Link>
        </Button>
      </section>
    </main>
  );
}
