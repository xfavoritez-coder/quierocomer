import { NextRequest, NextResponse } from "next/server";
import { bloquearDemoReq } from "@/lib/cuentaDemo";
import { prisma } from "@/lib/prisma";
import { flowPost, safeFlowEmail } from "@/lib/billing/flow";
import { getRestaurantSubscriptions } from "@/lib/billing/subscription-helpers";
import { AP_OFF, inscripciones, tieneSuscripcionFlow } from "@/lib/billing/autopago";

/**
 * Pago automático para planes por módulos (ver src/lib/billing/autopago.ts).
 * No usa ni modifica /api/billing/subscribe, /unsubscribe ni los campos flow* del restaurante.
 *
 * GET    ?restaurantId=   → { estado: "antiguo" | "activo" | "inactivo", tarjeta, puede }
 * POST   { restaurantId } → registra la tarjeta en Flow y devuelve la URL de registro.
 * DELETE { restaurantId } → desactiva (no se cobra más; el plan sigue hasta su fecha).
 */

async function local(req: NextRequest, restaurantId: string | null | undefined) {
  const panelId = req.cookies.get("panel_id")?.value;
  if (!panelId || !restaurantId) return null;
  const owner = await prisma.restaurantOwner.findUnique({
    where: { id: panelId },
    select: {
      id: true, name: true, email: true, status: true,
      restaurants: { where: { id: restaurantId }, take: 1, select: { id: true, name: true, billingExempt: true, flowSubscriptionId: true, flowCustomerId: true } },
    },
  });
  const r = owner?.restaurants[0];
  return owner && r ? { owner, r } : null;
}

export async function GET(req: NextRequest) {
  const l = await local(req, req.nextUrl.searchParams.get("restaurantId"));
  if (!l) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (tieneSuscripcionFlow(l.r)) return NextResponse.json({ estado: "antiguo", tarjeta: null, puede: false });
  const ins = (await inscripciones([l.r.id])).get(l.r.id);
  const items = await getRestaurantSubscriptions(l.r.id);
  return NextResponse.json({ estado: ins ? "activo" : "inactivo", tarjeta: ins?.tarjeta || null, puede: !l.r.billingExempt && items.length > 0 });
}

export async function POST(req: NextRequest) {
  const bloqDemo = await bloquearDemoReq(req); // demo local: sin cobros reales
  if (bloqDemo) return bloqDemo;
  const body = await req.json().catch(() => null) as { restaurantId?: string } | null;
  const l = await local(req, body?.restaurantId);
  if (!l || l.owner.status !== "ACTIVE") return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const { owner, r } = l;
  if (tieneSuscripcionFlow(r)) return NextResponse.json({ error: "Este local ya tiene pago automático con el sistema anterior." }, { status: 400 });
  if (r.billingExempt) return NextResponse.json({ error: "Este local no paga suscripción." }, { status: 400 });
  if (!(await getRestaurantSubscriptions(r.id)).length) return NextResponse.json({ error: "Elige tu plan primero." }, { status: 400 });

  // Cliente de Flow propio de este sistema (externalId distinto al del sistema antiguo).
  // Si ya se creó antes, se reutiliza.
  const prev = await prisma.panelActivity.findFirst({ where: { restaurantId: r.id, action: "autopago_cliente" }, orderBy: { createdAt: "desc" } });
  let customerId = (prev?.details as { customerId?: string } | null)?.customerId || null;
  if (!customerId) {
    const nombre = owner.name || owner.email.split("@")[0];
    for (const externalId of [`${r.id}_ap`, `${r.id}_ap_${Date.now().toString(36)}`]) {
      try {
        customerId = (await flowPost<{ customerId: string }>("/customer/create", { externalId, name: nombre, email: safeFlowEmail(owner.email) })).customerId;
        break;
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : String(e);
        if (!msg.includes("externalId")) { console.error("[autopago] customer/create:", msg); break; }
      }
    }
    if (!customerId) return NextResponse.json({ error: "No pudimos preparar el registro de tarjeta. Intenta de nuevo." }, { status: 500 });
    await prisma.panelActivity.create({ data: { restaurantId: r.id, ownerId: owner.id, action: "autopago_cliente", details: { customerId } } });
  }

  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || "https://quierocomer.com";
  try {
    const reg = await flowPost<{ url: string; token: string }>("/customer/register", {
      customerId,
      url_return: `${baseUrl}/api/billing/autopago/return?rid=${encodeURIComponent(r.id)}&cid=${encodeURIComponent(customerId)}`,
    });
    return NextResponse.json({ url: `${reg.url}?token=${reg.token}` });
  } catch (e: unknown) {
    console.error("[autopago] customer/register:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "No pudimos abrir el registro de tarjeta. Intenta de nuevo." }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const bloqDemo = await bloquearDemoReq(req);
  if (bloqDemo) return bloqDemo;
  const body = await req.json().catch(() => null) as { restaurantId?: string } | null;
  const l = await local(req, body?.restaurantId);
  if (!l) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  await prisma.panelActivity.create({ data: { restaurantId: l.r.id, ownerId: l.owner.id, action: AP_OFF, details: {} } });
  return NextResponse.json({ ok: true });
}
