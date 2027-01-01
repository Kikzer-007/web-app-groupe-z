import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FilAdministration, lireRetours, Retours } from "@/components/administration/retours";
import { Badge } from "@/components/ui/badge";
import { Trash2 } from "lucide-react";
import { Confirmation } from "@/components/ui/confirmation";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ENTITES_UI } from "@/lib/auth/libelles";
import { exiger } from "@/lib/authz";
import { LIBELLES_ROLE_MEMBRE } from "@/lib/mandats/regles";
import { deroule, LIBELLES_LANCEMENT, LIBELLES_RECURRENCE } from "@/lib/processus/regles";
import { chargerModele, etapesDuModele, lire } from "@/lib/processus/service";
import { formaterDuree } from "@/lib/taches/regles";
import { supprimerEtapeAction } from "../actions";
import { FormEtape, FormModele } from "../formulaires";

export const metadata: Metadata = { title: "Modèle de processus" };

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const UUID = /^[0-9a-f-]{36}$/i;

/**
 * Fiche d'un modèle de processus (FMS lot 2, étape 2.3, écran 3) : champs du
 * modèle, étapes et dépendances, déroulé prévisionnel.
 */
export default async function PageModeleProcessus({ params, searchParams }: Props) {
  const { id } = await params;
  const { db, utilisateur } = await exiger("processus.gerer", `/administration/processus/${id}`);
  if (!UUID.test(id)) notFound();
  const { message, erreur } = lireRetours(await searchParams);
  const modele = await lire(utilisateur, (tx) => chargerModele(tx, id));
  if (!modele) notFound();
  const prestations = await db.prestation.findMany({
    where: { entiteId: modele.entite.id, actif: true },
    select: { id: true, libelle: true },
    orderBy: { libelle: "asc" },
  });
  const choix = prestations.map((p) => ({ ...p, entite: modele.entite.code }));
  // FMS lot 5, étape 5.0 : listes de contrôle actives (RLS : rien si le module Qualité est fermé).
  const [qualite] = await db.$queryRaw<{ ouvert: boolean }[]>`
    SELECT app_module_ouvert('qualite') AS ouvert`;
  const checklists = qualite?.ouvert
    ? await db.checklistModele.findMany({
        where: {
          actif: true,
          OR: [{ prestationId: null }, { prestation: { entiteId: modele.entite.id } }],
        },
        orderBy: { libelle: "asc" },
        select: { id: true, libelle: true },
      })
    : null;
  const etapes = etapesDuModele(modele);
  const fins = deroule(etapes);
  const total = Math.max(0, ...fins.values());
  const titreDe = new Map(modele.etapes.map((e) => [e.id, `${e.ordre}. ${e.titre}`]));
  const ordreSuivant = Math.max(0, ...modele.etapes.map((e) => e.ordre)) + 1;

  return (
    <section aria-labelledby="titre" className="space-y-6">
      <FilAdministration
        pages={[
          { libelle: "Modèles de processus", href: "/administration/processus" },
          { libelle: modele.libelle },
        ]}
      />
      <div className="min-w-0">
        <h1 id="titre" className="text-3xl break-words">
          {modele.libelle}
        </h1>
        <p className="text-muted-foreground mt-1 flex flex-wrap items-center gap-2 text-sm">
          <span>{ENTITES_UI[modele.entite.code].libelle}</span>
          <span aria-hidden="true">·</span>
          <span>{LIBELLES_RECURRENCE[modele.recurrence]}</span>
          <span aria-hidden="true">·</span>
          <span>{LIBELLES_LANCEMENT[modele.lancement]}</span>
          <span aria-hidden="true">·</span>
          <span>
            {modele._count.processus} lancement{modele._count.processus > 1 ? "s" : ""}
          </span>
          {modele.actif ? null : <Badge variant="destructive">Désactivé</Badge>}
        </p>
      </div>
      <Retours message={message} erreur={erreur} />

      <Card>
        <CardHeader>
          <CardTitle>Étapes</CardTitle>
          <CardDescription>
            {etapes.length === 0
              ? "Ajoutez la première étape ci-dessous."
              : `Déroulé prévu : ${total} jour${total > 1 ? "s" : ""} ouvrable${total > 1 ? "s" : ""} du lancement à la dernière échéance, si chaque étape se termine à temps.`}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {modele.etapes.length > 0 ? (
            <ol aria-label="Étapes du modèle" className="space-y-0">
              {modele.etapes.map((e) => {
                const fin = fins.get(e.id) ?? 0;
                const prealables = e.dependances.map((d) => titreDe.get(d.dependDeId) ?? "?");
                return (
                  <li key={e.id} className="border-border border-b py-3 last:border-b-0">
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <span className="min-w-0 font-medium break-words">
                        {e.ordre}. {e.titre}
                      </span>
                      <span className="text-muted-foreground text-sm">
                        {e.role
                          ? `${LIBELLES_ROLE_MEMBRE[e.role]} du mandat`
                          : "Responsable du mandat"}
                        {" · "}
                        {e.delaiJours} j. ouvr.
                        {e.dureePrevueMinutes ? ` · ${formaterDuree(e.dureePrevueMinutes)}` : ""}
                        {" · "}
                        <span className="tabular-nums">échéance J+{fin}</span>
                      </span>
                      {e.prestation ? (
                        <Badge variant="outline">Si {e.prestation.libelle}</Badge>
                      ) : null}
                      {e.controleRequis ? <Badge variant="secondary">Contrôle requis</Badge> : null}
                    </div>
                    {prealables.length > 0 ? (
                      <p className="text-muted-foreground mt-1 text-sm">
                        Après : {prealables.join(", ")}
                      </p>
                    ) : null}
                    <details className="mt-2">
                      <summary className="text-primary cursor-pointer text-sm hover:underline">
                        Modifier<span className="sr-only"> l&apos;étape {e.titre}</span>
                      </summary>
                      <div className="mt-3 space-y-3">
                        <FormEtape
                          modeleId={modele.id}
                          etape={{
                            ...etapes.find((x) => x.id === e.id)!,
                            controleRequis: e.controleRequis,
                            checklistId: e.checklistId,
                          }}
                          autres={modele.etapes.filter((x) => x.id !== e.id)}
                          prestations={choix}
                          ordreSuivant={ordreSuivant}
                          checklists={checklists ?? undefined}
                        />
                        <Confirmation
                          declencheur={{
                            libelle: "Supprimer l'étape",
                            icone: <Trash2 aria-hidden="true" />,
                            variante: "outline",
                            taille: "sm",
                          }}
                          titre="Supprimer l'étape ?"
                          message={
                            <p>
                              L&apos;étape « {e.titre} » sera retirée du modèle pour les prochains
                              lancements ; les tâches déjà créées ne bougent pas.
                            </p>
                          }
                          action={supprimerEtapeAction}
                          cache={
                            <>
                              <input type="hidden" name="modeleId" value={modele.id} />
                              <input type="hidden" name="etapeId" value={e.id} />
                            </>
                          }
                          libelleConfirmer="Supprimer l'étape"
                          libelleEnCours="Suppression…"
                        />
                      </div>
                    </details>
                  </li>
                );
              })}
            </ol>
          ) : null}
          <h2 className="text-sm font-semibold">Nouvelle étape</h2>
          <FormEtape
            modeleId={modele.id}
            autres={modele.etapes}
            prestations={choix}
            ordreSuivant={ordreSuivant}
            checklists={checklists ?? undefined}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Modèle</CardTitle>
          <CardDescription>
            Les changements valent pour les prochains lancements ; les tâches déjà créées ne bougent
            pas.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <FormModele
            modele={{
              id: modele.id,
              libelle: modele.libelle,
              description: modele.description,
              prestationId: modele.prestationId,
              recurrence: modele.recurrence,
              lancement: modele.lancement,
              actif: modele.actif,
              entite: modele.entite.code,
            }}
            prestations={choix}
            entites={utilisateur.entites}
          />
        </CardContent>
      </Card>
    </section>
  );
}
