import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSellerFromRequest } from "@/lib/ventas/session";
import { buscarLocal, ubicacionLead, ubicarDireccion, type Hallazgo } from "@/lib/ventas/crm-ubicacion";

export const runtime = "nodejs";
export const maxDuration = 60;

/** POST /api/ventas/crm/ubicar — «Buscar direcciones en Google» del mapa del CRM (dueño, dic 2026). Solo ADMIN.
 *  Body: { ids: string[] } (de a pocos; la pantalla los manda en tandas y muestra el avance).
 *  Por cada local sin ubicación: si tiene una dirección escrita la ubica en el mapa; si no, lo busca en Google por su
 *  nombre y comuna, y solo guarda la dirección si el nombre que encontró Google calza con el del local.
 *  Lo encontrado se guarda como una nota «address» más (no se borra ni se cambia nada de lo que ya tenía). */
export async function POST(req: NextRequest) {
  const seller = await getSellerFromRequest(req);
  if (!seller) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (seller.role !== "ADMIN") return NextResponse.json({ error: "Solo un administrador puede hacer esto" }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  const ids = (Array.isArray(b.ids) ? b.ids : []).filter((x: unknown): x is string => typeof x === "string").slice(0, 8);
  if (!ids.length) return NextResponse.json({ resultados: [] });

  const leads = await prisma.lead.findMany({
    where: { id: { in: ids }, crmStatus: { not: "eliminado" } },
    select: { id: true, localName: true, commune: true, city: true, crmNotes: true, generatedSlug: true },
  });
  const slugs = leads.map((l) => l.generatedSlug).filter((s): s is string => !!s);
  const locales = slugs.length ? await prisma.restaurant.findMany({ where: { slug: { in: slugs } }, select: { slug: true, address: true, lat: true, lng: true } }) : [];
  const porSlug = new Map(locales.map((r) => [r.slug, r]));

  const resultados: { id: string; ok: boolean; texto?: string; motivo?: string }[] = [];
  for (const l of leads) {
    const u = ubicacionLead(l.crmNotes, l.generatedSlug ? porSlug.get(l.generatedSlug) : null);
    if (u.lat != null) { resultados.push({ id: l.id, ok: true, texto: u.texto, motivo: "ya tenía" }); continue; }
    let h: Hallazgo | null = null, como = "";
    try {
      if (u.texto.length >= 5) { h = await ubicarDireccion(u.texto); como = "dirección"; }
      if (!h && l.localName?.trim()) { h = await buscarLocal(l.localName.trim(), l.commune || l.city || "", l.commune || ""); como = "nombre"; }
    } catch (e) {
      // Sin llave o Google caído: se corta la tanda y la pantalla muestra el error.
      return NextResponse.json({ error: (e as Error).message, resultados }, { status: 502 });
    }
    if (!h) { resultados.push({ id: l.id, ok: false, motivo: "No apareció en Google" }); continue; }
    const ts = new Date().toISOString();
    const texto = como === "dirección" ? u.texto : h.texto;
    await prisma.lead.update({
      where: { id: l.id },
      data: {
        crmNotes: { push: { kind: "address", value: texto, text: como === "dirección" ? `Dirección ubicada en el mapa: ${texto}` : `Dirección encontrada en Google («${h.nombre}»): ${texto}`, ts, by: "Búsqueda en Google", lat: h.lat, lng: h.lng, ...(h.placeId ? { placeId: h.placeId } : {}), fuente: "google" } },
        ...(h.comuna && !l.commune ? { commune: h.comuna.slice(0, 60) } : {}),
      },
    });
    resultados.push({ id: l.id, ok: true, texto });
  }
  return NextResponse.json({ resultados });
}
