import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getCurrentSeller } from "@/lib/ventas/session";
import { estadoCrm, estadoVisible, type CrmNota } from "@/lib/ventas/crm";
import CrmAcciones from "./CrmAcciones";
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

// Ficha del local en el CRM: datos, estado, seguimiento, notas y toda su actividad.
export default async function CrmLeadPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ volver?: string | string[] }> }) {
  const { id } = await params;
  // «← CRM» vuelve a la lista con los mismos filtros con que se entró (dueño, dic 2026).
  const v = (await searchParams).volver;
  const volver = typeof v === "string" && v.startsWith("/ventas/crm") && !v.startsWith("/ventas/crm/") ? v : "/ventas/crm";
  const seller = (await getCurrentSeller())!;
  const lead = await prisma.lead.findUnique({
    where: { id },
    select: {
      id: true, localName: true, ownerName: true, email: true, whatsapp: true, city: true, commune: true, cuisine: true, cartaType: true, cartaUrl: true, cartaStatus: true,
      generatedSlug: true, captureSource: true, sellerId: true, convertedToOwnerId: true, crmStatus: true, crmNotes: true, crmFollowUpAt: true, crmStatusHistory: true,
      createdAt: true, completedAt: true, deliveredAt: true, emailOpenedAt: true, emailClickedAt: true, whatsappClickedAt: true, panelVisitedAt: true, activatedAt: true,
      seller: { select: { name: true } },
      leadEvents: { orderBy: { createdAt: "desc" }, take: 60, select: { id: true, type: true, chapter: true, actor: true, payload: true, createdAt: true } },
    },
  });
  if (!lead || lead.captureSource === "example" || lead.crmStatus === "eliminado") notFound();

  const restaurant = lead.generatedSlug ? await prisma.restaurant.findUnique({ where: { slug: lead.generatedSlug }, select: { slug: true, name: true, isActive: true, isDemo: true } }) : null;
  const qc = (await clientesQC([lead])).get(lead.id) || null;
  // Ya paga un plan: queda con el estado «Cliente QuieroComer» (igual que en la lista del CRM).
  if (qc?.nivel === "cliente" && lead.crmStatus !== "cliente_qc") {
    await prisma.lead.update({ where: { id: lead.id }, data: { crmStatus: "cliente_qc" } }).catch(() => null);
    lead.crmStatus = "cliente_qc";
  }
  const st = estadoCrm(lead.crmStatus);
  const notas = ((lead.crmNotes ?? []) as CrmNota[]).filter((n) => n && n.text).sort((a, b) => (b.ts || "").localeCompare(a.ts || ""));
  const correo = lead.email || notas.find((n) => n.kind === "email")?.value || "";
  // Dirección: la nota «address» más reciente (terreno, formulario del Marketplace o editada aquí), con su ubicación.
  const dirNota = notas.find((n) => n.kind === "address" && n.value) as (CrmNota & { lat?: unknown; lng?: unknown }) | undefined;
  const direccion = (dirNota?.value || "").replace(/,\s*Chile$/i, "");
  const dirLat = typeof dirNota?.lat === "number" ? dirNota.lat : null, dirLng = typeof dirNota?.lng === "number" ? dirNota.lng : null;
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
      <Link href={volver} style={{ color: "var(--ink-2)", fontSize: 14, textDecoration: "none" }}>← CRM</Link>

      <div className="crm-card" style={{ display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap" }}>
        <div style={{ flex: "1 1 240px", minWidth: 0 }}>
          <h1 style={{ fontSize: 26 }}>{lead.localName || restaurant?.name || "Local sin nombre"}{qc && qc.nivel === "prueba" && <span className={`crm-badge ${NIVEL_QC[qc.nivel].cls}`} style={{ fontSize: 12, verticalAlign: 5 }}>{etiquetaQC(qc)}</span>}</h1>
          <div style={{ color: "var(--ink-2)", fontSize: 14, marginTop: 4 }}>
            {[lead.ownerName && `Contacto: ${lead.ownerName}`, lead.cuisine, lead.commune || lead.city, lead.sellerId ? `Terreno${lead.seller ? ` · ${lead.seller.name}` : ""}` : lead.captureSource === "panel" ? "Registro en el panel" : "Registro web"].filter(Boolean).join(" · ")}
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
        <div style={{ display: "grid", gap: 16, minWidth: 0 }}>
          <CrmAcciones id={lead.id} nombre={lead.localName} estado={estadoVisible(lead.crmStatus)} seguimiento={lead.crmFollowUpAt?.toISOString() ?? null}
            puedeBorrar={!qc && lead.crmStatus !== "cliente_qc" && (seller.role === "ADMIN" || (!!lead.sellerId && lead.sellerId === seller.id))} />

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

        <div style={{ display: "grid", gap: 16, minWidth: 0 }}>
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
            <h2>Datos</h2>
            <dl className="crm-kv" style={{ margin: 0 }}>
              <dt>Teléfono</dt><dd>{lead.whatsapp || "—"}</dd>
              <dt>Correo</dt><dd>{correo || "—"}</dd>
              <dt>Dirección</dt><dd><DireccionCrm id={lead.id} texto={direccion} lat={dirLat} lng={dirLng} /></dd>
              <dt>Ciudad</dt><dd>{lead.commune || lead.city || "—"}</dd>
              <dt>Registro</dt><dd>{fmt(lead.createdAt)}</dd>
              <dt>Carta</dt><dd>{lead.cartaUrl ? <a href={lead.cartaUrl} target="_blank" rel="noreferrer">{lead.cartaType === "LINK" ? "Link" : "Archivo"} ↗</a> : lead.cartaType === "PHOTO" ? "Fotos" : "—"} · {lead.cartaStatus.toLowerCase()}</dd>
              <dt>Cuenta</dt><dd>{qc ? NIVEL_QC[qc.nivel].label : lead.activatedAt ? "Activada" : lead.convertedToOwnerId ? "Creada" : "Sin cuenta"}</dd>
            </dl>
            {dirLat != null && dirLng != null ? <MapaCrm lat={dirLat} lng={dirLng} /> : null}
          </div>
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
    </div>
  );
}
