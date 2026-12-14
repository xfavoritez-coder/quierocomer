import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkAdminAuth, requireRestaurantForOwner, authErrorResponse } from "@/lib/adminAuth";
import { logActivity } from "@/lib/admin/logActivity";
import { revalidateEcommerceCache } from "@/lib/ecommerce/revalidate";
import { revalidateQrCache } from "@/lib/qr/revalidateQrCache";
import { setRepetible, conRepetibles } from "@/lib/modificadores/repetibles";

const INCLUDE_FULL = {
  groups: {
    orderBy: { position: "asc" as const },
    include: { options: { orderBy: { position: "asc" as const } } },
  },
  dishes: { select: { id: true, name: true } },
};

// GET — all templates for a restaurant
export async function GET(req: NextRequest) {
  const authErr = checkAdminAuth(req);
  if (authErr) return authErr;

  const restaurantId = req.nextUrl.searchParams.get("restaurantId");
  if (!restaurantId) return NextResponse.json({ error: "restaurantId requerido" }, { status: 400 });

  try {
    await requireRestaurantForOwner(req, restaurantId);
  } catch (e) {
    return authErrorResponse(e);
  }

  const scope = req.nextUrl.searchParams.get("scope"); // "product" | "promotion" | null (all)
  const templates = await prisma.modifierTemplate.findMany({
    where: { restaurantId, ...(scope ? { scope } : {}) },
    orderBy: { createdAt: "desc" },
    include: INCLUDE_FULL,
  });
  // «Se puede repetir la misma opción» (columna que se crea sola; ver lib/modificadores/repetibles).
  await conRepetibles(templates.flatMap((t) => t.groups));

  return NextResponse.json(templates);
}

// POST — create template (with optional groups+options)
export async function POST(req: NextRequest) {
  const authErr = checkAdminAuth(req);
  if (authErr) return authErr;

  try {
    const { restaurantId, name, groups, scope } = await req.json();
    if (!restaurantId || !name) return NextResponse.json({ error: "restaurantId y name requeridos" }, { status: 400 });
    await requireRestaurantForOwner(req, restaurantId);

    const template = await prisma.modifierTemplate.create({
      data: {
        restaurantId,
        name,
        scope: scope || "product",
        groups: groups?.length ? {
          create: groups.map((g: any, gi: number) => ({
            name: g.name,
            required: g.required ?? false,
            minSelect: g.minSelect ?? 0,
            maxSelect: g.maxSelect ?? 1,
            position: gi,
            options: g.options?.length ? {
              create: g.options.map((o: any, oi: number) => ({
                name: o.name,
                priceAdjustment: o.priceAdjustment ?? 0,
                isDefault: o.isDefault ?? false,
                position: oi,
              })),
            } : undefined,
          })),
        } : undefined,
      },
      include: INCLUDE_FULL,
    });

    logActivity(restaurantId, "modifier_create", { templateId: template.id, name });
    revalidateEcommerceCache({ id: restaurantId });
    return NextResponse.json(template);
  } catch (e: any) {
    if (e.status) return authErrorResponse(e);
    console.error("[ModifierTemplates POST]", e);
    return NextResponse.json({ error: "Error al crear" }, { status: 500 });
  }
}

// PUT — update template, group, option, add group/option, or assign/unassign dish
export async function PUT(req: NextRequest) {
  const authErr = checkAdminAuth(req);
  if (authErr) return authErr;

  const body = await req.json();

  try {
    // Assign template to dish
    if (body.assignDishId && body.templateId) {
      const template = await prisma.modifierTemplate.findUnique({ where: { id: body.templateId }, select: { restaurantId: true } });
      if (!template) return NextResponse.json({ error: "Template no encontrado" }, { status: 404 });
      await requireRestaurantForOwner(req, template.restaurantId);
      revalidateEcommerceCache({ id: template.restaurantId });

      await prisma.modifierTemplate.update({
        where: { id: body.templateId },
        data: { dishes: { connect: { id: body.assignDishId } } },
      });
      return NextResponse.json({ success: true });
    }

    // Unassign template from dish
    if (body.unassignDishId && body.templateId) {
      const template = await prisma.modifierTemplate.findUnique({ where: { id: body.templateId }, select: { restaurantId: true } });
      if (!template) return NextResponse.json({ error: "Template no encontrado" }, { status: 404 });
      await requireRestaurantForOwner(req, template.restaurantId);
      revalidateEcommerceCache({ id: template.restaurantId });

      await prisma.modifierTemplate.update({
        where: { id: body.templateId },
        data: { dishes: { disconnect: { id: body.unassignDishId } } },
      });
      return NextResponse.json({ success: true });
    }

    // Update template name
    if (body.templateId && body.name !== undefined) {
      const template = await prisma.modifierTemplate.findUnique({ where: { id: body.templateId }, select: { restaurantId: true } });
      if (!template) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
      await requireRestaurantForOwner(req, template.restaurantId);
      revalidateEcommerceCache({ id: template.restaurantId });

      const updated = await prisma.modifierTemplate.update({
        where: { id: body.templateId },
        data: { name: body.name },
        include: INCLUDE_FULL,
      });
      logActivity(template.restaurantId, "modifier_edit", { templateId: body.templateId, name: body.name });
      return NextResponse.json(updated);
    }

    // Add group to template
    if (body.addGroupToTemplate) {
      const template = await prisma.modifierTemplate.findUnique({
        where: { id: body.addGroupToTemplate },
        include: { groups: { orderBy: { position: "desc" }, take: 1 } },
      });
      if (!template) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
      await requireRestaurantForOwner(req, template.restaurantId);
      revalidateEcommerceCache({ id: template.restaurantId });

      const group = await prisma.modifierTemplateGroup.create({
        data: {
          templateId: body.addGroupToTemplate,
          name: body.name || "Nuevo grupo",
          required: body.required ?? false,
          minSelect: body.minSelect ?? 0,
          maxSelect: body.maxSelect ?? 1,
          position: (template.groups[0]?.position ?? -1) + 1,
        },
        include: { options: true },
      });
      import("@/lib/ai/translateContent").then(m => m.translateModifierGroup(group.id)).catch(() => {});
      return NextResponse.json(group);
    }

    // Update group
    if (body.groupId) {
      const group = await prisma.modifierTemplateGroup.findUnique({
        where: { id: body.groupId },
        include: { template: { select: { restaurantId: true } } },
      });
      if (!group) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
      await requireRestaurantForOwner(req, group.template.restaurantId);
      revalidateEcommerceCache({ id: group.template.restaurantId });
      revalidateQrCache(); // los modificadores se muestran en la Carta QR (tags qr-restaurant)

      const data: Record<string, any> = {};
      if (body.name !== undefined) data.name = body.name;
      if (body.required !== undefined) data.required = body.required;
      if (body.minSelect !== undefined) data.minSelect = body.minSelect;
      if (body.maxSelect !== undefined) data.maxSelect = body.maxSelect;
      if (body.showOptionFinalPrice !== undefined) data.showOptionFinalPrice = !!body.showOptionFinalPrice;

      if (body.allowRepeat !== undefined) await setRepetible(body.groupId, !!body.allowRepeat);
      const updated = await prisma.modifierTemplateGroup.update({ where: { id: body.groupId }, data, include: { options: { orderBy: { position: "asc" } } } });
      if (body.name !== undefined) {
        import("@/lib/ai/translateContent").then(m => m.translateModifierGroup(body.groupId)).catch(() => {});
      }
      return NextResponse.json(updated);
    }

    // Add option to group
    if (body.addOptionToGroup) {
      const group = await prisma.modifierTemplateGroup.findUnique({
        where: { id: body.addOptionToGroup },
        include: { template: { select: { restaurantId: true } }, options: { orderBy: { position: "desc" }, take: 1 } },
      });
      if (!group) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
      await requireRestaurantForOwner(req, group.template.restaurantId);
      revalidateEcommerceCache({ id: group.template.restaurantId });
      revalidateQrCache(); // los modificadores se muestran en la Carta QR (tags qr-restaurant)

      const nuevoCodigo = typeof body.toteatProductId === "string" ? body.toteatProductId.trim() : "";
      const option = await prisma.modifierTemplateOption.create({
        data: {
          groupId: body.addOptionToGroup,
          name: body.name || "Nueva opción",
          priceAdjustment: body.priceAdjustment ?? 0,
          position: (group.options[0]?.position ?? -1) + 1,
          ...(nuevoCodigo ? { toteatProductId: nuevoCodigo, toteatMappedAt: new Date() } : {}),
        },
      });
      import("@/lib/ai/translateContent").then(m => m.translateModifierGroup(body.addOptionToGroup)).catch(() => {});
      return NextResponse.json(option);
    }

    // Update option
    if (body.optionId) {
      const option = await prisma.modifierTemplateOption.findUnique({
        where: { id: body.optionId },
        include: { group: { include: { template: { select: { restaurantId: true } } } } },
      });
      if (!option) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
      await requireRestaurantForOwner(req, option.group.template.restaurantId);
      revalidateEcommerceCache({ id: option.group.template.restaurantId });

      const data: Record<string, any> = {};
      if (body.name !== undefined) data.name = body.name;
      if (body.priceAdjustment !== undefined) data.priceAdjustment = Number(body.priceAdjustment);
      if (body.isDefault !== undefined) data.isDefault = body.isDefault;
      if (body.description !== undefined) data.description = body.description;
      if (body.imageUrl !== undefined) data.imageUrl = body.imageUrl;
      if (body.isHidden !== undefined) data.isHidden = body.isHidden;
      // Código del producto en el POS externo (Toteat). Se escribe inline en cada opción.
      if (body.toteatProductId !== undefined) {
        const code = typeof body.toteatProductId === "string" ? body.toteatProductId.trim() : "";
        data.toteatProductId = code || null;
        data.toteatMappedAt = code ? new Date() : null;
      }

      const updated = await prisma.modifierTemplateOption.update({ where: { id: body.optionId }, data });
      return NextResponse.json(updated);
    }

    // Bulk import de options desde Toteat a un grupo existente
    if (body.importToteatToGroup && body.importToteatToGroup.groupId && Array.isArray(body.importToteatToGroup.items)) {
      const groupId = body.importToteatToGroup.groupId as string;
      const items = body.importToteatToGroup.items as Array<{ toteatId: string; name: string; price: number }>;

      const group = await prisma.modifierTemplateGroup.findUnique({
        where: { id: groupId },
        include: { template: { select: { restaurantId: true } }, options: { orderBy: { position: "desc" }, take: 1 } },
      });
      if (!group) return NextResponse.json({ error: "Grupo no encontrado" }, { status: 404 });
      await requireRestaurantForOwner(req, group.template.restaurantId);
      revalidateEcommerceCache({ id: group.template.restaurantId });
      revalidateQrCache(); // los modificadores se muestran en la Carta QR (tags qr-restaurant)

      let nextPos = (group.options[0]?.position ?? -1) + 1;
      const created = [];
      for (const it of items) {
        const opt = await prisma.modifierTemplateOption.create({
          data: {
            groupId,
            name: it.name || "Opcion",
            priceAdjustment: typeof it.price === "number" ? it.price : 0,
            position: nextPos++,
            toteatProductId: it.toteatId,
            toteatMappedAt: new Date(),
            toteatMappedBy: "manual",
          },
        });
        created.push(opt);
      }
      // Disparar traduccion en background del grupo (los nuevos options entran)
      import("@/lib/ai/translateContent").then(m => m.translateModifierGroup(groupId)).catch(() => {});
      return NextResponse.json({ created: created.length, options: created });
    }

    // Reorder groups within a template
    if (body.reorderGroups && Array.isArray(body.reorderGroups.ids) && body.reorderGroups.templateId) {
      const template = await prisma.modifierTemplate.findUnique({ where: { id: body.reorderGroups.templateId }, select: { restaurantId: true } });
      if (!template) return NextResponse.json({ error: "Template no encontrado" }, { status: 404 });
      await requireRestaurantForOwner(req, template.restaurantId);
      revalidateEcommerceCache({ id: template.restaurantId });

      await prisma.$transaction(
        body.reorderGroups.ids.map((id: string, position: number) =>
          prisma.modifierTemplateGroup.update({ where: { id }, data: { position } })
        )
      );
      return NextResponse.json({ success: true });
    }

    // Reorder options within a group
    if (body.reorderOptions && Array.isArray(body.reorderOptions.ids) && body.reorderOptions.groupId) {
      const group = await prisma.modifierTemplateGroup.findUnique({
        where: { id: body.reorderOptions.groupId },
        include: { template: { select: { restaurantId: true } } },
      });
      if (!group) return NextResponse.json({ error: "Grupo no encontrado" }, { status: 404 });
      await requireRestaurantForOwner(req, group.template.restaurantId);
      revalidateEcommerceCache({ id: group.template.restaurantId });
      revalidateQrCache(); // los modificadores se muestran en la Carta QR (tags qr-restaurant)

      await prisma.$transaction(
        body.reorderOptions.ids.map((id: string, position: number) =>
          prisma.modifierTemplateOption.update({ where: { id }, data: { position } })
        )
      );
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: "Parámetros inválidos" }, { status: 400 });
  } catch (e: any) {
    if (e.status) return authErrorResponse(e);
    console.error("[ModifierTemplates PUT]", e);
    return NextResponse.json({ error: "Error al actualizar" }, { status: 500 });
  }
}

// DELETE — delete template, group, or option
export async function DELETE(req: NextRequest) {
  const authErr = checkAdminAuth(req);
  if (authErr) return authErr;

  const body = await req.json();

  try {
    if (body.optionId) {
      const option = await prisma.modifierTemplateOption.findUnique({
        where: { id: body.optionId },
        include: { group: { include: { template: { select: { restaurantId: true } } } } },
      });
      if (!option) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
      await requireRestaurantForOwner(req, option.group.template.restaurantId);
      revalidateEcommerceCache({ id: option.group.template.restaurantId });
      await prisma.modifierTemplateOption.delete({ where: { id: body.optionId } });
      return NextResponse.json({ success: true });
    }

    if (body.groupId) {
      const group = await prisma.modifierTemplateGroup.findUnique({
        where: { id: body.groupId },
        include: { template: { select: { restaurantId: true } } },
      });
      if (!group) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
      await requireRestaurantForOwner(req, group.template.restaurantId);
      revalidateEcommerceCache({ id: group.template.restaurantId });
      revalidateQrCache(); // los modificadores se muestran en la Carta QR (tags qr-restaurant)
      await prisma.modifierTemplateGroup.delete({ where: { id: body.groupId } });
      return NextResponse.json({ success: true });
    }

    if (body.templateId) {
      const template = await prisma.modifierTemplate.findUnique({ where: { id: body.templateId }, select: { restaurantId: true, name: true } });
      if (!template) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
      await requireRestaurantForOwner(req, template.restaurantId);
      revalidateEcommerceCache({ id: template.restaurantId });
      await prisma.modifierTemplate.delete({ where: { id: body.templateId } });
      logActivity(template.restaurantId, "modifier_delete", { templateId: body.templateId, name: template.name });
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: "templateId, groupId o optionId requerido" }, { status: 400 });
  } catch (e: any) {
    if (e.status) return authErrorResponse(e);
    console.error("[ModifierTemplates DELETE]", e);
    return NextResponse.json({ error: "Error al eliminar" }, { status: 500 });
  }
}
