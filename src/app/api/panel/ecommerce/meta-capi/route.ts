import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { assertOwnership } from "@/lib/ecommerce/panelAuth";
import { bloquearDemoReq } from "@/lib/cuentaDemo";
import { parseEcommerceConfig } from "@/lib/ecommerce/config";
import { parseStoreConfig } from "@/lib/ecommerce/store-config";
import { decryptEcommerceSecrets } from "@/lib/ecommerce/configSecrets";
import { encryptSecret } from "@/lib/crypto/secret";
import { pixelConMarca } from "@/lib/meta/pixelMarca";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Token de la API de conversiones de Meta (CAPI), dic 2026. Se guarda CIFRADO en ecommerceConfig.meta.capiToken
// y nunca vuelve al navegador. Con él, cada compra llega a Meta desde el servidor (lib/meta/capi.ts), aunque el
// navegador bloquee el Pixel. Si la sucursal no lo tiene, usa el de otra sucursal de su marca.
// GET ?restaurantId=X → { pixel, propio, deMarca }   ·   PUT { restaurantId, token } (token vacío = quitar)

const GRAPH = process.env.META_GRAPH_VERSION || "v21.0";

async function tokenDeMarca(restaurantId: string): Promise<boolean> {
  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { brandSlug: true } });
  if (!r?.brandSlug) return false;
  const hs = await prisma.restaurant.findMany({ where: { brandSlug: r.brandSlug, id: { not: restaurantId } }, select: { ecommerceConfig: true } });
  return hs.some((h) => !!decryptEcommerceSecrets(parseEcommerceConfig(h.ecommerceConfig)).meta?.capiToken);
}

export async function GET(req: NextRequest) {
  const restaurantId = req.nextUrl.searchParams.get("restaurantId") || "";
  if (!restaurantId || !(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { ecommerceConfig: true, ecommerceStoreConfig: true } });
  if (!r) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
  const propio = !!decryptEcommerceSecrets(parseEcommerceConfig(r.ecommerceConfig)).meta?.capiToken;
  const pixel = await pixelConMarca(restaurantId, parseStoreConfig(r.ecommerceStoreConfig).metaPixelId);
  return NextResponse.json({ pixel, propio, deMarca: !propio && (await tokenDeMarca(restaurantId)) });
}

export async function PUT(req: NextRequest) {
  const bloq = await bloquearDemoReq(req);
  if (bloq) return bloq;
  let body: { restaurantId?: string; token?: string };
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Body inválido" }, { status: 400 }); }
  const restaurantId = body.restaurantId || "";
  if (!restaurantId || !(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const token = (body.token || "").trim();
  if (token.length > 600 || /\s/.test(token)) return NextResponse.json({ error: "El token no tiene el formato correcto. Cópialo completo, sin espacios." }, { status: 400 });

  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { ecommerceConfig: true, ecommerceStoreConfig: true } });
  if (!r) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
  const pixel = await pixelConMarca(restaurantId, parseStoreConfig(r.ecommerceStoreConfig).metaPixelId);

  // Validación con Meta: se manda un evento de prueba vacío (validate_only) al Pixel. Si el token no sirve para
  // ese Pixel, Meta lo rechaza y no se guarda.
  if (token) {
    if (!pixel) return NextResponse.json({ error: "Primero guarda el ID de tu Pixel de Meta." }, { status: 400 });
    try {
      const res = await fetch(`https://graph.facebook.com/${GRAPH}/${pixel}/events`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ access_token: token, validate_only: true, data: [{ event_name: "PageView", event_time: Math.floor(Date.now() / 1000), action_source: "website", user_data: { client_user_agent: "QuieroComer" } }] }),
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => null) as { error?: { message?: string } } | null;
        return NextResponse.json({ error: `Meta rechazó el token para el Pixel ${pixel}. Revisa que lo hayas generado en ese mismo Pixel.${j?.error?.message ? ` (${j.error.message.slice(0, 160)})` : ""}` }, { status: 400 });
      }
    } catch {
      return NextResponse.json({ error: "No pudimos comprobar el token con Meta. Intenta de nuevo en un momento." }, { status: 502 });
    }
  }

  // Solo se toca meta.capiToken (cifrado); el resto de la configuración y sus secretos quedan tal cual.
  const cfg = parseEcommerceConfig(r.ecommerceConfig);
  const meta = { ...(cfg.meta || {}) };
  if (token) meta.capiToken = encryptSecret(token); else delete meta.capiToken;
  const nuevo = { ...cfg, meta };
  await prisma.restaurant.update({ where: { id: restaurantId }, data: { ecommerceConfig: nuevo as object } });
  return NextResponse.json({ ok: true, propio: !!token });
}
