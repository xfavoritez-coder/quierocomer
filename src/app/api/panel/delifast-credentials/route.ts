import { NextRequest, NextResponse } from "next/server";
import { bloquearDemo } from "@/lib/cuentaDemo";
import { prisma } from "@/lib/prisma";
import { teamMemberCanAccess } from "@/lib/ecommerce/panelAuth";
import { parseEcommerceConfig } from "@/lib/ecommerce/config";
import { encryptSecret } from "@/lib/crypto/secret";
import { sesionPanel } from "@/lib/sesionServidor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Credenciales del panel de Delifast, editables POR EL LOCAL desde el panel
 * (Configuración general). Permite que, si Delifast les cambia la contraseña,
 * el local la actualice sin depender del superadmin.
 *
 * Solo se puede ACTUALIZAR un Delifast ya habilitado (el alta — con el mapeo de
 * `localId` — la hace el superadmin en /admin/locales). El guardado es quirúrgico:
 * cifra SOLO la contraseña nueva y conserva el resto de `ecommerceConfig` tal cual
 * (los demás secretos ya están cifrados en reposo; no se re-cifran).
 */
async function verifyAccess(req: NextRequest, restaurantId: string): Promise<boolean> {
  const panelId = sesionPanel(req)?.id;
  if (!panelId) return false;
  if (panelId.startsWith("tm_")) return teamMemberCanAccess(panelId.slice(3), restaurantId);
  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { ownerId: true } });
  return r?.ownerId === panelId;
}

// GET /api/panel/delifast-credentials?restaurantId=X → estado para la UI.
export async function GET(req: NextRequest) {
  const restaurantId = (req.nextUrl.searchParams.get("restaurantId") || "").trim();
  if (!restaurantId) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });
  if (!(await verifyAccess(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { ecommerceConfig: true } });
  const df = parseEcommerceConfig(r?.ecommerceConfig).delifast;
  // No devolvemos la contraseña (está cifrada y no hace falta mostrarla); solo si existe.
  return NextResponse.json({
    enabled: df?.enabled === true,
    email: df?.email || "",
    plataforma: df?.plataforma || "",
    hasPassword: !!df?.password,
    authError: !!df?.authErrorAt, // el worker detectó que la clave no funciona
  });
}

// PUT /api/panel/delifast-credentials → actualiza email/plataforma/contraseña.
export async function PUT(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const restaurantId = String(body.restaurantId || "").trim();
  if (!restaurantId) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });
  if (!(await verifyAccess(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const bloqDemo = await bloquearDemo(req, [restaurantId]);
  if (bloqDemo) return bloqDemo;
  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { ecommerceConfig: true } });
  const cfg = parseEcommerceConfig(r?.ecommerceConfig);
  if (!cfg.delifast?.enabled) {
    return NextResponse.json({ error: "Delifast no está habilitado para este local. Contacta al administrador para activarlo." }, { status: 400 });
  }

  const email = body.email != null ? String(body.email).trim() : undefined;
  const plataforma = body.plataforma != null ? String(body.plataforma).trim() : undefined;
  const password = body.password != null ? String(body.password) : undefined; // sin trim: puede tener espacios/símbolos a propósito

  // Merge quirúrgico: solo tocamos delifast; el resto de ecommerceConfig queda igual
  // (sus secretos ya están cifrados en reposo — NO se vuelven a cifrar).
  const delifast = { ...cfg.delifast };
  if (email !== undefined) delifast.email = email || undefined;
  if (plataforma !== undefined) delifast.plataforma = plataforma || undefined;
  // La contraseña solo se cambia si viene un valor no vacío (no borra la existente).
  if (password !== undefined && password.length > 0) delifast.password = encryptSecret(password);
  // Guardar = están arreglando la credencial → limpiar la bandera de error de login.
  // Si sigue mal, el worker la vuelve a marcar en la próxima pasada.
  delifast.authErrorAt = null;

  const nextConfig = { ...(cfg as Record<string, unknown>), delifast };
  await prisma.restaurant.update({ where: { id: restaurantId }, data: { ecommerceConfig: nextConfig as object } });

  return NextResponse.json({ ok: true });
}
