import { NextRequest, NextResponse } from "next/server";
import { isSuperAdmin } from "@/lib/adminAuth";
import { assertOwnership } from "@/lib/ecommerce/panelAuth";
import { cargarBase, estadoDe } from "./datos";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/panel/clientes-v2?restaurantId=X[&fresh=1]
 *  SOLO LECTURA. Lista unificada de clientes (todos los canales) para Clientes del diseño nuevo.
 *  Devuelve { modulos, clientes, anonimos, totalAnonimos, stampGoal }. Filtros, orden y búsqueda se hacen en el panel. */
export async function GET(req: NextRequest) {
  const restaurantId = req.nextUrl.searchParams.get("restaurantId") || "";
  if (!restaurantId) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });
  if (!isSuperAdmin(req) && !(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  try {
    const base = await cargarBase(restaurantId, req.nextUrl.searchParams.get("fresh") === "1");
    const now = Date.now();
    const clientes = base.grupos.map((x) => {
      const u = Math.max(x.pedidos[0]?.t || 0, x.lastSessionAt || 0, x.stampAt || 0, x.registeredAt || 0, x.enrolledAt || 0);
      const { estado, freq } = estadoDe(x, u, now);
      const ts = x.pedidos.map((p) => p.t);
      return {
        id: x.id,
        nombre: x.name,
        email: x.email || null,
        telefono: x.phone || null,
        origenes: [...x.origenes],
        pedidos: x.pedidos.length,
        gastado: x.pedidos.reduce((s, p) => s + p.net, 0),
        ultima: u ? new Date(u).toISOString() : null,
        primera: new Date(Math.min(...ts, x.registeredAt ?? Infinity, x.enrolledAt ?? Infinity, now)).toISOString(),
        frecuenciaDias: freq ? Math.round(freq) : null,
        estado,
        cumple: x.birthDate,
        dieta: x.dietType,
        qrUserId: x.qrUserIds[0] || null,
        registrado: x.registeredAt ? new Date(x.registeredAt).toISOString() : null,
        via: x.regSource,
      };
    });
    return NextResponse.json({
      modulos: base.modulos,
      clientes,
      anonimos: base.anonimos.slice(0, 100).map((a) => ({ id: "g_" + a.guestId, visitas: a.n, ultima: new Date(a.last).toISOString() })),
      totalAnonimos: base.anonimos.length,
      stampGoal: base.stampGoal,
      migracion: base.migracion,
    });
  } catch (e) {
    console.error("[clientes-v2]", e);
    return NextResponse.json({ error: "No se pudieron cargar los clientes" }, { status: 500 });
  }
}
