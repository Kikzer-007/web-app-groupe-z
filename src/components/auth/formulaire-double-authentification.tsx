"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  configurerDoubleAuthentification,
  type EtatDoubleAuthentification,
} from "@/lib/auth/actions-locales";
import { MessageAuth } from "./carte-auth";
import { QrTotp } from "./qr-totp";

/** Configuration de la double authentification d'un compte local (deux étapes). */
export function FormulaireDoubleAuthentification() {
  const [etat, action, enCours] = useActionState<EtatDoubleAuthentification, FormData>(
    configurerDoubleAuthentification,
    { etape: "mot_de_passe" },
  );
  if (etat.etape === "mot_de_passe") {
    return (
      <form action={action} className="mt-6 space-y-4">
        <input type="hidden" name="etape" value="mot_de_passe" />
        {etat.erreur ? <MessageAuth type="erreur">{etat.erreur}</MessageAuth> : null}
        <div className="space-y-1.5">
          <Label htmlFor="motDePasse">Votre mot de passe</Label>
          <Input
            id="motDePasse"
            name="motDePasse"
            type="password"
            autoComplete="current-password"
            required
          />
        </div>
        <Button type="submit" className="w-full" disabled={enCours}>
          Continuer
        </Button>
      </form>
    );
  }
  return (
    <div className="mt-6 space-y-6">
      <section aria-labelledby="etape-application" className="space-y-3">
        <h2 id="etape-application" className="font-semibold">
          1. Ajoutez le compte dans votre application
        </h2>
        <p className="text-muted-foreground text-sm">
          Dans Microsoft Authenticator ou Google Authenticator, ajoutez un compte et scannez ce
          code, ou saisissez la clé.
        </p>
        {etat.uri ? <QrTotp uri={etat.uri} /> : null}
        {etat.secret ? (
          <p className="text-sm">
            Clé : <code className="bg-muted rounded px-1.5 py-0.5 font-mono">{etat.secret}</code>
          </p>
        ) : null}
      </section>
      <section aria-labelledby="etape-secours" className="space-y-3">
        <h2 id="etape-secours" className="font-semibold">
          2. Conservez vos codes de secours
        </h2>
        <p className="text-muted-foreground text-sm">
          Ils remplacent l&apos;application si vous perdez votre téléphone ; chacun ne sert
          qu&apos;une fois. Ils ne seront plus affichés : notez-les ou imprimez-les maintenant.
        </p>
        <ul
          aria-label="Codes de secours"
          className="bg-muted grid grid-cols-2 gap-1 rounded-lg p-3 font-mono text-sm"
        >
          {(etat.codesSecours ?? []).map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      </section>
      <form action={action} className="space-y-4" aria-labelledby="etape-code">
        <h2 id="etape-code" className="font-semibold">
          3. Confirmez avec un premier code
        </h2>
        <input type="hidden" name="etape" value="code" />
        {etat.erreur ? <MessageAuth type="erreur">{etat.erreur}</MessageAuth> : null}
        <div className="space-y-1.5">
          <Label htmlFor="code">Code à six chiffres</Label>
          <Input
            id="code"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={8}
            required
          />
        </div>
        <Button type="submit" className="w-full" disabled={enCours}>
          Activer la double authentification
        </Button>
      </form>
    </div>
  );
}
