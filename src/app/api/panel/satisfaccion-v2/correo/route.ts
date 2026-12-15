import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { puedeTodas } from "../../reportes-v2/sucursales";
import { parseStoreConfig } from "@/lib/ecommerce/store-config";
import { parseCoupons, type Coupon } from "@/lib/ecommerce/coupons";
import { armarCorreo, type TipoCorreo } from "@/lib/email/correoCliente";
import { esLocalDemo } from "@/lib/cuentaDemo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BASE = process.env.NEXT_PUBLIC_BASE_URL || "https://quierocomer.com";
const TIPOS: TipoCorreo[] = ["descuento", "gracias", "disculpa", "libre"];
const PREFIJO: Record<TipoCorreo, string> = { descuento: "PARATI", gracias: "GRACIAS", disculpa: "PERDON", libre: "REGALO" };
const DIAS_VIGENCIA = 30;
const ACCION = "correo_cliente";

const ymdCL = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
const fechaTxt = (d: Date) => d.toLocaleDateString("es-CL", { day: "numeric", month: "long", timeZone: "America/Santiago" });

async function cargar(req: NextRequest, id: string) {
  const s = id ? await prisma.ecommerceSurveyResponse.findUnique({ where: { id } }) : null;
  if (!s) return { error: NextResponse.json({ error: "No encontrada" }, { status: 404 }) };
  if (!(await puedeTodas(req, [s.restaurantId]))) return { error: NextResponse.json({ error: "No autorizado" }, { status: 403 }) };
  const [r, o] = await Promise.all([
    prisma.restaurant.findUnique({ where: { id: s.restaurantId }, select: { id: true, name: true, slug: true, logoUrl: true, ecommerceEnabled: true, ecommerceStoreConfig: true, cartaAccentColor: true, ecommerceCoupons: true } }),
    s.orderId ? prisma.onlineOrder.findUnique({ where: { id: s.orderId }, select: { orderNumber: true, customerName: true, customerEmail: true } }) : null,
  ]);
  if (!r) return { error: NextResponse.json({ error: "No encontrado" }, { status: 404 }) };
  return { s, r, o };
}

/**
 * GET ?id=<valoración> → correos que ya se le enviaron a ese cliente desde esta valoración (para mostrar «ya le escribiste»).
 * POST { id, tipo, pct?, mensaje?, asunto?, cuerpo?, vista? } → arma el correo (vista: true solo devuelve el HTML) y lo
 * envía al correo del pedido. Con descuento crea un cupón de un solo uso en los cupones del local (30 días, tienda online).
 */
export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("id") || "";
  const c = await cargar(req, id);
  if ("error" in c) return c.error;
  const prev = await prisma.panelActivity.findMany({ where: { restaurantId: c.s.restaurantId, action: ACCION, details: { path: ["surveyId"], equals: id } }, orderBy: { createdAt: "desc" }, take: 5 });
  return NextResponse.json({ enviados: prev.map((p) => ({ ...(p.details as object), at: p.createdAt.toISOString() })) });
}

export async function POST(req: NextRequest) {
  let b: { id?: string; tipo?: string; pct?: number; mensaje?: string; asunto?: string; cuerpo?: string; botonTexto?: string; botonUrl?: string; vista?: boolean } = {};
  try { b = await req.json(); } catch { return NextResponse.json({ error: "Body inválido" }, { status: 400 }); }
  const tipo = TIPOS.includes(b.tipo as TipoCorreo) ? (b.tipo as TipoCorreo) : null;
  if (!tipo) return NextResponse.json({ error: "Elige qué correo enviar" }, { status: 400 });
  const c = await cargar(req, b.id || "");
  if ("error" in c) return c.error;
  const { s, r, o } = c;
  const to = (o?.customerEmail || "").trim();
  if (!to) return NextResponse.json({ error: "Este cliente no dejó su correo" }, { status: 400 });

  const cfg = parseStoreConfig(r.ecommerceStoreConfig, { accent: r.cartaAccentColor });
  const storeUrl = r.ecommerceEnabled ? (cfg.customDomain ? `https://${cfg.customDomain}` : cfg.brandDomain ? `https://${cfg.brandDomain}` : `${BASE}/ecommerce/${r.slug}`) : null;
  const pct = tipo === "disculpa" ? 0 : Math.round(Number(b.pct) || 0);
  if (pct && (pct < 5 || pct > 50)) return NextResponse.json({ error: "El descuento va de 5% a 50%" }, { status: 400 });
  if (tipo === "descuento" && !pct) return NextResponse.json({ error: "Elige el descuento" }, { status: 400 });
  if (pct && !r.ecommerceEnabled) return NextResponse.json({ error: "El descuento se usa en la tienda online, y esta sucursal no la tiene activa." }, { status: 400 });
  const mensaje = (b.mensaje || "").slice(0, 1200);
  const asunto = (b.asunto || "").slice(0, 140);
  const cuerpo = (b.cuerpo || "").slice(0, 4000);
  if (tipo === "libre" && (!asunto.trim() || !cuerpo.trim())) return NextResponse.json({ error: "Escribe el asunto y el mensaje" }, { status: 400 });
  // Botón propio de «Escribirlo yo»: texto + link. «tienda» = el link de la tienda online del local.
  const botonTexto = tipo === "libre" ? (b.botonTexto || "").trim().slice(0, 40) : "";
  let botonUrl = tipo === "libre" ? (b.botonUrl || "").trim().slice(0, 500) : "";
  if (botonUrl === "tienda") botonUrl = storeUrl || "";
  else if (botonUrl && !/^https?:\/\//i.test(botonUrl)) botonUrl = `https://${botonUrl}`;
  if (botonUrl) { try { const u = new URL(botonUrl); if (!/^https?:$/.test(u.protocol) || !u.hostname.includes(".")) botonUrl = ""; } catch { botonUrl = ""; } }
  if (!b.vista && tipo === "libre" && botonTexto && !botonUrl) return NextResponse.json({ error: "El link del botón no es válido. Revísalo (ej: https://tusitio.cl)." }, { status: 400 });
  if (!b.vista && tipo === "libre" && !botonTexto && (b.botonUrl || "").trim()) return NextResponse.json({ error: "Escribe el texto del botón" }, { status: 400 });

  const ratings = (s.ratings && typeof s.ratings === "object" ? s.ratings : {}) as Record<string, { v?: number }>;
  const vs = Object.values(ratings).map((x) => Math.round(Number(x?.v))).filter((v) => v >= 1 && v <= 5);
  const nota = vs.length ? Math.round(vs.reduce((a, x) => a + x, 0) / vs.length) : null;
  const vence = new Date(Date.now() + DIAS_VIGENCIA * 864e5);
  const codigo = pct ? `${PREFIJO[tipo]}-${Math.random().toString(36).slice(2, 7).toUpperCase()}` : null;
  const correo = armarCorreo({
    tipo, storeName: r.name, branchName: cfg.branchName, logoUrl: cfg.storeLogoUrl ?? r.logoUrl, accent: cfg.primaryColor, storeUrl,
    customerName: s.customerName || o?.customerName, nota, comentario: s.comment, pedidoNumero: o?.orderNumber ?? null,
    pct: pct || null, codigo: codigo || (pct ? `${PREFIJO[tipo]}-XXXXX` : null), vence: pct ? fechaTxt(vence) : null,
    mensaje, asunto, cuerpo, botonTexto, botonUrl, unsubscribeUrl: `${BASE}/api/email/unsubscribe?email=${encodeURIComponent(to)}`,
  });
  if (b.vista) return NextResponse.json({ ...correo, to });

  if (await esLocalDemo(r.id)) return NextResponse.json({ error: "Local de demostración: no se envían correos reales." }, { status: 400 });

  // Cupón de un solo uso en los cupones del local (los mismos que valida la tienda al pagar).
  if (codigo) {
    const cupon: Coupon = {
      id: `c_${Date.now().toString(36)}`, code: codigo, label: `${pct}% · ${tipo === "gracias" ? "agradecimiento" : "valoración"} de ${(s.customerName || o?.customerName || to).slice(0, 40)}`,
      isEnabled: true, type: "discount", discountType: "percent", discountValue: pct, maxDiscountAmount: null, discountIncludesDelivery: false,
      startDate: null, endDate: ymdCL(vence), startTime: null, endTime: null, daysOfWeek: [], appliesDelivery: true, appliesPickup: true, appOnly: false, firstOrderOnly: false,
      minOrderAmount: null, maxUses: 1, maxUsesPerUser: 1, freeProductId: null,
    };
    const actual = await prisma.restaurant.findUnique({ where: { id: r.id }, select: { ecommerceCoupons: true } });
    const lista = Array.isArray(actual?.ecommerceCoupons) ? (actual!.ecommerceCoupons as unknown[]) : parseCoupons(actual?.ecommerceCoupons);
    await prisma.restaurant.update({ where: { id: r.id }, data: { ecommerceCoupons: [...lista, cupon] as never } });
  }

  const key = process.env.RESEND_API_KEY;
  let ok = true;
  if (key) {
    const log = await prisma.emailLog.create({ data: { to, subject: correo.subject, purpose: `satisfaccion_${tipo}`, status: "sent" } });
    const html = correo.html.replace("</body>", `<img src="${BASE}/api/email/track/open?eid=${log.id}" width="1" height="1" style="display:none" alt="" /></body>`);
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({ from: `${r.name} <hola@quierocomer.cl>`, to, subject: correo.subject, html, text: correo.text }),
      signal: AbortSignal.timeout(10000),
    }).catch(() => null);
    if (!res?.ok) {
      ok = false;
      const err = res ? await res.json().catch(() => ({})) : { error: "sin respuesta" };
      await prisma.emailLog.update({ where: { id: log.id }, data: { status: "failed", errorMsg: JSON.stringify(err).slice(0, 500) } });
    }
  } else console.log(`[correo cliente dev] ${tipo} → ${to} | ${correo.subject}`);
  if (!ok) return NextResponse.json({ error: "No se pudo enviar el correo. Intenta de nuevo." }, { status: 502 });

  await prisma.panelActivity.create({ data: { restaurantId: r.id, action: ACCION, details: { surveyId: s.id, tipo, pct: pct || null, codigo, to, asunto: correo.subject } } });
  return NextResponse.json({ ok: true, to, codigo, vence: pct ? fechaTxt(vence) : null });
}
