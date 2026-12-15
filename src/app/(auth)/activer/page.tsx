import type { Metadata } from "next";
import Link from "next/link";
import { CarteAuth, MessageAuth } from "@/components/auth/carte-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { definirMotDePasse } from "@/lib/auth/actions-locales";
import {
  messageErreurMotDePasse,
  MOT_DE_PASSE_MAX,
  MOT_DE_PASSE_MIN,
} from "@/lib/auth/compte-local-regles";

export const metadata: Metadata = { title: "Choisir un mot de passe" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** Activation d'un compte local (invitation) ou nouveau mot de passe (lien « oublié »). */
export default async function PageActiver({ searchParams }: Props) {
  const params = await searchParams;
  const jeton = typeof params["jeton"] === "string" ? params["jeton"] : "";
  const reinitialisation = params["reinitialisation"] === "1";
  const erreur = messageErreurMotDePasse(
    typeof params["erreur"] === "string" ? params["erreur"] : undefined,
  );
  return (
    <CarteAuth titre={reinitialisation ? "Nouveau mot de passe" : "Activer votre compte"}>
      <p className="text-muted-foreground mt-2 text-sm">
        Au moins {MOT_DE_PASSE_MIN} caractères. Une phrase de plusieurs mots est plus sûre et plus
        facile à retenir. Les mots de passe connus pour avoir fuité sont refusés.
      </p>
      {erreur ? <MessageAuth type="erreur">{erreur}</MessageAuth> : null}
      {jeton ? (
        <form action={definirMotDePasse} className="mt-6 space-y-4">
          <input type="hidden" name="jeton" value={jeton} />
          {reinitialisation ? <input type="hidden" name="reinitialisation" value="1" /> : null}
          <div className="space-y-1.5">
            <Label htmlFor="motDePasse">Mot de passe</Label>
            <Input
              id="motDePasse"
              name="motDePasse"
              type="password"
              autoComplete="new-password"
              minLength={MOT_DE_PASSE_MIN}
              maxLength={MOT_DE_PASSE_MAX}
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="confirmation">Confirmation</Label>
            <Input
              id="confirmation"
              name="confirmation"
              type="password"
              autoComplete="new-password"
              minLength={MOT_DE_PASSE_MIN}
              maxLength={MOT_DE_PASSE_MAX}
              required
            />
          </div>
          <Button type="submit" className="w-full">
            Enregistrer le mot de passe
          </Button>
        </form>
      ) : (
        <p className="mt-6 text-sm">
          <Link href="/connexion" className="underline">
            Retour à la connexion
          </Link>
        </p>
      )}
    </CarteAuth>
  );
}
