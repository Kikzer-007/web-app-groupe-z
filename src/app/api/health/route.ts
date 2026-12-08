import { NextResponse } from "next/server";

/** Sonde de vie minimale (Docker HEALTHCHECK, Vercel). Aucune information d'infrastructure. */
export function GET() {
  return NextResponse.json({ statut: "ok" }, { headers: { "Cache-Control": "no-store" } });
}
