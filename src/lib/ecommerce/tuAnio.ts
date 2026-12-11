// «Tu año en [local]» (estilo Spotify Wrapped · dueño, dic 2026). Resumen del año del cliente con sesión en la tienda
// online de ese local: cuántas veces pidió, cuántos platos distintos probó, su plato del año, su momento favorito y en qué
// porcentaje de clientes está. Se muestra del 1 de diciembre al 15 de enero (en enero, el año anterior) y solo si pidió
// al menos 2 veces ese año. El ranking de clientes del local se guarda en memoria 1 hora.
import { prisma } from "@/lib/prisma";

export type TuAnio = {
  anio: number; pedidos: number; platos: number; total: number;
  top: { id: string | null; nombre: string; veces: number } | null;
  dia: string | null; momento: string | null; primero: string;
  topPct: number | null; // «estás en el top X% de clientes» (solo si es ≤ 30%)
};

const DIAS = ["domingos", "lunes", "martes", "miércoles", "jueves", "viernes", "sábados"];

/** Año a mostrar hoy (hora de Chile), o null fuera de la temporada. ?forzar para probar. */
export function anioDelResumen(now = new Date(), forzar = false): number | null {
  const s = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  const [y, m, d] = s.split("-").map(Number);
  if (m === 12) return y;
  if (m === 1 && d <= 15) return y - 1;
  return forzar ? y : null;
}

const ranking = new Map<string, { at: number; porCliente: number[] }>(); // `${rid}:${anio}` → pedidos por cliente, de mayor a menor

function rangoChile(anio: number) {
  // Del 1 de enero al 31 de diciembre en Chile (≈ UTC-3/-4): se usa 04:00 UTC como borde.
  return { gte: new Date(Date.UTC(anio, 0, 1, 4)), lt: new Date(Date.UTC(anio + 1, 0, 1, 4)) };
}

async function porClienteDelLocal(restaurantId: string, anio: number): Promise<number[]> {
  const k = `${restaurantId}:${anio}`;
  const c = ranking.get(k);
  if (c && Date.now() - c.at < 3600e3) return c.porCliente;
  const g = await prisma.onlineOrder.groupBy({
    by: ["customerEmail"],
    where: { restaurantId, source: "ecommerce", status: { not: "CANCELLED" }, createdAt: rangoChile(anio), customerEmail: { not: null } },
    _count: { _all: true },
  });
  const porCliente = g.map((x) => x._count._all).sort((a, b) => b - a);
  ranking.set(k, { at: Date.now(), porCliente });
  if (ranking.size > 300) ranking.delete(ranking.keys().next().value as string);
  return porCliente;
}

export async function tuAnio(restaurantId: string, email: string, anio: number): Promise<TuAnio | null> {
  const ords = await prisma.onlineOrder.findMany({
    where: { restaurantId, source: "ecommerce", status: { not: "CANCELLED" }, customerEmail: { equals: email, mode: "insensitive" }, createdAt: rangoChile(anio) },
    select: { items: true, total: true, createdAt: true }, orderBy: { createdAt: "asc" }, take: 1000,
  });
  if (ords.length < 2) return null;

  const veces = new Map<string, { id: string | null; nombre: string; n: number }>();
  const dias = new Array(7).fill(0);
  const momentos = new Map<string, number>();
  let total = 0;
  for (const o of ords) {
    total += Number(o.total) || 0;
    const f = new Date(o.createdAt);
    const partes = new Intl.DateTimeFormat("en-US", { timeZone: "America/Santiago", weekday: "short", hour: "numeric", hour12: false }).formatToParts(f);
    const wd = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(partes.find((p) => p.type === "weekday")?.value || "");
    const h = Number(partes.find((p) => p.type === "hour")?.value) % 24;
    if (wd >= 0) dias[wd]++;
    const mo = h >= 5 && h < 12 ? "la mañana" : h >= 12 && h < 16 ? "la hora de almuerzo" : h >= 16 && h < 20 ? "la tarde" : "la noche";
    momentos.set(mo, (momentos.get(mo) || 0) + 1);
    // Un plato cuenta una vez por pedido (pedir 3 gyozas en un pedido no lo hace «el plato del año»).
    const enEste = new Set<string>();
    for (const it of (Array.isArray(o.items) ? o.items : []) as { product_id?: string; name?: string; dishName?: string }[]) {
      const nombre = (it.name || it.dishName || "").trim();
      const k = it.product_id || nombre;
      if (!k || enEste.has(k)) continue;
      enEste.add(k);
      const v = veces.get(k) || { id: it.product_id || null, nombre, n: 0 };
      v.n++;
      veces.set(k, v);
    }
  }
  const topV = [...veces.values()].sort((a, b) => b.n - a.n)[0] || null;
  const maxDia = Math.max(...dias);
  const diaFav = maxDia >= 2 && dias.filter((x) => x === maxDia).length === 1 ? DIAS[dias.indexOf(maxDia)] : null;
  const momFav = [...momentos.entries()].sort((a, b) => b[1] - a[1])[0];

  let topPct: number | null = null;
  try {
    const pc = await porClienteDelLocal(restaurantId, anio);
    if (pc.length >= 20) {
      const mejores = pc.filter((n) => n > ords.length).length; // clientes que pidieron más que él
      const pct = Math.max(1, Math.ceil(((mejores + 1) / pc.length) * 100));
      if (pct <= 30) topPct = pct <= 1 ? 1 : pct <= 5 ? 5 : pct <= 10 ? 10 : pct <= 20 ? 20 : 30;
    }
  } catch { /* sin ranking */ }

  return {
    anio, pedidos: ords.length, platos: veces.size, total,
    top: topV && topV.n >= 2 ? { id: topV.id, nombre: topV.nombre, veces: topV.n } : null,
    dia: diaFav, momento: momFav ? momFav[0] : null,
    primero: new Date(ords[0].createdAt).toISOString(), topPct,
  };
}
