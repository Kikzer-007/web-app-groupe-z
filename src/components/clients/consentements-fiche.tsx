import { Plus, Printer } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { BoutonEnvoi } from "@/components/ui/bouton-envoi";
import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Fenetre } from "@/components/ui/fenetre";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import type { FicheClient } from "@/lib/clients/fiche";
import { LIBELLES_STATUT_CONSENTEMENT } from "@/lib/clients/referentiels";
import {
  aujourdhuiUtc,
  codesProposables,
  LIBELLES_CODE_CONSENTEMENT,
  versionEnVigueur,
  type TexteEnVigueur,
} from "@/lib/consentements/regles";
import { formaterDate, formaterDateHeure } from "@/lib/format";

type Actions = {
  creer: (formData: FormData) => Promise<void>;
  signer: (formData: FormData) => Promise<void>;
  refuser: (formData: FormData) => Promise<void>;
  revoquer: (formData: FormData) => Promise<void>;
};

const VARIANT: Record<string, "secondary" | "destructive" | "outline"> = {
  signe: "secondary",
  refuse: "destructive",
  revoque: "destructive",
  a_signer: "outline",
};

/**
 * Onglet Consentements : liste des consentements du client (version du texte
 * figée, dates, auteur), impression du PDF, enregistrement du résultat papier
 * (signé, refusé, révoqué) et lancement d'un nouveau consentement (fenêtre).
 */
export function ConsentementsFiche({
  client,
  textes,
  peutGerer,
  actions,
}: {
  client: FicheClient;
  textes: readonly (TexteEnVigueur & { titre: string })[];
  peutGerer: boolean;
  actions: Actions;
}) {
  const aujourdhui = aujourdhuiUtc().toISOString().slice(0, 10);
  const proposables = codesProposables(client.consentements, textes);
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Consentements</CardTitle>
          <CardDescription>
            Signature sur papier : imprimez le PDF, faites-le signer, puis enregistrez le résultat.
            La version du texte signée est figée sur chaque ligne. Le scan du document signé pourra
            être joint depuis l&apos;onglet Documents (catégorie « Consentement »).
          </CardDescription>
          {peutGerer && proposables.length > 0 ? (
            <CardAction>
              <Fenetre
                declencheur={{
                  libelle: "Nouveau consentement",
                  icone: <Plus aria-hidden="true" />,
                  variante: "default",
                }}
                titre="Nouveau consentement"
                description="Le texte en vigueur est choisi automatiquement ; un consentement déjà en attente ou signé sur la version en vigueur n'est pas proposé."
                action={actions.creer}
                cache={<input type="hidden" name="clientId" value={client.id} />}
                libelleValider="Créer le consentement"
                libelleEnCours="Création…"
              >
                <div className="space-y-1">
                  <Label htmlFor="consentement-code">Texte</Label>
                  <NativeSelect id="consentement-code" name="code" className="w-full" required>
                    {proposables.map((code) => (
                      <NativeSelectOption key={code} value={code}>
                        {LIBELLES_CODE_CONSENTEMENT[code]} (v{versionEnVigueur(textes, code)})
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </div>
              </Fenetre>
            </CardAction>
          ) : peutGerer && client.consentements.length > 0 ? (
            <p className="text-muted-foreground text-xs">
              Chaque texte en vigueur est déjà en attente ou signé : rien de nouveau à proposer.
            </p>
          ) : null}
        </CardHeader>
        <CardContent>
          {client.consentements.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              Aucun consentement.
              {peutGerer && proposables.length > 0
                ? " « Nouveau consentement » prépare le texte à faire signer."
                : ""}
            </p>
          ) : (
            <ul className="divide-border divide-y" aria-label="Consentements">
              {client.consentements.map((c) => {
                const enVigueur = versionEnVigueur(textes, c.texte.code);
                const aRenouveler =
                  c.statut === "signe" && enVigueur !== null && c.texte.version < enVigueur;
                const idForm = `consentement-${c.id}`;
                return (
                  <li key={c.id} className="space-y-3 py-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1 text-sm break-words">
                        <p className="font-medium">
                          {c.texte.titre}{" "}
                          <span className="text-muted-foreground font-normal">
                            · version {c.texte.version}
                          </span>
                        </p>
                        <p className="text-muted-foreground text-xs">
                          Créé le {formaterDateHeure(c.createdAt)}
                          {c.imprimeLe ? ` · imprimé le ${formaterDateHeure(c.imprimeLe)}` : ""}
                          {c.signeLe ? ` · signé le ${formaterDate(c.signeLe)}` : ""}
                          {c.refuseLe ? ` · refusé le ${formaterDate(c.refuseLe)}` : ""}
                          {c.revoqueLe ? ` · révoqué le ${formaterDate(c.revoqueLe)}` : ""}
                          {c.enregistrePar
                            ? ` · ${c.enregistrePar.prenom} ${c.enregistrePar.nom}`
                            : ""}
                        </p>
                        {c.motifRevocation ? (
                          <p className="mt-1 text-xs">
                            Motif de la révocation : {c.motifRevocation}
                          </p>
                        ) : null}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {aRenouveler ? <Badge variant="destructive">À renouveler</Badge> : null}
                        <Badge variant={VARIANT[c.statut] ?? "outline"}>
                          {LIBELLES_STATUT_CONSENTEMENT[c.statut]}
                        </Badge>
                        {peutGerer ? (
                          <a
                            href={`/api/clients/${client.id}/consentements/${c.id}/pdf`}
                            target="_blank"
                            rel="noopener"
                            className={buttonVariants({ variant: "outline", size: "sm" })}
                          >
                            <Printer aria-hidden="true" />
                            Imprimer le PDF
                            <span className="sr-only">
                              {" "}
                              du consentement {c.texte.titre} version {c.texte.version} (nouvel
                              onglet)
                            </span>
                          </a>
                        ) : null}
                      </div>
                    </div>

                    {peutGerer && c.statut === "a_signer" ? (
                      <div className="grid gap-3 md:grid-cols-2">
                        <form
                          action={actions.signer}
                          className="border-border flex flex-wrap items-end gap-3 rounded-lg border p-3"
                        >
                          <input type="hidden" name="clientId" value={client.id} />
                          <input type="hidden" name="consentementId" value={c.id} />
                          <div className="space-y-1">
                            <Label htmlFor={`${idForm}-signe-le`}>Signé le</Label>
                            <Input
                              id={`${idForm}-signe-le`}
                              name="signeLe"
                              type="date"
                              required
                              max={aujourdhui}
                              defaultValue={aujourdhui}
                            />
                          </div>
                          <BoutonEnvoi variant="outline" libelleEnCours="Enregistrement…">
                            Enregistrer la signature
                            <span className="sr-only"> de {c.texte.titre}</span>
                          </BoutonEnvoi>
                        </form>
                        <form
                          action={actions.refuser}
                          className="border-border flex flex-wrap items-end gap-3 rounded-lg border p-3"
                        >
                          <input type="hidden" name="clientId" value={client.id} />
                          <input type="hidden" name="consentementId" value={c.id} />
                          <div className="space-y-1">
                            <Label htmlFor={`${idForm}-refuse-le`}>Refusé le</Label>
                            <Input
                              id={`${idForm}-refuse-le`}
                              name="refuseLe"
                              type="date"
                              required
                              max={aujourdhui}
                              defaultValue={aujourdhui}
                            />
                          </div>
                          <BoutonEnvoi variant="ghost" libelleEnCours="Enregistrement…">
                            Enregistrer le refus
                            <span className="sr-only"> de {c.texte.titre}</span>
                          </BoutonEnvoi>
                        </form>
                      </div>
                    ) : null}

                    {peutGerer && c.statut === "signe" ? (
                      <form
                        action={actions.revoquer}
                        className="border-border grid gap-3 rounded-lg border p-3 md:grid-cols-[auto_1fr_auto]"
                      >
                        <input type="hidden" name="clientId" value={client.id} />
                        <input type="hidden" name="consentementId" value={c.id} />
                        <div className="space-y-1">
                          <Label htmlFor={`${idForm}-revoque-le`}>Révoqué le</Label>
                          <Input
                            id={`${idForm}-revoque-le`}
                            name="revoqueLe"
                            type="date"
                            required
                            min={c.signeLe ? c.signeLe.toISOString().slice(0, 10) : undefined}
                            max={aujourdhui}
                            defaultValue={aujourdhui}
                            title="Entre la date de signature et aujourd'hui"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label htmlFor={`${idForm}-motif`}>Motif de la révocation</Label>
                          <Textarea
                            id={`${idForm}-motif`}
                            name="motif"
                            required
                            minLength={3}
                            maxLength={500}
                            rows={2}
                          />
                        </div>
                        <div className="flex items-end">
                          <BoutonEnvoi variant="destructive" libelleEnCours="Révocation…">
                            Révoquer
                            <span className="sr-only"> {c.texte.titre}</span>
                          </BoutonEnvoi>
                        </div>
                      </form>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
