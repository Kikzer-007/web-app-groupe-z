import Link from "next/link";
import {
  CalendarClock,
  Circle,
  CircleCheck,
  CircleDashed,
  CircleDot,
  CircleX,
  Hourglass,
  Timer,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ENTITES_UI } from "@/lib/auth/libelles";
import { formaterDate, initiales, nomCollaborateur } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  aujourdhuiUtc,
  estClose,
  estEchue,
  formaterDuree,
  joursDepuis,
  LIBELLES_PRIORITE,
  LIBELLES_STATUT_TACHE,
  libelleTransition,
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
    <ul className="divide-border -my-2 divide-y" aria-label={libelle}>
      {triees.map((t) => {
        const echue = estEchue(t, aujourdhui);
        const duJour =
          !echue &&
          t.echeance !== null &&
          t.echeance.getTime() === aujourdhui.getTime() &&
          (t.statut === "a_faire" || t.statut === "en_cours");
        const close = estClose(t.statut);
        const joursClient = t.attenteClientDepuis
          ? joursDepuis(aujourdhuiUtc(t.attenteClientDepuis), aujourdhui)
          : null;
        const IconeStatut = ICONES_STATUT[t.statut];
        return (
          <li key={t.id} className="flex flex-wrap items-start gap-3 py-3.5">
            <IconeStatut
              aria-hidden="true"
              className={cn(
                "mt-0.5 size-5 shrink-0",
                t.statut === "en_cours" && "text-(--module-taches)",
                t.statut === "terminee" && "text-(--module-pipeline)",
                (t.statut === "a_faire" || t.statut === "annulee" || t.statut === "en_attente") &&
                  "text-muted-foreground",
                t.statut === "attente_client" && "text-(--module-echeances)",
              )}
            />
            <div className="min-w-0 flex-1 text-sm">
              <p className="flex flex-wrap items-center gap-2">
                <Link
                  href={`/taches/${t.id}`}
                  className={cn(
                    "font-medium underline-offset-2 hover:underline",
                    close && "text-muted-foreground line-through decoration-1",
                  )}
                >
                  {t.titre}
                </Link>
                <Badge variant={t.statut === "terminee" ? "secondary" : "outline"}>
                  {LIBELLES_STATUT_TACHE[t.statut]}
                </Badge>
                {t.priorite === "haute" ? (
                  <Badge variant="destructive">Priorité haute</Badge>
                ) : null}
              </p>
              <p className="text-muted-foreground mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                <span
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium",
                    echue
                      ? "bg-danger/10 text-danger"
                      : duJour
                        ? "bg-(--module-taches-teinte) text-(--module-taches)"
                        : "bg-muted",
                  )}
                >
                  <CalendarClock aria-hidden="true" className="size-3.5" />
                  {echue ? "Échue · " : duJour ? "Aujourd'hui · " : ""}
                  {t.echeance ? formaterDate(t.echeance) : "Sans échéance"}
                </span>
                {t.statut === "attente_client" && joursClient !== null ? (
                  <span className="inline-flex items-center gap-1">
                    <Hourglass aria-hidden="true" className="size-3.5" />
                    chez le client depuis{" "}
                    {joursClient === 0
                      ? "aujourd'hui"
                      : `${joursClient} jour${joursClient > 1 ? "s" : ""}`}
                  </span>
                ) : null}
                {t.dureePrevueMinutes ? (
                  <span className="inline-flex items-center gap-1">
                    <Timer aria-hidden="true" className="size-3.5" />
                    <span className="sr-only">durée prévue </span>
                    {formaterDuree(t.dureePrevueMinutes)}
                  </span>
                ) : null}
                <span className="inline-flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    className="grid size-5 place-items-center rounded-full bg-(--module-taches-teinte) text-[0.55rem] font-semibold text-(--module-taches)"
                  >
                    {initiales(nomCollaborateur(t.responsable))}
                  </span>
                  {nomCollaborateur(t.responsable)}
                  {t.creePar && t.creePar.id !== t.responsable?.id
                    ? ` (confiée par ${nomCollaborateur(t.creePar)})`
                    : ""}
                </span>
                {afficherClient && t.client ? (
                  <Link href={`/clients/${t.client.id}`} className="text-foreground underline">
                    {t.client.nom}
                  </Link>
                ) : null}
                <span>{t.entite ? ENTITES_UI[t.entite.code].libelle : "Groupe"}</span>
                {t.priorite === "haute" ? null : (
                  <span className="sr-only">
                    priorité {LIBELLES_PRIORITE[t.priorite].toLowerCase()}
                  </span>
                )}
                {t.declenchement ? <span>règle « {t.declenchement.regle.libelle} »</span> : null}
              </p>
              {t.description ? (
                <p className="mt-1.5 text-sm whitespace-pre-line">{t.description}</p>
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
                      variant={
                        vers === "terminee" ? "default" : vers === "annulee" ? "ghost" : "outline"
                      }
                    >
                      {libelleTransition(t.statut, vers)}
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

const ICONES_STATUT = {
  a_faire: Circle,
  en_cours: CircleDot,
  en_attente: CircleDashed,
  attente_client: Hourglass,
  terminee: CircleCheck,
  annulee: CircleX,
} as const;
