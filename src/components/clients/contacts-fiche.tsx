import Link from "next/link";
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
            <details className="border-border rounded-lg border p-3">
              <summary className="cursor-pointer text-sm font-medium">Nouveau contact</summary>
              <form action={actions.creer} className="mt-3 space-y-3">
                <input type="hidden" name="clientId" value={clientId} />
                <ChampsContact prefixe="nouveau" />
                <LienContact prefixe="nouveau" />
                <Button type="submit" variant="outline">
                  Ajouter le contact
                </Button>
              </form>
            </details>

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

function ChampsContact({ prefixe, valeurs }: { prefixe: string; valeurs?: Valeurs }) {
  const champ = (nom: keyof Valeurs, libelle: string, props: Record<string, unknown> = {}) => (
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
  return (
    <div className="grid gap-3 md:grid-cols-3">
      {champ("prenom", "Prénom")}
      {champ("nom", "Nom", { required: true })}
      {champ("fonction", "Fonction")}
      {champ("email", "E-mail", { type: "email", maxLength: 200 })}
      {champ("telephone", "Téléphone", { type: "tel", maxLength: 30 })}
      {champ("mobile", "Mobile", { type: "tel", maxLength: 30 })}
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
      <div className="space-y-1 md:col-span-2">
        <Label htmlFor={`${prefixe}-remarque`}>Remarque</Label>
        <Input
          id={`${prefixe}-remarque`}
          name="remarque"
          defaultValue={valeurs?.remarque ?? ""}
          maxLength={500}
        />
      </div>
    </div>
  );
}
