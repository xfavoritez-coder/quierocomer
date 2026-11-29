import { NextRequest, NextResponse } from "next/server";
import { confirmTuuPayment } from "@/lib/payments/tuuConfirm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Callback server-to-server de TUU (x_url_callback). TUU envía los parámetros
 * `x_` por POST (application/x-www-form-urlencoded). Es la FUENTE DE VERDAD del
 * pago. Verificamos la firma, marcamos el pedido pagado y respondemos 200.
 *
 * TUU reintenta (hasta 10 veces, backoff) ante respuestas 4xx/5xx. Por eso:
 *  - resultado procesado (ok o rechazo definitivo) → 200 para detener reintentos.
 *  - error inesperado del servidor (p. ej. BD caída) → 500 para que reintente.
 */
export async function POST(req: NextRequest) {
  try {
    const form = await req.formData().catch(() => null);
    const params: Record<string, string> = {};
    if (form) for (const [k, v] of form.entries()) params[k] = typeof v === "string" ? v : "";
    // Fallback: algunos entornos podrían mandar query params.
    req.nextUrl.searchParams.forEach((v, k) => { if (!(k in params)) params[k] = v; });

    const res = await confirmTuuPayment(params);
    if (!res.ok) console.warn("[ecommerce/tuu/callback] no procesado:", res.error, "ref:", params.x_reference);
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[ecommerce/tuu/callback]", e);
    // 500 → TUU reintenta (puede ser un fallo transitorio).
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
