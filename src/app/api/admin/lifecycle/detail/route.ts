import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkAdminAuth } from "@/lib/adminAuth";
import { LANZAMIENTO_DISENO, claveRecorrido, type SeguimientoRecorrido } from "@/lib/admin/avisoDiseno";

// Panel nuevo: quién vio el aviso del rediseño (seenRedesignAt, SQL crudo) y cómo le fue con el recorrido (PlatformSetting).
async function panelNuevo(restaurantId: string, ownerId: string | null, ownerName: string | null) {
  const desde = LANZAMIENTO_DISENO ? new Date(LANZAMIENTO_DISENO).getTime() : 0;
  const miembros = await prisma.teamMember.findMany({ where: { restaurantId, status: "ACTIVE" }, select: { id: true, name: true, role: true } }).catch(() => []);
  const personas: { tipo: "owner" | "member"; id: string; nombre: string; rol: string }[] = [
    ...(ownerId ? [{ tipo: "owner" as const, id: ownerId, nombre: ownerName || "Dueño", rol: "Dueño" }] : []),
    ...miembros.map((m) => ({ tipo: "member" as const, id: m.id, nombre: m.name, rol: String(m.role) })),
  ];
  if (!personas.length) return [];
  const vistos = new Map<string, Date | null>();
  try {
    if (ownerId) {
      const f = await prisma.$queryRaw<{ id: string; seenRedesignAt: Date | null }[]>`SELECT "id", "seenRedesignAt" FROM "RestaurantOwner" WHERE "id" = ${ownerId}`;
      for (const x of f) vistos.set(`o:${x.id}`, x.seenRedesignAt);
    }
    if (miembros.length) {
      const f = await prisma.$queryRaw<{ id: string; seenRedesignAt: Date | null }[]>`SELECT "id", "seenRedesignAt" FROM "TeamMember" WHERE "id" = ANY(${miembros.map((m) => m.id)})`;
      for (const x of f) vistos.set(`m:${x.id}`, x.seenRedesignAt);
    }
  } catch { /* columna sin migrar */ }
  const filas = await prisma.platformSetting.findMany({ where: { key: { in: personas.map((p) => claveRecorrido(p.tipo, p.id)) } } }).catch(() => []);
  const rec = new Map(filas.map((f) => { let v: SeguimientoRecorrido = {}; try { v = f.value ? JSON.parse(f.value) : {}; } catch {} return [f.key, v] as const; }));
  return personas.map((p) => {
    const visto = vistos.get(`${p.tipo === "owner" ? "o" : "m"}:${p.id}`);
    return {
      nombre: p.nombre, rol: p.rol,
      vioEn: visto && new Date(visto).getTime() >= desde ? new Date(visto).toISOString() : null,
      recorrido: rec.get(claveRecorrido(p.tipo, p.id)) || null,
    };
  }).filter((p, i) => i === 0 || p.vioEn || p.recorrido); // el dueño siempre; del equipo, solo quien lo vio
}

/**
 * Lazy-load detail data for a single lifecycle row (expanded view).
 * Called only when the user clicks to expand a row — not on initial page load.
 */
export async function GET(req: NextRequest) {
  const authErr = checkAdminAuth(req);
  if (authErr) return authErr;

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id requerido" }, { status: 400 });

  const ninetyDaysAgo = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);

  // Handle orphan leads (id = "lead-{leadId}")
  if (id.startsWith("lead-")) {
    const leadId = id.replace("lead-", "");
    const lead = await prisma.lead.findUnique({
      where: { id: leadId },
      select: { events: true, email: true },
    });
    if (!lead) return NextResponse.json({ error: "Lead no encontrado" }, { status: 404 });

    const emailsSent = lead.email
      ? await prisma.emailLog.findMany({
          where: { to: lead.email, createdAt: { gte: ninetyDaysAgo } },
          select: { purpose: true, status: true, openedAt: true, clickedAt: true, createdAt: true },
          orderBy: { createdAt: "desc" },
          take: 10,
        })
      : [];

    return NextResponse.json({
      recentActivity: [],
      emailsSent: emailsSent.map(e => ({
        purpose: e.purpose, status: e.status,
        openedAt: e.openedAt?.toISOString() || null,
        clickedAt: e.clickedAt?.toISOString() || null,
        createdAt: e.createdAt.toISOString(),
      })),
      leadEvents: Array.isArray(lead.events) ? lead.events : [],
    });
  }

  // Regular restaurant
  const restaurant = await prisma.restaurant.findUnique({
    where: { id },
    select: { owner: { select: { email: true, name: true } }, ownerId: true, slug: true },
  });
  if (!restaurant) return NextResponse.json({ error: "Restaurante no encontrado" }, { status: 404 });

  // Fetch lead for lead events
  const lead = restaurant.slug
    ? await prisma.lead.findFirst({
        where: { generatedSlug: restaurant.slug },
        select: { events: true },
      })
    : null;

  const [recentActivity, emailsSent, panel] = await Promise.all([
    prisma.panelActivity.findMany({
      where: { restaurantId: id },
      select: { action: true, details: true, createdAt: true },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
    restaurant.owner?.email
      ? prisma.emailLog.findMany({
          where: { to: restaurant.owner.email, createdAt: { gte: ninetyDaysAgo } },
          select: { purpose: true, status: true, openedAt: true, clickedAt: true, createdAt: true },
          orderBy: { createdAt: "desc" },
          take: 10,
        })
      : Promise.resolve([]),
    panelNuevo(id, restaurant.ownerId, restaurant.owner?.name || null).catch(() => []),
  ]);

  return NextResponse.json({
    recentActivity: recentActivity.map(a => ({
      action: a.action,
      details: a.details,
      createdAt: a.createdAt.toISOString(),
    })),
    emailsSent: emailsSent.map(e => ({
      purpose: e.purpose, status: e.status,
      openedAt: e.openedAt?.toISOString() || null,
      clickedAt: e.clickedAt?.toISOString() || null,
      createdAt: e.createdAt.toISOString(),
    })),
    leadEvents: Array.isArray(lead?.events) ? lead.events : [],
    panelNuevo: panel,
  });
}
