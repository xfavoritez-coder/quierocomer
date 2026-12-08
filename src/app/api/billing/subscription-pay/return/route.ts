import { NextRequest } from "next/server";
import { registrarRetorno } from "@/lib/billing/confirmarPlan";

/**
 * GET|POST /api/billing/subscription-pay/return
 * Flow redirects here after the user completes payment.
 * The confirm webhook handles the actual activation. Para los pagos de plan (/api/billing/plan/pagar) además se
 * confirma aquí mismo (dic 2026): si el aviso de Flow falla, el pago igual queda registrado al volver el cliente.
 * Si Flow aún no lo confirma: ?pago=pendiente (aviso «lo estamos procesando», se actualiza solo). Rechazado: ?pago=error.
 */
async function tokenDe(req: NextRequest): Promise<string | null> {
  const q = req.nextUrl.searchParams.get("token");
  if (q) return q;
  if (req.method !== "POST") return null;
  try { const f = await req.formData(); const t = f.get("token"); return typeof t === "string" ? t : null; } catch { return null; }
}

async function volver(req: NextRequest) {
  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || "https://quierocomer.com";
  const token = await tokenDe(req);
  if (token) {
    try {
      const r = await registrarRetorno(token);
      if (r === "pendiente") return Response.redirect(`${baseUrl}/panel/suscripcion?pago=pendiente`, 303);
      if (r === "error") return Response.redirect(`${baseUrl}/panel/suscripcion?pago=error`, 303);
    } catch (e) {
      console.error("[subscription-pay/return] confirmar", e);
    }
  }
  return Response.redirect(`${baseUrl}/panel/suscripcion?upgraded=ok`, 303);
}

export async function GET(req: NextRequest) {
  return volver(req);
}

export async function POST(req: NextRequest) {
  return volver(req);
}
