import { NextRequest, NextResponse } from "next/server";
import { bloquearDemoReq } from "@/lib/cuentaDemo";
import { prisma } from "@/lib/prisma";
import { flowPost } from "@/lib/billing/flow";
import { esTarjeta } from "@/lib/billing/autopago";

/**
 * POST /api/billing/autopago { restaurantIds }
 * Activa el pago automático: registra la tarjeta del dueño en Flow y, al volver (./return),
 * deja marcadas esas sucursales para que el cron cobre cada mes su monto.
 * Funciona para una sucursal o para varias a la vez (una sola tarjeta).
 */
export async function POST(req: NextRequest) {
  const bloqDemo = await bloquearDemoReq(req);
  if (bloqDemo) return bloqDemo;
  const panelId = req.cookies.get("panel_id")?.value;
  if (!panelId) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const body = await req.json().catch(() => null) as { restaurantIds?: string[] } | null;
  const ids = Array.isArray(body?.restaurantIds) ? [...new Set(body!.restaurantIds.filter((x) => typeof x === "string"))].slice(0, 50) : [];
  if (!ids.length) return NextResponse.json({ error: "Faltan sucursales" }, { status: 400 });

  const owner = await prisma.restaurantOwner.findUnique({
    where: { id: panelId },
    select: { id: true, email: true, name: true, status: true, restaurants: { where: { id: { in: ids } }, select: { id: true, flowCustomerId: true, flowSubscriptionId: true } } },
  });
  if (!owner || owner.status !== "ACTIVE" || owner.restaurants.length !== ids.length) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  // Las que ya tienen una suscripción antigua de Flow (Gold/Premium) se cobran solas: no se tocan.
  const rs = owner.restaurants.filter((r) => !r.flowSubscriptionId || esTarjeta(r.flowSubscriptionId));
  if (!rs.length) return NextResponse.json({ error: "Estas sucursales ya tienen pago automático" }, { status: 400 });

  // Cliente de Flow: el que ya tenga una de las sucursales, o uno nuevo para el dueño.
  let customerId = rs.find((r) => r.flowCustomerId)?.flowCustomerId || null;
  if (!customerId) {
    for (const externalId of [`qc_owner_${owner.id}`, `qc_owner_${owner.id}_${Date.now().toString(36)}`]) {
      try {
        const c = await flowPost<{ customerId: string }>("/customer/create", { externalId, name: owner.name || owner.email.split("@")[0], email: owner.email });
        customerId = c.customerId; break;
      } catch (e: unknown) {
        if (!(e instanceof Error && e.message.includes("externalId"))) {
          console.error("[autopago] /customer/create", e instanceof Error ? e.message : e);
          return NextResponse.json({ error: "No pudimos conectar con Flow. Intenta de nuevo." }, { status: 500 });
        }
      }
    }
  }
  if (!customerId) return NextResponse.json({ error: "No pudimos conectar con Flow. Intenta de nuevo." }, { status: 500 });
  await prisma.restaurant.updateMany({ where: { id: { in: rs.map((r) => r.id) }, flowCustomerId: null }, data: { flowCustomerId: customerId } });

  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || "https://quierocomer.com";
  const pend = await prisma.panelActivity.create({
    data: { restaurantId: rs[0].id, action: "autopago_registro_pendiente", details: { customerId, ownerId: owner.id, restaurantIds: rs.map((r) => r.id) } },
  });
  try {
    const reg = await flowPost<{ url: string; token: string }>("/customer/register", {
      customerId, url_return: `${baseUrl}/api/billing/autopago/return?k=${pend.id}`,
    });
    return NextResponse.json({ ok: true, url: `${reg.url}?token=${reg.token}` });
  } catch (e: unknown) {
    console.error("[autopago] /customer/register", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "No pudimos abrir el registro de tarjeta. Intenta de nuevo." }, { status: 500 });
  }
}
