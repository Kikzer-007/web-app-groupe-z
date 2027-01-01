import { Badge } from "@/components/ui/badge";
import { ENTITES_UI } from "@/lib/auth/libelles";
import type { chargerHistorique } from "@/lib/clients/fiche";
import { formaterDateHeure, nomCollaborateur } from "@/lib/format";
import { LIBELLES_TYPE_ACTIVITE } from "@/lib/taches/regles";

type Historique = Awaited<ReturnType<typeof chargerHistorique>>;

const LIBELLES_ACTION = {
  creation: "création",
  modification: "modification",
  suppression: "suppression",
} as const;

const LIBELLES_RESSOURCE: Record<string, string> = {
  client: "fiche",
  client_entite: "relation d'entité",
  client_lien: "lien entre clients",
  identifiant_externe: "identifiant externe",
  consentement: "consentement",
  activite: "activité",
  tache: "tâche",
  document: "document",
  affectation: "affectation",
  client_doublon_assume: "création malgré des fiches semblables",
};

/**
 * Onglet Historique : activités (données d'entité, filtrées par RLS) et
 * modifications issues du journal d'audit (chacun voit ses propres entrées ;
 * la direction et l'administration voient tout).
 */
export function HistoriqueFiche({
  historique,
  formulaireActivite,
}: {
  historique: Historique;
  /** Bouton d'ajout (fenêtre), rendu par la page quand l'utilisateur détient `activite.gerer`. */
  formulaireActivite?: React.ReactNode;
}) {
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section aria-labelledby="titre-activites" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="titre-activites" className="text-lg font-semibold">
            Activités
          </h2>
          {formulaireActivite}
        </div>
        {historique.activites.length === 0 ? (
          <p className="text-muted-foreground mt-2 text-sm">
            Aucune activité visible.
            {formulaireActivite ? " « Noter une activité » garde la trace d'un échange." : ""}
          </p>
        ) : (
          <ol className="mt-3 space-y-3" aria-label="Activités">
            {historique.activites.map((a) => (
              <li
                key={a.id}
                className={`min-w-0 border-l-4 pl-3 break-words ${a.entite ? ENTITES_UI[a.entite.code].couleurBordure : "border-border"}`}
              >
                <p className="text-sm">
                  <Badge variant="outline" className="mr-2">
                    {LIBELLES_TYPE_ACTIVITE[a.type]}
                  </Badge>
                  <span className="font-medium">{a.titre}</span>
                </p>
                <p className="text-muted-foreground text-xs">
                  {formaterDateHeure(a.date)} · {nomCollaborateur(a.auteur)}
                  {a.entite ? ` · ${ENTITES_UI[a.entite.code].libelle}` : " · groupe"}
                </p>
                {a.contenu ? <p className="mt-1 text-sm whitespace-pre-line">{a.contenu}</p> : null}
              </li>
            ))}
          </ol>
        )}
      </section>
      <section aria-labelledby="titre-journal">
        <h2 id="titre-journal" className="text-lg font-semibold">
          Modifications
        </h2>
        <p className="text-muted-foreground mt-1 text-xs">
          Journal d&apos;audit : vous voyez vos propres modifications ; la direction voit celles de
          tous.
        </p>
        {historique.journal.length === 0 ? (
          <p className="text-muted-foreground mt-2 text-sm">Aucune modification visible.</p>
        ) : (
          <ol className="divide-border mt-3 divide-y" aria-label="Modifications">
            {historique.journal.map((j) => (
              <li key={j.id} className="py-2 text-sm">
                <span className="text-muted-foreground font-mono text-xs">
                  {formaterDateHeure(j.horodatage)}
                </span>{" "}
                {LIBELLES_ACTION[j.action as keyof typeof LIBELLES_ACTION] ?? j.action} —{" "}
                {LIBELLES_RESSOURCE[j.ressource] ?? j.ressource}
                <span className="text-muted-foreground">
                  {" · "}
                  {j.utilisateur
                    ? `${j.utilisateur.prenom} ${j.utilisateur.nom}`
                    : (j.acteurLibelle ?? j.acteurType)}
                  {j.entite ? ` · ${ENTITES_UI[j.entite.code].libelle}` : ""}
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
