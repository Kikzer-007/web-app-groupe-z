import { NextResponse } from "next/server";
import { z } from "zod";
import { permissionEntite, withAuthz } from "@/lib/authz";

const schemaParams = z.object({ code: z.enum(["courtage", "fiduciaire", "informatique"]) });

/**
 * Affectations (collaborateur × client) d'une entité.
 *
 * Deux barrières : `withAuthz` (permission `entite.<code>.acceder`, refus
 * journalisé) puis Row Level Security (le contexte ne voit que ses entités).
 */
export const GET = withAuthz<{ params: Promise<{ code: string }> }>(
  (params) => {
    const lu = schemaParams.safeParse(params);
    return lu.success ? permissionEntite(lu.data.code) : null;
  },
  async (_request, { db, params }) => {
    const { code } = schemaParams.parse(params);
    const affectations = await db.affectation.findMany({
      where: { entite: { code } },
      select: {
        id: true,
        role: true,
        createdAt: true,
        client: { select: { id: true, numeroGroupe: true, nom: true } },
        utilisateur: { select: { id: true, prenom: true, nom: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 200,
    });
    return NextResponse.json(
      { entite: code, affectations },
      { headers: { "Cache-Control": "no-store" } },
    );
  },
);
