import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSellerFromRequest } from "@/lib/ventas/session";
import { VENTAS_RID, ocultoEnActividad, rangoDiaChile, hoyChile } from "@/lib/ventas/actividad";
import { estadoCrm } from "@/lib/ventas/crm";

export const runtime = "nodejs";

const TIPOS = new Set(["vista", "clic", "link", "fin"]);
const s = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : undefined);

/** POST /api/ventas/actividad — el navegador del vendedor manda en lote lo que hizo (páginas, clics, llamadas,
 *  WhatsApp, links). Body: { ev: [{ t, p, q?, l?, h?, k?, ms?, at }] }. Máx. 40 por envío. */
export async function POST(req: NextRequest) {
  const seller = await getSellerFromRequest(req);
  if (!seller) return NextResponse.json({ ok: false }, { status: 401 });
  const txt = await req.text().catch(() => "");
  let body: { ev?: unknown } = {};
  try { body = JSON.parse(txt || "{}"); } catch { return NextResponse.json({ ok: false }, { status: 400 }); }
  const ev = Array.isArray(body.ev) ? body.ev.slice(0, 40) : [];
  const now = Date.now();
  const data = ev
    .filter((e): e is Record<string, unknown> => !!e && typeof e === "object" && TIPOS.has(String((e as Record<string, unknown>).t)))
    .map((e) => {
      const at = Number(e.at);
      const createdAt = new Date(Number.isFinite(at) ? Math.min(now, Math.max(now - 30 * 60 * 1000, at)) : now);
      const ms = Number(e.ms);
      const details: Record<string, unknown> = { sellerId: seller.id, p: s(e.p, 200) };
      if (e.q) details.q = s(e.q, 200);
      if (e.l) details.l = s(e.l, 80);
      if (e.h) details.h = s(e.h, 300);
      if (e.k) details.k = s(e.k, 20);
      if (Number.isFinite(ms) && ms > 0) details.ms = Math.min(Math.round(ms), 4 * 3600 * 1000);
      return { restaurantId: VENTAS_RID, action: `ventas_${e.t}`, details: details as object, createdAt };
    });
  if (data.length) await prisma.panelActivity.createMany({ data }).catch(() => {});
  return NextResponse.json({ ok: true });
}

type Item = { at: string; sellerId: string; tipo: string; texto: string; leadId?: string; lead?: string; extra?: string };

/** GET /api/ventas/actividad?dia=YYYY-MM-DD — registro de actividad de todos los vendedores ese día (solo ADMIN). */
export async function GET(req: NextRequest) {
  const me = await getSellerFromRequest(req);
  if (!me || me.role !== "ADMIN") return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const diaQ = req.nextUrl.searchParams.get("dia") || "";
  const dia = /^\d{4}-\d{2}-\d{2}$/.test(diaQ) ? diaQ : hoyChile();
  const { desde, hasta } = rangoDiaChile(dia);
  const rango = { gte: desde, lt: hasta };

  const [sellers, acts, evs, creados] = await Promise.all([
    prisma.seller.findMany({ orderBy: { createdAt: "asc" }, select: { id: true, name: true, role: true, active: true, lastLoginAt: true } }),
    prisma.panelActivity.findMany({ where: { restaurantId: VENTAS_RID, createdAt: rango }, select: { action: true, details: true, createdAt: true }, orderBy: { createdAt: "asc" }, take: 8000 }),
    prisma.leadEvent.findMany({ where: { sellerId: { not: null }, createdAt: rango }, select: { leadId: true, type: true, chapter: true, durationMs: true, payload: true, sellerId: true, createdAt: true }, orderBy: { createdAt: "asc" }, take: 4000 }),
    prisma.lead.findMany({ where: { sellerId: { not: null }, createdAt: rango }, select: { id: true, localName: true, sellerId: true, createdAt: true } }),
  ]);

  // Locales mencionados (por URL o por evento) → nombre.
  const ids = new Set<string>();
  const idDePath = (p: string) => { const m = p.match(/^\/ventas\/(?:crm\/)?([a-z0-9]{20,})/i); return m ? m[1] : null; };
  for (const a of acts) { const p = String((a.details as Record<string, unknown> | null)?.p || ""); const id = idDePath(p); if (id) ids.add(id); }
  for (const e of evs) ids.add(e.leadId);
  const notasLeads = [...new Set(evs.filter((e) => e.type === "note").map((e) => e.leadId))];
  const leads = ids.size ? await prisma.lead.findMany({ where: { id: { in: [...ids] } }, select: { id: true, localName: true, crmNotes: true } }) : [];
  const nombre = new Map(leads.map((l) => [l.id, l.localName]));

  // Vendedores ocultos de la pantalla de actividad (p. ej. Alfredo): no se muestran ni sus registros.
  const ocultos = new Set(sellers.filter((x) => ocultoEnActividad(x.name)).map((x) => x.id));
  const items: Item[] = [];
  const push = (it: Item) => items.push(it);

  for (const a of acts) {
    const d = (a.details || {}) as Record<string, string | number | undefined>;
    const sid = String(d.sellerId || "");
    if (!sid) continue;
    const p = String(d.p || ""), q = String(d.q || "");
    const lid = idDePath(p) || undefined;
    const lead = lid ? nombre.get(lid) || "local" : undefined;
    const at = a.createdAt.toISOString();
    if (a.action === "ventas_login") push({ at, sellerId: sid, tipo: "login", texto: "Inició sesión en Ventas" });
    else if (a.action === "ventas_vista") push({ at, sellerId: sid, tipo: tipoVista(p), texto: textoVista(p, q, lead), leadId: lid, lead });
    else if (a.action === "ventas_clic") push({ at, sellerId: sid, tipo: "clic", texto: `Tocó «${d.l || "botón"}»`, leadId: lid, lead, extra: textoVista(p, q, lead) });
    else if (a.action === "ventas_link") {
      const k = String(d.k || "link");
      const txt = k === "llamada" ? "Llamó" : k === "whatsapp" ? "Abrió WhatsApp" : k === "correo" ? "Abrió correo" : "Abrió un link";
      const h = String(d.h || "");
      const dest = k === "llamada" ? h.replace(/^tel:/, "") : k === "whatsapp" ? (h.match(/(?:wa\.me\/|phone=)(\+?\d+)/)?.[1] || "") : k === "correo" ? h.replace(/^mailto:/, "").split("?")[0] : h.replace(/^https?:\/\//, "").slice(0, 80);
      push({ at, sellerId: sid, tipo: k, texto: `${txt}${dest ? ` · ${dest}` : ""}`, leadId: lid, lead, extra: d.l ? `«${d.l}»` : undefined });
    }
    // «Cerró o dejó Ventas en segundo plano» ya no se muestra (dueño, dic 2026: «no me interesa»). Se sigue guardando.
  }

  const CAP: Record<string, string> = { inicio: "Inicio", carta: "Carta", loyalty: "Fidelización", ecommerce: "Tienda online", pos: "POS", planes: "Planes" };
  for (const e of evs) {
    const sid = e.sellerId!;
    const at = e.createdAt.toISOString();
    const lead = nombre.get(e.leadId) || "local";
    const pl = (e.payload || {}) as Record<string, unknown>;
    if (e.type === "status_changed") push({ at, sellerId: sid, tipo: "estado", texto: `Cambió el estado: ${estadoCrm(String(pl.from || "")).label} → ${estadoCrm(String(pl.to || "")).label}`, leadId: e.leadId, lead });
    else if (e.type === "note") {
      const n = leads.find((l) => l.id === e.leadId)?.crmNotes as unknown[] | undefined;
      const nota = (n || []).map((x) => x as Record<string, unknown>).filter((x) => x.sellerId === sid && Math.abs(new Date(String(x.ts)).getTime() - e.createdAt.getTime()) < 5000)[0];
      push({ at, sellerId: sid, tipo: "nota", texto: "Dejó una nota", leadId: e.leadId, lead, extra: nota?.text ? String(nota.text).slice(0, 400) : undefined });
    } else if (e.type === "demo_started") push({ at, sellerId: sid, tipo: "demo", texto: "Empezó la demo (guión de ventas)", leadId: e.leadId, lead });
    else if (e.type === "chapter_viewed") push({ at, sellerId: sid, tipo: "demo", texto: `Demo: mostró «${CAP[e.chapter || ""] || e.chapter}»${e.durationMs ? ` · ${dur(e.durationMs)}` : ""}`, leadId: e.leadId, lead });
    else if (e.type === "email_sent") push({ at, sellerId: sid, tipo: "correo", texto: "Envió un correo al local", leadId: e.leadId, lead });
    else if (e.type === "captured") continue; // se muestra abajo como «Creó el local»
    else push({ at, sellerId: sid, tipo: "otro", texto: e.type.replace(/_/g, " "), leadId: e.leadId, lead });
  }
  for (const l of creados) push({ at: l.createdAt.toISOString(), sellerId: l.sellerId!, tipo: "nuevo", texto: "Creó un local nuevo", leadId: l.id, lead: l.localName });
  void notasLeads;

  items.sort((a, b) => (a.at < b.at ? 1 : -1));
  // La actividad propia no se muestra (dueño, dic 2026): quien mira Equipo › Actividad ve solo a los demás.
  return NextResponse.json({
    dia,
    sellers: sellers.filter((x) => x.id !== me.id && !ocultoEnActividad(x.name)).map((x) => ({ id: x.id, name: x.name, role: x.role, active: x.active, lastLoginAt: x.lastLoginAt?.toISOString() ?? null })),
    items: items.filter((i) => i.sellerId !== me.id && !ocultos.has(i.sellerId)).slice(0, 3000),
  });
}

const dur = (ms: number) => (ms < 60000 ? `${Math.round(ms / 1000)} s` : `${Math.round(ms / 60000)} min`);

function tipoVista(p: string) {
  if (p.startsWith("/ventas/calculadora")) return "calculadora";
  if (/\/demo/.test(p)) return "demo";
  if (p.startsWith("/ventas/crm")) return "crm";
  return "vista";
}

function textoVista(p: string, q: string, lead?: string) {
  const L = lead ? `«${lead}»` : "un local";
  if (p === "/ventas" || p === "/ventas/") return "Entró a Mis locales";
  if (p.startsWith("/ventas/calculadora")) return "Usó la Calculadora";
  if (p.startsWith("/ventas/comparador")) return "Usó el Comparador de precios";
  if (p === "/ventas/crm") { const ver = new URLSearchParams(q).get("ver"); return `Entró al CRM${ver && ver !== "todos" ? ` (${ver.replace(/-/g, " ")})` : ""}`; }
  if (p.startsWith("/ventas/crm/")) return `Abrió la ficha CRM de ${L}`;
  if (p.startsWith("/ventas/nuevo")) return "Entró a crear un local nuevo";
  if (p.startsWith("/ventas/equipo")) return "Entró a Equipo";
  if (p.startsWith("/ventas/demo-ficticia")) return "Abrió la demo de muestra";
  if (/\/demo/.test(p)) return `Abrió la demo (guión) de ${L}`;
  if (/\/armando/.test(p)) return `Vio cómo se arma la carta de ${L}`;
  if (/\/revision/.test(p)) return `Revisó la carta de ${L}`;
  if (lead) return `Abrió el local ${L}`;
  return `Entró a ${p}`;
}
