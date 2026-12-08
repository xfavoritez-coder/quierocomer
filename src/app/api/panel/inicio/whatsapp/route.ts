import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isSuperAdmin } from "@/lib/adminAuth";
import { assertOwnership } from "@/lib/ecommerce/panelAuth";
import { chileDayRangeUtc, fmtChile } from "@/lib/driver/serialize";
import { chileHourOf } from "@/lib/toteat/timezone";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Inicio › bloque «Pedidos por WhatsApp» (dic 2026). Pedidos que el cliente arma en la carta y manda por
// WhatsApp (OnlineOrder source «pedir-online»). Quedan como PENDING porque se cierran por WhatsApp: por eso
// se habla de «monto pedido», no de ventas. El reporte de ventas de Inicio no los cuenta (no hay doble conteo).
// SOLO LECTURA. GET ?restaurantId=X&from=YYYY-MM-DD&to=YYYY-MM-DD[&cfrom=&cto=]

const YMD = /^\d{4}-\d{2}-\d{2}$/;
const ymdCL = (d: Date) => (fmtChile(d) || "").slice(0, 10);
const diasDe = (from: string, to: string) => {
  const out: string[] = []; const d = new Date(from + "T12:00:00Z"); const fin = new Date(to + "T12:00:00Z");
  while (d <= fin && out.length < 400) { out.push(d.toISOString().slice(0, 10)); d.setUTCDate(d.getUTCDate() + 1); }
  return out;
};
type Item = { dishName?: string; name?: string; quantity?: number };

async function pedidos(restaurantId: string, from: string, to: string) {
  return prisma.onlineOrder.findMany({
    where: { restaurantId, source: "pedir-online", status: { not: "CANCELLED" }, createdAt: { gte: chileDayRangeUtc(from).start, lte: chileDayRangeUtc(to).end } },
    select: { total: true, createdAt: true, items: true },
    take: 20000,
  });
}
const kpis = (os: { total: number }[]) => {
  const monto = os.reduce((n, o) => n + (o.total || 0), 0);
  return { pedidos: os.length, monto, ticket: os.length ? Math.round(monto / os.length) : 0 };
};

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const restaurantId = sp.get("restaurantId") || "";
  const from = sp.get("from") || "", to = sp.get("to") || "";
  const cfrom = sp.get("cfrom") || "", cto = sp.get("cto") || "";
  if (!restaurantId || !YMD.test(from) || !YMD.test(to) || from > to) return NextResponse.json({ error: "Parámetros inválidos" }, { status: 400 });
  if (!isSuperAdmin(req) && !(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  try {
    const conCmp = YMD.test(cfrom) && YMD.test(cto) && cfrom <= cto;
    const [os, cs] = await Promise.all([pedidos(restaurantId, from, to), conCmp ? pedidos(restaurantId, cfrom, cto) : Promise.resolve(null)]);
    // Un solo día: por hora; varios días: por día.
    const unDia = from === to;
    const keys = unDia ? Array.from({ length: 24 }, (_, h) => String(h)) : diasDe(from, to);
    const m = new Map(keys.map((k) => [k, 0]));
    const platos = new Map<string, number>();
    for (const o of os) {
      const k = unDia ? String(chileHourOf(o.createdAt)) : ymdCL(o.createdAt);
      if (m.has(k)) m.set(k, (m.get(k) || 0) + 1);
      for (const it of (Array.isArray(o.items) ? (o.items as Item[]) : [])) {
        const n = (it?.dishName || it?.name || "").trim(); if (!n) continue;
        platos.set(n, (platos.get(n) || 0) + (Number(it.quantity) || 1));
      }
    }
    return NextResponse.json({
      actual: kpis(os), comparar: cs ? kpis(cs) : null,
      serie: keys.map((k) => ({ k, n: m.get(k) || 0 })),
      top: [...platos.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, qty]) => ({ name, qty })),
    });
  } catch (e) {
    console.error("[inicio/whatsapp]", e);
    return NextResponse.json({ error: "No se pudo cargar" }, { status: 500 });
  }
}
