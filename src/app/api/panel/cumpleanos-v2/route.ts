import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isSuperAdmin } from "@/lib/adminAuth";
import { assertOwnership } from "@/lib/ecommerce/panelAuth";
import { toChileDateStr } from "@/lib/promoDates";
import { cargarBase } from "../clientes-v2/datos";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Módulo «Mensajes de cumpleaños» (004 «Clientes v56» y v57-v59). SOLO LECTURA.
// Usa la fecha de cumpleaños que ya se guarda (menú digital: QRUser.birthDate; Loyalty: LoyaltyMember.birthDate),
// unida por persona como en Clientes. Devuelve cuántos cumplen años cada mes (para el precio) y los próximos.

const DIA = 864e5;

export async function GET(req: NextRequest) {
  const restaurantId = req.nextUrl.searchParams.get("restaurantId") || "";
  if (!restaurantId) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });
  if (!isSuperAdmin(req) && !(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  try {
    const [r, base] = await Promise.all([
      prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { name: true, logoUrl: true } }),
      cargarBase(restaurantId),
    ]);
    if (!r) return NextResponse.json({ error: "No encontrado" }, { status: 404 });

    // «Hoy» en Chile (el cumpleaños es una fecha sin hora: se lee en UTC).
    const [y, m, d] = toChileDateStr(new Date()).split("-").map(Number);
    const hoy = Date.UTC(y, m - 1, d);
    const porMes = Array(12).fill(0) as number[];
    const proximos: { id: string; nombre: string; dia: number; mes: number; faltan: number; origen: "menu" | "loy" | "ambos" }[] = [];
    let conFecha = 0;
    for (const g of base.grupos) {
      if (!g.birthDate) continue;
      const b = new Date(g.birthDate);
      if (isNaN(b.getTime())) continue;
      conFecha++;
      const bm = b.getUTCMonth(), bd = b.getUTCDate();
      porMes[bm]++;
      let t = Date.UTC(y, bm, bd);
      if (t < hoy) t = Date.UTC(y + 1, bm, bd);
      const faltan = Math.round((t - hoy) / DIA);
      if (faltan <= 60) {
        const menu = g.qrUserIds.length > 0, loy = g.memberIds.length > 0;
        proximos.push({ id: g.id, nombre: g.name || g.email || "Cliente", dia: bd, mes: bm, faltan, origen: menu && loy ? "ambos" : loy ? "loy" : "menu" });
      }
    }
    proximos.sort((a, b) => a.faltan - b.faltan || a.nombre.localeCompare(b.nombre, "es"));

    // Ticket promedio por pedido (para el ejemplo «¿Vale la pena?»).
    const peds = base.grupos.flatMap((g) => g.pedidos).filter((p) => p.net > 0);
    const ticket = peds.length ? Math.round(peds.reduce((s, p) => s + p.net, 0) / peds.length) : null;

    return NextResponse.json({
      local: r.name, logo: r.logoUrl, mesActual: m - 1, porMes, conFecha, clientes: base.grupos.length,
      proximos: proximos.slice(0, 120), ticket,
    });
  } catch (e) {
    console.error("[cumpleanos-v2]", e);
    return NextResponse.json({ error: "No se pudieron cargar los cumpleaños" }, { status: 500 });
  }
}
