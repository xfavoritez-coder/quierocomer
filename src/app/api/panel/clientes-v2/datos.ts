// Clientes unificados (004 «Cliente único»). SOLO LECTURA: junta en una ficha por persona lo que ya existe
// en la base, sin escribir nada:
//  - Pedidos del POS (PosOrder) y de la tienda online / WhatsApp (OnlineOrder), como pos-orders/clients.
//  - Registros del menú digital (RestaurantClient + QRUser; «Cumpleaños» si vino del banner de cumpleaños).
//  - Miembros de loyalty (LoyaltyMember) y encuestas respondidas (EcommerceSurveyResponse por pedido).
// Se unen por correo o teléfono (normalizado a 9 dígitos), de forma transitiva (union-find).
// Cliente único (004): también por dispositivo (guestId de la cookie): pedidos de la tienda y WhatsApp con guestId,
// dispositivos del menú unidos a su registro (GuestProfile.linkedQrUserId), y la tabla "ClienteDispositivo"
// (loyalty, WhatsApp, saltos entre dominios). Más las uniones hechas a mano («Unir con otro cliente», "ClienteUnion")
// y sin los clientes borrados ("ClienteBorrado"). Si la migración 09 no corre, esas tablas se leen vacías.
// Claves de unión: e:<correo> t:<teléfono> g:<guestId> u:<QRUser> m:<miembro loyalty>.
// Los pedidos se leen a nivel de marca (sucursales hermanas por brandSlug), igual que pos-orders/clients;
// se muestran los clientes que tienen algo en la sucursal elegida.
import { prisma } from "@/lib/prisma";
import { phoneKey } from "@/lib/ecommerce/phoneCL";
import { cargarImportados, estadoImportado } from "@/lib/ecommerce/importedCustomers";
import { guestIdValido, leerClienteUnico, type UnionRow } from "@/lib/clienteUnico";
import { propinaRestable } from "@/lib/ventas/propina";

export type Origen = "menu" | "cumple" | "tienda" | "ws" | "pos" | "app" | "loy" | "enc" | "imp";
export type Estado = "activo" | "nuevo" | "riesgo" | "perdido";
export const ORIGENES: Origen[] = ["menu", "cumple", "tienda", "ws", "pos", "app", "loy", "enc", "imp"];
// Pedidos que llegan desde apps de delivery (PedidosYa, Uber Eats) al POS: su canal es la app, no el punto de venta.
export const esApp = (provider: string | null | undefined) => provider === "pedidosya" || provider === "pya" || provider === "ubereats";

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
  guestIds: string[];
  claves: string[];
  uniones: UnionRow[];
  /** Solo en clientes importados de bases externas (sin pedidos reales): agregados precalculados. */
  imp?: { pedidos: number; gastado: number; ultima: number | null; primera: number | null; favorito: string | null; estado: Estado; freq: number | null };
}

export interface Base {
  allIds: string[];
  modulos: Origen[];
  grupos: Grupo[];
  anonimos: { guestId: string; n: number; last: number }[];
  stampGoal: number | null;
  /** ¿Corrió la migración 09 (unir y borrar clientes unidos)? */
  migracion: boolean;
  ts: number;
}

const DIA = 864e5;
const MAX_POR_DISPOSITIVO = 3;
const cache = new Map<string, Base>();
const TTL = 60_000;
const STALE = 10 * 60_000;
const enCurso = new Map<string, Promise<Base>>();

export const normEmail = (e: string | null | undefined) => (e || "").replace(/\s+/g, "").toLowerCase();

/** Clave de unión que corresponde al id de un cliente de la lista (u_, e_, t_, m_, g_). */
export function claveDeId(id: string): string | null {
  const i = id.indexOf("_");
  if (i < 1) return null;
  const p = id.slice(0, i), v = id.slice(i + 1);
  if (!v || !["u", "e", "t", "m", "g"].includes(p)) return null;
  return `${p}:${p === "e" ? normEmail(v) : p === "t" ? phoneKey(v) : v}`;
}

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

/** Base de clientes de una sucursal o de varias (vista «Todas las sucursales» o «Todas · {marca}»): con varias, son los
 *  clientes que pidieron, se registraron o tienen tarjeta en cualquiera de ellas, unidos como si fueran un solo local. */
export async function cargarBase(sucursal: string | string[], fresh = false): Promise<Base> {
  const foco = [...new Set(Array.isArray(sucursal) ? sucursal : [sucursal])].sort();
  const clave = foco.join(",");
  const hit = cache.get(clave);
  if (!fresh && hit) {
    const edad = Date.now() - hit.ts;
    if (edad < TTL) return hit;
    // Hasta 10 min (dueño, dic 2026): se responde al instante con lo que hay y se actualiza por detrás. Antes, pasado
    // 1 minuto, abrir una ficha volvía a traer todos los pedidos de la marca y podía tardar casi un minuto.
    if (edad < STALE) { if (!enCurso.has(clave)) armarBase(foco, clave).catch(() => {}); return hit; }
  }
  // Pedidos al mismo tiempo (lista, ficha, contadores, recuperación) comparten una sola carga.
  const p = enCurso.get(clave);
  if (p && !fresh) return p;
  return armarBase(foco, clave);
}

function armarBase(foco: string[], clave: string): Promise<Base> {
  const p = armarBaseYa(foco, clave).finally(() => { if (enCurso.get(clave) === p) enCurso.delete(clave); });
  enCurso.set(clave, p);
  return p;
}

async function armarBaseYa(foco: string[], clave: string): Promise<Base> {
  const restaurantId = foco[0];

  const rs = await prisma.restaurant.findMany({
    where: { id: { in: foco } },
    select: { id: true, brandSlug: true, ecommerceEnabled: true, orderingEnabled: true, posEnabled: true },
  });
  const r = rs.length ? {
    ecommerceEnabled: rs.some((x) => x.ecommerceEnabled), orderingEnabled: rs.some((x) => x.orderingEnabled), posEnabled: rs.some((x) => x.posEnabled),
  } : null;
  // Pedidos de toda la marca (como siempre): así se une al cliente aunque haya pedido en otra sucursal.
  const marcas = [...new Set(rs.map((x) => x.brandSlug).filter((b): b is string => !!b))];
  const sib = marcas.length ? await prisma.restaurant.findMany({ where: { brandSlug: { in: marcas } }, select: { id: true } }) : [];
  const allIds = [...new Set([...foco, ...sib.map((x) => x.id)])];
  const enFoco = foco.length > 1 ? { in: foco } : restaurantId;
  const desde90 = new Date(Date.now() - 90 * DIA);

  const [posOrders, onlineOrders, regs, members, program, surveys, ses, anon, cu] = await Promise.all([
    prisma.posOrder.findMany({
      where: { restaurantId: { in: allIds }, posStatus: { not: "canceled" }, provider: { not: "legacy" }, OR: [{ customerEmail: { not: "" } }, { customerPhone: { not: "" } }] },
      select: { id: true, restaurantId: true, externalId: true, provider: true, customerEmail: true, customerName: true, customerPhone: true, totalAmount: true, deliveryFee: true, tipAmount: true, paidAmount: true, createdAt: true, items: true },
    }),
    prisma.onlineOrder.findMany({
      where: {
        restaurantId: { in: allIds }, source: { in: ["ecommerce", "toteat-import", "pedir-online"] }, status: { not: "CANCELLED" },
        OR: [{ paymentStatus: "paid" }, { paymentMethod: { notIn: ["webpay", "flow", "mercadopago"] } }],
      },
      select: { id: true, restaurantId: true, source: true, customerEmail: true, customerName: true, customerPhone: true, total: true, deliveryFee: true, createdAt: true, items: true, guestId: true, channel: true },
    }),
    prisma.restaurantClient.findMany({
      where: { restaurantId: enFoco, isActive: true },
      select: { source: true, registeredAt: true, qrUser: { select: { id: true, name: true, email: true, birthDate: true, dietType: true } } },
    }),
    prisma.loyaltyMember.findMany({
      where: { restaurantId: enFoco, revoked: false },
      select: { id: true, name: true, email: true, phone: true, stamps: true, enrolledAt: true, lastStampAt: true, birthDate: true },
    }),
    prisma.loyaltyProgram.findFirst({ where: { restaurantId: enFoco }, select: { active: true, stampGoal: true } }),
    prisma.ecommerceSurveyResponse.findMany({ where: { restaurantId: { in: allIds }, orderId: { not: null } }, select: { orderId: true } }).catch(() => [] as { orderId: string | null }[]),
    prisma.session.groupBy({ by: ["qrUserId"], where: { restaurantId: enFoco, isBot: false, qrUserId: { not: null } }, _count: { _all: true }, _max: { startedAt: true } }),
    prisma.session.groupBy({
      by: ["guestId"],
      where: { restaurantId: enFoco, isBot: false, qrUserId: null, startedAt: { gte: desde90 }, guest: { linkedQrUserId: null } },
      _count: { _all: true }, _max: { startedAt: true },
    }),
    leerClienteUnico(allIds),
  ]);
  // Dispositivos del menú digital ya unidos a un registro (cuando dejó su correo, ADR-003).
  const regIds = regs.map((x) => x.qrUser?.id).filter(Boolean) as string[];
  const linkedGuests = regIds.length
    ? await prisma.guestProfile.findMany({ where: { linkedQrUserId: { in: regIds } }, select: { id: true, linkedQrUserId: true } }).catch(() => [])
    : [];
  const guestsDe = new Map<string, string[]>();
  for (const gp of linkedGuests) (guestsDe.get(gp.linkedQrUserId as string) || guestsDe.set(gp.linkedQrUserId as string, []).get(gp.linkedQrUserId as string)!).push(gp.id);

  const onlineIds = new Set(onlineOrders.map((o) => o.id));
  // Espejos en el POS de pedidos online de OTRA marca (POS multimarca: la tienda de Kojo Recoleta se prepara en el POS de
  // Horus): esos clientes son del local de origen, no de este. Se buscan los pedidos online que no están cargados.
  const ajenos = new Set<string>();
  const sueltos = posOrders.filter((o) => o.externalId?.startsWith("oo-") && !onlineIds.has(o.externalId.slice(3))).map((o) => o.externalId!.slice(3));
  for (let i = 0; i < sueltos.length; i += 1000) {
    const rs = await prisma.onlineOrder.findMany({ where: { id: { in: sueltos.slice(i, i + 1000) } }, select: { id: true, restaurantId: true } });
    for (const x of rs) if (!allIds.includes(x.restaurantId)) ajenos.add(x.id);
  }
  const conEncuesta = new Set(surveys.map((s) => s.orderId as string));

  // ── Nodos: cada pedido, cada registro del menú y cada miembro de loyalty ──
  type Nodo = { email: string; phone: string; name: string; keys?: string[] };
  const nodos: Nodo[] = [];
  const parent: number[] = [];
  const add = (n: Nodo) => { nodos.push(n); parent.push(parent.length); return nodos.length - 1; };
  const find = (x: number): number => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
  const union = (a: number, b: number) => { const ra = find(a), rb = find(b); if (ra !== rb) parent[rb] = ra; };

  const pedidos: (PedidoRef & { nodo: number; enc: boolean })[] = [];
  // Pedidos importados de la tienda online anterior (Mercat, provider "mercat": delivery/retiro pagado en la web) son de
  // Tienda online, no del punto de venta, aunque vivan en PosOrder (dueño, dic 2026: caso Kojo, «llegó por la tienda»).
  // Igual los de PedidosYa / Uber Eats: llegaron por la app de delivery.
  for (const o of posOrders) {
    if (o.externalId?.startsWith("oo-") && (onlineIds.has(o.externalId.slice(3)) || ajenos.has(o.externalId.slice(3)))) continue; // espejo de un pedido online (propio o de otra marca)
    const nodo = add({ email: normEmail(o.customerEmail), phone: phoneKey(o.customerPhone), name: (o.customerName || "").trim() });
    pedidos.push({ nodo, k: "pos", id: o.id, t: o.createdAt.getTime(), net: Math.max(0, (o.totalAmount || 0) - (o.deliveryFee || 0) - propinaRestable(o)), origen: o.provider === "mercat" ? "tienda" : esApp(o.provider) ? "app" : "pos", rid: o.restaurantId, items: o.items, enc: conEncuesta.has(o.id) });
  }
  for (const o of onlineOrders) {
    if (!(o.customerEmail?.trim() || o.customerPhone?.trim())) continue;
    const nodo = add({ email: normEmail(o.customerEmail), phone: phoneKey(o.customerPhone), name: (o.customerName || "").trim(), keys: guestIdValido(o.guestId) && o.channel !== "manual" ? ["g:" + o.guestId] : undefined });
    pedidos.push({ nodo, k: "on", id: o.id, t: o.createdAt.getTime(), net: Math.max(0, (o.total || 0) - (o.deliveryFee || 0)), origen: o.source === "pedir-online" ? "ws" : "tienda", rid: o.restaurantId, items: o.items, enc: conEncuesta.has(o.id) });
  }
  const regNodos = regs.filter((x) => x.qrUser).map((x) => ({ x, nodo: add({ email: normEmail(x.qrUser.email), phone: "", name: (x.qrUser.name || "").trim(), keys: ["u:" + x.qrUser.id, ...(guestsDe.get(x.qrUser.id) || []).map((g) => "g:" + g)] }) }));
  const memNodos = members.map((m) => ({ m, nodo: add({ email: normEmail(m.email), phone: phoneKey(m.phone), name: (m.name || "").trim(), keys: ["m:" + m.id] }) }));
  // Puentes (no son clientes por sí solos): dispositivo ↔ correo/teléfono, y uniones manuales.
  for (const d of cu.dispositivos) add({ email: normEmail(d.email), phone: phoneKey(d.telefono), name: "", keys: ["g:" + d.guestId] });
  const unionNodo = new Map<number, UnionRow>();
  for (const u of cu.uniones) unionNodo.set(add({ email: "", phone: "", name: "", keys: [u.claveA, u.claveB] }), u);

  // Dispositivo compartido (tablet del local, celular del garzón, computador de la casa…): si un mismo guestId dejó más de
  // MAX_POR_DISPOSITIVO correos/teléfonos distintos, no se usa para unir (sí se respetan las uniones hechas a mano).
  const identidades = new Map<string, Set<string>>();
  nodos.forEach((n) => {
    for (const k of n.keys || []) if (k.startsWith("g:")) {
      const set = identidades.get(k) || identidades.set(k, new Set()).get(k)!;
      if (n.email) set.add("e" + n.email);
      if (n.phone && n.phone.length >= 8) set.add("t" + n.phone);
    }
  });
  const compartido = new Set([...identidades].filter(([, set]) => set.size > MAX_POR_DISPOSITIVO).map(([k]) => k));

  const porClave = new Map<string, number>();
  nodos.forEach((n, i) => {
    const manual = unionNodo.has(i);
    for (const k of [n.email && "e:" + n.email, n.phone && n.phone.length >= 8 && "t:" + n.phone, ...(n.keys || [])]) {
      if (!k || (!manual && compartido.has(k))) continue;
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
      x = { id: "", name: "", email: "", phone: "", emails: [], phones: [], qrUserIds: [], memberIds: [], pedidos: [], origenes: new Set(), birthDate: null, dietType: null, registeredAt: null, regSource: null, lastSessionAt: null, sessions: 0, stampAt: null, enrolledAt: null, stamps: 0, guestIds: [], claves: [], uniones: [] };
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
    if (foco.includes(p.rid)) activos.add(x);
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

  // Claves, dispositivos y uniones manuales de cada grupo (de todos sus nodos, también los puentes).
  const claveSet = new Map<Grupo, Set<string>>();
  nodos.forEach((n, i) => {
    const x = byRoot.get(find(i));
    if (!x) return;
    const set = claveSet.get(x) || claveSet.set(x, new Set()).get(x)!;
    const u = unionNodo.get(i);
    for (const k of [n.email && "e:" + n.email, n.phone && n.phone.length >= 8 && "t:" + n.phone, ...(n.keys || [])]) if (k && (u || !compartido.has(k))) set.add(k);
    if (u) x.uniones.push(u);
  });
  for (const [x, set] of claveSet) {
    x.claves = [...set];
    x.guestIds = x.claves.filter((k) => k.startsWith("g:")).map((k) => k.slice(2));
  }

  // Visitas al menú de dispositivos anónimos que ya quedaron unidos a un cliente: cuentan en su ficha, no como anónimos.
  const anonSueltos: typeof anon = [];
  for (const a of anon) {
    const i = porClave.get("g:" + a.guestId);
    const x = i === undefined ? undefined : byRoot.get(find(i));
    if (!x || !activos.has(x)) { anonSueltos.push(a); continue; }
    x.sessions += a._count._all;
    const t = a._max.startedAt?.getTime() || 0;
    if (t > (x.lastSessionAt || 0)) x.lastSessionAt = t;
    x.origenes.add("menu");
  }

  // «Borrar sus datos» de un cliente unido: se oculta mientras no tenga actividad posterior al borrado.
  const borrado = new Map(cu.borrados.map((b) => [b.clave, new Date(b.createdAt).getTime()]));
  const grupos = [...activos].filter((x) => {
    if (!borrado.size) return true;
    const b = Math.max(0, ...x.claves.map((k) => borrado.get(k) || 0));
    if (!b) return true;
    const u = Math.max(x.pedidos[0]?.t || 0, x.lastSessionAt || 0, x.stampAt || 0, x.registeredAt || 0, x.enrolledAt || 0);
    return u > b;
  });
  for (const x of grupos) {
    x.email = x.emails[0] || "";
    x.phone = x.phones[0] || "";
    if (!x.name) x.name = x.email ? x.email.split("@")[0] : x.phone ? "+56 " + x.phone : "Sin nombre";
    x.id = x.qrUserIds[0] ? "u_" + x.qrUserIds[0] : x.email ? "e_" + x.email : x.phone ? "t_" + x.phone : "m_" + x.memberIds[0];
    x.pedidos.sort((a, b) => b.t - a.t);
  }

  // ── Clientes importados de bases externas (SOLO contactos). El dato real siempre gana: se agregan
  //    únicamente los teléfonos/correos que NO tienen ya un cliente con actividad en el sistema. ──
  try {
    const importados = await cargarImportados(allIds);
    if (importados.length) {
      const realByPhone = new Map<string, Grupo>();
      const realByEmail = new Map<string, Grupo>();
      for (const x of grupos) {
        for (const p of x.phones) { const k = phoneKey(p); if (k.length >= 8 && !realByPhone.has(k)) realByPhone.set(k, x); }
        for (const e of x.emails) if (e && !realByEmail.has(e)) realByEmail.set(e, x);
      }
      const now = Date.now();
      for (const im of importados) {
        const gPhone = im.phoneKey ? realByPhone.get(im.phoneKey) : undefined;
        const gEmail = im.email ? realByEmail.get(im.email) : undefined;
        const real = gPhone || gEmail;
        if (real) { real.origenes.add("imp"); continue; } // ya existe como cliente real; no duplicar
        const { estado, freq } = estadoImportado(im.firstMs, im.lastMs, im.orders, now);
        const phone = im.phoneKey || "";
        const email = im.email || "";
        grupos.push({
          id: email ? "e_" + email : phone ? "t_" + phone : "imp_" + im.dedupKey,
          name: im.name || (email ? email.split("@")[0] : phone ? "+56 " + phone : "Sin nombre"),
          email, phone,
          emails: email ? [email] : [], phones: phone ? [phone] : [],
          qrUserIds: [], memberIds: [], pedidos: [], origenes: new Set<Origen>(["imp"]),
          birthDate: null, dietType: null, registeredAt: null, regSource: null,
          lastSessionAt: null, sessions: 0, stampAt: null, enrolledAt: null, stamps: 0,
          guestIds: [], claves: [email ? "e:" + email : phone ? "t:" + phone : ""].filter(Boolean), uniones: [],
          imp: { pedidos: im.orders, gastado: im.totalSpent, ultima: im.lastMs, primera: im.firstMs, favorito: im.favProduct, estado, freq },
        });
      }
    }
  } catch (e) { console.error("[clientes-v2] importados", e); }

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
    anonimos: anonSueltos.map((a) => ({ guestId: a.guestId, n: a._count._all, last: a._max.startedAt?.getTime() || 0 })).sort((a, b) => b.last - a.last),
    stampGoal: program?.stampGoal ?? null,
    migracion: cu.migracion,
    ts: Date.now(),
  };
  cache.set(clave, base);
  return base;
}

/** Busca el grupo por su id (u_, e_, t_, m_, g_) aunque la unión haya cambiado desde que se armó la lista.
 *  Un anónimo (g_) cuyo dispositivo ya quedó unido a un cliente abre la ficha de ese cliente. */
export function buscarGrupo(base: Base, id: string): Grupo | null {
  const k = claveDeId(id);
  if (!k) return null;
  const [p, v] = [id.slice(0, id.indexOf("_")), id.slice(id.indexOf("_") + 1)];
  return base.grupos.find((x) => x.claves.includes(k))
    || base.grupos.find((x) => (p === "t" ? x.phones.includes(v) : p === "e" ? x.emails.includes(v) : false)) || null;
}
