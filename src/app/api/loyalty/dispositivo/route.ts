import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { registrarDispositivo } from "@/lib/clienteUnico";

export const runtime = "nodejs";

/** POST /api/loyalty/dispositivo  Body: { memberId, authToken, guestId }
 *  Cliente único (dueño, dic 2026): al abrir su tarjeta de loyalty (/fidelidad/pase/[id]) se une este celular (cookie
 *  del menú) con el miembro, igual que al inscribirse. Así sus visitas a la carta aparecen en su ficha de Clientes,
 *  también para los que se inscribieron antes del 4 dic o desde otro navegador. Nunca falla hacia el cliente. */
export async function POST(req: NextRequest) {
  try {
    const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    if (typeof b.memberId !== "string" || typeof b.authToken !== "string") return NextResponse.json({ ok: false });
    const m = await prisma.loyaltyMember.findUnique({ where: { id: b.memberId }, select: { id: true, authToken: true, revoked: true, restaurantId: true, email: true, phone: true } });
    if (!m || m.revoked || !m.authToken || m.authToken !== b.authToken) return NextResponse.json({ ok: false });
    await registrarDispositivo({ restaurantId: m.restaurantId, guestId: b.guestId, canal: "loyalty", refId: m.id, email: m.email, telefono: m.phone });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false });
  }
}
