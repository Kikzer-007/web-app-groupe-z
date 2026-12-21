import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import type { ClientType, EntiteCode } from "@/generated/prisma/enums";
import { ENTITES_UI } from "@/lib/auth/libelles";
import { nomCollaborateur } from "@/lib/format";

export type ValeursProspect = {
  prospectId?: string;
  type: ClientType;
  prenom?: string | null;
  nomFamille?: string | null;
  raisonSociale?: string | null;
  contact?: string | null;
  email?: string | null;
  telephone?: string | null;
  localite?: string | null;
  entite?: EntiteCode;
  origineId?: string | null;
  recommandePar?: string | null;
  responsableId?: string;
  prochaineAction?: string | null;
  prochaineActionLe?: Date | null;
  notes?: string | null;
};

const iso = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : "");

/**
 * Fiche d'un prospect (FMS lot 5, étape 5.3) : données minimales (principe 5),
 * sans numéro de groupe ni consentement. Sert à la création et à la
 * modification ; sans JavaScript : personne et société ont chacun leurs
 * champs, le serveur garde ceux du type choisi.
 */
export function FormulaireProspect({
  action,
  retour,
  valeurs,
  entites,
  origines,
  responsables,
  libelle,
}: {
  action: (formData: FormData) => Promise<void>;
  retour: string;
  valeurs: ValeursProspect;
  entites: readonly EntiteCode[];
  origines: readonly { id: string; libelle: string }[];
  responsables: readonly { id: string; prenom: string; nom: string }[];
  libelle: string;
}) {
  const id = (c: string) => `prospect-${c}`;
  return (
    <form action={action} className="space-y-4" aria-label={libelle}>
      <input type="hidden" name="retour" value={retour} />
      {valeurs.prospectId ? (
        <input type="hidden" name="prospectId" value={valeurs.prospectId} />
      ) : null}
      <fieldset className="flex flex-wrap gap-4">
        <legend className="mb-1 text-sm font-medium">Type</legend>
        {(["societe", "personne"] as const).map((t) => (
          <label key={t} className="flex items-center gap-2 text-sm">
            <input type="radio" name="type" value={t} defaultChecked={valeurs.type === t} />
            {t === "societe" ? "Société" : "Personne"}
          </label>
        ))}
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor={id("raison")}>Raison sociale (société)</Label>
          <Input
            id={id("raison")}
            name="raisonSociale"
            maxLength={200}
            defaultValue={valeurs.raisonSociale ?? ""}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={id("contact")}>Personne de contact (société)</Label>
          <Input
            id={id("contact")}
            name="contact"
            maxLength={200}
            defaultValue={valeurs.contact ?? ""}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={id("prenom")}>Prénom (personne)</Label>
          <Input
            id={id("prenom")}
            name="prenom"
            maxLength={100}
            defaultValue={valeurs.prenom ?? ""}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={id("nom")}>Nom (personne)</Label>
          <Input
            id={id("nom")}
            name="nomFamille"
            maxLength={100}
            defaultValue={valeurs.nomFamille ?? ""}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={id("email")}>E-mail</Label>
          <Input
            id={id("email")}
            name="email"
            type="email"
            maxLength={200}
            defaultValue={valeurs.email ?? ""}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={id("telephone")}>Téléphone</Label>
          <Input
            id={id("telephone")}
            name="telephone"
            type="tel"
            maxLength={40}
            defaultValue={valeurs.telephone ?? ""}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={id("localite")}>Localité</Label>
          <Input
            id={id("localite")}
            name="localite"
            maxLength={100}
            defaultValue={valeurs.localite ?? ""}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={id("entite")}>Entité intéressée</Label>
          <NativeSelect
            id={id("entite")}
            name="entite"
            defaultValue={valeurs.entite ?? entites[0]}
            className="w-full"
            required
          >
            {entites.map((e) => (
              <NativeSelectOption key={e} value={e}>
                {ENTITES_UI[e].libelle}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={id("origine")}>Origine</Label>
          <NativeSelect
            id={id("origine")}
            name="origineId"
            defaultValue={valeurs.origineId ?? ""}
            className="w-full"
            required
          >
            <NativeSelectOption value="">Choisir…</NativeSelectOption>
            {origines.map((o) => (
              <NativeSelectOption key={o.id} value={o.id}>
                {o.libelle}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={id("recommande")}>Recommandé par</Label>
          <Input
            id={id("recommande")}
            name="recommandePar"
            maxLength={200}
            defaultValue={valeurs.recommandePar ?? ""}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={id("responsable")}>Responsable</Label>
          <NativeSelect
            id={id("responsable")}
            name="responsableId"
            defaultValue={valeurs.responsableId ?? ""}
            className="w-full"
          >
            {valeurs.responsableId ? null : <NativeSelectOption value="">Moi</NativeSelectOption>}
            {responsables.map((r) => (
              <NativeSelectOption key={r.id} value={r.id}>
                {nomCollaborateur(r)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={id("action")}>Prochaine action</Label>
          <Input
            id={id("action")}
            name="prochaineAction"
            maxLength={200}
            placeholder="Rappeler, envoyer une documentation…"
            defaultValue={valeurs.prochaineAction ?? ""}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={id("action-le")}>Pour le</Label>
          <Input
            id={id("action-le")}
            name="prochaineActionLe"
            type="date"
            defaultValue={iso(valeurs.prochaineActionLe)}
          />
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor={id("notes")}>Notes</Label>
          <Textarea
            id={id("notes")}
            name="notes"
            rows={3}
            maxLength={4000}
            defaultValue={valeurs.notes ?? ""}
            aria-describedby={id("notes-aide")}
          />
          <p id={id("notes-aide")} className="text-muted-foreground text-xs">
            Le nécessaire seulement : un prospect n&apos;a pas signé de consentement.
          </p>
        </div>
      </div>
      <Button type="submit">{valeurs.prospectId ? "Enregistrer" : "Créer le prospect"}</Button>
    </form>
  );
}
