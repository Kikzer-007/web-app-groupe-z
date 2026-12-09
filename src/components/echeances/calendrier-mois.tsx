import Link from "next/link";
import { ENTITES_UI } from "@/lib/auth/libelles";
import { grilleMois, JOURS_SEMAINE, libelleMois, lireMois } from "@/lib/echeances/regles";
import type { EcheanceChargee } from "@/lib/echeances/service";

/**
 * Vue mois : une table, une ligne par semaine, les échéances du jour en liens
 * vers leur détail (paramètre `echeance`). Lisible au clavier et au lecteur
 * d'écran : chaque cellule porte la date complète.
 */
export function CalendrierMois({
  mois,
  echeances,
  aujourdhui,
  lienDetail,
}: {
  mois: string;
  echeances: readonly EcheanceChargee[];
  aujourdhui: string;
  lienDetail: (id: string) => string;
}) {
  const { annee, mois: numero } = lireMois(mois);
  const parJour = new Map<string, EcheanceChargee[]>();
  for (const e of echeances) {
    const iso = e.date.toISOString().slice(0, 10);
    parJour.set(iso, [...(parJour.get(iso) ?? []), e]);
  }
  return (
    <table
      className="w-full table-fixed border-collapse text-xs"
      aria-label={`Calendrier ${libelleMois(annee, numero)}`}
    >
      <thead>
        <tr>
          {JOURS_SEMAINE.map((j) => (
            <th key={j} scope="col" className="border-border border p-1 text-left font-medium">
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
                    "border-border h-24 border p-1 align-top",
                    jour.dansLeMois ? "" : "bg-muted/40 text-muted-foreground",
                    jour.iso === aujourdhui ? "bg-action/10" : "",
                  ].join(" ")}
                >
                  <time dateTime={jour.iso} className="block font-medium">
                    {jour.date.getUTCDate()}
                    <span className="sr-only"> {jour.iso.split("-").reverse().join(".")}</span>
                  </time>
                  {lignes.length > 0 ? (
                    <ul className="mt-1 space-y-0.5">
                      {lignes.map((e) => (
                        <li key={e.id}>
                          <Link
                            href={lienDetail(e.id)}
                            className={`block truncate rounded border-l-2 px-1 hover:underline ${ENTITES_UI[e.entite.code].couleurBordure} ${e.statut === "traitee" || e.statut === "annulee" ? "line-through opacity-60" : ""}`}
                            title={`${e.client.nom} : ${e.libelle}`}
                          >
                            {e.client.nom} · {e.libelle}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
