import { NextRequest, NextResponse } from "next/server";
import { anotarAntojos, type EventoAntojo } from "@/lib/marketplace/antojosFotos";

export const runtime = "nodejs";

// POST /api/public/antojos  Body: { ev: [{ a: antojo, p: platoId, t: "v" (vista) | "c" (clic) }] }
// Vistas y clics de las fotos de «¿Qué se te antoja?» del marketplace. Sin datos personales. Nunca falla.
export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => null)) as { ev?: EventoAntojo[] } | null;
  if (b && Array.isArray(b.ev)) await anotarAntojos(b.ev);
  return NextResponse.json({ ok: true });
}
