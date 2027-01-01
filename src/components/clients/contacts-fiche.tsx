import Link from "next/link";
import { Link2, Pencil, Search, Trash2, UserPlus } from "lucide-react";
import { FenetreGuidee } from "@/components/ui/fenetre-guidee";
import { Fenetre } from "@/components/ui/fenetre";
import { Confirmation } from "@/components/ui/confirmation";
import { BoutonEnvoi } from "@/components/ui/bouton-envoi";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FenetreRecherche } from "@/components/clients/fenetre-recherche";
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
  /** Ouvre la fenêtre « Nouveau contact » au chargement (bandeau « Prochaine étape »). */
  ouvrirAjout?: boolean;
  actions: {
    creer: Action;
    lier: Action;
    /** Coordonnées et rôle pour ce client (fenêtre « Modifier »). */
    modifier: Action;
    definirPrincipal: Action;
    retirer: Action;
  };
};

/**
 * Bloc « Contacts » de la fiche client (FMS lot 1, étape 1.7) : visible de
 * toutes les entités du client ; ajout, lien d'un contact existant, contact
 * principal, avec `contact.gerer`. Lecture d'abord : ajout, lien et
 * modification s'ouvrent dans des fenêtres ; le retrait se confirme.
 */
export function ContactsFiche({
  clientId,
  contacts,
  peutGerer,
  recherche,
  trouves,
  ouvrirAjout = false,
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
          <p className="text-muted-foreground text-sm">
            Aucun contact pour ce client.
            {peutGerer
              ? " Ajoutez-en un ou liez un contact déjà connu avec les boutons ci-dessous."
              : ""}
          </p>
        ) : (
          <ul className="divide-border divide-y" aria-label="Contacts du client">
            {contacts.map((l) => {
              const c = l.contact;
              const nom = nomContact(c);
              return (
                <li key={l.id} className="space-y-2 py-3 text-sm">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-0.5 break-words">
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
                          <a
                            href={`mailto:${c.email}`}
                            className="[overflow-wrap:anywhere] hover:underline"
                          >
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
                      <div className="flex shrink-0 flex-wrap items-center gap-1">
                        {l.principal ? null : (
                          <form action={actions.definirPrincipal}>
                            <input type="hidden" name="clientId" value={clientId} />
                            <input type="hidden" name="lienId" value={l.id} />
                            <BoutonEnvoi variant="ghost" size="sm">
                              Principal<span className="sr-only"> : {nom}</span>
                            </BoutonEnvoi>
                          </form>
                        )}
                        <Fenetre
                          declencheur={{
                            libelle: `Modifier ${nom}`,
                            icone: <Pencil aria-hidden="true" />,
                            variante: "ghost",
                            iconeSeule: true,
                          }}
                          titre={`Modifier ${nom}`}
                          description={
                            c.autresClients.length > 0
                              ? "Ces coordonnées valent aussi pour les autres clients du contact."
                              : undefined
                          }
                          action={actions.modifier}
                          cache={
                            <>
                              <input type="hidden" name="clientId" value={clientId} />
                              <input type="hidden" name="contactId" value={c.id} />
                              <input type="hidden" name="lienId" value={l.id} />
                            </>
                          }
                          libelleValider="Enregistrer le contact"
                          libelleEnCours="Enregistrement…"
                          large
                        >
                          <div className="space-y-1">
                            <Label htmlFor={`role-${l.id}`}>Rôle pour ce client</Label>
                            <ChoixRole id={`role-${l.id}`} defaut={l.role} />
                          </div>
                          <ChampsContact prefixe={`c-${l.id}`} valeurs={c} />
                        </Fenetre>
                        <Confirmation
                          declencheur={{
                            libelle: `Retirer ${nom}`,
                            icone: <Trash2 aria-hidden="true" />,
                            variante: "ghost",
                            iconeSeule: true,
                          }}
                          titre="Retirer ce contact de la fiche ?"
                          message={
                            c.autresClients.length > 0
                              ? `${nom} ne sera plus contact de ce client, mais restera lié à ses autres clients.`
                              : `${nom} ne sera plus contact de ce client. Le contact, lié à aucun autre client, sera effacé.`
                          }
                          action={actions.retirer}
                          cache={
                            <>
                              <input type="hidden" name="clientId" value={clientId} />
                              <input type="hidden" name="lienId" value={l.id} />
                            </>
                          }
                          libelleConfirmer="Retirer le contact"
                          libelleEnCours="Retrait…"
                        />
                      </div>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {peutGerer ? (
          <>
            <div className="flex flex-wrap gap-2">
              <FenetreGuidee
                // Clé liée à `?ajouter=contact` : le lien du bandeau (navigation sur la
                // même page) remonte la fenêtre, qui s'ouvre alors d'elle-même.
                key={ouvrirAjout ? "ajout" : "fiche"}
                libelleOuvrir="Ajouter un contact"
                iconeOuvrir={<UserPlus aria-hidden="true" />}
                varianteOuvrir={ouvrirAjout ? "default" : "outline"}
                ouvrirAuChargement={ouvrirAjout}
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
                        <Champ
                          prefixe="nouveau"
                          nom="nom"
                          libelle="Nom"
                          props={{ required: true }}
                        />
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
                          props={PROPS_TELEPHONE}
                        />
                        <Champ
                          prefixe="nouveau"
                          nom="mobile"
                          libelle="Mobile"
                          props={PROPS_TELEPHONE}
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

              <FenetreRecherche
                key={recherche ?? ""}
                declencheur={{
                  libelle: "Lier un contact existant",
                  icone: <Link2 aria-hidden="true" />,
                }}
                titre="Lier un contact existant"
                description="Un contact déjà connu d'un autre client (fiduciaire précédente, gérant…)."
                ouvrirAuChargement={Boolean(recherche)}
              >
                <form method="get" className="flex flex-wrap items-end gap-2" role="search">
                  <input type="hidden" name="onglet" value="apercu" />
                  <div className="min-w-48 flex-1 space-y-1">
                    <Label htmlFor="recherche-contact">Nom ou e-mail du contact</Label>
                    <Input
                      id="recherche-contact"
                      name="contact"
                      defaultValue={recherche ?? ""}
                      required
                      minLength={2}
                      maxLength={100}
                      placeholder="Nom ou e-mail"
                    />
                  </div>
                  <Button type="submit" variant="outline">
                    <Search aria-hidden="true" />
                    Chercher
                  </Button>
                </form>
                {recherche ? (
                  trouves.length === 0 ? (
                    <p className="text-muted-foreground text-sm">
                      Aucun contact trouvé parmi ceux des clients que vous voyez.
                    </p>
                  ) : (
                    <ul
                      className="divide-border max-h-80 divide-y overflow-y-auto"
                      aria-label="Contacts trouvés"
                    >
                      {trouves.map((t) => (
                        <li key={t.id} className="py-2 text-sm">
                          <form
                            action={actions.lier}
                            className="flex flex-wrap items-center justify-between gap-2"
                          >
                            <input type="hidden" name="clientId" value={clientId} />
                            <input type="hidden" name="contactId" value={t.id} />
                            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                              <span className="font-medium">{nomContact(t)}</span>
                              {t.email ? (
                                <span className="text-muted-foreground"> · {t.email}</span>
                              ) : null}
                              <span className="text-muted-foreground">
                                {" "}
                                · {t.clients.join(", ")}
                              </span>
                            </span>
                            <span className="flex items-center gap-2">
                              <Label htmlFor={`lier-role-${t.id}`} className="sr-only">
                                Rôle de {nomContact(t)}
                              </Label>
                              <ChoixRole id={`lier-role-${t.id}`} />
                              <BoutonEnvoi size="sm" libelleEnCours="Lien…">
                                Lier<span className="sr-only"> {nomContact(t)}</span>
                              </BoutonEnvoi>
                            </span>
                          </form>
                        </li>
                      ))}
                    </ul>
                  )
                ) : null}
              </FenetreRecherche>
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

/** Même règle que le schéma serveur (`schemaChampsContact`). */
const PROPS_TELEPHONE = {
  type: "tel",
  maxLength: 30,
  pattern: "\\+?[0-9 \\(\\)\\.\\/\\-]{6,}",
  title:
    "Chiffres, espaces et + ( ) . / - seulement, 6 caractères au moins (ex. +41 21 555 12 34).",
};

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
      <Champ {...v} nom="telephone" libelle="Téléphone" props={PROPS_TELEPHONE} />
      <Champ {...v} nom="mobile" libelle="Mobile" props={PROPS_TELEPHONE} />
      <ChoixLangue {...v} />
      <div className="md:col-span-2">
        <Champ {...v} nom="remarque" libelle="Remarque" props={{ maxLength: 500 }} />
      </div>
    </div>
  );
}
