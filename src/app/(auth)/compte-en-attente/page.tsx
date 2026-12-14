import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { deconnexion } from "@/lib/auth/actions";
import { getSession } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Compte en attente d'activation" };

export default async function PageCompteEnAttente() {
  const utilisateur = await getSession();
  if (!utilisateur) {
    redirect("/connexion");
  }
  if (utilisateur.actif && utilisateur.roles.length > 0) {
    redirect("/");
  }
  return (
    <main id="contenu" className="flex flex-1 items-center justify-center p-6">
      <section
        className="border-border bg-background w-full max-w-md rounded-xl border p-8 shadow-sm"
        aria-labelledby="titre"
      >
        <h1 id="titre" className="text-2xl font-semibold">
          Compte en attente d&apos;activation
        </h1>
        <p className="mt-3 text-sm">
          Bonjour {utilisateur.prenom}. Votre compte{" "}
          <span className="font-medium">{utilisateur.email}</span> est bien authentifié, mais un
          administrateur doit encore l&apos;activer et lui attribuer un rôle.
        </p>
        <form action={deconnexion} className="mt-6">
          <Button type="submit" variant="outline">
            Se déconnecter
          </Button>
        </form>
      </section>
    </main>
  );
}
