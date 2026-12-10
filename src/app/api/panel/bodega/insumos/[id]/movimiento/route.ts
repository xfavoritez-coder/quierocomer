import { NextRequest, NextResponse } from "next/server";
import { teamMemberCanAccess, demoPuede } from "@/lib/ecommerce/panelAuth";
import { prisma, runInTx } from "@/lib/prisma";
import { aplicarEfecto } from "@/lib/bodega/movimientos";
import { quienEs } from "@/lib/bodega/quien";
import { MERMA_KEYS } from "@/lib/bodega/mermas";
import { aUnidadBase } from "@/lib/bodega/recetas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function assertOwnership(req: NextRequest, restaurantId: string): Promise<boolean> {
  const panelId = req.cookies.get("panel_id")?.value;
  if (!panelId) return false;
  if (panelId === "demo") return demoPuede(req, restaurantId);
  if (panelId.startsWith("tm_")) {
    return teamMemberCanAccess(panelId.slice(3), restaurantId);
  }
  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { ownerId: true } });
  return r?.ownerId === panelId;
}

const INSUMO_SELECT = {
  id: true, nombre: true, categoria: true, unidadBase: true,
  ultimoPrecio: true, rendimiento: true, precioConRendimiento: true, familia: true,
  stockActual: true, fotoUrl: true, esCritico: true,
} as const;

/** POST /api/panel/bodega/insumos/[id]/movimiento
 *  Body: { restaurantId, tipo: "ingreso" | "retiro", cantidad }
 *  Ajusta el stock del insumo (materializado). El retiro no baja de 0. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json().catch(() => null);
  const restaurantId = (body?.restaurantId || "").toString();
  const tipo = (body?.tipo || "").toString();
  const cantidad = Number(body?.cantidad);

  if (!restaurantId || !(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  if (tipo !== "ingreso" && tipo !== "retiro") return NextResponse.json({ error: "Tipo inválido" }, { status: 400 });
  if (!Number.isFinite(cantidad) || cantidad <= 0) return NextResponse.json({ error: "Cantidad inválida" }, { status: 400 });

  const rest = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { bodegaId: true } });
  const insumo = await prisma.insumo.findUnique({ where: { id }, select: { bodegaId: true, stockActual: true, ultimoPrecio: true, unidadBase: true, contenidoPorUnidad: true, unidadContenido: true } });
  if (!insumo) return NextResponse.json({ error: "Insumo no encontrado" }, { status: 404 });
  if (!rest?.bodegaId || insumo.bodegaId !== rest.bodegaId) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  // Unidad opcional: si viene una unidad distinta a la base (ej. gramos con presentación), se convierte a unidad base.
  let cantidadBase = cantidad;
  const unidad = typeof body?.unidad === "string" ? body.unidad.trim().toUpperCase() : "";
  if (unidad && unidad !== insumo.unidadBase) {
    const conv = aUnidadBase(cantidad, unidad, insumo);
    if (conv == null || !(conv > 0)) return NextResponse.json({ error: "La unidad no es compatible con este insumo" }, { status: 400 });
    cantidadBase = conv;
  }

  const nota = typeof body?.nota === "string" && body.nota.trim() ? body.nota.trim().slice(0, 240) : null;
  // Motivos reservados del sistema + los personalizados que el local configuró para retiro manual.
  const MOTIVOS = ["consumo", "merma", "ajuste", "otro"];
  let motivo: string | null = null;
  if (tipo === "retiro") {
    const pedido = (body?.motivo || "").toString();
    if (MOTIVOS.includes(pedido)) motivo = pedido;
    else {
      const bod = await prisma.bodega.findUnique({ where: { id: insumo.bodegaId }, select: { retiroMotivos: true } });
      motivo = (bod?.retiroMotivos || []).includes(pedido) ? pedido : "otro"; // «otro» = retiro sin motivo (interno)
    }
  }
  // 004 · Inventario v61: motivo de la merma y quién la registró (opcionales).
  const mermaMotivo = motivo === "merma" && MERMA_KEYS.includes(body?.mermaMotivo) ? (body.mermaMotivo as string) : null;
  const registradoPor = await quienEs(req);

  let precio: number | undefined;
  if (tipo === "ingreso") {
    const bodega = await prisma.bodega.findUnique({ where: { id: insumo.bodegaId }, select: { ingresoManualEnabled: true } });
    if (bodega && bodega.ingresoManualEnabled === false) {
      return NextResponse.json({ error: "El ingreso manual está desactivado. Ingresa stock desde el módulo Compras." }, { status: 403 });
    }
    precio = Number(body?.precioConIva);
    if (!Number.isFinite(precio) || (precio as number) < 0) {
      const last = await prisma.insumoLote.findFirst({ where: { insumoId: id }, orderBy: { createdAt: "desc" }, select: { precioUnitario: true } });
      precio = last?.precioUnitario ?? (insumo.ultimoPrecio != null ? insumo.ultimoPrecio * 1.19 : 0);
    }
  }

  const out = await runInTx(async (tx) => {
    const eff = await aplicarEfecto(tx, { insumoId: id, tipo: tipo as "ingreso" | "retiro", cantidad: cantidadBase, precioConIva: precio, fecha: new Date() });
    await tx.movimientoInsumo.create({ data: { insumoId: id, bodegaId: insumo.bodegaId, restaurantId, tipo, motivo, mermaMotivo, registradoPor, cantidad: eff.cantidadAplicada, costoUnitario: eff.costoUnitario, costoTotal: eff.costoTotal, nota, detalle: eff.detalle } });
    const insumoUpd = await tx.insumo.findUnique({ where: { id }, select: INSUMO_SELECT });
    return { insumo: insumoUpd, eff };
  });
  return NextResponse.json({ insumo: out.insumo, costoConsumido: tipo === "retiro" ? out.eff.costoTotal : undefined, cantidadConsumida: out.eff.cantidadAplicada });
}
