import type { ComponentProps } from "react";
import {
  ExternalLink,
  KeyRound,
  MessageSquareText,
  ShieldCheck,
  Trash,
  UserRound,
} from "lucide-react";
import type { EntiteCode, TypeAffiliation } from "@/generated/prisma/enums";
import { BoutonCopier } from "@/components/acces/bouton-copier";
import { BoutonConfirme, LigneRepliable } from "@/components/dossier/ligne-repliable";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { CATEGORIES_ACCES, LIBELLES_CATEGORIE_ACCES } from "@/lib/acces/regles";
import type { AccesCharge } from "@/lib/acces/service";
import { ENTITES_UI } from "@/lib/auth/libelles";
import { LIBELLES_TYPE_AFFILIATION, SIGLES_TYPE_AFFILIATION } from "@/lib/dossier/regles";
import { cn } from "@/lib/utils";

type Action = (formData: FormData) => Promise<void>;
type AffiliationOption = { id: string; type: TypeAffiliation; assureur: string };

/**
 * Liste compacte des accès en ligne (fiche client ou accès du groupe). Une
 * ligne par accès : catégorie, libellé, identifiant à copier, ↗ site et 🔑
 * fiche Bitwarden. Aucun mot de passe n'est affiché ni stocké.
 */
export function ListeAcces({
  acces,
  clientId,
  gerables,
  entitesChoix,
  affiliations = [],
  actions,
}: {
  acces: readonly AccesCharge[];
  /** Absent : accès du groupe. */
  clientId?: string;
  /**
   * Fiche client : entités dont l'utilisateur gère les accès (vide : lecture
   * seule). Accès du groupe : `true` avec `acces.interne`.
   */
  gerables: readonly EntiteCode[] | boolean;
  /** Entités proposées dans le formulaire. */
  entitesChoix: readonly EntiteCode[];
  affiliations?: readonly AffiliationOption[];
  actions: { enregistrer: Action; supprimer: Action };
}) {
  const entitesFormulaire = Array.isArray(gerables) ? gerables : entitesChoix;
  const peutAjouter = Array.isArray(gerables) ? gerables.length > 0 : gerables === true;
  const peutModifier = (a: AccesCharge) =>
    Array.isArray(gerables) ? a.entite !== null && gerables.includes(a.entite.code) : gerables;
  return (
    <section aria-labelledby="titre-acces" className="border-border rounded-xl border">
      <div className="border-border flex items-center gap-2 border-b px-3 py-2">
        <h2 id="titre-acces" className="text-sm font-semibold">
          {clientId ? "Accès en ligne du client" : "Accès du groupe"}
        </h2>
        <span
          className="text-muted-foreground ml-auto inline-flex items-center gap-1 text-xs"
          title="Les mots de passe restent dans Bitwarden"
        >
          <ShieldCheck className="size-3.5 text-emerald-600" aria-hidden="true" />
          Mots de passe dans Bitwarden
        </span>
      </div>
      <div className="px-3 py-2">
        {acces.length === 0 ? (
          <p className="text-muted-foreground py-1 text-sm">Aucun accès enregistré.</p>
        ) : (
          <ul className="divide-border -my-1 divide-y" aria-label="Accès">
            {acces.map((a) => (
              <li key={a.id}>
                <LigneRepliable
                  className="py-1.5"
                  libelleModifier={`Modifier ${a.libelle}`}
                  contenu={<ResumeAcces acces={a} afficherEntite={entitesChoix.length > 1} />}
                  actions={
                    <>
                      {a.identifiant ? (
                        <BoutonCopier
                          texte={a.identifiant}
                          libelle={`Copier l'identifiant de ${a.libelle}`}
                        />
                      ) : null}
                      {a.urlSite ? (
                        <LienPicto
                          href={a.urlSite}
                          libelle={`Ouvrir le site de ${a.libelle} (nouvel onglet)`}
                          icone="site"
                        />
                      ) : null}
                      {a.urlCoffre ? (
                        <LienPicto
                          href={a.urlCoffre}
                          libelle={`Mot de passe de ${a.libelle} dans Bitwarden (nouvel onglet)`}
                          icone="coffre"
                        />
                      ) : null}
                      {peutModifier(a) ? (
                        <form action={actions.supprimer}>
                          {clientId ? (
                            <input type="hidden" name="clientId" value={clientId} />
                          ) : null}
                          <input type="hidden" name="id" value={a.id} />
                          <BoutonConfirme
                            libelle={`Supprimer ${a.libelle}`}
                            question={`Supprimer l'accès « ${a.libelle} » ? (La fiche Bitwarden n'est pas touchée.)`}
                          >
                            <Trash aria-hidden="true" />
                          </BoutonConfirme>
                        </form>
                      ) : null}
                    </>
                  }
                  edition={
                    peutModifier(a) ? (
                      <FormulaireAcces
                        acces={a}
                        clientId={clientId}
                        entites={entitesFormulaire}
                        affiliations={affiliations}
                        action={actions.enregistrer}
                      />
                    ) : undefined
                  }
                />
              </li>
            ))}
          </ul>
        )}
        {peutAjouter ? (
          <LigneRepliable
            className="border-border mt-1 border-t pt-1.5"
            icone="plus"
            libelleModifier="Ajouter un accès"
            contenu={<span className="text-muted-foreground text-xs">Ajouter un accès</span>}
            edition={
              <FormulaireAcces
                clientId={clientId}
                entites={entitesFormulaire}
                affiliations={affiliations}
                action={actions.enregistrer}
              />
            }
          />
        ) : clientId ? (
          <p className="text-muted-foreground border-border mt-1 border-t pt-1.5 text-xs">
            Seul le responsable du mandat ou la direction peut ajouter un accès.
          </p>
        ) : null}
      </div>
    </section>
  );
}

function ResumeAcces({
  acces: a,
  afficherEntite,
}: {
  acces: AccesCharge;
  afficherEntite: boolean;
}) {
  const entite = a.entite ? ENTITES_UI[a.entite.code] : null;
  return (
    <div className="flex min-w-0 items-center gap-2 text-sm">
      <span
        className="bg-muted w-24 shrink-0 truncate rounded px-1.5 py-0.5 text-center text-[0.7rem] font-medium"
        title={LIBELLES_CATEGORIE_ACCES[a.categorie]}
      >
        {LIBELLES_CATEGORIE_ACCES[a.categorie]}
      </span>
      <span className="min-w-0 flex-1 truncate">
        <span className="font-medium">{a.libelle}</span>
        {a.identifiant ? (
          <span className="text-muted-foreground">
            {" "}
            · <UserRound className="inline size-3 align-[-1px]" aria-label="Identifiant" />{" "}
            <span className="font-mono text-xs">{a.identifiant}</span>
          </span>
        ) : null}
        {a.affiliation ? (
          <abbr
            title={`Lié à : ${LIBELLES_TYPE_AFFILIATION[a.affiliation.type]} (${a.affiliation.assureur})`}
            className="bg-muted ml-1.5 rounded px-1 py-0.5 text-[0.65rem] font-semibold no-underline"
          >
            {SIGLES_TYPE_AFFILIATION[a.affiliation.type]}
          </abbr>
        ) : null}
      </span>
      {a.remarque ? (
        <span title={a.remarque} className="text-muted-foreground shrink-0">
          <MessageSquareText className="size-3.5" aria-hidden="true" />
          <span className="sr-only">Remarque : {a.remarque}</span>
        </span>
      ) : null}
      {afficherEntite && entite ? (
        <span
          className={cn(
            "shrink-0 rounded-full border px-1.5 text-[0.65rem]",
            entite.couleurBordure,
            entite.couleurTexte,
          )}
        >
          {entite.libelle}
        </span>
      ) : null}
    </div>
  );
}

export function LienPicto({
  href,
  libelle,
  icone,
}: {
  href: string;
  libelle: string;
  icone: "site" | "coffre";
}) {
  const Icone = icone === "site" ? ExternalLink : KeyRound;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={libelle}
      title={libelle}
      className={cn(
        "hover:bg-muted inline-flex size-6 items-center justify-center rounded",
        icone === "site" ? "text-action" : "text-amber-600",
      )}
    >
      <Icone className="size-3.5" aria-hidden="true" />
    </a>
  );
}

function FormulaireAcces({
  acces,
  clientId,
  entites,
  affiliations,
  action,
}: {
  acces?: AccesCharge;
  clientId?: string | undefined;
  entites: readonly EntiteCode[];
  affiliations: readonly AffiliationOption[];
  action: Action;
}) {
  const p = acces ? `acces-${acces.id}` : "acces-nouveau";
  const champ = (
    nom: string,
    libelle: string,
    valeur: string | null | undefined,
    extra: ComponentProps<"input"> = {},
    large = false,
  ) => (
    <div className={cn("space-y-1", large && "sm:col-span-2")}>
      <Label htmlFor={`${p}-${nom}`} className="text-xs">
        {libelle}
      </Label>
      <Input id={`${p}-${nom}`} name={nom} defaultValue={valeur ?? ""} {...extra} />
    </div>
  );
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-3" aria-label="Accès en ligne">
      {clientId ? <input type="hidden" name="clientId" value={clientId} /> : null}
      {acces ? <input type="hidden" name="id" value={acces.id} /> : null}
      <div className="space-y-1">
        <Label htmlFor={`${p}-categorie`} className="text-xs">
          Catégorie
        </Label>
        <NativeSelect
          id={`${p}-categorie`}
          name="categorie"
          defaultValue={acces?.categorie ?? ""}
          required
          className="w-full"
        >
          <NativeSelectOption value="" disabled>
            Choisir
          </NativeSelectOption>
          {CATEGORIES_ACCES.map((c) => (
            <NativeSelectOption key={c} value={c}>
              {LIBELLES_CATEGORIE_ACCES[c]}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      {champ(
        "libelle",
        "Libellé",
        acces?.libelle,
        {
          required: true,
          maxLength: 120,
          placeholder: "Portail LAA, Connect AVS, e-banking…",
        },
        true,
      )}
      {champ("identifiant", "Identifiant de connexion", acces?.identifiant, {
        maxLength: 200,
        autoComplete: "off",
      })}
      {champ(
        "urlSite",
        "Site (lien)",
        acces?.urlSite,
        {
          inputMode: "url",
          maxLength: 500,
          placeholder: "https://…",
        },
        true,
      )}
      {champ(
        "urlCoffre",
        "Fiche Bitwarden (lien)",
        acces?.urlCoffre,
        {
          inputMode: "url",
          maxLength: 500,
          placeholder: "https://vault.bitwarden.eu/#/vault?itemId=…",
        },
        true,
      )}
      <div className="space-y-1">
        <Label htmlFor={`${p}-entite`} className="text-xs">
          Entité
        </Label>
        <NativeSelect
          id={`${p}-entite`}
          name="entite"
          defaultValue={acces?.entite?.code ?? (clientId && entites.length === 1 ? entites[0] : "")}
          required={Boolean(clientId)}
          className="w-full"
        >
          <NativeSelectOption value="">
            {clientId ? "Choisir" : "Tout le groupe"}
          </NativeSelectOption>
          {entites.map((e) => (
            <NativeSelectOption key={e} value={e}>
              {ENTITES_UI[e].libelle}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      {clientId && affiliations.length > 0 ? (
        <div className="space-y-1">
          <Label htmlFor={`${p}-affiliation`} className="text-xs">
            Assurance liée
          </Label>
          <NativeSelect
            id={`${p}-affiliation`}
            name="affiliationId"
            defaultValue={acces?.affiliation?.id ?? ""}
            className="w-full"
          >
            <NativeSelectOption value="">Aucune</NativeSelectOption>
            {affiliations.map((af) => (
              <NativeSelectOption key={af.id} value={af.id}>
                {SIGLES_TYPE_AFFILIATION[af.type]} · {af.assureur}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
      ) : null}
      {champ(
        "remarque",
        "Remarque (jamais de mot de passe)",
        acces?.remarque,
        {
          maxLength: 500,
        },
        !(clientId && affiliations.length > 0),
      )}
      <div className="flex items-end justify-end sm:col-span-3">
        <Button type="submit" size="sm">
          Enregistrer
        </Button>
      </div>
    </form>
  );
}
