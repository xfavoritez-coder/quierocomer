import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { CRM_ESTADOS, CRM_GRUPOS, ESTADOS_COMO_NUEVO, estadoCrm } from "@/lib/ventas/crm";
import { sincronizarLocalesSinLead } from "@/lib/ventas/crm-sync";
import { aplicarDireccionesPendientes } from "@/lib/ventas/direcciones-pendientes";
import FiltrosAuto from "./FiltrosAuto";
import RefrescoCrm from "./RefrescoCrm";
import { leadContact } from "@/lib/ventas/leads";
import { getCurrentSeller } from "@/lib/ventas/session";
import { CRM_CON_CONTACTO, NIVEL_QC, PRODUCTOS_QC, clientesQC, etiquetaQC, nivelesQC, type ProductoQC } from "@/lib/ventas/crm-clientes";

export const dynamic = "force-dynamic";
export const metadata = { title: "CRM · QuieroComer Ventas" };

const POR_PAGINA = 50;
type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

const msAhora = () => Date.now();

/** Fin del día de hoy en Chile (para «Por seguir»). */
function finDeHoy() {
  const hoy = new Date().toLocaleDateString("en-CA", { timeZone: "America/Santiago" });
  return new Date(new Date(`${hoy}T23:59:59-03:00`).getTime() + 3600000); // holgura por horario de verano
}

// CRM de /ventas: los locales que dejaron su correo o teléfono (funnel de /subircarta y registro en el panel)
// y los capturados en terreno. Los sacados de Google Maps (sin contacto) no aparecen. Cada uno indica si ya
// está en QuieroComer (cliente con plan, en prueba o solo con cuenta). Filtros en la URL: ?ver=grupo&q=texto&origen=web|terreno&orden=…&p=2
export default async function CrmPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  await sincronizarLocalesSinLead(); // suma al CRM los locales registrados directo en el panel
  await aplicarDireccionesPendientes();
  const ver = one(sp.ver) || "todos";
  const q = one(sp.q).trim().slice(0, 80);
  const origen = one(sp.origen);
  const estado = one(sp.estado);
  // Orden por defecto (dueño, dic 2026): primero los que tienen fecha para seguir, de la más antigua a la más nueva
  // (los atrasados y los de hoy quedan arriba); después el resto por última actividad.
  const orden = one(sp.orden) === "registro" ? "registro" : one(sp.orden) === "actividad" ? "actividad" : "seguir";
  const pagina = Math.max(1, parseInt(one(sp.p)) || 1);
  // Filtro «QuieroComer» (dueño, dic 2026): clientes con plan, en prueba o los que aún no lo son.
  const qcf = ["cliente", "prueba", "no"].includes(one(sp.qc)) ? one(sp.qc) : "";
  // Filtro por producto de QuieroComer (dueño, dic 2026): «pos» = tiene Punto de venta; «sin-pos» = cliente sin él.
  const prodRaw = one(sp.prod);
  const prodId = PRODUCTOS_QC.find((p) => p.id === prodRaw.replace(/^sin-/, ""))?.id as ProductoQC | undefined;
  const prodf = prodId ? prodRaw : "";
  const niv = qcf || prodf ? await nivelesQC().catch(() => ({ cliente: [] as string[], prueba: [] as string[], prod: {} as Partial<Record<ProductoQC, string[]>> })) : null;
  const conProd = prodId && niv ? niv.prod[prodId] || [] : [];
  const filtroProd: Prisma.LeadWhereInput = !prodf || !niv ? {}
    : prodf.startsWith("sin-") ? { AND: [{ OR: [{ id: { in: niv.cliente } }, { crmStatus: "cliente_qc" }] }, { id: { notIn: conProd } }] }
    : { id: { in: conProd } };
  const filtroQC: Prisma.LeadWhereInput =
    !niv || !qcf ? {}
    : qcf === "cliente" ? { OR: [{ id: { in: niv.cliente } }, { crmStatus: "cliente_qc" }] }
    : qcf === "prueba" ? { id: { in: niv.prueba } }
    : { AND: [{ id: { notIn: [...niv.cliente, ...niv.prueba] } }, { crmStatus: { not: "cliente_qc" } }] };

  const base: Prisma.LeadWhereInput = {
    AND: [
      CRM_CON_CONTACTO,
      filtroQC,
      filtroProd,
      origen === "web" ? { sellerId: null } : origen === "terreno" ? { sellerId: { not: null } } : {},
      q ? { OR: ["localName", "ownerName", "email", "whatsapp", "commune", "city", "generatedSlug"].map((f) => ({ [f]: { contains: q, mode: "insensitive" } })) } : {},
    ],
  };
  // Una fecha para seguir que pasó hace más de 30 días ya no cuenta (dueño, dic 2026): no sale como «Seguir», no va
  // arriba en la lista ni en «Por seguir». No se borra de la base: si se pone una fecha nueva, vuelve a contar.
  const corte = new Date(msAhora() - 30 * 864e5);
  const seguir: Prisma.LeadWhereInput = { crmFollowUpAt: { gte: corte, lte: finDeHoy() } };
  const grupo = CRM_GRUPOS.find((g) => g.id === ver);
  const where: Prisma.LeadWhereInput = {
    AND: [
      base,
      ver === "por-seguir" ? seguir : grupo?.estados ? { crmStatus: { in: [...grupo.estados] } } : {},
      estado ? { crmStatus: estado === "nuevo" ? { in: [...ESTADOS_COMO_NUEVO] } : estado } : {},
    ],
  };

  const seller = await getCurrentSeller();
  const esAdmin = seller?.role === "ADMIN";
  const sel = { id: true, localName: true, ownerName: true, whatsapp: true, email: true, generatedSlug: true, city: true, commune: true, crmStatus: true, crmFollowUpAt: true, createdAt: true, updatedAt: true, convertedToOwnerId: true, activatedAt: true, sellerId: true, captureSource: true, crmNotes: true, seller: { select: { name: true } } } satisfies Prisma.LeadSelect;
  // Orden «Fecha para seguir»: primero los que tienen una fecha vigente (de la más antigua a la más nueva) y después el
  // resto (sin fecha o vencida hace más de 30 días) por última actividad. Se piden en dos partes para paginar bien.
  const traerLeads = async () => {
    const skip = (pagina - 1) * POR_PAGINA;
    if (orden !== "seguir") return prisma.lead.findMany({ where, orderBy: orden === "registro" ? { createdAt: "desc" } : { updatedAt: "desc" }, skip, take: POR_PAGINA, select: sel });
    const conFecha: Prisma.LeadWhereInput = { AND: [where, { crmFollowUpAt: { gte: corte } }] };
    const resto: Prisma.LeadWhereInput = { AND: [where, { OR: [{ crmFollowUpAt: null }, { crmFollowUpAt: { lt: corte } }] }] };
    const nCon = await prisma.lead.count({ where: conFecha });
    const a = skip < nCon ? await prisma.lead.findMany({ where: conFecha, orderBy: [{ crmFollowUpAt: "asc" }, { updatedAt: "desc" }], skip, take: POR_PAGINA, select: sel }) : [];
    const falta = POR_PAGINA - a.length;
    const b = falta > 0 ? await prisma.lead.findMany({ where: resto, orderBy: { updatedAt: "desc" }, skip: Math.max(0, skip - nCon), take: falta, select: sel }) : [];
    return [...a, ...b];
  };
  const [porEstado, nSeguir, total, leads, nBorrados] = await Promise.all([
    prisma.lead.groupBy({ by: ["crmStatus"], where: base, _count: { _all: true } }),
    prisma.lead.count({ where: { AND: [base, seguir] } }),
    prisma.lead.count({ where }),
    traerLeads(),
    // «Borrados»: solo los administradores ven el enlace (escondido al final de la lista).
    esAdmin ? prisma.lead.count({ where: { crmStatus: "eliminado", OR: [{ captureSource: null }, { captureSource: { not: "example" } }] } }) : Promise.resolve(0),
  ]);

  const qc = await clientesQC(leads);
  // Los que ya pagan un plan quedan con el estado «Cliente QuieroComer» (dueño, dic 2026: un solo indicador, sin la
  // pastilla verde aparte). Se guarda el estado para que también cuenten en «Ganados».
  const yaClientes = leads.filter((l) => qc.get(l.id)?.nivel === "cliente" && l.crmStatus !== "cliente_qc").map((l) => l.id);
  if (yaClientes.length) {
    await prisma.lead.updateMany({ where: { id: { in: yaClientes }, crmStatus: { not: "eliminado" } }, data: { crmStatus: "cliente_qc" } }).catch(() => null);
    for (const l of leads) if (yaClientes.includes(l.id)) l.crmStatus = "cliente_qc";
  }
  const cuenta = (estados: readonly string[] | null) => porEstado.filter((r) => !estados || estados.includes(r.crmStatus)).reduce((a, r) => a + r._count._all, 0);
  const href = (cambios: Record<string, string | number | null>) => {
    const u = new URLSearchParams();
    const actual: Record<string, string> = { ver, q, origen, estado, qc: qcf, prod: prodf, orden: orden === "seguir" ? "" : orden, p: pagina > 1 ? String(pagina) : "" };
    for (const [k, v] of Object.entries({ ...actual, ...cambios })) if (v && !(k === "ver" && v === "todos")) u.set(k, String(v));
    const s = u.toString();
    return `/ventas/crm${s ? `?${s}` : ""}`;
  };
  const fmt = (d: Date) => d.toLocaleDateString("es-CL", { day: "2-digit", month: "short", timeZone: "America/Santiago" });
  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA));
  const ahora = msAhora();
  const hoyTxt = fmt(new Date(ahora));

  return (
    <div className="vx">
      <div className="crm-hd">
        <div>
          <h1>CRM</h1>
          <p>Locales que dejaron su correo o teléfono (web y panel) y los de terreno. <span className="ventas-mono">{cuenta(null)}</span> en total.</p>
        </div>
        <div className="crm-hd-b">
          <Link href={`/ventas/crm/mapa${(() => { const u = new URLSearchParams(); if (q) u.set("q", q); if (estado) u.set("estado", estado); const t = u.toString(); return t ? `?${t}` : ""; })()}`} className="ventas-btn ghost">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2z" /><path d="M9 4v14M15 6v14" /></svg>
            Ver en el mapa
          </Link>
        </div>
      </div>


      <form className="crm-filters" action="/ventas/crm" method="get">
        {ver !== "todos" && <input type="hidden" name="ver" value={ver} />}
        <input className="ventas-input" type="search" name="q" defaultValue={q} placeholder="Buscar por local, contacto, correo, teléfono o comuna" aria-label="Buscar" />
        <select className="ventas-input" name="estado" defaultValue={estado} aria-label="Estado">
          <option value="">Cualquier estado</option>
          {CRM_ESTADOS.map((e) => <option key={e.id} value={e.id}>{e.label}</option>)}
        </select>
        <select className="ventas-input" name="qc" defaultValue={qcf} aria-label="QuieroComer">
          <option value="">Clientes y no clientes</option>
          <option value="cliente">Clientes QuieroComer</option>
          <option value="prueba">En prueba</option>
          <option value="no">Aún no son clientes</option>
        </select>
        <select className="ventas-input" name="prod" defaultValue={prodf} aria-label="Producto">
          <option value="">Cualquier producto</option>
          <optgroup label="Tiene">
            {PRODUCTOS_QC.map((p) => <option key={p.id} value={p.id}>Con {p.label}</option>)}
          </optgroup>
          <optgroup label="Clientes a los que les falta">
            {PRODUCTOS_QC.map((p) => <option key={p.id} value={`sin-${p.id}`}>Sin {p.label}</option>)}
          </optgroup>
        </select>
        <select className="ventas-input" name="orden" defaultValue={orden === "seguir" ? "" : orden} aria-label="Orden">
          <option value="">Fecha para seguir</option>
          <option value="actividad">Última actividad</option>
          <option value="registro">Fecha de registro</option>
        </select>
        <FiltrosAuto />
        <RefrescoCrm t={ahora} />
        {(q || origen || estado || qcf || prodf || orden !== "seguir") && <Link href={href({ q: null, origen: null, estado: null, qc: null, prod: null, orden: null, p: null })} className="ventas-btn ghost">Limpiar</Link>}
      </form>

      {leads.length === 0 ? (
        <div className="crm-list crm-empty">No hay locales con estos filtros.</div>
      ) : (
        <div className="crm-list">
          {leads.map((l) => {
            const st = estadoCrm(l.crmStatus);
            const segVig = l.crmFollowUpAt && l.crmFollowUpAt >= corte ? l.crmFollowUpAt : null;
            const vencido = segVig && segVig.getTime() < ahora;
            return (
              <Link key={l.id} href={`/ventas/crm/${l.id}${href({}) !== "/ventas/crm" ? `?volver=${encodeURIComponent(href({}))}` : ""}`} className="crm-row">
                <div style={{ minWidth: 0 }}>
                  <div className="n">
                    {l.localName || "Local sin nombre"}
                    {(() => { const c = qc.get(l.id); return c && c.nivel === "prueba" ? <span className={`crm-badge ${NIVEL_QC[c.nivel].cls}`}>{etiquetaQC(c)}</span> : null; })() /* sin «Con cuenta» (dueño, dic 2026) */}
                  </div>
                  {(() => { const c = qc.get(l.id); return c?.nivel === "cliente" && c.productos.length ? <div className="crm-prods">{c.productos.map((p) => <span key={p}>{PRODUCTOS_QC.find((x) => x.id === p)!.label}</span>)}</div> : null; })()}
                  <div className="s">{[l.ownerName, l.commune || l.city, l.sellerId ? `Terreno${l.seller ? ` · ${l.seller.name}` : ""}` : l.captureSource === "panel" ? "Panel" : "Web", l.whatsapp || l.email].filter(Boolean).join(" · ")}</div>
                  {(() => { const d = leadContact(l).address.replace(/,\s*Chile$/i, ""); return d ? <div className="s crm-dir"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" /></svg><span>{d}</span></div> : null; })()}
                </div>
                <span className="crm-pill" style={{ color: st.color, background: `${st.color}1A` }}>{st.label}</span>
                <div className="w">
                  {segVig && <b style={vencido ? { color: "#C2410C" } : undefined}>Seguir {fmt(segVig) === hoyTxt ? "hoy" : fmt(segVig)}</b>}
                  <span className="ventas-mono">reg. {fmt(l.createdAt)}</span>
                </div>
              </Link>
            );
          })}
        </div>
      )}

      {paginas > 1 && (
        <div className="crm-pag">
          {pagina > 1 ? <Link href={href({ p: pagina - 1 })} className="ventas-btn ghost">← Anteriores</Link> : <span />}
          <span className="ventas-mono">{pagina} / {paginas} · {total} locales</span>
          {pagina < paginas ? <Link href={href({ p: pagina + 1 })} className="ventas-btn ghost">Siguientes →</Link> : <span />}
        </div>
      )}
      {esAdmin && nBorrados > 0 && <Link href="/ventas/crm/borrados" className="crm-borrados-lnk">Borrados ({nBorrados})</Link>}
    </div>
  );
}
