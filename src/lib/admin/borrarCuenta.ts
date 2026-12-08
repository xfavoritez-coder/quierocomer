
/**
 * Borra por completo una cuenta: sus locales con todos sus datos y el dueño.
 * Se llama dentro de una transacción con `SET LOCAL session_replication_role = replica`
 * (sin revisar FK), igual que siempre lo hizo /api/admin/lead/[id]/nuke.
 */
/** Lo mínimo que se usa de la transacción (el cliente de Prisma del proyecto tiene extensiones). */
type Tx = {
  restaurant: { findMany: (a: { where: { ownerId: string }; select: { id: true } }) => Promise<{ id: string }[]> };
  $executeRawUnsafe: (sql: string) => Promise<number>;
};

export async function borrarCuentaTx(tx: Tx, oid: string) {
  const restaurants = await tx.restaurant.findMany({ where: { ownerId: oid }, select: { id: true } });
  for (const r of restaurants) {
    const rid = r.id;
    const childTables = [
      `DELETE FROM "_DishToModifierTemplate" WHERE "A" IN (SELECT id FROM "Dish" WHERE "restaurantId" = '${rid}')`,
      `DELETE FROM "_ModifierTemplateToPromotion" WHERE "A" IN (SELECT id FROM "ModifierTemplate" WHERE "restaurantId" = '${rid}')`,
      `DELETE FROM "Review" WHERE "restaurantId" = '${rid}'`,
      `DELETE FROM "DishImpression" WHERE "restaurantId" = '${rid}'`,
      `DELETE FROM "DishFavorite" WHERE "restaurantId" = '${rid}'`,
      `DELETE FROM "DishTranslation" WHERE "dishId" IN (SELECT id FROM "Dish" WHERE "restaurantId" = '${rid}')`,
      `DELETE FROM "DishIngredient" WHERE "dishId" IN (SELECT id FROM "Dish" WHERE "restaurantId" = '${rid}')`,
      `DELETE FROM "FeedInteraction" WHERE "dishId" IN (SELECT id FROM "Dish" WHERE "restaurantId" = '${rid}')`,
      `DELETE FROM "FeedSaved" WHERE "dishId" IN (SELECT id FROM "Dish" WHERE "restaurantId" = '${rid}')`,
      `DELETE FROM "FeedRating" WHERE "dishId" IN (SELECT id FROM "Dish" WHERE "restaurantId" = '${rid}')`,
      `DELETE FROM "FeedComment" WHERE "dishId" IN (SELECT id FROM "Dish" WHERE "restaurantId" = '${rid}')`,
      `DELETE FROM "FeedDishStats" WHERE "dishId" IN (SELECT id FROM "Dish" WHERE "restaurantId" = '${rid}')`,
      `DELETE FROM "BadgeSnapshot" WHERE "restaurantId" = '${rid}'`,
      `DELETE FROM "DishSuggestion" WHERE "restaurantId" = '${rid}'`,
      `DELETE FROM "Dish" WHERE "restaurantId" = '${rid}'`,
      `DELETE FROM "CategoryTranslation" WHERE "categoryId" IN (SELECT id FROM "Category" WHERE "restaurantId" = '${rid}')`,
      `DELETE FROM "Category" WHERE "restaurantId" = '${rid}'`,
      `DELETE FROM "MenuGroup" WHERE "restaurantId" = '${rid}'`,
      `DELETE FROM "StatEvent" WHERE "restaurantId" = '${rid}'`,
      `DELETE FROM "QRUserInteraction" WHERE "restaurantId" = '${rid}'`,
      `DELETE FROM "GenioInsight" WHERE "restaurantId" = '${rid}'`,
      `DELETE FROM "LoyaltyBroadcast" WHERE "restaurantId" = '${rid}'`,
      `DELETE FROM "BirthdayEmailLog" WHERE "restaurantId" = '${rid}'`,
      `DELETE FROM "RestaurantClient" WHERE "restaurantId" = '${rid}'`,
      `DELETE FROM "Customer" WHERE "restaurantId" = '${rid}'`,
      `DELETE FROM "TeamMember" WHERE "restaurantId" = '${rid}'`,
      `DELETE FROM "CampaignRecipient" WHERE "campaignId" IN (SELECT id FROM "Campaign" WHERE "restaurantId" = '${rid}')`,
      `DELETE FROM "Campaign" WHERE "restaurantId" = '${rid}'`,
      `DELETE FROM "Promotion" WHERE "restaurantId" = '${rid}'`,
      `DELETE FROM "RestaurantPromotion" WHERE "restaurantId" = '${rid}'`,
      `DELETE FROM "HappyHour" WHERE "restaurantId" = '${rid}'`,
      `DELETE FROM "Segment" WHERE "restaurantId" = '${rid}'`,
      `DELETE FROM "Announcement" WHERE "restaurantId" = '${rid}'`,
      `DELETE FROM "BirthdayCampaign" WHERE "restaurantId" = '${rid}'`,
      `DELETE FROM "AutomationRule" WHERE "restaurantId" = '${rid}'`,
      `DELETE FROM "ModifierTemplate" WHERE "restaurantId" = '${rid}'`,
      `DELETE FROM "OnlineOrder" WHERE "restaurantId" = '${rid}'`,
      `DELETE FROM "WaiterCall" WHERE "restaurantId" = '${rid}'`,
      `DELETE FROM "WaiterPushSubscription" WHERE "restaurantId" = '${rid}'`,
      `DELETE FROM "RestaurantTable" WHERE "restaurantId" = '${rid}'`,
      `DELETE FROM "RestaurantScheduleRule" WHERE "restaurantId" = '${rid}'`,
      `DELETE FROM "ToteatSale" WHERE "restaurantId" = '${rid}'`,
      `DELETE FROM "WhatsAppMessage" WHERE "restaurantId" = '${rid}'`,
      `DELETE FROM "ExperienceSubmission" WHERE "experienceId" IN (SELECT id FROM "Experience" WHERE "restaurantId" = '${rid}')`,
      `DELETE FROM "Experience" WHERE "restaurantId" = '${rid}'`,
      `DELETE FROM "Invoice" WHERE "restaurantId" = '${rid}'`,
      `DELETE FROM "PrivateReview" WHERE "restaurantId" = '${rid}'`,
      `DELETE FROM "RestaurantTicket" WHERE "restaurantId" = '${rid}'`,
      `DELETE FROM "Session" WHERE "restaurantId" = '${rid}'`,
      `DELETE FROM "Compra" WHERE "restaurantId" = '${rid}'`,
      `DELETE FROM "Conteo" WHERE "restaurantId" = '${rid}'`,
      `DELETE FROM "Merma" WHERE "restaurantId" = '${rid}'`,
      `DELETE FROM "VentaDia" WHERE "restaurantId" = '${rid}'`,
      `DELETE FROM "HojaImpresa" WHERE "restaurantId" = '${rid}'`,
      `DELETE FROM "Insumo" WHERE "restaurantId" = '${rid}'`,
    ];
    for (const sql of childTables) await tx.$executeRawUnsafe(sql);
    await tx.$executeRawUnsafe(`DELETE FROM "Restaurant" WHERE "id" = '${rid}'`);
  }
  await tx.$executeRawUnsafe(`DELETE FROM "PanelShortLink" WHERE "ownerId" = '${oid}'`);
  await tx.$executeRawUnsafe(`DELETE FROM "RestaurantOwner" WHERE "id" = '${oid}'`);
}
