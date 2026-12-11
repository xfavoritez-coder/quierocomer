import { NextRequest, NextResponse, after } from "next/server";
import { esTipoActividad, guardarActividad, type FilaActividad } from "@/lib/ecommerce/actividadTienda";

export const runtime = "nodejs";

const ID_RE = /^[A-Za-z0-9_-]{6,64}$/;

/** POST /api/ecommerce/actividad — lote de acciones del cliente en la tienda (ver lib/ecommerce/actividadTienda.ts).
 *  Body: { restaurantId, guestId, eventos: [{ tipo, d?, t? }] }. La cuenta (qrUserId) sale de la cookie, no del body.
 *  Responde al tiro y guarda después (after), para no demorar nada. Llega también por sendBeacon al cerrar la pestaña. */
export async function POST(req: NextRequest) {
  let body: { restaurantId?: unknown; guestId?: unknown; eventos?: unknown };
  try { body = JSON.parse(await req.text()); } catch { return NextResponse.json({ ok: false }, { status: 400 }); }
  const restaurantId = typeof body?.restaurantId === "string" && ID_RE.test(body.restaurantId) ? body.restaurantId : null;
  const guestId = typeof body?.guestId === "string" && ID_RE.test(body.guestId) ? body.guestId : null;
  const qrCookie = req.cookies.get("qr_user_id")?.value || null;
  const qrUserId = qrCookie && ID_RE.test(qrCookie) ? qrCookie : null;
  if (!restaurantId || (!guestId && !qrUserId) || !Array.isArray(body.eventos)) return NextResponse.json({ ok: true });

  const ahora = Date.now();
  const filas: FilaActividad[] = [];
  for (const e of body.eventos.slice(0, 40) as { tipo?: unknown; d?: unknown; t?: unknown }[]) {
    if (!e || !esTipoActividad(e.tipo)) continue;
    // La hora del navegador sirve para el orden dentro del lote, pero nunca en el futuro ni más de 15 min atrás.
    const t = typeof e.t === "number" && Number.isFinite(e.t) ? Math.min(ahora, Math.max(ahora - 15 * 60_000, e.t)) : ahora;
    filas.push({ restaurantId, qrUserId, guestId, tipo: e.tipo, detalle: e.d ?? null, t: new Date(t) });
  }
  if (filas.length) after(() => guardarActividad(filas));
  return NextResponse.json({ ok: true });
}
