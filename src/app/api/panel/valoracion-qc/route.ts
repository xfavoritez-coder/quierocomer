import { NextRequest, NextResponse } from "next/server";
import { idsDe, puedeTodas } from "../reportes-v2/sucursales";
import { MINIMO_PUBLICO, opinionesQC } from "@/lib/marketplace/valoraciones";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Panel › Tienda online › Encuestas › «Valoración QuieroComer» (SOLO LECTURA: el local no puede borrar ni editar).
// Viene solo de clientes que pidieron por QuieroComer. Es distinta de la encuesta propia del local.
export async function GET(req: NextRequest) {
  const ids = idsDe(req.nextUrl.searchParams);
  if (!ids.length) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });
  if (!(await puedeTodas(req, ids))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const d = await opinionesQC(ids, 200);
  return NextResponse.json({ ...d, minimo: MINIMO_PUBLICO });
}
