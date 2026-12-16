import { NextRequest, NextResponse } from "next/server";
import { anotarMuro, type EventoMuro } from "@/lib/marketplace/muroStats";

export const runtime = "nodejs";

// POST /api/public/muro  Body: { v: visitante (id al azar), ev: [{ p: platoId, t: "v" | "c" | "o" | "a" }] }
// Vistas y toques de las tarjetas de «Sigue descubriendo», platos abiertos y agregados del marketplace (/demo).
// Sin datos personales. Nunca falla.
export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => null)) as { v?: unknown; ev?: EventoMuro[] } | null;
  if (b && Array.isArray(b.ev)) await anotarMuro(b.v, b.ev);
  return NextResponse.json({ ok: true });
}
