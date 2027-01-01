import Link from "next/link";
import type { EntiteCode } from "@/generated/prisma/enums";
import { Badge } from "@/components/ui/badge";
import { Plus, Trash2 } from "lucide-react";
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
import { ENTITES_UI, ORDRE_ENTITES } from "@/lib/auth/libelles";
import type { FicheClient } from "@/lib/clients/fiche";
import {
  LIBELLES_FORME_JURIDIQUE,
  LIBELLES_LANGUE,
  LIBELLES_STATUT_CLIENT_ENTITE,
  LIBELLES_SYSTEME_EXTERNE,
  LIBELLES_TYPE_LIEN,
  SERVICES_PAR_ENTITE,
} from "@/lib/clients/referentiels";
import { LIBELLES_LIEN_INVERSE, SYSTEMES_EXTERNES } from "@/lib/clients/schema-fiche";
import { formaterDate } from "@/lib/format";
import { FenetreLien, type ClientTrouve } from "./fenetre-lien";

type Actions = {
  ajouterLien: (formData: FormData) => Promise<void>;
  supprimerLien: (formData: FormData) => Promise<void>;
  ajouterIdentifiant: (formData: FormData) => Promise<void>;
  supprimerIdentifiant: (formData: FormData) => Promise<void>;
};

function Ligne({ libelle, valeur }: { libelle: string; valeur: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[9rem_minmax(0,1fr)] gap-2 py-1 text-sm">
      <dt className="text-muted-foreground">{libelle}</dt>
      <dd className="[overflow-wrap:anywhere]">
        {valeur ?? <span className="text-muted-foreground">—</span>}
      </dd>
    </div>
  );
}

/** Onglet Aperçu : coordonnées, services par entité, liens entre clients, identifiants externes. */
export function ApercuFiche({
  client,
  peutModifier,
  entitesUtilisateur,
  rechercheLien,
  clientsTrouves = [],
  actions,
}: {
  client: FicheClient;
  peutModifier: boolean;
  entitesUtilisateur: readonly EntiteCode[];
  /** Recherche de l'autre client à lier (`?lien=`), résultats chargés sous RLS par la page. */
  rechercheLien?: string;
  clientsTrouves?: readonly ClientTrouve[];
  actions: Actions;
}) {
  const sexe = { femme: "Femme", homme: "Homme", autre: "Autre" } as const;
  const adresse = [
    [client.adresseRue, client.adresseNumero].filter(Boolean).join(" "),
    client.adresseComplement,
    [client.npa, client.localite, client.canton].filter(Boolean).join(" "),
    client.pays !== "CH" ? client.pays : null,
  ]
    .filter(Boolean)
    .join(", ");
  const liens = [
    ...client.liensSource.map((l) => ({
      id: l.id,
      libelle: LIBELLES_TYPE_LIEN[l.type],
      autre: l.cible,
      precision: l.libelle,
    })),
    ...client.liensCible.map((l) => ({
      id: l.id,
      libelle: LIBELLES_LIEN_INVERSE[l.type],
      autre: l.source,
      precision: l.libelle,
    })),
  ];

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>Identité et coordonnées</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="divide-border divide-y">
            {client.type === "societe" ? (
              <>
                <Ligne libelle="Raison sociale" valeur={client.raisonSociale} />
                <Ligne libelle="IDE" valeur={client.ide} />
                <Ligne
                  libelle="Forme juridique"
                  valeur={
                    client.formeJuridique ? LIBELLES_FORME_JURIDIQUE[client.formeJuridique] : null
                  }
                />
              </>
            ) : (
              <>
                <Ligne libelle="Prénom" valeur={client.prenom} />
                <Ligne libelle="Nom" valeur={client.nomFamille} />
                <Ligne
                  libelle="Date de naissance"
                  valeur={client.dateNaissance ? formaterDate(client.dateNaissance) : null}
                />
                <Ligne libelle="Sexe" valeur={client.sexe ? sexe[client.sexe] : null} />
              </>
            )}
            <Ligne libelle="E-mail" valeur={client.email} />
            <Ligne libelle="Téléphone" valeur={client.telephone} />
            <Ligne libelle="Adresse" valeur={adresse || null} />
            <Ligne libelle="Langue" valeur={LIBELLES_LANGUE[client.langue]} />
            <Ligne libelle="Remarques" valeur={client.remarques} />
            <Ligne
              libelle="Créé le"
              valeur={`${formaterDate(client.createdAt)}${client.creePar ? ` par ${client.creePar.prenom} ${client.creePar.nom}` : ""}`}
            />
          </dl>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Services par entité</CardTitle>
          <CardDescription>Relation du client avec chaque entité du groupe.</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="space-y-3" aria-label="Services par entité">
            {ORDRE_ENTITES.map((code) => {
              const relation = client.entites.find((e) => e.entite.code === code);
              const ui = ENTITES_UI[code];
              return (
                <li key={code} className={`border-l-4 pl-3 ${ui.couleurBordure}`}>
                  <p className="text-sm font-medium">
                    {ui.libelle}{" "}
                    {relation ? (
                      <Badge variant="outline">
                        {LIBELLES_STATUT_CLIENT_ENTITE[relation.statut]}
                      </Badge>
                    ) : (
                      <span className="text-muted-foreground text-xs">aucune relation</span>
                    )}
                  </p>
                  {relation ? (
                    <p className="text-muted-foreground text-sm">
                      {relation.services.length === 0
                        ? "Services à préciser"
                        : SERVICES_PAR_ENTITE[code]
                            .filter((s) => relation.services.includes(s.code))
                            .map((s) => s.libelle)
                            .join(", ")}
                      {relation.depuis ? ` · depuis le ${formaterDate(relation.depuis)}` : ""}
                      {relation.jusqua ? ` · jusqu'au ${formaterDate(relation.jusqua)}` : ""}
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Liens entre clients</CardTitle>
          <CardDescription>Dirigeants, sociétés du même groupe, famille.</CardDescription>
          {peutModifier ? (
            <CardAction>
              <FenetreLien
                clientId={client.id}
                recherche={rechercheLien}
                trouves={clientsTrouves.filter((c) => c.id !== client.id)}
                action={actions.ajouterLien}
              />
            </CardAction>
          ) : null}
        </CardHeader>
        <CardContent>
          {liens.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              Aucun lien avec un autre client.
              {peutModifier
                ? " « Lier un client » relie un dirigeant, une société ou un proche."
                : ""}
            </p>
          ) : (
            <ul className="divide-border divide-y" aria-label="Liens entre clients">
              {liens.map((l) => (
                <li key={l.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <span className="min-w-0 break-words">
                    <span className="text-muted-foreground">{l.libelle} : </span>
                    <Link href={`/clients/${l.autre.id}`} className="font-medium hover:underline">
                      {l.autre.nom}
                    </Link>{" "}
                    <span className="text-muted-foreground font-mono text-xs">
                      {l.autre.numeroGroupe}
                    </span>
                    {l.precision ? (
                      <span className="text-muted-foreground"> — {l.precision}</span>
                    ) : null}
                  </span>
                  {peutModifier ? (
                    <Confirmation
                      declencheur={{
                        libelle: `Retirer le lien avec ${l.autre.nom}`,
                        icone: <Trash2 aria-hidden="true" />,
                        variante: "ghost",
                        iconeSeule: true,
                      }}
                      titre="Retirer ce lien ?"
                      message={`Le lien « ${l.libelle} » avec ${l.autre.nom} (${l.autre.numeroGroupe}) sera supprimé des deux fiches.`}
                      action={actions.supprimerLien}
                      cache={
                        <>
                          <input type="hidden" name="clientId" value={client.id} />
                          <input type="hidden" name="id" value={l.id} />
                        </>
                      }
                      libelleConfirmer="Retirer le lien"
                      libelleEnCours="Retrait…"
                    />
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Identifiants externes</CardTitle>
          <CardDescription>
            Numéros du client dans Brokinsoft, Abacus, Odoo et Zammad. Ceux issus des
            synchronisations (phase 2) ne se modifient pas ici.
          </CardDescription>
          {peutModifier ? (
            <CardAction>
              <Fenetre
                declencheur={{ libelle: "Identifiant", icone: <Plus aria-hidden="true" /> }}
                titre="Ajouter un identifiant externe"
                description="Le numéro de ce client dans un autre logiciel du groupe."
                action={actions.ajouterIdentifiant}
                cache={<input type="hidden" name="clientId" value={client.id} />}
                libelleValider="Ajouter l'identifiant"
                libelleEnCours="Ajout…"
              >
                <div className="space-y-1">
                  <Label htmlFor="ident-systeme">Système</Label>
                  <NativeSelect id="ident-systeme" name="systeme" className="w-full" required>
                    {SYSTEMES_EXTERNES.map((s) => (
                      <NativeSelectOption key={s} value={s}>
                        {LIBELLES_SYSTEME_EXTERNE[s]}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="ident-identifiant">Identifiant</Label>
                  <Input
                    id="ident-identifiant"
                    name="identifiant"
                    required
                    maxLength={64}
                    pattern="[\w.\-\/]+"
                    title="Lettres, chiffres, point, tiret, trait bas et barre oblique, sans espace"
                    autoComplete="off"
                    spellCheck={false}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="ident-entite">Entité (facultatif)</Label>
                  <NativeSelect id="ident-entite" name="entite" className="w-full">
                    <NativeSelectOption value="">—</NativeSelectOption>
                    {ORDRE_ENTITES.filter((c) => entitesUtilisateur.includes(c)).map((c) => (
                      <NativeSelectOption key={c} value={c}>
                        {ENTITES_UI[c].libelle}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </div>
              </Fenetre>
            </CardAction>
          ) : null}
        </CardHeader>
        <CardContent>
          {client.identifiantsExternes.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              Aucun identifiant externe.
              {peutModifier
                ? " « Identifiant » ajoute le numéro du client dans un autre logiciel du groupe."
                : ""}
            </p>
          ) : (
            <ul className="divide-border divide-y" aria-label="Liste des identifiants externes">
              {client.identifiantsExternes.map((i) => (
                <li key={i.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <span className="min-w-0">
                    <span className="font-medium">{LIBELLES_SYSTEME_EXTERNE[i.systeme]}</span>{" "}
                    <code className="text-xs break-all">{i.identifiant}</code>
                    {i.entite ? (
                      <span className="text-muted-foreground">
                        {" "}
                        · {ENTITES_UI[i.entite.code].libelle}
                      </span>
                    ) : null}
                    {i.source === "synchronisation" ? (
                      <Badge variant="outline" className="ml-2">
                        synchronisé
                      </Badge>
                    ) : null}
                  </span>
                  {peutModifier && i.source === "saisie" ? (
                    <Confirmation
                      declencheur={{
                        libelle: `Retirer l'identifiant ${i.identifiant}`,
                        icone: <Trash2 aria-hidden="true" />,
                        variante: "ghost",
                        iconeSeule: true,
                      }}
                      titre="Retirer cet identifiant ?"
                      message={`L'identifiant ${LIBELLES_SYSTEME_EXTERNE[i.systeme]} ${i.identifiant} sera supprimé de la fiche.`}
                      action={actions.supprimerIdentifiant}
                      cache={
                        <>
                          <input type="hidden" name="clientId" value={client.id} />
                          <input type="hidden" name="id" value={i.id} />
                        </>
                      }
                      libelleConfirmer="Retirer l'identifiant"
                      libelleEnCours="Retrait…"
                    />
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
