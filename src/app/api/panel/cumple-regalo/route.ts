// Regalo de cumpleaños de la tienda online (Configuración › Mi restaurante). Ver src/lib/ecommerce/cumpleRegalo.ts.
// GET ?restaurantId=X → { regalo: { tipo, pct, texto, dias } } · PUT { restaurantId, tipo, pct, texto, dias }
import { NextRequest, NextResponse } from "next/server";
import { puedeTodas } from "../reportes-v2/sucursales";
import { leerRegalo, guardarRegalo, type RegaloConfig } from "@/lib/ecommerce/cumpleRegalo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const rid = req.nextUrl.searchParams.get("restaurantId") || "";
  if (!rid) return NextResponse.json({ error: "restaurantId requerido" }, { status: 400 });
  if (!(await puedeTodas(req, [rid]))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  return NextResponse.json({ regalo: await leerRegalo(rid) }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function PUT(req: NextRequest) {
  let b: Partial<RegaloConfig> & { restaurantId?: string } = {};
  try { b = await req.json(); } catch { /* vacío */ }
  const rid = String(b.restaurantId || "");
  if (!rid) return NextResponse.json({ error: "restaurantId requerido" }, { status: 400 });
  if (!(await puedeTodas(req, [rid]))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  if (b.tipo === "regalo" && !String(b.texto || "").trim()) return NextResponse.json({ error: "Escribe cuál es el regalo" }, { status: 400 });
  try {
    return NextResponse.json({ ok: true, regalo: await guardarRegalo(rid, b) });
  } catch {
    return NextResponse.json({ error: "No se pudo guardar" }, { status: 500 });
  }
}
