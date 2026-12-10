import { NextRequest } from "next/server";
import { retornoGrupo } from "@/lib/billing/confirmarGrupo";

/** Flow vuelve aquí después del pago conjunto. Se confirma aquí mismo (si el aviso de Flow falla, el pago igual
 *  queda registrado) y solo se muestra «¡Pago recibido!» si de verdad quedó confirmado. */
async function tokenDe(req: NextRequest): Promise<string | null> {
  const q = req.nextUrl.searchParams.get("token");
  if (q) return q;
  if (req.method !== "POST") return null;
  try { const f = await req.formData(); const t = f.get("token"); return typeof t === "string" ? t : null; } catch { return null; }
}

async function volver(req: NextRequest) {
  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || "https://quierocomer.com";
  const token = await tokenDe(req);
  const r = token ? await retornoGrupo(token) : "pendiente";
  return Response.redirect(`${baseUrl}/panel/suscripcion?pago=${r}${r === "pendiente" && token ? `&t=${encodeURIComponent(token)}` : ""}`, 303);
}

export async function GET(req: NextRequest) { return volver(req); }
export async function POST(req: NextRequest) { return volver(req); }
