import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { phoneKey } from "@/lib/ecommerce/phoneCL";
import { chileDayRangeUtc } from "@/lib/driver/serialize";
import { cargarVentas } from "../ventas";
import { idsDe, puedeTodas } from "../sucursales";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const YMD = /^\d{4}-\d{2}-\d{2}$/;

/** Menú digital: escaneos, cuántos abrieron un plato, cuántos terminaron en una cuenta cobrada (boleta ligada a la
 *  visita), llamadas al garzón, platos más abiertos y búsquedas sin resultado. */
async function menu(ids: string[], start: Date, end: Date) {
  const restaurantId = ids.length === 1 ? ids[0] : { in: ids };
  const where = { restaurantId, isBot: false, startedAt: { gte: start, lte: end } };
  const [visitas, sesiones, conCuenta, llamadas, busquedas] = await Promise.all([
    prisma.session.count({ where }),
    prisma.session.findMany({ where, select: { dishesViewed: true }, take: 20000 }),
    prisma.session.count({ where: { ...where, tickets: { some: {} } } }),
    prisma.waiterCall.count({ where: { restaurantId, calledAt: { gte: start, lte: end } } }),
    prisma.statEvent.findMany({ where: { restaurantId, eventType: "SEARCH_PERFORMED", createdAt: { gte: start, lte: end }, resultsCount: 0, query: { not: null } }, select: { query: true, metadata: true }, take: 5000 }),
  ]);
  // Reseñas de la carta del período (nota de la tarjeta en Reportes › Resumen). Si falla, sin nota.
  const res = await prisma.privateReview.aggregate({ where: { restaurantId, createdAt: { gte: start, lte: end }, rating: { gte: 1, lte: 5 } }, _avg: { rating: true }, _count: { _all: true } }).catch(() => null);
  const porPlato = new Map<string, number>();
  let miraron = 0;
  for (const s of sesiones) {
    const v = Array.isArray(s.dishesViewed) ? (s.dishesViewed as { dishId?: string; detailMs?: number }[]) : [];
    const abiertos = new Set(v.filter((d) => d?.dishId && (d.detailMs || 0) > 0).map((d) => d.dishId as string));
    if (abiertos.size) miraron++;
    for (const id of abiertos) porPlato.set(id, (porPlato.get(id) || 0) + 1);
  }
  const platoIds = [...porPlato.keys()];
  const dishes = platoIds.length ? await prisma.dish.findMany({ where: { id: { in: platoIds } }, select: { id: true, name: true } }) : [];
  const nombre = new Map(dishes.map((d) => [d.id, d.name]));
  const vistas = [...porPlato.entries()].filter(([id]) => nombre.has(id)).map(([id, n]) => ({ name: nombre.get(id) as string, vistas: n })).sort((a, b) => b.vistas - a.vistas);
  const q = new Map<string, number>();
  for (const b of busquedas) {
    if ((b.metadata as { context?: string } | null)?.context === "dislike_search") continue;
    const k = (b.query || "").toLowerCase().trim(); if (k.length >= 2) q.set(k, (q.get(k) || 0) + 1);
  }
  return {
    visitas, miraron, conCuenta, llamadas, vistas: vistas.slice(0, 200),
    resenas: res && res._count._all ? { promedio: res._avg.rating || 0, n: res._count._all } : null,
    sinResultado: [...q.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([query, n]) => ({ query, n })),
  };
}

/** Visitantes del menú digital (Reportes › Clientes, dic 2026): personas únicas (guestId) que abrieron la carta, nuevas vs
 *  que vuelven (isReturningVisitor: ya habían visitado ESTE local), por día/semana/mes, por dónde entran, idioma del
 *  celular y el que eligen en la carta, qué miran los nuevos y los que vuelven, a qué hora llegan y cuánto se quedan.
 *  Solo lectura. Sirve también a locales que solo tienen carta digital (sin ventas). */
const IDIOMA: Record<string, string> = { es: "Español", en: "Inglés", pt: "Portugués", fr: "Francés", it: "Italiano", de: "Alemán", zh: "Chino", ja: "Japonés", ko: "Coreano", ru: "Ruso", he: "Hebreo", ar: "Árabe", nl: "Neerlandés", th: "Tailandés" };
// La página de origen manda sobre isQrScan: el link con marca de QR también se pega en la bio de Instagram (caso Alleria:
// 369 visitas «QR» venían de l.instagram.com). Un QR escaneado con la cámara no trae página de origen.
function origenDe(qr: boolean, ref: string | null): [string, string] {
  const r = (ref || "").toLowerCase();
  if (!r || r.includes("quierocomer.com/qr/")) return qr ? ["qr", "QR en el local"] : ["directo", "Link directo o guardado"];
  if (r.includes("instagram")) return ["instagram", "Instagram"];
  if (r.includes("facebook") || r.includes("fb.")) return ["facebook", "Facebook"];
  if (r.includes("whatsapp") || r.includes("wa.me")) return ["whatsapp", "WhatsApp"];
  if (r.includes("google")) return ["google", "Google"];
  if (r.includes("tiktok")) return ["tiktok", "TikTok"];
  if (r.includes("weixin") || r.includes("wechat")) return ["wechat", "WeChat"];
  if (r.includes("quierocomer.com")) return ["links", "Tu página de links"];
  return ["otras", "Otras páginas"];
}
async function visitantes(ids: string[], start: Date, end: Date, from: string, to: string) {
  const restaurantId = ids.length === 1 ? ids[0] : { in: ids };
  const ses = await prisma.session.findMany({
    where: { restaurantId, isBot: false, startedAt: { gte: start, lte: end } },
    select: { guestId: true, startedAt: true, isReturningVisitor: true, isQrScan: true, externalReferer: true, language: true, cartaLang: true, durationMs: true, dishesViewed: true, qrUserId: true },
    orderBy: { startedAt: "asc" }, take: 30000,
  });
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" });
  const partes = (d: Date) => { const p = Object.fromEntries(fmt.formatToParts(d).map((x) => [x.type, x.value])); return { ymd: `${p.year}-${p.month}-${p.day}`, h: Number(p.hour) % 24 }; };
  const dias = Math.round((Date.parse(to) - Date.parse(from)) / 864e5) + 1;
  const gran = dias <= 31 ? "day" : dias <= 120 ? "week" : "month";
  const lunes = (ymd: string) => { const d = new Date(ymd + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); };
  const llave = (ymd: string) => (gran === "day" ? ymd : gran === "week" ? lunes(ymd) : ymd.slice(0, 7) + "-01");
  // Barras vacías para todo el rango (también días sin visitas).
  const barras = new Map<string, { nuevos: Set<string>; vuelven: Set<string> }>();
  for (let d = new Date(from + "T12:00:00Z"); d.toISOString().slice(0, 10) <= to; d.setUTCDate(d.getUTCDate() + 1)) { const k = llave(d.toISOString().slice(0, 10)); if (!barras.has(k)) barras.set(k, { nuevos: new Set(), vuelven: new Set() }); }

  const personas = new Set<string>(), visitasPor = new Map<string, number>(), registrados = new Set<string>();
  const origen = new Map<string, { label: string; n: number }>(), idiomaCel = new Map<string, Set<string>>(), idiomaCarta = new Map<string, Set<string>>();
  const horas = Array.from({ length: 24 }, () => ({ nuevos: 0, vuelven: 0 }));
  const platosN = new Map<string, Set<string>>(), platosV = new Map<string, Set<string>>();
  const durs: number[] = [];
  for (const s of ses) {
    const g = s.guestId; personas.add(g); visitasPor.set(g, (visitasPor.get(g) || 0) + 1);
    if (s.qrUserId) registrados.add(s.qrUserId);
    const { ymd, h } = partes(s.startedAt);
    const b = barras.get(llave(ymd)); if (b) (s.isReturningVisitor ? b.vuelven : b.nuevos).add(g);
    if (s.isReturningVisitor) horas[h].vuelven++; else horas[h].nuevos++;
    const [ok, ol] = origenDe(s.isQrScan, s.externalReferer); const o = origen.get(ok) || { label: ol, n: 0 }; o.n++; origen.set(ok, o);
    const lc = (s.language || "").slice(0, 2).toLowerCase(); const ln = lc ? IDIOMA[lc] || "Otros" : "Sin dato";
    (idiomaCel.get(ln) || idiomaCel.set(ln, new Set()).get(ln)!).add(g);
    const cl = (s.cartaLang || "es").slice(0, 2).toLowerCase(); const cn = IDIOMA[cl] || "Otros";
    (idiomaCarta.get(cn) || idiomaCarta.set(cn, new Set()).get(cn)!).add(g);
    if (s.durationMs && s.durationMs > 0 && s.durationMs < 2 * 3600e3) durs.push(s.durationMs);
    const v = Array.isArray(s.dishesViewed) ? (s.dishesViewed as { dishId?: string; detailMs?: number }[]) : [];
    const m = s.isReturningVisitor ? platosV : platosN;
    for (const d of v) if (d?.dishId && (d.detailMs || 0) > 0) (m.get(d.dishId) || m.set(d.dishId, new Set()).get(d.dishId)!).add(g);
  }
  // «Volvieron» = ya habían abierto la carta ANTES del período (misma regla que Inicio › «Volvieron a tu carta» y el
  // reporte del Menú digital); «nuevas» = el resto (su primera vez fue en el período). Nuevas + volvieron = personas.
  const guestIds = [...personas];
  let volvieron = 0;
  for (let i = 0; i < guestIds.length; i += 5000) {
    const antes = await prisma.session.groupBy({ by: ["guestId"], where: { restaurantId, isBot: false, guestId: { in: guestIds.slice(i, i + 5000) }, startedAt: { lt: start } } });
    volvieron += antes.length;
  }
  const repitieron = [...visitasPor.values()].filter((n) => n > 1).length;
  const top = (m: Map<string, Set<string>>) => [...m.entries()].map(([id, st]) => ({ id, n: st.size })).sort((a, b) => b.n - a.n).slice(0, 8);
  const tn = top(platosN), tv = top(platosV);
  const platoIds = [...new Set([...tn, ...tv].map((x) => x.id))];
  const dishes = platoIds.length ? await prisma.dish.findMany({ where: { id: { in: platoIds } }, select: { id: true, name: true } }) : [];
  const nombre = new Map(dishes.map((d) => [d.id, d.name]));
  const conNombre = (xs: { id: string; n: number }[]) => xs.filter((x) => nombre.has(x.id)).slice(0, 6).map((x) => ({ name: nombre.get(x.id) as string, n: x.n }));
  const porSet = (m: Map<string, Set<string>>) => [...m.entries()].map(([label, st]) => ({ label, n: st.size })).sort((a, b) => b.n - a.n);
  durs.sort((a, b) => a - b);
  const MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  const etiqueta = (k: string) => { const d = new Date(k + "T12:00:00Z"); return gran === "month" ? MES[d.getUTCMonth()] : `${d.getUTCDate()} ${MES[d.getUTCMonth()]}`; };
  return {
    gran, recortado: ses.length >= 30000,
    personas: personas.size, nuevas: personas.size - volvieron, volvieron, repitieron, visitas: ses.length, registrados: registrados.size,
    duracionMs: durs.length ? durs[Math.floor(durs.length / 2)] : null,
    porDia: [...barras.entries()].map(([k, b]) => ({ date: k, label: etiqueta(k), nuevos: b.nuevos.size, vuelven: b.vuelven.size })),
    origen: [...origen.entries()].map(([k, o]) => ({ k, label: o.label, n: o.n })).sort((a, b) => b.n - a.n),
    idiomaCelular: porSet(idiomaCel), idiomaCarta: porSet(idiomaCarta),
    horas: horas.map((x, h) => ({ h, ...x })),
    platosNuevos: conNombre(tn), platosVuelven: conNombre(tv),
  };
}

/** Tienda online: embudo por visitante (sessionId de StatEvent), carritos abandonados, cupones que fallaron y encuestas. */
/** Tienda online: embudo de visitas, carritos abandonados (agregaron al carrito y no compraron en el período),
 *  recuperación por correo, ventas de la tienda y la app (por día, hora, productos y medio de pago), cupones y encuestas. */
async function tienda(ids: string[], start: Date, end: Date, from: string, to: string) {
  const restaurantId = ids.length === 1 ? ids[0] : { in: ids };
  const pasos = ["STORE_VIEW", "STORE_DISH_VIEW", "STORE_CART_ADD", "STORE_CHECKOUT_START", "STORE_ORDER_PLACED"] as const;
  const range = { restaurantId, createdAt: { gte: start, lte: end } };
  const [sesiones, abandonosCheckout, cupones, encuestas, recup, ventasPorLocal] = await Promise.all([
    Promise.all(pasos.map((p) => prisma.statEvent.groupBy({ by: ["sessionId"], where: { ...range, eventType: p }, _count: true }).then((r) => r.map((x) => x.sessionId)))),
    prisma.statEvent.findMany({ where: { ...range, eventType: "STORE_CHECKOUT_ABANDON" }, select: { sessionId: true, metadata: true }, take: 5000 }),
    prisma.statEvent.findMany({ where: { ...range, eventType: "STORE_COUPON_ATTEMPT" }, select: { metadata: true }, take: 5000 }),
    prisma.ecommerceSurveyResponse.findMany({ where: { restaurantId, createdAt: { gte: start, lte: end } }, select: { ratings: true } }).catch(() => [] as { ratings: unknown }[]),
    prisma.recoveryEnrollment.findMany({
      where: { restaurantId, automation: { in: ["abandonment_survey", "recovery_incentive"] }, createdAt: { gte: start, lte: end } },
      select: { automation: true, status: true, sentAt: true, openedAt: true, clickedAt: true, convertedAt: true, surveyReason: true }, take: 5000,
    }).catch(() => [] as { automation: string; status: string; sentAt: Date | null; openedAt: Date | null; clickedAt: Date | null; convertedAt: Date | null; surveyReason: string | null }[]),
    Promise.all(ids.map((id) => cargarVentas(id, from, to).catch(() => []))),
  ]);
  const embudo = sesiones.map((x) => x.length);

  // Carrito abandonado = sesión que agregó algo al carrito y no compró (en el período).
  const compraron = new Set(sesiones[4]);
  const conCarrito = new Set([...sesiones[2], ...abandonosCheckout.map((a) => a.sessionId)]);
  const abandonadas = [...conCarrito].filter((sid) => sid && !compraron.has(sid));
  const llegaronAPagar = sesiones[3].filter((sid) => !compraron.has(sid)).length;
  // Monto: lo que tenían en el carrito al salir del pago (la tienda guarda unit_price y quantity).
  let montoAbandonado = 0;
  const vistos = new Set<string>();
  for (const a of abandonosCheckout) {
    if (compraron.has(a.sessionId) || vistos.has(a.sessionId)) continue;
    vistos.add(a.sessionId);
    const items = ((a.metadata || {}) as { cartItems?: { unit_price?: number; price?: number; unitPrice?: number; quantity?: number; qty?: number }[] }).cartItems || [];
    for (const it of items) montoAbandonado += (Number(it.unit_price ?? it.price ?? it.unitPrice) || 0) * (Number(it.quantity ?? it.qty) || 1);
  }

  const fallidos = new Map<string, number>();
  let cuponesOk = 0;
  for (const c of cupones) {
    const m = (c.metadata || {}) as { code?: string; success?: boolean };
    if (m.success === true) cuponesOk++;
    if (m.success === false && m.code) fallidos.set(String(m.code).toUpperCase(), (fallidos.get(String(m.code).toUpperCase()) || 0) + 1);
  }
  const notas = encuestas.map((e) => {
    const v = Object.values((e.ratings || {}) as Record<string, { v?: number }>).map((r) => Number(r?.v)).filter((x) => x >= 1 && x <= 5);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  }).filter((x): x is number => x != null);

  const motivos = new Map<string, number>();
  for (const r of recup) if (r.surveyReason) motivos.set(r.surveyReason, (motivos.get(r.surveyReason) || 0) + 1);

  // Ventas que entraron por la tienda online o la app.
  const vs = ventasPorLocal.flat().filter((v) => v.canal === "tienda" || v.canal === "app");
  const porHora = Array.from({ length: 24 }, (_, h) => ({ hora: h, ventas: 0, pedidos: 0 }));
  const porDia = new Map<string, { ymd: string; ventas: number; pedidos: number }>();
  const top = new Map<string, { name: string; qty: number; venta: number }>();
  const pagos = new Map<string, { label: string; monto: number; pedidos: number }>();
  const clientes = new Map<string, number>();
  let total = 0, descuentos = 0, conDescuento = 0, appN = 0, appV = 0;
  for (const v of vs) {
    total += v.neto; descuentos += v.descuento; if (v.descuento > 0) conDescuento++;
    if (v.canal === "app") { appN++; appV += v.neto; }
    porHora[v.hora].ventas += v.neto; porHora[v.hora].pedidos++;
    const d = porDia.get(v.ymd) || { ymd: v.ymd, ventas: 0, pedidos: 0 }; d.ventas += v.neto; d.pedidos++; porDia.set(v.ymd, d);
    for (const it of v.items) { const x = top.get(it.name) || { name: it.name, qty: 0, venta: 0 }; x.qty += it.qty; x.venta += it.rev; top.set(it.name, x); }
    const p = pagos.get(v.pago) || { label: v.pago, monto: 0, pedidos: 0 }; p.monto += v.neto; p.pedidos++; pagos.set(v.pago, p);
    const k = v.email || (phoneKey(v.phone).length >= 8 ? "t:" + phoneKey(v.phone) : "");
    if (k) clientes.set(k, (clientes.get(k) || 0) + 1);
  }

  return {
    embudo: pasos.map((p, i) => ({ paso: p, n: embudo[i] })),
    abandonos: abandonadas.length, abandonosEnPago: llegaronAPagar, montoAbandonado: Math.round(montoAbandonado),
    recuperacion: {
      enviados: recup.filter((r) => r.sentAt).length, abiertos: recup.filter((r) => r.openedAt).length,
      clics: recup.filter((r) => r.clickedAt).length, volvieron: recup.filter((r) => r.convertedAt || r.status === "converted").length,
      motivos: [...motivos.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([motivo, n]) => ({ motivo, n })),
    },
    cuponesFallidos: [...fallidos.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([codigo, n]) => ({ codigo, n })),
    cuponesOk,
    satisfaccion: notas.length ? { promedio: notas.reduce((a, b) => a + b, 0) / notas.length, n: notas.length } : null,
    ventas: {
      total, pedidos: vs.length, descuentos, conDescuento, app: { pedidos: appN, ventas: appV },
      porDia: [...porDia.values()].sort((a, b) => a.ymd.localeCompare(b.ymd)),
      porHora,
      top: [...top.values()].sort((a, b) => b.venta - a.venta).slice(0, 8),
      pagos: [...pagos.values()].sort((a, b) => b.monto - a.monto),
      clientes: clientes.size, recurrentes: [...clientes.values()].filter((n) => n > 1).length,
    },
  };
}

/** Loyalty: miembros, sellos y canjes del período, y cuánto gasta un miembro vs un cliente que no es miembro. */
async function loyalty(restaurantId: string, start: Date, end: Date, from: string, to: string, ligero = false) {
  const program = await prisma.loyaltyProgram.findUnique({ where: { restaurantId }, select: { active: true, stampGoal: true } });
  if (!program) return { activo: false };
  if (ligero) {
    // Inicio (dueño, dic 2026): solo los números, sin cruzar ventas de miembros y no miembros.
    const [miembros, nuevos, sellos, canjes] = await Promise.all([
      prisma.loyaltyMember.count({ where: { restaurantId, revoked: false } }),
      prisma.loyaltyMember.count({ where: { restaurantId, revoked: false, enrolledAt: { gte: start, lte: end } } }),
      prisma.loyaltyTransaction.aggregate({ where: { member: { restaurantId }, type: "STAMP_ADD", createdAt: { gte: start, lte: end } }, _sum: { amount: true } }),
      prisma.loyaltyTransaction.count({ where: { member: { restaurantId }, type: "REWARD_REDEEM", createdAt: { gte: start, lte: end } } }),
    ]);
    return { activo: program.active, meta: program.stampGoal, miembros, nuevos, sellos: sellos._sum.amount || 0, canjes };
  }
  const [miembros, nuevos, sellos, canjes, members, ventas] = await Promise.all([
    prisma.loyaltyMember.count({ where: { restaurantId, revoked: false } }),
    prisma.loyaltyMember.count({ where: { restaurantId, revoked: false, enrolledAt: { gte: start, lte: end } } }),
    prisma.loyaltyTransaction.aggregate({ where: { member: { restaurantId }, type: "STAMP_ADD", createdAt: { gte: start, lte: end } }, _sum: { amount: true } }),
    prisma.loyaltyTransaction.count({ where: { member: { restaurantId }, type: "REWARD_REDEEM", createdAt: { gte: start, lte: end } } }),
    prisma.loyaltyMember.findMany({ where: { restaurantId, revoked: false }, select: { email: true, phone: true } }),
    cargarVentas(restaurantId, from, to),
  ]);
  const esMiembro = new Set<string>();
  for (const m of members) { if (m.email) esMiembro.add("e:" + m.email.trim().toLowerCase()); const t = phoneKey(m.phone); if (t.length >= 8) esMiembro.add("t:" + t); }
  const grupo = { m: new Map<string, { g: number; n: number }>(), no: new Map<string, { g: number; n: number }>() };
  for (const v of ventas) {
    const ks = [v.email && "e:" + v.email, phoneKey(v.phone).length >= 8 && "t:" + phoneKey(v.phone)].filter(Boolean) as string[];
    if (!ks.length) continue;
    const dest = ks.some((k) => esMiembro.has(k)) ? grupo.m : grupo.no;
    const x = dest.get(ks[0]) || { g: 0, n: 0 }; x.g += v.neto; x.n++; dest.set(ks[0], x);
  }
  const prom = (m: Map<string, { g: number; n: number }>) => (m.size ? { clientes: m.size, gasto: Math.round([...m.values()].reduce((s, x) => s + x.g, 0) / m.size), visitas: [...m.values()].reduce((s, x) => s + x.n, 0) / m.size } : null);
  return { activo: program.active, meta: program.stampGoal, miembros, nuevos, sellos: sellos._sum.amount || 0, canjes, miembro: prom(grupo.m), noMiembro: prom(grupo.no) };
}

/** GET /api/panel/reportes-v2/modulos?restaurantId=X&que=menu|tienda|loyalty&from=YYYY-MM-DD&to=YYYY-MM-DD — SOLO LECTURA.
 *  Menú digital y tienda online también con ?ids=a,b,c (suma de varias sucursales); estado y loyalty, de una sucursal. */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const ids = idsDe(sp);
  const restaurantId = ids[0] || "";
  const que = sp.get("que") || "";
  const from = sp.get("from") || "", to = sp.get("to") || "";
  if (!restaurantId || !YMD.test(from) || !YMD.test(to) || from > to) return NextResponse.json({ error: "Parámetros inválidos" }, { status: 400 });
  if (ids.length > 1 && que !== "menu" && que !== "tienda" && que !== "visitantes") return NextResponse.json({ error: "Este reporte es de una sucursal" }, { status: 400 });
  if (!(await puedeTodas(req, ids))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const start = chileDayRangeUtc(from).start, end = chileDayRangeUtc(to).end;
  try {
    if (que === "estado") {
      const p = await prisma.loyaltyProgram.findUnique({ where: { restaurantId }, select: { id: true } });
      return NextResponse.json({ loyalty: !!p });
    }
    if (que === "menu") return NextResponse.json(await menu(ids, start, end));
    if (que === "visitantes") return NextResponse.json(await visitantes(ids, start, end, from, to));
    if (que === "tienda") return NextResponse.json(await tienda(ids, start, end, from, to));
    if (que === "loyalty") return NextResponse.json(await loyalty(restaurantId, start, end, from, to, sp.get("ligero") === "1"));
    return NextResponse.json({ error: "Falta «que»" }, { status: 400 });
  } catch (e) {
    console.error("[reportes-v2/modulos]", e);
    return NextResponse.json({ error: "No se pudo armar el reporte" }, { status: 500 });
  }
}
