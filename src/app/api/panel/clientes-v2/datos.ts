// Clientes unificados (004 «Cliente único»). SOLO LECTURA: junta en una ficha por persona lo que ya existe
// en la base, sin escribir nada:
//  - Pedidos del POS (PosOrder) y de la tienda online / WhatsApp (OnlineOrder), como pos-orders/clients.
//  - Registros del menú digital (RestaurantClient + QRUser; «Cumpleaños» si vino del banner de cumpleaños).
//  - Miembros de loyalty (LoyaltyMember) y encuestas respondidas (EcommerceSurveyResponse por pedido).
// Se unen por correo o teléfono (normalizado a 9 dígitos), de forma transitiva (union-find).
// Los pedidos se leen a nivel de marca (sucursales hermanas por brandSlug), igual que pos-orders/clients;
// se muestran los clientes que tienen algo en la sucursal elegida.
import { prisma } from "@/lib/prisma";
import { phoneKey } from "@/lib/ecommerce/phoneCL";

export type Origen = "menu" | "cumple" | "tienda" | "ws" | "pos" | "loy" | "enc";
export type Estado = "activo" | "nuevo" | "riesgo" | "perdido";
export const ORIGENES: Origen[] = ["menu", "cumple", "tienda", "ws", "pos", "loy", "enc"];

export type PedidoRef = { k: "pos" | "on"; id: string; t: number; net: number; origen: Origen; rid: string; items: unknown };

export interface Grupo {
  id: string;
  name: string;
  email: string;
  phone: string;
  emails: string[];
  phones: string[];
  qrUserIds: string[];
  memberIds: string[];
  pedidos: PedidoRef[];
  origenes: Set<Origen>;
  birthDate: string | null;
  dietType: string | null;
  registeredAt: number | null;
  regSource: string | null;
  lastSessionAt: number | null;
  sessions: number;
  stampAt: number | null;
  enrolledAt: number | null;
  stamps: number;
}

export interface Base {
  allIds: string[];
  modulos: Origen[];
  grupos: Grupo[];
  anonimos: { guestId: string; n: number; last: number }[];
  stampGoal: number | null;
  ts: number;
}

const DIA = 864e5;
const cache = new Map<string, Base>();
const TTL = 60_000;

export const normEmail = (e: string | null | undefined) => (e || "").trim().toLowerCase();

export function itemNames(items: unknown): { name: string; qty: number }[] {
  if (!Array.isArray(items)) return [];
  return items.map((it) => {
    const o = (it || {}) as Record<string, unknown>;
    return { name: String(o.name ?? o.productName ?? o.title ?? o.description ?? "").trim(), qty: Number(o.quantity ?? o.qty ?? 1) || 1 };
  }).filter((x) => x.name);
}

/** Estado del cliente según sus pedidos (misma regla que pos-orders/clients, con un ajuste para 1 o 0 pedidos). */
export function estadoDe(g: Pick<Grupo, "pedidos">, ultimaActividad: number, now = Date.now()): { estado: Estado; freq: number | null } {
  const ts = g.pedidos.map((p) => p.t).sort((a, b) => a - b);
  if (ts.length >= 2) {
    const freq = Math.max(1, (ts[ts.length - 1] - ts[0]) / DIA / (ts.length - 1));
    const d = (now - ts[ts.length - 1]) / DIA;
    let estado: Estado;
    if (d > 90) estado = "perdido";
    else if (d > 45) estado = d / freq >= 3 ? "perdido" : "riesgo";
    else { const r = d / freq; estado = r < 1.5 ? "activo" : r < 3 ? "riesgo" : "perdido"; }
    return { estado, freq };
  }
  // Un pedido o ninguno: nuevo mientras haya actividad reciente (revisable).
  const d = (now - (ts[0] ?? ultimaActividad)) / DIA;
  if (ts.length === 1) return { estado: d <= 45 ? "nuevo" : d <= 90 ? "riesgo" : "perdido", freq: null };
  return { estado: d <= 90 ? "nuevo" : "perdido", freq: null };
}

export async function cargarBase(restaurantId: string, fresh = false): Promise<Base> {
  const hit = cache.get(restaurantId);
  if (!fresh && hit && Date.now() - hit.ts < TTL) return hit;

  const r = await prisma.restaurant.findUnique({
    where: { id: restaurantId },
    select: { brandSlug: true, ecommerceEnabled: true, orderingEnabled: true, posEnabled: true },
  });
  let allIds = [restaurantId];
  if (r?.brandSlug) {
    const sib = await prisma.restaurant.findMany({ where: { brandSlug: r.brandSlug }, select: { id: true } });
    if (sib.length > 1) allIds = sib.map((s) => s.id);
  }
  const desde90 = new Date(Date.now() - 90 * DIA);

  const [posOrders, onlineOrders, regs, members, program, surveys, ses, anon] = await Promise.all([
    prisma.posOrder.findMany({
      where: { restaurantId: { in: allIds }, posStatus: { not: "canceled" }, provider: { not: "legacy" }, OR: [{ customerEmail: { not: "" } }, { customerPhone: { not: "" } }] },
      select: { id: true, restaurantId: true, externalId: true, customerEmail: true, customerName: true, customerPhone: true, totalAmount: true, deliveryFee: true, tipAmount: true, createdAt: true, items: true },
    }),
    prisma.onlineOrder.findMany({
      where: {
        restaurantId: { in: allIds }, source: { in: ["ecommerce", "toteat-import", "pedir-online"] }, status: { not: "CANCELLED" },
        OR: [{ paymentStatus: "paid" }, { paymentMethod: { notIn: ["webpay", "flow", "mercadopago"] } }],
      },
      select: { id: true, restaurantId: true, source: true, customerEmail: true, customerName: true, customerPhone: true, total: true, deliveryFee: true, createdAt: true, items: true },
    }),
    prisma.restaurantClient.findMany({
      where: { restaurantId, isActive: true },
      select: { source: true, registeredAt: true, qrUser: { select: { id: true, name: true, email: true, birthDate: true, dietType: true } } },
    }),
    prisma.loyaltyMember.findMany({
      where: { restaurantId, revoked: false },
      select: { id: true, name: true, email: true, phone: true, stamps: true, enrolledAt: true, lastStampAt: true, birthDate: true },
    }),
    prisma.loyaltyProgram.findUnique({ where: { restaurantId }, select: { active: true, stampGoal: true } }),
    prisma.ecommerceSurveyResponse.findMany({ where: { restaurantId: { in: allIds }, orderId: { not: null } }, select: { orderId: true } }).catch(() => [] as { orderId: string | null }[]),
    prisma.session.groupBy({ by: ["qrUserId"], where: { restaurantId, isBot: false, qrUserId: { not: null } }, _count: { _all: true }, _max: { startedAt: true } }),
    prisma.session.groupBy({
      by: ["guestId"],
      where: { restaurantId, isBot: false, qrUserId: null, startedAt: { gte: desde90 }, guest: { linkedQrUserId: null } },
      _count: { _all: true }, _max: { startedAt: true },
    }),
  ]);

  const onlineIds = new Set(onlineOrders.map((o) => o.id));
  const conEncuesta = new Set(surveys.map((s) => s.orderId as string));

  // ── Nodos: cada pedido, cada registro del menú y cada miembro de loyalty ──
  type Nodo = { email: string; phone: string; name: string };
  const nodos: Nodo[] = [];
  const parent: number[] = [];
  const add = (n: Nodo) => { nodos.push(n); parent.push(parent.length); return nodos.length - 1; };
  const find = (x: number): number => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
  const union = (a: number, b: number) => { const ra = find(a), rb = find(b); if (ra !== rb) parent[rb] = ra; };

  const pedidos: (PedidoRef & { nodo: number; enc: boolean })[] = [];
  for (const o of posOrders) {
    if (o.externalId?.startsWith("oo-") && onlineIds.has(o.externalId.slice(3))) continue; // espejo de un pedido online
    const nodo = add({ email: normEmail(o.customerEmail), phone: phoneKey(o.customerPhone), name: (o.customerName || "").trim() });
    pedidos.push({ nodo, k: "pos", id: o.id, t: o.createdAt.getTime(), net: Math.max(0, (o.totalAmount || 0) - (o.deliveryFee || 0) - (o.tipAmount || 0)), origen: "pos", rid: o.restaurantId, items: o.items, enc: conEncuesta.has(o.id) });
  }
  for (const o of onlineOrders) {
    if (!(o.customerEmail?.trim() || o.customerPhone?.trim())) continue;
    const nodo = add({ email: normEmail(o.customerEmail), phone: phoneKey(o.customerPhone), name: (o.customerName || "").trim() });
    pedidos.push({ nodo, k: "on", id: o.id, t: o.createdAt.getTime(), net: Math.max(0, (o.total || 0) - (o.deliveryFee || 0)), origen: o.source === "pedir-online" ? "ws" : "tienda", rid: o.restaurantId, items: o.items, enc: conEncuesta.has(o.id) });
  }
  const regNodos = regs.filter((x) => x.qrUser).map((x) => ({ x, nodo: add({ email: normEmail(x.qrUser.email), phone: "", name: (x.qrUser.name || "").trim() }) }));
  const memNodos = members.map((m) => ({ m, nodo: add({ email: normEmail(m.email), phone: phoneKey(m.phone), name: (m.name || "").trim() }) }));

  const porClave = new Map<string, number>();
  nodos.forEach((n, i) => {
    for (const k of [n.email && "e:" + n.email, n.phone && n.phone.length >= 8 && "t:" + n.phone]) {
      if (!k) continue;
      const prev = porClave.get(k);
      if (prev === undefined) porClave.set(k, i); else union(prev, i);
    }
  });

  // ── Agrupar ──
  const byRoot = new Map<number, Grupo>();
  const g = (nodo: number): Grupo => {
    const root = find(nodo);
    let x = byRoot.get(root);
    if (!x) {
      x = { id: "", name: "", email: "", phone: "", emails: [], phones: [], qrUserIds: [], memberIds: [], pedidos: [], origenes: new Set(), birthDate: null, dietType: null, registeredAt: null, regSource: null, lastSessionAt: null, sessions: 0, stampAt: null, enrolledAt: null, stamps: 0 };
      byRoot.set(root, x);
    }
    const n = nodos[nodo];
    if (n.email && !x.emails.includes(n.email)) x.emails.push(n.email);
    if (n.phone && !x.phones.includes(n.phone)) x.phones.push(n.phone);
    if (n.name && (!x.name || /@/.test(x.name))) x.name = n.name;
    return x;
  };
  const activos = new Set<Grupo>();
  pedidos.sort((a, b) => b.t - a.t); // el nombre más reciente gana
  for (const p of pedidos) {
    const x = g(p.nodo);
    x.pedidos.push({ k: p.k, id: p.id, t: p.t, net: p.net, origen: p.origen, rid: p.rid, items: p.items });
    x.origenes.add(p.origen);
    if (p.enc) x.origenes.add("enc");
    if (p.rid === restaurantId) activos.add(x);
  }
  const sesMap = new Map(ses.map((s) => [s.qrUserId as string, s]));
  for (const { x: r0, nodo } of regNodos) {
    const x = g(nodo);
    const u = r0.qrUser;
    x.qrUserIds.push(u.id);
    x.origenes.add(r0.source === "birthday_banner" ? "cumple" : "menu");
    if (u.birthDate && !x.birthDate) x.birthDate = u.birthDate.toISOString();
    if (u.dietType && !x.dietType) x.dietType = u.dietType;
    x.registeredAt = Math.min(x.registeredAt ?? Infinity, r0.registeredAt.getTime());
    x.regSource = x.regSource || r0.source;
    const s = sesMap.get(u.id);
    if (s) {
      x.sessions += s._count._all;
      const t = s._max.startedAt?.getTime() || 0;
      if (t > (x.lastSessionAt || 0)) x.lastSessionAt = t;
      x.origenes.add("menu");
    }
    activos.add(x);
  }
  for (const { m, nodo } of memNodos) {
    const x = g(nodo);
    x.memberIds.push(m.id);
    x.origenes.add("loy");
    x.stamps += m.stamps;
    x.enrolledAt = Math.min(x.enrolledAt ?? Infinity, m.enrolledAt.getTime());
    const t = m.lastStampAt?.getTime() || 0;
    if (t > (x.stampAt || 0)) x.stampAt = t;
    if (m.birthDate && !x.birthDate) x.birthDate = m.birthDate.toISOString();
    activos.add(x);
  }

  const grupos = [...activos];
  for (const x of grupos) {
    x.email = x.emails[0] || "";
    x.phone = x.phones[0] || "";
    if (!x.name) x.name = x.email ? x.email.split("@")[0] : x.phone ? "+56 " + x.phone : "Sin nombre";
    x.id = x.qrUserIds[0] ? "u_" + x.qrUserIds[0] : x.email ? "e_" + x.email : x.phone ? "t_" + x.phone : "m_" + x.memberIds[0];
    x.pedidos.sort((a, b) => b.t - a.t);
  }

  const hay = (o: Origen) => grupos.some((x) => x.origenes.has(o));
  const modulos = ORIGENES.filter((o) =>
    o === "menu" || o === "cumple" ? true
      : o === "tienda" ? !!r?.ecommerceEnabled || hay(o)
      : o === "ws" ? !!r?.orderingEnabled || hay(o)
      : o === "pos" ? !!r?.posEnabled || hay(o)
      : o === "loy" ? !!program || hay(o)
      : hay(o));

  const base: Base = {
    allIds, modulos, grupos,
    anonimos: anon.map((a) => ({ guestId: a.guestId, n: a._count._all, last: a._max.startedAt?.getTime() || 0 })).sort((a, b) => b.last - a.last),
    stampGoal: program?.stampGoal ?? null,
    ts: Date.now(),
  };
  cache.set(restaurantId, base);
  return base;
}

/** Busca el grupo por su id (u_, e_, t_, m_) aunque la unión haya cambiado desde que se armó la lista. */
export function buscarGrupo(base: Base, id: string): Grupo | null {
  const [p, ...rest] = id.split("_");
  const v = rest.join("_");
  return base.grupos.find((x) =>
    p === "u" ? x.qrUserIds.includes(v) : p === "e" ? x.emails.includes(v) : p === "t" ? x.phones.includes(v) : p === "m" ? x.memberIds.includes(v) : false) || null;
}
