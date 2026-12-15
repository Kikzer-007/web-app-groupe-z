import Link from "next/link";
import type { EntiteCode } from "@/generated/prisma/enums";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
import { LIBELLES_LIEN_INVERSE, SYSTEMES_EXTERNES, TYPES_LIEN } from "@/lib/clients/schema-fiche";
import { formaterDate } from "@/lib/format";

type Actions = {
  ajouterLien: (formData: FormData) => Promise<void>;
  supprimerLien: (formData: FormData) => Promise<void>;
  ajouterIdentifiant: (formData: FormData) => Promise<void>;
  supprimerIdentifiant: (formData: FormData) => Promise<void>;
};

function Ligne({ libelle, valeur }: { libelle: string; valeur: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[9rem_1fr] gap-2 py-1 text-sm">
      <dt className="text-muted-foreground">{libelle}</dt>
      <dd>{valeur ?? <span className="text-muted-foreground">—</span>}</dd>
    </div>
  );
}

/** Onglet Aperçu : coordonnées, services par entité, liens entre clients, identifiants externes. */
export function ApercuFiche({
  client,
  peutModifier,
  entitesUtilisateur,
  actions,
}: {
  client: FicheClient;
  peutModifier: boolean;
  entitesUtilisateur: readonly EntiteCode[];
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
        </CardHeader>
        <CardContent className="space-y-4">
          {liens.length === 0 ? (
            <p className="text-muted-foreground text-sm">Aucun lien.</p>
          ) : (
            <ul className="divide-border divide-y" aria-label="Liens entre clients">
              {liens.map((l) => (
                <li key={l.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <span>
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
                    <form action={actions.supprimerLien}>
                      <input type="hidden" name="clientId" value={client.id} />
                      <input type="hidden" name="id" value={l.id} />
                      <Button type="submit" variant="ghost" size="sm">
                        Retirer<span className="sr-only"> le lien avec {l.autre.nom}</span>
                      </Button>
                    </form>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
          {peutModifier ? (
            <form
              action={actions.ajouterLien}
              className="border-border grid gap-3 rounded-lg border p-3 md:grid-cols-[1fr_1fr_1fr_auto]"
            >
              <input type="hidden" name="clientId" value={client.id} />
              <div className="space-y-1">
                <Label htmlFor="lien-type">Type de lien</Label>
                <NativeSelect id="lien-type" name="type" className="w-full" required>
                  {TYPES_LIEN.map((t) => (
                    <NativeSelectOption key={t} value={t}>
                      {LIBELLES_TYPE_LIEN[t]}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </div>
              <div className="space-y-1">
                <Label htmlFor="lien-cible">N° groupe de l&apos;autre client</Label>
                <Input
                  id="lien-cible"
                  name="cible"
                  placeholder="Z-000123"
                  required
                  pattern="(Z-?)?[0-9]{1,6}"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="lien-libelle">Précision</Label>
                <Input id="lien-libelle" name="libelle" maxLength={120} placeholder="facultatif" />
              </div>
              <div className="flex items-end">
                <Button type="submit" variant="outline">
                  Ajouter le lien
                </Button>
              </div>
            </form>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Identifiants externes</CardTitle>
          <CardDescription>
            Numéros du client dans Brokinsoft, Abacus, Odoo et Zammad. Ceux issus des
            synchronisations (phase 2) ne se modifient pas ici.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {client.identifiantsExternes.length === 0 ? (
            <p className="text-muted-foreground text-sm">Aucun identifiant.</p>
          ) : (
            <ul className="divide-border divide-y" aria-label="Liste des identifiants externes">
              {client.identifiantsExternes.map((i) => (
                <li key={i.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <span>
                    <span className="font-medium">{LIBELLES_SYSTEME_EXTERNE[i.systeme]}</span>{" "}
                    <code className="text-xs">{i.identifiant}</code>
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
                    <form action={actions.supprimerIdentifiant}>
                      <input type="hidden" name="clientId" value={client.id} />
                      <input type="hidden" name="id" value={i.id} />
                      <Button type="submit" variant="ghost" size="sm">
                        Retirer<span className="sr-only"> l&apos;identifiant {i.identifiant}</span>
                      </Button>
                    </form>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
          {peutModifier ? (
            <form
              action={actions.ajouterIdentifiant}
              className="border-border grid gap-3 rounded-lg border p-3 md:grid-cols-[1fr_1fr_1fr_auto]"
            >
              <input type="hidden" name="clientId" value={client.id} />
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
                <Input id="ident-identifiant" name="identifiant" required maxLength={64} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="ident-entite">Entité</Label>
                <NativeSelect id="ident-entite" name="entite" className="w-full">
                  <NativeSelectOption value="">—</NativeSelectOption>
                  {ORDRE_ENTITES.filter((c) => entitesUtilisateur.includes(c)).map((c) => (
                    <NativeSelectOption key={c} value={c}>
                      {ENTITES_UI[c].libelle}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </div>
              <div className="flex items-end">
                <Button type="submit" variant="outline">
                  Ajouter l&apos;identifiant
                </Button>
              </div>
            </form>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
