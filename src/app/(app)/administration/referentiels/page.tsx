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
import Link from "next/link";
import { enregistrerActivite, enregistrerEquipe, enregistrerNiveau } from "./actions";

export const metadata: Metadata = { title: "Référentiels" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

type Equipe = {
  id: string;
  libelle: string;
  actif: boolean;
  responsableId: string | null;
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
          maxLength={40}
          title="Lettres minuscules, chiffres et « _ », 2 à 40 caractères, en commençant par une lettre."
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

type Activite = { id: string; code: string; libelle: string; ordre: number; actif: boolean };

function FormActivite({ activite }: { activite?: Activite }) {
  const p = activite ? `activite-${activite.id}` : "activite-nouvelle";
  return (
    <form action={enregistrerActivite} className="grid items-start gap-3 sm:grid-cols-4">
      {activite ? <input type="hidden" name="id" value={activite.id} /> : null}
      <div className="space-y-1.5">
        <Label htmlFor={`${p}-code`}>Code</Label>
        <Input
          id={`${p}-code`}
          name="code"
          defaultValue={activite?.code}
          readOnly={Boolean(activite)}
          required
          pattern="[a-z][a-z0-9_]{1,39}"
          maxLength={40}
          title="Lettres minuscules, chiffres et « _ », 2 à 40 caractères, en commençant par une lettre."
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${p}-libelle`}>Libellé</Label>
        <Input
          id={`${p}-libelle`}
          name="libelle"
          defaultValue={activite?.libelle}
          required
          minLength={2}
          maxLength={120}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${p}-ordre`}>Ordre</Label>
        <Input
          id={`${p}-ordre`}
          name="ordre"
          type="number"
          min={0}
          max={999}
          defaultValue={activite?.ordre ?? 50}
          required
        />
      </div>
      <CaseActif id={`${p}-actif`} valeur={activite?.actif ?? true} />
      <div className="sm:col-span-4">
        <Button type="submit" size="sm">
          {activite ? "Enregistrer l'activité" : "Ajouter l'activité"}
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
  const [equipes, niveaux, personnes, activites] = await Promise.all([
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
    db.niveauCompetence.findMany({ orderBy: { rang: "asc" } }),
    db.utilisateur.findMany({
      where: { actif: true },
      orderBy: [{ nom: "asc" }, { prenom: "asc" }],
      select: { id: true, prenom: true, nom: true },
    }),
    db.activiteInterne.findMany({ orderBy: [{ ordre: "asc" }, { libelle: "asc" }] }),
  ]);

  return (
    <section aria-labelledby="titre" className="space-y-6">
      <FilAdministration pages={[{ libelle: "Référentiels" }]} />
      <div>
        <h1 id="titre" className="text-3xl">
          Référentiels
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Listes communes aux modules : équipes de chaque entité, prestations vendues et niveaux de
          compétence, activités internes. Rien ne se supprime : une ligne qui ne sert plus se
          désactive. Chaque changement est journalisé.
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
            Le catalogue des prestations (famille, description, périodicité, tarif) et la
            correspondance des anciens services se gèrent sur leur propre page.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Link href="/mandats/prestations" className="text-primary text-sm hover:underline">
            Ouvrir le catalogue des prestations
          </Link>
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

      <Card id="activites">
        <CardHeader>
          <CardTitle>Activités internes</CardTitle>
          <CardDescription>
            Le temps passé sans client (Ma semaine), jamais facturable. Les vacances et la maladie
            n&apos;en sont pas : ce sont des absences.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <ul aria-label="Activités internes">
            {activites.map((a) => (
              <Ligne
                key={a.id}
                titre={a.libelle}
                actif={a.actif}
                details={`ordre ${a.ordre} · ${a.code}`}
              >
                <FormActivite activite={a} />
              </Ligne>
            ))}
          </ul>
          <h3 className="text-sm font-semibold">Nouvelle activité</h3>
          <FormActivite />
        </CardContent>
      </Card>
    </section>
  );
}
