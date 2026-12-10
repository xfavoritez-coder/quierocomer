import type { Prisma } from "@prisma/client";

/** SQL para borrar todos los datos de un local (hijos y el local mismo).
 *  Se ejecuta dentro de una transacción con `SET LOCAL session_replication_role = replica`. */
function sqlBorrarLocal(rid: string): string[] {
  const bodega = `(SELECT "bodegaId" FROM "Restaurant" WHERE id = '${rid}')`;
  return [
    // Platos y dependencias
    `DELETE FROM "_DishToModifierTemplate" WHERE "A" IN (SELECT id FROM "Dish" WHERE "restaurantId" = '${rid}')`,
    `DELETE FROM "_ModifierTemplateToPromotion" WHERE "A" IN (SELECT id FROM "ModifierTemplate" WHERE "restaurantId" = '${rid}')`,
    `DELETE FROM "DishTranslation" WHERE "dishId" IN (SELECT id FROM "Dish" WHERE "restaurantId" = '${rid}')`,
    `DELETE FROM "DishIngredient" WHERE "dishId" IN (SELECT id FROM "Dish" WHERE "restaurantId" = '${rid}')`,
    `DELETE FROM "FeedInteraction" WHERE "dishId" IN (SELECT id FROM "Dish" WHERE "restaurantId" = '${rid}')`,
    `DELETE FROM "FeedSaved" WHERE "dishId" IN (SELECT id FROM "Dish" WHERE "restaurantId" = '${rid}')`,
    `DELETE FROM "FeedRating" WHERE "dishId" IN (SELECT id FROM "Dish" WHERE "restaurantId" = '${rid}')`,
    `DELETE FROM "FeedComment" WHERE "dishId" IN (SELECT id FROM "Dish" WHERE "restaurantId" = '${rid}')`,
    `DELETE FROM "FeedDishStats" WHERE "dishId" IN (SELECT id FROM "Dish" WHERE "restaurantId" = '${rid}')`,
    `DELETE FROM "DishImpression" WHERE "restaurantId" = '${rid}'`,
    `DELETE FROM "DishFavorite" WHERE "restaurantId" = '${rid}'`,
    `DELETE FROM "DishSuggestion" WHERE "restaurantId" = '${rid}'`,
    `DELETE FROM "Dish" WHERE "restaurantId" = '${rid}'`,
    // Categorías
    `DELETE FROM "CategoryTranslation" WHERE "categoryId" IN (SELECT id FROM "Category" WHERE "restaurantId" = '${rid}')`,
    `DELETE FROM "Category" WHERE "restaurantId" = '${rid}'`,
    `DELETE FROM "MenuGroup" WHERE "restaurantId" = '${rid}'`,
    `DELETE FROM "ModifierTemplate" WHERE "restaurantId" = '${rid}'`,
    // Pedidos y ventas
    `DELETE FROM "EcommerceSurveyResponse" WHERE "restaurantId" = '${rid}'`,
    `DELETE FROM "PosOrder" WHERE "restaurantId" = '${rid}'`,
    `DELETE FROM "OnlineOrder" WHERE "restaurantId" = '${rid}'`,
    `DELETE FROM "ToteatSale" WHERE "restaurantId" = '${rid}'`,
    // Clientes, campañas, valoraciones
    `DELETE FROM "Review" WHERE "restaurantId" = '${rid}'`,
    `DELETE FROM "PrivateReview" WHERE "restaurantId" = '${rid}'`,
    `DELETE FROM "BadgeSnapshot" WHERE "restaurantId" = '${rid}'`,
    `DELETE FROM "CampaignRecipient" WHERE "campaignId" IN (SELECT id FROM "Campaign" WHERE "restaurantId" = '${rid}')`,
    `DELETE FROM "Campaign" WHERE "restaurantId" = '${rid}'`,
    `DELETE FROM "RestaurantClient" WHERE "restaurantId" = '${rid}'`,
    `DELETE FROM "Customer" WHERE "restaurantId" = '${rid}'`,
    `DELETE FROM "Segment" WHERE "restaurantId" = '${rid}'`,
    `DELETE FROM "BirthdayCampaign" WHERE "restaurantId" = '${rid}'`,
    `DELETE FROM "BirthdayEmailLog" WHERE "restaurantId" = '${rid}'`,
    `DELETE FROM "AutomationRule" WHERE "restaurantId" = '${rid}'`,
    // Loyalty
    `DELETE FROM "LoyaltyStamp" WHERE "memberId" IN (SELECT id FROM "LoyaltyMember" WHERE "restaurantId" = '${rid}')`,
    `DELETE FROM "LoyaltyRedemption" WHERE "memberId" IN (SELECT id FROM "LoyaltyMember" WHERE "restaurantId" = '${rid}')`,
    `DELETE FROM "LoyaltyMember" WHERE "restaurantId" = '${rid}'`,
    `DELETE FROM "LoyaltyBroadcast" WHERE "restaurantId" = '${rid}'`,
    `DELETE FROM "LoyaltyProgram" WHERE "restaurantId" = '${rid}'`,
    // Promociones y anuncios
    `DELETE FROM "Promotion" WHERE "restaurantId" = '${rid}'`,
    `DELETE FROM "RestaurantPromotion" WHERE "restaurantId" = '${rid}'`,
    `DELETE FROM "HappyHour" WHERE "restaurantId" = '${rid}'`,
    `DELETE FROM "Announcement" WHERE "restaurantId" = '${rid}'`,
    // Mesas y garzón
    `DELETE FROM "WaiterCall" WHERE "restaurantId" = '${rid}'`,
    `DELETE FROM "WaiterPushSubscription" WHERE "restaurantId" = '${rid}'`,
    `DELETE FROM "RestaurantTable" WHERE "restaurantId" = '${rid}'`,
    // Horarios y experiencias
    `DELETE FROM "RestaurantScheduleRule" WHERE "restaurantId" = '${rid}'`,
    `DELETE FROM "ExperienceSubmission" WHERE "experienceId" IN (SELECT id FROM "Experience" WHERE "restaurantId" = '${rid}')`,
    `DELETE FROM "Experience" WHERE "restaurantId" = '${rid}'`,
    // Equipo
    `DELETE FROM "TeamMember" WHERE "restaurantId" = '${rid}'`,
    // Billing y actividad
    `DELETE FROM "BillingSubscription" WHERE "restaurantId" = '${rid}'`,
    `DELETE FROM "Invoice" WHERE "restaurantId" = '${rid}'`,
    `DELETE FROM "PanelActivity" WHERE "restaurantId" = '${rid}'`,
    `DELETE FROM "RestaurantTicket" WHERE "restaurantId" = '${rid}'`,
    // Stats y sesiones
    `DELETE FROM "StatEvent" WHERE "restaurantId" = '${rid}'`,
    `DELETE FROM "QRUserInteraction" WHERE "restaurantId" = '${rid}'`,
    `DELETE FROM "GenioInsight" WHERE "restaurantId" = '${rid}'`,
    `DELETE FROM "Session" WHERE "restaurantId" = '${rid}'`,
    `DELETE FROM "WhatsAppMessage" WHERE "restaurantId" = '${rid}'`,
    // Inventario: Bodega y dependencias (usan bodegaId, no restaurantId)
    `DELETE FROM "InsumoMovimiento" WHERE "bodegaId" IN (SELECT id FROM "Bodega" WHERE id = ${bodega})`,
    `DELETE FROM "InsumoLote" WHERE "insumoId" IN (SELECT id FROM "Insumo" WHERE "bodegaId" IN (SELECT id FROM "Bodega" WHERE id = ${bodega}))`,
    `DELETE FROM "CompraLinea" WHERE "compraId" IN (SELECT id FROM "Compra" WHERE "restaurantId" = '${rid}')`,
    `DELETE FROM "ConteoLinea" WHERE "conteoId" IN (SELECT id FROM "Conteo" WHERE "restaurantId" = '${rid}')`,
    `DELETE FROM "MermaLinea" WHERE "mermaId" IN (SELECT id FROM "Merma" WHERE "restaurantId" = '${rid}')`,
    `DELETE FROM "Insumo" WHERE "bodegaId" IN (SELECT id FROM "Bodega" WHERE id = ${bodega})`,
    `DELETE FROM "FamiliaConfig" WHERE "bodegaId" IN (SELECT id FROM "Bodega" WHERE id = ${bodega})`,
    `DELETE FROM "Proveedor" WHERE "bodegaId" IN (SELECT id FROM "Bodega" WHERE id = ${bodega})`,
    `DELETE FROM "Compra" WHERE "restaurantId" = '${rid}'`,
    `DELETE FROM "Conteo" WHERE "restaurantId" = '${rid}'`,
    `DELETE FROM "Merma" WHERE "restaurantId" = '${rid}'`,
    `DELETE FROM "VentaDia" WHERE "restaurantId" = '${rid}'`,
    `DELETE FROM "HojaImpresa" WHERE "restaurantId" = '${rid}'`,
    `DELETE FROM "Bodega" WHERE id = ${bodega}`,
    // El local
    `DELETE FROM "Restaurant" WHERE "id" = '${rid}'`,
  ];
}

/** Lo mínimo que se usa de la transacción (el cliente de Prisma del proyecto tiene extensiones). */
type Tx = {
  restaurant: { findMany: (a: { where: { ownerId: string }; select: { id: true } }) => Promise<{ id: string }[]> };
  $executeRawUnsafe: (sql: string) => Promise<number>;
  $queryRawUnsafe: <T = unknown>(sql: string, ...values: unknown[]) => Promise<T>;
};

/** Tablas que referencia una sentencia (FROM "X" / JOIN "X"), incluidas las de subconsultas. */
function tablasDe(sql: string): string[] {
  return [...sql.matchAll(/\b(?:FROM|JOIN)\s+"([^"]+)"/gi)].map((m) => m[1]);
}

/**
 * Ejecuta los DELETE saltando los que tocan tablas que no existen en esta BD
 * (prod puede no tener todas las tablas del schema, p. ej. las de Loyalty).
 * Se revisa ANTES con to_regclass: dentro de una transacción de Postgres un
 * error 42P01 aborta toda la transacción, así que no sirve capturarlo después.
 * Cualquier otro error se propaga y la transacción hace rollback completo.
 */
async function ejecutarBorrado(tx: Pick<Tx, "$executeRawUnsafe" | "$queryRawUnsafe">, sqls: string[]) {
  const todas = [...new Set(sqls.flatMap(tablasDe))];
  const faltan = await tx.$queryRawUnsafe<{ name: string }[]>(
    `SELECT name FROM unnest($1::text[]) AS name WHERE to_regclass(quote_ident(name)) IS NULL`,
    todas,
  );
  const inexistentes = new Set(faltan.map((r) => r.name));
  if (inexistentes.size) console.warn("[borrar] tablas inexistentes, se saltan:", [...inexistentes].join(", "));
  for (const sql of sqls) {
    if (tablasDe(sql).some((t) => inexistentes.has(t))) continue;
    await tx.$executeRawUnsafe(sql);
  }
}

/**
 * Borra por completo una cuenta: sus locales con todos sus datos y el dueño.
 * Se llama dentro de una transacción con `SET LOCAL session_replication_role = replica`
 * (sin revisar FK), igual que siempre lo hizo /api/admin/lead/[id]/nuke.
 */
export async function borrarCuentaTx(tx: Tx, oid: string) {
  const restaurants = await tx.restaurant.findMany({ where: { ownerId: oid }, select: { id: true } });
  const sqls = restaurants.flatMap((r) => sqlBorrarLocal(r.id));
  sqls.push(
    `DELETE FROM "PanelShortLink" WHERE "ownerId" = '${oid}'`,
    `DELETE FROM "RestaurantOwner" WHERE "id" = '${oid}'`,
  );
  await ejecutarBorrado(tx, sqls);
}

/** Borra un solo local (sin tocar la cuenta del dueño ni los demás locales). */
export async function borrarLocalTx(tx: Prisma.TransactionClient, rid: string) {
  await ejecutarBorrado(tx as unknown as Tx, sqlBorrarLocal(rid));
}
