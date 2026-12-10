import { NextRequest, NextResponse } from "next/server";
import { checkAdminAuth, getAdminId, isSuperAdmin } from "@/lib/adminAuth";
import { prisma } from "@/lib/prisma";
import { bonosDe, ponerBono, quitarBono } from "@/lib/billing/bonos";

/**
 * /api/admin/locales/[id]/bonos — planes o módulos bonificados por QuieroComer (solo superadmin).
 * GET    → { bonos: [{ itemId, hasta, nota }] } (solo vigentes)
 * PUT    → body { itemId, hasta?: "YYYY-MM-DD" | null, nota? } — bonifica (hasta = último día bonificado, hora Chile).
 * DELETE → ?itemId=… — vuelve a cobrarse desde el próximo cobro.
 */
async function guardia(req: NextRequest) {
  const authErr = checkAdminAuth(req);
  if (authErr) return authErr;
  if (!isSuperAdmin(req)) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  return null;
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await guardia(req); if (g) return g;
  const { id } = await params;
  return NextResponse.json({ bonos: await bonosDe(id) });
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await guardia(req); if (g) return g;
  const { id } = await params;
  const b = (await req.json().catch(() => ({}))) as { itemId?: unknown; hasta?: unknown; nota?: unknown };
  const itemId = typeof b.itemId === "string" ? b.itemId.trim() : "";
  if (!itemId) return NextResponse.json({ error: "Falta el plan o módulo" }, { status: 400 });
  let hasta: Date | null = null;
  if (typeof b.hasta === "string" && b.hasta) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(b.hasta)) return NextResponse.json({ error: "Fecha inválida" }, { status: 400 });
    // Incluye todo ese día en Chile: vence a las 00:00 del día siguiente (hora de Santiago, ~03:00/04:00 UTC).
    const [y, m, d] = b.hasta.split("-").map(Number);
    hasta = new Date(Date.UTC(y, m - 1, d + 1, 4, 0, 0));
    if (hasta.getTime() <= Date.now()) return NextResponse.json({ error: "La fecha debe ser futura" }, { status: 400 });
  }
  const sub = await prisma.billingSubscription.findFirst({ where: { restaurantId: id, itemId, status: { in: ["ACTIVE", "TRIALING"] } }, select: { id: true } });
  if (!sub) return NextResponse.json({ error: "Ese plan o módulo no está activo en el local" }, { status: 400 });
  const nota = typeof b.nota === "string" && b.nota.trim() ? b.nota.trim().slice(0, 120) : null;
  try {
    await ponerBono(id, itemId, hasta, nota);
    await prisma.panelActivity.create({ data: { restaurantId: id, action: "bono_item", details: { itemId, hasta: hasta?.toISOString() ?? null, nota, adminId: getAdminId(req) ?? null } } }).catch(() => {});
    return NextResponse.json({ ok: true, bonos: await bonosDe(id) });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "No se pudo guardar" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await guardia(req); if (g) return g;
  const { id } = await params;
  const itemId = req.nextUrl.searchParams.get("itemId") || "";
  if (!itemId) return NextResponse.json({ error: "Falta el plan o módulo" }, { status: 400 });
  await quitarBono(id, itemId);
  await prisma.panelActivity.create({ data: { restaurantId: id, action: "bono_item_quitado", details: { itemId, adminId: getAdminId(req) ?? null } } }).catch(() => {});
  return NextResponse.json({ ok: true, bonos: await bonosDe(id) });
}
