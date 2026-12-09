import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { ENTITES_UI } from "@/lib/auth/libelles";
import { formaterDateHeure, nomCollaborateur } from "@/lib/format";
import {
  LIBELLES_STATUT_ORDRE,
  LIBELLES_SYSTEME_ORDRE,
  LIBELLES_TYPE_ELEMENT,
  messageEchec,
  TYPES_ELEMENT,
} from "@/lib/validation/regles";
import type { OrdreCharge } from "@/lib/validation/service";

const VARIANTES = {
  en_attente: "secondary",
  pris_en_charge: "outline",
  confirme: "default",
  echec: "destructive",
} as const;

function libelleType(type: string): string {
  return (TYPES_ELEMENT as readonly string[]).includes(type)
    ? LIBELLES_TYPE_ELEMENT[type as (typeof TYPES_ELEMENT)[number]]
    : type;
}

function reponseLisible(ordre: OrdreCharge): string {
  if (ordre.statut === "echec") return messageEchec(ordre.reponse) ?? "—";
  if (ordre.reponse && typeof ordre.reponse === "object" && "identifiant" in ordre.reponse) {
    return `n° ${String((ordre.reponse as { identifiant: unknown }).identifiant)}`;
  }
  return "—";
}

/** Ordres externes : système, type, client, valideur, statut, tentatives, réponse du système maître. */
export function TableauOrdres({ ordres }: { ordres: readonly OrdreCharge[] }) {
  if (ordres.length === 0) {
    return <p className="text-muted-foreground text-sm">Aucun ordre.</p>;
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm" aria-label="Ordres externes">
        <thead>
          <tr className="text-muted-foreground border-border border-b text-left text-xs">
            <th scope="col" className="py-2 pr-3">
              Système
            </th>
            <th scope="col" className="py-2 pr-3">
              Type
            </th>
            <th scope="col" className="py-2 pr-3">
              Client
            </th>
            <th scope="col" className="py-2 pr-3">
              Validé par
            </th>
            <th scope="col" className="py-2 pr-3">
              Statut
            </th>
            <th scope="col" className="py-2 pr-3">
              Tentatives
            </th>
            <th scope="col" className="py-2">
              Réponse
            </th>
          </tr>
        </thead>
        <tbody>
          {ordres.map((o) => (
            <tr key={o.id} className="border-border border-b align-top">
              <td className="py-2 pr-3">{LIBELLES_SYSTEME_ORDRE[o.systeme]}</td>
              <td className="py-2 pr-3">
                {libelleType(o.type)}
                <span className="text-muted-foreground block text-xs">
                  <Badge
                    variant="outline"
                    className={`border-l-2 ${ENTITES_UI[o.entite.code].couleurBordure}`}
                  >
                    {ENTITES_UI[o.entite.code].libelle}
                  </Badge>
                </span>
              </td>
              <td className="py-2 pr-3">
                <Link href={`/clients/${o.client.id}`} className="underline">
                  {o.client.nom}
                </Link>
                <span className="text-muted-foreground block text-xs">{o.client.numeroGroupe}</span>
              </td>
              <td className="py-2 pr-3">
                {nomCollaborateur(o.approuvePar)}
                <span className="text-muted-foreground block text-xs">
                  {formaterDateHeure(o.approuveLe)}
                </span>
              </td>
              <td className="py-2 pr-3">
                <Badge variant={VARIANTES[o.statut]}>{LIBELLES_STATUT_ORDRE[o.statut]}</Badge>
                {o.confirmeLe ? (
                  <span className="text-muted-foreground block text-xs">
                    {formaterDateHeure(o.confirmeLe)}
                  </span>
                ) : null}
              </td>
              <td className="py-2 pr-3 tabular-nums">{o.tentatives}</td>
              <td className="py-2">
                {reponseLisible(o)}
                {o.windmillJobId ? (
                  <span className="text-muted-foreground block text-xs">job {o.windmillJobId}</span>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
