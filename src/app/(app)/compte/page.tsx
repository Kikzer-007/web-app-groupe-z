import type { Metadata } from "next";
import { Retours } from "@/components/administration/retours";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { changerMotDePasse } from "@/lib/auth/actions-locales";
import {
  messageErreurMotDePasse,
  MOT_DE_PASSE_MAX,
  MOT_DE_PASSE_MIN,
} from "@/lib/auth/compte-local-regles";
import { requireUser } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Mon compte" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** Mon compte (FMS lot 0, étape 0.8) : méthode de connexion, mot de passe d'un compte local. */
export default async function PageMonCompte({ searchParams }: Props) {
  const utilisateur = await requireUser();
  const params = await searchParams;
  const erreur = messageErreurMotDePasse(
    typeof params["erreur"] === "string" ? params["erreur"] : undefined,
  );
  const message =
    params["message"] === "modifie"
      ? "Mot de passe modifié. Vos autres sessions ont été fermées."
      : undefined;
  const local = utilisateur.methodeConnexion === "local";
  return (
    <section aria-labelledby="titre" className="max-w-2xl space-y-6">
      <h1 id="titre" className="text-2xl font-semibold">
        Mon compte
      </h1>
      <Retours message={message} erreur={erreur} />
      <Card>
        <CardHeader>
          <CardTitle>Connexion</CardTitle>
          <CardDescription>
            {utilisateur.prenom} {utilisateur.nom} · {utilisateur.email}
          </CardDescription>
        </CardHeader>
        <CardContent className="text-sm">
          {local
            ? "Vous vous connectez avec votre e-mail, un mot de passe et un code de votre application d'authentification."
            : "Vous vous connectez avec votre compte Microsoft du groupe : mot de passe et double authentification se gèrent chez Microsoft."}
        </CardContent>
      </Card>
      {local ? (
        <Card>
          <CardHeader>
            <CardTitle>Changer de mot de passe</CardTitle>
            <CardDescription>
              Au moins {MOT_DE_PASSE_MIN} caractères. Vos autres sessions seront fermées.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form action={changerMotDePasse} className="space-y-4">
              <input
                type="text"
                name="username"
                autoComplete="username"
                defaultValue={utilisateur.email}
                hidden
                readOnly
              />
              <div className="space-y-1.5">
                <Label htmlFor="actuel">Mot de passe actuel</Label>
                <Input
                  id="actuel"
                  name="actuel"
                  type="password"
                  autoComplete="current-password"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="nouveau">Nouveau mot de passe</Label>
                <Input
                  id="nouveau"
                  name="nouveau"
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
              <Button type="submit">Changer le mot de passe</Button>
            </form>
          </CardContent>
        </Card>
      ) : null}
    </section>
  );
}
