import { NextResponse } from "next/server";
import { dbPour, type Prisma } from "@/lib/db";
import { withServiceToken } from "@/lib/integration";
import { lireCorpsEvenements } from "@/lib/regles/api";
import { ENTITE_SOURCE_PAR_TYPE } from "@/lib/regles/evenements";
import { traiterEvenement, type BilanEvenement } from "@/lib/regles/executer";

/**
 * Réception d'événements métier depuis Windmill (Abacus, Brokinsoft, Odoo,
 * Zammad). Idempotent : un événement dont la clé externe est déjà connue est
 * signalé « doublon » et n'est pas rejoué. Chaque événement nouveau est
 * enregistré sous l'acteur de service puis traité par le moteur de règles.
 */
export const POST = withServiceToken(async (request, { contexte }) => {
  let corps: unknown;
  try {
    corps = await request.json();
  } catch {
    return NextResponse.json({ erreur: "json_invalide" }, { status: 400 });
  }
  const lecture = lireCorpsEvenements(corps);
  if (!lecture.ok) {
    return NextResponse.json({ erreur: lecture.erreur, details: lecture.details }, { status: 400 });
  }
  const db = dbPour(contexte);
  const entites = new Map(
    (await db.entite.findMany({ select: { id: true, code: true } })).map((e) => [e.code, e.id]),
  );
  const resultats: Array<
    | { cleExterne: string; statut: "cree"; evenementId: string; bilan: BilanEvenement }
    | { cleExterne: string; statut: "doublon"; evenementId: string }
    | { cleExterne: string; statut: "client_inconnu" }
  > = [];
  for (const e of lecture.evenements) {
    // Typé explicitement : un nom de relation erroné dans un objet étalé échapperait au contrôle.
    const designation: Prisma.ClientWhereInput =
      "numeroGroupe" in e.client
        ? { numeroGroupe: e.client.numeroGroupe }
        : {
            identifiantsExternes: {
              some: { systeme: e.client.systeme, identifiant: e.client.identifiant },
            },
          };
    const client = await db.client.findFirst({
      where: { statut: { not: "efface" }, ...designation },
      select: { id: true },
    });
    if (!client) {
      resultats.push({ cleExterne: e.cleExterne, statut: "client_inconnu" });
      continue;
    }
    const existant = await db.evenementMetier.findUnique({
      where: { source_cleExterne: { source: e.source, cleExterne: e.cleExterne } },
      select: { id: true },
    });
    if (existant) {
      resultats.push({ cleExterne: e.cleExterne, statut: "doublon", evenementId: existant.id });
      continue;
    }
    const cree = await db.evenementMetier.create({
      data: {
        type: e.type,
        clientId: client.id,
        entiteSourceId: entites.get(ENTITE_SOURCE_PAR_TYPE[e.type]) ?? "",
        source: e.source,
        cleExterne: e.cleExterne,
        donnees: e.donnees as object,
        survenuLe: e.survenuLe ?? new Date(),
      },
      select: { id: true },
    });
    const bilan = await traiterEvenement(cree.id, { requete: contexte.requete });
    resultats.push({ cleExterne: e.cleExterne, statut: "cree", evenementId: cree.id, bilan });
  }
  const inconnus = resultats.filter((r) => r.statut === "client_inconnu").length;
  return NextResponse.json(
    {
      recus: lecture.evenements.length,
      crees: resultats.filter((r) => r.statut === "cree").length,
      doublons: resultats.filter((r) => r.statut === "doublon").length,
      clientsInconnus: inconnus,
      resultats,
    },
    { status: inconnus === lecture.evenements.length ? 404 : 200 },
  );
});
