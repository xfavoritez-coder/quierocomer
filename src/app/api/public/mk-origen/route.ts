import { NextRequest, NextResponse } from "next/server";
import { marcarPedidoQC } from "@/lib/marketplace/valoraciones";

// La página del pedido avisa que el pedido vino desde QuieroComer (/demo) para mandarle la encuesta de QuieroComer.
// El servidor solo lo acepta si el pedido existe, es de uno de los locales indicados y se hizo hace menos de 3 horas.
export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({}));
  return NextResponse.json({ ok: await marcarPedidoQC(b?.o, b?.l) });
}
