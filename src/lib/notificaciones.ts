import { esRuteado } from "@/lib/ventas/ruteados";
// Notificaciones del panel (dueño, dic 2026). Se CALCULAN al momento desde los datos que ya existen (encuestas,
// pedidos, caja, suscripción, recuperación, ventas): no hay tabla nueva. Cada aviso tiene un id estable; lo único
// que se guarda es qué ids ya vio alguien del local (PanelActivity «notif_visto»). Si cualquiera del local abre la
// campana o la página, todo lo que se mostró queda leído para todos, haya hecho clic o no.
// Solo en el panel: nada se manda por correo.
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { chileDayRangeUtc } from "@/lib/driver/serialize";
import { usoTienda } from "@/lib/billing/order-limits";
import { propinaRestable } from "@/lib/ventas/propina";
import { pruebasDe } from "@/lib/pruebas";

export type Nivel = "urgente" | "aviso" | "info";
export type Aviso = {
  id: string; nivel: Nivel; icono: string; titulo: string; cuerpo: string;
  href?: string; cta?: string; at: string; soloDueno?: boolean;
  /** Valoraciones: nota de 1 a 5 (o el promedio del día), se dibuja con estrellas. */
  estrellas?: number;
};

const VENTANA_DIAS = 14;
const H = 3600e3, D = 24 * H;
const ymdChile = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago" }).format(d);
const a9 = (ymd: string) => new Date(chileDayRangeUtc(ymd).start.getTime() + 9 * H); // 9:00 de ese día en Chile
const sumaDias = (ymd: string, n: number) => ymdChile(new Date(chileDayRangeUtc(ymd).start.getTime() + 12 * H + n * D));
const fmt = (n: number) => `$${Math.round(n).toLocaleString("es-CL")}`;
const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const diaSemana = (ymd: string) => DIAS[new Date(`${ymd}T12:00:00Z`).getUTCDay()];
const fechaCorta = (d: Date) => d.toLocaleDateString("es-CL", { day: "numeric", month: "long", timeZone: "America/Santiago" });
const promedio = (ratings: unknown) => {
  const r = (ratings && typeof ratings === "object" ? ratings : {}) as Record<string, { v?: number }>;
  const vs = Object.values(r).map((x) => Number(x?.v)).filter((v) => v >= 1 && v <= 5);
  return vs.length ? vs.reduce((a, b) => a + b, 0) / vs.length : null;
};
const uno = (n: number, s: string, p: string) => `${n} ${n === 1 ? s : p}`;
const safe = async <T,>(p: Promise<T>, def: T): Promise<T> => { try { return await p; } catch { return def; } };

/** Ventas por día (Chile) en un rango: mismo criterio que el Inicio (POS + online sin espejo, sin propinas ni despacho). */
async function ventasPorDia(restaurantId: string, desde: string, hasta: string): Promise<Map<string, number>> {
  const start = chileDayRangeUtc(desde).start, end = chileDayRangeUtc(hasta).end;
  const [pos, online] = await Promise.all([
    prisma.posOrder.findMany({ where: { restaurantId, posStatus: { not: "canceled" }, provider: { not: "legacy" }, createdAt: { gte: start, lte: end } }, select: { totalAmount: true, tipAmount: true, deliveryFee: true, createdAt: true, externalId: true, rawPayload: true } }),
    prisma.onlineOrder.findMany({ where: { restaurantId, status: { not: "CANCELLED" }, source: { in: ["ecommerce", "toteat-import"] }, createdAt: { gte: start, lte: end }, OR: [{ paymentStatus: "paid" }, { paymentMethod: { notIn: ["webpay", "flow", "mercadopago"] } }] }, select: { id: true, total: true, deliveryFee: true, createdAt: true } }),
  ]);
  const espejo = new Set(pos.filter((o) => o.externalId?.startsWith("oo-")).map((o) => o.externalId!.slice(3)));
  const m = new Map<string, number>();
  for (const o of pos) { if (esRuteado(o.rawPayload)) continue; const k = ymdChile(o.createdAt); m.set(k, (m.get(k) || 0) + Math.max(0, (o.totalAmount || 0) - (o.deliveryFee || 0) - propinaRestable(o))); }
  for (const o of online) { if (espejo.has(o.id)) continue; const k = ymdChile(o.createdAt); m.set(k, (m.get(k) || 0) + Math.max(0, (o.total || 0) - (o.deliveryFee ?? 0))); }
  return m;
}

// ── Récord histórico (dueño, dic 2026): el día que más vendió cada local en toda su historia. Se calcula una vez
// (por tramos de 60 días) y se guarda en PlatformSetting «record:<id>»; después solo se suman los días nuevos.
// Llega hasta AYER: hoy se compara en vivo contra este número.
export type RecordVentas = { ymd: string; monto: number; previo: number; desde: string; hasta: string };
export async function mejorDiaHistorico(restaurantId: string): Promise<RecordVentas | null> {
  const hoy = ymdChile(new Date()), ayer = sumaDias(hoy, -1);
  const key = `record:${restaurantId}`;
  const s = await safe(prisma.platformSetting.findUnique({ where: { key } }), null);
  let r: RecordVentas | null = null;
  try { r = s?.value ? (JSON.parse(s.value) as RecordVentas) : null; } catch { r = null; }
  if (r && r.hasta >= ayer) return r;
  let ini: string;
  if (r) ini = sumaDias(r.hasta, 1);
  else {
    const [p, o] = await Promise.all([
      safe(prisma.posOrder.findFirst({ where: { restaurantId, provider: { not: "legacy" } }, orderBy: { createdAt: "asc" }, select: { createdAt: true } }), null),
      safe(prisma.onlineOrder.findFirst({ where: { restaurantId }, orderBy: { createdAt: "asc" }, select: { createdAt: true } }), null),
    ]);
    const f = [p?.createdAt, o?.createdAt].filter((x): x is Date => !!x).sort((x, y) => x.getTime() - y.getTime())[0];
    if (!f) return null;
    ini = ymdChile(f);
  }
  if (ini > ayer) return r;
  let best = r ? { ymd: r.ymd, monto: r.monto, previo: r.previo } : { ymd: "", monto: 0, previo: 0 };
  for (let a = ini; a <= ayer;) {
    let b = sumaDias(a, 59); if (b > ayer) b = ayer;
    const m = await ventasPorDia(restaurantId, a, b);
    for (const [k, v] of [...m.entries()].sort((x, y) => x[0].localeCompare(y[0]))) if (v > best.monto) best = { ymd: k, monto: v, previo: best.monto };
    a = sumaDias(b, 1);
  }
  const nuevo: RecordVentas = { ...best, desde: r?.desde || ini, hasta: ayer };
  const value = JSON.stringify(nuevo);
  await safe(prisma.platformSetting.upsert({ where: { key }, update: { value }, create: { key, value } }), null);
  return nuevo;
}

const ABIERTO: Prisma.PosOrderWhereInput = { posStatus: { notIn: ["canceled", "delivered"] }, opsStage: { not: "delivered" }, completedAt: null, closedUnpaidAt: null };

/** Todos los avisos de un local, del más nuevo al más viejo. */
export async function avisosDe(restaurantId: string): Promise<Aviso[]> {
  const ahora = new Date();
  const hoy = ymdChile(ahora), ayer = sumaDias(hoy, -1);
  const desde = new Date(ahora.getTime() - VENTANA_DIAS * D);
  const out: Aviso[] = [];
  const add = (a: Omit<Aviso, "at"> & { at: Date }) => { if (a.at.getTime() <= ahora.getTime()) out.push({ ...a, at: a.at.toISOString() }); };

  const r = await prisma.restaurant.findUnique({
    where: { id: restaurantId },
    select: { billingExempt: true, subscriptionStatus: true, currentPeriodEnd: true, trialEndsAt: true, flowSubscriptionId: true, plan: true },
  });
  if (!r) return [];

  await Promise.all([
    // ── Encuestas (valoraciones): cada respuesta nueva avisa al tiro (dueño, dic 2026). Las de 1-2★ como urgentes.
    safe(prisma.ecommerceSurveyResponse.findMany({ where: { restaurantId, createdAt: { gte: desde } }, select: { id: true, customerName: true, comment: true, ratings: true, createdAt: true }, orderBy: { createdAt: "desc" }, take: 300 }), []).then((rs) => {
      for (const v of rs) {
        const p = promedio(v.ratings); if (p == null) continue;
        const nombre = v.customerName?.split(" ").slice(0, 2).join(" ");
        add({ id: `val-${v.id}`, nivel: p <= 2 ? "urgente" : "info", icono: p <= 2 ? "⭐" : "💬", at: v.createdAt,
          titulo: v.comment ? (nombre ? `Nuevo comentario de ${nombre}` : "Nuevo comentario") : (nombre ? `Nueva valoración de ${nombre}` : "Nueva valoración"), estrellas: p,
          cuerpo: v.comment ? `«${v.comment.slice(0, 140)}»` : "Sin comentario.",
          href: "/panel/ecommerce/encuesta", cta: "Ver comentarios" });
      }
    }),

    // ── Reservas (dic 2026, src/lib/reservas): solicitudes por aprobar y opiniones bajas («¿Qué te pareció?»).
    // Tabla propia: si todavía no existe (local sin Reservas), safe() devuelve vacío.
    safe(prisma.$queryRaw<{ id: string; nombre: string; personas: number; fecha: string; hora: string; createdAt: Date }[]>`
      SELECT "id","nombre","personas","fecha","hora","createdAt" FROM "Reserva" WHERE "restaurantId" = ${restaurantId} AND "estado" = 'solicitada' AND "inicio" > ${ahora}
      ORDER BY "createdAt" DESC LIMIT 20`, []).then((rs) => {
      for (const r of rs) {
        add({ id: `resv-sol-${r.id}`, nivel: "aviso", icono: "📅", at: r.createdAt,
          titulo: `Reserva por aprobar: ${r.nombre.split(" ").slice(0, 2).join(" ")}`,
          cuerpo: `${uno(r.personas, "persona", "personas")} · ${diaSemana(r.fecha)} ${Number(r.fecha.slice(8))} a las ${r.hora}.`,
          href: `/panel/reservas?fecha=${r.fecha}`, cta: "Revisar" });
      }
    }),
    safe(prisma.$queryRaw<{ id: string; nombre: string; nota: number; opinion: string | null; opinionAt: Date }[]>`
      SELECT "id","nombre","nota","opinion","opinionAt" FROM "Reserva" WHERE "restaurantId" = ${restaurantId} AND "nota" IS NOT NULL AND "fueGoogle" = false
        AND "opinionAt" >= ${desde} ORDER BY "opinionAt" DESC LIMIT 30`, []).then((rs) => {
      for (const r of rs) {
        const nombre = r.nombre.split(" ").slice(0, 2).join(" ");
        add({ id: `resv-op-${r.id}-${r.nota}`, nivel: r.nota <= 2 ? "urgente" : "info", icono: r.nota <= 2 ? "⭐" : "💬", at: r.opinionAt,
          titulo: nombre ? `Opinión de ${nombre} sobre su visita` : "Nueva opinión de una reserva", estrellas: r.nota,
          cuerpo: r.opinion ? `«${r.opinion.slice(0, 140)}»` : "Sin comentario (todavía).",
          href: "/panel/reservas/resenas", cta: "Ver reseñas" });
      }
    }),

    // ── Pedidos que siguen abiertos hace más de 10 horas (probablemente quedaron sin cerrar).
    safe(prisma.posOrder.findMany({ where: { restaurantId, ...ABIERTO, createdAt: { gte: new Date(ahora.getTime() - 7 * D), lte: new Date(ahora.getTime() - 10 * H) } }, select: { id: true, tableLabel: true, saleType: true, totalAmount: true, createdAt: true }, orderBy: { createdAt: "asc" }, take: 50 }), []).then((ps) => {
      if (!ps.length) return;
      const ult = ps[ps.length - 1];
      const nombres = ps.slice(0, 3).map((p) => p.tableLabel || (p.saleType === "delivery" ? "un delivery" : p.saleType === "pickup" ? "un retiro" : "una venta"));
      const total = ps.reduce((a, p) => a + (p.totalAmount || 0), 0);
      add({ id: `abiertos-${ps.map((p) => p.id.slice(-6)).join("")}`.slice(0, 120), nivel: "aviso", icono: "🧾", at: new Date(ult.createdAt.getTime() + 10 * H),
        titulo: `${uno(ps.length, "pedido sigue abierto", "pedidos siguen abiertos")} hace más de 10 horas`,
        cuerpo: `${nombres.join(", ")}${ps.length > 3 ? ` y ${ps.length - 3} más` : ""} · ${fmt(total)}. Probablemente quedaron sin cerrar.`,
        href: "/panel/punto-de-venta", cta: "Ver pedidos" });
    }),

    // ── Cajas cerradas con pedidos todavía abiertos.
    safe(prisma.posCashSession.findMany({ where: { restaurantId, closedAt: { gte: new Date(ahora.getTime() - 7 * D) } }, select: { id: true, openedAt: true, closedAt: true, closedBy: true }, orderBy: { closedAt: "desc" }, take: 20 }), []).then(async (cs) => {
      for (const c of cs) {
        if (!c.closedAt) continue;
        const ps = await safe(prisma.posOrder.findMany({ where: { restaurantId, ...ABIERTO, createdAt: { gte: c.openedAt, lte: c.closedAt } }, select: { totalAmount: true } }), []);
        if (!ps.length) continue;
        add({ id: `caja-${c.id}`, nivel: "aviso", icono: "🔒", at: c.closedAt,
          titulo: `Se cerró la caja con ${uno(ps.length, "pedido sin cerrar", "pedidos sin cerrar")}`,
          cuerpo: `${c.closedBy ? `La cerró ${c.closedBy} · ` : ""}${fmt(ps.reduce((a, p) => a + (p.totalAmount || 0), 0))} en pedidos abiertos.`,
          href: "/panel/punto-de-venta", cta: "Revisar" });
      }
    }),

    // ── Prueba gratis de un módulo (dueño, dic 2026): desde el día 5, con lo que logró en la prueba, para animarlo
    // a activarlo antes de que se apague (con el descuento del primer mes).
    safe((async () => {
      const ps = (await pruebasDe([restaurantId]))[restaurantId] || {};
      const NOM: Record<string, string> = { "tienda-online": "la tienda online", "punto-de-venta": "el punto de venta", inventario: "Inventario", finanzas: "Finanzas", "pedidos-whatsapp": "Pedidos Wsp", "recuperacion-de-clientes": "Campañas y recuperación", repartidores: "Repartidores", reservas: "Reservas" };
      // Prueba completa (todos los módulos a la vez, dic 2026): un solo aviso en vez de uno por módulo.
      const porFin = new Map<string, number>();
      for (const pr of Object.values(ps)) if (pr?.estado === "activa") porFin.set(pr.fin, (porFin.get(pr.fin) || 0) + 1);
      const juntos = new Set([...porFin.entries()].filter(([, n]) => n >= 3).map(([f]) => f));
      const logros: string[] = [];
      for (const [m, pr] of Object.entries(ps)) {
        if (!pr || pr.estado !== "activa") continue;
        const ini = new Date(pr.inicio), fin = new Date(pr.fin);
        // Desde el día 5 de la prueba (en las pruebas largas, 2 días antes del fin).
        const dia5 = new Date(Math.max(ini.getTime() + 4 * D, fin.getTime() - 3 * D));
        if (ahora < dia5 || ahora >= fin) continue;
        const quedan = Math.max(1, Math.ceil((fin.getTime() - ahora.getTime()) / D));
        let logro = "";
        if (m === "tienda-online" || m === "punto-de-venta") {
          const os = await safe(prisma.posOrder.findMany({ where: { restaurantId, createdAt: { gte: ini }, posStatus: { not: "canceled" }, provider: m === "tienda-online" ? "ecommerce" : { notIn: ["ecommerce", "legacy"] } }, select: { totalAmount: true, tipAmount: true, paidAmount: true, rawPayload: true }, take: 5000 }), []);
          const total = os.reduce((a, o) => a + Math.max(0, (o.totalAmount || 0) - propinaRestable(o)), 0);
          if (os.length) logro = m === "tienda-online" ? `Ya recibiste ${uno(os.length, "pedido", "pedidos")} por ${fmt(total)} con tu tienda online.` : `Ya registraste ${uno(os.length, "venta", "ventas")} por ${fmt(total)} en el punto de venta.`;
        } else if (m === "recuperacion-de-clientes") {
          const n = await safe(prisma.recoveryEnrollment.count({ where: { restaurantId, convertedAt: { gte: ini } } }), 0);
          if (n) logro = `Ya volvieron ${uno(n, "cliente", "clientes")} con el cupón de recuperación.`;
        } else if (m === "reservas") {
          // Reservas: tabla propia (src/lib/reservas/db.ts); si aún no existe, no hay logro.
          const r = await safe(prisma.$queryRaw<{ n: number }[]>`SELECT COUNT(*)::int AS n FROM "Reserva" WHERE "restaurantId" = ${restaurantId} AND "createdAt" >= ${ini} AND "origen" <> 'import'`, []);
          const n = Number(r[0]?.n) || 0;
          if (n) logro = `Ya recibiste ${uno(n, "reserva", "reservas")} con tu página de reservas.`;
        }
        if (juntos.has(pr.fin)) { if (logro) logros.push(logro); continue; }
        add({ id: `prueba5-${m}-${pr.inicio.slice(0, 10)}`, nivel: "aviso", icono: "🎁", at: dia5,
          titulo: quedan === 1 ? `Mañana termina tu prueba de ${NOM[m] || m}` : `Te quedan ${quedan} días de prueba de ${NOM[m] || m}`,
          cuerpo: `${logro ? logro + " " : ""}Actívalo antes del ${fechaCorta(fin)} y sigue sin cortes.`,
          href: "/panel/suscripcion", cta: "Activar", soloDueno: true });
      }
      for (const f of juntos) {
        const fin = new Date(f), dia5 = new Date(fin.getTime() - 3 * D);
        if (ahora < dia5 || ahora >= fin) continue;
        const quedan = Math.max(1, Math.ceil((fin.getTime() - ahora.getTime()) / D));
        add({ id: `prueba5-todo-${f.slice(0, 10)}`, nivel: "aviso", icono: "🎁", at: dia5,
          titulo: quedan === 1 ? "Mañana termina tu prueba gratis" : `Te quedan ${quedan} días de prueba gratis`,
          cuerpo: `${logros.slice(0, 2).join(" ")}${logros.length ? " " : ""}Tienes todos los módulos hasta el ${fechaCorta(fin)}. Elige los que quieres seguir usando y no se corta nada.`,
          href: "/panel/suscripcion", cta: "Elegir módulos", soloDueno: true });
      }
    })(), undefined),

    // ── Clientes recuperados (volvieron con el cupón de recuperación).
    safe(prisma.recoveryEnrollment.findMany({ where: { restaurantId, automation: { in: ["abandonment_survey", "recovery_incentive"] }, status: { not: "failed" }, convertedAt: { gte: new Date(ahora.getTime() - 35 * D) } }, select: { id: true, customerName: true, customerEmail: true, convertedAt: true, convertedOrderId: true, couponCode: true, contextJson: true }, orderBy: { convertedAt: "desc" }, take: 200 }), []).then(async (rs) => {
      if (!rs.length) return;
      // Pedido con que volvió (igual que la pantalla Recuperación): el uso del cupón VUELVE-* manda; si no, el que
      // atribuyó el cron. Antes solo se miraba convertedOrderId, que el canje del cupón no guardaba: por eso algunos
      // avisos no decían cuánto pagó ni el total del mes (dueño, dic 2026).
      const cods = [...new Set(rs.map((x) => x.couponCode?.toUpperCase()).filter((x): x is string => !!x))];
      const usos = cods.length ? await safe(prisma.ecommerceCouponUse.findMany({ where: { couponCode: { in: cods } }, select: { couponCode: true, orderId: true }, orderBy: { createdAt: "asc" } }), []) : [];
      const usoPor = new Map<string, string>();
      for (const u of usos) if (u.orderId && !usoPor.has(u.couponCode.toUpperCase())) usoPor.set(u.couponCode.toUpperCase(), u.orderId);
      const pedidoDe = (x: (typeof rs)[number]) => (x.couponCode ? usoPor.get(x.couponCode.toUpperCase()) : null) || x.convertedOrderId?.replace(/^oo-/, "") || null;
      const ids = [...new Set(rs.map(pedidoDe).filter((x): x is string => !!x))];
      const [ords, pos] = ids.length ? await Promise.all([
        safe(prisma.onlineOrder.findMany({ where: { id: { in: ids } }, select: { id: true, total: true, deliveryFee: true } }), []),
        safe(prisma.posOrder.findMany({ where: { id: { in: ids } }, select: { id: true, totalAmount: true, deliveryFee: true, tipAmount: true, paidAmount: true, rawPayload: true } }), []),
      ]) : [[], []];
      // Mismo monto que la pantalla Recuperación: sin despacho ni propina.
      const monto = new Map([...ords.map((o) => [o.id, Math.max(0, (o.total || 0) - (o.deliveryFee || 0))] as const), ...pos.map((o) => [o.id, Math.max(0, (o.totalAmount || 0) - (o.deliveryFee || 0) - propinaRestable(o))] as const)]);
      const mes = ymdChile(ahora).slice(0, 7);
      // Una persona = un cliente recuperado (dueño, dic 2026: Hand Roll decía 15 y eran menos). Si volvió con la encuesta
      // y además con el cupón, hay dos registros: se cuenta y se avisa una sola vez, con el más reciente.
      const persona = (x: (typeof rs)[number]) => (x.customerEmail || x.id).trim().toLowerCase();
      const vistos = new Set<string>();
      const unicos = rs.filter((x) => { const k = persona(x); if (vistos.has(k)) return false; vistos.add(k); return true; });
      // Un pedido por persona: el de su registro más reciente que lo tenga (encuesta o cupón). Antes se sumaban los
      // pedidos de los dos registros y una persona podía contar dos veces en el total del mes.
      const pedidoPersona = new Map<string, string>();
      for (const x of rs) { const k = persona(x), o = pedidoDe(x); if (o && !pedidoPersona.has(k)) pedidoPersona.set(k, o); }
      // Acumulado del mes HASTA cada recuperación (dueño, dic 2026: todos los avisos decían el total de hoy).
      const acumulado = (x: (typeof rs)[number]) => {
        const at = x.convertedAt!.getTime(), m = ymdChile(x.convertedAt!).slice(0, 7);
        const hasta = unicos.filter((y) => y.convertedAt && y.convertedAt.getTime() <= at && ymdChile(y.convertedAt).slice(0, 7) === m);
        return { n: hasta.length, total: hasta.reduce((t, y) => t + (monto.get(pedidoPersona.get(persona(y)) || "") || 0), 0), esteMes: m === mes };
      };
      for (const x of unicos) {
        if (!x.convertedAt || x.convertedAt < desde) continue;
        // Los de la lista importada (CSV, sin pedidos en QuieroComer) traen 120 días de relleno: no son días reales.
        const ctx = (x.contextJson as { daysSince?: number; orders?: number } | null) || null;
        const importado = ctx?.orders === 0;
        const dias = importado ? null : Number(ctx?.daysSince) || null;
        const pago = monto.get(pedidoPersona.get(persona(x)) || "");
        const ac = acumulado(x);
        add({ id: `rec-${x.id}`, nivel: "info", icono: "💚", at: x.convertedAt,
          titulo: `Recuperaste a ${x.customerName?.split(" ").slice(0, 2).join(" ") || "un cliente"}`,
          cuerpo: `${importado ? "Era de tu lista importada y compró" : `Volvió${dias ? ` después de ${dias} días sin pedir` : ""}`}${x.couponCode ? ` con el cupón ${x.couponCode}` : ""}${pago ? ` y pagó ${fmt(pago)}` : ""}. ${ac.esteMes ? "Este mes llevas" : "Ese mes llevabas"} ${uno(ac.n, "cliente recuperado", "clientes recuperados")}${ac.total ? ` · ${fmt(ac.total)}` : ""}.`,
          href: "/panel/campanas/recuperacion?ver=recuperados", cta: "Ver clientes" });
      }
    }),

    // ── Tope de pedidos de la tienda online (por ciclo).
    safe(usoTienda(restaurantId), null).then((u) => {
      if (!u || u.limite == null || u.pct < 80) return;
      const lleno = u.usados >= u.limite;
      add({ id: `tope${lleno ? 100 : 80}-${u.inicio.slice(0, 10)}`, nivel: lleno ? "urgente" : "aviso", icono: "🛍️", at: new Date(Math.max(new Date(u.inicio).getTime(), ahora.getTime() - 6 * H)),
        titulo: lleno ? "Tu tienda online dejó de recibir pedidos" : `Llevas ${u.usados} de ${u.limite} pedidos de tu plan`,
        cuerpo: lleno ? `Llegaste a los ${u.limite} pedidos del ciclo. Vuelve a recibir pedidos el ${fechaCorta(new Date(u.fin))}${u.siguiente ? ` o al pasar a ${u.siguiente.n}` : ""}.` : `Al llegar a ${u.limite}, la tienda deja de recibir pedidos hasta el ${fechaCorta(new Date(u.fin))}.`,
        href: u.siguiente ? `/panel/suscripcion?agregar=tienda:${u.siguiente.id}&revisar=1` : "/panel/suscripcion", cta: u.siguiente ? `Ver ${u.siguiente.n}` : "Ver mi plan", soloDueno: true });
    }),

    // ── Récord histórico: hoy (en vivo) o ayer vendió más que cualquier otro día de su historia.
    safe((async () => {
      const r = await mejorDiaHistorico(restaurantId);
      if (!r) return; // Sucursal nueva también celebra cada récord (dueño, dic 2026: sin mínimo de días).
      const vh = (await ventasPorDia(restaurantId, hoy, hoy)).get(hoy) || 0;
      if (r.monto > 0 && vh > r.monto) {
        add({ id: `maximo-${hoy}`, nivel: "info", icono: "🏆", at: ahora,
          titulo: "¡Hoy rompiste tu récord de ventas!",
          cuerpo: `Hoy llevas ${fmt(vh)} vendidos y es tu mejor día de la historia. El récord anterior era el ${diaSemana(r.ymd)} ${fechaCorta(new Date(`${r.ymd}T15:00:00Z`))}, con ${fmt(r.monto)}.`,
          href: "/panel", cta: "Ver Inicio" });
      } else if (r.ymd === ayer && r.previo > 0) {
        add({ id: `maximo-${ayer}`, nivel: "info", icono: "🏆", at: a9(hoy),
          titulo: "¡Ayer rompiste tu récord de ventas!",
          cuerpo: `${fmt(r.monto)}: el día que más has vendido en tu historia (el récord anterior era ${fmt(r.previo)}).`,
          href: "/panel/analytics?pestana=ventas&periodo=ayer", cta: "Ver reporte" });
      }
    })(), undefined),

    // ── Logros según sus ventas (ayer vs. el mismo día de las semanas anteriores). Solo buenas noticias: el aviso
    // «Ayer vendiste X% menos» se quitó (dueño, dic 2026: molesta).
    safe(ventasPorDia(restaurantId, sumaDias(hoy, -57), ayer), new Map<string, number>()).then((v) => {
      const va = v.get(ayer) || 0;
      const prev = [7, 14, 21, 28, 35, 42, 49, 56].map((n) => v.get(sumaDias(ayer, -n)) || 0);
      const dia = diaSemana(ayer);
      const conDatos = prev.filter((x) => x > 0).length;
      if (va > 0 && conDatos >= 4 && va > Math.max(...prev)) {
        add({ id: `record-${ayer}`, nivel: "info", icono: "🎉", at: a9(hoy),
          titulo: `¡Récord! Tu mejor ${dia}`,
          cuerpo: `${fmt(va)} en ventas, ${Math.round(((va - Math.max(...prev)) / Math.max(...prev)) * 100)}% más que tu ${dia} más alto de las últimas 8 semanas.`,
          href: "/panel/analytics?pestana=ventas&periodo=ayer", cta: "Ver reporte" });
      }
    }),
    // ── Inventario: familias que llegaron al mínimo (dic 2026). Solo campana, un aviso por día; respeta el
    // interruptor «Aviso cuando un insumo llega al mínimo» de Configuración de Inventario.
    safe((async () => {
      const rest = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { bodegaEnabled: true, bodegaId: true, bodega: { select: { avisoMinimo: true } } } });
      if (!rest?.bodegaEnabled || !rest.bodegaId || rest.bodega?.avisoMinimo === false) return;
      const [ins, cfg] = await Promise.all([
        prisma.insumo.findMany({ where: { bodegaId: rest.bodegaId, activo: true, familia: { not: null } }, select: { familia: true, stockActual: true } }),
        prisma.familiaConfig.findMany({ where: { bodegaId: rest.bodegaId, stockMinimo: { gt: 0 } }, select: { familia: true, stockMinimo: true } }),
      ]);
      const sum = new Map<string, number>();
      ins.forEach((i) => { const f = (i.familia || "").trim(); if (f) sum.set(f, (sum.get(f) || 0) + i.stockActual); });
      const bajos = cfg.filter((c) => (sum.get(c.familia) || 0) <= c.stockMinimo).map((c) => c.familia);
      if (!bajos.length) return;
      const lista = bajos.slice(0, 4).join(", ") + (bajos.length > 4 ? ` y ${uno(bajos.length - 4, "más", "más")}` : "");
      add({ id: `stock-${hoy}`, nivel: "aviso", icono: "📦", at: a9(hoy) <= ahora ? a9(hoy) : ahora,
        titulo: `${uno(bajos.length, "producto llegó", "productos llegaron")} al mínimo`,
        cuerpo: `${lista}. Revisa qué pedir.`, href: "/panel/bodega/por-comprar", cta: "Ver por comprar" });
    })(), undefined),
  ]);

  // ── Platos muy vendidos sin foto (una sugerencia por semana).
  if (!out.some((a) => a.id.startsWith("foto-"))) {
    const lunes = sumaDias(hoy, -((new Date(`${hoy}T12:00:00Z`).getUTCDay() + 6) % 7));
    const top = await safe((async () => {
      const desde30 = new Date(ahora.getTime() - 30 * D);
      const ps = await prisma.posOrder.findMany({ where: { restaurantId, posStatus: { not: "canceled" }, createdAt: { gte: desde30 } }, select: { items: true }, take: 3000 });
      const cnt = new Map<string, number>();
      for (const o of ps) for (const it of (Array.isArray(o.items) ? o.items : []) as Record<string, unknown>[]) { const n = String(it.name || "").trim(); if (n) cnt.set(n, (cnt.get(n) || 0) + (Number(it.quantity ?? it.qty) || 1)); }
      return [...cnt.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
    })(), [] as [string, number][]);
    if (top.length) {
      const dishes = await safe(prisma.dish.findMany({ where: { restaurantId, deletedAt: null, isActive: true, name: { in: top.map((t) => t[0]) } }, select: { id: true, name: true, photos: true } }), []);
      const pos = top.findIndex(([n]) => dishes.some((d) => d.name === n && !d.photos?.length));
      if (pos >= 0) {
        const d = dishes.find((x) => x.name === top[pos][0])!;
        add({ id: `foto-${d.id}-${lunes}`, nivel: "info", icono: "💡", at: a9(lunes),
          titulo: `${d.name} no tiene foto`,
          cuerpo: `Es tu ${pos + 1}.º plato más vendido del último mes (${top[pos][1]} unidades). Con una buena foto se ve mucho más en tu carta y en la tienda.`,
          href: "/panel/menus", cta: "Subir foto" });
      }
    }
  }

  // ── Plan: vencimiento, holgura y pago pendiente (solo el dueño).
  if (!r.billingExempt) {
    const fin = r.currentPeriodEnd;
    if (r.subscriptionStatus === "PAST_DUE" && fin) {
      add({ id: `plan-pausa-${fin.toISOString().slice(0, 10)}`, nivel: "urgente", icono: "⛔", at: new Date(fin.getTime() + 5 * D),
        titulo: "Tus pedidos online están en pausa", cuerpo: "No hemos recibido el pago de tu plan. Paga y se reactivan al tiro.",
        href: "/panel/suscripcion", cta: "Pagar ahora", soloDueno: true });
    } else if (fin && fin < ahora && ["ACTIVE", "TRIALING"].includes(r.subscriptionStatus)) {
      add({ id: `plan-vencido-${fin.toISOString().slice(0, 10)}`, nivel: "urgente", icono: "📅", at: fin,
        titulo: "Tu plan venció", cuerpo: `Tienes hasta el ${fechaCorta(new Date(fin.getTime() + 5 * D))} para pagar antes de que se pausen tus pedidos online.`,
        href: "/panel/suscripcion", cta: "Ir a Mi suscripción", soloDueno: true });
    } else if (fin && !r.flowSubscriptionId && fin.getTime() - ahora.getTime() < 3 * D) {
      const dias = Math.max(1, Math.ceil((fin.getTime() - ahora.getTime()) / D));
      add({ id: `plan-vence-${fin.toISOString().slice(0, 10)}`, nivel: "aviso", icono: "📅", at: new Date(fin.getTime() - 3 * D),
        titulo: `Tu plan vence en ${uno(dias, "día", "días")}`, cuerpo: `Se renueva el ${fechaCorta(fin)}. Paga antes para que todo siga funcionando.`,
        href: "/panel/suscripcion", cta: "Ir a Mi suscripción", soloDueno: true });
    }
    // Si la prueba va por módulos (prueba completa, dic 2026), ya avisa el bloque de arriba: no se repite.
    const conPruebaModulos = r.subscriptionStatus === "TRIALING" && Object.values((await safe(pruebasDe([restaurantId]), {} as Awaited<ReturnType<typeof pruebasDe>>))[restaurantId] || {}).some((p) => p?.estado === "activa");
    if (!conPruebaModulos && r.subscriptionStatus === "TRIALING" && r.trialEndsAt && r.trialEndsAt > ahora && r.trialEndsAt.getTime() - ahora.getTime() < 2 * D) {
      add({ id: `prueba-${r.trialEndsAt.toISOString().slice(0, 10)}`, nivel: "aviso", icono: "⏳", at: new Date(r.trialEndsAt.getTime() - 2 * D),
        titulo: "Tu prueba gratis termina pronto", cuerpo: `Termina el ${fechaCorta(r.trialEndsAt)}. Elige tu plan para no perder nada.`,
        href: "/panel/suscripcion", cta: "Elegir plan", soloDueno: true });
    }
  }

  return out.sort((a, b) => b.at.localeCompare(a.at));
}

// Caché: el selector y la campana preguntan seguido, y calcular todo cuesta varias consultas (en locales con mucho
// historial, varios segundos). Se guarda 5 min; las consultas simultáneas comparten el mismo cálculo, y si un cálculo
// pasa de 12 s se responde con lo último que había (o vacío) mientras termina en segundo plano.
const cache = new Map<string, { t: number; v: Aviso[] }>();
const enCurso = new Map<string, Promise<Aviso[]>>();
// Además se guarda en la base (PlatformSetting «avisos:<id>», dic 2026: el panel se ponía lento con varias sucursales):
// cada servidor de Vercel tiene su propia memoria y una sola conexión a la base, así que recalcular en cada uno los
// avisos de 4 sucursales dejaba en fila las demás consultas (Mi suscripción tardaba ~1 min). Ahora se lee lo guardado
// (una consulta) y solo se recalcula si tiene más de 5 minutos.
const AV_MS = 300_000;
export async function avisosCache(restaurantId: string): Promise<Aviso[]> {
  const c = cache.get(restaurantId);
  if (c && Date.now() - c.t < AV_MS) return c.v;
  let p = enCurso.get(restaurantId);
  if (!p) {
    const key = `avisos:${restaurantId}`;
    p = (async () => {
      const g = await safe(prisma.platformSetting.findUnique({ where: { key } }), null);
      if (g?.value && Date.now() - g.updatedAt.getTime() < AV_MS) {
        try { const v = JSON.parse(g.value) as Aviso[]; cache.set(restaurantId, { t: g.updatedAt.getTime(), v }); return v; } catch { /* se recalcula */ }
      }
      const v = await avisosDe(restaurantId).catch(() => [] as Aviso[]);
      cache.set(restaurantId, { t: Date.now(), v });
      const value = JSON.stringify(v);
      await safe(prisma.platformSetting.upsert({ where: { key }, update: { value }, create: { key, value } }), null);
      return v;
    })().finally(() => enCurso.delete(restaurantId));
    enCurso.set(restaurantId, p);
  }
  return Promise.race([p, new Promise<Aviso[]>((ok) => setTimeout(() => ok(c?.v || []), 12_000))]);
}

/** Ids que alguien del local ya vio (últimos 30 días). */
export async function vistos(restaurantIds: string[]): Promise<Map<string, Set<string>>> {
  const rows = await safe(prisma.panelActivity.findMany({
    where: { restaurantId: { in: restaurantIds }, action: "notif_visto", createdAt: { gte: new Date(Date.now() - 30 * D) } },
    select: { restaurantId: true, details: true }, orderBy: { createdAt: "desc" }, take: 3000,
  }), []);
  const m = new Map<string, Set<string>>(restaurantIds.map((id) => [id, new Set<string>()]));
  for (const r of rows) {
    const ids = (r.details as { ids?: unknown } | null)?.ids;
    if (Array.isArray(ids)) for (const id of ids) if (typeof id === "string") m.get(r.restaurantId)?.add(id);
  }
  return m;
}

/** Marca como vistos los ids que se mostraron (por local). Solo guarda los que no estaban ya vistos. */
export async function marcarVistos(porLocal: Record<string, string[]>, ownerId?: string | null) {
  const ya = await vistos(Object.keys(porLocal));
  const data = Object.entries(porLocal)
    .flatMap(([rid, ids]) => {
      const nuevos = [...new Set(ids)].filter((id) => typeof id === "string" && id.length < 200 && !ya.get(rid)?.has(id));
      const partes: { rid: string; ids: string[] }[] = [];
      for (let i = 0; i < nuevos.length; i += 100) partes.push({ rid, ids: nuevos.slice(i, i + 100) });
      return partes;
    });
  if (!data.length) return 0;
  await prisma.panelActivity.createMany({ data: data.map((x) => ({ restaurantId: x.rid, ownerId: ownerId || null, action: "notif_visto", details: { ids: x.ids } })) });
  return data.reduce((a, x) => a + x.ids.length, 0);
}
