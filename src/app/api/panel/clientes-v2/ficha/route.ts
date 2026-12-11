import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { idsDe, puedeTodas } from "../../reportes-v2/sucursales";
import { buscarGrupo, cargarBase, estadoDe, itemNames, type Origen } from "../datos";
import { consentimientosDe } from "@/lib/clienteUnico";
import { propinaRestable } from "@/lib/ventas/propina";
import { comunaDe, extractCommune } from "@/lib/communeUtils";
import { leerActividad, type ActividadLeida } from "@/lib/ecommerce/actividadTienda";


/** «Maracaibo 5859, Conchalí, Santiago, Región Metropolitana, Chile · Dpto/casa: 415» → «Maracaibo 5859, Conchalí»
 *  (con región: «Maracaibo 5859, Conchalí · Región Metropolitana»). El depto se mantiene. */
function dirCorta(addr: string, conRegion = false): string {
  const [base, ...resto] = addr.split(" · ");
  const partes = base.split(",").map((x) => x.trim()).filter(Boolean).filter((x) => !/^chile$/i.test(x));
  const calle = partes[0] || base;
  const comuna = extractCommune(base)?.commune || (partes[1] && !/^regi[oó]n/i.test(partes[1]) ? partes[1] : null);
  const region = conRegion ? partes.find((x) => /^regi[oó]n/i.test(x)) || null : null;
  const depto = resto.join(" · ").replace(/^dpto\/casa:\s*/i, "Depto ");
  return `${calle}${depto ? ` ${depto}` : ""}${comuna && comuna.toLowerCase() !== calle.toLowerCase() ? `, ${comuna}` : ""}${region ? ` · ${region}` : ""}`;
}

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MOTIVO: Record<string, string> = {
  price: "Los precios le parecen altos", quality: "La calidad no fue la esperada", delivery_slow: "El delivery demora mucho",
  delivery_expensive: "El delivery es muy caro", bad_service: "Mala atención", competitor: "Encontró otro local", other: "Otro motivo",
};
const AUTOMATION: Record<string, string> = {
  first_buyer: "Correo de segunda compra", at_risk: "Correo «te echamos de menos»",
  abandonment_survey: "Encuesta «¿por qué no volviste?»", recovery_incentive: "Cupón para que vuelva",
};
const REC_ESTADO: Record<string, string> = {
  pending: "En cola", sent: "Enviado", delivered: "Entregado", opened: "Lo abrió", clicked: "Hizo clic",
  converted: "Recuperado", failed: "No se pudo enviar", skipped: "Omitido",
};

type Ev = { t: string; tipo: "pedido" | "visita" | "loyalty" | "encuesta" | "recuperacion" | "registro" | "tienda"; origen: Origen; titulo: string; detalle: string };

const clp = (n: number) => "$" + Math.round(n).toLocaleString("es-CL");
const resumenItems = (items: unknown, max = 3) => {
  const it = itemNames(items);
  const s = it.slice(0, max).map((x) => `${x.qty} ${x.name}`).join(", ");
  return it.length > max ? `${s} y ${it.length - max} más` : s;
};
const promedio = (ratings: unknown) => {
  const vals = Object.values((ratings || {}) as Record<string, { v?: number }>).map((r) => Number(r?.v)).filter((v) => v >= 1 && v <= 5);
  return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
};
const estrellas = (v: number) => "★".repeat(Math.round(v)) + "☆".repeat(5 - Math.round(v));

/** GET /api/panel/clientes-v2/ficha?restaurantId=X (o ids=a,b,c)&id=<id del cliente>
 *  SOLO LECTURA. Ficha del cliente: datos, KPIs, línea de tiempo de todos los canales y cajas de detalle. */
export async function GET(req: NextRequest) {
  const ids = idsDe(req.nextUrl.searchParams);
  const restaurantId = ids.length > 1 ? { in: ids } : ids[0] || "";
  const id = req.nextUrl.searchParams.get("id") || "";
  if (!ids.length || !id) return NextResponse.json({ error: "Faltan parámetros" }, { status: 400 });
  if (!(await puedeTodas(req, ids))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  try {
    const base = await cargarBase(ids);
    const g = buscarGrupo(base, id);

    // ── Visitante anónimo (solo menú digital), si su dispositivo no quedó unido a un cliente ──
    if (!g && id.startsWith("g_")) {
      const guestId = id.slice(2);
      const ses = await prisma.session.findMany({
        where: { restaurantId, guestId, isBot: false }, orderBy: { startedAt: "desc" }, take: 40,
        select: { startedAt: true, dishesViewed: true, durationMs: true, tableId: true },
      });
      const total = await prisma.session.count({ where: { restaurantId, guestId, isBot: false } });
      const acts = await leerActividad(base.allIds, [], [guestId], 300);
      return NextResponse.json({
        anonimo: true, visitas: total,
        eventos: [...ses.map((s) => visita(s)), ...eventosTienda(acts, [], () => "")].sort((a, b) => b.t.localeCompare(a.t)).slice(0, 120),
      });
    }

    if (!g) return NextResponse.json({ error: "No encontramos a este cliente" }, { status: 404 });

    const posIds = g.pedidos.filter((p) => p.k === "pos").map((p) => p.id);
    const onIds = g.pedidos.filter((p) => p.k === "on").map((p) => p.id);
    const multi = base.allIds.length > 1;

    const [pos, on, surveys, qrUsers, consents, members, recs, branches] = await Promise.all([
      prisma.posOrder.findMany({
        where: { id: { in: posIds.slice(0, 80) } },
        select: { id: true, restaurantId: true, provider: true, saleType: true, tableLabel: true, totalAmount: true, tipAmount: true, paidAmount: true, rawPayload: true, deliveryFee: true, discountAmount: true, items: true, createdAt: true, addressLine: true, isDelivery: true, orderReference: true },
      }),
      prisma.onlineOrder.findMany({
        where: { id: { in: onIds.slice(0, 80) } },
        select: { id: true, restaurantId: true, source: true, orderNumber: true, total: true, deliveryFee: true, discount: true, couponCode: true, deliveryAddress: true, items: true, createdAt: true },
      }),
      prisma.ecommerceSurveyResponse.findMany({ where: { orderId: { in: [...posIds, ...onIds] } }, select: { orderId: true, ratings: true, comment: true, createdAt: true } }).catch(() => []),
      g.qrUserIds.length ? prisma.qRUser.findMany({ where: { id: { in: g.qrUserIds } }, select: { id: true, email: true, name: true, birthDate: true, dietType: true, unsubscribedAt: true, createdAt: true } }) : Promise.resolve([]),
      consentimientosDe(base.allIds, g.emails, g.phones, g.guestIds),
      g.memberIds.length ? prisma.loyaltyMember.findMany({
        where: { id: { in: g.memberIds } },
        select: { id: true, stamps: true, completedCards: true, enrolledAt: true, transactions: { orderBy: { createdAt: "desc" }, take: 30, select: { type: true, amount: true, createdAt: true } } },
      }) : Promise.resolve([]),
      g.emails.length ? prisma.recoveryEnrollment.findMany({
        where: { restaurantId: { in: base.allIds }, OR: g.emails.map((e) => ({ customerEmail: { equals: e, mode: "insensitive" as const } })) },
        orderBy: { createdAt: "desc" }, take: 20,
        select: { id: true, automation: true, status: true, couponCode: true, sentAt: true, openedAt: true, clickedAt: true, convertedAt: true, convertedOrderId: true, surveyReason: true, surveyDetail: true, surveyComment: true, surveyAnsweredAt: true, createdAt: true, contextJson: true },
      }) : Promise.resolve([]),
      multi ? prisma.restaurant.findMany({ where: { id: { in: base.allIds } }, select: { id: true, name: true, commune: true, address: true, ecommerceStoreConfig: true } }) : Promise.resolve([]),
    ]);

    // «Kojo Sushi · Recoleta» (dueño, dic 2026): el nombre de la sucursal con su comuna (o el nombre de sucursal que le pusieron).
    const suc = new Map(branches.map((b) => {
      const cfg = b.ecommerceStoreConfig && typeof b.ecommerceStoreConfig === "object" ? (b.ecommerceStoreConfig as { branchName?: unknown }) : {};
      const lugar = (typeof cfg.branchName === "string" && cfg.branchName.trim()) || comunaDe(b.commune, b.address) || "";
      return [b.id, lugar && lugar.toLowerCase() !== b.name.toLowerCase() ? `${b.name} · ${lugar}` : b.name];
    }));
    const enSuc = (rid: string) => (multi && suc.get(rid) ? ` · ${suc.get(rid)}` : "");
    // Todos los dispositivos de la persona: del menú (registro), de sus pedidos y de loyalty/WhatsApp (Cliente único).
    // (sin dispositivos compartidos por varias personas, ver datos.ts).
    const guestIds = g.guestIds;
    const sesWhere = { restaurantId, isBot: false, OR: [...(g.qrUserIds.length ? [{ qrUserId: { in: g.qrUserIds } }] : []), ...(guestIds.length ? [{ guestId: { in: guestIds } }] : [])] };
    // Actividad en la tienda online (carrito, favoritos, «Repetir pedido», «Tu año»…), ver lib/ecommerce/actividadTienda.ts.
    const actsP = leerActividad(base.allIds, g.qrUserIds, guestIds);
    const [ses, nSes] = sesWhere.OR.length
      ? await Promise.all([
        prisma.session.findMany({ where: sesWhere, orderBy: { startedAt: "desc" }, take: 30, select: { startedAt: true, dishesViewed: true, durationMs: true, tableId: true } }),
        prisma.session.count({ where: sesWhere }),
      ])
      : [[], 0] as const;

    const ev: Ev[] = [];
    const canal: Record<string, number> = {};
    const dirs: Record<string, number> = {};
    const cupones: { codigo: string; t: string; pedido: string; descuento: number }[] = [];
    for (const o of pos) {
      const st = o.saleType;
      const app = o.provider === "ubereats" ? "Uber Eats" : o.provider === "pya" || o.provider === "pedidosya" ? "PedidosYa" : null;
      const c = app || (o.provider === "mercat" ? "Tienda online" : st === "dine-in" ? "Mesa" : st === "delivery" || o.isDelivery ? "Delivery" : st === "pickup" ? "Retiro" : st === "quick" ? "Venta rápida" : "Local");
      canal[c] = (canal[c] || 0) + 1;
      if ((st === "delivery" || o.isDelivery) && o.addressLine) dirs[o.addressLine.split(",")[0].trim()] = (dirs[o.addressLine.split(",")[0].trim()] || 0) + 1;
      const mercat = o.provider === "mercat";
      const titulo = app ? `Pedido por ${app}` : mercat ? (st === "delivery" || o.isDelivery ? "Pedido delivery por la tienda online" : "Pedido por la tienda online") : st === "dine-in" ? `Pagó ${o.tableLabel || "su mesa"} en el POS` : st === "delivery" || o.isDelivery ? "Pedido delivery en el POS" : st === "pickup" ? "Pedido para retiro en el POS" : st === "quick" ? "Venta rápida en el POS" : "Compra en el POS";
      const total = Math.max(0, (o.totalAmount || 0) - propinaRestable(o));
      ev.push({ t: o.createdAt.toISOString(), tipo: "pedido", origen: app ? "app" : mercat ? "tienda" : "pos", titulo: titulo + enSuc(o.restaurantId), detalle: [resumenItems(o.items), clp(total), o.deliveryFee ? `incluye envío ${clp(o.deliveryFee)}` : "", o.discountAmount ? `descuento ${clp(o.discountAmount)}` : ""].filter(Boolean).join(" · ") });
    }
    for (const o of on) {
      const ws = o.source === "pedir-online";
      const c = ws ? "WhatsApp" : "Tienda online";
      canal[c] = (canal[c] || 0) + 1;
      if (o.deliveryAddress) { const d = dirCorta(o.deliveryAddress, true); dirs[d] = (dirs[d] || 0) + 1; }
      const num = o.orderNumber ? `#${o.orderNumber} ` : "";
      if (o.couponCode) cupones.push({ codigo: o.couponCode, t: o.createdAt.toISOString(), pedido: o.orderNumber ? `#${o.orderNumber}` : c, descuento: o.discount || 0 });
      ev.push({
        t: o.createdAt.toISOString(), tipo: "pedido", origen: ws ? "ws" : "tienda",
        titulo: `Pedido ${num}${ws ? "por WhatsApp" : "por la tienda online"}` + enSuc(o.restaurantId),
        detalle: [o.deliveryAddress ? `Delivery a ${dirCorta(o.deliveryAddress)}` : "Retiro", resumenItems(o.items), clp(o.total || 0), o.deliveryFee ? `incluye envío ${clp(o.deliveryFee)}` : "", o.couponCode ? `usó cupón ${o.couponCode}` : ""].filter(Boolean).join(" · "),
      });
    }
    const notas: number[] = [];
    for (const s of surveys) {
      const p = promedio(s.ratings);
      if (p) notas.push(p);
      ev.push({ t: s.createdAt.toISOString(), tipo: "encuesta", origen: "enc", titulo: "Respondió la encuesta de satisfacción", detalle: [p ? `${estrellas(p)} ${p.toFixed(1).replace(".", ",")}` : "", s.comment ? `«${s.comment}»` : ""].filter(Boolean).join(" · ") || "Sin comentario" });
    }
    for (const s of ses) ev.push(visita(s));
    ev.push(...eventosTienda(await actsP, g.pedidos.filter((p) => p.origen === "tienda").map((p) => p.t), enSuc));
    for (const m of members) {
      ev.push({ t: m.enrolledAt.toISOString(), tipo: "loyalty", origen: "loy", titulo: "Se unió a la tarjeta de fidelidad", detalle: base.stampGoal ? `Meta: ${base.stampGoal} sellos` : "Tarjeta de sellos" });
      for (const tx of m.transactions) {
        const titulo = tx.type === "STAMP_ADD" ? (tx.amount > 1 ? `Sumó ${tx.amount} sellos` : "Sumó un sello") : tx.type === "STAMP_REMOVE" ? "Se le quitó un sello" : tx.type === "REWARD_EARN" ? "Completó su tarjeta" : "Canjeó un premio";
        ev.push({ t: tx.createdAt.toISOString(), tipo: "loyalty", origen: "loy", titulo, detalle: "Tarjeta de fidelidad" });
      }
    }
    if (g.registeredAt) {
      const cumple = g.regSource === "birthday_banner";
      ev.push({ t: new Date(g.registeredAt).toISOString(), tipo: "registro", origen: cumple ? "cumple" : "menu", titulo: cumple ? "Registró su cumpleaños en el menú digital" : "Dejó su correo en el menú digital", detalle: cumple ? "Recibe saludos y beneficios de cumpleaños" : "Quedó como cliente del menú digital" });
    }
    const recup = recs.map((r) => {
      const conv = r.convertedOrderId ? g.pedidos.find((p) => p.id === r.convertedOrderId || ("oo-" + p.id) === r.convertedOrderId) : null;
      const ctx = (r.contextJson || {}) as { daysSince?: number; avgFreq?: number };
      if (r.sentAt) ev.push({ t: r.sentAt.toISOString(), tipo: "recuperacion", origen: "enc", titulo: `Le enviamos: ${AUTOMATION[r.automation] || r.automation}`, detalle: [REC_ESTADO[r.status] || r.status, r.couponCode ? `cupón ${r.couponCode}` : ""].filter(Boolean).join(" · ") });
      if (r.surveyAnsweredAt) ev.push({ t: r.surveyAnsweredAt.toISOString(), tipo: "recuperacion", origen: "enc", titulo: "Contestó por qué no volvió", detalle: [MOTIVO[r.surveyReason || ""] || r.surveyReason || "", r.surveyComment ? `«${r.surveyComment}»` : ""].filter(Boolean).join(" · ") });
      if (r.convertedAt) ev.push({ t: r.convertedAt.toISOString(), tipo: "recuperacion", origen: conv?.origen || "tienda", titulo: "Volvió a comprar (recuperado)", detalle: conv ? `${clp(conv.net)} · ${resumenItems(conv.items)}` : "Compró después del correo" });
      if (r.couponCode && r.convertedAt) cupones.push({ codigo: r.couponCode, t: r.convertedAt.toISOString(), pedido: "Recuperación", descuento: 0 });
      return {
        id: r.id, tipo: AUTOMATION[r.automation] || r.automation, estado: REC_ESTADO[r.status] || r.status, convertido: !!r.convertedAt,
        enviado: r.sentAt?.toISOString() || null, abierto: r.openedAt?.toISOString() || null, clic: r.clickedAt?.toISOString() || null,
        volvio: r.convertedAt?.toISOString() || null, cupon: r.couponCode, motivo: r.surveyReason ? MOTIVO[r.surveyReason] || r.surveyReason : null,
        detalleMotivo: r.surveyDetail, comentario: r.surveyComment, diasSinVenir: ctx.daysSince ?? null, frecuencia: ctx.avgFreq ?? null,
        pedidoAlVolver: conv ? { monto: conv.net, items: resumenItems(conv.items, 4), t: new Date(conv.t).toISOString() } : null,
      };
    });
    ev.sort((a, b) => b.t.localeCompare(a.t));

    // ── KPIs y gustos ──
    const gastado = g.pedidos.reduce((s, p) => s + p.net, 0);
    const u = Math.max(g.pedidos[0]?.t || 0, g.lastSessionAt || 0, g.stampAt || 0, g.registeredAt || 0, g.enrolledAt || 0);
    const { estado, freq } = estadoDe(g, u);
    const platos: Record<string, number> = {};
    for (const p of g.pedidos) for (const it of itemNames(p.items)) platos[it.name] = (platos[it.name] || 0) + it.qty;
    const top = (m: Record<string, number>, n: number) => Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k]) => k);
    const qr = qrUsers[0];
    // Sucursal donde más pide (solo si la vista tiene varias): «Kojo Sushi · Recoleta».
    const porSuc: Record<string, number> = {};
    for (const p of g.pedidos) porSuc[p.rid] = (porSuc[p.rid] || 0) + 1;
    const sucTop = multi ? top(porSuc, 1)[0] : null;
    const primera = g.pedidos.length ? Math.min(...g.pedidos.map((p) => p.t)) : g.registeredAt || null;

    return NextResponse.json({
      anonimo: false,
      id: g.id, nombre: g.name, email: g.email || null, telefono: g.phone || null, emails: g.emails, telefonos: g.phones,
      origenes: [...g.origenes], estado, cumple: g.birthDate, dieta: g.dietType,
      qrUserId: qr?.id || null, qrEmail: qr?.email || null, qrNombre: qr?.name || null,
      pedidos: g.pedidos.length, gastado, ticket: g.pedidos.length ? Math.round(gastado / g.pedidos.length) : 0,
      frecuenciaDias: freq ? Math.round(freq) : null, visitas: nSes,
      proyeccion: freq && g.pedidos.length ? Math.round((gastado / g.pedidos.length) * (30 / freq)) : null,
      favoritos: top(platos, 2), canal: top(canal, 2), direccion: top(dirs, 1)[0] || null,
      sucursal: sucTop ? suc.get(sucTop) || null : null, desde: primera ? new Date(primera).toISOString() : null,
      loyalty: g.memberIds.length ? { sellos: members.reduce((s, m) => s + m.stamps, 0), meta: base.stampGoal, tarjetas: members.reduce((s, m) => s + m.completedCards, 0) } : null,
      satisfaccion: notas.length ? { promedio: notas.reduce((a, b) => a + b, 0) / notas.length, n: notas.length } : null,
      recuperacion: recup, cupones: cupones.sort((a, b) => b.t.localeCompare(a.t)),
      dispositivos: guestIds.length, registrado: g.registeredAt ? new Date(g.registeredAt).toISOString() : null,
      recibeCorreos: qr ? !qr.unsubscribedAt : null,
      privacidad: consents?.length ? { aceptado: consents[consents.length - 1].privacidadAt.toISOString(), canal: consents[consents.length - 1].canal, texto: consents[consents.length - 1].privacidadTexto } : null,
      marketing: consents?.length ? { acepta: consents[0].marketing, t: (consents[0].marketingAt || consents[0].createdAt).toISOString(), canal: consents[0].canal, texto: consents[0].marketingTexto } : null,
      uniones: g.uniones.map((u) => ({ id: u.id, a: claveTxt(u.claveA), b: claveTxt(u.claveB), t: new Date(u.createdAt).toISOString(), por: u.creadoPor })),
      migracion: base.migracion,
      claves: g.claves.length,
      eventos: ev.slice(0, 120),
    });
  } catch (e) {
    console.error("[clientes-v2/ficha]", e);
    return NextResponse.json({ error: "No se pudo cargar la ficha" }, { status: 500 });
  }
}

/** Texto legible de una clave de unión (e:, t:, u:, m:, g:). */
function claveTxt(k: string): string {
  const v = k.slice(2);
  if (k.startsWith("e:")) return v;
  if (k.startsWith("t:")) return /^9\d{8}$/.test(v) ? `+56 9 ${v.slice(1, 5)} ${v.slice(5)}` : v;
  if (k.startsWith("g:")) return `Visitante anónimo #${v.slice(-4).toUpperCase()}`;
  if (k.startsWith("m:")) return "Tarjeta de fidelidad";
  if (k.startsWith("u:")) return "Registro del menú digital";
  return k;
}

function visita(s: { startedAt: Date; dishesViewed: unknown; durationMs: number | null; tableId: string | null }): Ev {
  const n = Array.isArray(s.dishesViewed) ? s.dishesViewed.length : 0;
  const min = s.durationMs ? Math.max(1, Math.round(s.durationMs / 60000)) : null;
  return {
    t: s.startedAt.toISOString(), tipo: "visita", origen: "menu",
    titulo: s.tableId ? "Escaneó el menú digital en una mesa" : "Visitó el menú digital",
    detalle: [n ? `Miró ${n} ${n === 1 ? "plato" : "platos"}` : "No abrió platos", min ? `${min} min` : ""].filter(Boolean).join(" · "),
  };
}

/** Actividad de la tienda online → línea de tiempo. Las visitas se juntan por sesión (pausas de menos de 45 min) en
 *  «Visitó la tienda online · miró N productos», el carrito en un resumen (si terminó en pedido o quedó abandonado), y lo
 *  demás va tal cual: «Repetir pedido», resumen del año, favoritos y cupones. */
function eventosTienda(acts: ActividadLeida[], pedidosTienda: number[], enSuc: (rid: string) => string): Ev[] {
  const out: Ev[] = [];
  const txt = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
  const lista = (xs: { n: string; q: number }[], max = 4) => {
    const s = xs.slice(0, max).map((x) => `${x.q}× ${x.n}`).join(", ");
    return xs.length > max ? `${s} y ${xs.length - max} más` : s;
  };
  const nombres = (xs: string[], max = 3) => (xs.length > max ? `${xs.slice(0, max).join(", ")} y ${xs.length - max} más` : xs.join(", "));
  const ev = (t: Date, titulo: string, detalle: string): Ev => ({ t: t.toISOString(), tipo: "tienda", origen: "tienda", titulo, detalle });

  const sesiones: ActividadLeida[][] = [];
  const abierta = new Map<string, ActividadLeida[]>();
  for (const e of [...acts].sort((a, b) => a.t.getTime() - b.t.getTime())) {
    const cur = abierta.get(e.restaurantId);
    if (cur && e.t.getTime() - cur[cur.length - 1].t.getTime() < 45 * 60_000) cur.push(e);
    else { const n = [e]; sesiones.push(n); abierta.set(e.restaurantId, n); }
  }

  for (const s of sesiones) {
    const suc = enSuc(s[0].restaurantId);
    const ini = s[0].t, fin = s[s.length - 1].t;
    const vistos: string[] = [];
    const neto = new Map<string, { q: number; p: number }>();
    const agregados = new Map<string, number>();
    let visita = false, pago = false, pagoTotal = 0, pedido = false, tCarrito: Date | null = null;
    let foto: { n: string; q: number; p: number }[] | null = null;
    for (const e of s) {
      const d = e.detalle || {};
      const n = txt(d.n);
      switch (e.tipo) {
        case "tienda_visita": visita = true; break;
        case "producto_ver": if (n && !vistos.includes(n)) vistos.push(n); break;
        case "carrito_agregar": {
          if (!n) break;
          const q = Math.max(1, num(d.q));
          const x = neto.get(n) || { q: 0, p: num(d.p) };
          neto.set(n, { q: x.q + q, p: num(d.p) || x.p });
          agregados.set(n, (agregados.get(n) || 0) + q);
          tCarrito = e.t; break;
        }
        case "carrito_quitar": {
          const x = n ? neto.get(n) : null;
          if (x) neto.set(n, { ...x, q: Math.max(0, x.q - Math.max(1, num(d.q))) });
          tCarrito = e.t; break;
        }
        case "checkout_inicio": pago = true; pagoTotal = num(d.total) || pagoTotal; tCarrito = e.t; break;
        case "checkout_abandono": {
          pago = true; tCarrito = e.t;
          const its = Array.isArray(d.items) ? (d.items as Record<string, unknown>[]).map((i) => ({ n: txt(i?.n), q: Math.max(1, num(i?.q)), p: num(i?.p) })).filter((i) => i.n) : [];
          if (its.length) foto = its;
          break;
        }
        case "pedido_hecho": pedido = true; break;
        case "repetir_pedido":
          out.push(ev(e.t, "Tocó «Repetir pedido»" + suc, d.desde === "saludo" ? "Desde el saludo de bienvenida de la tienda online" : d.desde === "mis_pedidos" ? "Desde «Mis pedidos» en la tienda online" : "Desde «Mi cuenta» en la tienda online"));
          break;
        case "tuanio_ver": out.push(ev(e.t, `Vio su resumen del año${num(d.anio) ? " " + num(d.anio) : ""}` + suc, "Abrió su «Tu año» en la tienda online")); break;
        case "tuanio_cerrar": out.push(ev(e.t, `Cerró la tarjeta de su resumen del año${num(d.anio) ? " " + num(d.anio) : ""}`, "Ya no le aparece en la tienda online")); break;
        case "favorito_agregar": out.push(ev(e.t, n ? `Marcó como favorito: ${n}` : "Marcó un producto como favorito", "Lo guardó en sus favoritos")); break;
        case "favorito_quitar": out.push(ev(e.t, n ? `Quitó de sus favoritos: ${n}` : "Quitó un producto de sus favoritos", "Favoritos")); break;
        case "favoritos_ver": out.push(ev(e.t, "Entró a sus favoritos" + suc, "Mi cuenta › Mis favoritos")); break;
        case "cupon": {
          const code = txt(d.code).toUpperCase();
          out.push(ev(e.t, `Probó el cupón ${code || ""}`.trim(), d.ok === true ? "Le funcionó" : `No le funcionó${txt(d.why) ? ` · ${txt(d.why)}` : ""}`));
          break;
        }
      }
    }

    if (visita || vistos.length) {
      const min = Math.round((fin.getTime() - ini.getTime()) / 60_000);
      out.push(ev(ini, "Visitó la tienda online" + suc, [
        vistos.length ? `Miró ${vistos.length} ${vistos.length === 1 ? "producto" : "productos"}: ${nombres(vistos)}` : "No abrió productos",
        min >= 1 ? `${min} min` : "",
      ].filter(Boolean).join(" · ")));
    }

    if (agregados.size || pago) {
      const t = tCarrito || fin;
      const enCarro = foto || [...neto].filter(([, x]) => x.q > 0).map(([n, x]) => ({ n, q: x.q, p: x.p }));
      const total = enCarro.reduce((a, x) => a + x.q * x.p, 0) || pagoTotal;
      const pidio = pedido || pedidosTienda.some((tp) => tp >= ini.getTime() - 60_000 && tp <= t.getTime() + 6 * 3600_000);
      const items = lista(enCarro);
      if (pidio) {
        out.push(ev(t, "Armó su carrito e hizo el pedido" + suc, [items, total ? clp(total) : ""].filter(Boolean).join(" · ") || "Tienda online"));
      } else if (!enCarro.length && !pago) {
        out.push(ev(t, "Agregó productos al carrito y los quitó" + suc, lista([...agregados].map(([n, q]) => ({ n, q })))));
      } else if (Date.now() - t.getTime() < 30 * 60_000) {
        out.push(ev(t, "Tiene productos en el carrito" + suc, [items, total ? clp(total) : "", pago ? "está en la pantalla de pago" : "aún no pide"].filter(Boolean).join(" · ")));
      } else {
        out.push(ev(t, "Dejó un carrito sin pedir (carrito abandonado)" + suc, [items, total ? clp(total) : "", pago ? "llegó a la pantalla de pago" : "no llegó a pagar"].filter(Boolean).join(" · ")));
      }
    }
  }
  return out;
}
