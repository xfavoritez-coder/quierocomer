// Campañas › envío: arma la lista de destinatarios, manda los correos por lotes (Resend) y mide resultados.
// Reglas de cuidado: nunca a quien se dio de baja (de la marca o de todo QuieroComer), nunca dos campañas al mismo
// correo en 48 horas, tope de 5.000 por campaña, y la cuenta demo no envía nada real.
import { prisma } from "@/lib/prisma";
import { esLocalDemo } from "@/lib/cuentaDemo";
import { parseStoreConfig } from "@/lib/ecommerce/store-config";
import { asegurarTablas, marcaDe, sucursalesMarca, nuevoId, type CampanaRow } from "./db";
import { clientesDe, limpiarFiltros, type ClienteSeg } from "./segmento";
import { CUERPO_CUMPLE, CUERPO_CUMPLE_SALUDO, codigoCupon, correoHtml, correoTexto, personalizar, type CuponCorreo } from "./correo";
import { leerRegalo, esCuponCumple, type RegaloCorreo } from "@/lib/ecommerce/cumpleRegalo";

const BASE = process.env.NEXT_PUBLIC_BASE_URL || "https://quierocomer.com";
export const TOPE = 5000;
const LOTE = 100;
const DIA = 864e5;
/** Correo al que tiene sentido escribir. En la demo los clientes tienen correos ficticios (@example.com) y valen, porque
 *  ahí nunca se envía nada real. */
export const okEmail = (e: string, demo = false) => /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(e) && (demo || (!/@example\.(com|org|net)$/i.test(e) && !/\.invalid$/i.test(e)));

export type Tienda = { nombre: string; logoUrl: string | null; accent: string; url: string; cupones: boolean };

export async function tiendaDe(restaurantId: string): Promise<Tienda> {
  const r = await prisma.restaurant.findUnique({
    where: { id: restaurantId },
    select: { name: true, slug: true, logoUrl: true, cartaAccentColor: true, ecommerceEnabled: true, ecommerceStoreConfig: true },
  });
  if (!r) throw new Error("Local no encontrado");
  const cfg = parseStoreConfig(r.ecommerceStoreConfig, { accent: r.cartaAccentColor });
  const url = r.ecommerceEnabled
    ? (cfg.customDomain ? `https://${cfg.customDomain}` : cfg.brandDomain ? `https://${cfg.brandDomain}` : `${BASE}/ecommerce/${r.slug}`)
    : `${BASE}/${r.slug}`;
  return { nombre: r.name, logoUrl: cfg.storeLogoUrl ?? r.logoUrl, accent: cfg.primaryColor, url, cupones: !!r.ecommerceEnabled };
}

/** Correos que no deben recibir campañas de esta marca: bajas de la marca + bajas globales de QuieroComer. */
export async function bajasDe(restaurantId: string): Promise<Set<string>> {
  await asegurarTablas();
  const marca = await marcaDe(restaurantId);
  const [propias, globales] = await Promise.all([
    prisma.$queryRaw<{ email: string }[]>`SELECT "email" FROM "CampanaBaja" WHERE "marca" = ${marca}`,
    prisma.qRUser.findMany({ where: { unsubscribedAt: { not: null } }, select: { email: true } }),
  ]);
  const s = new Set<string>();
  for (const x of propias) s.add(x.email.toLowerCase());
  for (const x of globales) if (x.email) s.add(x.email.toLowerCase());
  return s;
}

/** Correos que ya recibieron una campaña de esta marca en las últimas 48 horas. */
async function recientes(restaurantId: string): Promise<Set<string>> {
  const ids = await sucursalesMarca(restaurantId);
  const desde = new Date(Date.now() - 2 * DIA);
  const rs = await prisma.$queryRaw<{ email: string }[]>`
    SELECT DISTINCT "email" FROM "CampanaEnvio" WHERE "restaurantId" = ANY(${ids}) AND "sentAt" >= ${desde} AND "estado" IN ('enviado','enviando')`;
  return new Set(rs.map((x) => x.email.toLowerCase()));
}

/** Quiénes recibirían la campaña (después de bajas, correos inválidos y el tope de 48 horas). */
export async function destinatarios(restaurantId: string, clientes: ClienteSeg[]) {
  const [bajas, rec, demo] = await Promise.all([bajasDe(restaurantId), recientes(restaurantId), esLocalDemo(restaurantId)]);
  const vistos = new Set<string>();
  let sinCorreo = 0, deBaja = 0, recien = 0;
  const lista: ClienteSeg[] = [];
  for (const c of clientes) {
    const e = (c.email || "").toLowerCase();
    if (!e || !okEmail(e, demo)) { sinCorreo++; continue; }
    if (vistos.has(e)) continue;
    vistos.add(e);
    if (bajas.has(e)) { deBaja++; continue; }
    if (rec.has(e)) { recien++; continue; }
    lista.push(c);
  }
  return { lista: lista.slice(0, TOPE), sinCorreo, deBaja, recien, sobreTope: Math.max(0, lista.length - TOPE) };
}

type FilaEnvio = { id: string; clave: string; email: string; nombre: string; telefono: string; vars: string; cupon: string | null; cuponPct: number | null; cuponVence: Date | null };

/** Inserta destinatarios (si ya estaban en esta campaña, no se repiten). Devuelve cuántos quedaron nuevos. */
export async function insertarEnvios(c: Pick<CampanaRow, "id" | "restaurantId" | "cupon">, lista: ClienteSeg[], opts: { demo: boolean; claveSufijo?: string; regalos?: Map<string, RegaloCorreo> } ): Promise<number> {
  if (!lista.length) return 0;
  const vence = c.cupon ? new Date(Date.now() + Math.max(1, c.cupon.dias) * DIA) : null;
  const filas: FilaEnvio[] = lista.map((x) => {
    const base = { id: nuevoId(), clave: x.clave + (opts.claveSufijo || ""), email: x.email.toLowerCase(), nombre: x.nombre, telefono: x.telefono || "" };
    // Cumpleaños: el cupón es el regalo de Mi restaurante (el mismo código CUMPLE-… que ve en la tienda), no uno propio.
    if (opts.regalos) {
      const r = opts.regalos.get(base.email);
      return { ...base, vars: JSON.stringify({ plato: x.plato, dias: x.dias, regalo: r?.tipo === "regalo" ? r.texto : null }), cupon: r?.codigo ?? null, cuponPct: r?.tipo === "pct" ? r.pct : null, cuponVence: r?.vence ?? null };
    }
    return { ...base, vars: JSON.stringify({ plato: x.plato, dias: x.dias }), cupon: c.cupon ? codigoCupon(x.nombre) : null, cuponPct: c.cupon ? c.cupon.pct : null, cuponVence: vence };
  });
  let n = 0;
  const estado = opts.demo ? "demo" : "pendiente";
  const sentAt = opts.demo ? new Date() : null;
  for (let i = 0; i < filas.length; i += 500) {
    const f = filas.slice(i, i + 500);
    // Un solo parámetro JSON (no arreglos por columna): así una columna toda en null no rompe los tipos.
    const json = JSON.stringify(f.map((x) => ({ ...x, vars: JSON.parse(x.vars), vence: x.cuponVence ? x.cuponVence.toISOString() : null, pct: x.cuponPct })));
    n += await prisma.$executeRaw`
      INSERT INTO "CampanaEnvio" ("id","campanaId","restaurantId","clave","email","nombre","telefono","vars","cupon","cuponPct","cuponVence","estado","sentAt")
      SELECT u.id, ${c.id}, ${c.restaurantId}, u.clave, u.email, u.nombre, u.telefono, COALESCE(u.vars, '{}'::jsonb), u.cupon, u.pct, u.vence, ${estado}, ${sentAt}
      FROM jsonb_to_recordset(${json}::jsonb) AS u(id text, clave text, email text, nombre text, telefono text, vars jsonb, cupon text, pct int, vence timestamp)
      ON CONFLICT ("campanaId","clave") DO NOTHING`;
  }
  return n;
}

export async function leerCampana(id: string): Promise<CampanaRow | null> {
  await asegurarTablas();
  const rs = await prisma.$queryRaw<CampanaRow[]>`SELECT * FROM "Campana" WHERE "id" = ${id}`;
  return rs[0] || null;
}

/** Arranca el envío de una campaña manual: congela los destinatarios según los filtros de AHORA. */
export async function lanzar(c: CampanaRow): Promise<{ total: number; demo: boolean }> {
  const demo = await esLocalDemo(c.restaurantId);
  const { clientes } = await clientesDe(c.restaurantId, limpiarFiltros(c.filtros), true);
  const { lista } = await destinatarios(c.restaurantId, clientes);
  await insertarEnvios(c, lista, { demo });
  const tot = await prisma.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM "CampanaEnvio" WHERE "campanaId" = ${c.id}`;
  const total = tot[0]?.n || 0;
  await prisma.$executeRaw`UPDATE "Campana" SET "estado" = ${demo ? "enviada" : "enviando"}, "total" = ${total},
    "enviadaAt" = ${demo ? new Date() : null}, "updatedAt" = (now() AT TIME ZONE 'UTC') WHERE "id" = ${c.id}`;
  return { total, demo };
}

type EnvioRow = { id: string; email: string; nombre: string | null; vars: { plato?: string | null; dias?: number | null; regalo?: string | null }; cupon: string | null; cuponPct: number | null; cuponVence: Date | null };

/** Cupón de una fila: % de descuento, o el regalo de cumpleaños (texto) si el local regala un producto. */
function cuponDeFila(f: Pick<EnvioRow, "cupon" | "cuponPct" | "cuponVence" | "vars">): CuponCorreo | null {
  if (!f.cupon || !f.cuponVence) return null;
  const regalo = f.vars?.regalo || null;
  if (!f.cuponPct && !regalo) return null;
  return { codigo: f.cupon, pct: f.cuponPct || 0, vence: new Date(f.cuponVence), regalo, cumple: esCuponCumple(f.cupon) };
}

/** Cupón de ejemplo del correo de cumpleaños (vista previa y prueba): el regalo configurado en Mi restaurante. */
async function cuponCumpleEjemplo(restaurantId: string, codigo: string): Promise<CuponCorreo | null> {
  const r = await leerRegalo(restaurantId);
  if (r.tipo === "saludo") return null;
  return { codigo, pct: r.tipo === "pct" ? r.pct : 0, vence: new Date(Date.now() + r.dias * DIA), regalo: r.tipo === "regalo" ? r.texto : null, cumple: true };
}

/** Manda los pendientes de una campaña por lotes de 100 hasta `hasta` (ms epoch). Seguro ante corridas en paralelo. */
export async function procesar(c: CampanaRow, hasta: number): Promise<{ enviados: number; fallidos: number; quedan: boolean }> {
  if (await esLocalDemo(c.restaurantId)) return { enviados: 0, fallidos: 0, quedan: false };
  const t = await tiendaDe(c.restaurantId);
  const key = process.env.RESEND_API_KEY;
  let enviados = 0, fallidos = 0;
  while (Date.now() < hasta) {
    const lote = nuevoId(12);
    const filas = await prisma.$queryRaw<EnvioRow[]>`
      UPDATE "CampanaEnvio" SET "estado" = 'enviando', "lote" = ${lote}, "sentAt" = (now() AT TIME ZONE 'UTC')
      WHERE "id" IN (SELECT "id" FROM "CampanaEnvio" WHERE "campanaId" = ${c.id} AND "estado" = 'pendiente' LIMIT ${LOTE} FOR UPDATE SKIP LOCKED)
      RETURNING "id","email","nombre","vars","cupon","cuponPct","cuponVence"`;
    if (!filas.length) break;

    const correos = filas.map((f) => {
      const v = { nombre: f.nombre, plato: f.vars?.plato ?? null, dias: f.vars?.dias ?? null, cupon: f.cupon, local: t.nombre };
      const asunto = personalizar(c.asunto, v);
      const cupon = cuponDeFila(f);
      // Cumpleaños sin regalo («Solo el saludo»): el texto por defecto no promete un regalo que no va.
      const cuerpo = personalizar(c.tipo === "auto" && c.autoKey === "cumple" && !cupon && c.cuerpo.trim() === CUERPO_CUMPLE ? CUERPO_CUMPLE_SALUDO : c.cuerpo, v);
      const logId = crypto.randomUUID();
      const bajaUrl = `${BASE}/api/campanas/baja?t=${f.id}`;
      const ctaUrl = `${BASE}/api/email/track/click?eid=${logId}&url=${encodeURIComponent(t.url)}`;
      return {
        f, logId, asunto,
        html: correoHtml({ local: t.nombre, logoUrl: t.logoUrl, accent: t.accent, asunto, cuerpo, cupon, ctaUrl, bajaUrl, pixelUrl: `${BASE}/api/email/track/open?eid=${logId}` }),
        text: correoTexto({ cuerpo, cupon, ctaUrl, bajaUrl, local: t.nombre }),
        bajaUrl,
      };
    });

    await prisma.emailLog.createMany({ data: correos.map((x) => ({ id: x.logId, to: x.f.email, subject: x.asunto, purpose: `campana_${c.tipo === "auto" ? c.autoKey : "manual"}`, status: "sent" })) });

    let ok = true, err = "";
    if (!key) {
      console.log(`[campanas dev] ${c.id}: ${correos.length} correos (sin RESEND_API_KEY no se envían)`);
    } else {
      try {
        const res = await fetch("https://api.resend.com/emails/batch", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
          body: JSON.stringify(correos.map((x) => ({
            from: `${t.nombre.replace(/[<>"]/g, "")} <hola@quierocomer.cl>`, to: x.f.email, subject: x.asunto, html: x.html, text: x.text,
            headers: { "List-Unsubscribe": `<${x.bajaUrl}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
          }))),
          signal: AbortSignal.timeout(30000),
        });
        if (!res.ok) { ok = false; err = JSON.stringify(await res.json().catch(() => ({ status: res.status }))).slice(0, 300); }
      } catch (e) { ok = false; err = (e as Error).message.slice(0, 300); }
    }
    const ids = filas.map((f) => f.id);
    if (ok) {
      for (const x of correos) await prisma.$executeRaw`UPDATE "CampanaEnvio" SET "estado" = 'enviado', "emailLogId" = ${x.logId} WHERE "id" = ${x.f.id}`;
      enviados += filas.length;
    } else {
      await prisma.$executeRaw`UPDATE "CampanaEnvio" SET "estado" = 'fallido', "error" = ${err} WHERE "id" = ANY(${ids})`;
      await prisma.emailLog.updateMany({ where: { id: { in: correos.map((x) => x.logId) } }, data: { status: "failed", errorMsg: err } });
      fallidos += filas.length;
      console.error(`[campanas] lote fallido ${c.id}:`, err);
      break; // no insistir en esta corrida; el resto queda pendiente para la próxima
    }
    await new Promise((r) => setTimeout(r, 600)); // límite de Resend
  }
  const q = await prisma.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM "CampanaEnvio" WHERE "campanaId" = ${c.id} AND "estado" IN ('pendiente','enviando')`;
  const quedan = (q[0]?.n || 0) > 0;
  if (!quedan && c.tipo === "manual" && c.estado === "enviando") {
    await prisma.$executeRaw`UPDATE "Campana" SET "estado" = 'enviada', "enviadaAt" = COALESCE("enviadaAt", (now() AT TIME ZONE 'UTC')), "updatedAt" = (now() AT TIME ZONE 'UTC') WHERE "id" = ${c.id}`;
  }
  return { enviados, fallidos, quedan };
}

/** Correo de prueba al dueño, con datos de ejemplo. */
export async function enviarPrueba(restaurantId: string, a: { email: string; asunto: string; cuerpo: string; cupon: { pct: number; dias: number } | null; cumple?: boolean; ejemplo?: { nombre?: string; plato?: string | null; dias?: number | null } }): Promise<boolean> {
  const t = await tiendaDe(restaurantId);
  const cupon: CuponCorreo | null = a.cumple ? (t.cupones ? await cuponCumpleEjemplo(restaurantId, "CUMPLE-PRUEBA") : null)
    : a.cupon && t.cupones ? { codigo: "PRUEBA-XXXXX", pct: a.cupon.pct, vence: new Date(Date.now() + a.cupon.dias * DIA) } : null;
  const v = { nombre: a.ejemplo?.nombre || "Camila", plato: a.ejemplo?.plato ?? null, dias: a.ejemplo?.dias ?? 34, cupon: cupon?.codigo ?? null, local: t.nombre };
  const asunto = "[Prueba] " + personalizar(a.asunto, v);
  const cuerpo = personalizar(a.cumple && !cupon && a.cuerpo.trim() === CUERPO_CUMPLE ? CUERPO_CUMPLE_SALUDO : a.cuerpo, v);
  const html = correoHtml({ local: t.nombre, logoUrl: t.logoUrl, accent: t.accent, asunto, cuerpo, cupon, ctaUrl: t.url, bajaUrl: `${BASE}/correos/baja` });
  const key = process.env.RESEND_API_KEY;
  if (!key) { console.log(`[campanas dev] prueba → ${a.email} | ${asunto}`); return true; }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({ from: `${t.nombre.replace(/[<>"]/g, "")} <hola@quierocomer.cl>`, to: a.email, subject: asunto, html, text: correoTexto({ cuerpo, cupon, ctaUrl: t.url, bajaUrl: BASE, local: t.nombre }) }),
    signal: AbortSignal.timeout(15000),
  }).catch(() => null);
  return !!res?.ok;
}

/** Vista previa (HTML) con un cliente de ejemplo. */
export async function vistaPrevia(restaurantId: string, a: { asunto: string; cuerpo: string; cupon: { pct: number; dias: number } | null; cumple?: boolean; ejemplo?: { nombre?: string; plato?: string | null; dias?: number | null } }) {
  const t = await tiendaDe(restaurantId);
  const cupon: CuponCorreo | null = a.cumple ? (t.cupones ? await cuponCumpleEjemplo(restaurantId, "CUMPLE-7KQ2XM") : null)
    : a.cupon && t.cupones ? { codigo: codigoCupon(a.ejemplo?.nombre || "Camila"), pct: a.cupon.pct, vence: new Date(Date.now() + a.cupon.dias * DIA) } : null;
  const v = { nombre: a.ejemplo?.nombre || "Camila", plato: a.ejemplo?.plato ?? null, dias: a.ejemplo?.dias ?? 34, cupon: cupon?.codigo ?? null, local: t.nombre };
  const asunto = personalizar(a.asunto, v);
  const cuerpo = a.cumple && !cupon && a.cuerpo.trim() === CUERPO_CUMPLE ? CUERPO_CUMPLE_SALUDO : a.cuerpo;
  return { asunto, html: correoHtml({ local: t.nombre, logoUrl: t.logoUrl, accent: t.accent, asunto, cuerpo: personalizar(cuerpo, v), cupon, ctaUrl: "#", bajaUrl: "#" }) };
}

/** Marca quién pidió dentro de los 7 días siguientes al correo (y si usó el cupón). */
export async function atribuir(restaurantId: string): Promise<number> {
  await asegurarTablas();
  const desde = new Date(Date.now() - 8 * DIA);
  const env = await prisma.$queryRaw<{ id: string; email: string; sentAt: Date; cupon: string | null }[]>`
    SELECT "id","email","sentAt","cupon" FROM "CampanaEnvio"
    WHERE "restaurantId" = ${restaurantId} AND "estado" IN ('enviado','demo') AND "sentAt" >= ${desde} AND "convertidoAt" IS NULL`;
  if (!env.length) return 0;
  const ids = await sucursalesMarca(restaurantId);
  const emails = [...new Set(env.map((e) => e.email.toLowerCase()))];
  const min = new Date(Math.min(...env.map((e) => new Date(e.sentAt).getTime())));
  const pedidos = await prisma.$queryRaw<{ e: string; t: Date; id: string; net: number }[]>`
    SELECT lower("customerEmail") AS e, "createdAt" AS t, "id", GREATEST(0, "totalAmount" - COALESCE("deliveryFee",0))::int AS net FROM "PosOrder"
      WHERE "restaurantId" = ANY(${ids}) AND "createdAt" > ${min} AND lower("customerEmail") = ANY(${emails})
        AND "posStatus" <> 'canceled' AND COALESCE("provider",'') <> 'legacy' AND COALESCE("externalId",'') NOT LIKE 'oo-%'
    UNION ALL
    SELECT lower("customerEmail") AS e, "createdAt" AS t, "id", GREATEST(0, "total" - COALESCE("deliveryFee",0))::int AS net FROM "OnlineOrder"
      WHERE "restaurantId" = ANY(${ids}) AND "createdAt" > ${min} AND lower("customerEmail") = ANY(${emails}) AND "status" <> 'CANCELLED'
    ORDER BY t ASC`;
  const porEmail = new Map<string, typeof pedidos>();
  for (const p of pedidos) (porEmail.get(p.e) || porEmail.set(p.e, []).get(p.e)!).push(p);
  const cupones = env.map((e) => e.cupon).filter((x): x is string => !!x);
  const usados = new Set(cupones.length ? (await prisma.ecommerceCouponUse.findMany({ where: { couponCode: { in: cupones } }, select: { couponCode: true } })).map((x) => x.couponCode) : []);
  let n = 0;
  for (const e of env) {
    const s = new Date(e.sentAt).getTime();
    const p = (porEmail.get(e.email.toLowerCase()) || []).find((x) => new Date(x.t).getTime() > s && new Date(x.t).getTime() <= s + 7 * DIA);
    const usado = !!e.cupon && usados.has(e.cupon);
    if (!p && !usado) continue;
    await prisma.$executeRaw`UPDATE "CampanaEnvio" SET "convertidoAt" = ${p ? new Date(p.t) : new Date()}, "orderId" = ${p?.id ?? null}, "ventas" = ${p?.net ?? 0}, "cuponUsado" = ${usado} WHERE "id" = ${e.id}`;
    n++;
  }
  return n;
}

/** Envíos que quedaron a medias (el proceso se cortó): se marcan fallidos, nunca se reenvían (para no duplicar). */
export async function limpiarColgados() {
  await prisma.$executeRaw`UPDATE "CampanaEnvio" SET "estado" = 'fallido', "error" = 'interrumpido' WHERE "estado" = 'enviando' AND "sentAt" < (now() AT TIME ZONE 'UTC') - interval '15 minutes'`;
}
