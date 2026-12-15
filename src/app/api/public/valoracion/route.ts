import { NextRequest, NextResponse } from "next/server";
import { valorar } from "@/lib/marketplace/valoraciones";

// «¿Cómo salió tu pedido?» de QuieroComer (/demo): 1 a 5 estrellas + comentario opcional.
export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({}));
  const ok = await valorar(b || {});
  return NextResponse.json({ ok }, { status: ok ? 200 : 400 });
}
