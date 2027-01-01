import { Plus } from "lucide-react";
import type { EntiteCode } from "@/generated/prisma/enums";
import type { Declencheur } from "@/components/ui/fenetre";
import { FenetreGuidee } from "@/components/ui/fenetre-guidee";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { ENTITES_UI } from "@/lib/auth/libelles";
import { LIBELLES_PRIORITE, PRIORITES } from "@/lib/taches/regles";
import { ChampEcheance } from "./champ-echeance";

export type Collaborateur = { id: string; prenom: string; nom: string };
export type ClientPropose = { numeroGroupe: string; nom: string };

/**
 * Création d'une tâche dans une fenêtre guidée (refonte UX) : « Que faut-il
 * faire ? » (titre, client) puis « Pour qui et pour quand ? » (responsable,
 * échéance), le reste sous « Plus d'options ». Depuis une fiche, `clientId`
 * est fixé ; sinon le client se choisit par son nom dans une liste (ou par
 * son numéro groupe). L'entité ne peut être qu'une des entités de
 * l'utilisateur (vide : groupe) ; par défaut la sienne s'il n'en a qu'une.
 * « Créer une suite » (TAC-02) transmet aussi le mandat de la tâche d'origine.
 */
export function FormulaireTache({
  action,
  retour,
  clientId,
  clientLibelle,
  mandatId,
  mandatLibelle,
  clients = [],
  entites,
  entiteParDefaut,
  collaborateurs,
  responsableParDefaut,
  prefixe = "tache",
  titre = "Nouvelle tâche",
  declencheur,
  ouvrirAuChargement,
}: {
  action: (formData: FormData) => Promise<void>;
  retour: string;
  clientId?: string;
  /** « Nom (Z-000123) » du client fixé, affiché dans la fenêtre. */
  clientLibelle?: string;
  /** Mandat de la tâche d'origine (« Créer une suite ») : la suite y reste rattachée. */
  mandatId?: string;
  /** Numéro du mandat fixé (M-000123), affiché dans la fenêtre. */
  mandatLibelle?: string;
  /** Clients proposés à la saisie (les miens, les derniers consultés). */
  clients?: readonly ClientPropose[];
  entites: readonly EntiteCode[];
  /** Vide : la seule entité de l'utilisateur, sinon le groupe. */
  entiteParDefaut?: EntiteCode | "";
  collaborateurs: readonly Collaborateur[];
  responsableParDefaut: string;
  prefixe?: string;
  titre?: string;
  declencheur?: Declencheur;
  ouvrirAuChargement?: boolean;
}) {
  const id = (champ: string) => `${prefixe}-${champ}`;
  const entite = entiteParDefaut ?? (entites.length === 1 ? entites[0] : "");

  const etapeQuoi = (
    <>
      <div className="space-y-1.5">
        <Label htmlFor={id("titre")}>Titre de la tâche</Label>
        <Input
          id={id("titre")}
          name="titre"
          required
          maxLength={200}
          placeholder="ex. Relancer le client pour les relevés bancaires"
        />
      </div>
      {clientId ? (
        <p className="text-sm">
          <span className="text-muted-foreground">Client : </span>
          {clientLibelle ?? "le client de la fiche"}
          {mandatId ? (
            <>
              <span className="text-muted-foreground"> · Mandat : </span>
              {mandatLibelle ?? "celui de la tâche"}
            </>
          ) : null}
        </p>
      ) : (
        <div className="space-y-1.5">
          <Label htmlFor={id("client")}>Client (facultatif)</Label>
          <Input
            id={id("client")}
            name="clientNumero"
            list={id("clients")}
            autoComplete="off"
            placeholder="Nom ou numéro groupe du client"
            pattern="(.*\()?\s*([Zz]-?)?[0-9]{1,6}\s*\)?\s*"
            title="Choisissez un client dans la liste, ou saisissez son numéro groupe (ex. Z-000123)."
            aria-describedby={id("client-aide")}
          />
          <datalist id={id("clients")}>
            {clients.map((c) => (
              <option key={c.numeroGroupe} value={`${c.nom} (${c.numeroGroupe})`} />
            ))}
          </datalist>
          <p id={id("client-aide")} className="text-muted-foreground text-xs">
            Tapez le nom pour choisir parmi vos clients et les derniers consultés, ou le numéro
            groupe (ex. Z-000123). Vide : tâche interne.
          </p>
        </div>
      )}
    </>
  );

  const etapeQui = (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor={id("responsable")}>Responsable</Label>
          <NativeSelect
            id={id("responsable")}
            name="responsableId"
            className="w-full"
            defaultValue={responsableParDefaut}
          >
            {collaborateurs.map((c) => (
              <NativeSelectOption key={c.id} value={c.id}>
                {c.prenom} {c.nom}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <ChampEcheance id={id("echeance")} />
      </div>
      <details className="group rounded-xl border px-4 py-3">
        <summary className="cursor-pointer text-sm font-medium select-none">
          Plus d&apos;options
          <span className="text-muted-foreground font-normal">
            {" "}
            (priorité, entité, durée, description)
          </span>
        </summary>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor={id("priorite")}>Priorité</Label>
            <NativeSelect
              id={id("priorite")}
              name="priorite"
              className="w-full"
              defaultValue="normale"
            >
              {PRIORITES.map((p) => (
                <NativeSelectOption key={p} value={p}>
                  {LIBELLES_PRIORITE[p]}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={id("entite")}>Entité</Label>
            <NativeSelect id={id("entite")} name="entite" className="w-full" defaultValue={entite}>
              <NativeSelectOption value="">Groupe (toutes les entités)</NativeSelectOption>
              {entites.map((e) => (
                <NativeSelectOption key={e} value={e}>
                  {ENTITES_UI[e].libelle}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={id("duree")}>Durée prévue (heures)</Label>
            <Input
              id={id("duree")}
              name="dureePrevue"
              inputMode="decimal"
              placeholder="ex. 1,5"
              pattern="\s*[0-9]+([.,:][0-9]+)?\s*(h|min)?\s*([0-9]+\s*(min)?)?\s*"
              title="Une durée en heures, au quart d'heure : 0,25, 1,5 ou 1:30."
              aria-describedby={id("duree-aide")}
            />
            <p id={id("duree-aide")} className="text-muted-foreground text-xs">
              Au quart d&apos;heure : 0,25, 1,5 ou 1:30.
            </p>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor={id("description")}>Description</Label>
            <Textarea id={id("description")} name="description" rows={3} maxLength={5000} />
          </div>
        </div>
      </details>
    </>
  );

  return (
    <FenetreGuidee
      declencheur={declencheur ?? { libelle: "Nouvelle tâche", icone: <Plus aria-hidden="true" /> }}
      titre={titre}
      couleur="var(--module-taches)"
      ouvrirAuChargement={ouvrirAuChargement}
      action={action}
      cache={
        <>
          <input type="hidden" name="retour" value={retour} />
          {clientId ? <input type="hidden" name="clientId" value={clientId} /> : null}
          {mandatId ? <input type="hidden" name="mandatId" value={mandatId} /> : null}
        </>
      }
      libelleValider="Créer la tâche"
      libelleEnCours="Création…"
      etapes={[
        { titre: "Que faut-il faire ?", contenu: etapeQuoi },
        {
          titre: "Pour qui et pour quand ?",
          explication: "Le responsable la retrouve dans ses tâches. L'échéance est facultative.",
          contenu: etapeQui,
        },
      ]}
    />
  );
}
