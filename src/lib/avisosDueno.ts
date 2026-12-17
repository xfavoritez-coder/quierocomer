// Correos al dueño de QuieroComer (pedido del dueño, dic 2026): cada vez que un cliente
//   · activa una prueba gratis de 7 días (de un módulo, o la de la landing al confirmar su correo),
//   · se registra solo desde fuera (formularios de quierocomer.com, sin vendedor), o
//   · paga un plan (cualquier camino: pago online, conjunto, automático, suscripción).
// No toca la lógica de pagos ni de registro: lee lo que esos caminos ya dejan anotado y lo revisa un cron
// cada 10 minutos. Cada aviso se manda una sola vez (candado en PlatformSetting «avisodueno:<id>»).
import { prisma } from "@/lib/prisma";
import { sendAdminEmail } from "@/lib/email/sendAdminEmail";
import { ACCION_PENDIENTE, type ItemPlan } from "@/lib/billing/planNuevo";
import { nombreItem } from "@/lib/precios/catalogo";
import { MODULOS_PRUEBA } from "@/lib/pruebas";

const PARA = "xfavoritez@gmail.com";
const CURSOR = "avisodueno:cursor";
const BASE = "https://quierocomer.com";

const NOMBRE_MODULO: Record<string, string> = {
  "tienda-online": "Tienda online", "punto-de-venta": "Punto de venta", inventario: "Inventario",
  finanzas: "Finanzas", "pedidos-whatsapp": "Pedidos por WhatsApp", repartidores: "Repartidores",
  "recuperacion-de-clientes": "Campañas y recuperación", "carta-inteligente": "Carta inteligente", reservas: "Reservas",
};

export type Aviso = {
  id: string; tipo: "prueba" | "registro" | "pago" | "solicitud"; at: Date;
  titulo: string; local: string; filas: [string, string][]; monto?: number; href: string;
  /** Comuna del local (dueño, dic 2026: «que diga la comuna»), bajo el nombre. */
  lugar?: string;
  /** Servicios contratados, en lista ordenada (planes primero, luego los extras). */
  servicios?: { nombre: string; plan: boolean }[];
  /** Texto del botón (por defecto «Ver en el superadmin»). */
  boton?: string;
};

const esc = (x: string) => x.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] as string));
const pesos = (n: number) => `$${Math.round(n).toLocaleString("es-CL")}`;
const hora = (d: Date) => d.toLocaleString("es-CL", { timeZone: "America/Santiago", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

const ETIQUETA: Record<Aviso["tipo"], { txt: string; bg: string; fg: string }> = {
  pago: { txt: "Pago recibido", bg: "#ECFDF5", fg: "#047857" },
  prueba: { txt: "Prueba gratis", bg: "#FFF7E0", fg: "#B45309" },
  registro: { txt: "Nuevo registro", bg: "#EFF6FF", fg: "#1D4ED8" },
  solicitud: { txt: "Solicitud de conexión", bg: "#F5F3FF", fg: "#6D28D9" },
};

/** Bloque «Servicios contratados»: una fila por servicio, los planes con su etiqueta y los extras debajo. */
function servicios(xs?: { nombre: string; plan: boolean }[]): string {
  if (!xs?.length) return "";
  const orden = [...xs.filter((x) => x.plan), ...xs.filter((x) => !x.plan)];
  const filas = orden.map((x, i) => `
      <tr><td style="padding:9px 12px;${i ? "border-top:1px solid #F3E7C6;" : ""}font-size:14px;color:#57534E">
        <span style="display:inline-block;width:18px;height:18px;line-height:18px;border-radius:50%;background:#FFF4D6;color:#A86E00;font-size:11px;font-weight:800;text-align:center;margin-right:9px;vertical-align:middle">✓</span><span style="vertical-align:middle;${x.plan ? "font-weight:700" : ""}">${esc(x.nombre)}</span>
      </td><td align="right" style="padding:9px 12px;${i ? "border-top:1px solid #F3E7C6;" : ""}font-size:11px;font-weight:700;color:${x.plan ? "#A86E00" : "#A8A29E"};text-transform:uppercase;letter-spacing:.04em;white-space:nowrap">${x.plan ? "Plan" : "Extra"}</td></tr>`).join("");
  return `<p style="margin:0 0 8px;font-size:12px;font-weight:700;color:#A8A29E;text-transform:uppercase;letter-spacing:.06em">Servicios contratados · ${orden.length}</p>
    <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#FFFBF0;border:1px solid #F7DD9A;border-radius:12px;margin:0 0 18px;border-collapse:separate">${filas}
    </table>`;
}

export function correoAviso(a: Aviso): string {
  const e = ETIQUETA[a.tipo];
  const filas = a.filas.filter(([, v]) => v).map(([k, v]) => `
    <tr><td style="padding:9px 0;border-top:1px solid #F0EEE9;font-size:13px;color:#A8A29E;width:38%;vertical-align:top">${esc(k)}</td>
    <td style="padding:9px 0;border-top:1px solid #F0EEE9;font-size:14px;color:#57534E;vertical-align:top">${esc(v)}</td></tr>`).join("");
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#F7F5F0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#57534E">
<table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#F7F5F0"><tr><td align="center" style="padding:32px 16px">
<table width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:480px">
  <tr><td style="padding:0 4px 16px;font-size:14px;font-weight:700;color:#57534E">
    <span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:#FEAC01;margin-right:6px;vertical-align:middle"></span>QuieroComer
  </td></tr>
  <tr><td style="background:#FFFFFF;border:1px solid #ECE9E2;border-radius:16px;padding:28px 26px">
    <span style="display:inline-block;padding:4px 10px;border-radius:999px;background:${e.bg};color:${e.fg};font-size:12px;font-weight:700">${e.txt}</span>
    <h1 style="margin:14px 0 ${a.lugar ? "2px" : "4px"};font-size:21px;line-height:1.3;color:#57534E">${esc(a.local)}</h1>
    ${a.lugar ? `<p style="margin:0 0 6px;font-size:14px;color:#A86E00;font-weight:600">${esc(a.lugar)}</p>` : ""}
    <p style="margin:0 0 ${a.monto != null ? "16px" : "20px"};font-size:14px;color:#78716C">${esc(a.titulo)}</p>
    ${a.monto != null ? `<p style="margin:0 0 20px;font-size:30px;font-weight:800;color:#57534E;letter-spacing:-.5px">${pesos(a.monto)}<span style="font-size:13px;font-weight:500;color:#A8A29E"> IVA incl.</span></p>` : ""}
    ${servicios(a.servicios)}
    <table width="100%" cellpadding="0" cellspacing="0" border="0">${filas}
      <tr><td style="padding:9px 0;border-top:1px solid #F0EEE9;font-size:13px;color:#A8A29E">Cuándo</td>
      <td style="padding:9px 0;border-top:1px solid #F0EEE9;font-size:14px;color:#57534E">${esc(hora(a.at))}</td></tr>
    </table>
    <a href="${a.href}" style="display:inline-block;margin-top:22px;padding:11px 18px;border-radius:10px;background:#FEAC01;color:#fff;font-size:14px;font-weight:700;text-decoration:none">${esc(a.boton || "Ver en el superadmin")}</a>
  </td></tr>
  <tr><td style="padding:14px 4px 0;font-size:11px;color:#A8A29E">Aviso automático de QuieroComer.</td></tr>
</table></td></tr></table></body></html>`;
}

async function locales(ids: string[]) {
  const rs = ids.length ? await prisma.restaurant.findMany({
    where: { id: { in: [...new Set(ids)] } },
    select: { id: true, name: true, slug: true, isInternal: true, commune: true, owner: { select: { name: true, email: true, whatsapp: true } } },
  }) : [];
  return new Map(rs.map((r) => [r.id, r]));
}

/** Lo que pasó entre `desde` y `hasta`. */
export async function avisosEntre(desde: Date, hasta: Date): Promise<Aviso[]> {
  const out: Aviso[] = [];
  const rango = { gt: desde, lte: hasta };

  // 1) Pagos de plan.
  const pagos = await prisma.panelActivity.findMany({ where: { action: "payment_received", createdAt: rango }, select: { id: true, restaurantId: true, createdAt: true, details: true } });
  // 2) Pruebas de módulos (la clave «prueba:<local>» cambia al activar; se revisa cada módulo por su inicio).
  const pruebas = await prisma.platformSetting.findMany({ where: { key: { startsWith: "prueba:" }, updatedAt: rango } });
  // 3) Registros desde fuera (sin vendedor) y pruebas de la landing al confirmar el correo.
  const leads = await prisma.lead.findMany({
    where: { sellerId: null, convertedToOwnerId: { not: null }, OR: [{ createdAt: rango }, { activatedAt: rango }] },
    select: { id: true, localName: true, ownerName: true, email: true, whatsapp: true, city: true, captureSource: true, generatedSlug: true, createdAt: true, activated: true, activatedAt: true },
  });

  const rids = [...pagos.map((p) => p.restaurantId), ...pruebas.map((p) => p.key.slice(7))];
  const L = await locales(rids);

  for (const p of pagos) {
    const r = L.get(p.restaurantId);
    if (!r || r.isInternal) continue;
    const d = (p.details || {}) as { plan?: string; amountGross?: number; method?: string; source?: string; token?: string; periodEnd?: string };
    let servs: { nombre: string; plan: boolean }[] = [];
    if (d.token) {
      const pend = await prisma.panelActivity.findFirst({ where: { action: ACCION_PENDIENTE, details: { path: ["token"], equals: d.token } }, select: { details: true } }).catch(() => null);
      const items = ((pend?.details as { items?: ItemPlan[] } | null)?.items || []);
      servs = items.map((i) => ({ nombre: nombreItem(i.itemId), plan: i.itemType === "plan" }));
    }
    out.push({
      id: `pago-${p.id}`, tipo: "pago", at: p.createdAt, local: r.name, lugar: r.commune || undefined, monto: Number(d.amountGross) || 0,
      titulo: d.plan || "Pago del plan", servicios: servs,
      filas: [["Medio", d.method || (d.source === "subscription" ? "Suscripción Flow" : "Pago online")],
        ["Pagado hasta", d.periodEnd ? new Date(d.periodEnd).toLocaleDateString("es-CL", { timeZone: "America/Santiago", day: "numeric", month: "long", year: "numeric" }) : ""],
        ["Dueño", [r.owner?.name, r.owner?.email].filter(Boolean).join(" · ")]],
      href: `${BASE}/admin/locales?local=${encodeURIComponent(r.id)}`,
    });
  }

  for (const s of pruebas) {
    const rid = s.key.slice(7);
    const r = L.get(rid);
    if (!r || r.isInternal) continue;
    let g: Record<string, { inicio?: string; fin?: string }> = {};
    try { g = JSON.parse(s.value || "{}"); } catch { continue; }
    for (const m of MODULOS_PRUEBA) {
      const pr = g[m];
      const ini = pr?.inicio ? new Date(pr.inicio) : null;
      if (!ini || !(ini > desde && ini <= hasta)) continue;
      out.push({
        id: `prueba-${rid}-${m}-${pr!.inicio}`, tipo: "prueba", at: ini, local: r.name, lugar: r.commune || undefined,
        titulo: `Activó la prueba gratis de 7 días de ${NOMBRE_MODULO[m] || m}`,
        filas: [["Módulo", NOMBRE_MODULO[m] || m], ["Termina", pr!.fin ? new Date(pr!.fin).toLocaleDateString("es-CL", { timeZone: "America/Santiago", day: "numeric", month: "long" }) : ""],
          ["Dueño", [r.owner?.name, r.owner?.email].filter(Boolean).join(" · ")], ["WhatsApp", r.owner?.whatsapp || ""]],
        href: `${BASE}/admin/locales?local=${encodeURIComponent(rid)}`,
      });
    }
  }

  for (const l of leads) {
    const fila: [string, string][] = [["Dueño", l.ownerName], ["Correo", l.email], ["WhatsApp", l.whatsapp || ""], ["Ciudad", l.city || ""],
      ["Llegó por", l.captureSource === "landing" ? "Prueba 7 días · quierocomer.com" : "Registro web"]];
    const href = `${BASE}/admin/leads`;
    if (l.createdAt > desde && l.createdAt <= hasta) {
      out.push({ id: `registro-${l.id}`, tipo: "registro", at: l.createdAt, local: l.localName,
        titulo: l.captureSource === "landing" ? "Dejó sus datos en quierocomer.com y empezó su prueba gratis de 7 días" : "Se registró desde la web", filas: fila, href });
    }
    if (l.captureSource === "landing" && l.activated && l.activatedAt && l.activatedAt > desde && l.activatedAt <= hasta) {
      out.push({ id: `pruebaweb-${l.id}`, tipo: "prueba", at: l.activatedAt, local: l.localName, titulo: "Confirmó su correo y empezó la prueba gratis de 7 días", filas: fila, href });
    }
  }
  return out.sort((a, b) => a.at.getTime() - b.at.getTime());
}

/** El cron: manda lo nuevo desde la última revisión (la primera vez, solo lo de los últimos 15 minutos). */
export async function revisarAvisosDueno(): Promise<{ enviados: number; revisados: number }> {
  const hasta = new Date();
  const c = await prisma.platformSetting.findUnique({ where: { key: CURSOR } });
  const prev = c?.value ? new Date(c.value) : null;
  // Nunca más de 2 días atrás (si el cron estuvo apagado, no se manda un alud de correos viejos).
  const desde = prev && !isNaN(prev.getTime()) && hasta.getTime() - prev.getTime() < 2 * 864e5 ? prev : new Date(hasta.getTime() - 15 * 60e3);
  const avisos = await avisosEntre(desde, hasta);
  let enviados = 0;
  for (const a of avisos) {
    try { await prisma.platformSetting.create({ data: { key: `avisodueno:${a.id}`.slice(0, 190), value: a.at.toISOString() } }); }
    catch { continue; } // ya se avisó
    try {
      const asunto = a.tipo === "pago" ? `💰 ${a.local}${a.lugar ? ` (${a.lugar})` : ""} pagó ${pesos(a.monto || 0)}` : a.tipo === "prueba" ? `🧪 ${a.local} activó una prueba gratis` : a.titulo.includes("quierocomer.com") ? `✨ Nueva prueba gratis desde la web: ${a.local}` : `✨ Nuevo registro: ${a.local}`;
      await sendAdminEmail({ to: PARA, subject: asunto, html: correoAviso(a), purpose: `aviso_dueno_${a.tipo}` });
      enviados++;
    } catch (e) { console.error("[avisosDueno]", a.id, e); }
  }
  await prisma.platformSetting.upsert({ where: { key: CURSOR }, update: { value: hasta.toISOString() }, create: { key: CURSOR, value: hasta.toISOString() } });
  return { enviados, revisados: avisos.length };
}

// ── Historial del cliente en su ficha de /admin ────────────────────────────────────────────────────
export type Hito = { at: string; tipo: "registro" | "prueba" | "pago" | "plan" | "alerta"; titulo: string; detalle?: string; monto?: number };

/** Todo lo que ha hecho el dueño con este local: registro, pruebas gratis, pagos, módulos, avisos de límite. */
export async function historialLocal(rid: string): Promise<Hito[]> {
  const r = await prisma.restaurant.findUnique({ where: { id: rid }, select: { slug: true, ownerId: true, createdAt: true } });
  if (!r) return [];
  const out: Hito[] = [];
  const [lead, pagos, dupl, prueba, app, limites] = await Promise.all([
    prisma.lead.findFirst({
      where: { OR: [{ generatedSlug: r.slug }, ...(r.ownerId ? [{ convertedToOwnerId: r.ownerId }] : [])] }, orderBy: { createdAt: "asc" },
      select: { createdAt: true, sellerId: true, captureSource: true, city: true, activated: true, activatedAt: true },
    }).catch(() => null),
    prisma.panelActivity.findMany({ where: { restaurantId: rid, action: "payment_received" }, orderBy: { createdAt: "desc" }, take: 100, select: { createdAt: true, details: true } }),
    prisma.panelActivity.findMany({ where: { restaurantId: rid, action: "payment_duplicado" }, take: 20, select: { createdAt: true, details: true } }),
    prisma.platformSetting.findUnique({ where: { key: `prueba:${rid}` } }),
    prisma.platformSetting.findUnique({ where: { key: `appsolicitud:${rid}` } }),
    prisma.panelActivity.findMany({ where: { restaurantId: rid, action: "order_limit_warning" }, take: 20, select: { createdAt: true, details: true } }),
  ]);

  out.push({ at: r.createdAt.toISOString(), tipo: "registro", titulo: lead && !lead.sellerId ? (lead.captureSource === "landing" ? "Se registró desde quierocomer.com (prueba 7 días)" : "Se registró desde la web") : lead?.sellerId ? "Lo registró un vendedor en terreno" : "Local creado", detalle: lead?.city || undefined });
  if (lead?.captureSource === "landing" && lead.activated && lead.activatedAt) out.push({ at: lead.activatedAt.toISOString(), tipo: "prueba", titulo: "Confirmó su correo y empezó la prueba gratis de 7 días" });

  // Los ítems de cada pago de plan están en su pago iniciado (mismo token).
  const tokens = pagos.map((p) => (p.details as { token?: string } | null)?.token).filter((x): x is string => !!x);
  const pend = tokens.length ? await prisma.panelActivity.findMany({ where: { restaurantId: rid, action: ACCION_PENDIENTE, createdAt: { gte: new Date(Math.min(...pagos.map((p) => p.createdAt.getTime())) - 864e5) } }, select: { details: true } }) : [];
  const itemsPor = new Map(pend.map((p) => { const d = p.details as { token?: string; items?: ItemPlan[] }; return [d.token || "", d.items || []] as const; }));
  for (const p of pagos) {
    const d = (p.details || {}) as { plan?: string; amountGross?: number; method?: string; token?: string; periodEnd?: string };
    const items = d.token ? (itemsPor.get(d.token) || []).map((i) => nombreItem(i.itemId)).join(", ") : "";
    const hasta = d.periodEnd ? `pagado hasta el ${new Date(d.periodEnd).toLocaleDateString("es-CL", { timeZone: "America/Santiago", day: "numeric", month: "short", year: "numeric" })}` : "";
    out.push({ at: p.createdAt.toISOString(), tipo: "pago", titulo: d.plan || "Pago del plan", monto: Number(d.amountGross) || 0, detalle: [items, d.method, hasta].filter(Boolean).join(" · ") });
  }
  for (const p of dupl) out.push({ at: p.createdAt.toISOString(), tipo: "alerta", titulo: "Pago duplicado (no extendió el período)", monto: Number((p.details as { amountGross?: number } | null)?.amountGross) || 0 });

  let g: Record<string, { inicio?: string; fin?: string; estado?: string }> = {};
  try { g = JSON.parse(prueba?.value || "{}"); } catch { /* sin pruebas */ }
  for (const m of MODULOS_PRUEBA) {
    const pr = g[m];
    if (!pr?.inicio) continue;
    const n = NOMBRE_MODULO[m] || m;
    const est = pr.estado === "contratada" ? "luego lo contrató" : pr.estado === "terminada" ? "terminó sin contratar" : pr.fin ? `en curso, termina el ${new Date(pr.fin).toLocaleDateString("es-CL", { timeZone: "America/Santiago", day: "numeric", month: "short" })}` : "";
    out.push({ at: pr.inicio, tipo: "prueba", titulo: `Activó la prueba gratis de ${n}`, detalle: est });
  }
  if (app?.value) { try { out.push({ at: JSON.parse(app.value).at, tipo: "plan", titulo: "Pagó el módulo App: hay que crear su app" }); } catch { /* */ } }
  for (const l of limites) out.push({ at: l.createdAt.toISOString(), tipo: "alerta", titulo: `Llegó al ${(l.details as { nivel?: number } | null)?.nivel ?? 80}% de los pedidos de su plan` });
  return out.filter((h) => h.at).sort((a, b) => b.at.localeCompare(a.at));
}
