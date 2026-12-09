import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { idsDe, puedeTodas } from "../reportes-v2/sucursales";
import { parseStoreConfig } from "@/lib/ecommerce/store-config";
import { chileDayStart, toChileDateStr } from "@/lib/promoDates";
import { cargarBase, itemNames, normEmail } from "../clientes-v2/datos";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Clientes › Satisfacción y reseñas (diseño nuevo, 004 «Clientes v56»). SOLO LECTURA.
//  - Encuesta de pedidos: EcommerceSurveyResponse (la encuesta que hoy llega por correo tras un pedido online).
//  - Reseñas de la carta: PrivateReview y la opción reviewMode / googleReviewUrl / reviewReward del local.
// Para guardar se usan las APIs que ya existen: /api/panel/ecommerce/settings (encuesta),
// /api/panel/valoraciones (opción de reseñas) y /api/panel/resenas (marcar leída).

const DIA = 864e5;
const promedio = (ratings: unknown) => {
  const vs = Object.values((ratings && typeof ratings === "object" ? ratings : {}) as Record<string, { v?: number }>).map((x) => Math.round(Number(x?.v))).filter((v) => v >= 1 && v <= 5);
  return vs.length ? vs.reduce((a, b) => a + b, 0) / vs.length : null;
};

type Datos = NonNullable<Awaited<ReturnType<typeof calcular>>>;

/** Una sucursal (null si no existe). */
async function calcular(restaurantId: string) {
    const r = await prisma.restaurant.findUnique({
      where: { id: restaurantId },
      select: { name: true, ecommerceStoreConfig: true, cartaAccentColor: true, reviewMode: true, googleReviewUrl: true, reviewReward: true, ecommerceEnabled: true },
    });
    if (!r) return null;
    const cfg = parseStoreConfig(r.ecommerceStoreConfig, { accent: r.cartaAccentColor });
    const sucursal = cfg.branchName || r.name;
    const inicioMes = chileDayStart(toChileDateStr(new Date()).slice(0, 8) + "01") || new Date(Date.now() - 30 * DIA);

    const [rows, pedidosMes, resenas, base] = await Promise.all([
      prisma.ecommerceSurveyResponse.findMany({
        where: { restaurantId }, orderBy: { createdAt: "desc" }, take: 400,
        select: { id: true, orderId: true, customerName: true, ratings: true, comment: true, createdAt: true },
      }),
      prisma.onlineOrder.count({
        where: { restaurantId, source: "ecommerce", status: { not: "CANCELLED" }, customerEmail: { not: null }, createdAt: { gte: inicioMes } },
      }),
      prisma.privateReview.findMany({ where: { restaurantId }, orderBy: { createdAt: "desc" }, take: 100, select: { id: true, rating: true, comment: true, authorName: true, isRead: true, createdAt: true } }),
      cargarBase(restaurantId).catch(() => null),
    ]);

    const orderIds = rows.map((x) => x.orderId).filter((x): x is string => !!x);
    const orders = orderIds.length ? await prisma.onlineOrder.findMany({
      where: { id: { in: orderIds } },
      select: { id: true, orderNumber: true, items: true, customerEmail: true, customerPhone: true, deliveryAddress: true },
    }) : [];
    const orderPor = new Map(orders.map((o) => [o.id, o]));
    const grupoPor = new Map<string, string>();
    for (const g of base?.grupos || []) for (const em of g.emails) grupoPor.set(em, g.id);

    // Preguntas en el orden de la configuración (y las antiguas que ya no están, al final).
    const acc = new Map<string, { texto: string; suma: number; n: number }>();
    const respuestas = rows.map((row) => {
      const ratings = (row.ratings && typeof row.ratings === "object" ? row.ratings : {}) as Record<string, { t?: string; v?: number }>;
      const notas = Object.entries(ratings).map(([id, val]) => {
        const v = Math.round(Number(val?.v));
        const texto = cfg.survey.questions.find((q) => q.id === id)?.text || (typeof val?.t === "string" ? val.t : id);
        if (v >= 1 && v <= 5) { const a = acc.get(id) || { texto, suma: 0, n: 0 }; a.suma += v; a.n++; acc.set(id, a); }
        return { id, texto, v: v >= 1 && v <= 5 ? v : null };
      });
      const p = promedio(row.ratings);
      const o = row.orderId ? orderPor.get(row.orderId) : null;
      const it = itemNames(o?.items);
      const email = o?.customerEmail ? normEmail(o.customerEmail) : null;
      return {
        id: row.id, nombre: row.customerName || (email ? email.split("@")[0] : "Cliente"), nota: p ? Math.round(p) : null, promedio: p,
        comentario: row.comment || null, fecha: row.createdAt.toISOString(), sucursal, notas,
        pedido: o ? { id: o.id, numero: o.orderNumber, items: it.slice(0, 4).map((i) => `${i.qty} ${i.name}`).join(", ") + (it.length > 4 ? ` y ${it.length - 4} más` : ""), tipo: o.deliveryAddress ? "Delivery" : "Retiro" } : null,
        email: o?.customerEmail || null, clienteId: email ? grupoPor.get(email) || null : null,
      };
    });
    const preguntas: { id: string; texto: string; promedio: number | null; n: number }[] = [];
    const vistos = new Set<string>();
    for (const q of cfg.survey.questions) { const a = acc.get(q.id); preguntas.push({ id: q.id, texto: q.text, promedio: a ? a.suma / a.n : null, n: a?.n || 0 }); vistos.add(q.id); }
    for (const [id, a] of acc) if (!vistos.has(id)) preguntas.push({ id, texto: a.texto, promedio: a.suma / a.n, n: a.n });

    const delMes = respuestas.filter((x) => new Date(x.fecha) >= inicioMes);
    const conNota = delMes.filter((x) => x.promedio != null);
    const semanas: { desde: string; promedio: number | null; n: number }[] = [];
    const hoy = Date.now();
    for (let i = 7; i >= 0; i--) {
      const a = hoy - (i + 1) * 7 * DIA, b = hoy - i * 7 * DIA;
      const xs = respuestas.filter((x) => { const t = new Date(x.fecha).getTime(); return t > a && t <= b && x.promedio != null; });
      semanas.push({ desde: new Date(a).toISOString(), promedio: xs.length ? xs.reduce((s, x) => s + x.promedio!, 0) / xs.length : null, n: xs.length });
    }

    const resMes = resenas.filter((x) => x.createdAt >= inicioMes);
    const notasRes = (resMes.length ? resMes : resenas).map((x) => x.rating).filter((v) => v >= 1 && v <= 5);

    return {
      id: restaurantId,
      local: r.name, sucursal,
      tienda: !!r.ecommerceEnabled,
      encuesta: {
        activa: cfg.survey.enabled, horas: cfg.survey.hoursAfter, asunto: cfg.survey.subject, intro: cfg.survey.intro, gracias: cfg.survey.thankYou,
        preguntas: cfg.survey.questions.filter((q) => q.active).map((q) => ({ id: q.id, texto: q.text })),
      },
      kpis: {
        promedio: conNota.length ? conNota.reduce((s, x) => s + x.promedio!, 0) / conNota.length : null,
        respuestasMes: delMes.length, pedidosMes,
        bajas: conNota.filter((x) => x.promedio! < 2.5).length,
        total: rows.length,
      },
      respuestas, preguntas, semanas,
      resenas: {
        modo: r.reviewMode === "google" || r.reviewMode === "private" ? r.reviewMode : "off", google: r.googleReviewUrl || "", regalo: r.reviewReward || "",
        lista: resenas.map((x) => ({ id: x.id, nota: x.rating, comentario: x.comment || "", autor: x.authorName || "Anónimo", nueva: !x.isRead, fecha: x.createdAt.toISOString(), sucursal })),
        promedio: notasRes.length ? notasRes.reduce((a, b) => a + b, 0) / notasRes.length : null,
        delMes: resMes.length, sinLeer: resenas.filter((x) => !x.isRead).length,
      },
    };
}

/** Vista «Todas las sucursales» / «Todas · {marca}»: junta las sucursales y recalcula promedios.
 *  La configuración (encuesta y reseñas) es de cada sucursal: va en `sucursales` para mostrarla. */
function juntar(partes: Datos[]) {
  const inicioMes = chileDayStart(toChileDateStr(new Date()).slice(0, 8) + "01") || new Date(Date.now() - 30 * DIA);
  const respuestas = partes.flatMap((p) => p.respuestas).sort((a, b) => b.fecha.localeCompare(a.fecha));
  const delMes = respuestas.filter((x) => new Date(x.fecha) >= inicioMes);
  const conNota = delMes.filter((x) => x.promedio != null);
  // Preguntas iguales (mismo texto) se juntan con su promedio ponderado.
  const preg = new Map<string, { id: string; texto: string; suma: number; n: number }>();
  for (const p of partes) for (const q of p.preguntas) {
    const k = q.texto.trim().toLowerCase();
    const a = preg.get(k) || { id: q.id, texto: q.texto, suma: 0, n: 0 };
    if (q.promedio != null) { a.suma += q.promedio * q.n; a.n += q.n; }
    preg.set(k, a);
  }
  const semanas = partes[0].semanas.map((w, i) => {
    let suma = 0, n = 0;
    for (const p of partes) { const x = p.semanas[i]; if (x?.promedio != null) { suma += x.promedio * x.n; n += x.n; } }
    return { desde: w.desde, promedio: n ? suma / n : null, n };
  });
  const lista = partes.flatMap((p) => p.resenas.lista).sort((a, b) => b.fecha.localeCompare(a.fecha));
  const resMes = lista.filter((x) => new Date(x.fecha) >= inicioMes);
  const notasRes = (resMes.length ? resMes : lista).map((x) => x.nota).filter((v) => v >= 1 && v <= 5);
  const activas = partes.filter((p) => p.encuesta.activa);
  const base = activas[0] || partes[0];
  return {
    local: `${partes.length} sucursales`,
    tienda: partes.some((p) => p.tienda),
    encuesta: { ...base.encuesta, activa: activas.length > 0 },
    kpis: {
      promedio: conNota.length ? conNota.reduce((s, x) => s + x.promedio!, 0) / conNota.length : null,
      respuestasMes: delMes.length, pedidosMes: partes.reduce((n, p) => n + p.kpis.pedidosMes, 0),
      bajas: conNota.filter((x) => x.promedio! < 2.5).length,
      total: partes.reduce((n, p) => n + p.kpis.total, 0),
    },
    respuestas,
    preguntas: [...preg.values()].map((a) => ({ id: a.id, texto: a.texto, promedio: a.n ? a.suma / a.n : null, n: a.n })),
    semanas,
    resenas: {
      modo: partes.some((p) => p.resenas.modo === "private") ? "private" as const : partes.some((p) => p.resenas.modo === "google") ? "google" as const : "off" as const,
      google: "", regalo: "", lista,
      promedio: notasRes.length ? notasRes.reduce((a, b) => a + b, 0) / notasRes.length : null,
      delMes: resMes.length, sinLeer: partes.reduce((n, p) => n + p.resenas.sinLeer, 0),
    },
    sucursales: partes.map((p) => ({ id: p.id, nombre: p.sucursal, encuesta: p.encuesta.activa, resenas: p.resenas.modo })),
  };
}

export async function GET(req: NextRequest) {
  const ids = idsDe(req.nextUrl.searchParams);
  if (!ids.length) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });
  if (!(await puedeTodas(req, ids))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  try {
    const partes = (await Promise.all(ids.map(calcular))).filter((x): x is Datos => !!x);
    if (!partes.length) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
    return NextResponse.json(ids.length === 1 ? partes[0] : juntar(partes));
  } catch (e) {
    console.error("[satisfaccion-v2]", e);
    return NextResponse.json({ error: "No se pudo cargar la satisfacción" }, { status: 500 });
  }
}
