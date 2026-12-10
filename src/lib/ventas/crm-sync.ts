import { prisma } from "@/lib/prisma";

// El CRM de /ventas lista la tabla Lead. Los locales que se registraron directo en el panel (sin pasar por
// /subircarta ni por terreno) no tienen Lead: aquí se les crea uno, para que el CRM tenga a todos los
// locales de la base que tienen correo real (los de Google Maps no). Solo inserta (nunca modifica ni borra) y se salta los demos. Un lead por dueño.
let ultima = 0;
const CADA_MS = 10 * 60_000;

export async function sincronizarLocalesSinLead(): Promise<number> {
  if (Date.now() - ultima < CADA_MS) return 0;
  ultima = Date.now();
  try {
    const locales = await prisma.restaurant.findMany({
      where: { isDemo: false, NOT: { id: { startsWith: "qcdemo" } } },
      orderBy: { createdAt: "asc" },
      select: {
        name: true, slug: true, ownerId: true, createdAt: true, commune: true, subscriptionStatus: true,
        owner: { select: { email: true, name: true, whatsapp: true } },
      },
    });
    if (!locales.length) return 0;

    const leads = await prisma.lead.findMany({ select: { generatedSlug: true, convertedToOwnerId: true, email: true } });
    const slugs = new Set(leads.map((l) => l.generatedSlug).filter(Boolean));
    const duenos = new Set(leads.map((l) => l.convertedToOwnerId).filter(Boolean));
    const correos = new Set(leads.map((l) => (l.email || "").trim().toLowerCase()).filter(Boolean));

    const nuevos: Parameters<typeof prisma.lead.createMany>[0]["data"] = [];
    const vistos = new Set<string>();
    for (const r of locales) {
      const correo = (r.owner?.email || "").trim().toLowerCase();
      // Sin correo real (locales sacados de Google Maps, cuentas demo): no se suman al CRM.
      if (!correo.includes("@") || correo.endsWith(".invalid")) continue;
      const clave = r.ownerId || r.slug;
      if (slugs.has(r.slug) || (r.ownerId && duenos.has(r.ownerId)) || (correo && correos.has(correo)) || vistos.has(clave)) continue;
      vistos.add(clave);
      const paga = r.subscriptionStatus === "ACTIVE" || r.subscriptionStatus === "TRIALING";
      nuevos.push({
        localName: r.name,
        ownerName: r.owner?.name || "",
        email: correo,
        whatsapp: r.owner?.whatsapp || null,
        cartaType: "LINK",
        cartaStatus: "READY",
        generatedSlug: r.slug,
        convertedToOwnerId: r.ownerId,
        activated: true,
        activatedAt: r.createdAt,
        createdAt: r.createdAt,
        commune: r.commune,
        captureSource: "panel",
        crmStatus: paga ? "activo" : "registrado",
      });
    }
    if (!nuevos.length) return 0;
    const res = await prisma.lead.createMany({ data: nuevos });
    return res.count;
  } catch (e) {
    console.error("[crm-sync] no se pudieron sumar los locales sin lead", e);
    return 0;
  }
}
