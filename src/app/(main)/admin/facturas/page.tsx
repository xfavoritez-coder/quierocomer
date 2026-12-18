"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { useAdminSession } from "@/lib/admin/useAdminSession";

const F = "var(--font-display)";
const GOLD = "#F4A623";

/** Quita los puntos de un RUT dejando solo el guión: 12.345.678-9 → 12345678-9 */
function cleanRut(rut: string): string {
  return rut.replace(/\./g, "");
}

/**
 * Formatea el RUT en vivo mientras se escribe: quita puntos/espacios, pone el DV en
 * mayúscula e inserta el guion antes del dígito verificador (el último carácter). No
 * usa puntos, que es el formato que espera el SII (cuerpo-DV).
 */
function formatRutLive(v: string): string {
  const clean = v.replace(/[^0-9kK]/g, "").toUpperCase();
  if (clean.length <= 1) return clean;
  return `${clean.slice(0, -1)}-${clean.slice(-1)}`;
}

interface InvoiceInfo {
  id: string;
  pdfUrl: string | null;
  emittedAt: string;
  emailSentAt: string | null;
  folio: number | null;
  tipoDTE: number | null;
}

interface EmitPreview {
  emisor: { rut: string; razonSocial: string };
  receptor: { rut: string; razonSocial: string; giro: string; direccion: string; comuna: string; email?: string | null };
  receptorRutSII: string;
  items: { nombre: string; cantidad: number; precioUnitarioNeto: number; descripcion?: string }[];
  montoNeto: number;
  iva: number;
  total: number;
  periodo: string;
  tipoDTE: number;
  ambiente: number;
  yaEmitida: { folio: number | null; tipoDTE: number | null } | null;
}

interface PaymentInfo {
  at: string;
  monto: number | null;
  method: string | null;
}

interface RestaurantRow {
  id: string;
  name: string;
  slug: string;
  sucursal: string | null;
  billingRut: string | null;
  billingCompanyName: string | null;
  billingGiro: string | null;
  billingAddress: string | null;
  billingCity: string | null;
  billingEmail: string | null;
  billingContactName: string | null;
  billingPhone: string | null;
  ownerName: string | null;
  ownerEmail: string | null;
  plan: string;
  amountNet: number;
  amountGross: number;
  multiDescNet: number;
  multiDescGross: number;
  multiPct: number;
  cobroAt: string | null;
  payment: PaymentInfo | null;
  invoice: InvoiceInfo | null;
}

const MONTHS = [
  "Enero","Febrero","Marzo","Abril","Mayo","Junio",
  "Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre",
];

function periodoLabel(p: string): string {
  const [year, month] = p.split("-");
  return `${MONTHS[parseInt(month, 10) - 1] ?? month} ${year}`;
}

function currentPeriodo(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function stepPeriodo(p: string, dir: 1 | -1): string {
  const [y, m] = p.split("-").map(Number);
  const d = new Date(y, m - 1 + dir);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function fmt(n: number): string {
  return `$${n.toLocaleString("es-CL")}`;
}

function fmtDay(iso: string): string {
  return new Date(iso).toLocaleDateString("es-CL", { day: "2-digit", month: "short", timeZone: "America/Santiago" });
}

function fmtFecha(iso: string): string {
  return new Date(iso).toLocaleDateString("es-CL", { day: "2-digit", month: "short", year: "numeric", timeZone: "America/Santiago" });
}

/** Día del mes en que se le cobra (del fin de período de la suscripción). */
function diaCobro(iso: string): string {
  return new Intl.DateTimeFormat("es-CL", { day: "numeric", timeZone: "America/Santiago" }).format(new Date(iso));
}

/** Badge de pago del período: verde si pagó (con fecha), gris si no hay pago registrado. */
function PayBadge({ payment }: { payment: PaymentInfo | null }) {
  if (payment) {
    return (
      <div style={{ display: "inline-flex", flexDirection: "column", alignItems: "center", gap: 3 }}>
        <span title={`Pagó el ${fmtDay(payment.at)}`}
          style={{
            fontSize: 11, fontWeight: 700, padding: "3px 9px", borderRadius: 99,
            background: "rgba(74,222,128,0.12)", color: "#16a34a",
            border: "1px solid rgba(74,222,128,0.3)", whiteSpace: "nowrap", fontFamily: F,
          }}>
          ✓ {payment.monto != null ? fmt(payment.monto) : "Pagó"}{payment.method ? ` · ${payment.method}` : ""}
        </span>
        <span style={{ fontSize: 10, color: "var(--adm-text3)" }}>{fmtDay(payment.at)}</span>
      </div>
    );
  }
  return (
    <span style={{
      fontSize: 11, fontWeight: 600, padding: "3px 9px", borderRadius: 99,
      background: "rgba(148,163,184,0.1)", color: "var(--adm-text3)",
      border: "1px solid var(--adm-card-border)", whiteSpace: "nowrap", fontFamily: F,
    }}>
      Sin pago
    </span>
  );
}

const PLAN_COLORS: Record<string, { text: string; bg: string; border: string }> = {
  SILVER:  { text: "#94a3b8", bg: "rgba(148,163,184,0.12)", border: "rgba(148,163,184,0.3)" },
  GOLD:    { text: GOLD,      bg: "rgba(244,166,35,0.12)",  border: "rgba(244,166,35,0.3)" },
  PREMIUM: { text: "#c4b5fd", bg: "rgba(196,181,253,0.12)", border: "rgba(196,181,253,0.3)" },
  "Suscripción": { text: "#16a34a", bg: "rgba(74,222,128,0.12)", border: "rgba(74,222,128,0.35)" },
};

function PlanBadge({ plan }: { plan: string }) {
  const c = PLAN_COLORS[plan] ?? { text: "var(--adm-text3)", bg: "rgba(100,100,100,0.08)", border: "var(--adm-card-border)" };
  return (
    <span style={{
      fontSize: 11, fontWeight: 700, padding: "3px 8px",
      borderRadius: 20, background: c.bg, color: c.text,
      border: `1px solid ${c.border}`, letterSpacing: "0.04em",
      whiteSpace: "nowrap", fontFamily: F,
    }}>
      {plan}
    </span>
  );
}

function CopyBtn({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    });
  };
  return (
    <button
      onClick={copy}
      title="Copiar RUT"
      style={{
        marginLeft: 7, padding: "2px 8px", fontSize: 11,
        border: `1px solid ${copied ? "#4ade80" : "var(--adm-card-border)"}`,
        borderRadius: 6,
        background: copied ? "rgba(74,222,128,0.12)" : "var(--adm-card)",
        color: copied ? "#4ade80" : "var(--adm-text3)",
        cursor: "pointer", transition: "all 0.15s",
        fontWeight: copied ? 700 : 400,
      }}
    >
      {copied ? "✓" : "Copiar"}
    </button>
  );
}

export default function FacturasPage() {
  useAdminSession();

  const [periodo, setPeriodo] = useState(currentPeriodo());
  const [rows, setRows] = useState<RestaurantRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState<string | null>(null);
  const [emitiendo, setEmitiendo] = useState<string | null>(null);
  const [reenviando, setReenviando] = useState<string | null>(null);
  const [emitRow, setEmitRow] = useState<RestaurantRow | null>(null);
  const [emitData, setEmitData] = useState<EmitPreview | null>(null);
  const [emitLoading, setEmitLoading] = useState(false);
  const [toast, setToast] = useState<{ msg: string; type: "ok" | "err" } | null>(null);
  const [editRow, setEditRow] = useState<RestaurantRow | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const uploadTargetRef = useRef<string | null>(null);

  const load = useCallback(async (p: string) => {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/facturas?periodo=${p}`);
      const data = await res.json();
      setRows(data.restaurants ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(periodo); }, [periodo, load]);

  const showToast = (msg: string, type: "ok" | "err") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 4500);
  };

  const triggerUpload = (restaurantId: string) => {
    uploadTargetRef.current = restaurantId;
    fileInputRef.current?.click();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const restaurantId = uploadTargetRef.current;
    if (!file || !restaurantId) return;
    e.target.value = "";

    setUploading(restaurantId);
    try {
      const fd = new FormData();
      fd.append("restaurantId", restaurantId);
      fd.append("periodo", periodo);
      fd.append("file", file);

      const res = await fetch("/api/admin/facturas", { method: "POST", body: fd });
      const data = await res.json();

      if (!res.ok || data.error) {
        showToast(data.error || "Error al subir", "err");
        return;
      }
      showToast(
        data.emailTo ? `Subida y enviada a ${data.emailTo}` : "Factura subida (dueño sin email)",
        "ok"
      );
      await load(periodo);
    } catch (err: any) {
      showToast(err?.message || "Error desconocido", "err");
    } finally {
      setUploading(null);
    }
  };

  // Paso 1: abrir la vista previa (trae del servidor el receptor + detalle + montos exactos).
  const openEmitPreview = async (r: RestaurantRow) => {
    if (!r.billingRut) {
      showToast(`${r.name}: faltan datos de facturación. Complétalos primero.`, "err");
      return;
    }
    setEmitRow(r);
    setEmitData(null);
    setEmitLoading(true);
    try {
      const res = await fetch(`/api/admin/facturas/emitir?restaurantId=${r.id}&periodo=${periodo}`);
      const data = await res.json();
      if (!res.ok || data.error) {
        showToast(data.error || "No se pudo preparar la vista previa", "err");
        setEmitRow(null);
        return;
      }
      setEmitData(data);
    } catch (err: any) {
      showToast(err?.message || "Error al preparar la vista previa", "err");
      setEmitRow(null);
    } finally {
      setEmitLoading(false);
    }
  };

  // Paso 2: confirmar en el modal → emite de verdad.
  const confirmEmit = async () => {
    if (!emitRow) return;
    setEmitiendo(emitRow.id);
    try {
      const res = await fetch("/api/admin/facturas/emitir", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restaurantId: emitRow.id, periodo }),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        showToast(data.error || "Error al emitir", "err");
        return;
      }
      const amb = data.ambiente === 1 ? "" : " (certificación)";
      showToast(`Factura folio ${data.folio} emitida${amb}${data.emailSent ? " y enviada" : ""}`, "ok");
      setEmitRow(null);
      setEmitData(null);
      await load(periodo);
    } catch (err: any) {
      showToast(err?.message || "Error desconocido", "err");
    } finally {
      setEmitiendo(null);
    }
  };

  const reenviarCorreo = async (r: RestaurantRow) => {
    setReenviando(r.id);
    try {
      const res = await fetch("/api/admin/facturas/emitir", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restaurantId: r.id, periodo, reenviarCorreo: true }),
      });
      const data = await res.json();
      if (!res.ok || data.error) { showToast(data.error || "No se pudo reenviar", "err"); return; }
      showToast(`Correo reenviado a ${data.email}`, "ok");
      await load(periodo);
    } catch (err: any) {
      showToast(err?.message || "Error al reenviar", "err");
    } finally {
      setReenviando(null);
    }
  };

  const handleDelete = async (invoiceId: string, restaurantName: string) => {
    if (!confirm(`¿Eliminar factura de "${restaurantName}"?`)) return;
    const res = await fetch(`/api/admin/facturas?invoiceId=${invoiceId}`, { method: "DELETE" });
    if (res.ok) { showToast("Eliminada", "ok"); load(periodo); }
    else showToast("Error al eliminar", "err");
  };

  const facturadas = rows.filter(r => r.invoice?.pdfUrl);
  const pendientes = rows.filter(r => !r.invoice?.pdfUrl);

  const sumGross = (arr: RestaurantRow[]) => arr.reduce((a, r) => a + (r.amountGross || 0), 0);
  const sumNet = (arr: RestaurantRow[]) => arr.reduce((a, r) => a + (r.amountNet || 0), 0);
  const pagados = rows.filter(r => r.payment);
  const sumPagado = pagados.reduce((a, r) => a + (r.payment?.monto || 0), 0);
  const conMulti = rows.filter(r => (r.multiDescGross || 0) > 0);
  const sumMultiDesc = conMulti.reduce((a, r) => a + (r.multiDescGross || 0), 0);
  const nLoc = (n: number) => `${n} ${n === 1 ? "local" : "locales"}`;

  return (
    <div style={{ padding: "0 0 60px", color: "var(--adm-text)" }}>
      {editRow && (
        <BillingEditor
          row={editRow}
          onClose={() => setEditRow(null)}
          onSaved={() => { setEditRow(null); showToast("Datos de facturación guardados", "ok"); load(periodo); }}
          onError={(m) => showToast(m, "err")}
        />
      )}
      {emitRow && emitData && (
        <EmitPreviewModal
          data={emitData}
          localName={emitRow.name}
          emitiendo={emitiendo === emitRow.id}
          onConfirm={confirmEmit}
          onCancel={() => { setEmitRow(null); setEmitData(null); }}
          onEdit={() => { const r = emitRow; setEmitRow(null); setEmitData(null); setEditRow(r); }}
        />
      )}
      {/* Toast */}
      {toast && (
        <div style={{
          position: "fixed", top: 20, right: 20, zIndex: 9999,
          padding: "12px 20px", borderRadius: 10, fontWeight: 600, fontSize: 13,
          background: toast.type === "ok" ? "rgba(74,222,128,0.15)" : "rgba(248,113,113,0.15)",
          color: toast.type === "ok" ? "#4ade80" : "#f87171",
          border: `1px solid ${toast.type === "ok" ? "rgba(74,222,128,0.4)" : "rgba(248,113,113,0.4)"}`,
          boxShadow: "0 8px 24px rgba(0,0,0,0.12)",
          fontFamily: F,
        }}>
          {toast.type === "ok" ? "✓ " : "✕ "}{toast.msg}
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf,.pdf"
        style={{ display: "none" }}
        onChange={handleFileChange}
      />

      {/* Header */}
      <div style={{ marginBottom: 24, display: "flex", alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1 style={{ fontFamily: F, fontSize: "1.35rem", fontWeight: 800, color: "var(--adm-text)", margin: "0 0 4px" }}>
            Facturación
          </h1>
          <p style={{ color: "var(--adm-text3)", fontSize: 13, margin: 0 }}>
            Sube las facturas PDF a cada local activo
          </p>
        </div>

        {/* Period selector */}
        <div style={{
          display: "flex", alignItems: "center", gap: 4,
          background: "var(--adm-card)", border: "1px solid var(--adm-card-border)",
          borderRadius: 10, padding: "6px 10px",
        }}>
          <button
            onClick={() => setPeriodo(p => stepPeriodo(p, -1))}
            style={{ border: "none", background: "none", cursor: "pointer", color: "var(--adm-text3)", fontSize: 18, padding: "0 6px", lineHeight: 1 }}
          >‹</button>
          <span style={{ fontFamily: F, fontSize: 14, fontWeight: 600, color: "var(--adm-text)", minWidth: 150, textAlign: "center" }}>
            {periodoLabel(periodo)}
          </span>
          <button
            onClick={() => setPeriodo(p => stepPeriodo(p, 1))}
            disabled={periodo >= currentPeriodo()}
            style={{
              border: "none", background: "none",
              cursor: periodo >= currentPeriodo() ? "default" : "pointer",
              color: periodo >= currentPeriodo() ? "var(--adm-card-border)" : "var(--adm-text3)",
              fontSize: 18, padding: "0 6px", lineHeight: 1,
            }}
          >›</button>
        </div>
      </div>

      {/* Stats */}
      {!loading && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10, marginBottom: 24 }}>
          <StatCard label="Total c/IVA" value={fmt(sumGross(rows))} color="var(--adm-text)" sub={`${nLoc(rows.length)} · neto ${fmt(sumNet(rows))}`} />
          <StatCard label="Pagado este mes" value={fmt(sumPagado)} color="#16a34a" sub={`${pagados.length} de ${rows.length} locales`} />
          <StatCard label="Facturado" value={fmt(sumGross(facturadas))} color="#4ade80" sub={`${nLoc(facturadas.length)} · neto ${fmt(sumNet(facturadas))}`} />
          <StatCard label="Por facturar" value={fmt(sumGross(pendientes))} color={GOLD} sub={`${nLoc(pendientes.length)} · neto ${fmt(sumNet(pendientes))}`} />
          <StatCard label="Dcto. multi-sucursal" value={`−${fmt(sumMultiDesc)}`} color="#16a34a" sub={`${conMulti.length} ${conMulti.length === 1 ? "local" : "locales"} con descuento`} />
        </div>
      )}

      {loading && <div className="qc-loading" />}

      {!loading && rows.length === 0 && (
        <div style={{
          textAlign: "center", padding: 60, color: "var(--adm-text3)", fontFamily: F, fontSize: 14,
          background: "var(--adm-card)", borderRadius: 12, border: "1px solid var(--adm-card-border)",
        }}>
          No hay locales activos en este período.
        </div>
      )}

      {/* PENDIENTES */}
      {!loading && pendientes.length > 0 && (
        <section style={{ marginBottom: 28 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
            <span style={{ fontFamily: F, fontSize: 12, fontWeight: 700, color: GOLD, letterSpacing: "0.06em", textTransform: "uppercase" }}>
              Pendientes
            </span>
            <span style={{
              fontSize: 11, fontWeight: 700, padding: "1px 7px", borderRadius: 99,
              background: "rgba(244,166,35,0.15)", color: GOLD, border: "1px solid rgba(244,166,35,0.3)",
            }}>{pendientes.length}</span>
          </div>

          <div style={{ background: "var(--adm-card)", border: "1px solid var(--adm-card-border)", borderRadius: 12, overflow: "hidden" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr style={{ borderBottom: "1px solid var(--adm-card-border)" }}>
                  <TH>Local</TH>
                  <TH>RUT</TH>
                  <TH center>Plan</TH>
                  <TH right>Neto</TH>
                  <TH right>c/IVA</TH>
                  <TH center>Pago</TH>
                  <TH center>Acción</TH>
                </tr>
              </thead>
              <tbody>
                {pendientes.map((r, i) => (
                  <tr
                    key={r.id}
                    style={{ borderBottom: i < pendientes.length - 1 ? "1px solid var(--adm-card-border)" : "none" }}
                  >
                    <td style={{ padding: "13px 16px" }}>
                      <div style={{ fontWeight: 600, color: "var(--adm-text)", fontFamily: F }}>{r.name}</div>
                      {r.sucursal && (
                        <div style={{ fontSize: 11, color: "var(--adm-text3)", marginTop: 1, fontWeight: 500 }}>📍 {r.sucursal}</div>
                      )}
                      {r.cobroAt && (
                        <div title={`Próximo cobro: ${fmtFecha(r.cobroAt)}`} style={{ fontSize: 11, color: "var(--adm-text3)", marginTop: 1 }}>🗓 Cobro día {diaCobro(r.cobroAt)}</div>
                      )}
                      {r.billingCompanyName && r.billingCompanyName !== r.name && (
                        <div style={{ fontSize: 11, color: "var(--adm-text3)", marginTop: 2 }}>{r.billingCompanyName}</div>
                      )}
                      {r.ownerEmail && (
                        <div style={{ fontSize: 11, color: "var(--adm-text3)", marginTop: 1 }}>{r.ownerEmail}</div>
                      )}
                    </td>
                    <td style={{ padding: "13px 16px", whiteSpace: "nowrap" }}>
                      {r.billingRut ? (
                        <span style={{ fontFamily: "monospace", fontSize: 13, color: "var(--adm-text2)" }}>
                          {cleanRut(r.billingRut)}
                          <CopyBtn text={cleanRut(r.billingRut)} />
                        </span>
                      ) : (
                        <span style={{ color: GOLD, fontSize: 12, fontWeight: 600 }}>Faltan datos</span>
                      )}
                      <div style={{ marginTop: 4 }}>
                        <EditBtn onClick={() => setEditRow(r)} label={r.billingRut ? "✏️ Editar datos" : "+ Completar datos"} />
                      </div>
                    </td>
                    <td style={{ padding: "13px 16px", textAlign: "center" }}>
                      <PlanBadge plan={r.plan} />
                    </td>
                    <td style={{ padding: "13px 16px", textAlign: "right", fontVariantNumeric: "tabular-nums", color: "var(--adm-text)" }}>
                      {fmt(r.amountNet)}
                    </td>
                    <td style={{ padding: "13px 16px", textAlign: "right", fontVariantNumeric: "tabular-nums", color: "var(--adm-text2)" }}>
                      {fmt(r.amountGross)}
                      {r.multiDescGross > 0 && (
                        <div title={`Descuento multisucursal${r.multiPct ? ` (${r.multiPct}%)` : ""}: ${fmt(r.multiDescGross)}`} style={{ fontSize: 10, color: "#16a34a", fontWeight: 600, marginTop: 1 }}>
                          −{fmt(r.multiDescGross)} multi{r.multiPct ? ` ${r.multiPct}%` : ""}
                        </div>
                      )}
                    </td>
                    <td style={{ padding: "13px 16px", textAlign: "center" }}>
                      <PayBadge payment={r.payment} />
                    </td>
                    <td style={{ padding: "13px 16px", textAlign: "center" }}>
                      {r.payment ? (
                        <div style={{ display: "flex", flexDirection: "column", gap: 6, alignItems: "center" }}>
                          {r.invoice?.folio ? (
                            <div style={{ display: "flex", flexDirection: "column", gap: 4, alignItems: "center" }}>
                              <span style={{ fontSize: 11, color: "#4ade80", fontWeight: 700, fontFamily: F, whiteSpace: "nowrap" }}>
                                ✓ Factura folio {r.invoice.folio}
                              </span>
                              <button
                                onClick={() => reenviarCorreo(r)}
                                disabled={reenviando === r.id}
                                title="Reenviar la factura por correo al cliente (PDF + XML)"
                                style={{
                                  padding: "3px 10px", borderRadius: 7, fontSize: 11, fontWeight: 600, fontFamily: F,
                                  border: "1px solid var(--adm-card-border)", background: "transparent",
                                  color: reenviando === r.id ? "var(--adm-text3)" : "var(--adm-text2)",
                                  cursor: reenviando === r.id ? "default" : "pointer", whiteSpace: "nowrap",
                                }}
                              >
                                {reenviando === r.id ? "Enviando…" : "✉ Reenviar correo"}
                              </button>
                            </div>
                          ) : (
                            <button
                              onClick={() => openEmitPreview(r)}
                              disabled={emitiendo === r.id || (emitLoading && emitRow?.id === r.id) || !r.billingRut}
                              title={r.billingRut ? "Emitir factura electrónica (SII) con SimpleFactura" : "Faltan datos de facturación — complétalos primero"}
                              style={{
                                padding: "6px 14px", borderRadius: 8, fontSize: 12, fontWeight: 700, border: "none",
                                background: emitiendo === r.id || !r.billingRut ? "var(--adm-hover,#f4f5f7)" : "#2563eb",
                                color: emitiendo === r.id || !r.billingRut ? "var(--adm-text3)" : "#fff",
                                cursor: emitiendo === r.id || !r.billingRut ? "default" : "pointer",
                                fontFamily: F, whiteSpace: "nowrap",
                              }}
                            >
                              {emitiendo === r.id ? "Emitiendo…" : (emitLoading && emitRow?.id === r.id) ? "Cargando…" : "🧾 Emitir factura"}
                            </button>
                          )}
                          <button
                            onClick={() => triggerUpload(r.id)}
                            disabled={uploading === r.id}
                            style={{
                              padding: "6px 14px", borderRadius: 8, fontSize: 12, fontWeight: 700,
                              border: "none", background: uploading === r.id ? "var(--adm-hover,#f4f5f7)" : GOLD,
                              color: uploading === r.id ? "var(--adm-text3)" : "#fff",
                              cursor: uploading === r.id ? "default" : "pointer",
                              fontFamily: F, whiteSpace: "nowrap",
                              transition: "opacity 0.15s",
                            }}
                          >
                            {uploading === r.id ? "Subiendo…" : "↑ Subir PDF"}
                          </button>
                        </div>
                      ) : (
                        <span title="Solo se factura a locales con pago registrado este período"
                          style={{ fontSize: 11, color: "var(--adm-text3)", fontFamily: F }}>
                          Esperando pago
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* FACTURADAS */}
      {!loading && facturadas.length > 0 && (
        <section>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
            <span style={{ fontFamily: F, fontSize: 12, fontWeight: 700, color: "#4ade80", letterSpacing: "0.06em", textTransform: "uppercase" }}>
              Facturadas
            </span>
            <span style={{
              fontSize: 11, fontWeight: 700, padding: "1px 7px", borderRadius: 99,
              background: "rgba(74,222,128,0.12)", color: "#4ade80", border: "1px solid rgba(74,222,128,0.3)",
            }}>{facturadas.length}</span>
          </div>

          <div style={{ background: "var(--adm-card)", border: "1px solid var(--adm-card-border)", borderRadius: 12, overflow: "hidden" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr style={{ borderBottom: "1px solid var(--adm-card-border)" }}>
                  <TH>Local</TH>
                  <TH>RUT</TH>
                  <TH center>Plan</TH>
                  <TH right>Neto</TH>
                  <TH right>c/IVA</TH>
                  <TH center>Pago</TH>
                  <TH center>Estado</TH>
                </tr>
              </thead>
              <tbody>
                {facturadas.map((r, i) => (
                  <tr
                    key={r.id}
                    style={{ borderBottom: i < facturadas.length - 1 ? "1px solid var(--adm-card-border)" : "none", opacity: 0.7 }}
                  >
                    <td style={{ padding: "12px 16px" }}>
                      <div style={{ fontWeight: 600, color: "var(--adm-text2)", fontFamily: F, textDecoration: "line-through", textDecorationColor: "var(--adm-card-border)" }}>
                        {r.name}
                      </div>
                      {r.sucursal && (
                        <div style={{ fontSize: 11, color: "var(--adm-text3)", marginTop: 1 }}>📍 {r.sucursal}</div>
                      )}
                      {r.cobroAt && (
                        <div title={`Próximo cobro: ${fmtFecha(r.cobroAt)}`} style={{ fontSize: 11, color: "var(--adm-text3)", marginTop: 1 }}>🗓 Cobro día {diaCobro(r.cobroAt)}</div>
                      )}
                      {r.ownerEmail && (
                        <div style={{ fontSize: 11, color: "var(--adm-text3)", marginTop: 1 }}>{r.ownerEmail}</div>
                      )}
                    </td>
                    <td style={{ padding: "12px 16px", whiteSpace: "nowrap" }}>
                      {r.billingRut ? (
                        <span style={{ fontFamily: "monospace", fontSize: 13, color: "var(--adm-text3)" }}>
                          {r.billingRut}
                          <CopyBtn text={r.billingRut} />
                        </span>
                      ) : (
                        <span style={{ color: GOLD, fontSize: 12, fontWeight: 600 }}>Faltan datos</span>
                      )}
                      <div style={{ marginTop: 4 }}>
                        <EditBtn onClick={() => setEditRow(r)} label={r.billingRut ? "✏️ Editar datos" : "+ Completar datos"} />
                      </div>
                    </td>
                    <td style={{ padding: "12px 16px", textAlign: "center" }}>
                      <PlanBadge plan={r.plan} />
                    </td>
                    <td style={{ padding: "12px 16px", textAlign: "right", fontVariantNumeric: "tabular-nums", color: "var(--adm-text3)" }}>
                      {fmt(r.amountNet)}
                    </td>
                    <td style={{ padding: "12px 16px", textAlign: "right", fontVariantNumeric: "tabular-nums", color: "var(--adm-text3)" }}>
                      {fmt(r.amountGross)}
                      {r.multiDescGross > 0 && (
                        <div title={`Descuento multisucursal${r.multiPct ? ` (${r.multiPct}%)` : ""}: ${fmt(r.multiDescGross)}`} style={{ fontSize: 10, color: "#16a34a", fontWeight: 600, marginTop: 1 }}>
                          −{fmt(r.multiDescGross)} multi{r.multiPct ? ` ${r.multiPct}%` : ""}
                        </div>
                      )}
                    </td>
                    <td style={{ padding: "12px 16px", textAlign: "center" }}>
                      <PayBadge payment={r.payment} />
                    </td>
                    <td style={{ padding: "12px 16px", textAlign: "center" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, justifyContent: "center" }}>
                        <span style={{
                          fontSize: 11, fontWeight: 700, padding: "3px 9px", borderRadius: 99,
                          background: "rgba(74,222,128,0.12)", color: "#4ade80",
                          border: "1px solid rgba(74,222,128,0.3)", fontFamily: F,
                        }}>
                          ✓ {r.invoice?.emailSentAt ? "Enviada" : "Subida"}
                        </span>
                        {r.invoice?.pdfUrl && (
                          <a
                            href={r.invoice.pdfUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{
                              fontSize: 11, color: "var(--adm-text3)", padding: "3px 8px",
                              borderRadius: 99, border: "1px solid var(--adm-card-border)",
                              textDecoration: "none", background: "var(--adm-card)",
                            }}
                          >
                            PDF
                          </a>
                        )}
                        {r.invoice?.folio && (
                          <button
                            onClick={() => reenviarCorreo(r)}
                            disabled={reenviando === r.id}
                            title="Reenviar la factura por correo al cliente (PDF + XML)"
                            style={{
                              fontSize: 11, color: reenviando === r.id ? "var(--adm-text3)" : "var(--adm-text2)",
                              padding: "3px 8px", borderRadius: 99, border: "1px solid var(--adm-card-border)",
                              background: "var(--adm-card)", cursor: reenviando === r.id ? "default" : "pointer",
                              fontFamily: F, whiteSpace: "nowrap",
                            }}
                          >
                            {reenviando === r.id ? "Enviando…" : "✉ Reenviar"}
                          </button>
                        )}
                        <button
                          onClick={() => r.invoice && handleDelete(r.invoice.id, r.name)}
                          title="Eliminar"
                          style={{
                            border: "none", background: "none", cursor: "pointer",
                            color: "var(--adm-text3)", fontSize: 16, padding: "0 2px", lineHeight: 1,
                          }}
                        >
                          ×
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

function TH({ children, center, right }: { children: React.ReactNode; center?: boolean; right?: boolean }) {
  return (
    <th style={{
      padding: "9px 16px", textAlign: center ? "center" : right ? "right" : "left",
      fontSize: 10, fontWeight: 700, color: "var(--adm-text3)", letterSpacing: "0.07em",
      textTransform: "uppercase", background: "var(--adm-select-bg)", fontFamily: "var(--font-display)",
    }}>
      {children}
    </th>
  );
}

function StatCard({ label, value, color, sub }: { label: string; value: string | number; color: string; sub?: string }) {
  return (
    <div style={{
      background: "var(--adm-card)", border: "1px solid var(--adm-card-border)",
      borderRadius: 12, padding: "14px 16px", textAlign: "center", boxShadow: "var(--adm-card-shadow)",
    }}>
      <div style={{ fontSize: 22, fontWeight: 700, color, fontFamily: "var(--font-display)", fontVariantNumeric: "tabular-nums" }}>{value}</div>
      <div style={{ fontSize: 11, color: "var(--adm-text3)", marginTop: 3 }}>{label}</div>
      {sub && <div style={{ fontSize: 10.5, color: "var(--adm-text3)", marginTop: 2, opacity: 0.85 }}>{sub}</div>}
    </div>
  );
}

function EmitPreviewModal({ data, localName, emitiendo, onConfirm, onCancel, onEdit }: {
  data: EmitPreview; localName: string; emitiendo: boolean;
  onConfirm: () => void; onCancel: () => void; onEdit: () => void;
}) {
  const prod = data.ambiente === 1;
  const row = (label: string, value: React.ReactNode) => (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "5px 0", fontSize: 13 }}>
      <span style={{ color: "var(--adm-text3)", flexShrink: 0 }}>{label}</span>
      <span style={{ color: "var(--adm-text)", textAlign: "right", fontWeight: 500 }}>{value}</span>
    </div>
  );

  return (
    <div onClick={emitiendo ? undefined : onCancel} style={{
      position: "fixed", inset: 0, zIndex: 10000, background: "rgba(0,0,0,0.45)",
      display: "flex", alignItems: "center", justifyContent: "center", padding: 20,
    }}>
      <div onClick={e => e.stopPropagation()} style={{
        background: "var(--adm-bg, #fff)", border: "1px solid var(--adm-card-border)",
        borderRadius: 16, padding: 24, width: "min(520px, 100%)", maxHeight: "90vh", overflowY: "auto",
        boxShadow: "0 20px 60px rgba(0,0,0,0.3)", fontFamily: F,
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 2 }}>
          <span style={{ fontSize: 16, fontWeight: 800, color: "var(--adm-text)" }}>Vista previa de factura</span>
          <span style={{
            fontSize: 10, fontWeight: 700, padding: "2px 7px", borderRadius: 20,
            background: prod ? "rgba(74,222,128,0.15)" : "rgba(244,166,35,0.18)",
            color: prod ? "#16a34a" : GOLD,
          }}>
            {prod ? "SII · Producción" : "Certificación"}
          </span>
        </div>
        <div style={{ marginBottom: 16, fontSize: 12, color: "var(--adm-text3)" }}>
          Factura electrónica (DTE 33) · período {data.periodo} · {localName}
        </div>

        {data.yaEmitida?.folio && (
          <div style={{
            marginBottom: 14, padding: "8px 12px", borderRadius: 10, fontSize: 12.5,
            background: "rgba(248,113,113,0.12)", color: "#f87171", border: "1px solid rgba(248,113,113,0.35)",
          }}>
            ⚠️ Ya existe una factura emitida (folio {data.yaEmitida.folio}) para este período. No se puede emitir otra.
          </div>
        )}

        {/* Emisor */}
        <div style={{ fontSize: 11, fontWeight: 700, color: "var(--adm-text3)", textTransform: "uppercase", letterSpacing: 0.4, margin: "6px 0 2px" }}>Emisor</div>
        {row("Empresa", data.emisor.razonSocial)}
        {row("RUT", data.emisor.rut)}

        {/* Receptor */}
        <div style={{ fontSize: 11, fontWeight: 700, color: "var(--adm-text3)", textTransform: "uppercase", letterSpacing: 0.4, margin: "14px 0 2px" }}>Receptor (cliente)</div>
        {row("Razón social", data.receptor.razonSocial)}
        {row("RUT", <span>{data.receptor.rut}{data.receptorRutSII && data.receptorRutSII !== data.receptor.rut && (
          <span style={{ display: "block", fontSize: 10.5, color: "var(--adm-text3)", fontWeight: 400 }}>→ al SII: {data.receptorRutSII}</span>
        )}</span>)}
        {row("Giro", data.receptor.giro)}
        {row("Dirección", data.receptor.direccion)}
        {row("Comuna", data.receptor.comuna)}
        {row("Correo", data.receptor.email || <span style={{ color: GOLD }}>sin correo</span>)}

        {/* Detalle */}
        <div style={{ fontSize: 11, fontWeight: 700, color: "var(--adm-text3)", textTransform: "uppercase", letterSpacing: 0.4, margin: "14px 0 6px" }}>Detalle</div>
        {data.items.map((it, i) => (
          <div key={i} style={{ padding: "6px 10px", borderRadius: 8, background: "var(--adm-hover,#f6f7f9)", marginBottom: 6 }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, fontWeight: 600, color: "var(--adm-text)" }}>
              <span>{it.nombre} × {it.cantidad}</span>
              <span style={{ fontVariantNumeric: "tabular-nums" }}>{fmt(it.cantidad * it.precioUnitarioNeto)}</span>
            </div>
            {it.descripcion && <div style={{ fontSize: 11, color: "var(--adm-text3)", marginTop: 2 }}>{it.descripcion}</div>}
          </div>
        ))}

        {/* Totales */}
        <div style={{ borderTop: "1px solid var(--adm-card-border)", marginTop: 10, paddingTop: 8 }}>
          {row("Neto", <span style={{ fontVariantNumeric: "tabular-nums" }}>{fmt(data.montoNeto)}</span>)}
          {row("IVA (19%)", <span style={{ fontVariantNumeric: "tabular-nums" }}>{fmt(data.iva)}</span>)}
          <div style={{ display: "flex", justifyContent: "space-between", padding: "8px 0 0", fontSize: 16, fontWeight: 800, color: "var(--adm-text)" }}>
            <span>Total</span>
            <span style={{ fontVariantNumeric: "tabular-nums" }}>{fmt(data.total)}</span>
          </div>
        </div>

        <div style={{ marginTop: 14, fontSize: 11.5, color: "var(--adm-text3)", lineHeight: 1.4 }}>
          ⚠️ Al confirmar se emite un documento tributario real{prod ? " ante el SII" : " en ambiente de certificación"} y se consume un folio. Para anularlo se necesita una nota de crédito.
        </div>

        {/* Botones */}
        <div style={{ display: "flex", gap: 10, marginTop: 18, flexWrap: "wrap" }}>
          <button onClick={onConfirm} disabled={emitiendo || !!data.yaEmitida?.folio}
            style={{
              flex: 1, minWidth: 160, padding: "10px 16px", borderRadius: 10, fontSize: 13.5, fontWeight: 800,
              border: "none", fontFamily: F,
              background: emitiendo || data.yaEmitida?.folio ? "var(--adm-hover,#f4f5f7)" : "#2563eb",
              color: emitiendo || data.yaEmitida?.folio ? "var(--adm-text3)" : "#fff",
              cursor: emitiendo || data.yaEmitida?.folio ? "default" : "pointer",
            }}>
            {emitiendo ? "Emitiendo…" : "🧾 Confirmar y emitir"}
          </button>
          <button onClick={onEdit} disabled={emitiendo}
            style={{
              padding: "10px 14px", borderRadius: 10, fontSize: 13, fontWeight: 700, fontFamily: F,
              border: "1px solid var(--adm-card-border)", background: "var(--adm-card)", color: "var(--adm-text)",
              cursor: emitiendo ? "default" : "pointer",
            }}>
            Editar datos
          </button>
          <button onClick={onCancel} disabled={emitiendo}
            style={{
              padding: "10px 14px", borderRadius: 10, fontSize: 13, fontWeight: 700, fontFamily: F,
              border: "1px solid var(--adm-card-border)", background: "transparent", color: "var(--adm-text3)",
              cursor: emitiendo ? "default" : "pointer",
            }}>
            Cancelar
          </button>
        </div>
      </div>
    </div>
  );
}

function EditBtn({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button onClick={onClick} style={{
      border: "none", background: "none", cursor: "pointer", padding: 0,
      fontSize: 11, fontWeight: 600, color: "var(--adm-text3)", fontFamily: F,
      textDecoration: "underline", textUnderlineOffset: 2,
    }}>{label}</button>
  );
}

/** Modal para editar los datos de facturación (fiscales) de un local. */
function BillingEditor({ row, onClose, onSaved, onError }: {
  row: RestaurantRow; onClose: () => void; onSaved: () => void; onError: (m: string) => void;
}) {
  const [form, setForm] = useState({
    billingCompanyName: row.billingCompanyName ?? "",
    billingRut: row.billingRut ?? "",
    billingGiro: row.billingGiro ?? "",
    billingAddress: row.billingAddress ?? "",
    billingCity: row.billingCity ?? "",
    billingEmail: row.billingEmail ?? "",
    billingContactName: row.billingContactName ?? "",
    billingPhone: row.billingPhone ?? "",
  });
  const [saving, setSaving] = useState(false);
  const set = (k: keyof typeof form, v: string) => setForm(f => ({ ...f, [k]: v }));

  const save = async () => {
    setSaving(true);
    try {
      const res = await fetch("/api/admin/facturas", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restaurantId: row.id, ...form }),
      });
      const data = await res.json();
      if (!res.ok || data.error) { onError(data.error || "No se pudo guardar"); setSaving(false); return; }
      onSaved();
    } catch (e: any) {
      onError(e?.message || "Error de red"); setSaving(false);
    }
  };

  const inputStyle: React.CSSProperties = {
    width: "100%", padding: "8px 10px", borderRadius: 8, fontSize: 13,
    border: "1px solid var(--adm-card-border)", background: "var(--adm-card)",
    color: "var(--adm-text)", fontFamily: F, boxSizing: "border-box",
  };
  const fld = (label: string, k: keyof typeof form, ph?: string, wide?: boolean, transform?: (v: string) => string) => (
    <label key={k} style={{ display: "block", gridColumn: wide ? "1 / -1" : undefined }}>
      <span style={{ display: "block", fontSize: 11, fontWeight: 600, color: "var(--adm-text3)", marginBottom: 4, fontFamily: F }}>{label}</span>
      <input value={form[k]} onChange={e => set(k, transform ? transform(e.target.value) : e.target.value)} placeholder={ph} style={inputStyle} />
    </label>
  );

  return (
    <div onClick={onClose} style={{
      position: "fixed", inset: 0, zIndex: 10000, background: "rgba(0,0,0,0.45)",
      display: "flex", alignItems: "center", justifyContent: "center", padding: 20,
    }}>
      <div onClick={e => e.stopPropagation()} style={{
        background: "var(--adm-bg, #fff)", border: "1px solid var(--adm-card-border)",
        borderRadius: 16, padding: 24, width: "min(560px, 100%)", maxHeight: "90vh", overflowY: "auto",
        boxShadow: "0 20px 60px rgba(0,0,0,0.3)",
      }}>
        <div style={{ marginBottom: 4, fontSize: 16, fontWeight: 800, fontFamily: F, color: "var(--adm-text)" }}>
          Datos de facturación
        </div>
        <div style={{ marginBottom: 18, fontSize: 12, color: "var(--adm-text3)" }}>
          {row.name}{row.sucursal ? ` · ${row.sucursal}` : ""}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          {fld("Razón social", "billingCompanyName", "EMPRESA SPA", true)}
          {fld("RUT", "billingRut", "76543210-K", false, formatRutLive)}
          {fld("Giro", "billingGiro", "Restaurante")}
          {fld("Dirección", "billingAddress", "Calle 123", true)}
          {fld("Ciudad / Comuna", "billingCity", "Santiago")}
          {fld("Email de factura", "billingEmail", "pagos@empresa.cl")}
          {fld("Nombre de contacto", "billingContactName", "Juan Pérez")}
          {fld("Teléfono", "billingPhone", "+56 9 ...")}
        </div>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 20 }}>
          <button onClick={onClose} disabled={saving} style={{
            padding: "8px 16px", borderRadius: 8, fontSize: 13, fontWeight: 600, fontFamily: F,
            border: "1px solid var(--adm-card-border)", background: "var(--adm-card)", color: "var(--adm-text2)",
            cursor: saving ? "default" : "pointer",
          }}>Cancelar</button>
          <button onClick={save} disabled={saving} style={{
            padding: "8px 18px", borderRadius: 8, fontSize: 13, fontWeight: 700, fontFamily: F,
            border: "none", background: GOLD, color: "#fff", cursor: saving ? "default" : "pointer", opacity: saving ? 0.7 : 1,
          }}>{saving ? "Guardando…" : "Guardar"}</button>
        </div>
      </div>
    </div>
  );
}
