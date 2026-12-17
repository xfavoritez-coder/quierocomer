import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { unstable_cache } from "next/cache";
import { localesConReservas } from "@/lib/reservas/acceso";

// CRM de /ventas (dic 2026).
//
// 1) Quiénes aparecen: solo los locales con los que se puede hablar, es decir, que dejaron correo o teléfono
//    (el funnel de /subircarta siempre pide correo) y los capturados en terreno por un vendedor. Así quedan
//    fuera los locales sacados de Google Maps (se crearon sin dueño real, sin correo ni teléfono) y la cuenta
//    de muestra (correo .invalid). No se borra nada: solo se filtra al listar.
export const CRM_CON_CONTACTO: Prisma.LeadWhereInput = {
  AND: [
    { OR: [{ captureSource: null }, { captureSource: { not: "example" } }] },
    // Importados en masa (Google Places, proveedores, Gourmedia: correo genérico import@…) que NUNCA se trabajaron: sin
    // WhatsApp, sin notas (ahí quedan los correos y teléfonos que se consiguieron llamando), sin seguimiento, sin
    // vendedor y en «Nuevo». Los que tienen algún dato de contacto o se trabajaron se siguen viendo (dueño, dic 2026).
    {
      NOT: {
        AND: [
          { OR: [{ ownerName: "Google Places Import" }, { ownerName: { endsWith: " Import", mode: "insensitive" } }, { email: { equals: "import@quierocomer.com", mode: "insensitive" } }] },
          { OR: [{ whatsapp: null }, { whatsapp: "" }] },
          { crmNotes: { isEmpty: true } },
          { crmStatus: { in: ["nuevo", "registrado"] } },
          { sellerId: null },
          { crmFollowUpAt: null },
        ],
      },
    },
    // Borrados desde la ficha («Borrar cliente»): quedan guardados, pero no se muestran.
    { crmStatus: { not: "eliminado" } },
    {
      OR: [
        { AND: [{ email: { not: "" } }, { NOT: { email: { endsWith: ".invalid", mode: "insensitive" } } }] },
        { whatsapp: { not: "" } },
        { sellerId: { not: null } },
      ],
    },
  ],
};

// 2) ¿Ya está en QuieroComer? Se busca la cuenta del local por cuatro caminos: la cuenta a la que se
//    convirtió el lead, el mismo correo, el mismo slug o el mismo teléfono (últimos 8 dígitos). Con la
//    cuenta se miran sus locales y su plan: con plan pagado = cliente; en prueba = prueba; si no, solo cuenta.
// 3) Productos de QuieroComer que tiene cada local (dueño, dic 2026): para que el vendedor vea qué más le puede
//    ofrecer. Se leen las mismas marcas que enciende cada módulo (incluye los que están en prueba).
export const PRODUCTOS_QC = [
  { id: "carta", label: "Carta inteligente" },
  { id: "tienda", label: "Tienda online" },
  { id: "pos", label: "Punto de venta" },
  { id: "inventario", label: "Inventario" },
  { id: "finanzas", label: "Finanzas" },
  { id: "repartidores", label: "Repartidores" },
  { id: "wsp", label: "Pedidos Wsp" },
  { id: "recuperacion", label: "Recuperación" },
  { id: "reservas", label: "Reservas" },
  { id: "loyalty", label: "Loyalty" },
  { id: "app", label: "App propia" },
] as const;
export type ProductoQC = (typeof PRODUCTOS_QC)[number]["id"];
type LocalFlags = {
  plan: string; ecommerceEnabled: boolean; posEnabled: boolean; bodegaEnabled: boolean; financialEnabled: boolean; centroPedidosEnabled: boolean;
  orderingEnabled: boolean; orderingNavHidden: boolean; loyaltyStatus: string; appEnabled: boolean; ecommerceStoreConfig: unknown;
};
function productosDe(r: LocalFlags, reservas = false): ProductoQC[] {
  const rec = (r.ecommerceStoreConfig as { recovery?: { enabled?: boolean } } | null)?.recovery?.enabled;
  const on: Record<ProductoQC, boolean> = {
    carta: r.plan !== "FREE", tienda: r.ecommerceEnabled, pos: r.posEnabled, inventario: r.bodegaEnabled, finanzas: r.financialEnabled,
    repartidores: r.centroPedidosEnabled, wsp: r.orderingEnabled && !r.orderingNavHidden, recuperacion: !!rec, reservas,
    loyalty: ["ACTIVE", "TRIALING", "PAST_DUE"].includes(r.loyaltyStatus), app: r.appEnabled,
  };
  return PRODUCTOS_QC.map((p) => p.id).filter((id) => on[id]);
}

export type ClienteQC = {
  nivel: "cliente" | "prueba" | "cuenta"; locales: { name: string; slug: string; plan: string; productos: ProductoQC[] }[];
  /** Todos los productos que tiene en alguno de sus locales. */
  productos: ProductoQC[];
  /** En prueba: en qué día de los 7 va (la prueba dura 7 días: empieza 7 días antes de trialEndsAt) y cuándo termina. */
  prueba?: { dia: number; de: number; fin: string } | null;
  /** Marcado a mano como cliente en el CRM (estado «Cliente QuieroComer»), aunque el sistema diga prueba o sin plan. */
  manual?: boolean;
};
const DIAS_PRUEBA = 7;
type LeadMin = { id: string; email: string | null; whatsapp: string | null; generatedSlug: string | null; convertedToOwnerId: string | null; crmStatus?: string | null };

const tel8 = (t: string | null | undefined) => { const d = (t || "").replace(/\D/g, ""); return d.length >= 8 ? d.slice(-8) : ""; };
const mail = (e: string | null | undefined) => { const m = (e || "").trim().toLowerCase(); return m.includes("@") && !m.endsWith(".invalid") ? m : ""; };
const PAGADO = new Set(["ACTIVE", "PAST_DUE"]);

export async function clientesQC(leads: LeadMin[]): Promise<Map<string, ClienteQC>> {
  const out = await buscarQC(leads);
  // Marcados a mano como clientes en el CRM (dueño, dic 2026: Treino paga, pero el sistema decía «En prueba»).
  for (const l of leads) {
    if (l.crmStatus !== "cliente_qc") continue;
    const c = out.get(l.id);
    if (c?.nivel === "cliente") continue;
    out.set(l.id, { nivel: "cliente", locales: c?.locales || [], productos: c?.productos || [], prueba: null, manual: true });
  }
  return out;
}

async function buscarQC(leads: LeadMin[]): Promise<Map<string, ClienteQC>> {
  const out = new Map<string, ClienteQC>();
  if (!leads.length) return out;
  const ids = [...new Set(leads.map((l) => l.convertedToOwnerId).filter((x): x is string => !!x))];
  const correos = [...new Set(leads.map((l) => mail(l.email)).filter(Boolean))];
  const slugs = [...new Set(leads.map((l) => l.generatedSlug).filter((x): x is string => !!x))];
  const tels = new Set(leads.map((l) => tel8(l.whatsapp)).filter(Boolean));

  const [duenos, porSlug, conTel] = await Promise.all([
    prisma.restaurantOwner.findMany({
      where: { OR: [{ id: { in: ids } }, ...(correos.length ? [{ email: { in: correos, mode: "insensitive" as const } }] : [])] },
      select: { id: true, email: true },
    }),
    slugs.length ? prisma.restaurant.findMany({ where: { slug: { in: slugs }, ownerId: { not: null } }, select: { slug: true, ownerId: true } }) : [],
    tels.size ? prisma.restaurantOwner.findMany({ where: { whatsapp: { not: null } }, select: { id: true, email: true, whatsapp: true } }) : [],
  ]);
  const demo = (e: string | null | undefined) => { const m = (e || "").trim().toLowerCase(); return m === "demo" || m.endsWith(".invalid"); };
  const porCorreo = new Map(duenos.filter((d) => !demo(d.email)).map((d) => [d.email.trim().toLowerCase(), d.id]));
  const slugDueno = new Map(porSlug.map((r) => [r.slug, r.ownerId as string]));
  const telDueno = new Map<string, string>();
  for (const d of conTel) { const t = tel8(d.whatsapp); if (t && tels.has(t) && !demo(d.email)) telDueno.set(t, d.id); }

  const deLead = new Map<string, Set<string>>();
  for (const l of leads) {
    const s = new Set<string>();
    for (const o of [l.convertedToOwnerId, porCorreo.get(mail(l.email)), l.generatedSlug ? slugDueno.get(l.generatedSlug) : undefined, telDueno.get(tel8(l.whatsapp))]) if (o) s.add(o);
    if (s.size) deLead.set(l.id, s);
  }
  const todos = [...new Set([...deLead.values()].flatMap((s) => [...s]))];
  if (!todos.length) return out;
  const [locales, demos] = await Promise.all([
    prisma.restaurant.findMany({
      where: { ownerId: { in: todos }, isDemo: false, NOT: { id: { startsWith: "qcdemo" } } },
      orderBy: { createdAt: "asc" },
      select: {
        id: true, name: true, slug: true, ownerId: true, subscriptionStatus: true, trialEndsAt: true,
        plan: true, ecommerceEnabled: true, posEnabled: true, bodegaEnabled: true, financialEnabled: true, centroPedidosEnabled: true,
        orderingEnabled: true, orderingNavHidden: true, loyaltyStatus: true, appEnabled: true, ecommerceStoreConfig: true,
      },
    }),
    prisma.restaurantOwner.findMany({ where: { id: { in: todos } }, select: { id: true, email: true } }),
  ]);
  const esDemo = new Set(demos.filter((d) => demo(d.email)).map((d) => d.id));
  // Reservas no tiene columna en Restaurant: su marca vive en ReservaConfig (src/lib/reservas/acceso.ts).
  const conReservas = await localesConReservas(locales.map((r) => ({ id: r.id }))).catch(() => new Set<string>());
  for (const [leadId, s] of deLead) {
    const ok = [...s].filter((o) => !esDemo.has(o));
    if (!ok.length) continue;
    const ls = locales.filter((r) => r.ownerId && ok.includes(r.ownerId));
    const nivel = ls.some((r) => PAGADO.has(r.subscriptionStatus)) ? "cliente" : ls.some((r) => r.subscriptionStatus === "TRIALING") ? "prueba" : "cuenta";
    // Día de prueba: del local en prueba que termina más tarde.
    let prueba: ClienteQC["prueba"] = null;
    if (nivel === "prueba") {
      const fin = ls.filter((r) => r.subscriptionStatus === "TRIALING" && r.trialEndsAt).map((r) => r.trialEndsAt!.getTime()).sort((a, b) => b - a)[0];
      if (fin) {
        const dia = Math.min(DIAS_PRUEBA, Math.max(1, Math.floor((Date.now() - (fin - DIAS_PRUEBA * 864e5)) / 864e5) + 1));
        prueba = { dia, de: DIAS_PRUEBA, fin: new Date(fin).toISOString() };
      }
    }
    const locs = ls.map((r) => ({ name: r.name, slug: r.slug, plan: r.subscriptionStatus, productos: productosDe(r, conReservas.has(r.id)) }));
    const productos = PRODUCTOS_QC.map((p) => p.id).filter((id) => locs.some((x) => x.productos.includes(id)));
    out.set(leadId, { nivel, locales: locs, productos, prueba });
  }
  return out;
}

/** Leads del CRM agrupados por si ya están en QuieroComer, para el filtro «QuieroComer» del CRM (dueño, dic 2026):
 *  cliente (algún local con plan pagado) y prueba (en prueba gratis). Mismas cuatro formas de encontrar la cuenta que
 *  clientesQC. Guardado 2 min para no frenar cada carga del CRM. */
export const nivelesQC = unstable_cache(calcularNiveles, ["crm-niveles-qc-v3"], { revalidate: 120 });

async function calcularNiveles(): Promise<{ cliente: string[]; prueba: string[]; prod: Partial<Record<ProductoQC, string[]>> }> {
  const leads = await prisma.lead.findMany({
    where: CRM_CON_CONTACTO,
    select: { id: true, email: true, whatsapp: true, generatedSlug: true, convertedToOwnerId: true, crmStatus: true },
  });
  const qc = await clientesQC(leads);
  const de = (n: ClienteQC["nivel"]) => [...qc.entries()].filter(([, c]) => c.nivel === n).map(([id]) => id);
  const prod: Partial<Record<ProductoQC, string[]>> = {};
  // Solo clientes que pagan: a los que están en prueba o solo con cuenta no se les muestran productos (dueño, dic 2026).
  for (const [id, c] of qc) if (c.nivel === "cliente") for (const p of c.productos) (prod[p] ||= []).push(id);
  return { cliente: de("cliente"), prueba: de("prueba"), prod };
}

/** Texto de la pastilla: «En prueba · día 3 de 7» (o el nombre del nivel). */
export const etiquetaQC = (c: ClienteQC) => c.nivel === "prueba" && c.prueba ? `En prueba · día ${c.prueba.dia} de ${c.prueba.de}` : NIVEL_QC[c.nivel].label;

export const NIVEL_QC: Record<ClienteQC["nivel"], { label: string; cls: string }> = {
  cliente: { label: "Cliente QuieroComer", cls: "g" },
  prueba: { label: "En prueba", cls: "p" },
  cuenta: { label: "Con cuenta", cls: "" },
};
export const PLAN_QC: Record<string, string> = {
  ACTIVE: "Plan activo", PAST_DUE: "Plan con pago atrasado", TRIALING: "En prueba gratis", NONE: "Sin plan", CANCELED: "Plan cancelado", UNPAID: "Plan impago",
};
