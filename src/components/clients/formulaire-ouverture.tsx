"use client";

import { useActionState, useEffect, useId, useState, useTransition } from "react";
import Link from "next/link";
import { AlertTriangle, Loader2 } from "lucide-react";
import type { EntiteCode } from "@/generated/prisma/enums";
import type { EtatOuverture } from "@/app/(app)/clients/nouveau/actions";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { ENTITES_UI, ORDRE_ENTITES } from "@/lib/auth/libelles";
import { LIBELLES_RAISON_DOUBLON, type CandidatDoublon } from "@/lib/clients/doublons";
import { CANTONS_PAR_LIBELLE } from "@/lib/referentiels/cantons";
import {
  LIBELLES_FORME_JURIDIQUE,
  LIBELLES_LANGUE,
  SERVICES_PAR_ENTITE,
} from "@/lib/clients/referentiels";
import type { ErreursOuverture } from "@/lib/clients/schema-ouverture";
import { cn } from "@/lib/utils";

type Props = {
  action: (etat: EtatOuverture, formData: FormData) => Promise<EtatOuverture>;
  verifierDoublons: (saisie: unknown) => Promise<CandidatDoublon[]>;
  entitesUtilisateur: readonly EntiteCode[];
  texteConsentement: { titre: string; version: number } | null;
  /** Modification d'une fiche existante : identité et coordonnées seulement. */
  modification?: { clientId: string; valeurs: Record<string, string> };
  /** Conversion d'un prospect (FMS lot 5, étape 5.3) : formulaire prérempli. */
  prospect?: {
    prospectId: string;
    nom: string;
    numeroReserve: string | null;
    valeurs: Record<string, string>;
    services: Partial<Record<EntiteCode, string[]>>;
  };
};

type Valeurs = Record<string, string>;

const VIDE: EtatOuverture = {};

function Champ({
  id,
  libelle,
  erreur,
  aide,
  children,
  obligatoire,
}: {
  id: string;
  libelle: string;
  erreur?: string;
  aide?: string;
  children: React.ReactNode;
  obligatoire?: boolean;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>
        {libelle}
        {obligatoire ? <span aria-hidden="true"> *</span> : null}
      </Label>
      {children}
      {aide ? (
        <p id={`${id}-aide`} className="text-muted-foreground text-xs">
          {aide}
        </p>
      ) : null}
      {erreur ? (
        <p id={`${id}-erreur`} role="alert" className="text-danger text-xs">
          {erreur}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Écran « Ouverture d'un client » : identité, services souhaités par entité,
 * consentement. Contrôle des doublons pendant la saisie (délai de 400 ms),
 * création bloquée si l'IDE existe déjà, motif exigé sinon. Les champs sont
 * contrôlés pour survivre à une erreur de validation serveur.
 */
export function FormulaireOuverture({
  action,
  verifierDoublons,
  entitesUtilisateur,
  texteConsentement,
  modification,
  prospect,
}: Props) {
  const [etat, soumettre, enCours] = useActionState(action, VIDE);
  const [valeurs, setValeurs] = useState<Valeurs>(
    modification?.valeurs ?? prospect?.valeurs ?? { type: "societe", pays: "CH", langue: "fr" },
  );
  const [entites, setEntites] = useState<EntiteCode[]>(
    prospect
      ? ORDRE_ENTITES.filter((e) => prospect.services[e] !== undefined)
      : [...entitesUtilisateur],
  );
  const [services, setServices] = useState<Record<string, string[]>>(
    prospect ? Object.fromEntries(Object.entries(prospect.services)) : {},
  );
  const [consentement, setConsentement] = useState(false);
  const [doublons, setDoublons] = useState<CandidatDoublon[]>([]);
  const [verification, demarrerVerification] = useTransition();
  const prefixe = useId();

  const erreurs: ErreursOuverture = etat.erreurs ?? {};
  const type = valeurs["type"] === "personne" ? "personne" : "societe";
  const maj =
    (nom: string) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
      setValeurs((v) => ({ ...v, [nom]: e.target.value }));

  // Doublons : dès que les critères changent, après 400 ms sans frappe.
  const criteres = JSON.stringify({
    exclureId: modification?.clientId ?? "",
    type,
    ide: valeurs["ide"] ?? "",
    email: valeurs["email"] ?? "",
    nomFamille: valeurs["nomFamille"] ?? "",
    dateNaissance: valeurs["dateNaissance"] ?? "",
    raisonSociale: valeurs["raisonSociale"] ?? "",
  });
  useEffect(() => {
    const saisie = JSON.parse(criteres) as Record<string, string>;
    const minuteur = setTimeout(() => {
      demarrerVerification(async () => {
        setDoublons(
          await verifierDoublons({
            exclureId: saisie["exclureId"] || null,
            type: saisie["type"],
            ide: saisie["ide"] || null,
            email: saisie["email"] || null,
            nomFamille: saisie["nomFamille"] || null,
            dateNaissance: /^\d{4}-\d{2}-\d{2}$/.test(saisie["dateNaissance"] ?? "")
              ? saisie["dateNaissance"]
              : null,
            raisonSociale: saisie["raisonSociale"] || null,
          }),
        );
      });
    }, 400);
    return () => clearTimeout(minuteur);
  }, [criteres, verifierDoublons]);

  const doublonsAffiches = doublons.length > 0 ? doublons : (etat.doublons ?? []);
  const bloque = doublonsAffiches.some((d) => d.bloquant);
  const motifRequis = doublonsAffiches.length > 0 && !bloque;

  const basculerEntite = (code: EntiteCode) =>
    setEntites((liste) =>
      liste.includes(code) ? liste.filter((c) => c !== code) : [...liste, code],
    );
  const basculerService = (code: EntiteCode, service: string) =>
    setServices((s) => {
      const actuels = s[code] ?? [];
      return {
        ...s,
        [code]: actuels.includes(service)
          ? actuels.filter((x) => x !== service)
          : [...actuels, service],
      };
    });

  const champTexte = (
    nom: string,
    libelle: string,
    options: {
      obligatoire?: boolean;
      aide?: string;
      type?: string;
      autoComplete?: string;
      max?: number;
    } = {},
  ) => {
    const id = `${prefixe}-${nom}`;
    return (
      <Champ
        id={id}
        libelle={libelle}
        erreur={erreurs[nom]}
        aide={options.aide}
        obligatoire={options.obligatoire}
      >
        <Input
          id={id}
          name={nom}
          type={options.type ?? "text"}
          value={valeurs[nom] ?? ""}
          onChange={maj(nom)}
          required={options.obligatoire}
          maxLength={options.max}
          autoComplete={options.autoComplete ?? "off"}
          aria-invalid={erreurs[nom] ? true : undefined}
          aria-describedby={
            [options.aide ? `${id}-aide` : null, erreurs[nom] ? `${id}-erreur` : null]
              .filter(Boolean)
              .join(" ") || undefined
          }
        />
      </Champ>
    );
  };

  return (
    <form
      action={soumettre}
      className="space-y-6"
      aria-describedby={etat.message ? `${prefixe}-message` : undefined}
      noValidate={false}
    >
      {etat.message ? (
        <p
          id={`${prefixe}-message`}
          role="alert"
          className="border-danger/40 bg-danger/10 text-danger rounded-lg border px-3 py-2 text-sm"
        >
          {etat.message}
        </p>
      ) : null}
      {prospect ? (
        <>
          <input type="hidden" name="prospectId" value={prospect.prospectId} />
          <p
            role="note"
            className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-950"
          >
            Conversion du prospect <strong>{prospect.nom}</strong> : complétez la fiche. À
            l&apos;ouverture, le prospect devient « converti » et ses opportunités passent au
            client.
            {prospect.numeroReserve
              ? ` Le client reprend le numéro réservé ${prospect.numeroReserve}.`
              : ""}
          </p>
        </>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>1. Identité</CardTitle>
          <CardDescription>
            Une fiche unique pour le groupe. Les champs marqués * sont obligatoires.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <fieldset className="flex flex-wrap gap-4">
            <legend className="mb-2 text-sm font-medium">Type de client</legend>
            {modification ? (
              <input type="hidden" name="clientId" value={modification.clientId} />
            ) : null}
            {modification ? <input type="hidden" name="type" value={type} /> : null}
            {(["societe", "personne"] as const).map((t) => (
              <label key={t} className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name={modification ? undefined : "type"}
                  value={t}
                  checked={type === t}
                  disabled={Boolean(modification)}
                  onChange={maj("type")}
                  className="accent-primary size-4"
                />
                {t === "societe" ? "Société, association, fondation" : "Personne physique"}
              </label>
            ))}
          </fieldset>

          {type === "societe" ? (
            <div className="grid gap-4 md:grid-cols-2">
              {champTexte("raisonSociale", "Raison sociale", {
                obligatoire: true,
                autoComplete: "organization",
                max: 160,
              })}
              {champTexte("ide", "Numéro IDE", {
                aide: "Format CHE-123.456.789 ; le chiffre de contrôle est vérifié.",
                max: 20,
              })}
              <Champ
                id={`${prefixe}-formeJuridique`}
                libelle="Forme juridique"
                erreur={erreurs["formeJuridique"]}
              >
                <NativeSelect
                  id={`${prefixe}-formeJuridique`}
                  name="formeJuridique"
                  value={valeurs["formeJuridique"] ?? ""}
                  onChange={maj("formeJuridique")}
                  className="w-full"
                >
                  <NativeSelectOption value="">—</NativeSelectOption>
                  {Object.entries(LIBELLES_FORME_JURIDIQUE).map(([code, libelle]) => (
                    <NativeSelectOption key={code} value={code}>
                      {libelle}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </Champ>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {champTexte("prenom", "Prénom", {
                obligatoire: true,
                autoComplete: "given-name",
                max: 80,
              })}
              {champTexte("nomFamille", "Nom", {
                obligatoire: true,
                autoComplete: "family-name",
                max: 80,
              })}
              {champTexte("dateNaissance", "Date de naissance", {
                type: "date",
                aide: "Sert au contrôle des doublons.",
              })}
              <Champ id={`${prefixe}-sexe`} libelle="Sexe" erreur={erreurs["sexe"]}>
                <NativeSelect
                  id={`${prefixe}-sexe`}
                  name="sexe"
                  value={valeurs["sexe"] ?? ""}
                  onChange={maj("sexe")}
                  className="w-full"
                >
                  <NativeSelectOption value="">—</NativeSelectOption>
                  <NativeSelectOption value="femme">Femme</NativeSelectOption>
                  <NativeSelectOption value="homme">Homme</NativeSelectOption>
                  <NativeSelectOption value="autre">Autre</NativeSelectOption>
                </NativeSelect>
              </Champ>
            </div>
          )}

          <div className="grid gap-4 md:grid-cols-2">
            {champTexte("email", "E-mail", { type: "email", autoComplete: "email", max: 254 })}
            {champTexte("telephone", "Téléphone", { type: "tel", autoComplete: "tel", max: 30 })}
          </div>
          <div className="grid gap-4 md:grid-cols-[3fr_1fr]">
            {champTexte("adresseRue", "Rue", { autoComplete: "address-line1", max: 120 })}
            {champTexte("adresseNumero", "N°", { max: 10 })}
          </div>
          <div className="grid gap-4 md:grid-cols-[1fr_2fr_2fr]">
            {champTexte("npa", "NPA", { autoComplete: "postal-code", max: 10 })}
            {champTexte("localite", "Localité", { autoComplete: "address-level2", max: 80 })}
            <Champ id={`${prefixe}-canton`} libelle="Canton" erreur={erreurs["canton"]}>
              <NativeSelect
                id={`${prefixe}-canton`}
                name="canton"
                value={valeurs["canton"] ?? ""}
                onChange={maj("canton")}
                className="w-full"
              >
                <NativeSelectOption value="">—</NativeSelectOption>
                {CANTONS_PAR_LIBELLE.map((c) => (
                  <NativeSelectOption key={c.code} value={c.code}>
                    {c.libelle}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Champ>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            {champTexte("pays", "Pays (code à deux lettres)", { autoComplete: "country", max: 2 })}
            <Champ
              id={`${prefixe}-langue`}
              libelle="Langue de correspondance"
              erreur={erreurs["langue"]}
            >
              <NativeSelect
                id={`${prefixe}-langue`}
                name="langue"
                value={valeurs["langue"] ?? "fr"}
                onChange={maj("langue")}
                className="w-full"
              >
                {Object.entries(LIBELLES_LANGUE).map(([code, libelle]) => (
                  <NativeSelectOption key={code} value={code}>
                    {libelle}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Champ>
          </div>
          <Champ id={`${prefixe}-remarques`} libelle="Remarques" erreur={erreurs["remarques"]}>
            <Textarea
              id={`${prefixe}-remarques`}
              name="remarques"
              rows={3}
              maxLength={2000}
              value={valeurs["remarques"] ?? ""}
              onChange={maj("remarques")}
            />
          </Champ>
        </CardContent>
      </Card>

      <section
        aria-live="polite"
        aria-label="Fiches semblables"
        className={cn("space-y-3", doublonsAffiches.length === 0 && !verification && "sr-only")}
      >
        {verification && doublonsAffiches.length === 0 ? (
          <p className="text-muted-foreground flex items-center gap-2 text-sm">
            <Loader2 className="size-4 animate-spin" aria-hidden="true" /> Contrôle des doublons…
          </p>
        ) : null}
        {doublonsAffiches.length > 0 ? (
          <div
            className={cn(
              "rounded-xl border p-4",
              bloque ? "border-danger/50 bg-danger/5" : "border-amber-400/60 bg-amber-50",
            )}
          >
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <AlertTriangle className="size-4" aria-hidden="true" />
              {bloque ? "Cette fiche existe déjà" : "Fiches semblables"}
            </h2>
            <p className="mt-1 text-sm">
              {bloque
                ? "Un client porte déjà ce numéro IDE. Ouvrez sa fiche : la création est bloquée."
                : "Vérifiez qu'il ne s'agit pas du même client. Pour créer quand même, indiquez un motif ; il sera journalisé."}
            </p>
            <ul className="mt-3 space-y-2">
              {doublonsAffiches.map((d) => (
                <li
                  key={d.id}
                  className="flex flex-wrap items-center justify-between gap-2 text-sm"
                >
                  <span>
                    <span className="font-mono text-xs">{d.numeroGroupe}</span>{" "}
                    <strong>{d.nom}</strong>
                    <span className="text-muted-foreground">
                      {" "}
                      — {d.raisons.map((r) => LIBELLES_RAISON_DOUBLON[r]).join(", ")}
                    </span>
                    {d.bloquant ? (
                      <Badge variant="destructive" className="ml-2">
                        bloquant
                      </Badge>
                    ) : null}
                  </span>
                  <Link
                    href={`/clients/${d.id}`}
                    className={buttonVariants({ variant: "outline", size: "sm" })}
                  >
                    Ouvrir cette fiche
                  </Link>
                </li>
              ))}
            </ul>
            {motifRequis ? (
              <div className="mt-3 space-y-1.5">
                <Label htmlFor={`${prefixe}-motifDoublon`}>
                  Motif de la création malgré les fiches semblables *
                </Label>
                <Textarea
                  id={`${prefixe}-motifDoublon`}
                  name="motifDoublon"
                  required
                  rows={2}
                  maxLength={500}
                  value={valeurs["motifDoublon"] ?? ""}
                  onChange={maj("motifDoublon")}
                />
              </div>
            ) : null}
          </div>
        ) : null}
      </section>

      {modification ? null : (
        <>
          <Card>
            <CardHeader>
              <CardTitle>2. Services souhaités</CardTitle>
              <CardDescription>
                Cochez les entités concernées et les services demandés. Vous serez conseiller
                principal pour vos entités.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {erreurs["entites"] ? (
                <p role="alert" className="text-danger mb-3 text-xs">
                  {erreurs["entites"]}
                </p>
              ) : null}
              <div className="grid gap-4 md:grid-cols-3">
                {ORDRE_ENTITES.map((code) => {
                  const ui = ENTITES_UI[code];
                  const active = entites.includes(code);
                  return (
                    <fieldset
                      key={code}
                      className={cn(
                        "rounded-xl border border-l-4 p-4",
                        ui.couleurBordure,
                        active ? "bg-muted/30" : "",
                      )}
                    >
                      <legend className="sr-only">{ui.libelle}</legend>
                      <label className="flex items-center gap-2 text-sm font-semibold">
                        <input
                          type="checkbox"
                          name="entites"
                          value={code}
                          checked={active}
                          onChange={() => basculerEntite(code)}
                          className="accent-primary size-4"
                        />
                        {ui.libelle}
                        {entitesUtilisateur.includes(code) ? (
                          <span className="text-muted-foreground text-xs font-normal">
                            (votre entité)
                          </span>
                        ) : null}
                      </label>
                      <ul className="mt-3 space-y-1.5" aria-label={`Services ${ui.libelle}`}>
                        {SERVICES_PAR_ENTITE[code].map((s) => (
                          <li key={s.code}>
                            <label
                              className={cn(
                                "flex items-center gap-2 text-sm",
                                !active && "text-muted-foreground",
                              )}
                            >
                              <input
                                type="checkbox"
                                name={`services.${code}`}
                                value={s.code}
                                disabled={!active}
                                checked={(services[code] ?? []).includes(s.code)}
                                onChange={() => basculerService(code, s.code)}
                                className="accent-primary size-4"
                              />
                              {s.libelle}
                            </label>
                          </li>
                        ))}
                      </ul>
                    </fieldset>
                  );
                })}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>3. Consentement</CardTitle>
              <CardDescription>
                Le texte en vigueur sera imprimé et signé sur papier ; son statut « à signer »
                apparaît sur la fiche jusqu&apos;à l&apos;enregistrement de la signature.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {texteConsentement ? (
                <p className="text-sm">
                  Texte : <strong>{texteConsentement.titre}</strong>, version{" "}
                  {texteConsentement.version}.
                </p>
              ) : (
                <p role="alert" className="text-danger text-sm">
                  Aucun texte de consentement actif : contactez un administrateur.
                </p>
              )}
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  name="consentement"
                  checked={consentement}
                  onChange={(e) => setConsentement(e.target.checked)}
                  required
                  className="accent-primary mt-0.5 size-4"
                  aria-describedby={
                    erreurs["consentement"] ? `${prefixe}-consentement-erreur` : undefined
                  }
                />
                <span>
                  Le client a été informé du traitement de ses données au sein du groupe et accepte
                  de signer le consentement. *
                </span>
              </label>
              {erreurs["consentement"] ? (
                <p
                  id={`${prefixe}-consentement-erreur`}
                  role="alert"
                  className="text-danger text-xs"
                >
                  {erreurs["consentement"]}
                </p>
              ) : null}
            </CardContent>
          </Card>
        </>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={enCours || bloque || (!modification && !texteConsentement)}>
          {enCours ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
          {modification ? "Enregistrer" : "Ouvrir le client"}
        </Button>
        <Link
          href={modification ? `/clients/${modification.clientId}` : "/clients"}
          className={buttonVariants({ variant: "ghost" })}
        >
          Annuler
        </Link>
        {bloque ? (
          <p className="text-danger text-sm">Création bloquée : cette fiche existe déjà.</p>
        ) : null}
      </div>
    </form>
  );
}
