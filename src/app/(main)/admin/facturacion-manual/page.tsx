"use client";

import { useState, useMemo } from "react";
import { useAdminSession } from "@/lib/admin/useAdminSession";

const F = "var(--font-display)";
const GOLD = "#F4A623";

type TipoDoc = "factura" | "nota_credito";
type Item = { nombre: string; descripcion: string; cantidad: number; precioUnitarioNeto: number };
type Receptor = { rut: string; razonSocial: string; giro: string; direccion: string; comuna: string; ciudad: string; email: string };
type Referencia = { folioFactura: string; fechaFactura: string; codigo: 1 | 2 | 3; razon: string };
type Resultado = { tipoDTE?: number; folio: number; montoNeto: number; iva: number; total: number; fecha: string; emailSent: boolean; pdfBase64: string | null };

const RECEPTOR_VACIO: Receptor = { rut: "", razonSocial: "", giro: "", direccion: "", comuna: "", ciudad: "", email: "" };
const ITEM_VACIO: Item = { nombre: "", descripcion: "", cantidad: 1, precioUnitarioNeto: 0 };
const REFERENCIA_VACIA: Referencia = { folioFactura: "", fechaFactura: "", codigo: 1, razon: "" };

// Motivos de NC (CodRef del SII): 1=anula, 2=corrige texto, 3=corrige montos.
const MOTIVOS_NC: { codigo: 1 | 2 | 3; label: string }[] = [
  { codigo: 1, label: "Anular la factura (devuelve el total)" },
  { codigo: 3, label: "Corregir montos (rebaja)" },
  { codigo: 2, label: "Corregir texto (sin cambiar montos)" },
];

function clp(n: number): string {
  return `$${Math.round(n).toLocaleString("es-CL")}`;
}

const INPUT: React.CSSProperties = {
  width: "100%", padding: "9px 12px", borderRadius: 9, fontFamily: F, fontSize: 14,
  background: "var(--adm-card)", color: "var(--adm-text)", border: "1px solid var(--adm-card-border)",
  outline: "none",
};
const LABEL: React.CSSProperties = { display: "block", fontSize: 12, fontWeight: 600, color: "var(--adm-text3)", marginBottom: 5, fontFamily: F };

function Campo({ label, value, onChange, placeholder, type = "text", required }: {
  label: string; value: string; onChange: (v: string) => void; placeholder?: string; type?: string; required?: boolean;
}) {
  return (
    <div>
      <label style={LABEL}>{label}{required && <span style={{ color: "#ef4444" }}> *</span>}</label>
      <input style={INPUT} type={type} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

export default function FacturacionManualPage() {
  useAdminSession();

  const [tipoDoc, setTipoDoc] = useState<TipoDoc>("factura");
  const [receptor, setReceptor] = useState<Receptor>(RECEPTOR_VACIO);
  const [referencia, setReferencia] = useState<Referencia>(REFERENCIA_VACIA);
  const [items, setItems] = useState<Item[]>([{ ...ITEM_VACIO }]);
  const [enviarEmail, setEnviarEmail] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resultado, setResultado] = useState<Resultado | null>(null);

  const esNC = tipoDoc === "nota_credito";
  const setRef = <K extends keyof Referencia>(k: K) => (v: Referencia[K]) => setReferencia((r) => ({ ...r, [k]: v }));

  const setR = (k: keyof Receptor) => (v: string) => setReceptor((r) => ({ ...r, [k]: v }));
  const setItem = (i: number, k: keyof Item, v: string | number) =>
    setItems((arr) => arr.map((it, idx) => (idx === i ? { ...it, [k]: v } : it)));
  const addItem = () => setItems((arr) => [...arr, { ...ITEM_VACIO }]);
  const delItem = (i: number) => setItems((arr) => (arr.length === 1 ? arr : arr.filter((_, idx) => idx !== i)));

  const { montoNeto, iva, total } = useMemo(() => {
    const neto = items.reduce((s, it) => s + (Number(it.cantidad) || 0) * (Number(it.precioUnitarioNeto) || 0), 0);
    const i = Math.round(neto * 0.19);
    return { montoNeto: neto, iva: i, total: neto + i };
  }, [items]);

  const emitir = async () => {
    setError(null); setResultado(null);
    if (esNC && (!referencia.folioFactura.trim() || !referencia.fechaFactura.trim() || !referencia.razon.trim())) {
      setError("Para la nota de crédito indica el folio, la fecha y el motivo del documento que se corrige/anula.");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/admin/facturacion/manual", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tipo: tipoDoc,
          receptor,
          items,
          enviarEmail,
          ...(esNC ? { referencia: {
            folioFactura: Number(referencia.folioFactura),
            fechaFactura: referencia.fechaFactura,
            tipoDocRef: 33,
            codigo: referencia.codigo,
            razon: referencia.razon,
          } } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) { setError(data?.error || "No se pudo emitir la factura."); return; }
      setResultado(data as Resultado);
    } catch (e) {
      setError((e as Error).message || "Error de red al emitir.");
    } finally {
      setLoading(false);
    }
  };

  const descargarPdf = (r: Resultado) => {
    if (!r.pdfBase64) return;
    const bytes = Uint8Array.from(atob(r.pdfBase64), (c) => c.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
    const a = document.createElement("a");
    a.href = url; a.download = `${r.tipoDTE === 61 ? "nota-credito" : "factura"}-${r.folio}.pdf`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  const nuevaFactura = () => {
    setResultado(null); setError(null);
    setReceptor(RECEPTOR_VACIO); setItems([{ ...ITEM_VACIO }]); setReferencia(REFERENCIA_VACIA);
  };

  const CARD: React.CSSProperties = {
    background: "var(--adm-card)", border: "1px solid var(--adm-card-border)", borderRadius: 14, padding: 20, marginBottom: 16,
  };

  return (
    <div style={{ padding: "0 0 60px", color: "var(--adm-text)", maxWidth: 820 }}>
      <div style={{ marginBottom: 20 }}>
        <h1 style={{ fontFamily: F, fontSize: "1.35rem", fontWeight: 800, color: "var(--adm-text)", margin: "0 0 4px" }}>
          Factura manual
        </h1>
        <p style={{ color: "var(--adm-text3)", fontSize: 13, margin: 0 }}>
          Emite una Factura (DTE 33) o una Nota de crédito (DTE 61) para cualquier producto o servicio, sin que sea una suscripción de QuieroComer.
          Emisor: <b>Evolución Gastronómica SPA</b>.
        </p>
      </div>

      {resultado ? (
        /* ─── Resultado ─── */
        <div style={{ ...CARD, borderColor: "rgba(74,222,128,0.4)", background: "rgba(74,222,128,0.06)" }}>
          <div style={{ fontSize: 15, fontWeight: 800, color: "#16a34a", fontFamily: F, marginBottom: 6 }}>
            ✓ {resultado.tipoDTE === 61 ? "Nota de crédito emitida" : "Factura emitida"} · Folio #{resultado.folio}
          </div>
          <div style={{ fontSize: 13, color: "var(--adm-text3)", marginBottom: 2 }}>
            Neto {clp(resultado.montoNeto)} · IVA {clp(resultado.iva)} · <b style={{ color: "var(--adm-text)" }}>Total {clp(resultado.total)}</b>
          </div>
          <div style={{ fontSize: 12.5, color: "var(--adm-text3)", marginBottom: 14 }}>
            Fecha {resultado.fecha}
            {resultado.emailSent ? " · 📧 enviada por correo al receptor" : receptor.email ? " · (no se pudo enviar el correo)" : ""}
          </div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            {resultado.pdfBase64 ? (
              <button onClick={() => descargarPdf(resultado)} style={{
                padding: "10px 18px", borderRadius: 10, border: "none", cursor: "pointer",
                background: GOLD, color: "#1a1206", fontWeight: 700, fontFamily: F, fontSize: 14,
              }}>⬇ Descargar PDF</button>
            ) : (
              <span style={{ fontSize: 12.5, color: "var(--adm-text3)", alignSelf: "center" }}>
                (El PDF no se pudo generar; está disponible en SimpleFactura con el folio #{resultado.folio}.)
              </span>
            )}
            <button onClick={nuevaFactura} style={{
              padding: "10px 18px", borderRadius: 10, cursor: "pointer",
              background: "transparent", color: "var(--adm-text)", fontWeight: 600, fontFamily: F, fontSize: 14,
              border: "1px solid var(--adm-card-border)",
            }}>Emitir otra</button>
          </div>
        </div>
      ) : (
        /* ─── Formulario ─── */
        <>
          {/* Tipo de documento */}
          <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
            {([["factura", "Factura"], ["nota_credito", "Nota de crédito"]] as [TipoDoc, string][]).map(([v, label]) => (
              <button key={v} onClick={() => setTipoDoc(v)} style={{
                flex: 1, padding: "11px 14px", borderRadius: 11, cursor: "pointer", fontFamily: F, fontSize: 14,
                fontWeight: tipoDoc === v ? 800 : 600,
                border: `1px solid ${tipoDoc === v ? GOLD : "var(--adm-card-border)"}`,
                background: tipoDoc === v ? "rgba(244,166,35,0.12)" : "var(--adm-card)",
                color: tipoDoc === v ? "var(--adm-text)" : "var(--adm-text3)",
              }}>{label}</button>
            ))}
          </div>

          {esNC && (
            <div style={{ ...CARD, borderColor: "rgba(244,166,35,0.4)" }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: "var(--adm-text)", fontFamily: F, marginBottom: 4 }}>Documento de referencia</div>
              <div style={{ fontSize: 12, color: "var(--adm-text3)", marginBottom: 14 }}>
                La nota de crédito debe apuntar a la factura que corrige o anula (lo exige el SII). El receptor y los ítems de abajo deben coincidir con esa factura.
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
                <Campo label="Folio de la factura" value={referencia.folioFactura} onChange={setRef("folioFactura")} placeholder="30" type="number" required />
                <Campo label="Fecha de la factura" value={referencia.fechaFactura} onChange={setRef("fechaFactura")} type="date" required />
                <div>
                  <label style={LABEL}>Motivo<span style={{ color: "#ef4444" }}> *</span></label>
                  <select style={INPUT} value={referencia.codigo} onChange={(e) => setRef("codigo")(Number(e.target.value) as 1 | 2 | 3)}>
                    {MOTIVOS_NC.map((m) => <option key={m.codigo} value={m.codigo}>{m.label}</option>)}
                  </select>
                </div>
                <Campo label="Razón / glosa" value={referencia.razon} onChange={setRef("razon")} placeholder="Anula factura N° 30" required />
              </div>
            </div>
          )}

          <div style={CARD}>
            <div style={{ fontSize: 13, fontWeight: 700, color: "var(--adm-text)", fontFamily: F, marginBottom: 14 }}>Receptor</div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
              <Campo label="RUT" value={receptor.rut} onChange={setR("rut")} placeholder="76.123.456-7" required />
              <Campo label="Razón social" value={receptor.razonSocial} onChange={setR("razonSocial")} placeholder="Empresa SpA" required />
              <Campo label="Giro" value={receptor.giro} onChange={setR("giro")} placeholder="Comercio al por menor" required />
              <Campo label="Comuna" value={receptor.comuna} onChange={setR("comuna")} placeholder="Santiago" required />
              <Campo label="Dirección" value={receptor.direccion} onChange={setR("direccion")} placeholder="Av. Siempre Viva 123" required />
              <Campo label="Ciudad (opcional)" value={receptor.ciudad} onChange={setR("ciudad")} placeholder="Santiago" />
              <div style={{ gridColumn: "1 / -1" }}>
                <Campo label="Email (opcional, para enviar la factura)" value={receptor.email} onChange={setR("email")} placeholder="contacto@empresa.cl" type="email" />
              </div>
            </div>
          </div>

          <div style={CARD}>
            <div style={{ fontSize: 13, fontWeight: 700, color: "var(--adm-text)", fontFamily: F, marginBottom: 14 }}>Detalle (precios NETOS, sin IVA)</div>

            {items.map((it, i) => (
              <div key={i} style={{ display: "grid", gridTemplateColumns: "1fr 90px 130px 32px", gap: 10, marginBottom: 10, alignItems: "end" }}>
                <div>
                  {i === 0 && <label style={LABEL}>Producto / servicio</label>}
                  <input style={INPUT} value={it.nombre} placeholder="Nombre del producto" onChange={(e) => setItem(i, "nombre", e.target.value)} />
                  <input style={{ ...INPUT, marginTop: 6, fontSize: 12.5, padding: "7px 12px" }} value={it.descripcion} placeholder="Descripción (opcional)" onChange={(e) => setItem(i, "descripcion", e.target.value)} />
                </div>
                <div>
                  {i === 0 && <label style={LABEL}>Cantidad</label>}
                  <input style={INPUT} type="number" min={1} value={it.cantidad} onChange={(e) => setItem(i, "cantidad", Number(e.target.value))} />
                </div>
                <div>
                  {i === 0 && <label style={LABEL}>Precio neto c/u</label>}
                  <input style={INPUT} type="number" min={0} value={it.precioUnitarioNeto} onChange={(e) => setItem(i, "precioUnitarioNeto", Number(e.target.value))} />
                </div>
                <button
                  onClick={() => delItem(i)}
                  title="Quitar"
                  disabled={items.length === 1}
                  style={{
                    height: 38, borderRadius: 9, border: "1px solid var(--adm-card-border)", background: "var(--adm-card)",
                    color: items.length === 1 ? "var(--adm-card-border)" : "#ef4444", cursor: items.length === 1 ? "default" : "pointer",
                    fontSize: 16, lineHeight: 1,
                  }}
                >×</button>
              </div>
            ))}

            <button onClick={addItem} style={{
              marginTop: 4, padding: "8px 14px", borderRadius: 9, cursor: "pointer",
              background: "transparent", color: GOLD, fontWeight: 700, fontFamily: F, fontSize: 13,
              border: `1px dashed ${GOLD}`,
            }}>+ Agregar ítem</button>

            <div style={{ marginTop: 18, paddingTop: 14, borderTop: "1px solid var(--adm-card-border)", display: "flex", flexDirection: "column", gap: 4, alignItems: "flex-end" }}>
              <div style={{ fontSize: 13, color: "var(--adm-text3)" }}>Neto: <b style={{ color: "var(--adm-text)" }}>{clp(montoNeto)}</b></div>
              <div style={{ fontSize: 13, color: "var(--adm-text3)" }}>IVA 19%: <b style={{ color: "var(--adm-text)" }}>{clp(iva)}</b></div>
              <div style={{ fontSize: 17, fontWeight: 800, color: "var(--adm-text)", fontFamily: F }}>Total: {clp(total)}</div>
            </div>
          </div>

          <label style={{ display: "flex", alignItems: "center", gap: 9, fontSize: 13, color: "var(--adm-text)", fontFamily: F, marginBottom: 16, cursor: "pointer" }}>
            <input type="checkbox" checked={enviarEmail} onChange={(e) => setEnviarEmail(e.target.checked)} />
            Enviar la factura por correo al receptor (si se ingresó email)
          </label>

          {error && (
            <div style={{ background: "rgba(239,68,68,0.1)", border: "1px solid rgba(239,68,68,0.35)", color: "#dc2626", borderRadius: 10, padding: "11px 14px", fontSize: 13, fontFamily: F, marginBottom: 16 }}>
              {error}
            </div>
          )}

          <button onClick={emitir} disabled={loading} style={{
            padding: "13px 26px", borderRadius: 11, border: "none", cursor: loading ? "wait" : "pointer",
            background: loading ? "var(--adm-card-border)" : GOLD, color: "#1a1206", fontWeight: 800, fontFamily: F, fontSize: 15,
          }}>
            {loading ? "Emitiendo…" : `Emitir ${esNC ? "nota de crédito" : "factura"} · ${clp(total)}`}
          </button>
        </>
      )}
    </div>
  );
}
