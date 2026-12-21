import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { EntiteCode } from "@/generated/prisma/enums";
import { lireRetours, Retours } from "@/components/administration/retours";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  NativeSelect,
  NativeSelectOptGroup,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { ENTITES_UI, ORDRE_ENTITES } from "@/lib/auth/libelles";
import { exiger } from "@/lib/authz";
import { transactionPour } from "@/lib/db";
import {
  CANAUX,
  demandeEnRetard,
  LIBELLES_CANAL,
  LIBELLES_STATUT_DEMANDE,
  STATUTS_DEMANDE,
  STATUTS_DEMANDE_OUVERTS,
} from "@/lib/demandes/regles";
import {
  chargerCategories,
  chargerDemande,
  chargerResponsablesDemande,
} from "@/lib/demandes/service";
import { formaterDate, formaterDateHeure, nomCollaborateur } from "@/lib/format";
import {
  aujourdhuiUtc,
  LIBELLES_PRIORITE,
  LIBELLES_STATUT_TACHE,
  PRIORITES,
} from "@/lib/taches/regles";
import { creerTacheDemandeAction, modifierDemandeAction } from "../actions";

export const metadata: Metadata = { title: "Demande" };

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const iso = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Fiche d'une demande (FMS lot 5, étape 5.2) : ce que le client attend, son
 * suivi jusqu'à la réponse, et « Créer la tâche » pour le travail qui suit.
 */
export default async function PageDemande({ params, searchParams }: Props) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const chemin = `/demandes/${id}`;
  const { utilisateur } = await exiger("demande.saisir", chemin);
  const { message, erreur } = lireRetours(await searchParams);
  const [demande, categories, responsables] = await transactionPour(utilisateur.contexte, (tx) =>
    Promise.all([
      chargerDemande(tx, id),
      chargerCategories(tx, utilisateur, true),
      chargerResponsablesDemande(tx),
    ]),
  );
  if (!demande) notFound();
  const aujourdhui = aujourdhuiUtc();
  const ouverte = STATUTS_DEMANDE_OUVERTS.includes(demande.statut);
  const peutCreerTache =
    ouverte && !demande.tache && utilisateur.permissions.includes("tache.gerer");
  // Une catégorie devenue inactive reste affichée pour la demande qui la porte.
  const listeCategories: readonly { id: string; libelle: string; entite: { code: EntiteCode } }[] =
    categories.some((c) => c.id === demande.categorieId)
      ? categories
      : [
          ...categories,
          { id: demande.categorieId, libelle: demande.categorie.libelle, entite: demande.entite },
        ];
  const entites = ORDRE_ENTITES.filter((e) => listeCategories.some((c) => c.entite.code === e));

  return (
    <section aria-labelledby="titre" className="mx-auto max-w-5xl space-y-6">
      <nav aria-label="Fil d'Ariane" className="text-muted-foreground text-sm">
        <Link href="/demandes" className="hover:underline">
          Demandes clients
        </Link>
        <span aria-hidden="true"> / </span>
        <span aria-current="page">{demande.objet}</span>
      </nav>
      <div>
        <h1 id="titre" className="text-3xl">
          {demande.objet}
        </h1>
        <p className="text-muted-foreground mt-1 flex flex-wrap items-center gap-2 text-sm">
          <Badge variant="secondary">{LIBELLES_STATUT_DEMANDE[demande.statut]}</Badge>
          {demandeEnRetard(demande, aujourdhui) ? (
            <Badge variant="destructive">En retard</Badge>
          ) : null}
          <span>
            <Link href={`/clients/${demande.client.id}`} className="underline">
              {demande.client.nom}
            </Link>{" "}
            ({demande.client.numeroGroupe}) · {ENTITES_UI[demande.entite.code].libelle}
            {demande.mandat ? (
              <>
                {" · "}
                <Link href={`/mandats/${demande.mandat.id}`} className="font-mono underline">
                  {demande.mandat.numero}
                </Link>
              </>
            ) : null}
          </span>
        </p>
      </div>
      <Retours message={message} erreur={erreur} />

      <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>
              <h2>Suivi</h2>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form
              action={modifierDemandeAction}
              className="grid gap-3 sm:grid-cols-2"
              aria-label="Modifier la demande"
            >
              <input type="hidden" name="retour" value={chemin} />
              <input type="hidden" name="demandeId" value={demande.id} />
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="d-objet">Objet</Label>
                <Input
                  id="d-objet"
                  name="objet"
                  defaultValue={demande.objet}
                  maxLength={200}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="d-statut">Statut</Label>
                <NativeSelect
                  id="d-statut"
                  name="statut"
                  defaultValue={demande.statut}
                  className="w-full"
                >
                  {STATUTS_DEMANDE.map((s) => (
                    <NativeSelectOption key={s} value={s}>
                      {LIBELLES_STATUT_DEMANDE[s]}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="d-echeance">Échéance</Label>
                <Input
                  id="d-echeance"
                  name="echeance"
                  type="date"
                  defaultValue={iso(demande.echeance)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="d-responsable">Responsable</Label>
                <NativeSelect
                  id="d-responsable"
                  name="responsableId"
                  defaultValue={demande.responsableId}
                  className="w-full"
                >
                  {responsables.some((r) => r.id === demande.responsableId) ? null : (
                    <NativeSelectOption value={demande.responsableId}>
                      {nomCollaborateur(demande.responsable)}
                    </NativeSelectOption>
                  )}
                  {responsables.map((r) => (
                    <NativeSelectOption key={r.id} value={r.id}>
                      {nomCollaborateur(r)}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="d-priorite">Priorité</Label>
                <NativeSelect
                  id="d-priorite"
                  name="priorite"
                  defaultValue={demande.priorite}
                  className="w-full"
                >
                  {PRIORITES.map((p) => (
                    <NativeSelectOption key={p} value={p}>
                      {LIBELLES_PRIORITE[p]}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="d-categorie">Catégorie</Label>
                <NativeSelect
                  id="d-categorie"
                  name="categorieId"
                  defaultValue={demande.categorieId}
                  className="w-full"
                >
                  {entites.map((e) => (
                    <NativeSelectOptGroup key={e} label={ENTITES_UI[e].libelle}>
                      {listeCategories
                        .filter((c) => c.entite.code === e)
                        .map((c) => (
                          <NativeSelectOption key={c.id} value={c.id}>
                            {c.libelle}
                          </NativeSelectOption>
                        ))}
                    </NativeSelectOptGroup>
                  ))}
                </NativeSelect>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="d-canal">Canal</Label>
                <NativeSelect
                  id="d-canal"
                  name="canal"
                  defaultValue={demande.canal}
                  className="w-full"
                >
                  {CANAUX.map((c) => (
                    <NativeSelectOption key={c} value={c}>
                      {LIBELLES_CANAL[c]}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="d-detail">Détail</Label>
                <Textarea
                  id="d-detail"
                  name="detail"
                  rows={3}
                  maxLength={4000}
                  defaultValue={demande.detail ?? ""}
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="d-reponse">Réponse donnée</Label>
                <Textarea
                  id="d-reponse"
                  name="reponse"
                  rows={3}
                  maxLength={4000}
                  defaultValue={demande.reponse ?? ""}
                  aria-describedby="d-reponse-aide"
                />
                <p id="d-reponse-aide" className="text-muted-foreground text-xs">
                  Ce qui a été répondu au client, en quelques mots. Passez le statut à « Répondue »
                  : la date de réponse se met seule.
                </p>
              </div>
              <div className="sm:col-span-2">
                <Button type="submit">Enregistrer</Button>
              </div>
            </form>
          </CardContent>
        </Card>

        <div className="space-y-6 self-start">
          <Card>
            <CardHeader>
              <CardTitle>
                <h2>Détail</h2>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
                <dt className="text-muted-foreground">Catégorie</dt>
                <dd>{demande.categorie.libelle}</dd>
                <dt className="text-muted-foreground">Canal</dt>
                <dd>{LIBELLES_CANAL[demande.canal]}</dd>
                <dt className="text-muted-foreground">Reçue le</dt>
                <dd>{formaterDate(demande.recueLe)}</dd>
                <dt className="text-muted-foreground">Échéance</dt>
                <dd>{formaterDate(demande.echeance)}</dd>
                <dt className="text-muted-foreground">Répondue le</dt>
                <dd>{demande.reponduLe ? formaterDateHeure(demande.reponduLe) : "—"}</dd>
                <dt className="text-muted-foreground">Saisie</dt>
                <dd>
                  le {formaterDateHeure(demande.createdAt)}
                  {demande.creePar ? ` par ${nomCollaborateur(demande.creePar)}` : ""}
                </dd>
              </dl>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>
                <h2>Tâche liée</h2>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              {demande.tache ? (
                <p>
                  <Link href={`/taches/${demande.tache.id}`} className="underline">
                    {demande.tache.titre}
                  </Link>{" "}
                  · {LIBELLES_STATUT_TACHE[demande.tache.statut]}
                </p>
              ) : (
                <p className="text-muted-foreground">
                  Aucune. Si du travail suit, créez la tâche : même client, responsable et échéance.
                </p>
              )}
              {peutCreerTache ? (
                <form action={creerTacheDemandeAction}>
                  <input type="hidden" name="retour" value={chemin} />
                  <input type="hidden" name="demandeId" value={demande.id} />
                  <Button type="submit" variant="outline">
                    Créer la tâche
                  </Button>
                </form>
              ) : null}
            </CardContent>
          </Card>
        </div>
      </div>
    </section>
  );
}
