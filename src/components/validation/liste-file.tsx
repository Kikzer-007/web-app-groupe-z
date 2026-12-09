import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { ENTITES_UI } from "@/lib/auth/libelles";
import { formaterDate } from "@/lib/format";
import {
  LIBELLES_ORIGINE_ELEMENT,
  LIBELLES_STATUT_ELEMENT,
  LIBELLES_TYPE_ELEMENT,
} from "@/lib/validation/regles";
import type { ElementListe } from "@/lib/validation/service";

/** Liste de la file : type, client, entité, origine, âge, résumé des données. */
export function ListeFile({
  elements,
  lienDetail,
  vide = "Aucun élément.",
}: {
  elements: readonly ElementListe[];
  lienDetail: (id: string) => string;
  vide?: string;
}) {
  if (elements.length === 0) {
    return <p className="text-muted-foreground text-sm">{vide}</p>;
  }
  return (
    <ul className="divide-border divide-y" aria-label="File de validation">
      {elements.map((e) => (
        <li key={e.id} className="flex flex-wrap items-start justify-between gap-3 py-3 text-sm">
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-2">
              <Link href={lienDetail(e.id)} className="font-medium underline">
                {LIBELLES_TYPE_ELEMENT[e.type]}
              </Link>
              <Badge
                variant="outline"
                className={`border-l-2 ${ENTITES_UI[e.entite.code].couleurBordure}`}
              >
                {ENTITES_UI[e.entite.code].libelle}
              </Badge>
              <Badge variant={e.statut === "a_traiter" ? "secondary" : "outline"}>
                {LIBELLES_STATUT_ELEMENT[e.statut]}
              </Badge>
              {e.echec ? <Badge variant="destructive">Échec Abacus</Badge> : null}
            </p>
            <p className="text-muted-foreground text-xs">
              <Link href={`/clients/${e.client.id}`} className="underline">
                {e.client.nom}
              </Link>{" "}
              ({e.client.numeroGroupe}) · {e.resume}
            </p>
            {e.echec ? <p className="text-danger text-xs">{e.echec}</p> : null}
          </div>
          <p className="text-muted-foreground text-xs">
            {LIBELLES_ORIGINE_ELEMENT[e.origine]} · {formaterDate(e.createdAt)} ·{" "}
            {e.age === 0 ? "aujourd'hui" : `${e.age} jour${e.age > 1 ? "s" : ""}`}
          </p>
        </li>
      ))}
    </ul>
  );
}
