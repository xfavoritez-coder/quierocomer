import { NextRequest, NextResponse } from "next/server";
import { idsDe, puedeTodas } from "../reportes-v2/sucursales";
import { cargarBase, estadoDe, type Grupo, type Origen } from "./datos";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/panel/clientes-v2?restaurantId=X (o ids=a,b,c: vista «Todas las sucursales»)[&fresh=1]
 *  SOLO LECTURA. Lista unificada de clientes (todos los canales) para Clientes del diseño nuevo.
 *  Devuelve { modulos, clientes, anonimos, totalAnonimos, stampGoal }. Filtros, orden y búsqueda se hacen en el panel. */
/** Primera actividad del cliente en cada canal: su primer pedido ahí, su registro en el menú o su inscripción en loyalty. */
function primeraVez(x: Grupo, o: Origen): number {
  if (o === "menu" || o === "cumple") return x.registeredAt ?? x.lastSessionAt ?? Infinity;
  if (o === "loy") return x.enrolledAt ?? Infinity;
  if (o === "enc") return Infinity; // la encuesta nunca es cómo llegó
  let t = Infinity;
  for (const p of x.pedidos) if (p.origen === o && p.t < t) t = p.t;
  return t;
}

export async function GET(req: NextRequest) {
  const ids = idsDe(req.nextUrl.searchParams);
  if (!ids.length) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });
  if (!(await puedeTodas(req, ids))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  try {
    const base = await cargarBase(ids, req.nextUrl.searchParams.get("fresh") === "1");
    const now = Date.now();
    const clientes = base.grupos.map((x) => {
      // Cliente importado de base externa sin actividad real: usar sus agregados precalculados.
      if (x.imp && x.pedidos.length === 0) {
        const im = x.imp;
        return {
          id: x.id,
          nombre: x.name,
          email: x.email || null,
          telefono: x.phone || null,
          origenes: [...x.origenes],
          pedidos: im.pedidos,
          gastado: im.gastado,
          ultima: im.ultima ? new Date(im.ultima).toISOString() : null,
          primera: new Date(im.primera ?? im.ultima ?? now).toISOString(),
          frecuenciaDias: im.freq ? Math.round(im.freq) : null,
          estado: im.estado,
          cumple: null,
          dieta: null,
          qrUserId: null,
          registrado: null,
          via: "import",
        };
      }
      const u = Math.max(x.pedidos[0]?.t || 0, x.lastSessionAt || 0, x.stampAt || 0, x.registeredAt || 0, x.enrolledAt || 0);
      const { estado, freq } = estadoDe(x, u, now);
      const ts = x.pedidos.map((p) => p.t);
      return {
        id: x.id,
        nombre: x.name,
        email: x.email || null,
        telefono: x.phone || null,
        // Primero el canal por el que llegó (su actividad más antigua); después los demás por donde también compra.
        origenes: [...x.origenes].sort((a, b) => primeraVez(x, a) - primeraVez(x, b)),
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
