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
import { aplicarDireccionesPendientes } from "@/lib/ventas/direcciones-pendientes";
import DireccionCrm from "./DireccionCrm";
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

// Fila de la ficha: etiqueta a la izquierda, dato a la derecha, separadas por una línea fina.
function Fila({ k, children }: { k: string; children: React.ReactNode }) {
  return <div className="cf-row"><span className="cf-k">{k}</span><span className="cf-v">{children}</span></div>;
}
// «raghuveer singa chawhan» → «Raghuveer Singa Chawhan» (solo si viene en minúsculas; si ya trae mayúsculas, se respeta).
const nombrePropio = (s: string) => /(^|\s)[a-záéíóúñ]/.test(s)
  ? s.replace(/\S+/g, (w, i: number) => i > 0 && /^(de|del|la|las|los|y|e|da|van|von)$/i.test(w) ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
  : s;

// «← CRM» vuelve a la lista con los filtros con que se entró, o al mapa / a los borrados.
const volverOk = (v: string) => v.startsWith("/ventas/crm") && (!v.startsWith("/ventas/crm/") || /^\/ventas\/crm\/(mapa|borrados)(\?|$)/.test(v));

// Ficha del local en el CRM: datos, estado, notas y toda su actividad.
export default async function CrmLeadPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ volver?: string | string[] }> }) {
  const { id } = await params;
  await aplicarDireccionesPendientes();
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
  const dueno = lead.ownerName && !/ import$/i.test(lead.ownerName) ? nombrePropio(lead.ownerName.trim()) : "";
  const todasNotas = (lead.crmNotes ?? []) as CrmNota[];
  const llego = lead.sellerId ? `Terreno${lead.seller ? ` · ${lead.seller.name}` : ""}`
    : lead.captureSource === "marketplace" || todasNotas.some((n) => n?.kind === "marketplace") ? "Formulario del Marketplace"
    : lead.captureSource === "panel" ? "Se registró en el panel"
    : "Subió su carta en la web";
  const sinCarta = !lead.cartaUrl && lead.cartaType !== "PHOTO" && (lead.captureSource === "marketplace" || lead.captureSource === "panel" || !!lead.sellerId);
  // Cuenta: «Con cuenta» confundía (al leer la carta se le crea una cuenta que el dueño todavía no usa): solo cuenta
  // como tal si está en prueba, es cliente o ya activó su cuenta.
  const cuenta = qc && qc.nivel !== "cuenta" ? NIVEL_QC[qc.nivel].label : lead.activatedAt ? "Activó su cuenta" : qc || lead.convertedToOwnerId ? "Sin activar" : "Sin cuenta";
  // Carta: lo que subió (link, fotos o PDF) y cómo quedó en QuieroComer.
  const archivos = (lead.cartaFileUrl || "").split(",").map((u) => u.trim()).filter((u) => /^https?:\/\//.test(u));
  const esFoto = (u: string) => lead.cartaType === "PHOTO" || /\.(jpe?g|png|webp|gif|heic|avif)(\?|$)/i.test(u);
  const fotos = archivos.filter(esFoto), docs = archivos.filter((u) => !esFoto(u));
  const dominio = (() => { try { return lead.cartaUrl ? new URL(lead.cartaUrl).hostname.replace(/^www\./, "") : ""; } catch { return lead.cartaUrl || ""; } })();
  const lista = !!restaurant && (lead.cartaStatus === "READY" || lead.cartaStatus === "DELIVERED");
  const borradoEl = borrado ? ((lead.crmStatusHistory ?? []) as { status?: string; ts?: string; by?: string }[]).filter((h) => h?.status === "eliminado" && h.ts).pop() : undefined;
  const tz = "America/Santiago";
  // «15 dic 2026 · 14:02»
  const fecha = (d: Date) => `${d.toLocaleDateString("es-CL", { day: "numeric", month: "short", year: "numeric", timeZone: tz }).replace(/\./g, "")} · ${d.toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: tz })}`;
  const fallo = lead.cartaStatus === "FAILED" && !borrado && !!(lead.cartaUrl || lead.cartaFileUrl);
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

  const listaNotas = (
    <div className="crm-notes" style={{ marginTop: 0 }}>
      {notas.map((n, i) => (
        <div key={i} className={`crm-note${n.kind ? " sys" : ""}`}>
          {n.text}
          {n.seguimiento && <span className="crm-note-seg">Seguimiento: {new Date(n.seguimiento).toLocaleString("es-CL", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: tz })}</span>}
          <small>{[n.by, n.ts && fmt(n.ts)].filter(Boolean).join(" · ")}</small>
        </div>
      ))}
    </div>
  );

  return (
    <div className="vx" style={{ display: "grid", gap: 16 }}>
      <Link href={volver} style={{ color: "var(--ink-2)", fontSize: 14, textDecoration: "none" }}>{borrado ? "← Borrados" : "← CRM"}</Link>
      {borrado && <RestaurarCliente id={lead.id} cuando={borradoEl?.ts ? `Lo borró ${borradoEl.by || "alguien"} el ${new Date(borradoEl.ts).toLocaleDateString("es-CL", { day: "numeric", month: "long", year: "numeric", timeZone: "America/Santiago" })}. ` : ""} />}

      <div className="crm-card crm-cab">
        <div className="crm-cab-top">
          <h1>{nombre}{qc && qc.nivel === "prueba" && <span className={`crm-badge ${NIVEL_QC[qc.nivel].cls}`} style={{ fontSize: 12, verticalAlign: 5 }}>{etiquetaQC(qc)}</span>}</h1>
          <span className="crm-pill" style={{ color: st.color, background: `${st.color}1A` }}>{st.label}</span>
        </div>
        <div className="crm-cab-sub">{[dueno && `Contacto: ${dueno}`, lead.cuisine, lead.commune || lead.city, llego].filter(Boolean).join(" · ")}</div>
        <div className="crm-cab-acc">
          {lead.whatsapp && <a className="ventas-btn ghost" href={`https://wa.me/${telIntl(lead.whatsapp)}`} target="_blank" rel="noreferrer">WhatsApp</a>}
          {lead.whatsapp && <a className="ventas-btn ghost" href={`tel:+${telIntl(lead.whatsapp)}`}>Llamar</a>}
          {correo && <a className="ventas-btn ghost" href={`mailto:${correo}`}>Correo</a>}
          {restaurant?.isActive && <a className="ventas-btn ghost" href={`/qr/${restaurant.slug}`} target="_blank" rel="noreferrer">Ver su carta ↗</a>}
          {propio && <Link className="ventas-btn ghost" href={`/ventas/${lead.id}`}>Ficha de terreno →</Link>}
        </div>
      </div>

      <div className="crm-grid">
        <div className="crm-col" style={{ display: "grid", gap: 16, minWidth: 0 }}>
          {/* Notas y mensajes arriba (solo si hay); debajo, estado y nota nueva (con seguimiento opcional). */}
          {borrado
            ? (notas.length ? <div className="crm-card"><h2>Notas y mensajes</h2>{listaNotas}</div> : null)
            : <CrmAcciones key={`${lead.crmStatus}|${lead.crmFollowUpAt?.toISOString() ?? ""}`} id={lead.id} estado={estadoVisible(lead.crmStatus)} seguimiento={lead.crmFollowUpAt?.toISOString() ?? null}>{notas.length ? listaNotas : null}</CrmAcciones>}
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
                <small>{[lead.cuisine, lead.commune || lead.city].filter(Boolean).join(" · ") || "Datos del local"}</small>
              </div>
            </div>

            <DireccionCrm id={lead.id} texto={direccion} lat={dirLat} lng={dirLng} />

            <div className="cf-sec">Dueño</div>
            <Fila k="Nombre">{dueno || <span className="cf-0">Sin nombre</span>}</Fila>
            <Fila k="WhatsApp">{lead.whatsapp ? <a href={`https://wa.me/${telIntl(lead.whatsapp)}`} target="_blank" rel="noreferrer">{telLindo(lead.whatsapp)}</a> : <span className="cf-0">Sin teléfono</span>}</Fila>
            <Fila k="Correo">{correo ? <a href={`mailto:${correo}`}>{correo}</a> : <span className="cf-0">Sin correo</span>}</Fila>

            <div className="cf-sec">Registro</div>
            <Fila k="Llegó por">{llego}</Fila>
            <Fila k="Fecha">{fecha(lead.createdAt)}</Fila>
            <Fila k="Cuenta">{cuenta}</Fila>

            <div className="cf-sec">Carta</div>
            {sinCarta && !archivos.length ? <p className="cf-nocarta">No subió carta.</p> : (
              <div className="cf-cartas">
                {lead.cartaUrl ? (
                  <a className="cf-cl" href={lead.cartaUrl} target="_blank" rel="noreferrer">
                    <small>Lo que subió</small><b>{dominio || "Su link"}</b><span>Ver link ↗</span>
                  </a>
                ) : fotos.length ? (
                  <a className="cf-cl" href={fotos[0]} target="_blank" rel="noreferrer">
                    <small>Lo que subió</small>
                    <span className="cf-fotos">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {fotos.slice(0, 3).map((f) => <img key={f} src={f} alt="" loading="lazy" />)}
                      {fotos.length > 3 && <em>+{fotos.length - 3}</em>}
                    </span>
                    <span>{fotos.length === 1 ? "Ver foto ↗" : `Ver ${fotos.length} fotos ↗`}</span>
                  </a>
                ) : docs.length ? (
                  <a className="cf-cl" href={docs[0]} target="_blank" rel="noreferrer">
                    <small>Lo que subió</small><b>{docs.length === 1 ? "Un archivo" : `${docs.length} archivos`}</b><span>Ver archivo ↗</span>
                  </a>
                ) : null}
                {lista ? (
                  <a className="cf-cl qc" href={`/qr/${restaurant!.slug}`} target="_blank" rel="noreferrer">
                    <small>En QuieroComer</small><b>Así quedó</b><span>Ver su carta ↗</span>
                  </a>
                ) : (
                  <div className={`cf-cl off${lead.cartaStatus === "FAILED" ? " mal" : ""}`}>
                    <small>En QuieroComer</small>
                    <b>{lead.cartaStatus === "FAILED" ? "No se pudo leer" : lead.cartaStatus === "PROCESSING" ? "Leyéndola…" : "Todavía no"}</b>
                  </div>
                )}
              </div>
            )}

            {fallo && (
              <div className="cf-fallo">
                <b>No pudimos leer su carta</b>
                <p>{motivoCarta(lead.errorLog) || "El lector no logró sacar los platos de su carta."} Vuelve a intentarlo: si sale bien, el dueño recibe su carta lista por correo.</p>
                <ReintentarCarta id={lead.id} />
              </div>
            )}
          </div>
          {/* «Tiene cuenta en QuieroComer» confundía cuando solo subió su carta: la tarjeta queda para clientes y prueba. */}
          {qc && qc.nivel !== "cuenta" && (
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
