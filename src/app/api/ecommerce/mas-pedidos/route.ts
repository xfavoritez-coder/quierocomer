import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

/**
 * GET /api/ecommerce/mas-pedidos?restaurantId=X → { periodo: "hoy" | "semana" | null, ids: string[] }
 * «Lo más pedido hoy» arriba de la carta (dueño, dic 2026). Público (solo ids de productos, nunca clientes).
 *   · Hoy (Chile) si ya hay 6 o más pedidos; si no, los últimos 7 días si hay 10 o más; si no, nada.
 *   · Cuenta en cuántos pedidos aparece cada producto (no las unidades), máx. 10.
 * En memoria 10 minutos por local y en la CDN 5 minutos: no le agrega peso a la carta.
 */
type Res = { periodo: "hoy" | "semana" | null; ids: string[] };
const cache = new Map<string, { at: number; r: Res }>();
const TTL = 10 * 60 * 1000;

function inicioHoyChile(now = new Date()): Date {
  const [y, m, d] = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago", year: "numeric", month: "2-digit", day: "2-digit" }).format(now).split("-").map(Number);
  // Medianoche de Chile: se prueba con -3 y -4 horas (verano / invierno) y se queda con la que cae en ese día.
  for (const h of [3, 4]) {
    const t = new Date(Date.UTC(y, m - 1, d, h));
    const s = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago", hour: "2-digit", hour12: false }).format(t);
    if (Number(s) % 24 === 0) return t;
  }
  return new Date(Date.UTC(y, m - 1, d, 4));
}

async function calcular(restaurantId: string): Promise<Res> {
  const semana = await prisma.onlineOrder.findMany({
    where: { restaurantId, source: "ecommerce", status: { not: "CANCELLED" }, createdAt: { gte: new Date(Date.now() - 7 * 864e5) } },
    select: { items: true, createdAt: true }, orderBy: { createdAt: "desc" }, take: 1500,
  });
  const desde = inicioHoyChile().getTime();
  const hoy = semana.filter((o) => o.createdAt.getTime() >= desde);
  const usar = hoy.length >= 6 ? hoy : semana.length >= 10 ? semana : null;
  if (!usar) return { periodo: null, ids: [] };
  const n = new Map<string, number>();
  for (const o of usar) {
    const ids = new Set((Array.isArray(o.items) ? o.items as { product_id?: string }[] : []).map((i) => i?.product_id).filter((x): x is string => !!x));
    for (const id of ids) n.set(id, (n.get(id) || 0) + 1);
  }
  const ids = [...n.entries()].filter(([, c]) => c >= 2).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([id]) => id);
  return { periodo: ids.length >= 3 ? (usar === hoy ? "hoy" : "semana") : null, ids: ids.length >= 3 ? ids : [] };
}

export async function GET(req: NextRequest) {
  const rid = req.nextUrl.searchParams.get("restaurantId");
  if (!rid) return NextResponse.json({ periodo: null, ids: [] });
  let c = cache.get(rid);
  if (!c || Date.now() - c.at > TTL) {
    const r = await calcular(rid).catch(() => ({ periodo: null, ids: [] } as Res));
    c = { at: Date.now(), r };
    cache.set(rid, c);
    if (cache.size > 500) cache.delete(cache.keys().next().value!);
  }
  return NextResponse.json(c.r, { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" } });
}
