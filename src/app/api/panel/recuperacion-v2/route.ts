import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { idsDe, puedeTodas } from "../reportes-v2/sucursales";
import { parseStoreConfig } from "@/lib/ecommerce/store-config";
import { getClientSegmentation, type ClientRow } from "@/lib/ecommerce/client-segmentation";
import { indexEnrollments, surveyMinDays, COUPON_DAYS_AFTER_SURVEY } from "@/lib/ecommerce/recovery-eligibility";
import { readImportedClients, buildImportedChurnedClients } from "@/lib/ecommerce/recoveryImport";
import { cargarBase, itemNames, normEmail, type Grupo } from "../clientes-v2/datos";
import { propinaRestable } from "@/lib/ventas/propina";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Clientes › Recuperación (diseño nuevo, 004 «Clientes v56»). SOLO LECTURA.
// Junta lo que ya guarda la recuperación de hoy (RecoveryEnrollment: encuesta de abandono y cupón, más el uso
// del cupón y el pedido con que volvió) en una fila por cliente, y la cola de los próximos envíos (misma regla
// que el cron: clientes perdidos con 2 o más pedidos, encuesta a los 30 días o 2,5 veces su frecuencia, máx. 90).
// La configuración se guarda con las APIs que ya existen (/api/panel/ecommerce/settings y recovery/import).

const DIA = 864e5;
/** Días desde el cupón sin volver para darlo por «No volvió». */
const DIAS_NO_VOLVIO = 14;

const MOTIVO: Record<string, string> = {
  price: "Precios altos", quality: "Calidad de la comida", delivery_slow: "Delivery lento", delivery_time: "Delivery lento",
  delivery_expensive: "Delivery caro", competitor: "Encontré otro local", bad_service: "Mala atención", other: "Otro",
};
const ORDEN_MOTIVOS = ["Precios altos", "Calidad de la comida", "Delivery lento", "Delivery caro", "Encontré otro local", "Mala atención", "Otro"];
const DETALLE: Record<string, string> = {
  products: "Los productos son caros", delivery_fee: "El costo de envío es alto", portion: "Poca cantidad por el precio", competition: "Otros locales son más baratos",
  food_quality: "Problema con la comida", wrong_order: "Error en el pedido", bad_condition: "Llegó en malas condiciones", attention: "Mala atención",
  too_slow: "Demoró demasiado", expensive: "Delivery muy caro", no_coverage: "No llega a mi zona", driver_issue: "Problema con el repartidor",
  rude_staff: "Trato poco amable", slow_service: "Atención muy lenta", no_response: "No me respondieron", wrong_info: "Información incorrecta",
  better_price: "Mejores precios", better_food: "Mejor comida", better_experience: "Mejor experiencia", convenience: "Más cómodo o cercano",
};

/** Hora del cron de recuperación (vercel.json: «50 10 * * *», en UTC). */
function proximoCron(now = new Date()) {
  const hoy = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 10, 50));
  const t = now < hoy ? hoy : new Date(hoy.getTime() + DIA);
  return t.toISOString();
}

type Paso = "enviada" | "abierta" | "respondida" | "cola";
type Fila = {
  id: string; nombre: string; email: string; clienteId: string | null;
  estado: "recuperada" | "en-espera" | "no-volvio" | "proximo";
  venia: number | null; sinVenir: number | null; ultimo: string | null;
  encuesta: { paso: Paso; fecha: string | null; motivo: string | null; detalle: string | null; comentario: string | null } | null;
  cupon: { codigo: string | null; paso: "enviado" | "abierto" | "usado" | "cola"; fecha: string | null; enviado?: string | null } | null;
  /** Primer correo que recibió (encuesta o cupón). */
  contacto?: string | null;
  /** Sucursal que le escribió (vista «Todas»). */
  sucursal?: string | null;
  volvio: { fecha: string; canal: string; en?: string | null; detalle: string; monto: number; descuento: number; despues: { n: number; monto: number; pedidos: boolean } } | null;
  sale: string | null; // fecha del próximo envío (encuesta o cupón)
  saleQue: "encuesta" | "cupon" | null;
};

type Datos = {
  config: { activa: boolean; cupon: number; maxCorreos: number; diasEncuesta: number };
  kpis: { contactados: number; volvieron: number; venta: number; cuponesEnviados: number; cuponesUsados: number };
  motivos: [string, number][]; respuestas: number; filas: Fila[]; totalProximos: number; importados: number;
  /** Otras sucursales de la marca (una sucursal): para aplicar la misma configuración. */
  hermanas?: { id: string; nombre: string; activa: boolean }[];
  /** Sucursales con la recuperación encendida (vista «Todas»: para el interruptor). */
  activas?: string[];
};

/** Lo mismo para todas las sucursales de una marca (pedidos, envíos, segmentación): se calcula una vez por
 *  marca y se reutiliza 60 s, así «Todas las sucursales» no lo repite por cada sucursal hermana. */
const memo = new Map<string, { t: number; p: Promise<unknown> }>();
function memoizar<T>(k: string, fn: () => Promise<T>, ttl = 60_000): Promise<T> {
  const h = memo.get(k);
  if (h && Date.now() - h.t < ttl) return h.p as Promise<T>;
  const p = fn();
  memo.set(k, { t: Date.now(), p });
  p.catch(() => memo.delete(k));
  if (memo.size > 200) for (const [key, v] of memo) if (Date.now() - v.t > ttl) memo.delete(key);
  return p;
}

async function calcular(restaurantId: string, baseCompartida?: Promise<Awaited<ReturnType<typeof cargarBase>> | null>): Promise<Datos | null> {
  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { brandSlug: true, ecommerceStoreConfig: true } });
  if (!r) return null;
  const allIds = r.brandSlug
    ? (await prisma.restaurant.findMany({ where: { brandSlug: r.brandSlug }, select: { id: true } })).map((x) => x.id)
    : [restaurantId];
  if (!allIds.includes(restaurantId)) allIds.push(restaurantId);
  const rc = parseStoreConfig(r.ecommerceStoreConfig).recovery;
  const now = Date.now();

  const marca = [...allIds].sort().join(",");
  const [enrollments, base, segmentacion] = await Promise.all([
    memoizar(`enr:${marca}`, () => prisma.recoveryEnrollment.findMany({
      where: { restaurantId: { in: allIds }, automation: { in: ["abandonment_survey", "recovery_incentive"] } },
      select: { id: true, restaurantId: true, automation: true, status: true, sentAt: true, openedAt: true, clickedAt: true, emailLogId: true, convertedAt: true, convertedOrderId: true, couponCode: true, surveyReason: true, surveyDetail: true, surveyComment: true, surveyAnsweredAt: true, createdAt: true, customerName: true, customerEmail: true },
      orderBy: { createdAt: "desc" },
      take: 50000, // antes 5000: los locales con más envíos perdían los recuperados antiguos (Hand Roll: 7 de 16)
    })),
    baseCompartida || cargarBase(restaurantId).catch(() => null),
    // Sin filtro de sucursal, la segmentación solo depende de la marca.
    memoizar(`seg:${marca}`, () => getClientSegmentation(restaurantId).catch(() => [] as ClientRow[])),
  ]);

  // Uso de cupones y aperturas reales (EmailLog), igual que la pantalla de hoy.
  const codigos = enrollments.filter((e) => e.automation === "recovery_incentive" && e.couponCode).map((e) => e.couponCode!);
  const [usos, logs] = await memoizar(`uso:${marca}`, () => Promise.all([
    codigos.length ? prisma.ecommerceCouponUse.findMany({ where: { couponCode: { in: codigos } }, select: { couponCode: true, orderId: true } }) : Promise.resolve([] as { couponCode: string; orderId: string | null }[]),
    (() => { const logIds = enrollments.map((e) => e.emailLogId).filter((x): x is string => !!x); return logIds.length ? prisma.emailLog.findMany({ where: { id: { in: logIds } }, select: { id: true, openedAt: true, clickedAt: true } }) : Promise.resolve([] as { id: string; openedAt: Date | null; clickedAt: Date | null }[]); })(),
  ]));
  const usoPor = new Map(usos.map((u) => [u.couponCode, u]));
  const logPor = new Map(logs.map((l) => [l.id, l]));
  const abrio = (e: (typeof enrollments)[number]) => !!(e.openedAt || e.clickedAt || (e.emailLogId && (logPor.get(e.emailLogId)?.openedAt || logPor.get(e.emailLogId)?.clickedAt)));
  const usado = (e: (typeof enrollments)[number]) => !!e.couponCode && usoPor.has(e.couponCode);

  // Una entrada por correo: la encuesta y el cupón más recientes.
  type E = (typeof enrollments)[number];
  // Recuperación por sucursal (dueño, dic 2026): cada sucursal ve SOLO los correos que envió ella. Los de las
  // hermanas solo sirven para no repetir clientes en «Próximos envíos».
  const porEmail = new Map<string, { enc?: E; cup?: E; nombre: string | null; email: string }>();
  const contactadosMarca = new Set<string>();
  for (const e of enrollments) {
    if (e.status === "failed") continue;
    contactadosMarca.add(normEmail(e.customerEmail));
    if (e.restaurantId !== restaurantId) continue;
    const k = normEmail(e.customerEmail);
    const x = porEmail.get(k) || { nombre: null, email: e.customerEmail };
    if (e.automation === "abandonment_survey" && !x.enc) x.enc = e;
    if (e.automation === "recovery_incentive" && !x.cup) x.cup = e;
    if (!x.nombre && e.customerName) x.nombre = e.customerName;
    porEmail.set(k, x);
  }

  // Pedidos con que volvieron (online o POS).
  const convIds = new Set<string>();
  for (const x of porEmail.values()) {
    const oid = x.cup && usado(x.cup) ? usoPor.get(x.cup.couponCode!)?.orderId : null;
    if (oid) convIds.add(oid);
    for (const e of [x.enc, x.cup]) if (e?.convertedOrderId) convIds.add(e.convertedOrderId.replace(/^oo-/, ""));
  }
  const ids = [...convIds];
  const [onl, pos] = ids.length ? await memoizar(`ped:${marca}`, () => Promise.all([
    prisma.onlineOrder.findMany({ where: { id: { in: ids } }, select: { id: true, restaurantId: true, orderNumber: true, total: true, deliveryFee: true, discount: true, createdAt: true, items: true, deliveryAddress: true, source: true } }),
    prisma.posOrder.findMany({ where: { id: { in: ids } }, select: { id: true, restaurantId: true, totalAmount: true, deliveryFee: true, tipAmount: true, paidAmount: true, rawPayload: true, discountAmount: true, createdAt: true, items: true, saleType: true, isDelivery: true, tableLabel: true } }),
  ])) : [[], []];
  const resumen = (items: unknown) => { const it = itemNames(items); const s = it.slice(0, 3).map((i) => `${i.qty} ${i.name}`).join(", "); return it.length > 3 ? `${s} y ${it.length - 3} más` : s; };
  const pedido = new Map<string, { t: number; canal: string; detalle: string; monto: number; descuento: number; rid: string }>();
  for (const o of onl) pedido.set(o.id, {
    rid: o.restaurantId, t: o.createdAt.getTime(), canal: o.source === "pedir-online" ? "WhatsApp" : `Tienda online · ${o.deliveryAddress ? "delivery" : "retiro"}`,
    detalle: [o.orderNumber ? `Pedido #${o.orderNumber}` : "Pedido", resumen(o.items)].filter(Boolean).join(" · "),
    monto: Math.max(0, (o.total || 0) - (o.deliveryFee || 0)), descuento: o.discount || 0,
  });
  for (const o of pos) pedido.set(o.id, {
    rid: o.restaurantId, t: o.createdAt.getTime(),
    canal: o.saleType === "dine-in" ? "Mesa (POS)" : o.saleType === "delivery" || o.isDelivery ? "Delivery (POS)" : o.saleType === "pickup" ? "Retiro (POS)" : "Punto de venta",
    detalle: [o.saleType === "dine-in" ? o.tableLabel || "Mesa" : "Pedido", resumen(o.items)].filter(Boolean).join(" · "),
    monto: Math.max(0, (o.totalAmount || 0) - (o.deliveryFee || 0) - propinaRestable(o)), descuento: o.discountAmount || 0,
  });

  // Nombre de cada sucursal de la marca («Volvió en Kojo Recoleta» y la columna de la vista «Todas»).
  const sucs = await prisma.restaurant.findMany({ where: { id: { in: allIds } }, select: { id: true, name: true, ecommerceStoreConfig: true } });
  const nombreSuc = new Map(sucs.map((x) => { const b = parseStoreConfig(x.ecommerceStoreConfig).branchName?.trim(); return [x.id, b && b !== x.name ? `${x.name} ${b}` : x.name] as [string, string]; }));
  // Otras sucursales de la marca (para «Aplicar a todas las sucursales» en Configurar).
  const hermanas = sucs.filter((x) => x.id !== restaurantId).map((x) => ({ id: x.id, nombre: nombreSuc.get(x.id) || x.name, activa: parseStoreConfig(x.ecommerceStoreConfig).recovery.enabled }));
  const grupoPor = new Map<string, Grupo>();
  for (const g of base?.grupos || []) for (const em of g.emails) grupoPor.set(em, g);
  const segPor = new Map<string, ClientRow>();
  for (const c of segmentacion) if (c.email) segPor.set(normEmail(c.email), c);

  const filas: Fila[] = [];
  const motivos: Record<string, number> = {};
  let respuestas = 0, volvieron = 0, venta = 0, cuponesEnviados = 0, cuponesUsados = 0;
  for (const [k, x] of porEmail) {
    const g = grupoPor.get(k) || null;
    const seg = segPor.get(k) || null;
    const contacto = Math.min(...[x.enc?.sentAt, x.cup?.sentAt].filter((d): d is Date => !!d).map((d) => d.getTime()), Infinity);
    const pendiente = !Number.isFinite(contacto);
    if (pendiente) continue; // en cola, todavía sin enviar: aparece en «Próximos envíos»

    // Pedido con que volvió.
    const cupUsado = !!x.cup && usado(x.cup);
    const oid = (cupUsado ? usoPor.get(x.cup!.couponCode!)?.orderId : null) || x.cup?.convertedOrderId?.replace(/^oo-/, "") || x.enc?.convertedOrderId?.replace(/^oo-/, "") || null;
    const convertido = cupUsado || x.enc?.status === "converted" || x.cup?.status === "converted";
    const ped = oid ? pedido.get(oid) || null : null;

    // Pedidos antes del primer correo: cuándo dejó de venir y cada cuánto venía.
    const antes = (g?.pedidos || []).filter((p) => p.t < contacto).sort((a, b) => b.t - a.t);
    const ult = antes[0]?.t ?? (seg ? new Date(seg.lastOrderAt).getTime() : null);
    let venia: number | null = null;
    if (antes.length >= 2) venia = Math.round((antes[0].t - antes[antes.length - 1].t) / (antes.length - 1) / DIA);
    else if (seg?.avgFrequencyDays) venia = Math.round(seg.avgFrequencyDays);
    const hasta = convertido && ped ? ped.t : now;
    const sinVenir = ult ? Math.max(0, Math.floor((hasta - ult) / DIA)) : null;

    // Lo que compró después del pedido con que volvió.
    const despues = ped && g ? g.pedidos.filter((p) => p.t > ped.t + 60_000 && p.id !== oid) : [];
    const ventaPed = ped?.monto || 0;

    let estado: Fila["estado"] = "en-espera";
    if (convertido) estado = "recuperada";
    else if (x.cup?.sentAt && now - x.cup.sentAt.getTime() >= DIAS_NO_VOLVIO * DIA) estado = "no-volvio";

    const enc = x.enc ? {
      paso: (x.enc.surveyAnsweredAt || x.enc.surveyReason ? "respondida" : !x.enc.sentAt ? "cola" : abrio(x.enc) ? "abierta" : "enviada") as Paso,
      fecha: (x.enc.surveyAnsweredAt || x.enc.sentAt || x.enc.createdAt).toISOString(),
      motivo: x.enc.surveyReason ? MOTIVO[x.enc.surveyReason] || x.enc.surveyReason : null,
      detalle: x.enc.surveyDetail ? DETALLE[x.enc.surveyDetail] || x.enc.surveyDetail : null,
      comentario: x.enc.surveyComment || null,
    } : null;
    const cup = x.cup ? {
      codigo: x.cup.couponCode, paso: (cupUsado ? "usado" : !x.cup.sentAt ? "cola" : abrio(x.cup) ? "abierto" : "enviado") as "enviado" | "abierto" | "usado" | "cola",
      fecha: (cupUsado && ped ? new Date(ped.t) : x.cup.sentAt || x.cup.createdAt).toISOString(),
      enviado: x.cup.sentAt ? x.cup.sentAt.toISOString() : null,
    } : null;
    // Cupón que todavía no sale: 3 días después de la encuesta.
    let sale: string | null = null;
    if (!x.cup && x.enc?.sentAt && rc.enabled && !convertido) {
      const t = Math.max(now, x.enc.sentAt.getTime() + COUPON_DAYS_AFTER_SURVEY * DIA);
      sale = t - now < DIA ? proximoCron() : new Date(t).toISOString();
    }

    if (enc?.motivo) { motivos[enc.motivo] = (motivos[enc.motivo] || 0) + 1; respuestas++; }
    if (convertido) { volvieron++; venta += ventaPed; }
    if (x.cup?.sentAt) { cuponesEnviados++; if (cupUsado) cuponesUsados++; }

    filas.push({
      id: x.enc?.id || x.cup!.id, nombre: x.nombre || g?.name || seg?.name || x.email.split("@")[0], email: x.email, clienteId: g?.id || null,
      estado, venia, sinVenir, ultimo: ult ? new Date(ult).toISOString() : null, encuesta: enc, cupon: cup, contacto: new Date(contacto).toISOString(),
      sucursal: nombreSuc.get(restaurantId) || null,
      volvio: convertido && ped ? {
        fecha: new Date(ped.t).toISOString(), canal: ped.canal, en: ped.rid !== restaurantId ? nombreSuc.get(ped.rid) || null : null, detalle: ped.detalle, monto: ped.monto, descuento: ped.descuento,
        despues: { n: despues.length, monto: despues.reduce((s, p) => s + p.net, 0), pedidos: despues.every((p) => p.origen !== "pos") },
      } : null,
      sale, saleQue: sale ? "cupon" : null,
    });
  }

  // Próximos envíos: perdidos con 2 o más pedidos que todavía no reciben la encuesta (misma regla del cron).
  const proximos: Fila[] = [];
  let totalProximos = 0;
  if (rc.enabled) {
    const existentes = new Set(segmentacion.filter((c) => c.email).map((c) => normEmail(c.email)));
    const importados = buildImportedChurnedClients(readImportedClients(r.ecommerceStoreConfig), existentes, restaurantId);
    const idx = indexEnrollments(enrollments);
    const candidatos = [...segmentacion, ...importados].filter((c) => c.status === "churned" && c.email && (c.imported || c.orders >= 2));
    const emails = candidatos.map((c) => normEmail(c.email));
    const bajas = new Set<string>();
    if (emails.length) {
      const u = await prisma.qRUser.findMany({ where: { email: { in: emails, mode: "insensitive" }, unsubscribedAt: { not: null } }, select: { email: true } });
      for (const x of u) if (x.email) bajas.add(normEmail(x.email));
    }
    const cola = candidatos.flatMap((c) => {
      const em = normEmail(c.email);
      if (bajas.has(em) || contactadosMarca.has(em) || idx.hasEnrollment.has(`${em}::abandonment_survey`)) return [];
      // Solo los clientes de esta sucursal (su último pedido fue aquí), igual que el cron.
      if (c.lastRestaurantId && c.lastRestaurantId !== restaurantId) return [];
      const min = surveyMinDays(c, rc);
      return [{ c, faltan: Math.max(0, min - c.daysSinceLastOrder) }];
    }).sort((a, b) => a.faltan - b.faltan || b.c.riskScore - a.c.riskScore);
    totalProximos = cola.length;
    for (const { c, faltan } of cola.slice(0, 60)) {
      const em = normEmail(c.email);
      const g = grupoPor.get(em) || null;
      const sale = faltan === 0 ? proximoCron() : new Date(new Date(proximoCron()).getTime() + (faltan - 1) * DIA).toISOString();
      proximos.push({
        id: "p_" + em, nombre: c.name || g?.name || c.email.split("@")[0], email: c.email, clienteId: g?.id || null, estado: "proximo",
        venia: c.avgFrequencyDays ? Math.round(c.avgFrequencyDays) : null, sinVenir: c.imported ? null : c.daysSinceLastOrder,
        ultimo: c.imported ? null : c.lastOrderAt, encuesta: null, cupon: null, volvio: null, sale, saleQue: "encuesta",
      });
    }
  }

  ordenarFilas(filas);

  return {
    hermanas,
    config: { activa: rc.enabled, cupon: rc.recoveryIncentive.couponPercent, maxCorreos: rc.maxEmailsPerMonth, diasEncuesta: rc.abandonmentSurvey.daysInactive },
    kpis: { contactados: filas.length, volvieron, venta, cuponesEnviados, cuponesUsados },
    motivos: ORDEN_MOTIVOS.map((m) => [m, motivos[m] || 0] as [string, number]).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]),
    respuestas,
    filas: [...filas, ...proximos],
    totalProximos,
    importados: readImportedClients(r.ecommerceStoreConfig).length,
  };
}

/** Lo más nuevo arriba: la última novedad de cada cliente (volvió, cupón o encuesta). */
const ORDEN_ESTADO: Record<Fila["estado"], number> = { proximo: 3, "en-espera": 1, recuperada: 0, "no-volvio": 2 };
function ordenarFilas(filas: Fila[]) {
  const t = (f: Fila) => Math.max(...[f.encuesta?.fecha, f.cupon?.fecha, f.volvio?.fecha].filter(Boolean).map((d) => new Date(d!).getTime()), 0);
  filas.sort((a, b) => t(b) - t(a) || ORDEN_ESTADO[a.estado] - ORDEN_ESTADO[b.estado]);
}

/** Varias sucursales (vista «Todas»): una fila por cliente (las de la misma marca comparten envíos, así que se
 *  quitan las repetidas) y los totales se vuelven a contar desde esas filas. */
function juntar(partes: Datos[]): Datos {
  const vistas = new Set<string>();
  // Cada sucursal ve solo sus envíos, así que las filas ya no se repiten entre hermanas (se quita por id).
  const filas = partes.flatMap((d) => d.filas).filter((f) => { const k = (f.estado === "proximo" ? "p:" + normEmail(f.email) : "f:" + f.id); if (vistas.has(k)) return false; vistas.add(k); return true; });
  // Cada sucursal venía ordenada por separado: al juntarlas se vuelve a ordenar (antes la recuperada de una
  // sucursal quedaba bajo todas las filas de otra). Los próximos envíos siguen al final, en su orden.
  const hechas = filas.filter((f) => f.estado !== "proximo");
  ordenarFilas(hechas);
  filas.splice(0, filas.length, ...hechas, ...filas.filter((f) => f.estado === "proximo"));
  const motivos: Record<string, number> = {};
  for (const f of hechas) if (f.encuesta?.motivo) motivos[f.encuesta.motivo] = (motivos[f.encuesta.motivo] || 0) + 1;
  const activa = partes.find((d) => d.config.activa) || partes[0];
  return {
    config: activa.config,
    kpis: {
      contactados: hechas.length,
      volvieron: hechas.filter((f) => f.estado === "recuperada").length,
      venta: hechas.reduce((s, f) => s + (f.volvio?.monto || 0), 0),
      cuponesEnviados: hechas.filter((f) => f.cupon && f.cupon.paso !== "cola").length,
      cuponesUsados: hechas.filter((f) => f.cupon?.paso === "usado").length,
    },
    motivos: ORDEN_MOTIVOS.map((m) => [m, motivos[m] || 0] as [string, number]).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]),
    respuestas: Object.values(motivos).reduce((s, n) => s + n, 0),
    filas,
    totalProximos: Math.max(filas.length - hechas.length, ...partes.map((d) => d.totalProximos)),
    importados: partes.reduce((s, d) => s + d.importados, 0),
  };
}

/** GET /api/panel/recuperacion-v2?restaurantId=X (o ids=a,b,c: vista «Todas las sucursales»). */
export async function GET(req: NextRequest) {
  const ids = idsDe(req.nextUrl.searchParams);
  if (!ids.length) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });
  if (!(await puedeTodas(req, ids))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  try {
    // Varias sucursales: la base de clientes se carga una sola vez para todas.
    const base = ids.length > 1 ? cargarBase(ids).catch(() => null) : undefined;
    const res = await Promise.all(ids.map((id) => calcular(id, base).then((d) => (d ? { id, d } : null))));
    const partes = res.filter((x): x is { id: string; d: Datos } => !!x);
    if (!partes.length) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
    const out = partes.length === 1 ? partes[0].d : juntar(partes.map((x) => x.d));
    out.activas = partes.filter((x) => x.d.config.activa).map((x) => x.id);
    return NextResponse.json(out);
  } catch (e) {
    console.error("[recuperacion-v2]", e);
    return NextResponse.json({ error: "No se pudo cargar la recuperación" }, { status: 500 });
  }
}
