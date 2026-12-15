import Link from "next/link";
import { UserPlus } from "lucide-react";
import { FenetreGuidee } from "@/components/ui/fenetre-guidee";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import {
  LANGUES_CONTACT,
  LIBELLES_LANGUE,
  LIBELLES_ROLE_CONTACT,
  nomContact,
  ROLES_CONTACT,
} from "@/lib/contacts/regles";
import type { ContactDuClient, ContactTrouve } from "@/lib/contacts/service";

type Action = (formData: FormData) => Promise<void>;
type Props = {
  clientId: string;
  contacts: ContactDuClient[];
  peutGerer: boolean;
  recherche: string | undefined;
  trouves: ContactTrouve[];
  actions: {
    creer: Action;
    lier: Action;
    modifier: Action;
    changerRole: Action;
    definirPrincipal: Action;
    retirer: Action;
  };
};

/**
 * Bloc « Contacts » de la fiche client (FMS lot 1, étape 1.7) : visible de
 * toutes les entités du client ; ajout, lien d'un contact existant, contact
 * principal, avec `contact.gerer`.
 */
export function ContactsFiche({
  clientId,
  contacts,
  peutGerer,
  recherche,
  trouves,
  actions,
}: Props) {
  return (
    <Card id="contacts">
      <CardHeader>
        <CardTitle>Contacts</CardTitle>
        <CardDescription>
          Personnes à joindre chez le client (comptable, gérant, fiduciaire précédente…), communes à
          toutes les entités.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {contacts.length === 0 ? (
          <p className="text-muted-foreground text-sm">Aucun contact.</p>
        ) : (
          <ul className="divide-border divide-y" aria-label="Contacts du client">
            {contacts.map((l) => {
              const c = l.contact;
              const nom = nomContact(c);
              return (
                <li key={l.id} className="space-y-2 py-3 text-sm">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-0.5">
                      <p className="font-medium">
                        {nom}{" "}
                        {l.principal ? <Badge variant="secondary">Contact principal</Badge> : null}
                      </p>
                      <p className="text-muted-foreground">
                        {LIBELLES_ROLE_CONTACT[l.role]}
                        {c.fonction ? ` · ${c.fonction}` : ""} · {LIBELLES_LANGUE[c.langue]}
                      </p>
                      <p className="flex flex-wrap gap-x-3">
                        {c.email ? (
                          <a href={`mailto:${c.email}`} className="hover:underline">
                            {c.email}
                          </a>
                        ) : null}
                        {c.telephone ? <span>Tél. {c.telephone}</span> : null}
                        {c.mobile ? <span>Mobile {c.mobile}</span> : null}
                      </p>
                      {c.remarque ? <p className="text-muted-foreground">{c.remarque}</p> : null}
                      {c.autresClients.length > 0 ? (
                        <p className="text-muted-foreground">
                          Aussi contact de{" "}
                          {c.autresClients.map((a, i) => (
                            <span key={a.id}>
                              {i > 0 ? ", " : ""}
                              <Link href={`/clients/${a.id}`} className="hover:underline">
                                {a.nom}
                              </Link>
                            </span>
                          ))}
                        </p>
                      ) : null}
                    </div>
                    {peutGerer ? (
                      <div className="flex flex-wrap gap-1">
                        {l.principal ? null : (
                          <form action={actions.definirPrincipal}>
                            <input type="hidden" name="clientId" value={clientId} />
                            <input type="hidden" name="lienId" value={l.id} />
                            <Button type="submit" variant="ghost" size="sm">
                              Principal<span className="sr-only"> : {nom}</span>
                            </Button>
                          </form>
                        )}
                        <form action={actions.retirer}>
                          <input type="hidden" name="clientId" value={clientId} />
                          <input type="hidden" name="lienId" value={l.id} />
                          <Button type="submit" variant="ghost" size="sm">
                            Retirer<span className="sr-only"> {nom}</span>
                          </Button>
                        </form>
                      </div>
                    ) : null}
                  </div>
                  {peutGerer ? (
                    <details className="border-border rounded-lg border px-3 py-2">
                      <summary className="cursor-pointer">
                        Modifier<span className="sr-only"> {nom}</span>
                      </summary>
                      <form
                        action={actions.changerRole}
                        className="mt-3 flex flex-wrap items-end gap-2"
                      >
                        <input type="hidden" name="clientId" value={clientId} />
                        <input type="hidden" name="lienId" value={l.id} />
                        <div className="space-y-1">
                          <Label htmlFor={`role-${l.id}`}>Rôle pour ce client</Label>
                          <ChoixRole id={`role-${l.id}`} defaut={l.role} />
                        </div>
                        <Button type="submit" variant="outline" size="sm">
                          Changer le rôle
                        </Button>
                      </form>
                      <form action={actions.modifier} className="mt-3 space-y-3">
                        <input type="hidden" name="clientId" value={clientId} />
                        <input type="hidden" name="contactId" value={c.id} />
                        <ChampsContact prefixe={`c-${l.id}`} valeurs={c} />
                        {c.autresClients.length > 0 ? (
                          <p className="text-muted-foreground text-xs">
                            Ces coordonnées valent aussi pour les autres clients du contact.
                          </p>
                        ) : null}
                        <Button type="submit" variant="outline" size="sm">
                          Enregistrer le contact
                        </Button>
                      </form>
                    </details>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}

        {peutGerer ? (
          <>
            <FenetreGuidee
              libelleOuvrir="Ajouter un contact"
              iconeOuvrir={<UserPlus aria-hidden="true" />}
              titre="Nouveau contact"
              action={actions.creer}
              cache={<input type="hidden" name="clientId" value={clientId} />}
              libelleValider="Ajouter le contact"
              etapes={[
                {
                  titre: "Qui est-ce ?",
                  explication: "Le nom suffit ; le reste peut être ajouté plus tard.",
                  contenu: (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Champ prefixe="nouveau" nom="prenom" libelle="Prénom" />
                      <Champ prefixe="nouveau" nom="nom" libelle="Nom" props={{ required: true }} />
                      <div className="sm:col-span-2">
                        <Champ prefixe="nouveau" nom="fonction" libelle="Fonction (facultatif)" />
                      </div>
                    </div>
                  ),
                },
                {
                  titre: "Comment le joindre ?",
                  explication: "Tout est facultatif.",
                  contenu: (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="sm:col-span-2">
                        <Champ
                          prefixe="nouveau"
                          nom="email"
                          libelle="E-mail"
                          props={{ type: "email", maxLength: 200 }}
                        />
                      </div>
                      <Champ
                        prefixe="nouveau"
                        nom="telephone"
                        libelle="Téléphone"
                        props={{ type: "tel", maxLength: 30 }}
                      />
                      <Champ
                        prefixe="nouveau"
                        nom="mobile"
                        libelle="Mobile"
                        props={{ type: "tel", maxLength: 30 }}
                      />
                      <ChoixLangue prefixe="nouveau" />
                    </div>
                  ),
                },
                {
                  titre: "Quel est son rôle ?",
                  explication: "Cela aide vos collègues à savoir qui appeler.",
                  contenu: (
                    <div className="space-y-4">
                      <LienContact prefixe="nouveau" />
                      <Champ
                        prefixe="nouveau"
                        nom="remarque"
                        libelle="Remarque (facultatif)"
                        props={{ maxLength: 500 }}
                      />
                    </div>
                  ),
                },
              ]}
            />

            <div className="border-border space-y-3 rounded-lg border p-3">
              <form method="get" className="flex flex-wrap items-end gap-2" role="search">
                <input type="hidden" name="onglet" value="apercu" />
                <div className="space-y-1">
                  <Label htmlFor="recherche-contact">Lier un contact existant</Label>
                  <Input
                    id="recherche-contact"
                    name="contact"
                    defaultValue={recherche ?? ""}
                    minLength={2}
                    maxLength={100}
                    placeholder="Nom ou e-mail"
                  />
                </div>
                <Button type="submit" variant="outline">
                  Chercher
                </Button>
              </form>
              {recherche ? (
                trouves.length === 0 ? (
                  <p className="text-muted-foreground text-sm">
                    Aucun contact trouvé parmi ceux des clients que vous voyez.
                  </p>
                ) : (
                  <ul className="divide-border divide-y" aria-label="Contacts trouvés">
                    {trouves.map((t) => (
                      <li key={t.id} className="py-2 text-sm">
                        <form
                          action={actions.lier}
                          className="flex flex-wrap items-center justify-between gap-2"
                        >
                          <input type="hidden" name="clientId" value={clientId} />
                          <input type="hidden" name="contactId" value={t.id} />
                          <span>
                            <span className="font-medium">{nomContact(t)}</span>
                            {t.email ? (
                              <span className="text-muted-foreground"> · {t.email}</span>
                            ) : null}
                            <span className="text-muted-foreground"> · {t.clients.join(", ")}</span>
                          </span>
                          <span className="flex items-center gap-2">
                            <Label htmlFor={`lier-role-${t.id}`} className="sr-only">
                              Rôle de {nomContact(t)}
                            </Label>
                            <ChoixRole id={`lier-role-${t.id}`} />
                            <Button type="submit" variant="outline" size="sm">
                              Lier<span className="sr-only"> {nomContact(t)}</span>
                            </Button>
                          </span>
                        </form>
                      </li>
                    ))}
                  </ul>
                )
              ) : null}
            </div>
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}

function ChoixRole({ id, defaut = "autre" }: { id: string; defaut?: string }) {
  return (
    <NativeSelect id={id} name="role" defaultValue={defaut}>
      {ROLES_CONTACT.map((r) => (
        <NativeSelectOption key={r} value={r}>
          {LIBELLES_ROLE_CONTACT[r]}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
}

function LienContact({ prefixe }: { prefixe: string }) {
  return (
    <div className="flex flex-wrap items-end gap-4">
      <div className="space-y-1">
        <Label htmlFor={`${prefixe}-role`}>Rôle pour ce client</Label>
        <ChoixRole id={`${prefixe}-role`} />
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="principal" />
        Contact principal
      </label>
    </div>
  );
}

type Valeurs = {
  nom: string;
  prenom: string | null;
  fonction: string | null;
  email: string | null;
  telephone: string | null;
  mobile: string | null;
  langue: string;
  remarque: string | null;
};

function Champ({
  prefixe,
  nom,
  libelle,
  valeurs,
  props = {},
}: {
  prefixe: string;
  nom: keyof Valeurs;
  libelle: string;
  valeurs?: Valeurs;
  props?: Record<string, unknown>;
}) {
  return (
    <div className="space-y-1">
      <Label htmlFor={`${prefixe}-${nom}`}>{libelle}</Label>
      <Input
        id={`${prefixe}-${nom}`}
        name={nom}
        defaultValue={valeurs?.[nom] ?? ""}
        maxLength={100}
        {...props}
      />
    </div>
  );
}

function ChoixLangue({ prefixe, valeurs }: { prefixe: string; valeurs?: Valeurs }) {
  return (
    <div className="space-y-1">
      <Label htmlFor={`${prefixe}-langue`}>Langue</Label>
      <NativeSelect id={`${prefixe}-langue`} name="langue" defaultValue={valeurs?.langue ?? "fr"}>
        {LANGUES_CONTACT.map((l) => (
          <NativeSelectOption key={l} value={l}>
            {LIBELLES_LANGUE[l]}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </div>
  );
}

function ChampsContact({ prefixe, valeurs }: { prefixe: string; valeurs?: Valeurs }) {
  const v = { prefixe, valeurs };
  return (
    <div className="grid gap-3 md:grid-cols-3">
      <Champ {...v} nom="prenom" libelle="Prénom" />
      <Champ {...v} nom="nom" libelle="Nom" props={{ required: true }} />
      <Champ {...v} nom="fonction" libelle="Fonction" />
      <Champ {...v} nom="email" libelle="E-mail" props={{ type: "email", maxLength: 200 }} />
      <Champ {...v} nom="telephone" libelle="Téléphone" props={{ type: "tel", maxLength: 30 }} />
      <Champ {...v} nom="mobile" libelle="Mobile" props={{ type: "tel", maxLength: 30 }} />
      <ChoixLangue {...v} />
      <div className="md:col-span-2">
        <Champ {...v} nom="remarque" libelle="Remarque" props={{ maxLength: 500 }} />
      </div>
    </div>
  );
}
