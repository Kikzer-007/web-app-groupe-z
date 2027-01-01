import Link from "next/link";
import { Pencil } from "lucide-react";
import type { EntiteCode } from "@/generated/prisma/enums";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { ENTITES_UI, ORDRE_ENTITES } from "@/lib/auth/libelles";
import type { FicheClient } from "@/lib/clients/fiche";
import { LIBELLES_STATUT_CLIENT, LIBELLES_SYSTEME_EXTERNE } from "@/lib/clients/referentiels";
import { etatConsentement, libelleEtat, type TexteEnVigueur } from "@/lib/consentements/regles";
import { formaterDate, initiales } from "@/lib/format";
import { calculerPotentiel } from "@/lib/potentiel/score";
import { BadgesEntites } from "./badges-entites";
import { PotentielFiche } from "./potentiel-fiche";

/**
 * En-tête de la fiche client groupe : identité, statut, entités, identifiants
 * externes, conseillers par entité (ceux que l'appelant peut voir), état du
 * consentement au traitement des données.
 */
export function EnTeteFiche({
  client,
  textes,
  peutModifier,
  peutVoirPipeline,
}: {
  client: FicheClient;
  textes: readonly TexteEnVigueur[];
  peutModifier: boolean;
  peutVoirPipeline: boolean;
}) {
  const consentement = etatConsentement(client.consentements, textes, "traitement_donnees");
  const potentiel = calculerPotentiel(
    { type: client.type, formeJuridique: client.formeJuridique },
    client.entites.map((e) => ({ entite: e.entite.code, statut: e.statut, services: e.services })),
    client.opportunites.map((o) => ({ entite: o.entite.code, service: o.service })),
  );
  const conseillers = ORDRE_ENTITES.map((code) => ({
    code,
    personnes: client.affectations
      .filter((a) => a.entite.code === code)
      .sort(
        (a, b) =>
          (a.role === "conseiller_principal" ? -1 : 1) -
          (b.role === "conseiller_principal" ? -1 : 1),
      )
      .map(
        (a) =>
          `${a.utilisateur.prenom} ${a.utilisateur.nom}${a.role === "conseiller_principal" ? " (principal)" : ""}`,
      ),
  })).filter((c) => c.personnes.length > 0);
  const variantConsentement = (): "secondary" | "destructive" | "outline" =>
    consentement.statut === "aucun" ||
    consentement.statut === "refuse" ||
    consentement.statut === "revoque" ||
    (consentement.statut === "signe" && consentement.aRenouveler)
      ? "destructive"
      : consentement.statut === "signe"
        ? "secondary"
        : "outline";

  return (
    <header className="space-y-5 rounded-2xl bg-white p-6 shadow-[0_1px_2px_rgba(0,0,0,0.04)] ring-1 ring-black/5">
      <div className="flex flex-wrap items-center gap-5">
        <span
          aria-hidden="true"
          className="font-heading grid size-16 shrink-0 place-items-center rounded-2xl bg-(--module-clients-teinte) text-xl font-bold text-(--module-clients)"
        >
          {initiales(client.nom)}
        </span>
        <div className="min-w-0 flex-1">
          <h1 id="titre" className="text-3xl break-words">
            {client.nom}
          </h1>
          <div className="text-muted-foreground mt-2 flex flex-wrap items-center gap-2 text-sm">
            <span className="min-w-0 break-words">
              <span className="font-mono">{client.numeroGroupe}</span>
              {" · "}
              {client.type === "societe" ? (client.ide ?? "Société") : "Personne physique"}
              {client.localite
                ? ` · ${[client.npa, client.localite].filter(Boolean).join(" ")}`
                : ""}
            </span>
            <Badge variant={client.statut === "actif" ? "secondary" : "outline"}>
              {LIBELLES_STATUT_CLIENT[client.statut]}
            </Badge>
            <BadgesEntites
              relations={client.entites.map((e) => ({ code: e.entite.code, statut: e.statut }))}
              libelle="Entités du client"
            />
          </div>
        </div>
        {peutModifier && client.statut !== "efface" ? (
          <Link
            href={`/clients/${client.id}/modifier`}
            className={buttonVariants({ variant: "outline" })}
          >
            <Pencil aria-hidden="true" />
            Modifier
          </Link>
        ) : null}
      </div>

      <dl className="border-border grid gap-x-8 gap-y-3 border-t pt-4 text-sm md:grid-cols-3">
        <div className="min-w-0">
          <dt className="text-muted-foreground text-xs">Identifiants externes</dt>
          <dd>
            {client.identifiantsExternes.length === 0 ? (
              <span className="text-muted-foreground">Aucun</span>
            ) : (
              <ul className="flex flex-wrap gap-1" aria-label="Identifiants externes">
                {client.identifiantsExternes.map((i) => (
                  <li key={i.id} className="max-w-full">
                    <Badge
                      variant="outline"
                      className="max-w-full"
                      title={`${LIBELLES_SYSTEME_EXTERNE[i.systeme]} ${i.identifiant}${
                        i.entite ? ` · ${ENTITES_UI[i.entite.code as EntiteCode].libelle}` : ""
                      }`}
                    >
                      <span className="truncate">
                        {LIBELLES_SYSTEME_EXTERNE[i.systeme]} {i.identifiant}
                      </span>
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-muted-foreground text-xs">Conseillers</dt>
          <dd className="break-words">
            {conseillers.length === 0 ? (
              <span className="text-muted-foreground">Aucun conseiller visible</span>
            ) : (
              <ul aria-label="Conseillers par entité" className="space-y-0.5">
                {conseillers.map((c) => (
                  <li key={c.code}>
                    <span className="font-medium">{ENTITES_UI[c.code].libelle}</span>
                    {" : "}
                    {c.personnes.join(", ")}
                  </li>
                ))}
              </ul>
            )}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground text-xs">Consentement</dt>
          <dd>
            <Badge variant={variantConsentement()}>
              {libelleEtat(consentement)}
              {consentement.statut !== "aucun" && consentement.date
                ? ` · ${formaterDate(consentement.date)}`
                : ""}
            </Badge>
          </dd>
        </div>
      </dl>
      {client.statut !== "efface" ? (
        <PotentielFiche
          potentiel={potentiel}
          opportunites={client.opportunites}
          peutVoirPipeline={peutVoirPipeline}
        />
      ) : null}
    </header>
  );
}
