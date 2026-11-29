// ═══════════════════════════════════════════════════════════
//  TUU (Haulmer) — Pago Online para el ecommerce.
//  Pasarela con página de pago alojada: creamos un "payment intent",
//  TUU devuelve la URL a la que redirigir al cliente, y nos notifica
//  el resultado por callback server-to-server (fuente de verdad).
//  Credenciales por restaurante desde ecommerceConfig.tuu.
//  Auth = firma HMAC-SHA256 con la llave secreta (SIEMPRE server-side).
//  Verificado contra el ambiente de integración (ver probe de integración).
// ═══════════════════════════════════════════════════════════
import crypto from "crypto";
import { parseEcommerceConfig } from "@/lib/ecommerce/config";
import { decryptSecret } from "@/lib/crypto/secret";

const TUU_SANDBOX = "https://frontend-api.payment.haulmer.dev/v1/payment";
const TUU_PROD = "https://core.payment.haulmer.com/api/v1/payment";

export interface TuuSettings {
  env: "sandbox" | "production";
  accountId: string;
  secretKey: string;
}

/** Lee las credenciales de TUU del restaurante (descifra la llave secreta). */
export function tuuSettingsFor(restaurant: { ecommerceConfig?: unknown } | null): TuuSettings {
  const t = parseEcommerceConfig(restaurant?.ecommerceConfig).tuu || {};
  return {
    env: t.env === "production" ? "production" : "sandbox",
    accountId: (t.accountId || "").trim(),
    secretKey: decryptSecret(t.secretKey),
  };
}

export function tuuConfigured(s: TuuSettings): boolean {
  return !!(s.accountId && s.secretKey);
}

/**
 * Firma TUU: HMAC-SHA256 sobre los campos cuyo nombre empieza con `x_`
 * (excluyendo `x_signature`), ordenados alfabéticamente (ASCII, case-sensitive),
 * concatenando clave+valor sin separadores, en hex minúscula y UTF-8.
 * Los valores se toman como string. Campos vacíos → solo la clave.
 */
export function tuuSign(fields: Record<string, string>, secret: string): string {
  const keys = Object.keys(fields)
    .filter((k) => k.startsWith("x_") && k !== "x_signature")
    .sort();
  const cadena = keys.map((k) => `${k}${fields[k] ?? ""}`).join("");
  return crypto.createHmac("sha256", secret).update(cadena, "utf8").digest("hex");
}

/** Verifica la firma de una notificación entrante (callback o retorno). */
export function tuuVerify(params: Record<string, string>, secret: string): boolean {
  const received = params.x_signature || "";
  if (!received) return false;
  const expected = tuuSign(params, secret);
  // Comparación en tiempo constante (ambos hex de 64 chars).
  if (received.length !== expected.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(received, "utf8"), Buffer.from(expected, "utf8"));
  } catch {
    return false;
  }
}

export interface TuuInitResult {
  ok: boolean;
  redirectUrl?: string;
  error?: string;
}

export interface TuuInitParams {
  amount: number;               // CLP entero
  reference: string;            // ID único del pedido (order.id) → clave de idempotencia
  description?: string;
  shopName: string;
  customer: { email: string; firstName: string; lastName: string; phone?: string };
  urlCallback: string;          // POST server-to-server (HTTPS)
  urlComplete: string;          // redirect del navegador al terminar (éxito o fallo)
  urlCancel: string;            // redirect del navegador al cancelar
}

/**
 * Crea el intento de pago en TUU. Con el header `X-REDIRECT: false` la API
 * responde 200 con la URL de la página de pago en el cuerpo (texto plano);
 * esa URL es la que devolvemos como `redirectUrl`.
 */
export async function tuuInit(p: TuuInitParams, settings: TuuSettings): Promise<TuuInitResult> {
  if (!tuuConfigured(settings)) return { ok: false, error: "TUU no configurado" };
  const amount = Math.round(p.amount);
  if (!(amount > 0)) return { ok: false, error: "Monto inválido" };

  // Campos para firmar (todos como string).
  const signFields: Record<string, string> = {
    x_account_id: settings.accountId,
    x_amount: String(amount),
    x_currency: "CLP",
    x_customer_email: p.customer.email.trim(),
    x_customer_first_name: p.customer.firstName.trim(),
    x_customer_last_name: p.customer.lastName.trim(),
    x_description: (p.description || "").trim(),
    x_reference: p.reference,
    x_shop_name: p.shopName.trim(),
    x_url_callback: p.urlCallback,
    x_url_cancel: p.urlCancel,
    x_url_complete: p.urlComplete,
  };
  if (p.customer.phone && p.customer.phone.trim()) signFields.x_customer_phone = p.customer.phone.trim();

  const signature = tuuSign(signFields, settings.secretKey);

  // Cuerpo JSON: x_amount como número (según la doc); el resto tal cual + la firma.
  const body: Record<string, unknown> = { ...signFields, x_amount: amount, x_signature: signature };
  const url = settings.env === "production" ? TUU_PROD : TUU_SANDBOX;

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-REDIRECT": "false" },
      body: JSON.stringify(body),
      redirect: "manual",
    });
    const text = (await res.text().catch(() => "")).trim();
    // X-REDIRECT:false → 200 con la URL en el cuerpo.
    if (res.ok && /^https?:\/\//i.test(text)) return { ok: true, redirectUrl: text };
    // Por si acaso devolviera 3xx con Location.
    const loc = res.headers.get("location");
    if (loc && /^https?:\/\//i.test(loc)) return { ok: true, redirectUrl: loc };
    return { ok: false, error: `TUU respondió ${res.status}: ${text.slice(0, 200) || "sin cuerpo"}` };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Error TUU" };
  }
}
