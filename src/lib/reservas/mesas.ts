// Reservas › mesas del salón (dic 2026). Se leen las mesas y salones (sectores) que el local ya armó en el POS
// (PosTable, PosSector y el plano posFloorConfig). SOLO LECTURA: Reservas nunca cambia el salón del POS. Lo propio de
// Reservas (cuántas personas caben, mesas preferidas, combinaciones) vive en ReservaConfig.config.
// También se lee qué mesas tienen una cuenta abierta en el POS en este momento (para la vista «Hoy»).
// Solo servidor.
import { prisma } from "@/lib/prisma";
import type { MesaSalon } from "@/lib/reservas/disponibilidad";

export type MesaPlano = MesaSalon & { x: number; y: number; forma: "round" | "square" | "rect"; w: number; h: number; rot: number };
export type Salon = { mesas: MesaPlano[]; sectores: { id: string; nombre: string }[]; ancho: number; alto: number };

type Plano = { canvasW?: number; canvasH?: number; tables?: Record<string, { shape?: string; w?: number; h?: number; rotation?: number }> };

export const nombreMesa = (t: { label: string | null; number: number }) => {
  const l = (t.label || "").trim();
  if (!l) return `Mesa ${t.number}`;
  return /^\d+[a-z]?$/i.test(l) ? `Mesa ${l}` : l;
};

/** Salón del local: mesas activas (con su sector y posición en el plano) y sectores. */
export async function leerSalon(rid: string): Promise<Salon> {
  const [tablas, sectores, rest] = await Promise.all([
    prisma.posTable.findMany({ where: { restaurantId: rid, active: true }, orderBy: [{ number: "asc" }], select: { id: true, number: true, label: true, sectorId: true, x: true, y: true } }),
    prisma.posSector.findMany({ where: { restaurantId: rid }, orderBy: { position: "asc" }, select: { id: true, name: true } }),
    prisma.restaurant.findUnique({ where: { id: rid }, select: { posFloorConfig: true } }),
  ]);
  const plano = (rest?.posFloorConfig && typeof rest.posFloorConfig === "object" ? rest.posFloorConfig : {}) as Plano;
  const sec = new Map(sectores.map((s) => [s.id, s.name]));
  const mesas: MesaPlano[] = tablas.map((t) => {
    const st = plano.tables?.[t.id] || {};
    const forma = st.shape === "square" || st.shape === "rect" ? st.shape : "round";
    return {
      id: t.id, nombre: nombreMesa(t), sectorId: t.sectorId, sector: t.sectorId ? sec.get(t.sectorId) || null : null,
      x: t.x, y: t.y, forma, w: Math.max(30, Number(st.w) || 64), h: Math.max(30, Number(st.h) || 64), rot: Number(st.rotation) || 0,
    };
  });
  return { mesas, sectores: sectores.map((s) => ({ id: s.id, nombre: s.name })), ancho: Math.max(320, Number(plano.canvasW) || 800), alto: Math.max(240, Number(plano.canvasH) || 500) };
}

/** Mesas con una cuenta abierta ahora en el POS (pedido en mesa de las últimas 14 horas, sin pagar ni cerrar). */
export async function mesasOcupadasPos(rid: string, salon: Salon): Promise<string[]> {
  if (!salon.mesas.length) return [];
  const desde = new Date(Date.now() - 14 * 36e5);
  const pedidos = await prisma.posOrder.findMany({
    where: { restaurantId: rid, createdAt: { gte: desde }, tableLabel: { not: null }, closedUnpaidAt: null, posStatus: { not: "canceled" }, saleType: { in: ["dine-in", "dinein"] } },
    select: { tableLabel: true, paidAmount: true, totalAmount: true },
    take: 300,
  }).catch(() => []);
  const abiertas = new Set(pedidos.filter((p) => (p.paidAmount || 0) < (p.totalAmount || 0)).map((p) => String(p.tableLabel || "").trim().toLowerCase()));
  if (!abiertas.size) return [];
  const tablas = await prisma.posTable.findMany({ where: { restaurantId: rid, active: true }, select: { id: true, number: true, label: true } });
  return tablas.filter((t) => {
    const k = (t.label || String(t.number)).trim().toLowerCase();
    return abiertas.has(k) || abiertas.has(`mesa ${k}`) || abiertas.has(nombreMesa(t).toLowerCase());
  }).map((t) => t.id);
}
