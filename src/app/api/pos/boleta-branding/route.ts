// ═══════════════════════════════════════════════════════════
//  Branding de las boletas SharkPOS por local (logo + mensaje).
//  El logo se configura UNA vez por RUT en SharkPOS (PUT /dte/branding/) y aparece
//  en el PDF térmico que imprimimos, en la boleta online del cliente, en los
//  documentos ya emitidos al re-descargarlos, y en facturas/NC carta.
//  Usa la api_key del local (cifrada). Lo gestiona el dueño desde Config del POS.
// ═══════════════════════════════════════════════════════════
import { NextRequest, NextResponse } from "next/server";
import sharp from "sharp";
import { prisma } from "@/lib/prisma";
import { isSuperAdmin } from "@/lib/adminAuth";
import { teamMemberCanAccess, demoPuede } from "@/lib/ecommerce/panelAuth";
import { bloquearDemoReq } from "@/lib/cuentaDemo";
import { getBranding, putBranding, deleteBranding } from "@/lib/sharkpos/client";
import { restaurantSharkposCred } from "@/lib/sharkpos/emit-sale";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function assertOwnership(req: NextRequest, restaurantId: string): Promise<boolean> {
  if (isSuperAdmin(req)) return true;
  const panelId = req.cookies.get("panel_id")?.value;
  if (!panelId) return false;
  if (panelId === "demo") return demoPuede(req, restaurantId);
  if (panelId.startsWith("tm_")) return teamMemberCanAccess(panelId.slice(3), restaurantId);
  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { ownerId: true } });
  return r?.ownerId === panelId;
}

// Normaliza cualquier imagen a un PNG apto para boleta térmica (≤ ~1 MB, 600px de
// ancho = 80mm). Devuelve base64 SIN el prefijo data:.
async function normalizeLogo(input: Buffer): Promise<string> {
  let out = await sharp(input).resize({ width: 600, withoutEnlargement: true }).png({ compressionLevel: 9 }).toBuffer();
  // Si quedara sobre 1 MB (logos enormes), bajar a 400px y luego a JPEG.
  if (out.length > 1_000_000) {
    out = await sharp(input).resize({ width: 400, withoutEnlargement: true }).png({ compressionLevel: 9 }).toBuffer();
  }
  if (out.length > 1_000_000) {
    out = await sharp(input).resize({ width: 500, withoutEnlargement: true }).flatten({ background: "#ffffff" }).jpeg({ quality: 82 }).toBuffer();
  }
  return out.toString("base64");
}

type OrderRestaurant = {
  sharkposEnabled: boolean | null;
  toteatWebhookSecret: string | null;
  sharkposApiKey: string | null;
  sharkposTenantEnv: string | null;
  logoUrl: string | null;
};

async function loadRestaurant(restaurantId: string): Promise<OrderRestaurant | null> {
  return prisma.restaurant.findUnique({
    where: { id: restaurantId },
    select: { sharkposEnabled: true, toteatWebhookSecret: true, sharkposApiKey: true, sharkposTenantEnv: true, logoUrl: true },
  });
}

function emiteBoletas(r: OrderRestaurant): boolean {
  return !!r.sharkposEnabled && !r.toteatWebhookSecret && !!r.sharkposApiKey;
}

// GET ?restaurantId= → estado del branding (logo puesto?, mensaje, logo del local).
export async function GET(req: NextRequest) {
  const restaurantId = req.nextUrl.searchParams.get("restaurantId") || "";
  if (!restaurantId) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });
  if (!(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const r = await loadRestaurant(restaurantId);
  if (!r) return NextResponse.json({ error: "Local no encontrado" }, { status: 404 });
  if (!emiteBoletas(r)) return NextResponse.json({ enabled: false, restaurantLogoUrl: r.logoUrl || null });

  const cred = restaurantSharkposCred(r);
  const branding = await getBranding(cred).catch(() => null);
  return NextResponse.json({
    enabled: true,
    restaurantLogoUrl: r.logoUrl || null,
    hasLogo: !!(branding?.logo),
    message: typeof branding?.message === "string" ? branding.message : "",
    headerLines: typeof branding?.header_lines === "string" ? branding.header_lines : "",
  });
}

// POST { restaurantId, useExistingLogo?, logoBase64?, removeLogo?, message? }
export async function POST(req: NextRequest) {
  const blocked = await bloquearDemoReq(req);
  if (blocked) return blocked;

  const body = await req.json().catch(() => ({}));
  const restaurantId = String(body?.restaurantId || "");
  if (!restaurantId) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });
  if (!(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const r = await loadRestaurant(restaurantId);
  if (!r) return NextResponse.json({ error: "Local no encontrado" }, { status: 404 });
  if (!emiteBoletas(r)) return NextResponse.json({ error: "Este local no emite boletas por SharkPOS." }, { status: 400 });

  const cred = restaurantSharkposCred(r);
  const update: Record<string, unknown> = {};

  // Logo: quitar, usar el del local, o una imagen subida.
  if (body?.removeLogo === true) {
    update.logo = null;
  } else if (body?.useExistingLogo === true) {
    if (!r.logoUrl) return NextResponse.json({ error: "El local no tiene logo configurado." }, { status: 400 });
    try {
      const res = await fetch(r.logoUrl, { signal: AbortSignal.timeout(15_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      update.logo = await normalizeLogo(Buffer.from(await res.arrayBuffer()));
    } catch (e) {
      return NextResponse.json({ error: `No se pudo leer el logo del local: ${(e as Error).message}` }, { status: 502 });
    }
  } else if (typeof body?.logoBase64 === "string" && body.logoBase64.length > 0) {
    try {
      const raw = body.logoBase64.replace(/^data:image\/[a-z0-9.+-]+;base64,/i, "");
      update.logo = await normalizeLogo(Buffer.from(raw, "base64"));
    } catch (e) {
      return NextResponse.json({ error: `Imagen inválida: ${(e as Error).message}` }, { status: 400 });
    }
  }

  // Mensaje bajo el total (opcional). "" lo quita.
  if (typeof body?.message === "string") {
    update.message = body.message.slice(0, 200);
  }

  if (Object.keys(update).length === 0) {
    return NextResponse.json({ error: "Nada que actualizar." }, { status: 400 });
  }

  const result = await putBranding(update, cred);
  if (!result.ok) {
    return NextResponse.json({ error: "SharkPOS rechazó el branding.", status: result.status, raw: result.data }, { status: 502 });
  }
  return NextResponse.json({ ok: true, hasLogo: update.logo === null ? false : update.logo !== undefined ? true : undefined });
}

// DELETE ?restaurantId= → quita todo el branding del RUT.
export async function DELETE(req: NextRequest) {
  const blocked = await bloquearDemoReq(req);
  if (blocked) return blocked;
  const restaurantId = req.nextUrl.searchParams.get("restaurantId") || "";
  if (!restaurantId) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });
  if (!(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const r = await loadRestaurant(restaurantId);
  if (!r) return NextResponse.json({ error: "Local no encontrado" }, { status: 404 });
  if (!emiteBoletas(r)) return NextResponse.json({ error: "Este local no emite boletas por SharkPOS." }, { status: 400 });

  const ok = await deleteBranding(restaurantSharkposCred(r));
  return NextResponse.json({ ok });
}
