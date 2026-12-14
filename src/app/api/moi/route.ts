import { NextResponse } from "next/server";
import { journaliserLecture } from "@/lib/audit";
import { withAuthz } from "@/lib/authz";

/** Profil du collaborateur connecté. Lecture de fiche : journalisée. */
export const GET = withAuthz("utilisateur.lire", async (_request, { utilisateur }) => {
  await journaliserLecture(utilisateur.contexte, {
    ressource: "utilisateur",
    ressourceId: utilisateur.id,
  });
  return NextResponse.json(
    {
      id: utilisateur.id,
      email: utilisateur.email,
      prenom: utilisateur.prenom,
      nom: utilisateur.nom,
      roles: utilisateur.roles,
      entites: utilisateur.entites,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
});
