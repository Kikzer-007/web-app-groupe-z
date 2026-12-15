import type { Metadata } from "next";
import { FilAdministration, lireRetours, Retours } from "@/components/administration/retours";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import type { EntiteCode } from "@/generated/prisma/enums";
import { ENTITES_UI, ORDRE_ENTITES } from "@/lib/auth/libelles";
import { exiger } from "@/lib/authz";
import { formaterChf, LIBELLES_UNITE } from "@/lib/referentiels/schemas";
import { enregistrerEquipe, enregistrerNiveau, enregistrerPrestation } from "./actions";

export const metadata: Metadata = { title: "Référentiels" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

type Equipe = {
  id: string;
  libelle: string;
  actif: boolean;
  responsableId: string | null;
  entite: { code: EntiteCode };
};
type Prestation = {
  id: string;
  code: string;
  libelle: string;
  unite: "heure" | "forfait";
  tarifHoraireVente: { toString(): string } | null;
  ordre: number;
  actif: boolean;
  entite: { code: EntiteCode };
};
type Niveau = { id: string; code: string; libelle: string; rang: number; actif: boolean };
type Personne = { id: string; prenom: string; nom: string };

function Etat({ actif }: { actif: boolean }) {
  return actif ? (
    <Badge variant="secondary">Actif</Badge>
  ) : (
    <Badge variant="destructive">Désactivé</Badge>
  );
}

function ChoixEntite({ id, valeur }: { id: string; valeur?: EntiteCode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>Entité</Label>
      <NativeSelect id={id} name="entite" defaultValue={valeur ?? "fiduciaire"} className="w-full">
        {ORDRE_ENTITES.map((e) => (
          <NativeSelectOption key={e} value={e}>
            {ENTITES_UI[e].libelle}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </div>
  );
}

function CaseActif({ id, valeur }: { id: string; valeur: boolean }) {
  return (
    <div className="flex items-center gap-2 self-end pb-2">
      <Checkbox id={id} name="actif" defaultChecked={valeur} />
      <Label htmlFor={id}>Actif</Label>
    </div>
  );
}

function FormEquipe({ equipe, personnes }: { equipe?: Equipe; personnes: Personne[] }) {
  const p = equipe ? `equipe-${equipe.id}` : "equipe-nouvelle";
  return (
    <form action={enregistrerEquipe} className="grid items-start gap-3 sm:grid-cols-4">
      {equipe ? <input type="hidden" name="id" value={equipe.id} /> : null}
      <ChoixEntite id={`${p}-entite`} valeur={equipe?.entite.code} />
      <div className="space-y-1.5">
        <Label htmlFor={`${p}-libelle`}>Libellé</Label>
        <Input
          id={`${p}-libelle`}
          name="libelle"
          defaultValue={equipe?.libelle}
          required
          minLength={2}
          maxLength={120}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${p}-responsable`}>Responsable</Label>
        <NativeSelect
          id={`${p}-responsable`}
          name="responsableId"
          defaultValue={equipe?.responsableId ?? ""}
          className="w-full"
        >
          <NativeSelectOption value="">Aucun</NativeSelectOption>
          {personnes.map((u) => (
            <NativeSelectOption key={u.id} value={u.id}>
              {u.nom} {u.prenom}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <CaseActif id={`${p}-actif`} valeur={equipe?.actif ?? true} />
      <div className="sm:col-span-4">
        <Button type="submit" size="sm">
          {equipe ? "Enregistrer l'équipe" : "Ajouter l'équipe"}
        </Button>
      </div>
    </form>
  );
}

function FormPrestation({ prestation }: { prestation?: Prestation }) {
  const p = prestation ? `prestation-${prestation.id}` : "prestation-nouvelle";
  return (
    <form action={enregistrerPrestation} className="grid items-start gap-3 sm:grid-cols-4">
      {prestation ? <input type="hidden" name="id" value={prestation.id} /> : null}
      <div className="space-y-1.5">
        <Label htmlFor={`${p}-code`}>Code</Label>
        <Input
          id={`${p}-code`}
          name="code"
          defaultValue={prestation?.code}
          readOnly={Boolean(prestation)}
          required
          pattern="[a-z][a-z0-9_]{1,39}"
          aria-describedby={`${p}-code-aide`}
        />
        <p id={`${p}-code-aide`} className="text-muted-foreground text-xs">
          {prestation ? "Ne change plus." : "Minuscules et « _ » ; ne change plus."}
        </p>
      </div>
      <div className="space-y-1.5 sm:col-span-2">
        <Label htmlFor={`${p}-libelle`}>Libellé</Label>
        <Input
          id={`${p}-libelle`}
          name="libelle"
          defaultValue={prestation?.libelle}
          required
          minLength={2}
          maxLength={120}
        />
      </div>
      <ChoixEntite id={`${p}-entite`} valeur={prestation?.entite.code} />
      <div className="space-y-1.5">
        <Label htmlFor={`${p}-unite`}>Unité</Label>
        <NativeSelect
          id={`${p}-unite`}
          name="unite"
          defaultValue={prestation?.unite ?? "heure"}
          className="w-full"
        >
          {Object.entries(LIBELLES_UNITE).map(([code, libelle]) => (
            <NativeSelectOption key={code} value={code}>
              {libelle}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${p}-tarif`}>Tarif horaire de vente (CHF)</Label>
        <Input
          id={`${p}-tarif`}
          name="tarifHoraireVente"
          inputMode="decimal"
          defaultValue={prestation?.tarifHoraireVente?.toString() ?? ""}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${p}-ordre`}>Ordre</Label>
        <Input
          id={`${p}-ordre`}
          name="ordre"
          type="number"
          min={0}
          max={9999}
          defaultValue={prestation?.ordre ?? 0}
        />
      </div>
      <CaseActif id={`${p}-actif`} valeur={prestation?.actif ?? true} />
      <div className="sm:col-span-4">
        <Button type="submit" size="sm">
          {prestation ? "Enregistrer la prestation" : "Ajouter la prestation"}
        </Button>
      </div>
    </form>
  );
}

function FormNiveau({ niveau }: { niveau?: Niveau }) {
  const p = niveau ? `niveau-${niveau.id}` : "niveau-nouveau";
  return (
    <form action={enregistrerNiveau} className="grid items-start gap-3 sm:grid-cols-4">
      {niveau ? <input type="hidden" name="id" value={niveau.id} /> : null}
      <div className="space-y-1.5">
        <Label htmlFor={`${p}-code`}>Code</Label>
        <Input
          id={`${p}-code`}
          name="code"
          defaultValue={niveau?.code}
          readOnly={Boolean(niveau)}
          required
          pattern="[a-z][a-z0-9_]{1,39}"
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${p}-libelle`}>Libellé</Label>
        <Input
          id={`${p}-libelle`}
          name="libelle"
          defaultValue={niveau?.libelle}
          required
          minLength={2}
          maxLength={120}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${p}-rang`}>Rang</Label>
        <Input
          id={`${p}-rang`}
          name="rang"
          type="number"
          min={0}
          max={99}
          defaultValue={niveau?.rang ?? ""}
          required
        />
      </div>
      <CaseActif id={`${p}-actif`} valeur={niveau?.actif ?? true} />
      <div className="sm:col-span-4">
        <Button type="submit" size="sm">
          {niveau ? "Enregistrer le niveau" : "Ajouter le niveau"}
        </Button>
      </div>
    </form>
  );
}

/** Une ligne de liste avec sa modification repliée. */
function Ligne({
  titre,
  details,
  actif,
  children,
}: {
  titre: string;
  details: string;
  actif: boolean;
  children: React.ReactNode;
}) {
  return (
    <li className="border-border border-b py-3 last:border-b-0">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-medium">{titre}</span>
        <Etat actif={actif} />
        <span className="text-muted-foreground text-sm">{details}</span>
      </div>
      <details className="mt-2">
        <summary className="text-primary cursor-pointer text-sm hover:underline">
          Modifier<span className="sr-only"> {titre}</span>
        </summary>
        <div className="mt-3">{children}</div>
      </details>
    </li>
  );
}

/**
 * Référentiels (FMS lot 0, étape 0.6, écran 7) : équipes, prestations,
 * niveaux de compétence. Permission `referentiel.gerer`.
 */
export default async function PageReferentiels({ searchParams }: Props) {
  const { db } = await exiger("referentiel.gerer", "/administration/referentiels");
  const { message, erreur } = lireRetours(await searchParams);
  const [equipes, prestations, niveaux, personnes] = await Promise.all([
    db.equipe.findMany({
      orderBy: [{ entite: { code: "asc" } }, { libelle: "asc" }],
      select: {
        id: true,
        libelle: true,
        actif: true,
        responsableId: true,
        entite: { select: { code: true } },
        responsable: { select: { prenom: true, nom: true } },
      },
    }),
    db.prestation.findMany({
      orderBy: [{ entite: { code: "asc" } }, { ordre: "asc" }, { libelle: "asc" }],
      select: {
        id: true,
        code: true,
        libelle: true,
        unite: true,
        tarifHoraireVente: true,
        ordre: true,
        actif: true,
        entite: { select: { code: true } },
      },
    }),
    db.niveauCompetence.findMany({ orderBy: { rang: "asc" } }),
    db.utilisateur.findMany({
      where: { actif: true },
      orderBy: [{ nom: "asc" }, { prenom: "asc" }],
      select: { id: true, prenom: true, nom: true },
    }),
  ]);

  return (
    <section aria-labelledby="titre" className="space-y-6">
      <FilAdministration pages={[{ libelle: "Référentiels" }]} />
      <div>
        <h1 id="titre" className="text-2xl font-semibold">
          Référentiels
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Listes communes aux modules : équipes de chaque entité, prestations vendues et niveaux de
          compétence. Rien ne se supprime : une ligne qui ne sert plus se désactive. Chaque
          changement est journalisé.
        </p>
      </div>
      <Retours message={message} erreur={erreur} />

      <Card id="equipes">
        <CardHeader>
          <CardTitle>Équipes</CardTitle>
          <CardDescription>
            Le département est l&apos;entité ; une équipe y regroupe des collaborateurs autour
            d&apos;un responsable.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {equipes.length === 0 ? (
            <p className="text-muted-foreground text-sm">Aucune équipe pour l&apos;instant.</p>
          ) : (
            <ul aria-label="Équipes">
              {equipes.map((e) => (
                <Ligne
                  key={e.id}
                  titre={e.libelle}
                  actif={e.actif}
                  details={`${ENTITES_UI[e.entite.code].libelle} · ${
                    e.responsable
                      ? `${e.responsable.prenom} ${e.responsable.nom}`
                      : "sans responsable"
                  }`}
                >
                  <FormEquipe equipe={e} personnes={personnes} />
                </Ligne>
              ))}
            </ul>
          )}
          <h3 className="text-sm font-semibold">Nouvelle équipe</h3>
          <FormEquipe personnes={personnes} />
        </CardContent>
      </Card>

      <Card id="prestations">
        <CardHeader>
          <CardTitle>Prestations</CardTitle>
          <CardDescription>
            Utilisées par les compétences, puis par les mandats, le temps et les budgets. Le tarif
            est le tarif horaire de vente par défaut.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {prestations.length === 0 ? (
            <p className="text-muted-foreground text-sm">Aucune prestation pour l&apos;instant.</p>
          ) : (
            <ul aria-label="Prestations">
              {prestations.map((p) => (
                <Ligne
                  key={p.id}
                  titre={p.libelle}
                  actif={p.actif}
                  details={`${ENTITES_UI[p.entite.code].libelle} · ${LIBELLES_UNITE[p.unite]} · ${formaterChf(p.tarifHoraireVente)} · ${p.code}`}
                >
                  <FormPrestation prestation={p} />
                </Ligne>
              ))}
            </ul>
          )}
          <h3 className="text-sm font-semibold">Nouvelle prestation</h3>
          <FormPrestation />
        </CardContent>
      </Card>

      <Card id="niveaux">
        <CardHeader>
          <CardTitle>Niveaux de compétence</CardTitle>
          <CardDescription>Du plus faible (rang 0) au plus élevé.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <ul aria-label="Niveaux de compétence">
            {niveaux.map((n) => (
              <Ligne
                key={n.id}
                titre={n.libelle}
                actif={n.actif}
                details={`rang ${n.rang} · ${n.code}`}
              >
                <FormNiveau niveau={n} />
              </Ligne>
            ))}
          </ul>
          <h3 className="text-sm font-semibold">Nouveau niveau</h3>
          <FormNiveau />
        </CardContent>
      </Card>
    </section>
  );
}
