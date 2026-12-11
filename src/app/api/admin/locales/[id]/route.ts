import { NextRequest, NextResponse } from "next/server";
import { esLocalDemo, respuestaDemo } from "@/lib/cuentaDemo";
import { revalidateTag, revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { checkAdminAuth, assertOwnsRestaurant, authErrorResponse, isSuperAdmin } from "@/lib/adminAuth";
import { ensureOwnBodega, makeOwnBodega, shareBodegaWith } from "@/lib/bodega/provision";
import crypto from "crypto";
import { extractCommune } from "@/lib/communeUtils";
import { encryptEcommerceSecrets, decryptEcommerceSecrets } from "@/lib/ecommerce/configSecrets";
import { revalidateEcommerceCache } from "@/lib/ecommerce/revalidate";
import type { EcommerceConfig } from "@/lib/ecommerce/config";

const OWNER_EDITABLE_FIELDS = [
  "name", "description", "logoUrl", "bannerUrl",
  "phone", "whatsapp", "address",
  "instagram", "tiktok", "facebook", "youtube", "googleMapsUrl", "website", "scheduleJson",
  "waiterPanelActive", "posFloorConfig",
  "showCategoryLobby",
  "birthdayPerk",
  "cartaColorMode",
  "cartaAccentColor",
  "sectionTitleMenu",
  "sectionTitleRecomendados",
  "sectionTitleCraving",
  "allPhotosReferential",
  "defaultView",
  "weeklyEmailEnabled",
  "genioFabEnabled",
  "multiMenuEnabled",
  "mpPayerEmail",
  // Datos de facturacion (los maneja el dueño desde /panel/facturacion)
  "billingCompanyName", "billingRut", "billingGiro",
  "billingAddress", "billingCity", "billingEmail",
  "billingContactName", "billingPhone",
  // Pedidos online
  "orderingEnabled", "orderingPhone", "orderingDelivery",
  "orderingMinAmount", "orderingWaitTime", "orderingNote",
  "orderingPaymentMethods", "orderingMode",
  "orderingBannerUrl", "orderingTheme", "orderingAccentColor",
  "orderingBusinessHours", "orderingShowFeatured",
  "orderingColumns", "orderingShowIdentify", "orderingCategoryPhotos",
  "filterBarEnabled",
];

function pickFields(body: Record<string, any>, allowed: string[]): Record<string, any> {
  const result: Record<string, any> = {};
  for (const key of allowed) {
    if (body[key] !== undefined) result[key] = body[key];
  }
  return result;
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authErr = checkAdminAuth(req);
  if (authErr) return authErr;
  const { id } = await params;

  try {
    await assertOwnsRestaurant(req, id);
  } catch (e: any) {
    return authErrorResponse(e);
  }

  // ?lite=1 (tarjeta «Qué tiene activo» de /admin): solo lo que prende o apaga y el cobro especial. Sin los conteos
  // de visitas y eventos, que en locales grandes hacían lenta la pestaña «Plan y cobro».
  if (req.nextUrl.searchParams.get("lite") === "1") {
    const r = await prisma.restaurant.findUnique({ where: { id }, select: { id: true, plan: true, posEnabled: true, ecommerceEnabled: true, appEnabled: true, orderingNavHidden: true, isDemo: true, billingExempt: true, billingCustomPrice: true, ownerId: true, ecommerceStoreConfig: true } });
    if (!r) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
    // POS compartido (dic 2026): si sus pedidos se preparan en el POS de otro local del mismo dueño
    // (Sucursales › «Se prepara en»), no necesita POS propio. Solo para mostrarlo en «Qué tiene activo».
    const { ownerId, ecommerceStoreConfig, ...rest } = r;
    const fid = (ecommerceStoreConfig as { fulfillmentRestaurantId?: string | null } | null)?.fulfillmentRestaurantId;
    const otro = fid && fid !== id ? await prisma.restaurant.findFirst({ where: { id: fid, ownerId: ownerId ?? undefined }, select: { name: true, ecommerceStoreConfig: true } }).catch(() => null) : null;
    const suc = (otro?.ecommerceStoreConfig as { branchName?: string | null } | null)?.branchName;
    return NextResponse.json({ ...rest, posDe: otro ? (suc ? `${otro.name} · ${suc}` : otro.name) : null });
  }

  const restaurant = await prisma.restaurant.findUnique({
    where: { id },
    include: {
      owner: { select: { id: true, name: true, email: true, whatsapp: true } },
      categories: { orderBy: { position: "asc" }, select: { id: true, name: true, position: true, isActive: true } },
      _count: { select: { dishes: true, statEvents: true, sessions: true, waiterCalls: true, categories: true } },
    },
  });
  if (!restaurant) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
  // Secretos (ej. clave de Delifast) viajan en claro al admin para edición, pero
  // se guardan cifrados en la BD.
  return NextResponse.json({ ...restaurant, ecommerceConfig: decryptEcommerceSecrets(restaurant.ecommerceConfig as EcommerceConfig | null) });
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authErr = checkAdminAuth(req);
  if (authErr) return authErr;
  const { id } = await params;

  try {
    await assertOwnsRestaurant(req, id);
    const body = await req.json();

    // Filter fields based on role
    let data: Record<string, any>;
    if (isSuperAdmin(req)) {
      // Superadmin can edit everything
      data = {
        ...(body.name !== undefined && { name: body.name }),
        ...(body.slug !== undefined && { slug: body.slug }),
        ...(body.description !== undefined && { description: body.description }),
        ...(body.phone !== undefined && { phone: body.phone }),
        ...(body.address !== undefined && { address: body.address }),
        ...(body.logoUrl !== undefined && { logoUrl: body.logoUrl }),
        ...(body.bannerUrl !== undefined && { bannerUrl: body.bannerUrl }),
        ...(body.cartaTheme !== undefined && { cartaTheme: body.cartaTheme }),
        ...(body.defaultView !== undefined && { defaultView: body.defaultView || null }),
        ...(body.qrActivatedAt !== undefined && { qrActivatedAt: body.qrActivatedAt ? new Date(body.qrActivatedAt) : null }),
        ...(body.isActive !== undefined && { isActive: body.isActive }),
        ...(body.ownerId !== undefined && { ownerId: body.ownerId || null }),
        ...(body.instagram !== undefined && { instagram: body.instagram }),
        ...(body.tiktok !== undefined && { tiktok: body.tiktok }),
        ...(body.facebook !== undefined && { facebook: body.facebook }),
        ...(body.youtube !== undefined && { youtube: body.youtube }),
        ...(body.googleMapsUrl !== undefined && { googleMapsUrl: body.googleMapsUrl }),
        ...(body.posFloorConfig !== undefined && { posFloorConfig: body.posFloorConfig }),
        ...(body.website !== undefined && { website: body.website }),
        ...(body.whatsapp !== undefined && { whatsapp: body.whatsapp }),
        ...(body.scheduleJson !== undefined && { scheduleJson: body.scheduleJson }),
        ...(body.waiterPanelActive !== undefined && { waiterPanelActive: body.waiterPanelActive }),
        ...(body.showCategoryLobby !== undefined && { showCategoryLobby: body.showCategoryLobby }),
        ...(body.cartaColorMode !== undefined && { cartaColorMode: body.cartaColorMode }),
        ...(body.cartaAccentColor !== undefined && { cartaAccentColor: body.cartaAccentColor }),
        ...(body.allPhotosReferential !== undefined && { allPhotosReferential: body.allPhotosReferential }),
        ...(body.birthdayPerk !== undefined && { birthdayPerk: body.birthdayPerk }),
        ...(body.dietType !== undefined && { dietType: body.dietType }),
        ...(body.enabledLangs !== undefined && { enabledLangs: body.enabledLangs }),
        ...(body.plan !== undefined && { plan: body.plan }),
        ...(body.billingExempt !== undefined && { billingExempt: body.billingExempt }),
        ...(body.billingCustomPrice !== undefined && { billingCustomPrice: body.billingCustomPrice == null || body.billingCustomPrice === "" ? null : Math.round(Number(body.billingCustomPrice)) || null }),
        ...(body.subscriptionStatus !== undefined && { subscriptionStatus: body.subscriptionStatus }),
        ...(body.currentPeriodEnd !== undefined && { currentPeriodEnd: body.currentPeriodEnd ? new Date(body.currentPeriodEnd) : null }),
        ...(body.loyaltyStatus !== undefined && { loyaltyStatus: body.loyaltyStatus }),
        ...(body.loyaltyPeriodEnd !== undefined && { loyaltyPeriodEnd: body.loyaltyPeriodEnd ? new Date(body.loyaltyPeriodEnd) : null }),
        ...(body.mpPayerEmail !== undefined && { mpPayerEmail: body.mpPayerEmail || null }),
        // Toteat POS integration fields (super-admin only)
        ...(body.toteatRestaurantId !== undefined && { toteatRestaurantId: body.toteatRestaurantId || null }),
        ...(body.toteatLocalId !== undefined && { toteatLocalId: body.toteatLocalId === null || body.toteatLocalId === "" ? null : Number(body.toteatLocalId) }),
        ...(body.toteatUserId !== undefined && { toteatUserId: body.toteatUserId === null || body.toteatUserId === "" ? null : Number(body.toteatUserId) }),
        ...(body.toteatApiToken !== undefined && { toteatApiToken: body.toteatApiToken || null }),
        // Cortar por completo Toteat: limpiar el secret del webhook de ingesta (es el
        // gate que bloquea la emisión de boletas por SharkPOS). Solo se permite limpiar.
        ...(body.toteatWebhookSecret === null && { toteatWebhookSecret: null }),
        ...(body.isDemo !== undefined && { isDemo: body.isDemo }),
        ...(body.genioFabEnabled !== undefined && { genioFabEnabled: body.genioFabEnabled }),
        ...(body.multiMenuEnabled !== undefined && { multiMenuEnabled: body.multiMenuEnabled }),
        // Pilar Ecommerce (super-admin only): flag maestro + credenciales de pasarelas/couriers
        ...(body.ecommerceEnabled !== undefined && { ecommerceEnabled: body.ecommerceEnabled }),
        // Pilar Bodega (super-admin only): flag maestro
        ...(body.bodegaEnabled !== undefined && { bodegaEnabled: body.bodegaEnabled }),
        // Pilar Centro de pedidos (super-admin only): flag maestro
        ...(body.centroPedidosEnabled !== undefined && { centroPedidosEnabled: body.centroPedidosEnabled }),
        // Pilar POS / Punto de venta (super-admin only): flag maestro
        ...(body.posEnabled !== undefined && { posEnabled: body.posEnabled }),
        // Módulo APP del panel (super-admin only): Resumen + Notificaciones (solo locales con app)
        ...(body.appEnabled !== undefined && { appEnabled: body.appEnabled }),
        // Boletas SII vía SharkPOS (super-admin only): habilita emitir (requiere RUT dado de alta o key global)
        ...(body.sharkposEnabled !== undefined && { sharkposEnabled: body.sharkposEnabled }),
        // Factura (33) en el POS (requiere contrato + CAF 33 en SharkPOS)
        ...(body.facturaEnabled !== undefined && { facturaEnabled: body.facturaEnabled }),
        // Visibilidad en el sidebar del módulo legacy "Pedidos Online" (default visible)
        ...(body.orderingNavHidden !== undefined && { orderingNavHidden: body.orderingNavHidden }),
        ...(body.ecommerceConfig !== undefined && { ecommerceConfig: encryptEcommerceSecrets(body.ecommerceConfig as EcommerceConfig) }),
        ...(body.ecommerceDeliveryZones !== undefined && { ecommerceDeliveryZones: body.ecommerceDeliveryZones }),
        ...(body.ecommerceDeliveryConfig !== undefined && { ecommerceDeliveryConfig: body.ecommerceDeliveryConfig }),
        ...(body.filterBarEnabled !== undefined && { filterBarEnabled: body.filterBarEnabled }),
        ...(body.weeklyEmailEnabled !== undefined && { weeklyEmailEnabled: body.weeklyEmailEnabled }),
        // Google Places fields (super-admin only)
        ...(body.googlePlaceId !== undefined && { googlePlaceId: body.googlePlaceId || null }),
        ...(body.googleMapsUrl !== undefined && { googleMapsUrl: body.googleMapsUrl || null }),
        ...(body.googleRating !== undefined && { googleRating: body.googleRating === null ? null : Number(body.googleRating) }),
        ...(body.googleRatingCount !== undefined && { googleRatingCount: body.googleRatingCount === null ? null : Number(body.googleRatingCount) }),
        ...(body.primaryCategory !== undefined && { primaryCategory: body.primaryCategory || null }),
        ...(body.isShowcase !== undefined && { isShowcase: body.isShowcase }),
        ...(body.isInternal !== undefined && { isInternal: body.isInternal }),
        ...(body.lat !== undefined && { lat: body.lat === null ? null : Number(body.lat) }),
        ...(body.lng !== undefined && { lng: body.lng === null ? null : Number(body.lng) }),
        ...(body.cartaProvider !== undefined && { cartaProvider: body.cartaProvider || null }),
        ...(body.websiteIsOrderUrl !== undefined && { websiteIsOrderUrl: body.websiteIsOrderUrl }),
        ...(body.sectionTitleMenu !== undefined && { sectionTitleMenu: body.sectionTitleMenu || null }),
        ...(body.sectionTitleRecomendados !== undefined && { sectionTitleRecomendados: body.sectionTitleRecomendados || null }),
        ...(body.sectionTitleCraving !== undefined && { sectionTitleCraving: body.sectionTitleCraving || null }),
        ...(body.orderingBusinessHours !== undefined && { orderingBusinessHours: body.orderingBusinessHours }),
      };
    } else {
      // Owner: silently filter to allowed fields only
      data = pickFields(body, OWNER_EDITABLE_FIELDS);
      // Local demo: el resumen semanal por correo queda apagado (nada de correos reales).
      if (data.weeklyEmailEnabled && (await esLocalDemo(id))) data.weeklyEmailEnabled = false;
      // Lat/lng: owners need to set their coordinates for geo notifications
      if (body.lat !== undefined) data.lat = body.lat === null ? null : Number(body.lat);
      if (body.lng !== undefined) data.lng = body.lng === null ? null : Number(body.lng);
      // Plan checks: some fields require SILVER+ or PREMIUM
      const needsPlanCheck = data.defaultView !== undefined || body.toteatRestaurantId !== undefined || body.toteatLocalId !== undefined || body.toteatUserId !== undefined || body.toteatApiToken !== undefined;
      if (needsPlanCheck) {
        const r = await prisma.restaurant.findUnique({ where: { id }, select: { plan: true, toteatWebhookSecret: true } });
        // Vista por defecto: solo SILVER+ (FREE solo puede tener "lista")
        if (data.defaultView !== undefined && r?.plan === "FREE") {
          delete data.defaultView;
        }
        // Toteat credentials: solo owners de locales PREMIUM pueden editarlos
        const wantsToteat = body.toteatRestaurantId !== undefined || body.toteatLocalId !== undefined || body.toteatUserId !== undefined || body.toteatApiToken !== undefined;
        // Local demo: no se conectan integraciones reales.
        if (wantsToteat && (await esLocalDemo(id))) return respuestaDemo();
        if (wantsToteat && r?.plan === "PREMIUM") {
          if (body.toteatRestaurantId !== undefined) data.toteatRestaurantId = body.toteatRestaurantId || null;
          if (body.toteatLocalId !== undefined) data.toteatLocalId = body.toteatLocalId === null || body.toteatLocalId === "" ? null : Number(body.toteatLocalId);
          if (body.toteatUserId !== undefined) data.toteatUserId = body.toteatUserId === null || body.toteatUserId === "" ? null : Number(body.toteatUserId);
          if (body.toteatApiToken !== undefined) data.toteatApiToken = body.toteatApiToken || null;
          // Generar secret de webhook la primera vez
          if (!r.toteatWebhookSecret && body.toteatApiToken) {
            data.toteatWebhookSecret = crypto.randomBytes(24).toString("hex");
          }
        }
      }
    }

    // Auto-fill commune fields whenever address is being updated
    if (data.address !== undefined) {
      const communeData = data.address ? extractCommune(data.address) : null
      data.commune = communeData?.commune ?? null
      data.communeSlug = communeData?.communeSlug ?? null
    }

    // Detalle de la dirección (Local 66, Depto 302, Oficina 4): vive en ecommerceStoreConfig.addressDetail,
    // preservando el resto de llaves. Lo puede editar el dueño.
    let detalleCambiado = false
    if (body.addressDetail !== undefined) {
      const cur = await prisma.restaurant.findUnique({ where: { id }, select: { ecommerceStoreConfig: true } });
      const base = (cur?.ecommerceStoreConfig && typeof cur.ecommerceStoreConfig === "object" && !Array.isArray(cur.ecommerceStoreConfig))
        ? { ...(cur.ecommerceStoreConfig as Record<string, unknown>) } : {};
      const det = typeof body.addressDetail === "string" ? body.addressDetail.trim().slice(0, 60) : "";
      if (det) base.addressDetail = det; else delete base.addressDetail;
      data.ecommerceStoreConfig = base;
      detalleCambiado = true
    }

    // Features del POS (Mesas / Arqueo de caja / Cobros): se fusionan en el JSON
    // centroPedidosConfig preservando el resto de llaves. Solo superadmin.
    if (isSuperAdmin(req) && body.posFeatures && typeof body.posFeatures === "object") {
      const cur = await prisma.restaurant.findUnique({ where: { id }, select: { centroPedidosConfig: true } });
      const base = (cur?.centroPedidosConfig && typeof cur.centroPedidosConfig === "object" && !Array.isArray(cur.centroPedidosConfig))
        ? { ...(cur.centroPedidosConfig as Record<string, unknown>) } : {};
      const pf = body.posFeatures as { register?: boolean; tables?: boolean; cash?: boolean; charges?: boolean; sendToToteat?: boolean };
      // Flag UNIFICADO (mesas+caja+cobros). Al setearlo, limpiamos los 3 legacy para
      // dejar una sola fuente de verdad.
      if (typeof pf.register === "boolean") {
        base.posRegisterEnabled = pf.register;
        delete base.posTablesEnabled; delete base.posCashEnabled; delete base.posChargesEnabled;
      }
      // Compat: si llegara alguno de los 3 flags viejos, se respeta (p.ej. llamadas antiguas).
      if (typeof pf.tables === "boolean") base.posTablesEnabled = pf.tables;
      if (typeof pf.cash === "boolean") base.posCashEnabled = pf.cash;
      if (typeof pf.charges === "boolean") base.posChargesEnabled = pf.charges;
      if (typeof pf.sendToToteat === "boolean") base.posSendToToteat = pf.sendToToteat;
      data.centroPedidosConfig = base;
    }

    // «Cliente normal» (dueño, dic 2026): al quitar el plan bonificado se quita todo beneficio: sin precio especial
    // y sin el vencimiento lejano de los bonificados (2099). Queda en el día 1 de los 5 de holgura (venció hace 1 día):
    // sigue funcionando y Mi suscripción le pide pagar; si no paga, el cron grace-period pausa los pedidos.
    if (body.clienteNormal === true) {
      const actual = await prisma.restaurant.findUnique({ where: { id }, select: { currentPeriodEnd: true, subscriptionStatus: true } });
      data.billingExempt = false;
      data.billingCustomPrice = null;
      data.isDemo = false; // un local demo no se cobra: el cliente normal deja de serlo
      const lejos = actual?.currentPeriodEnd && actual.currentPeriodEnd.getTime() > Date.now() + 365 * 864e5;
      // Sin suscripción (NONE/CANCELED o sin fecha): igual que el resto, queda en el día 1 de los 5 de holgura para pagar.
      const sinCobro = !actual?.currentPeriodEnd || !["ACTIVE", "PAST_DUE", "TRIALING"].includes(String(actual?.subscriptionStatus));
      if (lejos || sinCobro) { data.currentPeriodEnd = new Date(Date.now() - 864e5); data.subscriptionStatus = "ACTIVE"; }
    }

    // «No siguió pagando» (dueño, dic 2026): pasó la holgura sin pagar. Pierde todo beneficio (precio especial,
    // bonificado, demo) y queda como cualquier cliente con el pago atrasado: lo mismo que hace el cron grace-period
    // (PAST_DUE + pedidos online pausados). Sus servicios quedan en su plan, a precio normal, para cuando quiera pagar.
    if (body.noSiguioPagando === true) {
      data.billingExempt = false;
      data.billingCustomPrice = null;
      data.isDemo = false;
      data.subscriptionStatus = "PAST_DUE";
      data.orderingEnabled = false;
      await prisma.panelActivity.create({ data: { restaurantId: id, action: "grace_period_expired", details: { action: "admin_no_siguio_pagando" } } }).catch(() => {});
    }

    const restaurant = await prisma.restaurant.update({ where: { id }, data });
    // Invalidar cache del feed si cambiaron campos visibles al usuario
    const feedFields = ['name','phone','website','websiteIsOrderUrl','cartaProvider','instagram','googleMapsUrl','address','logoUrl','isActive'];
    if (feedFields.some(f => data[f] !== undefined)) revalidateTag('feed-dishes', { expire: 0 });
    // Invalidar cache QR si cambiaron ajustes de la carta
    const qrFields = ['showCategoryLobby','cartaColorMode','cartaAccentColor','defaultView','genioFabEnabled','multiMenuEnabled','filterBarEnabled','bannerUrl','logoUrl','name','description','orderingEnabled','orderingPhone','orderingDelivery','orderingMinAmount','orderingWaitTime','orderingNote','orderingPaymentMethods','orderingBannerUrl','orderingTheme','orderingAccentColor','sectionTitleMenu','sectionTitleRecomendados','sectionTitleCraving'];
    if (qrFields.some(f => data[f] !== undefined)) {
      revalidateTag(`qr-restaurant-${restaurant.slug}`, { expire: 0 });
    }
    // Invalidar cache ecommerce si cambiaron campos visibles en la tienda online
    const ecomFields = ['googleMapsUrl','address','phone','whatsapp','instagram','name','logoUrl'];
    if (detalleCambiado || ecomFields.some(f => data[f] !== undefined)) {
      revalidateEcommerceCache({ slug: restaurant.slug });
    }
    // Invalidar landing page del restaurante si cambiaron campos visibles ahí
    const landingFields = ['name', 'logoUrl', 'cartaAccentColor', 'cartaColorMode', 'orderingEnabled', 'primaryCategory', 'address', 'commune', 'googleReviewUrl', 'googleRating', 'googleRatingCount', 'reviewReward', 'reviewMode'];
    if (detalleCambiado || landingFields.some(f => data[f] !== undefined)) {
      revalidatePath(`/${restaurant.slug}`);
    }

    // Pilar Bodega (super-admin): provisión y asignación/compartir bodega.
    //  bodegaShareWith = id de otro local (compartir) | null (bodega propia nueva).
    //  Al habilitar el pilar se garantiza que el local tenga su propia bodega.
    let bodegaId: string | null = (restaurant as any).bodegaId ?? null;
    if (isSuperAdmin(req)) {
      try {
        if (body.bodegaShareWith !== undefined) {
          bodegaId = body.bodegaShareWith
            ? await shareBodegaWith(id, String(body.bodegaShareWith))
            : await makeOwnBodega(id);
        } else if (body.bodegaEnabled === true) {
          bodegaId = await ensureOwnBodega(id);
        }
      } catch (be: any) {
        return NextResponse.json({ error: be?.message || "Error al asignar la bodega" }, { status: 400 });
      }
    }

    return NextResponse.json({ ...restaurant, bodegaId });
  } catch (e: any) {
    if (e.status === 403) return authErrorResponse(e);
    console.error("[Admin restaurant PUT]", e);
    return NextResponse.json({ error: "Error al actualizar" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authErr = checkAdminAuth(req);
  if (authErr) return authErr;
  const { id } = await params;

  try {
    if (!isSuperAdmin(req)) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

    // Delete all related data in order
    await prisma.dishImpression.deleteMany({ where: { session: { restaurantId: id } } });
    await prisma.dishFavorite.deleteMany({ where: { restaurantId: id } });
    await prisma.review.deleteMany({ where: { dish: { restaurantId: id } } });
    await prisma.dishIngredient.deleteMany({ where: { dish: { restaurantId: id } } });
    await prisma.dishTranslation.deleteMany({ where: { dish: { restaurantId: id } } });
    await prisma.modifierTemplateOption.deleteMany({ where: { group: { template: { restaurantId: id } } } });
    await prisma.modifierTemplateGroup.deleteMany({ where: { template: { restaurantId: id } } });
    await prisma.modifierTemplate.deleteMany({ where: { restaurantId: id } });
    await prisma.dish.deleteMany({ where: { restaurantId: id } });
    await prisma.category.deleteMany({ where: { restaurantId: id } });
    await prisma.waiterCall.deleteMany({ where: { restaurantId: id } });
    await prisma.waiterPushSubscription.deleteMany({ where: { restaurantId: id } });
    await prisma.statEvent.deleteMany({ where: { restaurantId: id } });
    await prisma.session.deleteMany({ where: { restaurantId: id } });
    await prisma.promotion.deleteMany({ where: { restaurantId: id } });
    await prisma.restaurantScheduleRule.deleteMany({ where: { restaurantId: id } });
    await prisma.restaurantTable.deleteMany({ where: { restaurantId: id } });
    await prisma.restaurant.delete({ where: { id } });

    return NextResponse.json({ ok: true });
  } catch (e: any) {
    console.error("[Admin restaurant DELETE]", e);
    return NextResponse.json({ error: e.message || "Error al eliminar" }, { status: 500 });
  }
}
