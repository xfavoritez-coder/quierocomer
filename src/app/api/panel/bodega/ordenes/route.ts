import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { bodegaDelLocal } from "@/lib/bodega/recetasApi";
import { cambiarEstado, crearOrden, leerOrden, listarOrdenes, type EstadoOrden, type ItemOrden } from "@/lib/bodega/ordenes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET ?restaurantId=X[&estado=enviada] → { ordenes } · ?id=Y → { orden, insumos } (para armar la compra al recibir). */
export async function GET(req: NextRequest) {
  const restaurantId = req.nextUrl.searchParams.get("restaurantId") || "";
  const g = await bodegaDelLocal(req, restaurantId);
  if ("res" in g) return g.res;
  const id = req.nextUrl.searchParams.get("id");
  if (id) {
    const [orden, insumos] = await Promise.all([
      leerOrden(g.bodegaId, id),
      prisma.insumo.findMany({ where: { bodegaId: g.bodegaId, activo: true }, select: { id: true, nombre: true, unidadBase: true, ultimoPrecio: true }, orderBy: { nombre: "asc" } }),
    ]);
    if (!orden) return NextResponse.json({ error: "Orden no encontrada" }, { status: 404 });
    return NextResponse.json({ orden, insumos });
  }
  const e = req.nextUrl.searchParams.get("estado");
  const estado = e === "enviada" || e === "recibida" || e === "anulada" ? (e as EstadoOrden) : undefined;
  return NextResponse.json({ ordenes: await listarOrdenes(g.bodegaId, estado) });
}

/** POST { restaurantId, proveedorId, proveedorNombre, items: [{ n, q, un, insumoId? }], paraFecha?, canal? } → { orden } */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const restaurantId = String(body?.restaurantId || "");
  const g = await bodegaDelLocal(req, restaurantId);
  if ("res" in g) return g.res;
  const items: ItemOrden[] = (Array.isArray(body?.items) ? body.items : []).slice(0, 100).map((i: any) => ({
    n: String(i?.n || "").trim().slice(0, 120), q: Number(i?.q), un: String(i?.un || "").slice(0, 20),
    insumoId: typeof i?.insumoId === "string" && i.insumoId ? i.insumoId : null,
  })).filter((i: ItemOrden) => i.n && Number.isFinite(i.q) && i.q > 0);
  if (!items.length) return NextResponse.json({ error: "El pedido no tiene productos" }, { status: 400 });
  // Insumos y proveedor tienen que ser de esta bodega.
  const ids = items.map((i) => i.insumoId).filter(Boolean) as string[];
  if (ids.length) {
    const ok = new Set((await prisma.insumo.findMany({ where: { id: { in: ids }, bodegaId: g.bodegaId }, select: { id: true } })).map((x) => x.id));
    items.forEach((i) => { if (i.insumoId && !ok.has(i.insumoId)) i.insumoId = null; });
  }
  let proveedorId: string | null = typeof body?.proveedorId === "string" && body.proveedorId ? body.proveedorId : null;
  let proveedorNombre = String(body?.proveedorNombre || "").trim().slice(0, 120);
  if (proveedorId) {
    const p = await prisma.proveedor.findFirst({ where: { id: proveedorId, bodegaId: g.bodegaId }, select: { nombre: true } });
    if (!p) proveedorId = null; else proveedorNombre = p.nombre;
  }
  const paraFecha = typeof body?.paraFecha === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.paraFecha) ? body.paraFecha : null;
  const canal = body?.canal === "ws" || body?.canal === "em" ? body.canal : null;
  const orden = await crearOrden({ bodegaId: g.bodegaId, restaurantId, proveedorId, proveedorNombre, items, paraFecha, canal });
  return NextResponse.json({ orden });
}

/** PATCH { restaurantId, id, estado: "recibida"|"anulada"|"enviada", compraId? } → { orden } */
export async function PATCH(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const restaurantId = String(body?.restaurantId || "");
  const g = await bodegaDelLocal(req, restaurantId);
  if ("res" in g) return g.res;
  const estado = body?.estado;
  if (!["recibida", "anulada", "enviada"].includes(estado)) return NextResponse.json({ error: "Estado inválido" }, { status: 400 });
  let compraId: string | null = null;
  if (typeof body?.compraId === "string" && body.compraId) {
    const c = await prisma.compra.findFirst({ where: { id: body.compraId, bodegaId: g.bodegaId }, select: { id: true } });
    if (!c) return NextResponse.json({ error: "Compra no encontrada" }, { status: 404 });
    compraId = c.id;
  }
  const orden = await cambiarEstado(g.bodegaId, String(body?.id || ""), estado, compraId);
  if (!orden) return NextResponse.json({ error: "Orden no encontrada" }, { status: 404 });
  return NextResponse.json({ orden });
}
