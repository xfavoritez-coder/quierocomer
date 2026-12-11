"use client";
// Inventario › Compras › Registrar compra (diseño nuevo, 004 «Inventario v60»).
// Panel lateral sobre la lista de Compras, en la MISMA página (dueño, dic 2026): Compras.tsx lo abre con
// ?registrar=1 sin navegar y, al guardar, abre ahí mismo el detalle (?factura=<id>). APIs existentes: POST /api/panel/bodega/compras,
// GET/POST /api/panel/bodega/proveedores y /api/upload (fotos).
// Al guardar, se abre el detalle de la compra con «Agregar insumo» listo (?linea=nueva),
// donde cada insumo suma su stock (como antes en /compras/[id]/insumos).
// «Sube la foto y la leemos» (dic 2026): al subir la foto del documento se lee con IA
// (/api/panel/bodega/compras/leer-foto), se completan proveedor, tipo, folio, fecha y total, y se
// proponen las líneas cruzadas con los insumos (alias aprendidos o nombre parecido). El dueño revisa;
// al guardar se crea la compra y se agregan las líneas elegidas (cada una enseña su alias).
import { useEffect, useRef, useState } from "react";
import { Camera, Check, ImagePlus, Loader2, Plus, Sparkles } from "lucide-react";
import { useSessionContext } from "@/lib/admin/SessionContext";
import { Btn, Field, Panel, Seg, Toast } from "@/components/v2/ui";

export const TIPO_DOC: [string, string][] = [["factura", "Factura"], ["boleta", "Boleta"], ["nota_credito", "Nota de crédito"], ["nota_entrega", "Nota de entrega"]];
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
export function FotoBox({ url, onUrl, titulo, texto, onErr, ia = false }: { url: string | null; onUrl: (u: string | null) => void; titulo: string; texto: string; onErr: (m: string) => void; ia?: boolean }) {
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
  // Documento de la compra sin foto aún (dic 2026): tarjeta que cuenta que la IA lo lee y completa todo.
  if (ia && !url) return (
    <div className="q-cia">
      <button type="button" className="q-cia-b" onClick={() => ref.current?.click()} disabled={up} aria-label="Subir foto del documento para leerla con IA">
        <span className="q-cia-h"><span className="q-cia-ic">{up ? <Loader2 className="q-spin" /> : <Sparkles />}</span><span className="q-cia-tag">Con IA</span></span>
        <b className="q-cia-t">Sácale una foto y la IA la llena por ti</b>
        <span className="q-cia-s">Lee tu factura, boleta o nota de crédito y completa todo en segundos. Tú solo revisas.</span>
        <span className="q-cia-l">
          <span><Check />Proveedor por RUT</span><span><Check />Folio, fecha y total</span><span><Check />Cada producto con su insumo</span>
        </span>
        <span className="q-cia-btn">{up ? <><Loader2 className="q-spin" />Subiendo…</> : <><Camera />Sacar o subir foto</>}</span>
      </button>
      <input ref={ref} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) subir(f); e.target.value = ""; }} />
    </div>
  );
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
      {d.documentoTipo === "nota_credito" && <p className="q-note" style={{ marginTop: -6 }}>Los insumos que agregues a una nota de crédito salen del stock (lo que devolviste al proveedor).</p>}
      <div className="q-g2">
        <Field label="N° del documento"><input value={d.documentoFolio} onChange={(e) => set({ documentoFolio: e.target.value })} placeholder="Ej: 10293" /></Field>
        <Field label="Total" hint={d.documentoTipo === "nota_credito" ? "Lo que dice la nota, con IVA. Se descuenta de lo comprado." : "Lo que dice el documento, con IVA."}><input inputMode="decimal" value={d.total} onChange={(e) => set({ total: e.target.value.replace(/[^\d.]/g, "") })} placeholder="$" /></Field>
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
    .q .q-cia-b{width:100%;display:flex;flex-direction:column;align-items:flex-start;gap:6px;text-align:left;padding:16px;border-radius:14px;border:1px solid #F7DD9A;background:linear-gradient(135deg,#FFF8E8 0%,#FFF1D1 55%,#FFE7B3 100%);cursor:pointer;position:relative;overflow:hidden}
    .q .q-cia-b:hover{border-color:#F3C75E}.q .q-cia-b:disabled{cursor:progress}
    .q-cia-b:after{content:"";position:absolute;right:-30px;top:-30px;width:120px;height:120px;border-radius:50%;background:radial-gradient(circle,rgba(254,172,1,.25),transparent 70%)}
    .q-cia-h{display:flex;align-items:center;gap:8px;margin-bottom:2px}
    .q-cia-ic{width:34px;height:34px;border-radius:10px;background:#FEAC01;color:#fff;display:grid;place-items:center;box-shadow:0 6px 14px -6px rgba(254,172,1,.8)}.q-cia-ic svg{width:18px;height:18px}
    .q-cia-tag{font-size:11.5px;font-weight:700;padding:3px 9px;border-radius:999px;background:#FFF4D6;color:#A86E00;border:1px solid #F7DD9A}
    .q-cia-t{font-size:15.5px;font-weight:700;color:var(--ink);line-height:1.3}
    .q-cia-s{font-size:13px;color:var(--ink2);line-height:1.45}
    .q-cia-l{display:flex;flex-wrap:wrap;gap:6px 14px;margin:2px 0 6px}
    .q-cia-l span{display:inline-flex;align-items:center;gap:5px;font-size:12.5px;font-weight:600;color:#7A5200}.q-cia-l svg{width:14px;height:14px;color:#A86E00}
    .q-cia-btn{display:inline-flex;align-items:center;gap:7px;height:38px;padding:0 16px;border-radius:10px;background:#FEAC01;color:#fff;font-weight:600;font-size:14px;white-space:nowrap}.q-cia-btn svg{width:17px;height:17px}
    .q-cfoto{display:flex;align-items:center;gap:10px;border:1.5px dashed #D6D3CD;border-radius:12px;padding:10px 12px;background:#FAF9F7}
    .q-cfoto.has{border-style:solid;border-color:var(--line);background:#fff}
    .q-cfoto-b{flex:1;min-width:0;display:flex;align-items:center;gap:12px;text-align:left}
    .q-cfoto-i{width:52px;height:52px;border-radius:10px;background:#fff;box-shadow:inset 0 0 0 1px var(--pline);display:grid;place-items:center;overflow:hidden;flex:none;color:var(--mute)}
    .q-cfoto-i img{width:100%;height:100%;object-fit:cover}.q-cfoto-i svg{width:22px;height:22px}
    .q-cfoto-a{display:flex;gap:12px;flex:none}.q-cfoto-a .q-btn{font-size:13px}
    .q-spin{animation:qspin 1s linear infinite}@keyframes qspin{to{transform:rotate(360deg)}}
    .q-cin{display:flex;align-items:center;gap:6px}.q-cin em{font-style:normal;font-size:12.5px;color:var(--ink3);min-width:20px}
    .q-mval{padding:10px 12px;border-radius:10px;background:#FAF9F7;border:1px solid #F3F1EC;font-weight:700;font-variant-numeric:tabular-nums}
    .q-leyendo{display:flex;align-items:center;gap:10px;margin-top:10px;padding:10px 12px;border-radius:12px;background:var(--amber-tint);border:1px solid #FBD786;color:#8A5A00}
    .q-leyendo.idle{background:#FAF9F7;border-color:var(--line);color:var(--ink2)}
    .q-leyendo>svg{width:18px;height:18px;flex:none}.q-leyendo>span{flex:1;min-width:0;display:flex;flex-direction:column}
    .q-leyendo b{font-size:13.5px;color:var(--ink)}.q-leyendo small{font-size:12.5px;color:var(--ink3)}.q-leyendo .q-btn{flex:none;white-space:nowrap}
    .q-ll-c{font-weight:500;color:var(--ink3);font-size:12.5px;margin-left:6px}
    .q-ll{display:flex;flex-direction:column;gap:8px}
    .q-ll-r{border:1px solid var(--line);border-radius:12px;padding:10px 12px;background:#fff}
    .q-ll-r.off{background:#FAF9F7}.q-ll-r.off .q-ll-t span{color:var(--ink3)}
    .q-ll-t{display:flex;align-items:center;gap:8px;margin-bottom:8px;font-size:13px;font-weight:600;color:var(--ink)}
    .q-ll-t span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .q-ll-t em{flex:none;font-style:normal;font-size:11.5px;font-weight:700;padding:2px 8px;border-radius:999px;background:var(--amber-tint);color:#8A5A00}
    .q-ll-t em.ok{background:#E8F5EC;color:#1F7A3D}
    .q-ll-g{display:grid;grid-template-columns:minmax(0,1fr) 120px 130px;gap:8px}.q-ll-g .q-cin em{min-width:0;flex:none}
    .q-ll-g select,.q-ll-g input{width:100%;min-width:0;font:inherit;font-size:14px;padding:9px 10px;border:1px solid var(--pline);border-radius:10px;background:#fff;color:var(--ink);outline:none}
    .q-ll-g select:focus,.q-ll-g input:focus{border-color:var(--amber);box-shadow:0 0 0 4px var(--amber-tint2)}
    .q-ll-w{display:block;margin-top:6px;font-size:12px;color:#8A5A00}
    .q-ll-ok{display:block;margin-top:6px;font-size:12px;color:#3F7A4C}
    @media(max-width:560px){.q-ll-g{grid-template-columns:1fr 1fr}.q-ll-g select{grid-column:1/-1}}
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

type InsumoOpt = { id: string; nombre: string; unidadBase: string; ultimoPrecio?: number | null };
type LineaUI = { texto: string; insumoId: string; cant: string; precio: string; match: "alias" | "parecido" | null; revisarUnidad: boolean; unidadDoc: string | null; uDoc: string | null; cantDoc: number | null; convertida: boolean };
type Leida = { lineas: LineaUI[]; insumos: InsumoOpt[]; provNuevo: { nombre: string; rut: string | null } | null; deOrden?: number };
const UN_CORTA: Record<string, string> = { KG: "kg", GR: "g", LT: "L", ML: "ml", UN: "un", DOCENA: "doc", PAQUETE: "paq", CAJA: "caja", BANDEJA: "band", ATADO: "atado" };
const UN_DOC: Record<string, string> = { kg: "kg", g: "g", l: "L", ml: "ml", un: "un", docena: "doc", paquete: "paq", caja: "caja", bandeja: "band", atado: "atado" };
const numTxt = (n: number | null | undefined) => (n == null ? "" : String(Math.round(n * 1000) / 1000));

/** Lo que leímos de la foto: cada línea con su insumo, cantidad y precio sin IVA, editables. */
function LineasLeidas({ leida, setLeida, nc }: { leida: Leida; setLeida: (l: Leida) => void; nc: boolean }) {
  const upd = (i: number, patch: Partial<LineaUI>) => setLeida({ ...leida, lineas: leida.lineas.map((l, j) => (j === i ? { ...l, ...patch } : l)) });
  const listas = leida.lineas.filter((l) => l.insumoId).length;
  return (
    <div className="q-sec"><h4>{leida.deOrden ? `Pedido N° ${leida.deOrden}` : "Lo que leímos"} <small className="q-ll-c">{listas} de {leida.lineas.length} con insumo</small></h4>
      {leida.lineas.length === 0 && <p className="q-note" style={{ margin: 0 }}>No encontramos productos en la foto. Los agregas después de guardar.</p>}
      <div className="q-ll">
        {leida.lineas.map((l, i) => {
          const ins = leida.insumos.find((x) => x.id === l.insumoId);
          return (
            <div key={i} className={`q-ll-r${l.insumoId ? "" : " off"}`}>
              <div className="q-ll-t"><span title={l.texto}>{l.texto}</span>
                {l.match === "alias" && l.insumoId && <em className="ok">Reconocido</em>}
                {l.match === "parecido" && l.insumoId && <em>Revisa</em>}
              </div>
              <div className="q-ll-g">
                <select value={l.insumoId} aria-label={`Insumo para ${l.texto}`} onChange={(e) => {
                  const x = leida.insumos.find((y) => y.id === e.target.value);
                  upd(i, { insumoId: e.target.value, match: null, convertida: false, precio: l.precio || (x?.ultimoPrecio != null ? String(x.ultimoPrecio) : "") });
                }}>
                  <option value="">No agregar</option>
                  {leida.insumos.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}
                </select>
                <label className="q-cin"><input inputMode="decimal" value={l.cant} onChange={(e) => upd(i, { cant: e.target.value.replace(/[^\d.,]/g, "") })} aria-label="Cantidad" placeholder="Cant." /><em>{ins ? UN_CORTA[ins.unidadBase] || "" : UN_DOC[l.unidadDoc || ""] || ""}</em></label>
                <label className="q-cin"><em>$</em><input inputMode="decimal" value={l.precio} onChange={(e) => upd(i, { precio: e.target.value.replace(/[^\d.]/g, "") })} aria-label="Precio unitario sin IVA" placeholder="Precio s/IVA" /></label>
              </div>
              {l.insumoId && l.convertida && !l.revisarUnidad && <small className="q-ll-ok">Convertido como la última vez: {numTxt(l.cantDoc)} {l.uDoc} → {l.cant} {ins ? UN_CORTA[ins.unidadBase] || "" : ""}.</small>}
              {l.insumoId && l.revisarUnidad && <small className="q-ll-w">En el documento viene en «{l.unidadDoc}»: revisa que la cantidad esté en {ins ? UN_CORTA[ins.unidadBase] : "la unidad del insumo"}.</small>}
            </div>
          );
        })}
      </div>
      {leida.lineas.length > 0 && <p className="q-note">Precio por unidad, sin IVA. {nc ? "Al guardar, lo elegido sale del stock (devolución)." : "Al guardar, cada insumo elegido suma su stock."} Lo que quede en «No agregar» lo puedes sumar después. {leida.deOrden ? "Ajusta lo que llegó de verdad." : "La próxima vez reconocemos estos nombres solos."}</p>}
    </div>
  );
}

export default function RegistrarCompraPanel({ onClose, onSaved }: { onClose: () => void; onSaved: (compraId: string, abrirAgregar: boolean) => void }) {
  const session = useSessionContext();
  const restaurantId = session?.selectedRestaurantId;
  const [provs, setProvs] = useProveedores(restaurantId);
  const [d, setD] = useState<DatosCompra>(DATOS_VACIOS);
  const [err, setErr] = useState("");
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [leyendo, setLeyendo] = useState(false);
  const [leida, setLeida] = useState<Leida | null>(null);
  const [creandoProv, setCreandoProv] = useState(false);
  const say = (t: string) => { setToast(t); setTimeout(() => setToast(null), 2800); };
  // Viene desde Por comprar o Proveedores con ?proveedor=<id>; con ?orden=<id> (pedido enviado) se arma con sus líneas.
  const [ordenId, setOrdenId] = useState<string | null>(null);
  useEffect(() => { const p = new URLSearchParams(window.location.search).get("proveedor"); if (p) setD((x) => ({ ...x, proveedorId: p })); }, []);
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("orden");
    if (!id || !restaurantId) return;
    fetch(`/api/panel/bodega/ordenes?restaurantId=${restaurantId}&id=${id}`).then((r) => r.json()).then((x) => {
      const o = x.orden; if (!o || o.estado !== "enviada") return;
      setOrdenId(o.id);
      if (o.proveedorId) setD((p) => ({ ...p, proveedorId: o.proveedorId }));
      const ins: InsumoOpt[] = x.insumos || [];
      setLeida((cur) => cur || { insumos: ins, provNuevo: null, deOrden: o.numero,
        lineas: (o.items || []).map((it: { n: string; q: number; insumoId: string | null }) => {
          const i = ins.find((y) => y.id === it.insumoId);
          return { texto: it.n, insumoId: i?.id || "", cant: numTxt(it.q), precio: i?.ultimoPrecio != null ? String(Math.round(i.ultimoPrecio)) : "",
            match: null, revisarUnidad: false, unidadDoc: null, uDoc: null, cantDoc: null, convertida: false };
        }) });
    }).catch(() => {});
  }, [restaurantId]);
  const set = (patch: Partial<DatosCompra>) => setD((x) => ({ ...x, ...patch }));
  const salir = onClose;

  async function leer(url: string) {
    if (!restaurantId) return;
    setLeyendo(true); setErr("");
    try {
      const r = await fetch("/api/panel/bodega/compras/leer-foto", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId, fotoUrl: url }) });
      const x = await r.json().catch(() => ({}));
      if (!r.ok || !x.doc) { say(x.error || "No pudimos leer la foto. Completa los datos a mano."); return; }
      const doc = x.doc;
      setD((p) => ({ ...p, documentoTipo: doc.tipo || p.documentoTipo, documentoFolio: doc.folio || p.documentoFolio,
        total: doc.total != null ? String(doc.total) : p.total, fechaEntrega: doc.fecha || p.fechaEntrega, proveedorId: doc.proveedorId || p.proveedorId }));
      setLeida({
        insumos: x.insumos || [],
        provNuevo: !doc.proveedorId && doc.proveedorNombre ? { nombre: doc.proveedorNombre, rut: doc.proveedorRut } : null,
        lineas: (doc.lineas || []).map((l: { texto: string; insumoId: string | null; cantidad: number | null; precioUnitNeto: number | null; match: LineaUI["match"]; revisarUnidad: boolean; unidad: string | null; cantidadDoc?: number | null; convertida?: boolean }) => ({
          texto: l.texto, insumoId: l.insumoId || "", cant: numTxt(l.cantidad), precio: l.precioUnitNeto != null ? String(Math.round(l.precioUnitNeto)) : "",
          match: l.match, revisarUnidad: l.revisarUnidad, unidadDoc: l.unidad && l.unidad !== "otra" ? l.unidad : null,
          uDoc: l.unidad || null, cantDoc: l.cantidadDoc ?? null, convertida: !!l.convertida })),
      });
      say("Listo, revisa lo que leímos");
    } catch { say("No pudimos leer la foto. Completa los datos a mano."); }
    finally { setLeyendo(false); }
  }

  async function crearProvLeido() {
    if (!leida?.provNuevo || !restaurantId) return;
    setCreandoProv(true);
    const r = await fetch("/api/panel/bodega/proveedores", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId, nombre: leida.provNuevo.nombre, rut: leida.provNuevo.rut || undefined }) });
    const x = await r.json().catch(() => ({}));
    setCreandoProv(false);
    if (!r.ok || !x.proveedor) { say(x.error || "No se pudo crear el proveedor"); return; }
    setProvs([...provs, x.proveedor].sort((a, b) => a.nombre.localeCompare(b.nombre)));
    set({ proveedorId: x.proveedor.id }); setLeida({ ...leida, provNuevo: null });
  }

  const aAgregar = (leida?.lineas || []).filter((l) => l.insumoId);

  async function guardar() {
    const c = cuerpoCompra(d);
    if (c.error) { setErr(c.error); return; }
    for (const l of aAgregar) {
      if (!(parseFloat(l.cant.replace(",", ".")) > 0)) { setErr(`Falta la cantidad de «${l.texto}» (o déjalo en «No agregar»).`); return; }
      if (!(parseFloat(l.precio) >= 0)) { setErr(`Falta el precio sin IVA de «${l.texto}» (o déjalo en «No agregar»).`); return; }
    }
    setSaving(true); setErr("");
    const r = await fetch("/api/panel/bodega/compras", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId, ...c.body }) });
    const x = await r.json().catch(() => ({}));
    if (!r.ok || !x.compra?.id) { setSaving(false); setErr(x.error || "No se pudo guardar la compra."); return; }
    // Una por una (cada línea mueve stock en su propia transacción, igual que agregarlas a mano).
    let fallas = 0;
    for (const l of aAgregar) {
      const rl = await fetch(`/api/panel/bodega/compras/${x.compra.id}/lineas`, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restaurantId, insumoId: l.insumoId, cantidad: parseFloat(l.cant.replace(",", ".")), precioUnitNeto: l.precio, ...(leida?.deOrden ? {} : { textoFoto: l.texto }),
          // Unidad del documento sin conversión estándar (caja, paquete…): se aprende la equivalencia confirmada.
          ...(l.revisarUnidad && l.uDoc && l.cantDoc ? { cantidadDoc: l.cantDoc, unidadDoc: l.uDoc } : {}) }) }).catch(() => null);
      if (!rl?.ok) fallas++;
    }
    if (ordenId) await fetch("/api/panel/bodega/ordenes", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId, id: ordenId, estado: "recibida", compraId: x.compra.id }) }).catch(() => null);
    const quedan = (leida?.lineas.length || 0) - aAgregar.length + fallas;
    setSaving(false);
    onSaved(x.compra.id, !leida || aAgregar.length === 0 || quedan > 0);
  }

  const nc = d.documentoTipo === "nota_credito";
  return (
      <div className="q">
        <Panel open onClose={salir} title="Registrar compra"
          footer={<><Btn onClick={salir}>Cancelar</Btn><Btn kind="pri" disabled={saving || leyendo} onClick={guardar}>{saving ? "Guardando…" : aAgregar.length ? `Guardar con ${aAgregar.length} ${aAgregar.length === 1 ? "insumo" : "insumos"}` : "Guardar y agregar insumos"}</Btn></>}>
          {err && <div className="q-err" style={{ marginTop: 16 }}>{err}</div>}
          <div className="q-sec">
            <FotoBox url={d.fotoUrl} onUrl={(u) => { set({ fotoUrl: u }); if (u) leer(u); else setLeida(null); }} titulo="Foto del documento" texto="Sube la foto y la leemos: factura, boleta o nota de crédito." onErr={say} ia />
            {leyendo
              ? <div className="q-leyendo"><Loader2 className="q-spin" /><span><b>Leyendo el documento…</b><small>Toma unos segundos. Completamos los datos y los productos.</small></span></div>
              : d.fotoUrl && !leida
                ? <div className="q-leyendo idle"><Sparkles /><span><b>¿No se completó?</b><small>Puedes volver a intentarlo o llenar los datos a mano.</small></span><Btn kind="link" type="button" onClick={() => d.fotoUrl && leer(d.fotoUrl)}>Leer de nuevo</Btn></div>
                : <p className="q-note">{leida && !leida.deOrden ? "Revisa los datos: los leímos de la foto." : leida ? "Sube la foto de la factura y la leemos, o ajusta abajo lo que llegó del pedido." : "Después de guardar, agregas lo que llegó: cada insumo suma su stock y actualiza su último precio."}</p>}
            {leida?.provNuevo && !d.proveedorId && (
              <div className="q-leyendo idle"><Plus /><span><b>{leida.provNuevo.nombre}</b><small>{leida.provNuevo.rut ? `RUT ${leida.provNuevo.rut} · ` : ""}No está en tus proveedores</small></span><Btn kind="pri" type="button" disabled={creandoProv} onClick={crearProvLeido}>{creandoProv ? "Creando…" : "Crear"}</Btn></div>
            )}
          </div>
          {restaurantId && <DatosForm restaurantId={restaurantId} d={d} set={set} provs={provs} setProvs={setProvs} onErr={say} />}
          {leida && <LineasLeidas leida={leida} setLeida={setLeida} nc={nc} />}
        </Panel>
        <Toast text={toast} />
        <CompraStyles />
      </div>
  );
}
