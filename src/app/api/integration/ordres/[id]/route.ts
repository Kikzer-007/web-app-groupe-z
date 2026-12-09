import { NextResponse } from "next/server";
import { z } from "zod";
import { withServiceToken } from "@/lib/integration";
import { lireMiseAJourOrdre } from "@/lib/validation/regles";
import { mettreAJourOrdre } from "@/lib/validation/service";

/**
 * Retour du script Windmill sur un ordre externe : `pris_en_charge`
 * (compte une tentative), `confirme` + `identifiant` créé dans le système
 * maître, ou `echec` + `message` (l'élément revient dans la file de
 * validation avec ce message). Les transitions sont fermées : 409 sinon.
 */
export const PATCH = withServiceToken<{ id: string }>(async (request, { contexte }, params) => {
  const id = z.uuid().safeParse(params.id);
  if (!id.success) {
    return NextResponse.json({ erreur: "introuvable" }, { status: 404 });
  }
  let corps: unknown;
  try {
    corps = await request.json();
  } catch {
    return NextResponse.json({ erreur: "json_invalide" }, { status: 400 });
  }
  const lecture = lireMiseAJourOrdre(corps);
  if (!lecture.ok) {
    return NextResponse.json({ erreur: lecture.erreur, details: lecture.details }, { status: 400 });
  }
  const resultat = await mettreAJourOrdre(contexte, id.data, lecture.maj);
  if (!resultat.ok) {
    if (resultat.erreur === "introuvable") {
      return NextResponse.json({ erreur: "introuvable" }, { status: 404 });
    }
    return NextResponse.json(
      { erreur: "transition_interdite", statut: resultat.de, demande: lecture.maj.statut },
      { status: 409 },
    );
  }
  return NextResponse.json(resultat.ordre, { headers: { "Cache-Control": "no-store" } });
});
