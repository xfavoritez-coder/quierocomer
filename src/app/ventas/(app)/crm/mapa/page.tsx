import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getCurrentSeller } from "@/lib/ventas/session";
import { CRM_ESTADOS, ESTADOS_COMO_NUEVO, estadoCrm } from "@/lib/ventas/crm";
import { CRM_CON_CONTACTO } from "@/lib/ventas/crm-clientes";
import { ubicacionLead } from "@/lib/ventas/crm-ubicacion";
import { aplicarDireccionesPendientes } from "@/lib/ventas/direcciones-pendientes";
import FiltrosAuto from "../FiltrosAuto";
import RefrescoCrm from "../RefrescoCrm";

const msAhora = () => Date.now();
import MapaTodos from "./MapaTodos";
import UbicarGoogle from "./UbicarGoogle";
import type { PinCrm } from "./MapaTodosLeaflet";

export const dynamic = "force-dynamic";
export const metadata = { title: "Mapa · CRM · QuieroComer Ventas" };

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

// Mapa del CRM (dueño, dic 2026): todos los locales del CRM en el mapa, con el color de su estado. La dirección sale de
// sus notas «address» o del local de QuieroComer al que están ligados; a los que no tienen, un administrador los busca
// en Google desde aquí. Mismos filtros que la lista (?q=…&estado=…).
export default async function CrmMapaPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const seller = await getCurrentSeller();
  await aplicarDireccionesPendientes();
  const q = one(sp.q).trim().slice(0, 80);
  const estado = one(sp.estado);
  const where: Prisma.LeadWhereInput = {
    AND: [
      CRM_CON_CONTACTO,
      estado ? { crmStatus: estado === "nuevo" ? { in: [...ESTADOS_COMO_NUEVO] } : estado } : {},
      q ? { OR: ["localName", "ownerName", "email", "whatsapp", "commune", "city", "generatedSlug"].map((f) => ({ [f]: { contains: q, mode: "insensitive" } })) } : {},
    ],
  };
  const leads = await prisma.lead.findMany({
    where,
    orderBy: { updatedAt: "desc" },
    take: 5000,
    select: { id: true, localName: true, crmStatus: true, crmNotes: true, generatedSlug: true, commune: true, city: true },
  });
  const slugs = [...new Set(leads.map((l) => l.generatedSlug).filter((s): s is string => !!s))];
  const locales = slugs.length ? await prisma.restaurant.findMany({ where: { slug: { in: slugs } }, select: { slug: true, name: true, address: true, lat: true, lng: true } }) : [];
  const porSlug = new Map(locales.map((r) => [r.slug, r]));

  const pins: PinCrm[] = [];
  const sin: { id: string; n: string; d: string; z: string }[] = [];
  for (const l of leads) {
    const r = l.generatedSlug ? porSlug.get(l.generatedSlug) : undefined;
    const u = ubicacionLead(l.crmNotes, r);
    const st = estadoCrm(l.crmStatus);
    const n = l.localName || r?.name || "Local sin nombre";
    if (u.lat != null && u.lng != null) pins.push({ id: l.id, n, e: st.label, c: st.color, lat: u.lat, lng: u.lng, d: u.texto });
    else sin.push({ id: l.id, n, d: u.texto, z: l.commune || l.city || "" });
  }
  // Leyenda = filtro por estado (solo los estados que hay en el mapa).
  const porEstado = new Map<string, number>();
  for (const l of leads) { const id = estadoCrm(l.crmStatus).id; porEstado.set(id, (porEstado.get(id) || 0) + 1); }
  const qs = (cambios: Record<string, string>) => { const u = new URLSearchParams(); const t = { q, estado, ...cambios }; for (const [k, v] of Object.entries(t)) if (v) u.set(k, v); const s = u.toString(); return s ? `?${s}` : ""; };
  const volver = `/ventas/crm/mapa${qs({})}`;

  return (
    <div className="vx">
      <RefrescoCrm t={msAhora()} />
      <div className="crm-hd">
        <div>
          <h1>Mapa del CRM</h1>
          <p><span className="ventas-mono">{pins.length}</span> {pins.length === 1 ? "local" : "locales"} en el mapa{sin.length ? <> · <span className="ventas-mono">{sin.length}</span> sin ubicación</> : null}. Toca un punto para ver el local.</p>
        </div>
        <div className="crm-hd-b">
          <Link href={`/ventas/crm${qs({})}`} className="ventas-btn ghost">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" /></svg>
            Ver lista
          </Link>
        </div>
      </div>

      <form className="crm-filters" action="/ventas/crm/mapa" method="get">
        <input className="ventas-input" type="search" name="q" defaultValue={q} placeholder="Buscar por local, contacto, correo, teléfono o comuna" aria-label="Buscar" />
        <select className="ventas-input" name="estado" defaultValue={estado} aria-label="Estado">
          <option value="">Cualquier estado</option>
          {CRM_ESTADOS.map((e) => <option key={e.id} value={e.id}>{e.label}</option>)}
        </select>
        <FiltrosAuto />
        {(q || estado) && <Link href="/ventas/crm/mapa" className="ventas-btn ghost">Limpiar</Link>}
      </form>

      {seller?.role === "ADMIN" && sin.length > 0 && <UbicarGoogle ids={sin.map((s) => s.id)} />}

      <MapaTodos pins={pins} />

      <div className="crm-mapa-ley">
        {CRM_ESTADOS.filter((e) => porEstado.get(e.id)).map((e) => (
          <Link key={e.id} href={`/ventas/crm/mapa${qs({ estado: estado === e.id ? "" : e.id })}`} style={{ color: "inherit", textDecoration: "none", fontWeight: estado === e.id ? 800 : 500 }}>
            <span><i style={{ background: e.color }} />{e.label} <span className="ventas-mono">{porEstado.get(e.id)}</span></span>
          </Link>
        ))}
      </div>

      {sin.length > 0 && (
        <details className="crm-sinubic">
          <summary>Sin ubicación ({sin.length})</summary>
          <div className="crm-list" style={{ marginTop: 8 }}>
            {sin.slice(0, 300).map((s) => (
              <Link key={s.id} href={`/ventas/crm/${s.id}?volver=${encodeURIComponent(volver)}`} className="crm-row">
                <div style={{ minWidth: 0 }}>
                  <div className="n">{s.n}</div>
                  <div className="s">{s.d ? `${s.d} · sin ubicar en el mapa` : s.z ? `${s.z} · sin dirección` : "Sin dirección"}</div>
                </div>
                <span className="ventas-mono" style={{ fontSize: 13, color: "var(--brown)", fontWeight: 700, whiteSpace: "nowrap" }}>Agregar →</span>
              </Link>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}
