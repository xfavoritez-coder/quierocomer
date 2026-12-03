/**
 * Migración: crea BillingSubscription rows para locales existentes.
 * Regla: nadie paga más después de migrar.
 *
 * Ejecutar: npx tsx scripts/migrate-billing-subscriptions.ts
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

// Mapping de plan actual → módulos que les corresponden
const PLAN_MODULES: Record<string, { items: { itemId: string; itemType: string; categoryId: string | null }[] }> = {
  PREMIUM: {
    items: [
      { itemId: "carta-qr", itemType: "addon", categoryId: null },
      { itemId: "pedidos-wa", itemType: "addon", categoryId: null },
      { itemId: "loyalty", itemType: "addon", categoryId: null },
    ],
  },
  GOLD: {
    items: [
      { itemId: "carta-qr", itemType: "addon", categoryId: null },
    ],
  },
  SILVER: {
    items: [
      { itemId: "carta-qr", itemType: "addon", categoryId: null },
    ],
  },
};

// Precios neto estándar de los planes viejos
const PLAN_NET: Record<string, number> = {
  PREMIUM: 44900,
  GOLD: 29900,
  SILVER: 14900,
};

async function main() {
  console.log("🔄 Iniciando migración de billing subscriptions...\n");

  const restaurants = await prisma.restaurant.findMany({
    where: { ownerId: { not: null }, isDemo: false },
    select: {
      id: true, name: true, slug: true, plan: true,
      subscriptionStatus: true, billingExempt: true,
      customPlanPriceNet: true,
      posEnabled: true, ecommerceEnabled: true,
    },
  });

  console.log(`📊 ${restaurants.length} restaurantes con owner encontrados\n`);

  let created = 0;
  let skipped = 0;

  for (const r of restaurants) {
    if (r.plan === "FREE") {
      // Si tiene módulos habilitados manualmente, crearles suscripción
      const items: { itemId: string; itemType: string; categoryId: string | null }[] = [];
      if (r.posEnabled) items.push({ itemId: "pos-inicial", itemType: "plan", categoryId: "__plans" });
      if (r.ecommerceEnabled) items.push({ itemId: "tienda-pequeno", itemType: "plan", categoryId: "tienda-online" });

      if (items.length === 0) {
        skipped++;
        continue;
      }

      for (const item of items) {
        await prisma.billingSubscription.upsert({
          where: { restaurantId_itemId: { restaurantId: r.id, itemId: item.itemId } },
          update: {},
          create: {
            restaurantId: r.id,
            itemId: item.itemId,
            itemType: item.itemType,
            categoryId: item.categoryId,
            status: r.billingExempt ? "ACTIVE" : "ACTIVE",
          },
        });
        created++;
      }
      console.log(`  ✅ ${r.name} (FREE + módulos): ${items.map(i => i.itemId).join(", ")}`);
      continue;
    }

    // Plan pagado (SILVER/GOLD/PREMIUM)
    const mapping = PLAN_MODULES[r.plan];
    if (!mapping) {
      console.log(`  ⚠️ ${r.name}: plan desconocido "${r.plan}", skip`);
      skipped++;
      continue;
    }

    // Crear suscripciones para cada módulo del plan
    const status = ["ACTIVE", "TRIALING"].includes(r.subscriptionStatus) ? r.subscriptionStatus : "ACTIVE";

    for (const item of mapping.items) {
      await prisma.billingSubscription.upsert({
        where: { restaurantId_itemId: { restaurantId: r.id, itemId: item.itemId } },
        update: {},
        create: {
          restaurantId: r.id,
          itemId: item.itemId,
          itemType: item.itemType,
          categoryId: item.categoryId,
          status,
        },
      });
      created++;
    }

    // Si tiene POS habilitado, agregar plan POS
    if (r.posEnabled) {
      await prisma.billingSubscription.upsert({
        where: { restaurantId_itemId: { restaurantId: r.id, itemId: "pos-expande" } },
        update: {},
        create: {
          restaurantId: r.id,
          itemId: "pos-expande",
          itemType: "plan",
          categoryId: "__plans",
          status,
        },
      });
      created++;
    }

    // Si tiene ecommerce habilitado, agregar plan tienda
    if (r.ecommerceEnabled) {
      await prisma.billingSubscription.upsert({
        where: { restaurantId_itemId: { restaurantId: r.id, itemId: "tienda-alto" } },
        update: {},
        create: {
          restaurantId: r.id,
          itemId: "tienda-alto",
          itemType: "plan",
          categoryId: "tienda-online",
          status,
        },
      });
      created++;
    }

    // Fijar billingCustomPrice para que nadie pague más
    const currentPrice = r.customPlanPriceNet ?? PLAN_NET[r.plan] ?? 0;
    if (currentPrice > 0) {
      await prisma.restaurant.update({
        where: { id: r.id },
        data: { billingCustomPrice: currentPrice },
      });
    }

    console.log(`  ✅ ${r.name} (${r.plan}): ${mapping.items.map(i => i.itemId).join(", ")}${r.posEnabled ? " + pos-expande" : ""}${r.ecommerceEnabled ? " + tienda-alto" : ""} → $${currentPrice.toLocaleString("es-CL")}`);
  }

  console.log(`\n✅ Migración completada: ${created} suscripciones creadas, ${skipped} locales sin cambios`);

  // Verificación
  const total = await prisma.billingSubscription.count();
  console.log(`📊 Total billing_subscription rows: ${total}`);

  await prisma.$disconnect();
}

main().catch(e => { console.error("❌ Error:", e); process.exit(1); });
