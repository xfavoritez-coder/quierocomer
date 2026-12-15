import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { teamMemberCanAccess, demoPuede } from "@/lib/ecommerce/panelAuth";
import { ensureOwnBodega } from "@/lib/bodega/provision";
import { leerDescuentoAuto, guardarDescuentoAuto, faltaColumnaDescuento } from "@/lib/bodega/descuentoConfig";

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

const RECORDATORIOS = ["diario", "lunes", "quincena", "fin_mes"];
const NOMBRE_FORMATOS = ["free", "upper", "capitalize"];

function out(b: any) {
  return {
    ingresoManualEnabled: b?.ingresoManualEnabled ?? true,
    mostrarPreciosConIva: b?.mostrarPreciosConIva ?? true,
    conteoCiego: b?.conteoCiego ?? true,
    recordatorioConteo: b?.recordatorioConteo ?? null,
    avisoMinimo: b?.avisoMinimo ?? true,
    mostrarUnidadEnNombre: b?.mostrarUnidadEnNombre ?? false,
    ingresoConIva: b?.ingresoConIva ?? false,
    mostrarPresentacionEnNombre: b?.mostrarPresentacionEnNombre ?? false,
    mostrarVistaGaleria: b?.mostrarVistaGaleria ?? false,
    camposObligatorios: b?.camposObligatorios ?? false,
    nombreFormato: NOMBRE_FORMATOS.includes(b?.nombreFormato) ? b.nombreFormato : "free",
    precioConRendimientoEnBodega: b?.precioConRendimientoEnBodega ?? false,
    retiroMotivos: Array.isArray(b?.retiroMotivos) ? b.retiroMotivos : [],
    // Locales que comparten esta bodega (las ventas de todos descuentan del mismo stock).
    locales: (b?.restaurants || []).map((r: any) => r.ecommerceStoreConfig?.branchName || r.name),
  };
}

/** GET /api/panel/bodega/config?restaurantId=X → configuración de la bodega. */
export async function GET(req: NextRequest) {
  const restaurantId = req.nextUrl.searchParams.get("restaurantId") || "";
  if (!restaurantId) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });
  if (!(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const bodegaId = await ensureOwnBodega(restaurantId);
  const bodega = await prisma.bodega.findUnique({ where: { id: bodegaId }, select: { ingresoManualEnabled: true, mostrarPreciosConIva: true, conteoCiego: true, recordatorioConteo: true, avisoMinimo: true, mostrarUnidadEnNombre: true, ingresoConIva: true, mostrarPresentacionEnNombre: true, mostrarVistaGaleria: true, retiroMotivos: true, camposObligatorios: true, nombreFormato: true, precioConRendimientoEnBodega: true, restaurants: { select: { name: true, ecommerceStoreConfig: true } } } });
  // Descuento automático por venta (por bodega; apagado por defecto). Ver descuentoConfig.ts.
  const desc = await leerDescuentoAuto(bodegaId);
  return NextResponse.json({ ...out(bodega), descuentoVentaAuto: desc.activo, descuentoDisponible: desc.disponible });
}

/** PUT /api/panel/bodega/config → actualiza la configuración de la bodega. */
export async function PUT(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const restaurantId = (body?.restaurantId || "").toString();
  if (!restaurantId) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });
  if (!(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const bodegaId = await ensureOwnBodega(restaurantId);
  const data: Record<string, any> = {};
  if (typeof body?.ingresoManualEnabled === "boolean") data.ingresoManualEnabled = body.ingresoManualEnabled;
  if (typeof body?.mostrarPreciosConIva === "boolean") data.mostrarPreciosConIva = body.mostrarPreciosConIva;
  if (typeof body?.conteoCiego === "boolean") data.conteoCiego = body.conteoCiego;
  if (typeof body?.avisoMinimo === "boolean") data.avisoMinimo = body.avisoMinimo;
  if (typeof body?.mostrarUnidadEnNombre === "boolean") data.mostrarUnidadEnNombre = body.mostrarUnidadEnNombre;
  if (typeof body?.ingresoConIva === "boolean") data.ingresoConIva = body.ingresoConIva;
  if (typeof body?.mostrarPresentacionEnNombre === "boolean") data.mostrarPresentacionEnNombre = body.mostrarPresentacionEnNombre;
  if (typeof body?.mostrarVistaGaleria === "boolean") data.mostrarVistaGaleria = body.mostrarVistaGaleria;
  if (typeof body?.camposObligatorios === "boolean") data.camposObligatorios = body.camposObligatorios;
  if (typeof body?.precioConRendimientoEnBodega === "boolean") data.precioConRendimientoEnBodega = body.precioConRendimientoEnBodega;
  if (body?.nombreFormato !== undefined) {
    if (!NOMBRE_FORMATOS.includes(String(body.nombreFormato))) return NextResponse.json({ error: "Formato de nombre inválido" }, { status: 400 });
    data.nombreFormato = String(body.nombreFormato);
  }
  // Motivos de retiro manual: lista de etiquetas por local (saneadas, únicas, máx 10 · 24 chars).
  if (Array.isArray(body?.retiroMotivos)) {
    const vistos = new Set<string>();
    const motivos: string[] = [];
    for (const m of body.retiroMotivos) {
      const t = (m == null ? "" : String(m)).trim().slice(0, 24);
      const k = t.toLowerCase();
      if (t && !vistos.has(k)) { vistos.add(k); motivos.push(t); }
      if (motivos.length >= 10) break;
    }
    data.retiroMotivos = motivos;
  }
  // recordatorioConteo: uno de RECORDATORIOS, o null (nunca). "" también significa null.
  if (body?.recordatorioConteo !== undefined) {
    const r = body.recordatorioConteo;
    if (r === null || r === "") data.recordatorioConteo = null;
    else if (RECORDATORIOS.includes(String(r))) data.recordatorioConteo = String(r);
    else return NextResponse.json({ error: "Recordatorio inválido" }, { status: 400 });
  }

  if (typeof body?.descuentoVentaAuto === "boolean") {
    try {
      await guardarDescuentoAuto(bodegaId, body.descuentoVentaAuto);
    } catch (e) {
      if (faltaColumnaDescuento(e)) return NextResponse.json({ error: "falta-migracion" }, { status: 409 });
      console.error("[panel/bodega/config PUT] descuentoVentaAuto", e);
      return NextResponse.json({ error: "No se pudo guardar" }, { status: 500 });
    }
  }

  const bodega = await prisma.bodega.update({
    where: { id: bodegaId }, data,
    select: { ingresoManualEnabled: true, mostrarPreciosConIva: true, conteoCiego: true, recordatorioConteo: true, avisoMinimo: true, mostrarUnidadEnNombre: true, ingresoConIva: true, mostrarPresentacionEnNombre: true, mostrarVistaGaleria: true, camposObligatorios: true, nombreFormato: true, precioConRendimientoEnBodega: true, retiroMotivos: true },
  });
  const desc = await leerDescuentoAuto(bodegaId);
  return NextResponse.json({
    ingresoManualEnabled: bodega.ingresoManualEnabled,
    mostrarPreciosConIva: bodega.mostrarPreciosConIva,
    conteoCiego: bodega.conteoCiego,
    recordatorioConteo: bodega.recordatorioConteo,
    avisoMinimo: bodega.avisoMinimo,
    mostrarUnidadEnNombre: bodega.mostrarUnidadEnNombre,
    ingresoConIva: bodega.ingresoConIva,
    mostrarPresentacionEnNombre: bodega.mostrarPresentacionEnNombre,
    mostrarVistaGaleria: bodega.mostrarVistaGaleria,
    camposObligatorios: bodega.camposObligatorios,
    nombreFormato: bodega.nombreFormato,
    precioConRendimientoEnBodega: bodega.precioConRendimientoEnBodega,
    retiroMotivos: bodega.retiroMotivos,
    descuentoVentaAuto: desc.activo,
  });
}
