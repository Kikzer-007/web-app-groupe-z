import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CarteAuth } from "@/components/auth/carte-auth";
import { FormulaireDoubleAuthentification } from "@/components/auth/formulaire-double-authentification";
import { Button } from "@/components/ui/button";
import { deconnexion } from "@/lib/auth/actions";
import { getSession } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Double authentification" };

/**
 * Première connexion d'un compte local (GU-3) : la double authentification est
 * obligatoire avant tout accès. La session n'a aucun droit d'ici là.
 */
export default async function PageDoubleAuthentification() {
  const utilisateur = await getSession();
  if (!utilisateur) {
    redirect("/connexion");
  }
  if (!utilisateur.doubleAuthentificationAConfigurer) {
    redirect("/");
  }
  return (
    <CarteAuth titre="Configurer la double authentification" large>
      <p className="text-muted-foreground mt-2 text-sm">
        Bonjour {utilisateur.prenom}. Avant d&apos;accéder à l&apos;application, protégez votre
        compte avec un code à usage unique généré par une application d&apos;authentification.
      </p>
      <FormulaireDoubleAuthentification />
      <form action={deconnexion} className="mt-6">
        <Button type="submit" variant="ghost" size="sm">
          Se déconnecter
        </Button>
      </form>
    </CarteAuth>
  );
}
