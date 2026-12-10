// ═══════════════════════════════════════════════════════════
//  004 · Inventario › Descuento automático de bodega por venta.
//
//  Ancla: el PosOrder (Centro de pedidos). Todas las ventas pasan por ahí una sola
//  vez, sea cual sea el canal:
//   - POS nativo / Tomar pedidos (mesa, venta rápida, retiro, delivery) → espejo "oo-<id>".
//   - Tienda online → espejo "oo-<id>" (con pago online, recién al confirmarse el pago;
//     en efectivo/transferencia, al crearse; programados, al liberarse).
//   - Locales con Toteat → PosOrder del webhook de Toteat (o el "oo-<id>" si nació acá).
//   - Uber Eats → PosOrder "ue-<id>".
//
//  Cómo descuenta (mismo mecanismo que Producir / Mermas): aplicarEfecto (FIFO por lotes)
//  + un MovimientoInsumo por insumo. Las preparaciones (sub-recetas) se descuentan de SU
//  stock (el insumo de la preparación, producido antes con «Producir»), igual que en Stock.
//
//  Es una CONCILIACIÓN idempotente: calcula lo que el pedido debería haber consumido hoy
//  (receta × cantidad + modificadores; nada si está anulado) y lo compara con lo ya
//  registrado para ese pedido (movimientos con detalle.ventaRef = "pos:<id>"). Solo aplica
//  la diferencia: llamarla 2 veces no descuenta 2 veces; una ronda nueva de mesa descuenta
//  solo lo nuevo; quitar un ítem o anular el pedido devuelve con un movimiento inverso
//  (ingreso, motivo "venta_anulada"). Un candado (pg_advisory_xact_lock) serializa las
//  llamadas concurrentes del mismo pedido.
//
//  Interruptor por bodega (Bodega.descuentoVentaAuto, por defecto APAGADO; ver
//  descuentoConfig.ts): apagado no descuenta nada nuevo, pero si un pedido YA descontó y
//  luego se anula, igual devuelve lo descontado (para no dejar el stock descuadrado).
//
//  NUNCA rompe la venta: todo va en try/catch, se loguea y sigue. Sin receta, sin bodega
//  habilitada (Restaurant.bodegaEnabled) o sin insumos: no hace nada.
// ═══════════════════════════════════════════════════════════
import crypto from "crypto";
import { after } from "next/server";
import { prisma, runInTx } from "@/lib/prisma";
import { aplicarEfecto } from "@/lib/bodega/movimientos";
import { aUnidadBase } from "@/lib/bodega/recetas";
import { bodegasConDescuento } from "@/lib/bodega/descuentoConfig";
import { leerCombos } from "@/lib/bodega/combos";

type Tx = any;

export const MOTIVO_VENTA = "venta";
export const MOTIVO_VENTA_ANULADA = "venta_anulada";
const REGISTRADO_POR = "Descuento automático";
const EPS = 1e-6;

/** Referencia única del pedido en los movimientos (detalle.ventaRef). */
export function refVenta(posOrderId: string): string {
  return `pos:${posOrderId}`;
}

// ── Lectura tolerante de los ítems (formatos: espejo QC, Toteat, Uber) ──────────

export type ItemVenta = {
  productId: string | null;
  code: string | null;
  nombre: string;
  menuRestaurantId: string | null;
  qty: number;
  optionIds: string[];
  optionNombres: string[];
};

const s = (v: unknown): string => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "").trim();

/** Normaliza un nombre para comparar: minúsculas, sin tildes ni espacios repetidos. */
export function norm(v: string): string {
  return v.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}

export function leerItems(raw: unknown): ItemVenta[] {
  if (!Array.isArray(raw)) return [];
  const out: ItemVenta[] = [];
  for (const r of raw) {
    if (!r || typeof r !== "object") continue;
    const it = r as Record<string, unknown>;
    const qty = Number(it.quantity ?? it.qty ?? 1);
    if (!Number.isFinite(qty) || qty <= 0) continue;
    const optionIds = new Set<string>();
    const optionNombres = new Set<string>();
    if (Array.isArray(it.optionIds)) for (const o of it.optionIds) { const v = s(o); if (v) optionIds.add(v); }
    for (const key of ["options", "selectedOptions", "modifiers"]) {
      const arr = it[key];
      if (!Array.isArray(arr)) continue;
      for (const o of arr) {
        if (typeof o === "string") { if (o.trim()) optionNombres.add(norm(o)); continue; }
        if (!o || typeof o !== "object") continue;
        const ob = o as Record<string, unknown>;
        const id = s(ob.value_id ?? ob.optionId);
        if (id) optionIds.add(id);
        const nombre = s(ob.value ?? ob.optionName ?? ob.name ?? ob.productName ?? ob.title);
        if (nombre) optionNombres.add(norm(nombre));
      }
    }
    out.push({
      productId: s(it.product_id ?? it.dishId) || null,
      code: s(it.toteat_code ?? it.productCode ?? it.productId) || null,
      nombre: s(it.productName ?? it.name ?? it.dishName ?? it.title),
      menuRestaurantId: s(it.menuRestaurantId ?? it.menu_restaurant_id) || null,
      qty,
      optionIds: [...optionIds],
      optionNombres: [...optionNombres],
    });
  }
  return out;
}

/** Huella del pedido: si no cambió (mismos ítems, mismo estado), no se recalcula. */
function huellaDe(items: ItemVenta[], activo: boolean, conEnvases: boolean): string {
  const partes = items
    .map((i) => [i.productId || "", i.code || "", norm(i.nombre), i.qty, [...i.optionIds].sort().join(","), [...i.optionNombres].sort().join(",")].join("|"))
    .sort();
  return crypto.createHash("sha1").update(JSON.stringify({ partes, activo, conEnvases })).digest("hex").slice(0, 16);
}

// ── Cálculo del consumo deseado ─────────────────────────────────────────────────

type InsumoMin = { id: string; bodegaId: string; unidadBase: string; nombre: string; contenidoPorUnidad: number | null; unidadContenido: string | null };
type Consumo = Map<string, { cantidad: number; insumo: InsumoMin }>;

const INSUMO_MIN = { id: true, bodegaId: true, unidadBase: true, nombre: true, contenidoPorUnidad: true, unidadContenido: true } as const;

async function calcularConsumo(
  tx: Tx,
  items: ItemVenta[],
  restaurantesHabilitados: string[],
  conEnvases: boolean,
): Promise<{ consumo: Consumo; sinMatch: string[] }> {
  const consumo: Consumo = new Map();
  const sinMatch: string[] = [];
  if (!items.length || !restaurantesHabilitados.length) return { consumo, sinMatch };

  // Platos de los locales habilitados (incluye borrados: el pedido pudo ser antes del borrado).
  const dishes: { id: string; name: string; restaurantId: string; toteatProductId: string | null; deletedAt: Date | null }[] =
    await tx.dish.findMany({
      where: { restaurantId: { in: restaurantesHabilitados } },
      select: { id: true, name: true, restaurantId: true, toteatProductId: true, deletedAt: true },
    });
  const porId = new Map(dishes.map((d) => [d.id, d]));
  const porCodigo = new Map<string, typeof dishes[number]>();
  const porNombre = new Map<string, typeof dishes[number][]>();
  for (const d of dishes) {
    if (d.toteatProductId && !porCodigo.has(d.toteatProductId) && !d.deletedAt) porCodigo.set(d.toteatProductId, d);
    const k = norm(d.name);
    const arr = porNombre.get(k) || [];
    arr.push(d);
    porNombre.set(k, arr);
  }
  const resolver = (it: ItemVenta) => {
    if (it.productId && porId.has(it.productId)) return porId.get(it.productId)!;
    if (it.code && porCodigo.has(it.code)) return porCodigo.get(it.code)!;
    const cands = (porNombre.get(norm(it.nombre)) || []).filter((d) => !it.menuRestaurantId || d.restaurantId === it.menuRestaurantId);
    // Preferir platos vigentes y, entre ellos, el del local dueño del ítem.
    return cands.find((d) => !d.deletedAt) || cands[0] || null;
  };

  const resueltos: { it: ItemVenta; dishId: string }[] = [];
  for (const it of items) {
    const d = resolver(it);
    if (d) resueltos.push({ it, dishId: d.id });
    else if (it.nombre) sinMatch.push(it.nombre);
  }
  if (!resueltos.length) return { consumo, sinMatch };

  const RECETA_SEL = {
    dishId: true, modo: true,
    insumo: { select: INSUMO_MIN },
    lineas: { select: { tipo: true, cantidad: true, unidad: true, insumo: { select: INSUMO_MIN } } },
    modificadores: { select: { optionId: true, cantidad: true, unidad: true, option: { select: { name: true } }, insumo: { select: INSUMO_MIN } } },
  } as const;
  const recetas: any[] = await tx.receta.findMany({ where: { dishId: { in: [...new Set(resueltos.map((r) => r.dishId))] } }, select: RECETA_SEL });
  const recetaDe = new Map(recetas.map((r) => [r.dishId as string, r]));
  // Combos: descuentan las recetas de los platos que los componen (src/lib/bodega/combos.ts).
  const comboIds = recetas.filter((r) => r.modo === "combo").map((r) => r.dishId as string);
  const partesDe = await leerCombos(tx, comboIds);
  const faltan = [...new Set([...partesDe.values()].flat().map((p) => p.dishId))].filter((id) => !recetaDe.has(id));
  if (faltan.length) for (const r of await tx.receta.findMany({ where: { dishId: { in: faltan } }, select: RECETA_SEL })) recetaDe.set(r.dishId, r);

  const sumar = (insumo: InsumoMin, cantidad: number, unidad: string) => {
    const q = aUnidadBase(cantidad, unidad, insumo);
    if (q == null) {
      console.warn("[bodega/descontarVenta] unidad incompatible", insumo.id, unidad, "→", insumo.unidadBase);
      return;
    }
    const cur = consumo.get(insumo.id);
    if (cur) cur.cantidad += q;
    else consumo.set(insumo.id, { cantidad: q, insumo });
  };

  // Descuenta una receta `qty` veces (sin modificadores: esos van con el ítem vendido; dentro de
  // un combo, lo elegido se cubre con los modificadores del propio combo).
  const aplicar = (r: any, qty: number) => {
    if (r.modo === "no_descontar" || r.modo === "combo") return;
    if (r.modo === "tal_cual") {
      if (r.insumo) sumar(r.insumo, qty, r.insumo.unidadBase); // 1 unidad del insumo por venta
      return;
    }
    for (const l of r.lineas) {
      if (l.tipo === "envase" && !conEnvases) continue; // envases: solo para llevar / delivery
      sumar(l.insumo, l.cantidad * qty, l.unidad);
    }
  };
  const modificadores = (r: any, it: ItemVenta) => {
    for (const m of r.modificadores) {
      const elegido = it.optionIds.includes(m.optionId) || (!!m.option?.name && it.optionNombres.includes(norm(m.option.name)));
      if (elegido) sumar(m.insumo, m.cantidad * it.qty, m.unidad); // puede ser negativa («Sin pan»)
    }
  };

  for (const { it, dishId } of resueltos) {
    const r = recetaDe.get(dishId);
    if (!r) continue; // plato sin receta: no descuenta
    if (r.modo === "no_descontar") continue;
    if (r.modo === "combo") {
      for (const p of partesDe.get(dishId) || []) {
        const rp = recetaDe.get(p.dishId);
        if (rp) aplicar(rp, it.qty * p.cantidad);
      }
      modificadores(r, it);
      continue;
    }
    aplicar(r, it.qty);
    modificadores(r, it);
  }
  for (const [k, v] of consumo) if (!(v.cantidad > EPS)) consumo.delete(k);
  return { consumo, sinMatch };
}

// ── Conciliación ────────────────────────────────────────────────────────────────

export type ResultadoDescuento =
  | { ok: true; accion: "sin-bodega" | "apagado" | "sin-cambios" | "aplicado" | "no-encontrado"; movimientos?: number }
  | { ok: false; error: string };

/**
 * Concilia la bodega con el pedido `posOrderId`. Idempotente y segura de llamar después
 * de cualquier cambio del pedido (creación, ronda, quitar ítem, cobro, anulación).
 * NUNCA lanza: devuelve { ok:false } y loguea.
 */
export async function sincronizarDescuentoVenta(posOrderId: string): Promise<ResultadoDescuento> {
  if (!posOrderId) return { ok: true, accion: "no-encontrado" };
  const ref = refVenta(posOrderId);
  try {
    return await runInTx(async (tx: Tx) => {
      // Candado por pedido: dos llamadas simultáneas (p. ej. ronda + cobro) se ordenan.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${ref}))`;

      const po = await tx.posOrder.findUnique({
        where: { id: posOrderId },
        select: { id: true, restaurantId: true, externalId: true, posStatus: true, anuladaAt: true, saleType: true, items: true, rawPayload: true, tableLabel: true, orderReference: true, vendorName: true, createdAt: true },
      });
      if (!po) return { ok: true, accion: "no-encontrado" } as const;
      if ((po.externalId || "").startsWith("TEST-")) return { ok: true, accion: "sin-bodega" } as const; // pedidos de prueba de Toteat

      const items = leerItems(po.items);
      // Locales involucrados: el que prepara, la marca de origen (multimarca) y los dueños de la carta compartida.
      const raw = po.rawPayload && typeof po.rawPayload === "object" && !Array.isArray(po.rawPayload) ? (po.rawPayload as Record<string, any>) : {};
      const locales = new Set<string>([po.restaurantId]);
      if (typeof raw.brandOrigin?.id === "string") locales.add(raw.brandOrigin.id);
      for (const it of items) if (it.menuRestaurantId) locales.add(it.menuRestaurantId);
      const rests: { id: string; bodegaEnabled: boolean; bodegaId: string | null }[] = await tx.restaurant.findMany({
        where: { id: { in: [...locales] } },
        select: { id: true, bodegaEnabled: true, bodegaId: true },
      });
      const habilitados = rests.filter((r) => r.bodegaEnabled && r.bodegaId);
      if (!habilitados.length) return { ok: true, accion: "sin-bodega" } as const; // inventario apagado: nada

      const activo = po.posStatus !== "canceled" && !po.anuladaAt;
      const conEnvases = !(po.saleType === "dine-in" || po.saleType === "dinein");
      const huella = huellaDe(items, activo, conEnvases);

      // Lo ya registrado para este pedido (por bodega + fecha, para usar el índice).
      const bodegas = new Set<string>(habilitados.map((r) => r.bodegaId as string));
      const desde = new Date(po.createdAt.getTime() - 24 * 3600_000);
      const previos: { insumoId: string; bodegaId: string; tipo: string; cantidad: number; costoTotal: number | null; detalle: any }[] =
        await tx.movimientoInsumo.findMany({
          where: { bodegaId: { in: [...bodegas] }, fecha: { gte: desde }, motivo: { in: [MOTIVO_VENTA, MOTIVO_VENTA_ANULADA] }, detalle: { path: ["ventaRef"], equals: ref } },
          orderBy: [{ fecha: "asc" }, { id: "asc" }],
          select: { insumoId: true, bodegaId: true, tipo: true, cantidad: true, costoTotal: true, detalle: true },
        });
      // Interruptor «Descontar automáticamente» (por bodega, por defecto apagado).
      const encendidas = await bodegasConDescuento([...bodegas]);
      if (!previos.length && !encendidas.size) return { ok: true, accion: "apagado" } as const;
      if (activo && !encendidas.size) return { ok: true, accion: "apagado" } as const; // nada nuevo que hacer
      if (previos.length && previos[previos.length - 1].detalle?.huella === huella) {
        return { ok: true, accion: "sin-cambios" } as const;
      }

      const { consumo } = activo && encendidas.size
        ? await calcularConsumo(tx, items, habilitados.filter((r) => encendidas.has(r.bodegaId as string)).map((r) => r.id), conEnvases)
        : { consumo: new Map() as Consumo };
      // Solo insumos de bodegas con el descuento encendido.
      for (const [k, v] of consumo) if (!encendidas.has(v.insumo.bodegaId)) consumo.delete(k);

      // Neto registrado por insumo: lo pedido (para conciliar) y lo que de verdad salió de los lotes.
      const neto = new Map<string, { pedido: number; aplicado: number; costo: number; bodegaId: string }>();
      for (const m of previos) {
        const n = neto.get(m.insumoId) || { pedido: 0, aplicado: 0, costo: 0, bodegaId: m.bodegaId };
        const pedido = Number(m.detalle?.pedido);
        const signo = m.tipo === "retiro" ? 1 : -1;
        n.pedido += signo * (Number.isFinite(pedido) ? pedido : m.cantidad);
        n.aplicado += signo * m.cantidad;
        n.costo += signo * (m.costoTotal || 0);
        neto.set(m.insumoId, n);
      }

      const fecha = new Date();
      const etiqueta = po.tableLabel || (po.orderReference ? `#${po.orderReference}` : "") || po.vendorName || po.id.slice(-6);
      const base = { restaurantId: po.restaurantId, motivo: MOTIVO_VENTA, registradoPor: REGISTRADO_POR, fecha };
      let movimientos = 0;

      const ids = new Set<string>([...consumo.keys(), ...neto.keys()]);
      for (const insumoId of ids) {
        const deseado = consumo.get(insumoId)?.cantidad ?? 0;
        const n = neto.get(insumoId) || { pedido: 0, aplicado: 0, costo: 0, bodegaId: consumo.get(insumoId)!.insumo.bodegaId };
        const bodegaId = consumo.get(insumoId)?.insumo.bodegaId ?? n.bodegaId;
        // Bodega apagada y pedido vigente: se deja como está (ni descuenta ni devuelve).
        // Si el pedido se anuló, devuelve aunque esté apagada.
        if (activo && !encendidas.has(bodegaId)) continue;
        const delta = deseado - n.pedido;
        if (Math.abs(delta) <= EPS) continue;

        if (delta > 0) {
          // Sale de la bodega (FIFO). Si no alcanza, sale lo que hay (como en Producir).
          const eff = await aplicarEfecto(tx, { insumoId, tipo: "retiro", cantidad: delta, fecha });
          await tx.movimientoInsumo.create({
            data: {
              ...base, insumoId, bodegaId, tipo: "retiro", nota: `Venta · ${etiqueta}`,
              cantidad: eff.cantidadAplicada, costoUnitario: eff.costoUnitario, costoTotal: eff.costoTotal,
              detalle: { ...eff.detalle, ventaRef: ref, posOrderId: po.id, pedido: delta, huella },
            },
          });
        } else {
          // Vuelve a la bodega lo que había salido (anulación o ítem quitado), a su mismo costo.
          const devolver = Math.max(0, Math.min(-delta, n.aplicado));
          const cu = n.aplicado > EPS ? n.costo / n.aplicado : 0;
          let detalleEff: any = {};
          let costoUnitario: number | null = null, costoTotal = 0;
          if (devolver > EPS) {
            const eff = await aplicarEfecto(tx, { insumoId, tipo: "ingreso", cantidad: devolver, precioConIva: cu, fecha });
            detalleEff = eff.detalle; costoUnitario = eff.costoUnitario; costoTotal = eff.costoTotal;
          }
          await tx.movimientoInsumo.create({
            data: {
              ...base, motivo: MOTIVO_VENTA_ANULADA, insumoId, bodegaId, tipo: "ingreso",
              nota: `${activo ? "Ajuste de venta" : "Venta anulada"} · ${etiqueta}`,
              cantidad: devolver > EPS ? devolver : 0, costoUnitario, costoTotal,
              detalle: { ...detalleEff, ventaRef: ref, posOrderId: po.id, pedido: -delta, huella },
            },
          });
        }
        movimientos++;
      }
      return { ok: true, accion: movimientos ? "aplicado" : "sin-cambios", movimientos } as const;
    }, { timeout: 20000 });
  } catch (e: any) {
    // P2021/P2022: faltan las tablas de Recetas (migración 07) → silencio relativo.
    const code = e?.code;
    console.error("[bodega/descontarVenta] no se pudo descontar", posOrderId, code || "", String(e?.message ?? e).slice(0, 300));
    return { ok: false, error: String(e?.message ?? e) };
  }
}

/**
 * Programa la conciliación SIN bloquear la respuesta (after() de Next; fuera de una
 * request, en segundo plano). Nunca lanza. Úsala desde cualquier punto de la venta.
 */
export function programarDescuentoVenta(posOrderId: string | null | undefined): void {
  if (!posOrderId) return;
  const run = () => sincronizarDescuentoVenta(posOrderId).then(() => undefined).catch(() => undefined);
  try {
    after(run);
  } catch {
    void run();
  }
}

/** Igual que programarDescuentoVenta, ubicando el/los PosOrder por externalId (p. ej. "ue-<id>", "oo-<id>"). */
export function programarDescuentoVentaPorExternalId(externalId: string, restaurantId?: string): void {
  if (!externalId) return;
  const run = async () => {
    try {
      const pos = await prisma.posOrder.findMany({ where: { externalId, ...(restaurantId ? { restaurantId } : {}) }, select: { id: true } });
      for (const p of pos) await sincronizarDescuentoVenta(p.id);
    } catch (e) {
      console.error("[bodega/descontarVenta] externalId", externalId, String(e).slice(0, 300));
    }
  };
  try {
    after(run);
  } catch {
    void run();
  }
}
