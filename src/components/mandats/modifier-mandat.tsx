import { Pencil } from "lucide-react";
import { enregistrerApercu } from "@/app/(app)/mandats/[id]/actions";
import { ChampsTva } from "@/components/mandats/champs-tva";
import { FENETRE_MODIFIER_MANDAT } from "@/components/mandats/fenetres-mandat";
import { Fenetre, type Declencheur } from "@/components/ui/fenetre";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import {
  LIBELLES_ASSURANCES,
  LIBELLES_MODE_FACTURATION,
  LIBELLES_PERIODICITE,
  MOIS,
} from "@/lib/mandats/regles";
import type { FicheMandat } from "@/lib/mandats/service";

function Champ({
  id,
  libelle,
  children,
  aide,
}: {
  id: string;
  libelle: string;
  children: React.ReactNode;
  aide?: string;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{libelle}</Label>
      {children}
      {aide ? <p className="text-muted-foreground text-xs">{aide}</p> : null}
    </div>
  );
}

function Choix({
  id,
  valeur,
  libelles,
  vide,
}: {
  id: string;
  valeur: string | null;
  libelles: Readonly<Record<string, string>>;
  vide?: string;
}) {
  return (
    <NativeSelect id={id} name={id} defaultValue={valeur ?? ""} className="w-full">
      {vide !== undefined ? <NativeSelectOption value="">{vide}</NativeSelectOption> : null}
      {Object.entries(libelles).map(([code, libelle]) => (
        <NativeSelectOption key={code} value={code}>
          {libelle}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
}

function Section({ titre, children }: { titre: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h3 className="text-sm font-semibold">{titre}</h3>
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </section>
  );
}

/**
 * Modification des informations du mandat (refonte UX, MAN-26) : la fiche
 * montre un résumé en lecture ; ce bouton ouvre le formulaire complet dans une
 * fenêtre, par sections (facturation, TVA, logiciels, assurances).
 */
export function ModifierMandat({
  mandat,
  ouvrirAuChargement,
  declencheur = {
    libelle: "Modifier",
    icone: <Pencil aria-hidden="true" />,
    variante: "outline",
    taille: "sm",
  },
}: {
  mandat: FicheMandat;
  ouvrirAuChargement?: boolean;
  declencheur?: Declencheur;
}) {
  return (
    <Fenetre
      // LienModifierMandat (« Compléter ») ouvre cette fenêtre par cet identifiant.
      id={FENETRE_MODIFIER_MANDAT}
      declencheur={declencheur}
      titre="Modifier le mandat"
      description={`Mandat ${mandat.numero} · ${mandat.client.nom}`}
      action={enregistrerApercu}
      cache={<input type="hidden" name="mandatId" value={mandat.id} />}
      libelleValider="Enregistrer"
      libelleEnCours="Enregistrement…"
      ouvrirAuChargement={ouvrirAuChargement}
      large
    >
      <div className="space-y-6">
        <Section titre="Facturation et comptabilité">
          <Champ id="modeFacturation" libelle="Mode de facturation">
            <Choix
              id="modeFacturation"
              valeur={mandat.modeFacturation}
              libelles={LIBELLES_MODE_FACTURATION}
              vide="Non renseigné"
            />
          </Champ>
          <Champ id="exerciceMoisDebut" libelle="Début de l'exercice">
            <NativeSelect
              id="exerciceMoisDebut"
              name="exerciceMoisDebut"
              defaultValue={String(mandat.exerciceMoisDebut)}
              className="w-full"
            >
              {MOIS.map((m, i) => (
                <NativeSelectOption key={m} value={String(i + 1)}>
                  {m}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Champ>
          <Champ id="frequenceComptable" libelle="Fréquence comptable">
            <Choix
              id="frequenceComptable"
              valeur={mandat.frequenceComptable}
              libelles={LIBELLES_PERIODICITE}
              vide="Non renseignée"
            />
          </Champ>
        </Section>

        <ChampsTva
          valeurs={{
            tvaAssujetti: mandat.tvaAssujetti,
            tvaMethode: mandat.tvaMethode,
            tvaContrePrestations: mandat.tvaContrePrestations,
            tvaPeriodicite: mandat.tvaPeriodicite,
          }}
        />

        <Section titre="Logiciels">
          <Champ id="logicielClient" libelle="Logiciel du client">
            <Input
              id="logicielClient"
              name="logicielClient"
              defaultValue={mandat.logicielClient ?? ""}
              maxLength={120}
              placeholder="ex. Bexio"
            />
          </Champ>
          <Champ id="logicielTenue" libelle="Logiciel de tenue (chez nous)">
            <Input
              id="logicielTenue"
              name="logicielTenue"
              defaultValue={mandat.logicielTenue ?? ""}
              maxLength={120}
              placeholder="ex. Abacus"
            />
          </Champ>
          <div className="sm:col-span-2">
            <Champ id="logicielsRemarque" libelle="Remarque sur les logiciels">
              <Input
                id="logicielsRemarque"
                name="logicielsRemarque"
                defaultValue={mandat.logicielsRemarque ?? ""}
                maxLength={500}
              />
            </Champ>
          </div>
        </Section>

        <Section titre="Assurances et remarques">
          <Champ id="assurances" libelle="Assurances">
            <Choix id="assurances" valeur={mandat.assurances} libelles={LIBELLES_ASSURANCES} />
          </Champ>
          <div className="sm:col-span-2">
            <Champ id="remarques" libelle="Remarques">
              <Textarea
                id="remarques"
                name="remarques"
                defaultValue={mandat.remarques ?? ""}
                maxLength={2000}
                rows={3}
              />
            </Champ>
          </div>
        </Section>
      </div>
    </Fenetre>
  );
}
