import { NextRequest, NextResponse } from "next/server";
import { assertOwnership } from "@/lib/ecommerce/panelAuth";
import { avisosCache, marcarVistos, vistos, type Aviso } from "@/lib/notificaciones";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const idsDe = (s: string | null) => (s || "").split(",").map((x) => x.trim()).filter(Boolean).slice(0, 30);
const esEquipo = (req: NextRequest) => (req.cookies.get("panel_id")?.value || "").startsWith("tm_");

async function permitidos(req: NextRequest, ids: string[]) {
  // En paralelo (antes una sucursal tras otra: con varias, la campana y la página esperaban de más).
  const res = await Promise.all(ids.map((id) => assertOwnership(req, id).catch(() => false)));
  return ids.filter((_, i) => res[i]);
}

/**
 * GET /api/panel/notificaciones?ids=a,b[&lista=1]
 * → { porLocal: { [id]: { n, urgente } }, items?: (Aviso & { restaurantId, leido })[] }
 * n = avisos sin leer de esa sucursal. Los avisos de pago (soloDueno) no se le muestran al equipo.
 */
export async function GET(req: NextRequest) {
  const ids = await permitidos(req, idsDe(req.nextUrl.searchParams.get("ids")));
  if (!ids.length) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const equipo = esEquipo(req);
  const [todos, vis] = await Promise.all([Promise.all(ids.map((id) => avisosCache(id))), vistos(ids)]);
  const porLocal: Record<string, { n: number; urgente: boolean }> = {};
  const items: (Aviso & { restaurantId: string; leido: boolean })[] = [];
  ids.forEach((id, i) => {
    const av = todos[i].filter((a) => !(equipo && a.soloDueno));
    const v = vis.get(id) || new Set<string>();
    const nuevos = av.filter((a) => !v.has(a.id));
    porLocal[id] = { n: nuevos.length, urgente: nuevos.some((a) => a.nivel === "urgente") };
    for (const a of av) items.push({ ...a, restaurantId: id, leido: v.has(a.id) });
  });
  // La lista va siempre (es liviana): así la campana se abre al instante con lo que trajo el conteo.
  // Clientes recuperados de las últimas 48 h van primero (dueño, dic 2026): es la noticia de plata recuperada
  // que más le importa al dueño (y la que se luce al mostrar la demo), por sobre insumos o encuestas.
  const prio = (a: Aviso) => (a.id.startsWith("rec-") && Date.now() - new Date(a.at).getTime() < 48 * 3600e3 ? 1 : 0);
  items.sort((a, b) => prio(b) - prio(a) || String(b.at).localeCompare(String(a.at)));
  return NextResponse.json({ porLocal, items: items.slice(0, 60) });
}

/** POST { porLocal: { [restaurantId]: string[] } } → marca como leídos los avisos que se mostraron. */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const limpio: Record<string, string[]> = {};
  if (body?.todos === true && Array.isArray(body.ids)) {
    // «Marcar todas como leídas» (y al abrir la campana): todo lo que hoy hay en esas sucursales, se muestre o no.
    const ids = await permitidos(req, (body.ids as unknown[]).filter((x): x is string => typeof x === "string").slice(0, 30));
    const todos = await Promise.all(ids.map((id) => avisosCache(id)));
    ids.forEach((id, i) => { limpio[id] = todos[i].map((a) => a.id); });
  } else {
    const pl = body?.porLocal && typeof body.porLocal === "object" ? (body.porLocal as Record<string, unknown>) : {};
    const ids = await permitidos(req, Object.keys(pl).slice(0, 30));
    for (const id of ids) if (Array.isArray(pl[id])) limpio[id] = (pl[id] as unknown[]).filter((x): x is string => typeof x === "string");
  }
  const panelId = req.cookies.get("panel_id")?.value || null;
  try {
    const n = await marcarVistos(limpio, panelId && !panelId.startsWith("tm_") && panelId !== "demo" ? panelId : null);
    return NextResponse.json({ ok: true, marcados: n });
  } catch (e) {
    console.error("[notificaciones POST]", e);
    return NextResponse.json({ error: "No se pudieron marcar" }, { status: 500 });
  }
}
