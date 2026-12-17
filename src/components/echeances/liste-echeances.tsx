import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { ENTITES_UI } from "@/lib/auth/libelles";
import { LIBELLES_STATUT_ECHEANCE, LIBELLES_TYPE_ECHEANCE } from "@/lib/echeances/regles";
import type { EcheanceChargee } from "@/lib/echeances/service";
import { formaterDate, nomCollaborateur } from "@/lib/format";

/** Vue liste des échéances (par date), avec l'état des relances en un coup d'œil. */
export function ListeEcheances({
  echeances,
  lienDetail,
  vide = "Aucune échéance.",
}: {
  echeances: readonly EcheanceChargee[];
  lienDetail: (id: string) => string;
  vide?: string;
}) {
  if (echeances.length === 0) {
    return <p className="text-muted-foreground text-sm">{vide}</p>;
  }
  return (
    <ul className="divide-border divide-y" aria-label="Échéances">
      {echeances.map((e) => {
        const envoyees = e.relances.filter((r) => r.statut === "envoyee").length;
        const prevues = e.relances.filter((r) => r.statut === "prevue").length;
        const echecs = e.relances.filter((r) => r.statut === "echec").length;
        return (
          <li key={e.id} className="flex flex-wrap items-center gap-4 py-3.5 text-sm">
            <span
              aria-hidden="true"
              className="grid w-12 shrink-0 place-items-center rounded-xl bg-(--module-echeances-teinte) py-1 text-(--module-echeances)"
            >
              <span className="font-heading text-lg leading-tight font-semibold">
                {e.date.getUTCDate()}
              </span>
              <span className="text-[0.65rem] uppercase">
                {e.date.toLocaleDateString("fr-CH", { month: "short", timeZone: "UTC" })}
              </span>
            </span>
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-2">
                <span className="sr-only">{formaterDate(e.date)}</span>
                <Link href={lienDetail(e.id)} className="font-medium hover:underline">
                  {e.libelle}
                </Link>
                <Badge variant="outline">{ENTITES_UI[e.entite.code].libelle}</Badge>
                <Badge variant={e.statut === "a_venir" ? "secondary" : "outline"}>
                  {LIBELLES_STATUT_ECHEANCE[e.statut]}
                </Badge>
              </p>
              <p className="text-muted-foreground mt-1 text-xs">
                <Link href={`/clients/${e.client.id}`} className="underline">
                  {e.client.nom}
                </Link>{" "}
                · {LIBELLES_TYPE_ECHEANCE[e.type]} · {nomCollaborateur(e.responsable)}
              </p>
            </div>
            <p className="text-muted-foreground text-xs">
              Relances : {envoyees} envoyée{envoyees > 1 ? "s" : ""}, {prevues} prévue
              {prevues > 1 ? "s" : ""}
              {echecs > 0 ? `, ${echecs} en échec` : ""}
            </p>
          </li>
        );
      })}
    </ul>
  );
}
