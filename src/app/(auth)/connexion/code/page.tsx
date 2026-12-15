import type { Metadata } from "next";
import Link from "next/link";
import { CarteAuth, MessageAuth } from "@/components/auth/carte-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { verifierCode } from "@/lib/auth/actions-locales";

export const metadata: Metadata = { title: "Code de vérification" };

const ERREURS: Record<string, string> = {
  code: "Code incorrect.",
  verrou: "Trop d'essais : votre compte est bloqué quinze minutes.",
};

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** Second facteur d'une connexion par mot de passe : code TOTP ou code de secours. */
export default async function PageCode({ searchParams }: Props) {
  const params = await searchParams;
  const secours = params["secours"] === "1";
  const erreur = typeof params["erreur"] === "string" ? ERREURS[params["erreur"]] : undefined;
  return (
    <CarteAuth titre="Double authentification">
      <p className="text-muted-foreground mt-2 text-sm">
        {secours
          ? "Saisissez l'un de vos codes de secours. Chaque code ne sert qu'une fois."
          : "Saisissez le code à six chiffres affiché par votre application d'authentification."}
      </p>
      {erreur ? <MessageAuth type="erreur">{erreur}</MessageAuth> : null}
      <form action={verifierCode} className="mt-6 space-y-4">
        {secours ? <input type="hidden" name="secours" value="1" /> : null}
        <div className="space-y-1.5">
          <Label htmlFor="code">{secours ? "Code de secours" : "Code"}</Label>
          <Input
            id="code"
            name="code"
            required
            autoComplete="one-time-code"
            inputMode={secours ? "text" : "numeric"}
            maxLength={secours ? 20 : 8}
          />
        </div>
        <Button type="submit" className="w-full">
          Vérifier
        </Button>
      </form>
      <p className="mt-4 text-sm">
        {secours ? (
          <Link href="/connexion/code" className="underline">
            Utiliser l&apos;application d&apos;authentification
          </Link>
        ) : (
          <Link href="/connexion/code?secours=1" className="underline">
            Utiliser un code de secours
          </Link>
        )}
      </p>
      <p className="mt-2 text-sm">
        <Link href="/connexion" className="underline">
          Retour à la connexion
        </Link>
      </p>
    </CarteAuth>
  );
}
