import type { Metadata } from "next";
import Link from "next/link";
import { CarteAuth, MessageAuth } from "@/components/auth/carte-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { demanderReinitialisation } from "@/lib/auth/actions-locales";

export const metadata: Metadata = { title: "Mot de passe oublié" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function PageMotDePasseOublie({ searchParams }: Props) {
  const envoye = (await searchParams)["envoye"] === "1";
  return (
    <CarteAuth titre="Mot de passe oublié">
      <p className="text-muted-foreground mt-2 text-sm">
        Pour les comptes avec e-mail et mot de passe. Un compte Microsoft du groupe se gère chez
        Microsoft.
      </p>
      {envoye ? (
        <MessageAuth type="info">
          Si un compte correspond à cette adresse, un lien de réinitialisation vient d&apos;être
          envoyé. Il est valable une heure.
        </MessageAuth>
      ) : null}
      <form action={demanderReinitialisation} className="mt-6 space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="email">E-mail</Label>
          <Input id="email" name="email" type="email" autoComplete="username" required />
        </div>
        <Button type="submit" className="w-full">
          Recevoir un lien
        </Button>
      </form>
      <p className="mt-4 text-sm">
        <Link href="/connexion" className="underline">
          Retour à la connexion
        </Link>
      </p>
    </CarteAuth>
  );
}
