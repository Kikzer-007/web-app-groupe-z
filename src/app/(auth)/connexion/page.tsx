import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { demarrerConnexion } from "@/lib/auth/actions";
import { getSession } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Connexion" };

export default async function PageConnexion() {
  const utilisateur = await getSession();
  if (utilisateur) {
    redirect("/");
  }
  return (
    <main id="contenu" className="flex flex-1 items-center justify-center p-6">
      <section className="border-border bg-background w-full max-w-sm rounded-xl border p-8 shadow-sm">
        <h1 className="text-2xl font-semibold">Groupe Z</h1>
        <p className="text-muted-foreground mt-2 text-sm">
          Espace collaborateurs. Connectez-vous avec votre compte Microsoft du groupe.
        </p>
        <form action={demarrerConnexion} className="mt-6">
          <Button type="submit" className="w-full">
            Se connecter avec Microsoft
          </Button>
        </form>
        <p className="text-muted-foreground mt-4 text-xs">
          L&apos;authentification à deux facteurs est obligatoire.
        </p>
      </section>
    </main>
  );
}
