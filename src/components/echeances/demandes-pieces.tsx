import Link from "next/link";
import type { EntiteCode } from "@/generated/prisma/enums";
import { Badge } from "@/components/ui/badge";
import { Plus } from "lucide-react";
import { BoutonEnvoi } from "@/components/ui/bouton-envoi";
import { Fenetre } from "@/components/ui/fenetre";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { ENTITES_UI } from "@/lib/auth/libelles";
import { LIBELLES_CATEGORIE_DOCUMENT } from "@/lib/clients/referentiels";
import { CATEGORIES_DOCUMENT } from "@/lib/documents/regles";
import type { DocumentListe } from "@/lib/documents/service";
import { documentCompatible, LIBELLES_STATUT_DEMANDE } from "@/lib/echeances/regles";
import type { chargerEcheancesClient, DemandeChargee } from "@/lib/echeances/service";
import { formaterDate } from "@/lib/format";

type EcheanceLiable = Awaited<ReturnType<typeof chargerEcheancesClient>>[number];

/**
 * Collecte de pièces d'un client : demandes des entités du collaborateur,
 * demande dans une fenêtre « Demander une pièce », traitement (joindre un document déposé, valider,
 * refuser avec commentaire) : un formulaire par action.
 */
export function DemandesPieces({
  clientId,
  demandes,
  documents,
  echeances,
  entites,
  peutDemander,
  actions,
}: {
  clientId: string;
  demandes: readonly DemandeChargee[];
  documents: readonly DocumentListe[];
  echeances: readonly EcheanceLiable[];
  entites: readonly EntiteCode[];
  peutDemander: boolean;
  actions: {
    demander: (formData: FormData) => Promise<void>;
    traiter: (formData: FormData) => Promise<void>;
  };
}) {
  const ouvertes = demandes.filter((d) => d.statut !== "validee");
  const validees = demandes.filter((d) => d.statut === "validee");
  return (
    <section aria-labelledby="titre-pieces" className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-3xl">
          <h2 id="titre-pieces" className="text-lg font-semibold">
            Pièces
          </h2>
          <p className="text-muted-foreground text-xs">
            Collecte commune : les pièces demandées au client par vos entités. Le client déposera
            lui-même ses pièces depuis l&apos;espace client (lot 3B) ; d&apos;ici là, déposez le
            document dans l&apos;onglet Documents puis joignez-le à la demande.
          </p>
        </div>
        {peutDemander ? (
          <Fenetre
            declencheur={{
              libelle: "Demander une pièce",
              icone: <Plus aria-hidden="true" />,
              variante: "default",
            }}
            titre="Demander une pièce"
            description="La pièce apparaît dans les demandes en cours jusqu'à sa validation."
            action={actions.demander}
            cache={<input type="hidden" name="clientId" value={clientId} />}
            libelleValider="Demander la pièce"
            libelleEnCours="Envoi…"
          >
            <div className="space-y-1">
              <Label htmlFor="piece-libelle">Pièce demandée</Label>
              <Input
                id="piece-libelle"
                name="libelle"
                required
                minLength={3}
                maxLength={200}
                placeholder="ex. Décompte AVS 2026"
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="piece-categorie">Catégorie attendue</Label>
                <NativeSelect
                  id="piece-categorie"
                  name="categorieAttendue"
                  className="w-full"
                  required
                  defaultValue=""
                >
                  <NativeSelectOption value="" disabled>
                    Choisir
                  </NativeSelectOption>
                  {CATEGORIES_DOCUMENT.map((c) => (
                    <NativeSelectOption key={c} value={c}>
                      {LIBELLES_CATEGORIE_DOCUMENT[c]}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </div>
              <div className="space-y-1">
                <Label htmlFor="piece-entite">Entité</Label>
                <NativeSelect
                  id="piece-entite"
                  name="entite"
                  className="w-full"
                  required
                  defaultValue={entites[0]}
                >
                  {entites.map((e) => (
                    <NativeSelectOption key={e} value={e}>
                      {ENTITES_UI[e].libelle}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="piece-attendue">Attendue pour le (facultatif)</Label>
              <Input id="piece-attendue" name="attenduePour" type="date" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="piece-echeance">Échéance liée (facultatif)</Label>
              <NativeSelect
                id="piece-echeance"
                name="echeanceId"
                className="w-full"
                defaultValue=""
              >
                <NativeSelectOption value="">Aucune</NativeSelectOption>
                {echeances.map((e) => (
                  <NativeSelectOption key={e.id} value={e.id}>
                    {formaterDate(e.date)} · {e.libelle} ({ENTITES_UI[e.entite.code].libelle})
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
          </Fenetre>
        ) : null}
      </div>

      <ListeDemandes
        titre="Demandes en cours"
        demandes={ouvertes}
        documents={documents}
        clientId={clientId}
        peutTraiter={peutDemander}
        action={actions.traiter}
        vide={
          peutDemander
            ? "Aucune pièce demandée. « Demander une pièce » en ajoute une."
            : "Aucune pièce demandée."
        }
      />
      {validees.length > 0 ? (
        <ListeDemandes
          titre="Pièces validées"
          demandes={validees}
          documents={documents}
          clientId={clientId}
          peutTraiter={false}
          action={actions.traiter}
        />
      ) : null}
    </section>
  );
}

function ListeDemandes({
  titre,
  demandes,
  documents,
  clientId,
  peutTraiter,
  action,
  vide,
}: {
  titre: string;
  demandes: readonly DemandeChargee[];
  documents: readonly DocumentListe[];
  clientId: string;
  peutTraiter: boolean;
  action: (formData: FormData) => Promise<void>;
  vide?: string;
}) {
  return (
    <div className="space-y-2">
      <h3 className="text-sm font-medium">{titre}</h3>
      {demandes.length === 0 ? (
        <p className="text-muted-foreground text-sm">{vide}</p>
      ) : (
        <ul className="divide-border divide-y" aria-label={titre}>
          {demandes.map((d) => {
            const candidats = documents.filter((doc) => documentCompatible(d, doc));
            return (
              <li key={d.id} className="space-y-2 py-3 text-sm">
                <p className="flex flex-wrap items-center gap-2">
                  <span className="min-w-0 font-medium break-words">{d.libelle}</span>
                  <Badge variant="outline">
                    {LIBELLES_CATEGORIE_DOCUMENT[d.categorieAttendue]}
                  </Badge>
                  <Badge
                    variant="outline"
                    className={`border-l-2 ${ENTITES_UI[d.entite.code].couleurBordure}`}
                  >
                    {ENTITES_UI[d.entite.code].libelle}
                  </Badge>
                  <Badge
                    variant={
                      d.statut === "validee"
                        ? "default"
                        : d.statut === "refusee"
                          ? "destructive"
                          : "secondary"
                    }
                  >
                    {LIBELLES_STATUT_DEMANDE[d.statut]}
                  </Badge>
                </p>
                <p className="text-muted-foreground text-xs [overflow-wrap:anywhere]">
                  Demandée le {formaterDate(d.demandeeLe)} par {d.demandeePar}
                  {d.attenduePour ? ` · attendue pour le ${formaterDate(d.attenduePour)}` : ""}
                  {d.echeance
                    ? ` · échéance « ${d.echeance.libelle} » du ${formaterDate(d.echeance.date)}`
                    : ""}
                  {d.document ? (
                    <>
                      {" "}
                      · document{" "}
                      <Link
                        href={`/clients/${clientId}?onglet=documents&apercu=${d.document.id}`}
                        className="underline"
                      >
                        {d.document.nom}
                      </Link>
                    </>
                  ) : null}
                  {d.commentaireRefus ? ` · refus : ${d.commentaireRefus}` : ""}
                </p>
                {peutTraiter && (d.statut === "demandee" || d.statut === "refusee") ? (
                  <form
                    action={action}
                    className="flex flex-wrap items-end gap-2"
                    aria-label={`Joindre un document à ${d.libelle}`}
                  >
                    <input type="hidden" name="clientId" value={clientId} />
                    <input type="hidden" name="demandeId" value={d.id} />
                    <input type="hidden" name="action" value="joindre" />
                    <div className="min-w-56 space-y-1">
                      <Label htmlFor={`doc-${d.id}`}>Document déposé</Label>
                      <NativeSelect
                        id={`doc-${d.id}`}
                        name="documentId"
                        className="w-full"
                        required
                        defaultValue=""
                        aria-describedby={candidats.length === 0 ? `doc-aide-${d.id}` : undefined}
                      >
                        <NativeSelectOption value="" disabled>
                          {candidats.length === 0 ? "Aucun document compatible" : "Choisir"}
                        </NativeSelectOption>
                        {candidats.map((doc) => (
                          <NativeSelectOption key={doc.id} value={doc.id}>
                            {doc.nom}
                          </NativeSelectOption>
                        ))}
                      </NativeSelect>
                    </div>
                    <BoutonEnvoi
                      size="sm"
                      variant="outline"
                      disabled={candidats.length === 0}
                      libelleEnCours="Rattachement…"
                    >
                      Joindre
                    </BoutonEnvoi>
                    {candidats.length === 0 ? (
                      <p id={`doc-aide-${d.id}`} className="text-muted-foreground w-full text-xs">
                        Déposez d&apos;abord le document dans l&apos;onglet{" "}
                        <Link
                          href={`/clients/${clientId}?onglet=documents`}
                          className="underline underline-offset-4"
                        >
                          Documents
                        </Link>
                        {d.categorieAttendue === "autre"
                          ? "."
                          : `, catégorie « ${LIBELLES_CATEGORIE_DOCUMENT[d.categorieAttendue]} ».`}
                      </p>
                    ) : null}
                  </form>
                ) : null}
                {peutTraiter && d.statut === "deposee" ? (
                  <div className="flex flex-wrap items-end gap-2">
                    <form action={action}>
                      <input type="hidden" name="clientId" value={clientId} />
                      <input type="hidden" name="demandeId" value={d.id} />
                      <input type="hidden" name="action" value="valider" />
                      <BoutonEnvoi size="sm" libelleEnCours="Validation…">
                        Valider la pièce
                      </BoutonEnvoi>
                    </form>
                    <form
                      action={action}
                      className="flex flex-wrap items-end gap-2"
                      aria-label={`Refuser ${d.libelle}`}
                    >
                      <input type="hidden" name="clientId" value={clientId} />
                      <input type="hidden" name="demandeId" value={d.id} />
                      <input type="hidden" name="action" value="refuser" />
                      <div className="min-w-56 space-y-1">
                        <Label htmlFor={`refus-${d.id}`}>Motif du refus</Label>
                        <Input
                          id={`refus-${d.id}`}
                          name="commentaire"
                          required
                          minLength={3}
                          maxLength={1000}
                          title="Motif : 3 caractères au moins"
                        />
                      </div>
                      <BoutonEnvoi size="sm" variant="outline" libelleEnCours="Refus…">
                        Refuser
                      </BoutonEnvoi>
                    </form>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
