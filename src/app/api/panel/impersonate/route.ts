import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ponerSesionPanel, verificar } from "@/lib/sesion";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const COOKIE_MAX_AGE = 60 * 60 * 24 * 40; // 40 días (igual que el login)
const IS_PROD = process.env.NODE_ENV === "production";

// Entrar al panel como un miembro del equipo. Solo el DUEÑO del local puede hacerlo
// (panel_id = ownerId). Guarda la sesión del dueño en cookies panel_imp_* para poder
// volver, y pone la sesión del miembro (tm_<id>) para ver exactamente lo que ese usuario ve.
export async function POST(req: NextRequest) {
  const panelId = req.cookies.get("panel_id")?.value;
  if (!panelId || panelId === "demo" || panelId.startsWith("tm_")) {
    return NextResponse.json({ error: "Solo el dueño puede entrar como otro usuario" }, { status: 403 });
  }
  const body = await req.json().catch(() => null);
  const memberId = (body?.memberId || "").toString();
  if (!memberId) return NextResponse.json({ error: "Falta memberId" }, { status: 400 });

  const member = await prisma.teamMember.findUnique({
    where: { id: memberId },
    select: { id: true, name: true, role: true, status: true, restaurant: { select: { ownerId: true } } },
  });
  if (!member) return NextResponse.json({ error: "Usuario no encontrado" }, { status: 404 });
  if (member.restaurant.ownerId !== panelId) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  if (member.status !== "ACTIVE") return NextResponse.json({ error: "Ese usuario no tiene acceso activo" }, { status: 400 });

  const res = NextResponse.json({ ok: true, role: member.role });
  // Guarda la sesión actual del dueño (cookies ya firmadas y válidas) para poder volver.
  const httpBase = { path: "/", maxAge: COOKIE_MAX_AGE, sameSite: "lax" as const, secure: IS_PROD, httpOnly: true };
  const cur = (n: string) => req.cookies.get(n)?.value || "";
  res.cookies.set("panel_imp_token", cur("panel_token"), httpBase);
  res.cookies.set("panel_imp_id", cur("panel_id"), httpBase);
  res.cookies.set("panel_imp_role", cur("panel_role"), httpBase);
  res.cookies.set("panel_imp_demo", cur("panel_demo_slug"), httpBase);
  // Nombre visible para el banner (lo lee el cliente).
  res.cookies.set("panel_imp_as", member.name || "usuario", { path: "/", maxAge: COOKIE_MAX_AGE, sameSite: "lax", secure: IS_PROD, httpOnly: false });
  // Sesión del miembro (firmada).
  await ponerSesionPanel(res, { id: `tm_${member.id}`, role: member.role, maxAge: COOKIE_MAX_AGE, secure: IS_PROD });
  return res;
}

// Volver a mi cuenta (dueño): restaura la sesión guardada en panel_imp_*.
export async function DELETE(req: NextRequest) {
  const impToken = req.cookies.get("panel_imp_token")?.value;
  const impId = req.cookies.get("panel_imp_id")?.value;
  const impRole = req.cookies.get("panel_imp_role")?.value || "";
  const impDemo = req.cookies.get("panel_imp_demo")?.value || "";

  const borrarImp = (res: NextResponse) => {
    for (const n of ["panel_imp_token", "panel_imp_id", "panel_imp_role", "panel_imp_demo", "panel_imp_as"]) {
      res.cookies.set(n, "", { path: "/", maxAge: 0 });
    }
  };

  if (!impToken || !impId) {
    const res = NextResponse.json({ error: "No hay una cuenta a la cual volver" }, { status: 400 });
    borrarImp(res);
    return res;
  }

  // La sesión guardada debe seguir siendo válida (firma + no vencida). Si no, se cierra sesión.
  const ok = await verificar("panel", impToken, impId, impRole, impDemo);
  const res = NextResponse.json({ ok });
  const httpBase = { path: "/", maxAge: COOKIE_MAX_AGE, sameSite: "lax" as const, secure: IS_PROD, httpOnly: true };
  if (ok) {
    res.cookies.set("panel_token", impToken, httpBase);
    res.cookies.set("panel_id", impId, httpBase);
    res.cookies.set("panel_role", impRole, httpBase);
    if (impDemo) res.cookies.set("panel_demo_slug", impDemo, httpBase);
    else res.cookies.set("panel_demo_slug", "", { ...httpBase, maxAge: 0 });
  } else {
    for (const n of ["panel_token", "panel_id", "panel_role", "panel_demo_slug"]) {
      res.cookies.set(n, "", { path: "/", maxAge: 0 });
    }
  }
  borrarImp(res);
  return res;
}
