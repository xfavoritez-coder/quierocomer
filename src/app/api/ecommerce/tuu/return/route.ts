import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { confirmTuuPayment } from "@/lib/payments/tuuConfirm";
import { parseStoreConfig, storeBasePath } from "@/lib/ecommerce/store-config";
import { fireMetaPurchase } from "@/lib/meta/capi";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Retorno del navegador desde TUU (x_url_complete / x_url_cancel). TUU redirige
 * con los mismos parámetros `x_` firmados que el callback, así que aquí también
 * confirmamos (respaldo por si el callback aún no llegó) y luego mandamos al
 * checkout con ?pago=exito | fallido | cancelado.
 */
async function handle(req: NextRequest) {
  const baseUrl = req.nextUrl.origin;
  const canceled = req.nextUrl.searchParams.get("cancel") === "1";

  // Parámetros x_ (GET redirect) o form (por si viniera POST).
  const params: Record<string, string> = {};
  req.nextUrl.searchParams.forEach((v, k) => { params[k] = v; });
  if (req.method === "POST") {
    const form = await req.formData().catch(() => null);
    if (form) for (const [k, v] of form.entries()) params[k] = typeof v === "string" ? v : "";
  }

  const reference = (params.x_reference || "").trim();
  if (!reference) return NextResponse.redirect(`${baseUrl}/?pago=error`, 303);

  const order = await prisma.onlineOrder.findUnique({
    where: { id: reference },
    select: { id: true, paymentStatus: true, restaurant: { select: { slug: true, ecommerceStoreConfig: true } } },
  });
  if (!order) return NextResponse.redirect(`${baseUrl}/?pago=error`, 303);

  // Si el redirect trae firma, confirmamos como respaldo del callback.
  let paid = order.paymentStatus === "paid";
  if (!paid && params.x_signature) {
    const res = await confirmTuuPayment(params).catch(() => ({ paid: false }));
    paid = !!res.paid;
  }

  const store = parseStoreConfig(order.restaurant.ecommerceStoreConfig);
  const base = storeBasePath({ host: req.nextUrl.host, slug: order.restaurant.slug, customDomain: store.customDomain, brandDomain: store.brandDomain });
  const checkout = `${baseUrl}${base}/checkout`;

  if (paid) {
    void fireMetaPurchase(order.id, req);
    return NextResponse.redirect(`${checkout}?pago=exito&order=${order.id}`, 303);
  }
  return NextResponse.redirect(`${checkout}?pago=${canceled ? "cancelado" : "fallido"}`, 303);
}

export async function GET(req: NextRequest) { return handle(req); }
export async function POST(req: NextRequest) { return handle(req); }
