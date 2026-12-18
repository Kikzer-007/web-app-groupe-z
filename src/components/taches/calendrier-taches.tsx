import Link from "next/link";
import { grilleMois, JOURS_SEMAINE, libelleMois, lireMois } from "@/lib/echeances/regles";
import { estClose, estEchue, LIBELLES_STATUT_TACHE } from "@/lib/taches/regles";
import type { TacheChargee } from "@/lib/taches/service";

/**
 * Calendrier du mois : les tâches à leur échéance, en liens vers leur fiche.
 * Chaque cellule porte la date complète (clavier, lecteur d'écran).
 */
export function CalendrierTaches({
  mois,
  taches,
  aujourdhui,
}: {
  mois: string;
  taches: readonly TacheChargee[];
  aujourdhui: Date;
}) {
  const { annee, mois: numero } = lireMois(mois);
  const iso = aujourdhui.toISOString().slice(0, 10);
  const parJour = new Map<string, TacheChargee[]>();
  for (const t of taches) {
    if (!t.echeance) continue;
    const jour = t.echeance.toISOString().slice(0, 10);
    parJour.set(jour, [...(parJour.get(jour) ?? []), t]);
  }
  return (
    <div className="overflow-hidden rounded-2xl bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04)] ring-1 ring-black/5">
      <table
        className="w-full table-fixed border-collapse text-xs"
        aria-label={`Tâches de ${libelleMois(annee, numero)}`}
      >
        <thead>
          <tr>
            {JOURS_SEMAINE.map((j) => (
              <th
                key={j}
                scope="col"
                className="bg-muted/60 text-muted-foreground px-2 py-2 text-left font-medium"
              >
                {j}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {grilleMois(mois).map((semaine, i) => (
            <tr key={i}>
              {semaine.map((jour) => {
                const lignes = parJour.get(jour.iso) ?? [];
                return (
                  <td
                    key={jour.iso}
                    className={[
                      "border-border h-28 border-t border-l p-1.5 align-top first:border-l-0",
                      jour.dansLeMois ? "" : "bg-muted/30 text-muted-foreground",
                    ].join(" ")}
                  >
                    <time
                      dateTime={jour.iso}
                      className={[
                        "grid size-6 place-items-center rounded-full font-medium",
                        jour.iso === iso ? "bg-(--module-taches) text-white" : "",
                      ].join(" ")}
                    >
                      {jour.date.getUTCDate()}
                      <span className="sr-only"> {jour.iso.split("-").reverse().join(".")}</span>
                    </time>
                    {lignes.length > 0 ? (
                      <ul className="mt-1 space-y-1">
                        {lignes.map((t) => {
                          const echue = estEchue(t, aujourdhui);
                          return (
                            <li key={t.id}>
                              <Link
                                href={`/taches/${t.id}`}
                                className={[
                                  "block truncate rounded-md px-1.5 py-0.5 hover:underline",
                                  echue
                                    ? "bg-danger/10 text-danger"
                                    : "bg-(--module-taches-teinte) text-(--module-taches)",
                                  estClose(t.statut) ? "line-through opacity-60" : "",
                                ].join(" ")}
                                title={`${t.titre}${t.client ? ` · ${t.client.nom}` : ""} (${LIBELLES_STATUT_TACHE[t.statut]})`}
                              >
                                {t.titre}
                                <span className="sr-only">
                                  {" "}
                                  ({LIBELLES_STATUT_TACHE[t.statut]}
                                  {echue ? ", échue" : ""})
                                </span>
                              </Link>
                            </li>
                          );
                        })}
                      </ul>
                    ) : null}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
