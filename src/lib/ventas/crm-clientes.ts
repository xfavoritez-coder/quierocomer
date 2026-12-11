import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

// CRM de /ventas (dic 2026).
//
// 1) Quiénes aparecen: solo los locales con los que se puede hablar, es decir, que dejaron correo o teléfono
//    (el funnel de /subircarta siempre pide correo) y los capturados en terreno por un vendedor. Así quedan
//    fuera los locales sacados de Google Maps (se crearon sin dueño real, sin correo ni teléfono) y la cuenta
//    de muestra (correo .invalid). No se borra nada: solo se filtra al listar.
export const CRM_CON_CONTACTO: Prisma.LeadWhereInput = {
  AND: [
    { OR: [{ captureSource: null }, { captureSource: { not: "example" } }] },
    // Los importados en masa desde Google Places (scripts/importar-*.ts) no son contactos reales (dueño, dic 2026).
    { NOT: { ownerName: "Google Places Import" } },
    // Borrados desde la ficha («Borrar cliente»): quedan guardados, pero no se muestran.
    { crmStatus: { notIn: ["eliminado", "cliente_qc"] } }, // y los marcados a mano como «Cliente QuieroComer»
    // Y los de las demás importaciones (proveedores, Gourmedia, etc.), que se crean con este correo genérico.
    { NOT: { email: { equals: "import@quierocomer.com", mode: "insensitive" } } },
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
export type ClienteQC = { nivel: "cliente" | "prueba" | "cuenta"; locales: { name: string; slug: string; plan: string }[] };
type LeadMin = { id: string; email: string | null; whatsapp: string | null; generatedSlug: string | null; convertedToOwnerId: string | null };

const tel8 = (t: string | null | undefined) => { const d = (t || "").replace(/\D/g, ""); return d.length >= 8 ? d.slice(-8) : ""; };
const mail = (e: string | null | undefined) => { const m = (e || "").trim().toLowerCase(); return m.includes("@") && !m.endsWith(".invalid") ? m : ""; };
const PAGADO = new Set(["ACTIVE", "PAST_DUE"]);

export async function clientesQC(leads: LeadMin[]): Promise<Map<string, ClienteQC>> {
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
      select: { name: true, slug: true, ownerId: true, subscriptionStatus: true },
    }),
    prisma.restaurantOwner.findMany({ where: { id: { in: todos } }, select: { id: true, email: true } }),
  ]);
  const esDemo = new Set(demos.filter((d) => demo(d.email)).map((d) => d.id));
  for (const [leadId, s] of deLead) {
    const ok = [...s].filter((o) => !esDemo.has(o));
    if (!ok.length) continue;
    const ls = locales.filter((r) => r.ownerId && ok.includes(r.ownerId));
    const nivel = ls.some((r) => PAGADO.has(r.subscriptionStatus)) ? "cliente" : ls.some((r) => r.subscriptionStatus === "TRIALING") ? "prueba" : "cuenta";
    out.set(leadId, { nivel, locales: ls.map((r) => ({ name: r.name, slug: r.slug, plan: r.subscriptionStatus })) });
  }
  return out;
}

/** Ids de los leads que ya son clientes de QuieroComer (algún local de su cuenta con plan pagado), con las mismas
 *  cuatro formas de encontrar la cuenta que clientesQC. El CRM no los muestra (dueño, dic 2026): no se borra nada. */
export async function leadsClientesPagados(): Promise<string[]> {
  const pagados = await prisma.restaurant.findMany({
    where: { subscriptionStatus: { in: ["ACTIVE", "PAST_DUE"] }, isDemo: false, ownerId: { not: null }, NOT: { id: { startsWith: "qcdemo" } } },
    select: { ownerId: true },
  });
  const demo = (e: string | null | undefined) => { const m = (e || "").trim().toLowerCase(); return m === "demo" || m.endsWith(".invalid"); };
  const duenos = (await prisma.restaurantOwner.findMany({
    where: { id: { in: [...new Set(pagados.map((r) => r.ownerId as string))] } }, select: { id: true, email: true, whatsapp: true },
  })).filter((d) => !demo(d.email));
  if (!duenos.length) return [];
  const ownerIds = duenos.map((d) => d.id);
  const correos = [...new Set(duenos.map((d) => mail(d.email)).filter(Boolean))];
  const tels = new Set(duenos.map((d) => tel8(d.whatsapp)).filter(Boolean));
  const slugs = (await prisma.restaurant.findMany({ where: { ownerId: { in: ownerIds } }, select: { slug: true } })).map((r) => r.slug);
  const [directos, conTel] = await Promise.all([
    prisma.lead.findMany({
      where: { OR: [{ convertedToOwnerId: { in: ownerIds } }, { email: { in: correos, mode: "insensitive" } }, { generatedSlug: { in: slugs } }] },
      select: { id: true },
    }),
    tels.size ? prisma.lead.findMany({ where: { whatsapp: { not: "" } }, select: { id: true, whatsapp: true } }) : Promise.resolve([]),
  ]);
  return [...new Set([...directos.map((l) => l.id), ...conTel.filter((l) => tels.has(tel8(l.whatsapp))).map((l) => l.id)])];
}

export const NIVEL_QC: Record<ClienteQC["nivel"], { label: string; cls: string }> = {
  cliente: { label: "Cliente QuieroComer", cls: "g" },
  prueba: { label: "En prueba", cls: "p" },
  cuenta: { label: "Con cuenta", cls: "" },
};
export const PLAN_QC: Record<string, string> = {
  ACTIVE: "Plan activo", PAST_DUE: "Plan con pago atrasado", TRIALING: "En prueba gratis", NONE: "Sin plan", CANCELED: "Plan cancelado", UNPAID: "Plan impago",
};
