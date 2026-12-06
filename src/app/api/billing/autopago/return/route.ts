import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { flowPost } from "@/lib/billing/flow";
import { AP_ON } from "@/lib/billing/autopago";

/**
 * Flow vuelve aquí cuando la persona termina de registrar su tarjeta (pago automático por módulos).
 * Solo deja inscrito el local: NO cobra ahora. El cobro lo hace /api/cron/autopago antes de cada vencimiento.
 * No toca ningún campo flow* del restaurante.
 */
async function volver(req: NextRequest) {
  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || "https://quierocomer.com";
  const ir = (q: string) => Response.redirect(`${baseUrl}/panel/suscripcion?${q}`, 303);
  const sp = req.nextUrl.searchParams;
  let token = sp.get("token");
  if (!token && req.method === "POST") {
    try { token = ((await req.formData()).get("token") as string) || null; } catch {}
  }
  const rid = sp.get("rid");
  const cid = sp.get("cid");
  if (!token || !rid || !cid) return ir("autopago=error");

  // El customerId tiene que ser el que este sistema creó para este local.
  const cliente = await prisma.panelActivity.findFirst({
    where: { restaurantId: rid, action: "autopago_cliente", details: { path: ["customerId"], equals: cid } },
  });
  if (!cliente) return ir("autopago=error");

  try {
    const c = await flowPost<{ customerId: string; status: number | string; creditCardType?: string; last4CardDigits?: string }>("/customer/getByRegisterToken", { token });
    const registrada = String(c.status) === "1" || !!c.last4CardDigits;
    if (c.customerId !== cid || !registrada) return ir("autopago=error");
    const tarjeta = c.last4CardDigits ? `${c.creditCardType || "Tarjeta"} ···· ${c.last4CardDigits}` : null;
    await prisma.panelActivity.create({ data: { restaurantId: rid, ownerId: cliente.ownerId, action: AP_ON, details: { customerId: cid, tarjeta } } });
    return ir("autopago=ok");
  } catch (e: unknown) {
    console.error("[autopago/return]", e instanceof Error ? e.message : e);
    return ir("autopago=error");
  }
}

export async function GET(req: NextRequest) { return volver(req); }
export async function POST(req: NextRequest) { return volver(req); }
