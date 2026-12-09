import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { assertOwnership } from "@/lib/ecommerce/panelAuth";
import { isSuperAdmin } from "@/lib/adminAuth";

export async function puede(req: NextRequest, restaurantId: string | null | undefined): Promise<boolean> {
  if (!restaurantId) return false;
  if (isSuperAdmin(req)) return true;
  return assertOwnership(req, restaurantId);
}

/** Correo de quien usa el panel (para «Enviarme una prueba»). */
export async function correoSesion(req: NextRequest): Promise<string | null> {
  const id = req.cookies.get("panel_id")?.value;
  if (!id || id === "demo") return null;
  try {
    if (id.startsWith("tm_")) return (await prisma.teamMember.findUnique({ where: { id: id.slice(3) }, select: { email: true } }))?.email || null;
    const e = (await prisma.restaurantOwner.findUnique({ where: { id }, select: { email: true } }))?.email || null;
    return e && e.includes("@") ? e : null;
  } catch { return null; }
}

export const limpiarCupon = (raw: unknown): { pct: number; dias: number } | null => {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const pct = Math.round(Number(o.pct)), dias = Math.round(Number(o.dias));
  if (!(pct >= 1 && pct <= 90)) return null;
  return { pct, dias: dias >= 1 && dias <= 60 ? dias : 7 };
};

export const texto = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\r/g, "").slice(0, max) : "");
