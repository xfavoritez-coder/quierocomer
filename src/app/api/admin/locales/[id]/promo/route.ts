import { NextRequest, NextResponse } from "next/server";
import { checkAdminAuth, getAdminId, isSuperAdmin } from "@/lib/adminAuth";
import { getPromo, guardarPromo } from "@/lib/billing/promo";

/**
 * /api/admin/locales/[id]/promo — descuento especial con nombre del local (solo superadmin).
 * GET → { promo: { nombre, monto } | null }
 * PUT → body { nombre, pct } (% sobre lo que elija) o { nombre, monto } (neto mensual en CLP). DELETE → lo quita.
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
  return NextResponse.json({ promo: await getPromo(id) });
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await guardia(req); if (g) return g;
  const { id } = await params;
  const b = (await req.json().catch(() => ({}))) as { nombre?: unknown; monto?: unknown; pct?: unknown };
  const nombre = typeof b.nombre === "string" ? b.nombre.trim().slice(0, 60) : "";
  const pct = Math.round(Number(b.pct) * 10) / 10;
  const monto = Math.round(Number(b.monto));
  if (!nombre) return NextResponse.json({ error: "Ponle un nombre al descuento" }, { status: 400 });
  const conPct = Number.isFinite(pct) && pct > 0;
  if (conPct && pct > 90) return NextResponse.json({ error: "Porcentaje inválido" }, { status: 400 });
  if (!conPct && (!Number.isFinite(monto) || monto <= 0 || monto > 1_000_000)) return NextResponse.json({ error: "Monto inválido" }, { status: 400 });
  const promo = conPct ? { nombre, monto: 0, pct } : { nombre, monto };
  try {
    await guardarPromo(id, promo, getAdminId(req));
    return NextResponse.json({ ok: true, promo });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "No se pudo guardar" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await guardia(req); if (g) return g;
  const { id } = await params;
  await guardarPromo(id, null, getAdminId(req));
  return NextResponse.json({ ok: true });
}
