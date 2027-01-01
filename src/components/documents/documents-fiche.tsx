import Link from "next/link";
import type { ConsentementStatut, EntiteCode } from "@/generated/prisma/enums";
import { Badge } from "@/components/ui/badge";
import { Trash2, Upload } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Confirmation } from "@/components/ui/confirmation";
import { Fenetre } from "@/components/ui/fenetre";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { ENTITES_UI } from "@/lib/auth/libelles";
import {
  LIBELLES_CATEGORIE_DOCUMENT,
  LIBELLES_SENSIBILITE,
  LIBELLES_STATUT_CONSENTEMENT,
} from "@/lib/clients/referentiels";
import { LIBELLES_CODE_CONSENTEMENT } from "@/lib/consentements/regles";
import {
  CATEGORIES_DOCUMENT,
  EXTENSIONS_AUTORISEES,
  formaterTaille,
  peutAfficherEnLigne,
  SENSIBILITES,
  TAILLE_MAX_MO,
} from "@/lib/documents/regles";
import type { DocumentListe } from "@/lib/documents/service";
import { formaterDateHeure, nomCollaborateur } from "@/lib/format";

type ConsentementRattachable = {
  id: string;
  statut: ConsentementStatut;
  texte: { code: keyof typeof LIBELLES_CODE_CONSENTEMENT; version: number };
};

/**
 * Onglet Documents : dépôt dans une fenêtre (fichier, catégorie, sensibilité,
 * visibilité, rattachement d'un scan de consentement), liste des documents visibles
 * (RLS : entité et sensibilité), téléchargement, aperçu en ligne des PDF et
 * images dans un cadre de même origine, suppression logique confirmée.
 */
export function DocumentsFiche({
  clientId,
  documents,
  consentements,
  entites,
  apercu,
  peutDeposer,
  peutSupprimer,
  actions,
}: {
  clientId: string;
  documents: readonly DocumentListe[];
  consentements: readonly ConsentementRattachable[];
  entites: readonly EntiteCode[];
  apercu?: string;
  peutDeposer: boolean;
  peutSupprimer: boolean;
  actions: {
    deposer: (formData: FormData) => Promise<void>;
    supprimer: (formData: FormData) => Promise<void>;
  };
}) {
  const enApercu = apercu ? documents.find((d) => d.id === apercu) : undefined;
  const lienOnglet = `/clients/${clientId}?onglet=documents`;
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Documents</CardTitle>
          <CardDescription>
            Vous ne voyez que les documents de vos entités et des sensibilités que vous pouvez lire.
            Chaque téléchargement est journalisé.
          </CardDescription>
          {peutDeposer ? (
            <CardAction>
              <Fenetre
                declencheur={{
                  libelle: "Déposer un document",
                  icone: <Upload aria-hidden="true" />,
                  variante: "default",
                }}
                titre="Déposer un document"
                description={`${TAILLE_MAX_MO} Mo au plus. Formats : ${EXTENSIONS_AUTORISEES.join(", ")}.`}
                action={actions.deposer}
                cache={<input type="hidden" name="clientId" value={clientId} />}
                libelleValider="Déposer le document"
                libelleEnCours="Dépôt en cours…"
                large
              >
                <div className="space-y-1">
                  <Label htmlFor="document-fichier">Fichier</Label>
                  <Input
                    id="document-fichier"
                    name="fichier"
                    type="file"
                    required
                    accept={EXTENSIONS_AUTORISEES.map((e) => `.${e}`).join(",")}
                  />
                </div>
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor="document-categorie">Catégorie</Label>
                    <NativeSelect
                      id="document-categorie"
                      name="categorie"
                      className="w-full"
                      defaultValue="correspondance"
                    >
                      {CATEGORIES_DOCUMENT.map((c) => (
                        <NativeSelectOption key={c} value={c}>
                          {LIBELLES_CATEGORIE_DOCUMENT[c]}
                        </NativeSelectOption>
                      ))}
                    </NativeSelect>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="document-sensibilite">Sensibilité</Label>
                    <NativeSelect
                      id="document-sensibilite"
                      name="sensibilite"
                      className="w-full"
                      defaultValue=""
                      aria-describedby="document-sensibilite-aide"
                    >
                      <NativeSelectOption value="">Selon la catégorie</NativeSelectOption>
                      {SENSIBILITES.map((s) => (
                        <NativeSelectOption key={s} value={s}>
                          {LIBELLES_SENSIBILITE[s]}
                        </NativeSelectOption>
                      ))}
                    </NativeSelect>
                    <p id="document-sensibilite-aide" className="text-muted-foreground text-xs">
                      « Salaire », « Fiscal » ou « Santé » réserve le document aux collaborateurs
                      qui détiennent la permission correspondante.
                    </p>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="document-entite">Visibilité</Label>
                    <NativeSelect
                      id="document-entite"
                      name="entite"
                      className="w-full"
                      defaultValue=""
                    >
                      <NativeSelectOption value="">Groupe (toutes les entités)</NativeSelectOption>
                      {entites.map((e) => (
                        <NativeSelectOption key={e} value={e}>
                          {ENTITES_UI[e].libelle} seulement
                        </NativeSelectOption>
                      ))}
                    </NativeSelect>
                  </div>
                  {consentements.length > 0 ? (
                    <div className="space-y-1">
                      <Label htmlFor="document-consentement">Scan d&apos;un consentement</Label>
                      <NativeSelect
                        id="document-consentement"
                        name="consentementId"
                        className="w-full"
                        defaultValue=""
                        aria-describedby="document-consentement-aide"
                      >
                        <NativeSelectOption value="">Aucun</NativeSelectOption>
                        {consentements.map((c) => (
                          <NativeSelectOption key={c.id} value={c.id}>
                            {LIBELLES_CODE_CONSENTEMENT[c.texte.code]} v{c.texte.version} ·{" "}
                            {LIBELLES_STATUT_CONSENTEMENT[c.statut]}
                          </NativeSelectOption>
                        ))}
                      </NativeSelect>
                      <p id="document-consentement-aide" className="text-muted-foreground text-xs">
                        Catégorie « Consentement » obligatoire pour rattacher un scan.
                      </p>
                    </div>
                  ) : null}
                </div>
              </Fenetre>
            </CardAction>
          ) : null}
        </CardHeader>
        <CardContent>
          {documents.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              Aucun document visible.
              {peutDeposer ? " « Déposer un document » ajoute un fichier à la fiche." : ""}
            </p>
          ) : (
            <ul className="divide-border divide-y" aria-label="Documents">
              {documents.map((d) => (
                <li
                  key={d.id}
                  className="flex flex-wrap items-start justify-between gap-2 py-3 text-sm"
                >
                  <div className="min-w-0 flex-1 basis-64 space-y-1">
                    <p className="flex flex-wrap items-center gap-2">
                      <a
                        href={`/api/documents/${d.id}`}
                        className="min-w-0 font-medium [overflow-wrap:anywhere] underline-offset-4 hover:underline"
                        download={d.nom}
                      >
                        {d.nom}
                      </a>
                      <Badge variant="outline">{LIBELLES_CATEGORIE_DOCUMENT[d.categorie]}</Badge>
                      {d.sensibilite !== "normale" ? (
                        <Badge variant="destructive">{LIBELLES_SENSIBILITE[d.sensibilite]}</Badge>
                      ) : null}
                      {d.entite ? (
                        <Badge variant="secondary">{ENTITES_UI[d.entite.code].libelle}</Badge>
                      ) : null}
                    </p>
                    <p className="text-muted-foreground text-xs break-words">
                      {formaterTaille(d.taille)} · déposé le {formaterDateHeure(d.createdAt)} par{" "}
                      {nomCollaborateur(d.deposePar)}
                      {d.consentement
                        ? ` · scan du consentement « ${LIBELLES_CODE_CONSENTEMENT[d.consentement.texte.code]} » v${d.consentement.texte.version}`
                        : ""}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {peutAfficherEnLigne(d.mimeType) ? (
                      <Link
                        href={`${lienOnglet}&apercu=${d.id}#apercu`}
                        className={buttonVariants({ variant: "outline", size: "sm" })}
                        aria-label={`Aperçu de ${d.nom}`}
                      >
                        Aperçu
                      </Link>
                    ) : null}
                    <a
                      href={`/api/documents/${d.id}`}
                      className={buttonVariants({ variant: "outline", size: "sm" })}
                      aria-label={`Télécharger ${d.nom}`}
                    >
                      Télécharger
                    </a>
                    {peutSupprimer ? (
                      <Confirmation
                        declencheur={{
                          libelle: `Supprimer ${d.nom}`,
                          icone: <Trash2 aria-hidden="true" />,
                          variante: "ghost",
                          iconeSeule: true,
                          className: "text-danger",
                        }}
                        titre="Supprimer ce document ?"
                        message={`« ${d.nom} » disparaîtra de la fiche pour tous les collaborateurs.`}
                        action={actions.supprimer}
                        cache={
                          <>
                            <input type="hidden" name="clientId" value={clientId} />
                            <input type="hidden" name="documentId" value={d.id} />
                          </>
                        }
                        libelleConfirmer="Supprimer le document"
                        libelleEnCours="Suppression…"
                      />
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {enApercu ? (
        <Card id="apercu">
          <CardHeader>
            <CardTitle className="[overflow-wrap:anywhere]">Aperçu : {enApercu.nom}</CardTitle>
            <CardDescription>
              <Link href={lienOnglet} className="underline-offset-4 hover:underline">
                Fermer l&apos;aperçu
              </Link>
            </CardDescription>
          </CardHeader>
          <CardContent>
            <iframe
              src={`/api/documents/${enApercu.id}?disposition=inline`}
              title={`Aperçu de ${enApercu.nom}`}
              className="border-border h-[70vh] w-full rounded-md border bg-white"
            />
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
