import { NextResponse } from "next/server";
import { withAuthz } from "@/lib/authz";
import { COOKIE_VUE_TACHES, lireFiltresTaches, urlTaches } from "@/lib/taches/vues";

/**
 * Choix d'une vue de « Mes tâches » (FMS lot 2, étape 2.2) : mémorise la vue
 * dans un cookie (un composant serveur ne peut pas en poser) et renvoie vers
 * /taches avec les mêmes filtres.
 */
export const GET = withAuthz("tache.gerer", async (request) => {
  const url = new URL(request.url);
  const filtres = lireFiltresTaches(url.searchParams);
  const vue = filtres.vue ?? "liste";
  const reponse = NextResponse.redirect(new URL(urlTaches(vue, filtres), request.url), 303);
  reponse.cookies.set(COOKIE_VUE_TACHES, vue, {
    path: "/taches",
    maxAge: 365 * 24 * 60 * 60,
    httpOnly: true,
    sameSite: "lax",
    secure: url.protocol === "https:",
  });
  return reponse;
});
