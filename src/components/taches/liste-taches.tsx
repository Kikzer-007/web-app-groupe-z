import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ENTITES_UI } from "@/lib/auth/libelles";
import { formaterDate, nomCollaborateur } from "@/lib/format";
import {
  aujourdhuiUtc,
  estEchue,
  LIBELLES_PRIORITE,
  LIBELLES_STATUT_TACHE,
  LIBELLES_TRANSITION,
  transitionsDepuis,
  trierTaches,
} from "@/lib/taches/regles";
import type { TacheChargee } from "@/lib/taches/service";

/**
 * Liste de tâches avec boutons de transition (chaque bouton est un formulaire :
 * fonctionne sans JavaScript). Échues en premier, puis par échéance.
 */
export function ListeTaches({
  taches,
  libelle,
  retour,
  action,
  peutGerer,
  afficherClient = true,
  vide = "Aucune tâche.",
}: {
  taches: readonly TacheChargee[];
  libelle: string;
  retour: string;
  action: (formData: FormData) => Promise<void>;
  peutGerer: boolean;
  afficherClient?: boolean;
  vide?: string;
}) {
  const aujourdhui = aujourdhuiUtc();
  const triees = trierTaches(taches, aujourdhui);
  if (triees.length === 0) {
    return <p className="text-muted-foreground text-sm">{vide}</p>;
  }
  return (
    <ul className="divide-border divide-y" aria-label={libelle}>
      {triees.map((t) => {
        const echue = estEchue(t, aujourdhui);
        return (
          <li key={t.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
            <div className="min-w-0 text-sm">
              <p className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{t.titre}</span>
                <Badge variant={t.statut === "terminee" ? "secondary" : "outline"}>
                  {LIBELLES_STATUT_TACHE[t.statut]}
                </Badge>
                {t.priorite === "haute" ? (
                  <Badge variant="destructive">Priorité haute</Badge>
                ) : null}
                {echue ? <Badge variant="destructive">Échue</Badge> : null}
              </p>
              <p className="text-muted-foreground text-xs">
                {t.echeance ? `Échéance ${formaterDate(t.echeance)}` : "Sans échéance"}
                {" · priorité "}
                {LIBELLES_PRIORITE[t.priorite].toLowerCase()}
                {" · "}
                {nomCollaborateur(t.responsable)}
                {t.creePar && t.creePar.id !== t.responsable?.id
                  ? ` (confiée par ${nomCollaborateur(t.creePar)})`
                  : ""}
                {t.declenchement ? ` (règle « ${t.declenchement.regle.libelle} »)` : ""}
                {t.entite ? ` · ${ENTITES_UI[t.entite.code].libelle}` : " · groupe"}
                {afficherClient && t.client ? (
                  <>
                    {" · "}
                    <Link href={`/clients/${t.client.id}`} className="underline">
                      {t.client.nom}
                    </Link>
                  </>
                ) : null}
              </p>
              {t.description ? (
                <p className="mt-1 text-sm whitespace-pre-line">{t.description}</p>
              ) : null}
            </div>
            {peutGerer ? (
              <div className="flex flex-wrap gap-1">
                {transitionsDepuis(t.statut).map((vers) => (
                  <form key={vers} action={action}>
                    <input type="hidden" name="retour" value={retour} />
                    <input type="hidden" name="tacheId" value={t.id} />
                    <input type="hidden" name="statut" value={vers} />
                    <Button
                      type="submit"
                      size="sm"
                      variant={vers === "annulee" ? "ghost" : "outline"}
                    >
                      {LIBELLES_TRANSITION[vers]}
                      <span className="sr-only"> la tâche {t.titre}</span>
                    </Button>
                  </form>
                ))}
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
