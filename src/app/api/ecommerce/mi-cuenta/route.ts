import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { resolveBrandIds } from "@/lib/ecommerce/client-segmentation";
import { validateRecoveryCoupon } from "@/lib/ecommerce/recoveryCoupon";
import { regaloDelCliente } from "@/lib/ecommerce/cumpleRegalo";
import { recomendacionesPara } from "@/lib/ecommerce/recomendaciones";
import { anioDelResumen, tuAnio } from "@/lib/ecommerce/tuAnio";
import { guardarVistosCuenta, leerVistosCuenta } from "@/lib/ecommerce/vistosCuenta";
import { cerrarTuAnio, tuAnioCerrado } from "@/lib/ecommerce/tuAnioVisto";
import { cambiarCorreos, guardarTelefono, leerPerfil, limpiarTelefono, recibeCorreos, telefonoVigente } from "@/lib/ecommerce/perfilCliente";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Cuenta del cliente en la tienda online (dueño, dic 2026). Una sola llamada liviana, que la tienda pide DESPUÉS de
 * mostrar la carta y solo si el cliente inició sesión (cookie qr_user_id).
 *
 * GET ?restaurantId=…&anio=1 → «Tu año en [local]» (dic y 1–15 ene).
 * GET ?restaurantId=…&reco=1 → recomendaciones (mira esto + quienes piden como tú).
 * GET ?restaurantId=…&dirs=1 → solo direcciones guardadas (modal de delivery).
 * GET ?restaurantId=…&lite=1 → saludo + último pedido (para «Repetir» arriba de la carta).
 * GET ?restaurantId=…        → además: cuántos pedidos y favoritos, cupones vigentes, teléfono del último pedido,
 *                              cumpleaños y direcciones guardadas (con nombre: Casa, Trabajo…).
 * PATCH { telefono } · { restaurantId, correos: bool } → Mis datos: teléfono y si recibe correos de este local.
 * PATCH { restaurantId, vistos: [ids] }                → guarda «Viste hace poco» en la cuenta (máx. 30).
 * PATCH { restaurantId, tuAnioCerrado: 2026 }          → cerró el aviso «Tu año»: no vuelve a salir en ningún equipo.
 * PATCH { direcciones: [{ address, lat, lng, label }] } → renombrar o borrar direcciones (las nuevas se guardan solas al
 *                              pedir, con su ubicación validada en el checkout).
 */

export type Direccion = { address: string; lat?: number | null; lng?: number | null; label?: string | null };

const leerDirecciones = (v: unknown): Direccion[] =>
  (Array.isArray(v) ? v : [])
    .filter((a): a is Direccion => !!a && typeof (a as Direccion).address === "string" && !!(a as Direccion).address.trim())
    .map((a) => ({ address: a.address.trim(), lat: Number.isFinite(Number(a.lat)) && a.lat != null ? Number(a.lat) : null, lng: Number.isFinite(Number(a.lng)) && a.lng != null ? Number(a.lng) : null, label: typeof a.label === "string" && a.label.trim() ? a.label.trim().slice(0, 30) : null }));

async function usuario() {
  const id = (await cookies()).get("qr_user_id")?.value;
  if (!id) return null;
  return prisma.qRUser.findUnique({ where: { id }, select: { id: true, name: true, email: true, birthDate: true, savedAddresses: true, createdAt: true, unsubscribedAt: true } });
}

/** Cupones del cliente que hoy valen en esta tienda: recuperación (VUELVE-*) y campañas, sin usar y sin vencer. */
async function cuponesDe(email: string, restaurantId: string): Promise<{ codigo: string; pct: number; vence: string | null; origen: string }[]> {
  const marca = await resolveBrandIds(restaurantId).catch(() => [restaurantId]);
  const desde = new Date(Date.now() - 120 * 864e5);
  const [rec, camp] = await Promise.all([
    prisma.recoveryEnrollment.findMany({
      where: { restaurantId: { in: marca }, customerEmail: { equals: email, mode: "insensitive" }, automation: "recovery_incentive", couponCode: { not: null }, createdAt: { gte: desde } },
      select: { couponCode: true }, orderBy: { createdAt: "desc" }, take: 5,
    }).catch(() => []),
    prisma.$queryRaw<{ cupon: string; cuponVence: Date | null }[]>`
      SELECT "cupon","cuponVence" FROM "CampanaEnvio"
      WHERE lower("email") = lower(${email}) AND "cupon" IS NOT NULL AND "cupon" NOT LIKE 'CUMPLE-%' AND "estado" = 'enviado' AND "cuponUsado" = false
        AND ("cuponVence" IS NULL OR "cuponVence" > now()) AND "restaurantId" = ANY(${marca})
      ORDER BY "createdAt" DESC LIMIT 5`.catch(() => []),
  ]);
  const candidatos = [
    ...rec.map((r) => ({ codigo: r.couponCode as string, vence: null as Date | null, origen: "Te echamos de menos" })),
    // El regalo de cumpleaños que llegó por correo (CUMPLE-…) no va aquí: sale abajo como «Regalo de cumpleaños».
    ...camp.map((c) => ({ codigo: c.cupon, vence: c.cuponVence, origen: "Campaña" })),
  ];
  const out: { codigo: string; pct: number; vence: string | null; origen: string }[] = [];
  for (const c of candidatos.slice(0, 6)) {
    // La misma validación del checkout: si aquí sale, al pagar también vale.
    const v = await validateRecoveryCoupon(c.codigo, restaurantId).catch(() => null);
    if (v?.ok) out.push({ codigo: c.codigo, pct: Number(v.coupon.discountValue) || 0, vence: c.vence ? new Date(c.vence).toISOString() : null, origen: c.origen });
  }
  return out;
}

export async function GET(req: NextRequest) {
  const restaurantId = req.nextUrl.searchParams.get("restaurantId") || "";
  const lite = req.nextUrl.searchParams.get("lite") === "1";
  if (!restaurantId) return NextResponse.json({ error: "restaurantId requerido" }, { status: 400 });
  const u = await usuario();
  if (!u) return NextResponse.json({ user: null });
  // ?anio=1 → «Tu año en [local]» (diciembre y la primera quincena de enero; &forzar=1 para probarlo fuera de temporada).
  if (req.nextUrl.searchParams.get("anio") === "1") {
    const anio = anioDelResumen(new Date(), req.nextUrl.searchParams.get("forzar") === "1");
    // Si ya cerró el aviso de ese año (con la X, en cualquier equipo), no se calcula nada.
    const cerrado = anio && !req.nextUrl.searchParams.get("forzar") ? await tuAnioCerrado(u.id, restaurantId, anio) : false;
    const resumen = anio && !cerrado ? await tuAnio(restaurantId, u.email, anio).catch(() => null) : null;
    return NextResponse.json({ resumen }, { headers: { "Cache-Control": "private, no-store" } });
  }
  // ?reco=1 → «Juan, mira esto» y «Quienes piden como tú también piden» (src/lib/ecommerce/recomendaciones.ts).
  if (req.nextUrl.searchParams.get("reco") === "1") {
    // + «Tus favoritos» y «Viste hace poco» guardado en la cuenta (se ven en cualquier dispositivo).
    const [reco, favs, vistos] = await Promise.all([
      recomendacionesPara(restaurantId, u.email).catch(() => null),
      prisma.dishFavorite.findMany({ where: { qrUserId: u.id, restaurantId }, select: { dishId: true }, orderBy: { createdAt: "desc" }, take: 20 }).catch(() => []),
      leerVistosCuenta(u.id, restaurantId),
    ]);
    return NextResponse.json({ reco, favoritos: favs.map((f) => f.dishId), vistos }, { headers: { "Cache-Control": "private, no-store" } });
  }
  // ?dirs=1 → solo las direcciones guardadas (el modal de delivery; una sola consulta).
  if (req.nextUrl.searchParams.get("dirs") === "1") return NextResponse.json({ direcciones: leerDirecciones(u.savedAddresses) }, { headers: { "Cache-Control": "private, no-store" } });

  const donde = { restaurantId, source: "ecommerce", customerEmail: { equals: u.email, mode: "insensitive" as const } };
  const [ultimo, cumple, perfil] = await Promise.all([
    prisma.onlineOrder.findFirst({
      where: { ...donde, status: { not: "CANCELLED" } }, orderBy: { createdAt: "desc" },
      select: { id: true, orderNumber: true, total: true, createdAt: true, orderType: true, items: true, customerPhone: true },
    }),
    // Semana de su cumpleaños: saludo + regalo del local (Configuración › Mi restaurante).
    regaloDelCliente(restaurantId, u).catch(() => null),
    leerPerfil(u.id),
  ]);
  // Teléfono para rellenar el checkout y Mis datos: el más reciente entre Mis datos y su último pedido.
  const telefono = telefonoVigente(perfil, ultimo ? { customerPhone: ultimo.customerPhone, createdAt: ultimo.createdAt } : null);
  const nombre = (u.name || "").trim().split(/\s+/)[0] || null;
  const base = { user: { nombre, name: u.name, email: u.email, telefono }, ultimo: ultimo ? { id: ultimo.id, orderNumber: ultimo.orderNumber, total: ultimo.total, createdAt: ultimo.createdAt, orderType: ultimo.orderType, items: ultimo.items } : null, cumple };
  if (lite) return NextResponse.json(base, { headers: { "Cache-Control": "private, no-store" } });

  const [pedidos, favoritos, cupones, correos] = await Promise.all([
    prisma.onlineOrder.count({ where: donde }),
    prisma.dishFavorite.count({ where: { qrUserId: u.id, restaurantId } }),
    cuponesDe(u.email, restaurantId),
    recibeCorreos(restaurantId, u.email, !!u.unsubscribedAt),
  ]);
  const rg = cumple?.regalo;
  if (rg?.codigo && !rg.usado && rg.tipo === "pct") cupones.unshift({ codigo: rg.codigo, pct: rg.pct, vence: rg.vence, origen: "Regalo de cumpleaños" });
  return NextResponse.json({
    ...base,
    user: { ...base.user, birthDate: u.birthDate ? u.birthDate.toISOString().slice(0, 10) : null, desde: u.createdAt.toISOString(), telefono },
    pedidos, favoritos, cupones, correos,
    direcciones: leerDirecciones(u.savedAddresses),
  }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function PATCH(req: NextRequest) {
  const u = await usuario();
  if (!u) return NextResponse.json({ error: "Inicia sesión" }, { status: 401 });
  let b: { direcciones?: unknown; vistos?: unknown; restaurantId?: unknown; telefono?: unknown; correos?: unknown; tuAnioCerrado?: unknown } = {};
  try { b = await req.json(); } catch { return NextResponse.json({ error: "Body inválido" }, { status: 400 }); }
  if ("telefono" in b) {
    const t = b.telefono === null || b.telefono === "" ? null : limpiarTelefono(b.telefono);
    if (b.telefono && !t) return NextResponse.json({ error: "Revisa el teléfono" }, { status: 400 });
    await guardarTelefono(u.id, t);
    if (typeof b.correos !== "boolean") return NextResponse.json({ ok: true, telefono: t });
  }
  if (typeof b.correos === "boolean" && typeof b.restaurantId === "string" && b.restaurantId) {
    await cambiarCorreos(b.restaurantId, u.email, b.correos);
    // Volver a recibir correos de este local también quita la baja de todos los correos de QuieroComer (lo pidió él).
    if (b.correos && u.unsubscribedAt) await prisma.qRUser.update({ where: { id: u.id }, data: { unsubscribedAt: null } });
    return NextResponse.json({ ok: true, correos: b.correos });
  }
  if (typeof b.tuAnioCerrado === "number" && Number.isInteger(b.tuAnioCerrado) && b.tuAnioCerrado > 2000 && b.tuAnioCerrado < 3000 && typeof b.restaurantId === "string" && b.restaurantId) {
    const ok = await cerrarTuAnio(u.id, b.restaurantId, b.tuAnioCerrado).then(() => true, () => false);
    return ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "No se pudo guardar" }, { status: 500 });
  }
  if (Array.isArray(b.vistos) && typeof b.restaurantId === "string" && b.restaurantId) {
    const vistos = await guardarVistosCuenta(u.id, b.restaurantId, b.vistos).catch(() => null);
    return vistos ? NextResponse.json({ ok: true, vistos }) : NextResponse.json({ error: "No se pudo guardar" }, { status: 500 });
  }
  if (!Array.isArray(b.direcciones)) return NextResponse.json({ error: "Faltan las direcciones" }, { status: 400 });
  // Solo se puede renombrar o borrar lo que ya está guardado: la ubicación (lat/lng) sale siempre de lo guardado.
  const guardadas = leerDirecciones(u.savedAddresses);
  const pedidas = leerDirecciones(b.direcciones);
  const next = pedidas.flatMap((p) => {
    const g = guardadas.find((x) => x.address === p.address);
    return g ? [{ ...g, label: p.label ?? null }] : [];
  }).slice(0, 8);
  await prisma.qRUser.update({ where: { id: u.id }, data: { savedAddresses: next as unknown as object } });
  return NextResponse.json({ ok: true, direcciones: next });
}
