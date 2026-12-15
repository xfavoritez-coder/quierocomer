import { NextRequest, NextResponse } from "next/server";
import { valorarPorToken } from "@/lib/marketplace/valoraciones";

// Respuesta de la encuesta de QuieroComer que llega por correo (página /valorar/[token]).
export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({}));
  const ok = await valorarPorToken(b?.k, b?.e, b?.c);
  return NextResponse.json({ ok }, { status: ok ? 200 : 400 });
}
