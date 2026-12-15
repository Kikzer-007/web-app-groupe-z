import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CarteAuth, MessageAuth } from "@/components/auth/carte-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { demarrerConnexion } from "@/lib/auth/actions";
import { connexionLocale } from "@/lib/auth/actions-locales";
import { getSession } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Connexion" };

const ERREURS: Record<string, string> = {
  identifiants: "Adresse e-mail ou mot de passe incorrect.",
  verrou: "Trop d'essais : la connexion par mot de passe est bloquée quinze minutes.",
  microsoft: "Cette adresse se connecte avec Microsoft : utilisez le bouton ci-dessus.",
  expire: "Le délai de saisie du code est dépassé : reconnectez-vous.",
};

const MESSAGES: Record<string, string> = {
  "mot-de-passe-defini": "Mot de passe enregistré : vous pouvez vous connecter.",
};

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function PageConnexion({ searchParams }: Props) {
  const utilisateur = await getSession();
  if (utilisateur) {
    redirect("/");
  }
  const params = await searchParams;
  const erreur = typeof params["erreur"] === "string" ? ERREURS[params["erreur"]] : undefined;
  const message = typeof params["message"] === "string" ? MESSAGES[params["message"]] : undefined;
  return (
    <CarteAuth titre="Groupe Z">
      <p className="text-muted-foreground mt-2 text-sm">
        Espace collaborateurs. Connectez-vous avec votre compte Microsoft du groupe.
      </p>
      {message ? <MessageAuth type="info">{message}</MessageAuth> : null}
      {erreur ? <MessageAuth type="erreur">{erreur}</MessageAuth> : null}
      <form action={demarrerConnexion} className="mt-6">
        <Button type="submit" className="w-full">
          Se connecter avec Microsoft
        </Button>
      </form>
      <div className="text-muted-foreground my-6 flex items-center gap-3 text-xs">
        <span className="bg-border h-px flex-1" aria-hidden="true" />
        <span>ou, sans compte Microsoft du groupe</span>
        <span className="bg-border h-px flex-1" aria-hidden="true" />
      </div>
      <form action={connexionLocale} className="space-y-4" aria-label="Connexion par e-mail">
        <div className="space-y-1.5">
          <Label htmlFor="email">E-mail</Label>
          <Input id="email" name="email" type="email" autoComplete="username" required />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="motDePasse">Mot de passe</Label>
          <Input
            id="motDePasse"
            name="motDePasse"
            type="password"
            autoComplete="current-password"
            required
          />
        </div>
        <Button type="submit" variant="outline" className="w-full">
          Se connecter avec un e-mail et un mot de passe
        </Button>
        <p className="text-sm">
          <Link href="/connexion/mot-de-passe-oublie" className="underline">
            Mot de passe oublié ?
          </Link>
        </p>
      </form>
      <p className="text-muted-foreground mt-6 text-xs">
        L&apos;authentification à deux facteurs est obligatoire.
      </p>
    </CarteAuth>
  );
}
