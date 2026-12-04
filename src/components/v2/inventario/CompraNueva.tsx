"use client";
// Inventario › Compras › Registrar compra (diseño nuevo, 004 «Inventario v60»).
// Panel lateral sobre la lista de Compras. APIs existentes: POST /api/panel/bodega/compras,
// GET/POST /api/panel/bodega/proveedores y /api/upload (fotos).
// Al guardar, se abre el detalle de la compra con «Agregar insumo» listo (?linea=nueva),
// donde cada insumo suma su stock (como antes en /compras/[id]/insumos).
// Pendiente (revisable): «Sube la foto y la leemos» del prototipo no existe aún (no hay API que lea
// facturas); la foto se guarda y los datos se completan a mano.
import { useEffect, useRef, useState } from "react";
import { ImagePlus, Loader2, Plus } from "lucide-react";
import { useSessionContext } from "@/lib/admin/SessionContext";
import { Btn, Field, Panel, Seg, Toast } from "@/components/v2/ui";
import ComprasV2 from "@/components/v2/inventario/Compras";

export const TIPO_DOC: [string, string][] = [["factura", "Factura"], ["boleta", "Boleta"], ["nota_entrega", "Nota de entrega"]];
export const METODO: [string, string][] = [["transferencia", "Transferencia"], ["efectivo", "Efectivo"], ["debito", "Débito"], ["webpay", "Webpay"]];
export const docLabel = (k?: string | null) => TIPO_DOC.find(([x]) => x === k)?.[1] || "Documento";
export const metodoLabel = (k?: string | null) => METODO.find(([x]) => x === k)?.[1] || "";

export type ProvFull = { id: string; nombre: string; rut?: string | null; telefono?: string | null; ctaNombre?: string | null; ctaRut?: string | null; ctaBanco?: string | null; ctaTipo?: string | null; ctaNumero?: string | null };
export type DatosCompra = {
  proveedorId: string; fechaSolicitud: string; fechaEntrega: string; total: string; metodoPago: string; estadoPago: string;
  documentoTipo: string; documentoFolio: string; comentarios: string; fotoUrl: string | null; fotoPagoUrl: string | null;
};
export const hoyISO = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
export const DATOS_VACIOS = (): DatosCompra => ({ proveedorId: "", fechaSolicitud: "", fechaEntrega: hoyISO(), total: "", metodoPago: "transferencia", estadoPago: "por_pagar", documentoTipo: "factura", documentoFolio: "", comentarios: "", fotoUrl: null, fotoPagoUrl: null });

/** Valida y arma el cuerpo para POST/PATCH de la compra (mismas reglas que la pantalla anterior). */
export function cuerpoCompra(d: DatosCompra): { error?: string; body?: Record<string, unknown> } {
  if (!d.proveedorId) return { error: "Elige el proveedor." };
  if (!d.fechaEntrega) return { error: "Indica cuándo llegó." };
  if (!(parseFloat(d.total) >= 0)) return { error: "Indica el total del documento." };
  if (!d.documentoFolio.trim()) return { error: "Indica el número del documento." };
  return { body: { proveedorId: d.proveedorId, fechaSolicitud: d.fechaSolicitud || null, fechaEntrega: d.fechaEntrega, totalDeclarado: d.total, metodoPago: d.metodoPago, estadoPago: d.estadoPago, documentoTipo: d.documentoTipo, documentoFolio: d.documentoFolio.trim(), comentarios: d.comentarios, fotoUrl: d.fotoUrl, fotoPagoUrl: d.fotoPagoUrl } };
}

/** Zona para subir una foto (factura o comprobante). */
export function FotoBox({ url, onUrl, titulo, texto, onErr }: { url: string | null; onUrl: (u: string | null) => void; titulo: string; texto: string; onErr: (m: string) => void }) {
  const [up, setUp] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  async function subir(file: File) {
    setUp(true);
    try {
      const fd = new FormData(); fd.append("file", file); fd.append("folder", "compras");
      const r = await fetch("/api/upload", { method: "POST", body: fd });
      const x = await r.json().catch(() => ({}));
      if (!r.ok || !x.url) onErr(x.error || "No se pudo subir la foto"); else onUrl(x.url);
    } catch { onErr("Error de conexión"); }
    setUp(false);
  }
  return (
    <div className={`q-cfoto${url ? " has" : ""}`}>
      <button type="button" className="q-cfoto-b" onClick={() => (url ? window.open(url, "_blank") : ref.current?.click())} aria-label={url ? `Ver ${titulo.toLowerCase()} en grande` : `Subir ${titulo.toLowerCase()}`}>
        <span className="q-cfoto-i">{up ? <Loader2 className="q-spin" /> : url ? <img src={url} alt="" /> : <ImagePlus />}</span>
        <span className="q-row-t"><b>{url ? titulo : `Subir ${titulo.toLowerCase()}`}</b><small>{url ? "Tócala para verla en grande" : texto}</small></span>
      </button>
      {url && <span className="q-cfoto-a"><Btn kind="link" type="button" onClick={() => ref.current?.click()}>Cambiar</Btn><Btn kind="link" type="button" onClick={() => onUrl(null)}>Quitar</Btn></span>}
      <input ref={ref} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) subir(f); e.target.value = ""; }} />
    </div>
  );
}

/** Formulario de datos de la compra (registrar o editar). */
export function DatosForm({ restaurantId, d, set, provs, setProvs, onErr }: {
  restaurantId: string; d: DatosCompra; set: (patch: Partial<DatosCompra>) => void; provs: ProvFull[]; setProvs: (p: ProvFull[]) => void; onErr: (m: string) => void;
}) {
  const [nuevoProv, setNuevoProv] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function crearProv() {
    const nombre = (nuevoProv || "").trim();
    if (!nombre) { onErr("Escribe el nombre del proveedor"); return; }
    setBusy(true);
    const r = await fetch("/api/panel/bodega/proveedores", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId, nombre }) });
    const x = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { onErr(x.error || "No se pudo crear el proveedor"); return; }
    setProvs([...provs, x.proveedor].sort((a, b) => a.nombre.localeCompare(b.nombre)));
    set({ proveedorId: x.proveedor.id }); setNuevoProv(null);
  }
  const pagada = d.estadoPago === "pagada";
  return (<>
    <div className="q-sec"><h4>Proveedor</h4>
      {nuevoProv !== null ? (
        <div className="q-frow"><input autoFocus value={nuevoProv} onChange={(e) => setNuevoProv(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") crearProv(); }} placeholder="Nombre del proveedor nuevo" aria-label="Nombre del proveedor nuevo" />
          <Btn kind="pri" type="button" disabled={busy} onClick={crearProv}>{busy ? "Creando…" : "Crear"}</Btn><Btn type="button" onClick={() => setNuevoProv(null)}>Cancelar</Btn></div>
      ) : (
        <div className="q-frow"><select value={d.proveedorId} onChange={(e) => set({ proveedorId: e.target.value })} aria-label="Proveedor"><option value="">Elegir proveedor</option>{provs.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select>
          <Btn type="button" onClick={() => setNuevoProv("")}><Plus />Nuevo</Btn></div>
      )}
    </div>
    <div className="q-sec"><h4>Documento</h4>
      <div className="q-tgs">{TIPO_DOC.map(([k, l]) => <button key={k} type="button" className={d.documentoTipo === k ? "on" : ""} onClick={() => set({ documentoTipo: k })}>{l}</button>)}</div>
      <div className="q-g2">
        <Field label="N° del documento"><input value={d.documentoFolio} onChange={(e) => set({ documentoFolio: e.target.value })} placeholder="Ej: 10293" /></Field>
        <Field label="Total" hint="Lo que dice el documento, con IVA."><input inputMode="decimal" value={d.total} onChange={(e) => set({ total: e.target.value.replace(/[^\d.]/g, "") })} placeholder="$" /></Field>
      </div>
      <div className="q-g2">
        <Field label="Llegó el"><input type="date" value={d.fechaEntrega} onChange={(e) => set({ fechaEntrega: e.target.value })} /></Field>
        <Field label="Lo pediste el" opt><input type="date" value={d.fechaSolicitud} onChange={(e) => set({ fechaSolicitud: e.target.value })} /></Field>
      </div>
    </div>
    <div className="q-sec"><h4>Pago</h4>
      <div style={{ marginBottom: 12 }}><Seg value={pagada ? "pagada" : "por_pagar"} onChange={(v) => set({ estadoPago: v })} options={[["por_pagar", "Por pagar"], ["pagada", "Ya la pagué"]]} /></div>
      <label className="q-clab">{pagada ? "¿Cómo la pagaste?" : "¿Cómo la vas a pagar?"}</label>
      <div className="q-tgs">{METODO.map(([k, l]) => <button key={k} type="button" className={d.metodoPago === k ? "on" : ""} onClick={() => set({ metodoPago: k })}>{l}</button>)}</div>
      {pagada || d.fotoPagoUrl
        ? <FotoBox url={d.fotoPagoUrl} onUrl={(u) => set({ fotoPagoUrl: u })} titulo="Comprobante de pago" texto="Opcional. La foto o captura de la transferencia." onErr={onErr} />
        : <p className="q-note" style={{ margin: 0 }}>Queda como cuenta por pagar. La marcas como pagada desde la compra.</p>}
    </div>
    <div className="q-sec"><Field label="Comentarios" opt><textarea rows={2} value={d.comentarios} onChange={(e) => set({ comentarios: e.target.value })} placeholder="Ej: faltó una caja, la traen el lunes" /></Field></div>
  </>);
}

export function CompraStyles() {
  return <style>{`
    .q-frow{display:flex;gap:8px}.q-frow>input,.q-frow>select{flex:1;min-width:0;font:inherit;font-size:14.5px;padding:10px 12px;border:1px solid var(--pline);border-radius:10px;background:#fff;color:var(--ink);outline:none}
    .q-frow>input:focus,.q-frow>select:focus{border-color:var(--amber);box-shadow:0 0 0 4px var(--amber-tint2)}
    .q-tgs{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:14px}
    .q-tgs button{padding:7px 12px;border-radius:999px;box-shadow:inset 0 0 0 1px var(--pline);background:#fff;font-weight:600;font-size:13px;color:var(--ink2)}
    .q-tgs button.on{background:var(--amber-tint);box-shadow:inset 0 0 0 1px #FBD786;color:#8A5A00}
    .q-clab{display:block;font-size:13px;font-weight:600;margin-bottom:6px}
    .q-cfoto{display:flex;align-items:center;gap:10px;border:1.5px dashed #D6D3CD;border-radius:12px;padding:10px 12px;background:#FAF9F7}
    .q-cfoto.has{border-style:solid;border-color:var(--line);background:#fff}
    .q-cfoto-b{flex:1;min-width:0;display:flex;align-items:center;gap:12px;text-align:left}
    .q-cfoto-i{width:52px;height:52px;border-radius:10px;background:#fff;box-shadow:inset 0 0 0 1px var(--pline);display:grid;place-items:center;overflow:hidden;flex:none;color:var(--mute)}
    .q-cfoto-i img{width:100%;height:100%;object-fit:cover}.q-cfoto-i svg{width:22px;height:22px}
    .q-cfoto-a{display:flex;gap:12px;flex:none}.q-cfoto-a .q-btn{font-size:13px}
    .q-spin{animation:qspin 1s linear infinite}@keyframes qspin{to{transform:rotate(360deg)}}
    .q-cin{display:flex;align-items:center;gap:6px}.q-cin em{font-style:normal;font-size:12.5px;color:var(--ink3);min-width:20px}
    .q-mval{padding:10px 12px;border-radius:10px;background:#FAF9F7;border:1px solid #F3F1EC;font-weight:700;font-variant-numeric:tabular-nums}
    @media(max-width:700px){.q-cfoto{flex-wrap:wrap}.q-cfoto-a{width:100%;padding-left:64px}}
  `}</style>;
}

export function useProveedores(restaurantId: string | null | undefined) {
  const [provs, setProvs] = useState<ProvFull[]>([]);
  useEffect(() => {
    if (!restaurantId) return;
    fetch(`/api/panel/bodega/proveedores?restaurantId=${restaurantId}`).then((r) => r.json()).then((x) => setProvs(x.proveedores || [])).catch(() => {});
  }, [restaurantId]);
  return [provs, setProvs] as const;
}

export default function CompraNuevaV2() {
  const session = useSessionContext();
  const restaurantId = session?.selectedRestaurantId;
  const [provs, setProvs] = useProveedores(restaurantId);
  const [d, setD] = useState<DatosCompra>(DATOS_VACIOS);
  const [err, setErr] = useState("");
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const say = (t: string) => { setToast(t); setTimeout(() => setToast(null), 2800); };
  // Viene desde Por comprar o Proveedores con ?proveedor=<id>
  useEffect(() => { const p = new URLSearchParams(window.location.search).get("proveedor"); if (p) setD((x) => ({ ...x, proveedorId: p })); }, []);
  const set = (patch: Partial<DatosCompra>) => setD((x) => ({ ...x, ...patch }));
  const salir = () => { window.location.href = "/panel/bodega/compras"; };

  async function guardar() {
    const c = cuerpoCompra(d);
    if (c.error) { setErr(c.error); return; }
    setSaving(true); setErr("");
    const r = await fetch("/api/panel/bodega/compras", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId, ...c.body }) });
    const x = await r.json().catch(() => ({}));
    if (!r.ok || !x.compra?.id) { setSaving(false); setErr(x.error || "No se pudo guardar la compra."); return; }
    window.location.href = `/panel/bodega/compras/${x.compra.id}?linea=nueva`;
  }

  return (
    <>
      <ComprasV2 />
      <div className="q">
        <Panel open onClose={salir} title="Registrar compra"
          footer={<><Btn onClick={salir}>Cancelar</Btn><Btn kind="pri" disabled={saving} onClick={guardar}>{saving ? "Guardando…" : "Guardar y agregar insumos"}</Btn></>}>
          {err && <div className="q-err" style={{ marginTop: 16 }}>{err}</div>}
          <div className="q-sec">
            <FotoBox url={d.fotoUrl} onUrl={(u) => set({ fotoUrl: u })} titulo="Foto de la factura" texto="Boleta, factura o nota de entrega. Queda guardada con la compra." onErr={say} />
            <p className="q-note">Después de guardar, agregas lo que llegó: cada insumo suma su stock y actualiza su último precio.</p>
          </div>
          {restaurantId && <DatosForm restaurantId={restaurantId} d={d} set={set} provs={provs} setProvs={setProvs} onErr={say} />}
        </Panel>
        <Toast text={toast} />
        <CompraStyles />
      </div>
    </>
  );
}
