import { NextRequest, NextResponse } from "next/server";
import { clientesDe, limpiarFiltros } from "@/lib/campanas/segmento";
import { destinatarios } from "@/lib/campanas/envio";
import { puede } from "../comun";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/panel/campanas/segmento — { restaurantId, filtros } → cuántos clientes cumplen y cuántos la recibirían.
 *  Solo lectura. */
export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => null) as { restaurantId?: string; filtros?: unknown } | null;
  const rid = b?.restaurantId;
  if (!rid || !(await puede(req, rid))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  try {
    const { base, clientes } = await clientesDe(rid, limpiarFiltros(b?.filtros));
    const d = await destinatarios(rid, clientes);
    const conPedidos = clientes.filter((c) => c.pedidos > 0);
    const gastado = clientes.reduce((s, c) => s + c.gastado, 0);
    const nPed = conPedidos.reduce((s, c) => s + c.pedidos, 0);
    const dias = conPedidos.filter((c) => c.dias != null);
    return NextResponse.json({
      total: clientes.length,
      base: base.grupos.length,
      reciben: d.lista.length,
      sinCorreo: d.sinCorreo, deBaja: d.deBaja, recien: d.recien, sobreTope: d.sobreTope,
      gastado, ticket: nPed ? Math.round(gastado / nPed) : 0,
      pedidosProm: conPedidos.length ? Math.round((nPed / conPedidos.length) * 10) / 10 : 0,
      diasProm: dias.length ? Math.round(dias.reduce((s, c) => s + (c.dias || 0), 0) / dias.length) : null,
      muestra: d.lista.slice(0, 5).map((c) => ({ nombre: c.nombre, pedidos: c.pedidos, dias: c.dias, plato: c.plato })),
    });
  } catch (e) {
    console.error("[campanas segmento]", e);
    return NextResponse.json({ error: "No se pudo calcular el segmento" }, { status: 500 });
  }
}
