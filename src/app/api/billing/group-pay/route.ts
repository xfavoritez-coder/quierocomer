import { NextRequest, NextResponse } from "next/server";
import { bloquearDemoReq } from "@/lib/cuentaDemo";
import { prisma } from "@/lib/prisma";
import { flowPost, safeFlowEmail } from "@/lib/billing/flow";
import { calculateMonthlyTotal } from "@/lib/billing/subscription-helpers";
import { inscripciones } from "@/lib/billing/autopago";
import { type ItemSel, aplicarItems, prorrateoCambio, totalConItems, validarItems } from "@/lib/billing/grupo-items";
import { nombreItem, TRAMOS_MULTI } from "@/lib/precios/catalogo";
import { getPricing } from "@/lib/pricing";
import { comunaDe } from "@/lib/communeUtils";
import { desdeAlDia, minimoMulti, otrasAlDia, pctMultisucursal } from "@/lib/billing/multisucursal";

/**
 * Pago de varias sucursales juntas (Mi suscripción con «Todas las sucursales»).
 * Cada sucursal mantiene su propio plan y su propio período; aquí solo se junta el cobro
 * de la mensualidad en UN pago de Flow. Al confirmarse (./confirm), cada sucursal queda
 * al día por 30 días más y su pago aparece en su historial.
 *
 * GET  ?ids=a,b,c        → estado y monto mensual de cada sucursal + si el dueño la paga.
 * POST { restaurantIds, cambios? } → crea el pago en Flow y devuelve la URL. `cambios` = { [restaurantId]: itemIds }:
 *        el plan/módulos nuevos de esa sucursal; se cobra su mes con el plan nuevo y se aplica al confirmarse el pago.
 * PATCH { restaurantId, incluir } → recuerda si esta persona paga o no esa sucursal
 *        (p. ej. una sucursal que paga otro socio). Se guarda como actividad del panel.
 *
 * También se usa con UNA sucursal para «Pagar ahora» (pago pendiente, vencida, en prueba).
 */

const PREF = ["grupo_pago_incluir", "grupo_pago_excluir"];

async function dueno(req: NextRequest, ids: string[]) {
  const panelId = req.cookies.get("panel_id")?.value;
  if (!panelId) return null;
  const owner = await prisma.restaurantOwner.findUnique({
    where: { id: panelId },
    select: {
      id: true, email: true,
      restaurants: {
        where: { id: { in: ids } },
        select: { id: true, name: true, logoUrl: true, commune: true, address: true, ecommerceStoreConfig: true, subscriptionStatus: true, currentPeriodEnd: true, trialEndsAt: true, billingExempt: true, flowSubscriptionId: true, billingCustomPrice: true },
      },
    },
  });
  return owner;
}

const sucursal = (r: { name: string; commune: string | null; address?: string | null; ecommerceStoreConfig: unknown }) => {
  const cfg = r.ecommerceStoreConfig && typeof r.ecommerceStoreConfig === "object" ? (r.ecommerceStoreConfig as Record<string, unknown>) : {};
  const lugar = (typeof cfg.branchName === "string" && cfg.branchName.trim()) || comunaDe(r.commune, r.address) || "";
  return lugar ? `${r.name} · ${lugar}` : r.name;
};

const idsDe = (s: string | null | undefined) => (s || "").split(",").map((x) => x.trim()).filter(Boolean).slice(0, 50);

export async function GET(req: NextRequest) {
  const ids = idsDe(req.nextUrl.searchParams.get("ids"));
  if (!ids.length) return NextResponse.json({ error: "Faltan sucursales" }, { status: 400 });
  const owner = await dueno(req, ids);
  if (!owner) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const rs = owner.restaurants;
  const prefs = await prisma.panelActivity.findMany({
    where: { restaurantId: { in: rs.map((r) => r.id) }, action: { in: PREF }, details: { path: ["ownerId"], equals: owner.id } },
    select: { restaurantId: true, action: true }, orderBy: { createdAt: "desc" },
  });
  const ap = await inscripciones(rs.map((r) => r.id)); // pago automático por módulos
  const pref = new Map<string, string>();
  for (const p of prefs) if (!pref.has(p.restaurantId)) pref.set(p.restaurantId, p.action);
  await getPricing().catch(() => null); // nombres y tramos de /admin/planes
  // Un solo Promise.all para todas las sucursales (en vez de secuencial)
  // POS compartido (dic 2026): sus pedidos se preparan en el POS de otra sucursal de la lista. Solo se muestra.
  // POS compartido: el local que recibe sus pedidos puede ser de otra marca del mismo dueño (p. ej. Kojo Recoleta →
  // Horus Vegan) y no venir en esta lista: se busca aparte, solo entre los locales del mismo dueño.
  const fidDe = (r: { id: string; ecommerceStoreConfig: unknown }) => {
    const fid = (r.ecommerceStoreConfig as { fulfillmentRestaurantId?: string | null } | null)?.fulfillmentRestaurantId;
    return fid && fid !== r.id ? fid : null;
  };
  const faltan = [...new Set(rs.map(fidDe).filter((x): x is string => !!x && !rs.some((y) => y.id === x)))];
  const otros = faltan.length ? await prisma.restaurant.findMany({ where: { id: { in: faltan }, ownerId: owner.id }, select: { id: true, name: true, commune: true, address: true, ecommerceStoreConfig: true } }) : [];
  const posDe = (r: { id: string; ecommerceStoreConfig: unknown }) => {
    const fid = fidDe(r);
    const o = fid ? (rs.find((x) => x.id === fid) || otros.find((x) => x.id === fid)) : null;
    return o ? sucursal(o) : null;
  };
  const filas = await Promise.all(rs.map(async (r) => {
    const tot = await calculateMonthlyTotal(r.id);
    return {
      id: r.id, nombre: sucursal(r), marca: r.name, logo: ((r.ecommerceStoreConfig as { faviconUrl?: string | null } | null)?.faviconUrl || r.logoUrl || null), estado: r.billingExempt ? "EXEMPT" : r.subscriptionStatus,
      vence: (r.trialEndsAt && r.subscriptionStatus === "TRIALING" ? r.trialEndsAt : r.currentPeriodEnd)?.toISOString() || null,
      mensualNeto: tot.totalNet, mensual: tot.totalGross,
      plan: tot.items.map((i) => nombreItem(i.itemId, i.name)).filter(Boolean),
      itemIds: tot.items.map((i) => i.itemId),
      automatico: !!r.flowSubscriptionId || ap.has(r.id),
      precioEspecial: r.billingCustomPrice != null, // precio negociado: no lleva descuento multisucursal
      laPago: pref.get(r.id) !== "grupo_pago_excluir",
      posDe: posDe(r),
    };
  }));
  // Mismo orden en que llegaron los ids (el del menú).
  filas.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
  // Descuento multisucursal: también cuentan las sucursales al día que no se pagan ahora (aquí o fuera de esta lista).
  const ahora = new Date();
  // Solo cuentan las que pagan al menos el mínimo mensual (anti sucursales fantasma).
  const min = await minimoMulti();
  const netoDe = new Map(filas.map((f) => [f.id, f.mensualNeto]));
  const alDia = rs.filter((r) => !r.billingExempt && r.subscriptionStatus === "ACTIVE" && !!r.currentPeriodEnd && r.currentPeriodEnd > desdeAlDia(ahora) && (netoDe.get(r.id) ?? 0) >= min).map((r) => r.id);
  const fuera = await otrasAlDia(rs.map((r) => r.id)).catch(() => 0);
  return NextResponse.json({ sucursales: filas.map((f) => ({ ...f, alDia: alDia.includes(f.id) })), fuera, tramos: TRAMOS_MULTI, minimoMulti: min });
}

export async function PATCH(req: NextRequest) {
  const bloqDemo = await bloquearDemoReq(req);
  if (bloqDemo) return bloqDemo;
  const body = await req.json().catch(() => null) as { restaurantId?: string; incluir?: boolean } | null;
  if (!body?.restaurantId || typeof body.incluir !== "boolean") return NextResponse.json({ error: "Faltan parámetros" }, { status: 400 });
  const owner = await dueno(req, [body.restaurantId]);
  if (!owner?.restaurants[0]) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  await prisma.panelActivity.create({ data: { restaurantId: body.restaurantId, action: body.incluir ? PREF[0] : PREF[1], details: { ownerId: owner.id } } });
  return NextResponse.json({ ok: true });
}

export async function POST(req: NextRequest) {
  const bloqDemo = await bloquearDemoReq(req); // demo local: sin cobros reales
  if (bloqDemo) return bloqDemo;
  const body = await req.json().catch(() => null) as { restaurantIds?: string[]; cambios?: Record<string, unknown> } | null;
  const ids = Array.isArray(body?.restaurantIds) ? [...new Set(body!.restaurantIds.filter((x) => typeof x === "string"))].slice(0, 50) : [];
  if (!ids.length) return NextResponse.json({ error: "Elige al menos una sucursal" }, { status: 400 });
  const owner = await dueno(req, ids);
  if (!owner) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (owner.restaurants.length !== ids.length) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  // Cambios de plan por sucursal (opcional): se validan contra el catálogo y se cobran con el plan nuevo.
  const cambios = new Map<string, ItemSel[]>();
  for (const r of owner.restaurants) {
    const c = body?.cambios && typeof body.cambios === "object" ? body.cambios[r.id] : undefined;
    if (c === undefined) continue;
    const items = await validarItems(r.id, c);
    if (!items) return NextResponse.json({ error: "Hay un cambio de plan que no es válido. Recarga la página e intenta de nuevo." }, { status: 400 });
    cambios.set(r.id, items);
  }
  const lineas = (await Promise.all(owner.restaurants.map(async (r) => {
    const items = cambios.get(r.id);
    const tot = items ? await totalConItems(r.id, items) : await calculateMonthlyTotal(r.id);
    // Cambio de plan con el período vigente (dueño, dic 2026): solo la diferencia por los días que quedan de su
    // ciclo, como en Mi suscripción de una sucursal. Sin cambio, o vencida/en prueba: el mes completo como siempre.
    const prorr = items ? await prorrateoCambio(r, tot.totalNet) : null;
    return { r, items, tot, prorr };
  })))
    .filter((x) => !x.r.billingExempt && (x.prorr ? true : x.tot.totalGross > 0))
    .map((x) => ({
      id: x.r.id, nombre: sucursal(x.r), neto: x.prorr ? x.prorr.neto : x.tot.totalNet, bruto: x.prorr ? x.prorr.bruto : x.tot.totalGross, items: x.items,
      // La diferencia proporcional no lleva descuento multisucursal (igual que el cambio de plan de una sucursal).
      especial: x.r.billingCustomPrice != null || !!x.prorr, prorr: x.prorr,
    }));
  if (!lineas.length) return NextResponse.json({ error: "Estas sucursales no tienen nada que pagar. Elige un plan primero." }, { status: 400 });
  // Solo cambios con el período vigente y la diferencia es mínima (o baja): se aplican sin pago, como plan/pagar.
  if (lineas.every((l) => l.prorr && l.items) && lineas.reduce((s, l) => s + l.bruto, 0) < 350) {
    for (const l of lineas) await aplicarItems(l.id, l.items!);
    return NextResponse.json({ ok: true, guardado: true });
  }
  // Descuento multisucursal (dueño, dic 2026): las que van en ESTE pago + las otras del dueño que están al día
  // (se paguen juntas o no). Misma cuenta que muestra la pantalla.
  const { pct, n: nMulti } = await pctMultisucursal(lineas.map((l) => l.id), Object.fromEntries(lineas.map((l) => [l.id, l.neto])));
  const listaBruto = lineas.reduce((s, l) => s + l.bruto, 0);
  if (pct > 0) for (const l of lineas) if (!l.especial) { l.neto = Math.round(l.neto * (1 - pct / 100)); l.bruto = Math.round(l.bruto * (1 - pct / 100)); }
  const total = lineas.reduce((s, l) => s + l.bruto, 0);
  if (total < 350) return NextResponse.json({ error: "El monto es muy bajo para pagar online" }, { status: 400 });

  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || "https://quierocomer.com";
  const commerceOrder = `grp_${owner.id.slice(-6)}_${Date.now().toString(36)}`;
  try {
    const payment = await flowPost<{ url: string; token: string; flowOrder: number }>("/payment/create", {
      commerceOrder,
      subject: lineas.length === 1 ? `${lineas[0].nombre} — Mensualidad QuieroComer` : `QuieroComer — Mensualidad de ${lineas.length} sucursales`,
      amount: total,
      email: safeFlowEmail(owner.email),
      urlConfirmation: `${baseUrl}/api/billing/group-pay/confirm`,
      urlReturn: `${baseUrl}/api/billing/group-pay/return`,
    });
    await prisma.panelActivity.createMany({
      data: lineas.map((l) => ({
        restaurantId: l.id, action: "group_payment_pending",
        details: { token: payment.token, commerceOrder, amountNet: l.neto, amountGross: l.bruto, total, sucursales: lineas.length, ownerId: owner.id, ...(pct > 0 ? { dctoMultisucursal: pct, sucursalesMulti: nMulti, totalSinDescuento: listaBruto } : {}), ...(l.items ? { items: l.items } : {}), ...(l.prorr ? { prorrateo: true, quedan: l.prorr.quedan, hasta: l.prorr.hasta } : {}) },
      })),
    });
    return NextResponse.json({ ok: true, url: `${payment.url}?token=${payment.token}`, total });
  } catch (err: unknown) {
    console.error("[group-pay] Flow error:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "No pudimos crear el pago. Intenta de nuevo." }, { status: 500 });
  }
}
