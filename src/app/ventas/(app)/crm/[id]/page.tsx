import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getCurrentSeller } from "@/lib/ventas/session";
import { estadoCrm, estadoVisible, type CrmNota } from "@/lib/ventas/crm";
import CrmAcciones from "./CrmAcciones";
import BorrarCliente, { RestaurarCliente } from "./BorrarCliente";
import ReintentarCarta from "./ReintentarCarta";
import { motivoCarta } from "@/lib/ventas/motivo-carta";
import { ubicacionLead } from "@/lib/ventas/crm-ubicacion";
import DireccionCrm from "./DireccionCrm";
import MapaCrm from "./MapaCrm";
import { NIVEL_QC, PLAN_QC, PRODUCTOS_QC, clientesQC, etiquetaQC } from "@/lib/ventas/crm-clientes";

export const dynamic = "force-dynamic";
export const metadata = { title: "Local · CRM · QuieroComer Ventas" };

const EVENTOS: Record<string, string> = {
  captured: "Capturado en terreno",
  demo_started: "Demo iniciada",
  chapter_viewed: "Vio un capítulo de la demo",
  link_opened: "Abrió el enlace",
  waiter_called: "Probó llamar al garzón",
  test_order: "Pedido de prueba",
  email_sent: "Correo enviado",
  status_changed: "Cambio de estado",
  note: "Nota",
  interest_updated: "Intereses actualizados",
};

const telIntl = (t: string) => { const d = t.replace(/\D/g, ""); return d.length === 9 && d.startsWith("9") ? "56" + d : d; };
// +56 9 6176 2204
const telLindo = (t: string) => { const d = telIntl(t); return d.length === 11 && d.startsWith("569") ? `+56 9 ${d.slice(3, 7)} ${d.slice(7)}` : t; };

const CARTA: Record<string, { label: string; color: string }> = {
  PENDING: { label: "Pendiente", color: "#78716C" },
  PROCESSING: { label: "Procesando", color: "#2563EB" },
  READY: { label: "Lista", color: "#15803D" },
  DELIVERED: { label: "Entregada", color: "#15803D" },
  FAILED: { label: "No se pudo leer", color: "#DC2626" },
};

// Íconos de la ficha (trazo, 16 px).
const IC: Record<string, React.ReactNode> = {
  pin: <><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" /></>,
  persona: <><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /></>,
  fono: <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" />,
  correo: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></>,
  llegada: <><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" /><path d="m10 17 5-5-5-5M15 12H3" /></>,
  fecha: <><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" /></>,
  carta: <><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" /><path d="M14 3v6h6M8 13h8M8 17h5" /></>,
  cuenta: <><circle cx="12" cy="12" r="9" /><path d="m8 12 3 3 5-6" /></>,
};
function Fila({ ic, k, children }: { ic: string; k: string; children: React.ReactNode }) {
  return (
    <div className="cf-row">
      <span className="cf-ic"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{IC[ic]}</svg></span>
      <div className="cf-t"><small>{k}</small><div className="v">{children}</div></div>
    </div>
  );
}

// «← CRM» vuelve a la lista con los filtros con que se entró, o al mapa / a los borrados.
const volverOk = (v: string) => v.startsWith("/ventas/crm") && (!v.startsWith("/ventas/crm/") || /^\/ventas\/crm\/(mapa|borrados)(\?|$)/.test(v));

// Ficha del local en el CRM: datos, estado, seguimiento, notas y toda su actividad.
export default async function CrmLeadPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ volver?: string | string[] }> }) {
  const { id } = await params;
  // «← CRM» vuelve a la lista con los mismos filtros con que se entró (dueño, dic 2026).
  const v = (await searchParams).volver;
  const seller = (await getCurrentSeller())!;
  const lead = await prisma.lead.findUnique({
    where: { id },
    select: {
      id: true, localName: true, ownerName: true, email: true, whatsapp: true, city: true, commune: true, cuisine: true, cartaType: true, cartaUrl: true, cartaStatus: true, cartaFileUrl: true, errorLog: true,
      generatedSlug: true, captureSource: true, sellerId: true, convertedToOwnerId: true, crmStatus: true, crmNotes: true, crmFollowUpAt: true, crmStatusHistory: true,
      createdAt: true, completedAt: true, deliveredAt: true, emailOpenedAt: true, emailClickedAt: true, whatsappClickedAt: true, panelVisitedAt: true, activatedAt: true,
      seller: { select: { name: true } },
      leadEvents: { orderBy: { createdAt: "desc" }, take: 60, select: { id: true, type: true, chapter: true, actor: true, payload: true, createdAt: true } },
    },
  });
  // Los borrados («Borrar cliente») solo los ven los administradores, desde «Borrados», para poder restaurarlos.
  const borrado = lead?.crmStatus === "eliminado";
  if (!lead || lead.captureSource === "example" || (borrado && seller.role !== "ADMIN")) notFound();
  const volver = borrado ? "/ventas/crm/borrados" : typeof v === "string" && volverOk(v) ? v : "/ventas/crm";

  const restaurant = lead.generatedSlug ? await prisma.restaurant.findUnique({ where: { slug: lead.generatedSlug }, select: { slug: true, name: true, isActive: true, isDemo: true, logoUrl: true, address: true, lat: true, lng: true } }) : null;
  const qc = (await clientesQC([lead])).get(lead.id) || null;
  // Ya paga un plan: queda con el estado «Cliente QuieroComer» (igual que en la lista del CRM).
  if (qc?.nivel === "cliente" && lead.crmStatus !== "cliente_qc" && !borrado) {
    await prisma.lead.update({ where: { id: lead.id }, data: { crmStatus: "cliente_qc" } }).catch(() => null);
    lead.crmStatus = "cliente_qc";
  }
  const st = estadoCrm(lead.crmStatus);
  const notas = ((lead.crmNotes ?? []) as CrmNota[]).filter((n) => n && n.text).sort((a, b) => (b.ts || "").localeCompare(a.ts || ""));
  const correo = lead.email || notas.find((n) => n.kind === "email")?.value || "";
  // Dirección: la nota «address» más reciente (terreno, formulario del Marketplace, editada aquí o buscada en Google),
  // con su ubicación; si no tiene, la del local de QuieroComer al que está ligado.
  const ubic = ubicacionLead(lead.crmNotes, restaurant);
  const direccion = ubic.texto, dirLat = ubic.lat, dirLng = ubic.lng;
  const nombre = lead.localName || restaurant?.name || "Local sin nombre";
  const dueno = lead.ownerName && !/ import$/i.test(lead.ownerName) ? lead.ownerName : "";
  const todasNotas = (lead.crmNotes ?? []) as CrmNota[];
  const llego = lead.sellerId ? `Terreno${lead.seller ? ` · ${lead.seller.name}` : ""}`
    : lead.captureSource === "marketplace" || todasNotas.some((n) => n?.kind === "marketplace") ? "Formulario del Marketplace"
    : lead.captureSource === "panel" ? "Se registró en el panel"
    : "Subió su carta en la web";
  const sinCarta = !lead.cartaUrl && lead.cartaType !== "PHOTO" && (lead.captureSource === "marketplace" || lead.captureSource === "panel" || !!lead.sellerId);
  const carta = CARTA[lead.cartaStatus] ?? { label: lead.cartaStatus.toLowerCase(), color: "#78716C" };
  const cuenta = qc ? NIVEL_QC[qc.nivel].label : lead.activatedAt ? "Cuenta activada" : lead.convertedToOwnerId ? "Cuenta creada, sin activar" : "Sin cuenta";
  const borradoEl = borrado ? ((lead.crmStatusHistory ?? []) as { status?: string; ts?: string; by?: string }[]).filter((h) => h?.status === "eliminado" && h.ts).pop() : undefined;
  const fmt = (d: Date | string) => new Date(d).toLocaleString("es-CL", { day: "2-digit", month: "short", year: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Santiago" });
  const propio = !!lead.sellerId && (seller.role === "ADMIN" || lead.sellerId === seller.id);

  // Actividad: hitos del registro web + historial de estados + eventos de terreno, de lo más nuevo a lo más antiguo.
  const hitos: { t: Date; label: string; sub?: string; c?: string }[] = [
    { t: lead.createdAt, label: lead.sellerId ? "Capturado en terreno" : "Se registró en QuieroComer", c: "#FEAC01" },
    ...([
      [lead.completedAt, "Completó el formulario"],
      [lead.deliveredAt, "Carta entregada"],
      [lead.emailOpenedAt, "Abrió el correo"],
      [lead.emailClickedAt, "Hizo clic en el correo"],
      [lead.whatsappClickedAt, "Hizo clic en el WhatsApp"],
      [lead.panelVisitedAt, "Entró al panel"],
      [lead.activatedAt, "Activó su cuenta"],
    ] as [Date | null, string][]).filter(([t]) => t).map(([t, label]) => ({ t: t!, label, c: "#16A34A" })),
    ...((lead.crmStatusHistory ?? []) as { status?: string; ts?: string; by?: string }[]).filter((h) => h?.ts && h.status).map((h) => ({ t: new Date(h.ts!), label: `Estado: ${estadoCrm(h.status!).label}`, sub: h.by, c: estadoCrm(h.status!).color })),
    ...lead.leadEvents.filter((e) => e.type !== "status_changed" && e.type !== "note").map((e) => ({ t: e.createdAt, label: EVENTOS[e.type] || e.type.replace(/_/g, " "), sub: e.chapter || undefined })),
  ].sort((a, b) => b.t.getTime() - a.t.getTime());

  return (
    <div className="vx" style={{ display: "grid", gap: 16 }}>
      <Link href={volver} style={{ color: "var(--ink-2)", fontSize: 14, textDecoration: "none" }}>{borrado ? "← Borrados" : "← CRM"}</Link>
      {borrado && <RestaurarCliente id={lead.id} cuando={borradoEl?.ts ? `Lo borró ${borradoEl.by || "alguien"} el ${new Date(borradoEl.ts).toLocaleDateString("es-CL", { day: "numeric", month: "long", year: "numeric", timeZone: "America/Santiago" })}. ` : ""} />}

      <div className="crm-card" style={{ display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap" }}>
        <div style={{ flex: "1 1 240px", minWidth: 0 }}>
          <h1 style={{ fontSize: 26 }}>{nombre}{qc && qc.nivel === "prueba" && <span className={`crm-badge ${NIVEL_QC[qc.nivel].cls}`} style={{ fontSize: 12, verticalAlign: 5 }}>{etiquetaQC(qc)}</span>}</h1>
          <div style={{ color: "var(--ink-2)", fontSize: 14, marginTop: 4 }}>
            {[dueno && `Contacto: ${dueno}`, lead.cuisine, lead.commune || lead.city, llego].filter(Boolean).join(" · ")}
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
            {lead.whatsapp && <a className="ventas-btn ghost" style={{ padding: "8px 12px", fontSize: 14 }} href={`https://wa.me/${telIntl(lead.whatsapp)}`} target="_blank" rel="noreferrer">WhatsApp</a>}
            {lead.whatsapp && <a className="ventas-btn ghost" style={{ padding: "8px 12px", fontSize: 14 }} href={`tel:+${telIntl(lead.whatsapp)}`}>Llamar</a>}
            {correo && <a className="ventas-btn ghost" style={{ padding: "8px 12px", fontSize: 14 }} href={`mailto:${correo}`}>Correo</a>}
            {restaurant?.isActive && <a className="ventas-btn ghost" style={{ padding: "8px 12px", fontSize: 14 }} href={`/qr/${restaurant.slug}`} target="_blank" rel="noreferrer">Ver su carta ↗</a>}
            {propio && <Link className="ventas-btn ghost" style={{ padding: "8px 12px", fontSize: 14 }} href={`/ventas/${lead.id}`}>Ficha de terreno →</Link>}
          </div>
        </div>
        <span className="crm-pill" style={{ color: st.color, background: `${st.color}1A`, fontSize: 13, padding: "6px 12px" }}>{st.label}</span>
      </div>

      <div className="crm-grid">
        <div className="crm-col" style={{ display: "grid", gap: 16, minWidth: 0 }}>
          {!borrado && <CrmAcciones id={lead.id} estado={estadoVisible(lead.crmStatus)} seguimiento={lead.crmFollowUpAt?.toISOString() ?? null} />}

          <div className="crm-card">
            <h2>Notas y mensajes</h2>
            {notas.length ? (
              <div className="crm-notes" style={{ marginTop: 0 }}>
                {notas.map((n, i) => (
                  <div key={i} className={`crm-note${n.kind ? " sys" : ""}`}>{n.text}<small>{[n.by, n.ts && fmt(n.ts)].filter(Boolean).join(" · ")}</small></div>
                ))}
              </div>
            ) : <p style={{ margin: 0, fontSize: 14, color: "var(--ink-3)" }}>Aún no hay notas. Escribe la primera arriba.</p>}
          </div>
        </div>

        <div className="crm-col" style={{ display: "grid", gap: 16, minWidth: 0 }}>
          <div className="crm-card crm-ficha">
            <div className="cf-hd">
              {restaurant?.logoUrl
                // eslint-disable-next-line @next/next/no-img-element
                ? <img className="cf-av" src={restaurant.logoUrl} alt="" />
                : <span className="cf-av" aria-hidden="true">{nombre.trim().charAt(0).toUpperCase() || "?"}</span>}
              <div style={{ minWidth: 0 }}>
                <b>{nombre}</b>
                <small>{[lead.cuisine, lead.commune || lead.city].filter(Boolean).join(" · ") || "Ficha del local"}</small>
              </div>
            </div>

            <div className="cf-sec">El local</div>
            <Fila ic="pin" k="Dirección"><DireccionCrm id={lead.id} texto={direccion} lat={dirLat} lng={dirLng} /></Fila>
            {dirLat != null && dirLng != null ? <div style={{ marginTop: -4 }}><MapaCrm lat={dirLat} lng={dirLng} /></div> : null}

            <div className="cf-sec">Dueño</div>
            <Fila ic="persona" k="Nombre">{dueno || <span className="cf-0">Sin nombre</span>}</Fila>
            <Fila ic="fono" k="WhatsApp">{lead.whatsapp ? <a href={`https://wa.me/${telIntl(lead.whatsapp)}`} target="_blank" rel="noreferrer">{telLindo(lead.whatsapp)}</a> : <span className="cf-0">Sin teléfono</span>}</Fila>
            <Fila ic="correo" k="Correo">{correo ? <a href={`mailto:${correo}`}>{correo}</a> : <span className="cf-0">Sin correo</span>}</Fila>

            <div className="cf-sec">Registro</div>
            <Fila ic="llegada" k="Llegó por">{llego}</Fila>
            <Fila ic="fecha" k="Fecha">{fmt(lead.createdAt)}</Fila>
            <Fila ic="carta" k="Carta">
              {sinCarta ? <span className="cf-0">No subió carta</span> : (
                <span className="cf-carta">
                  <span className="crm-pill" style={{ color: carta.color, background: `${carta.color}1A`, justifySelf: "start" }}>{carta.label}</span>
                  {lead.cartaUrl ? <a href={lead.cartaUrl} target="_blank" rel="noreferrer">{lead.cartaType === "LINK" ? "Ver link" : "Ver archivo"} ↗</a> : lead.cartaType === "PHOTO" ? <span>Fotos</span> : null}
                </span>
              )}
              {lead.cartaStatus === "FAILED" && !borrado && (lead.cartaUrl || lead.cartaFileUrl) && (
                <span style={{ display: "grid", gap: 4, marginTop: 6 }}>
                  {motivoCarta(lead.errorLog) && <small className="cf-err">Motivo: {motivoCarta(lead.errorLog)}</small>}
                  <ReintentarCarta id={lead.id} />
                </span>
              )}
            </Fila>
            <Fila ic="cuenta" k="Cuenta en QuieroComer">{cuenta}</Fila>
          </div>
          {qc && (
            <div className={`crm-card crm-qc ${NIVEL_QC[qc.nivel].cls}`}>
              <h2>{qc.nivel === "cliente" ? "Ya es cliente de QuieroComer" : qc.nivel === "prueba" ? "Está probando QuieroComer" : "Tiene cuenta en QuieroComer"}</h2>
              {qc.prueba && (
                <p style={{ margin: "0 0 10px", fontSize: 14, color: "var(--ink-2)" }}>
                  <b style={{ color: "var(--ink)" }}>Día {qc.prueba.dia} de {qc.prueba.de}</b> de su prueba gratis · termina el {new Date(qc.prueba.fin).toLocaleDateString("es-CL", { day: "numeric", month: "long", timeZone: "America/Santiago" })}
                </p>
              )}
              {qc.locales.length ? (
                <ul className="crm-qcl">
                  {qc.locales.map((r) => (
                    <li key={r.slug}>
                      <span><b>{r.name}</b><small>{qc.manual ? "Cliente QuieroComer" : PLAN_QC[r.plan] || r.plan}</small>
                        {qc.nivel !== "cliente" ? null : r.productos.length ? <span className="crm-prods">{r.productos.map((p) => <span key={p}>{PRODUCTOS_QC.find((x) => x.id === p)!.label}</span>)}</span> : <em className="crm-prods0">Solo la carta gratis</em>}</span>
                      <a href={`/${r.slug}`} target="_blank" rel="noreferrer">Ver ↗</a>
                    </li>
                  ))}
                </ul>
              ) : qc.manual ? null : <p style={{ margin: 0, fontSize: 14, color: "var(--ink-2)" }}>Creó su cuenta pero todavía no tiene locales.</p>}
              {qc.nivel === "cliente" && (() => {
                // Lo que todavía no tiene en ninguno de sus locales: lo que el vendedor le puede ofrecer.
                const falta = PRODUCTOS_QC.filter((p) => !qc.productos.includes(p.id));
                return falta.length ? <div className="crm-ofrecer"><small>Puedes ofrecerle</small><div className="crm-prods">{falta.map((p) => <span key={p.id} className="no">{p.label}</span>)}</div></div> : null;
              })()}
              {qc.manual && <p style={{ margin: qc.locales.length ? "10px 0 0" : 0, fontSize: 13, color: "var(--ink-3)" }}>Marcado como cliente desde el CRM (estado «Cliente QuieroComer»).</p>}
            </div>
          )}
          <div className="crm-card">
            <h2>Actividad</h2>
            <ul className="crm-tl">
              {hitos.map((h, i) => (
                <li key={i} style={{ "--c": h.c } as React.CSSProperties}><span>{h.label}<small>{[fmt(h.t), h.sub].filter(Boolean).join(" · ")}</small></span></li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {!borrado && !qc && lead.crmStatus !== "cliente_qc" && (seller.role === "ADMIN" || (!!lead.sellerId && lead.sellerId === seller.id)) && <BorrarCliente id={lead.id} nombre={nombre} />}
    </div>
  );
}
