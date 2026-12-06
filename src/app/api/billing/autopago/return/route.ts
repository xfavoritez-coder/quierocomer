import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { flowPost } from "@/lib/billing/flow";
import { esTarjeta, marcaTarjeta } from "@/lib/billing/autopago";

/**
 * Flow vuelve aquí después de registrar la tarjeta (GET o POST con `token`).
 * Si quedó registrada, las sucursales del registro quedan con pago automático.
 */
async function procesar(req: NextRequest) {
  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || "https://quierocomer.com";
  const ir = (q: string) => NextResponse.redirect(`${baseUrl}/panel/suscripcion?autopago=${q}`, 303);
  const k = req.nextUrl.searchParams.get("k");
  let token = req.nextUrl.searchParams.get("token");
  if (!token && req.method === "POST") { try { token = ((await req.formData()).get("token") as string) || null; } catch {} }
  if (!k || !token) return ir("error");
  const pend = await prisma.panelActivity.findUnique({ where: { id: k } });
  if (!pend || pend.action !== "autopago_registro_pendiente") return ir("error");
  const d = pend.details as { customerId?: string; restaurantIds?: string[] };
  if (!d.customerId || !Array.isArray(d.restaurantIds)) return ir("error");

  // ¿Quedó registrada la tarjeta? Flow responde status "1" cuando sí.
  let ok = false;
  try {
    const st = await flowPost<{ status: string | number; customerId?: string }>("/customer/getRegisterStatus", { token });
    ok = String(st.status) === "1" && (!st.customerId || st.customerId === d.customerId);
  } catch (e: unknown) {
    console.error("[autopago/return] getRegisterStatus", e instanceof Error ? e.message : e);
  }
  if (!ok) return ir("error");

  const rs = await prisma.restaurant.findMany({ where: { id: { in: d.restaurantIds } }, select: { id: true, flowSubscriptionId: true } });
  for (const r of rs) {
    if (r.flowSubscriptionId && !esTarjeta(r.flowSubscriptionId)) continue; // suscripción antigua: se mantiene
    await prisma.restaurant.update({ where: { id: r.id }, data: { flowSubscriptionId: marcaTarjeta(d.customerId, r.id), flowCustomerId: d.customerId } });
    await prisma.panelActivity.create({ data: { restaurantId: r.id, action: "autopago_activado", details: { customerId: d.customerId } } });
  }
  return ir("ok");
}
export const GET = procesar;
export const POST = procesar;
