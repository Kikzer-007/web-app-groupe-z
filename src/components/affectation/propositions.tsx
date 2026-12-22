import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { libelleDisponibilite, type Candidat } from "@/lib/affectation/regles";

/**
 * Propositions d'affectation (FMS lot 4, étape 4.3 ; L4-6) : niveau et
 * disponibilité de chaque personne, sans rien décider. « Proposer » remplit
 * le formulaire voisin ; l'utilisateur valide lui-même.
 */
export function Propositions({
  id,
  candidats,
  lien,
  titre = "Propositions",
  sansPrestation = false,
  aide,
}: {
  id: string;
  candidats: readonly Candidat[];
  /** Lien qui présélectionne la personne dans le formulaire. Sans lien : liste seule. */
  lien?: (utilisateurId: string) => string;
  titre?: string;
  sansPrestation?: boolean;
  /** Phrase d'aide, à la place de celle de l'affectation. */
  aide?: string;
}) {
  return (
    <section aria-labelledby={id} className="bg-muted/40 space-y-2 rounded-lg p-3 text-sm">
      <h3 id={id} className="font-medium">
        {titre}
      </h3>
      <p className="text-muted-foreground text-xs">
        {aide ??
          (sansPrestation
            ? "Aucune prestation connue : les membres de l'équipe, par disponibilité."
            : "Équipe du responsable d'abord, puis niveau de compétence et heures libres. Le choix reste le vôtre.")}
      </p>
      {candidats.length === 0 ? (
        <p className="text-muted-foreground">Personne à proposer.</p>
      ) : (
        <ol className="divide-y">
          {candidats.map((c) => {
            const dispo = libelleDisponibilite(c);
            return (
              <li
                key={c.utilisateurId}
                className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2"
              >
                <span className="font-medium">
                  {c.prenom} {c.nom}
                </span>
                {c.memeEquipe ? <Badge variant="secondary">Même équipe</Badge> : null}
                {c.roleMandat ? <Badge variant="secondary">{c.roleMandat} du mandat</Badge> : null}
                {c.niveau ? (
                  <span className="text-muted-foreground text-xs">
                    {c.niveau.libelle} · {c.niveau.prestation}
                  </span>
                ) : null}
                {dispo ? <span className="text-muted-foreground text-xs">{dispo}</span> : null}
                {lien ? (
                  <Link
                    href={lien(c.utilisateurId)}
                    className="ml-auto text-xs font-medium hover:underline"
                    aria-label={`Proposer ${c.prenom} ${c.nom}`}
                  >
                    Proposer
                  </Link>
                ) : null}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
