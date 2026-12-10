"use client";
// Inventario › Compras › Panel de detalle de una compra (diseño nuevo, 004 «Inventario v60»).
// Panel lateral que se muestra SOBRE la lista de Compras sin recargar ni re-montar la lista:
// se abre/cierra cambiando ?factura=<id> en la misma página (ver Compras.tsx). También lo usa
// la ruta /compras/[id] (deep link) a través de CompraDetalle.tsx.
// Reúne lo que antes eran dos pantallas: datos del documento + lo que llegó.
// APIs: /api/panel/bodega/compras/[id] (GET/PATCH/DELETE), /compras/[id]/lineas (GET/POST),
// /compras/[id]/lineas/[lineaId] (PATCH/DELETE), /insumos (GET/POST), /proveedores, /api/upload.
// Direcciones: ?editar=1 (datos de la compra) · ?linea=nueva|<id> (agregar o corregir un insumo).
import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Plus } from "lucide-react";
import { useSessionContext } from "@/lib/admin/SessionContext";
import { Av, Btn, Field, Panel, Pill, Stats, Toast, fmt, initials, qty, Girando } from "@/components/v2/ui";
import { CompraStyles, DatosForm, FotoBox, METODO, cuerpoCompra, docLabel, metodoLabel, useProveedores, type DatosCompra } from "@/components/v2/inventario/CompraNueva";
import { CATEGORIA_LABEL, CATEGORIA_ORDER, UNIDADES, UNIDAD_LABEL, UNIDAD_NOMBRE } from "@/lib/bodega/labels";
import { unidadesParaInsumo } from "@/lib/bodega/recetas";

type Compra = {
  id: string; fecha: string; fechaSolicitud: string | null; proveedorId: string | null; proveedorNombre: string | null;
  documentoTipo: string | null; documentoFolio: string | null; totalDeclarado: number | null; metodoPago: string | null;
  estadoPago: string | null; comentarios: string | null; fotoUrl: string | null; fotoPagoUrl: string | null; _count: { lineas: number };
};
// Datos que la lista ya conoce de la fila: alcanzan para pintar la cabecera al instante
// (sin loader) mientras se completa el resto en segundo plano.
export type CompraSeed = Pick<Compra, "id" | "fecha" | "proveedorId" | "proveedorNombre" | "documentoTipo" | "documentoFolio" | "totalDeclarado" | "estadoPago" | "_count">;
type Linea = { id: string; cantidad: number; unidad: string; precioNeto: number | null; iva: number | null; precioTotal: number; precioUnitario: number; insumo: { id: string; nombre: string } };
type InsumoLite = { id: string; nombre: string; unidadBase: string; ultimoPrecio: number | null; contenidoPorUnidad?: number | null; unidadContenido?: string | null };

const u = (x: string) => UNIDAD_LABEL[x] || x.toLowerCase();
const dia = (s: string | null) => s ? new Date(s).toLocaleDateString("es-CL", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).replace(".", "") : "—";
const TIPO_CTA: Record<string, string> = { corriente: "Cuenta corriente", vista: "Cuenta vista", ahorro: "Cuenta de ahorro", rut: "Cuenta RUT" };

function useParams() {
  const [sp, setSp] = useState<URLSearchParams>(() => new URLSearchParams());
  useEffect(() => {
    const r = () => setSp(new URLSearchParams(window.location.search));
    r(); window.addEventListener("popstate", r); return () => window.removeEventListener("popstate", r);
  }, []);
  const set = useCallback((patch: Record<string, string | null>) => {
    const url = new URL(window.location.href);
    for (const [k, v] of Object.entries(patch)) { if (v) url.searchParams.set(k, v); else url.searchParams.delete(k); }
    window.history.replaceState(null, "", url.pathname + url.search);
    setSp(new URLSearchParams(url.search));
  }, []);
  return [sp, set] as const;
}

/** Panel de detalle. `id` = compra a mostrar. `onClose` = cerrar (limpiar ?factura o navegar).
 *  `onChanged` (opcional) = la compra cambió (pago/líneas/borrado) por si la lista quiere refrescar. */
export default function CompraDetallePanel({ id, initial, onClose, onChanged }: { id: string; initial?: CompraSeed; onClose: () => void; onChanged?: () => void }) {
  const session = useSessionContext();
  const restaurantId = session?.selectedRestaurantId;
  const [sp, setSp] = useParams();
  const editar = sp.get("editar") === "1";
  const lineaSel = sp.get("linea");

  // Sembramos con lo que la lista ya sabe para que la cabecera salga al instante (sin loader
  // de pantalla completa). El fetch completa fechaSolicitud/método/comentarios/fotos enseguida.
  const seed: Compra | undefined = initial ? { ...initial, fechaSolicitud: null, metodoPago: null, comentarios: null, fotoUrl: null, fotoPagoUrl: null } : undefined;
  const [c, setC] = useState<Compra | null | undefined>(seed);
  const [lineas, setLineas] = useState<Linea[] | null>(null);
  const [insumos, setInsumos] = useState<InsumoLite[]>([]);
  const [provs, setProvs] = useProveedores(restaurantId);
  const [d, setD] = useState<DatosCompra | null>(null);
  const [err, setErr] = useState("");
  const [saving, setSaving] = useState(false);
  const [metodo, setMetodo] = useState("transferencia");
  const [borrando, setBorrando] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const say = (t: string) => { setToast(t); setTimeout(() => setToast(null), 2800); };
  const salir = () => { setSp({ editar: null, linea: null }); onClose(); };
  const changed = () => { onChanged?.(); };

  const eliminarFactura = async () => {
    if (!c || !restaurantId) return;
    if (!confirm(`¿Eliminar esta factura${c.proveedorNombre ? ` de ${c.proveedorNombre}` : ""}?${lineas?.length ? " Se revertirá el stock de sus insumos (lo ya consumido no vuelve)." : ""} No se puede deshacer.`)) return;
    setBorrando(true);
    const r = await fetch(`/api/panel/bodega/compras/${id}?restaurantId=${restaurantId}`, { method: "DELETE" });
    const x = await r.json().catch(() => ({}));
    if (!r.ok) { setBorrando(false); say(x.error || "No se pudo eliminar"); return; }
    changed(); salir();
  };

  const load = useCallback(() => {
    if (!restaurantId) return;
    fetch(`/api/panel/bodega/compras/${id}?restaurantId=${restaurantId}`).then((r) => (r.ok ? r.json() : null)).then((x) => setC(x?.compra || null)).catch(() => setC(null));
    fetch(`/api/panel/bodega/compras/${id}/lineas?restaurantId=${restaurantId}`).then((r) => r.json()).then((x) => setLineas(x.lineas || [])).catch(() => setLineas([]));
  }, [restaurantId, id]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!restaurantId) return;
    fetch(`/api/panel/bodega/insumos?restaurantId=${restaurantId}`).then((r) => r.json()).then((x) => setInsumos(x.insumos || [])).catch(() => {});
  }, [restaurantId]);
  useEffect(() => { if (c?.metodoPago) setMetodo(c.metodoPago); }, [c?.metodoPago]);
  // Al abrir «editar», cargar el formulario con lo guardado.
  useEffect(() => {
    if (!editar || !c) return;
    setD({ proveedorId: c.proveedorId || "", fechaSolicitud: c.fechaSolicitud?.slice(0, 10) || "", fechaEntrega: c.fecha.slice(0, 10), total: c.totalDeclarado != null ? String(Math.abs(c.totalDeclarado)) : "",
      metodoPago: c.metodoPago || "transferencia", estadoPago: c.estadoPago || "por_pagar", documentoTipo: c.documentoTipo || "factura", documentoFolio: c.documentoFolio || "",
      comentarios: c.comentarios || "", fotoUrl: c.fotoUrl, fotoPagoUrl: c.fotoPagoUrl });
    setErr("");
  }, [editar, c?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const patch = async (body: Record<string, unknown>, ok: string) => {
    const r = await fetch(`/api/panel/bodega/compras/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId, ...body }) });
    const x = await r.json().catch(() => ({}));
    if (!r.ok) { say(x.error || "No se pudo guardar"); return false; }
    setC(x.compra); say(ok); changed(); return true;
  };
  async function guardarDatos() {
    if (!d) return;
    const b = cuerpoCompra(d);
    if (b.error) { setErr(b.error); return; }
    setSaving(true); setErr("");
    const ok = await patch(b.body!, "Compra guardada");
    setSaving(false);
    if (ok) setSp({ editar: null });
  }

  const tot = useMemo(() => {
    const L = lineas || [];
    const total = L.reduce((s, l) => s + (l.precioTotal || 0), 0);
    const neto = L.reduce((s, l) => s + (l.precioNeto ?? l.precioUnitario * l.cantidad), 0);
    return { total, neto, iva: total - neto };
  }, [lineas]);
  const dif = c?.totalDeclarado != null && lineas?.length ? Math.abs(c.totalDeclarado) - Math.abs(tot.total) : null; // abs: la nota de crédito va en negativo
  const prov = provs.find((p) => p.id === c?.proveedorId);
  const pagada = c?.estadoPago === "pagada";
  const nombre = c?.proveedorNombre || "Sin proveedor";
  const doc = c ? `${docLabel(c.documentoTipo)}${c.documentoFolio ? " " + c.documentoFolio : ""}` : "";

  const banco = prov && (prov.ctaNumero || prov.ctaBanco) ? [
    ["Nombre", prov.ctaNombre], ["RUT", prov.ctaRut], ["Banco", prov.ctaBanco], ["Tipo", prov.ctaTipo ? TIPO_CTA[prov.ctaTipo] || prov.ctaTipo : null], ["N° de cuenta", prov.ctaNumero],
  ].filter(([, v]) => v) as [string, string][] : null;
  const copiar = async () => {
    if (!banco) return;
    const t = banco.map(([k, v]) => `${k}: ${v}`).join("\n") + (c?.totalDeclarado != null ? `\nMonto: ${fmt(c.totalDeclarado)}` : "");
    try { await navigator.clipboard.writeText(t); say("Datos copiados"); } catch { say("No se pudo copiar"); }
  };

  const lineaActual = lineaSel && lineaSel !== "nueva" ? (lineas || []).find((l) => l.id === lineaSel) || null : null;

  const body = c === undefined ? <div className="q-sec" style={{ borderTop: 0 }}><Girando chico /></div> : c === null ? <p className="q-note" style={{ marginTop: 16 }}>No se encontró la compra.</p> : editar && d ? (
    <>
      {err && <div className="q-err" style={{ marginTop: 16 }}>{err}</div>}
      <div className="q-sec"><FotoBox url={d.fotoUrl} onUrl={(x) => setD({ ...d, fotoUrl: x })} titulo="Foto de la factura" texto="Boleta, factura o nota de entrega." onErr={say} /></div>
      {restaurantId && <DatosForm restaurantId={restaurantId} d={d} set={(p) => setD({ ...d, ...p })} provs={provs} setProvs={setProvs} onErr={say} />}
    </>
  ) : (
    <>
      <div className="q-sec q-csum"><Stats items={[{ label: "Documento", value: doc }, { label: "Llegó", value: dia(c.fecha) }, { label: "Total", value: fmt(c.totalDeclarado) }]} /></div>

      <div className="q-sec"><h4>Lo que llegó <small className="q-sm">{(() => { const n = lineas ? lineas.length : (c._count?.lineas ?? 0); return `${n} ${n === 1 ? "insumo" : "insumos"}`; })()}</small></h4>
        {lineas === null ? <Girando chico /> : !lineas.length && lineaSel !== "nueva" ? <p className="q-note" style={{ marginTop: 0 }}>Aún no agregas lo que llegó. Cada insumo suma su stock.</p> : null}
        {(lineas || []).map((l) => lineaSel === l.id ? (
          <LineaForm key={l.id} restaurantId={restaurantId!} compraId={id} linea={l} insumos={insumos} setInsumos={setInsumos}
            onDone={(msg, nl) => { setLineas((L) => (L || []).map((x) => (x.id === l.id ? nl! : x))); setSp({ linea: null }); say(msg); changed(); }}
            onDeleted={() => { setLineas((L) => (L || []).filter((x) => x.id !== l.id)); setSp({ linea: null }); say("Insumo quitado. Se revirtió su stock"); changed(); }}
            onCancel={() => setSp({ linea: null })} onErr={say} />
        ) : (
          <button key={l.id} type="button" className="q-cpl" onClick={() => setSp({ linea: l.id })}>
            <span className="q-row-t"><b>{l.insumo.nombre}</b><small>{qty(l.cantidad)} {u(l.unidad)} · {fmt(l.precioUnitario)} c/u sin IVA</small></span>
            <b>{fmt(l.precioTotal)}</b>
          </button>
        ))}
        {lineaSel === "nueva" ? (
          <LineaForm restaurantId={restaurantId!} compraId={id} linea={null} insumos={insumos} setInsumos={setInsumos}
            onDone={(msg, nl) => { setLineas((L) => [...(L || []), nl!]); say(msg); changed(); }}
            onCancel={() => setSp({ linea: null })} onErr={say} />
        ) : !lineaActual && <Btn className="q-addl" onClick={() => setSp({ linea: "nueva" })}><Plus />Agregar insumo</Btn>}
        {!!lineas?.length && (
          <div className="q-ctot">
            <div><span>Neto</span><span>{fmt(tot.neto)}</span></div>
            <div><span>IVA</span><span>{fmt(tot.iva)}</span></div>
            <div className="b"><span>Suma de insumos</span><span>{fmt(tot.total)}</span></div>
          </div>
        )}
        {dif != null && Math.abs(dif) > 0.5 && <div className="q-iwarn">{dif > 0 ? `Faltan ${fmt(dif)} para llegar al total del documento (${fmt(Math.abs(c.totalDeclarado ?? 0))}).` : `La suma supera el total del documento en ${fmt(-dif)}.`}</div>}
      </div>

      <div className="q-sec"><h4>Pago</h4>
        {pagada ? (<>
          <div className="q-cpst"><Pill tone="ok">Pagada</Pill><span>{metodoLabel(c.metodoPago) || "Sin método"}</span><Btn kind="link" onClick={() => patch({ estadoPago: "por_pagar" }, "Quedó por pagar")}>Volver a «por pagar»</Btn></div>
          <FotoBox url={c.fotoPagoUrl} onUrl={(x) => patch({ fotoPagoUrl: x }, x ? "Comprobante guardado" : "Comprobante quitado")} titulo="Comprobante de pago" texto="Opcional. La foto o captura de la transferencia." onErr={say} />
        </>) : (<>
          <div className="q-cpst"><Pill tone="warn">Por pagar</Pill><span>{fmt(c.totalDeclarado)} a {nombre}</span></div>
          {banco ? (
            <div className="q-cbank"><small>Transferir a</small>{banco.map(([k, v]) => <div key={k}><span>{k}</span><b>{v}</b></div>)}<Btn kind="link" onClick={copiar}>Copiar datos</Btn></div>
          ) : c.proveedorId && <p className="q-note">Sin datos bancarios. Agrégalos en <a className="q-link" href={`/panel/bodega/proveedores`}>Proveedores</a>.</p>}
          <label className="q-clab" style={{ marginTop: 12 }}>¿Cómo la pagaste?</label>
          <div className="q-tgs">{METODO.map(([k, l]) => <button key={k} type="button" className={metodo === k ? "on" : ""} onClick={() => setMetodo(k)}>{l}</button>)}</div>
          <Btn kind="pri" onClick={() => patch({ estadoPago: "pagada", metodoPago: metodo }, "Compra marcada como pagada")}><Check />Marcar como pagada</Btn>
        </>)}
      </div>

      <div className="q-sec"><h4>Documento</h4>
        <FotoBox url={c.fotoUrl} onUrl={(x) => patch({ fotoUrl: x }, x ? "Foto guardada" : "Foto quitada")} titulo={`Foto de la ${docLabel(c.documentoTipo).toLowerCase()}`} texto="Súbela para tenerla a mano." onErr={say} />
        <div className="q-cdat">
          <div><span>Proveedor</span><b>{nombre}</b></div>
          <div><span>Lo pediste el</span><b>{c.fechaSolicitud ? dia(c.fechaSolicitud) : "—"}</b></div>
          {c.comentarios && <div><span>Comentarios</span><b>{c.comentarios}</b></div>}
        </div>
      </div>
      {!!lineas?.length && <p className="q-note">Lo que llegó ya entró al stock (lotes con el precio con IVA). Al corregir o quitar un insumo, el stock se ajusta solo.</p>}
    </>
  );

  return (
    <div className="q">
      <Panel open onClose={salir} title={editar ? "Editar compra" : nombre} lead={c ? <Av text={initials(nombre)} /> : undefined}
        footer={editar ? <><Btn onClick={() => setSp({ editar: null })}>Cancelar</Btn><Btn kind="pri" disabled={saving} onClick={guardarDatos}>{saving ? "Guardando…" : "Guardar"}</Btn></>
          : <>{c && <Btn kind="danger" style={{ marginRight: "auto" }} disabled={borrando} onClick={eliminarFactura}>{borrando ? "Eliminando…" : "Eliminar factura"}</Btn>}{c && <Btn onClick={() => setSp({ editar: "1", linea: null })}>Editar datos</Btn>}<Btn onClick={salir}>Cerrar</Btn></>}>
        {body}
      </Panel>
      <Toast text={toast} />
      <CompraStyles />
      <style>{`
        .q-sm{font-weight:500;color:var(--ink3);font-size:12.5px;margin-left:4px}
        .q-cpl{display:flex;align-items:center;gap:12px;width:100%;text-align:left;padding:10px 0;border-top:1px solid #F3F1EC}.q-sec h4+.q-cpl,.q-sec h4+p+.q-cpl{border-top:0}
        .q-cpl:hover b:first-child{color:var(--amber-ink)}.q-cpl>b{font-variant-numeric:tabular-nums;flex:none}
        .q-addl{margin-top:10px}
        .q-ctot{margin-top:12px;border-top:1px solid var(--line);padding-top:8px;font-size:13.5px}
        .q-ctot>div{display:flex;justify-content:space-between;padding:3px 0;color:var(--ink3)}.q-ctot>div span:last-child{font-variant-numeric:tabular-nums}
        .q-ctot>.b{color:var(--ink);font-weight:700;font-size:14.5px}
        .q-iwarn{background:#FFF1D1;color:#8A5A00;border-radius:10px;padding:10px 12px;font-size:13px;margin-top:10px}
        .q-cpst{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px;font-size:13.5px;color:var(--ink2)}.q-cpst .q-link{margin-left:auto;font-size:13px}
        .q-cbank{background:#FAF9F7;border:1px solid #F3F1EC;border-radius:12px;padding:12px 14px;font-size:13.5px}
        .q-cbank>small{display:block;font-size:12px;font-weight:600;color:var(--ink3);margin-bottom:6px}
        .q-cbank>div{display:flex;justify-content:space-between;gap:12px;padding:3px 0}.q-cbank>div span{color:var(--ink3)}.q-cbank .q-link{margin-top:8px;font-size:13px}
        .q-cdat{margin-top:12px;font-size:13.5px}.q-cdat>div{display:flex;justify-content:space-between;gap:16px;padding:6px 0;border-top:1px solid #F3F1EC}.q-cdat>div:first-child{border-top:0}
        .q-cdat span{color:var(--ink3);flex:none}.q-cdat b{font-weight:600;text-align:right}
        .q-lf{background:var(--amber-tint2);border-radius:12px;padding:14px;margin:6px 0 4px}
        .q-lf h5{margin:0 0 10px;font-size:14px;font-weight:700}
        .q-lfa{display:flex;align-items:center;gap:8px;justify-content:flex-end}
        .q-lfn{background:#fff;border:1px solid var(--line);border-radius:10px;padding:12px;margin-bottom:12px}
        @media(max-width:700px){.q-pan .q-csum .q-stats{grid-template-columns:repeat(3,minmax(0,1fr))!important}.q-csum .q-stats>div{grid-column:auto!important}.q-csum .q-stats b{white-space:normal;font-size:14.5px;line-height:1.25}
          .q-lf .q-g2{grid-template-columns:1fr 1fr;gap:10px}.q-lf .q-f label{font-size:12.5px}
          .q-lfa{flex-wrap:wrap}.q-lfa .q-pri{flex:1;justify-content:center}}
      `}</style>
    </div>
  );
}

function LineaForm({ restaurantId, compraId, linea, insumos, setInsumos, onDone, onDeleted, onCancel, onErr }: {
  restaurantId: string; compraId: string; linea: Linea | null; insumos: InsumoLite[]; setInsumos: (x: InsumoLite[]) => void;
  onDone: (msg: string, l?: Linea) => void; onDeleted?: () => void; onCancel: () => void; onErr: (m: string) => void;
}) {
  const [insumoId, setInsumoId] = useState(linea?.insumo.id || "");
  const [cant, setCant] = useState(linea ? String(Math.abs(linea.cantidad)) : "");
  const [neto, setNeto] = useState(linea ? String(linea.precioUnitario) : "");
  const [bruto, setBruto] = useState(linea ? String(Math.round(linea.precioUnitario * 1.19)) : "");
  const [busy, setBusy] = useState(false);
  const [unidad, setUnidad] = useState<string>(linea ? linea.unidad : "");
  const [nuevo, setNuevo] = useState<null | { nombre: string; categoria: string; unidad: string; precio: string; rend: string }>(null);
  const ins = insumos.find((i) => i.id === insumoId);
  // Si el insumo tiene presentación (p. ej. 1 un = 5 g) se puede comprar en g/ml/kg/L además de su unidad base.
  const pres = !!(ins?.contenidoPorUnidad && ins.contenidoPorUnidad > 0 && ins.unidadContenido);
  const opcionesUn = ins ? unidadesParaInsumo({ unidadBase: ins.unidadBase, contenidoPorUnidad: ins.contenidoPorUnidad, unidadContenido: ins.unidadContenido }) : [];
  const unSel = linea ? linea.unidad : (unidad || ins?.unidadBase || "");
  const un = u(unSel);
  const onNeto = (v: string) => { v = v.replace(/[^\d.]/g, ""); setNeto(v); const n = parseFloat(v); setBruto(Number.isFinite(n) ? String(Math.round(n * 1.19)) : ""); };
  const onBruto = (v: string) => { v = v.replace(/[^\d.]/g, ""); setBruto(v); const b = parseFloat(v); setNeto(Number.isFinite(b) ? String(Math.round(b / 1.19)) : ""); };
  const cN = parseFloat(cant.replace(",", ".")), nN = parseFloat(neto), bN = parseFloat(bruto);
  const totNeto = Number.isFinite(cN) && Number.isFinite(nN) ? cN * nN : null;
  const totIva = Number.isFinite(cN) && Number.isFinite(bN) ? cN * bN : null;

  const elegir = (idx: string) => {
    setInsumoId(idx);
    const i = insumos.find((x) => x.id === idx);
    setUnidad(i?.unidadBase || "");
    if (i?.ultimoPrecio != null && !neto) onNeto(String(i.ultimoPrecio));
  };

  async function crearInsumo() {
    if (!nuevo) return;
    if (!nuevo.nombre.trim()) { onErr("Escribe el nombre del insumo"); return; }
    if (!(parseFloat(nuevo.precio) >= 0)) { onErr("Ingresa el precio sin IVA"); return; }
    if (!(parseFloat(nuevo.rend) > 0)) { onErr("Ingresa cuánto se aprovecha"); return; }
    setBusy(true);
    const r = await fetch("/api/panel/bodega/insumos", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ restaurantId, nombre: nuevo.nombre, categoria: nuevo.categoria, unidadBase: nuevo.unidad, ultimoPrecio: nuevo.precio, rendimiento: nuevo.rend }) });
    const x = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { onErr(x.error || "No se pudo crear el insumo"); return; }
    const i = { id: x.insumo.id, nombre: x.insumo.nombre, unidadBase: x.insumo.unidadBase, ultimoPrecio: x.insumo.ultimoPrecio };
    setInsumos([...insumos, i].sort((a, b) => a.nombre.localeCompare(b.nombre)));
    setInsumoId(i.id); onNeto(nuevo.precio); setNuevo(null); onErr("Insumo creado");
  }

  async function guardar() {
    if (!linea && !insumoId) { onErr("Elige un insumo"); return; }
    if (!(cN > 0)) { onErr("Cantidad inválida"); return; }
    if (!(nN >= 0)) { onErr("Ingresa el precio sin IVA"); return; }
    setBusy(true);
    const url = linea ? `/api/panel/bodega/compras/${compraId}/lineas/${linea.id}` : `/api/panel/bodega/compras/${compraId}/lineas`;
    const b = linea ? { restaurantId, cantidad: cN, precioUnitNeto: neto, precioUnitConIva: bruto } : { restaurantId, insumoId, cantidad: cN, precioUnitNeto: neto, precioUnitConIva: bruto, unidad: unSel };
    const r = await fetch(url, { method: linea ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) });
    const x = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { onErr(x.error || "No se pudo guardar"); return; }
    if (linea) { onDone("Insumo corregido. El stock se ajustó", x.linea); return; }
    const st = x.insumo?.stockActual;
    onDone(st != null ? `Agregado. Ahora hay ${qty(st)} ${un}` : "Insumo agregado", x.linea);
    setInsumoId(""); setCant(""); setNeto(""); setBruto("");
  }

  async function quitar() {
    if (!linea || !confirm(`¿Quitar «${linea.insumo.nombre}» de la compra? Se revierte su stock.`)) return;
    setBusy(true);
    const r = await fetch(`/api/panel/bodega/compras/${compraId}/lineas/${linea.id}?restaurantId=${restaurantId}`, { method: "DELETE" });
    const x = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { onErr(x.error || "No se pudo quitar"); return; }
    onDeleted?.();
  }

  return (
    <div className="q-lf">
      <h5>{linea ? `Corregir ${linea.insumo.nombre}` : "Agregar insumo"}</h5>
      {!linea && (nuevo ? (
        <div className="q-lfn">
          <Field label="Nombre del insumo nuevo"><input autoFocus value={nuevo.nombre} onChange={(e) => setNuevo({ ...nuevo, nombre: e.target.value })} placeholder="Ej: Arroz sushi" /></Field>
          <div className="q-g2">
            <Field label="Categoría"><select value={nuevo.categoria} onChange={(e) => setNuevo({ ...nuevo, categoria: e.target.value })}>{CATEGORIA_ORDER.map((k) => <option key={k} value={k}>{CATEGORIA_LABEL[k]}</option>)}</select></Field>
            <Field label="Unidad"><select value={nuevo.unidad} onChange={(e) => setNuevo({ ...nuevo, unidad: e.target.value })}>{UNIDADES.map((x) => <option key={x} value={x}>{UNIDAD_NOMBRE[x]} ({UNIDAD_LABEL[x]})</option>)}</select></Field>
          </div>
          <div className="q-g2">
            <Field label="Precio sin IVA"><input inputMode="decimal" value={nuevo.precio} onChange={(e) => setNuevo({ ...nuevo, precio: e.target.value.replace(/[^\d.]/g, "") })} placeholder="$" /></Field>
            <Field label="Se aprovecha"><div className="q-cin"><input inputMode="decimal" value={nuevo.rend} onChange={(e) => setNuevo({ ...nuevo, rend: e.target.value.replace(/[^\d.]/g, "") })} /><em>%</em></div></Field>
          </div>
          <div className="q-lfa"><Btn type="button" onClick={() => setNuevo(null)}>Cancelar</Btn><Btn kind="pri" type="button" disabled={busy} onClick={crearInsumo}>{busy ? "Creando…" : "Crear insumo"}</Btn></div>
        </div>
      ) : (
        <Field label="Insumo"><div className="q-frow"><select autoFocus value={insumoId} onChange={(e) => elegir(e.target.value)}><option value="">Elegir insumo</option>{insumos.map((i) => <option key={i.id} value={i.id}>{i.nombre}</option>)}</select>
          <Btn type="button" onClick={() => setNuevo({ nombre: "", categoria: "ABARROTE", unidad: "UN", precio: "", rend: "100" })}><Plus />Nuevo</Btn></div></Field>
      ))}
      {!nuevo && (<>
        <div className="q-g2">
          <Field label="Cantidad que llegó"><div className="q-cin"><input inputMode="decimal" value={cant} onChange={(e) => setCant(e.target.value.replace(/[^\d.,]/g, ""))} placeholder="0" />
            {!linea && pres
              ? <select value={unSel} onChange={(e) => setUnidad(e.target.value)} style={{ border: "none", background: "transparent", font: "inherit", fontWeight: 600, color: "#6b7280", padding: "0 2px", cursor: "pointer" }}>{opcionesUn.map((x) => <option key={x} value={x}>{u(x)}</option>)}</select>
              : <em>{un}</em>}
          </div></Field>
          <Field label="Total sin IVA"><div className="q-mval">{totNeto != null ? fmt(totNeto) : "—"}</div></Field>
        </div>
        <div className="q-g2">
          <Field label={`Precio c/u sin IVA`}><input inputMode="decimal" value={neto} onChange={(e) => onNeto(e.target.value)} placeholder="$" /></Field>
          <Field label="Precio c/u con IVA"><input inputMode="decimal" value={bruto} onChange={(e) => onBruto(e.target.value)} placeholder="$" /></Field>
        </div>
        <p className="q-note" style={{ margin: "-4px 0 12px" }}>Total con IVA: <b>{totIva != null ? fmt(totIva) : "—"}</b>. {linea ? "Al guardar, el stock y el último precio se ajustan solos." : "Suma su stock y actualiza su último precio."}</p>
        <div className="q-lfa">
          {linea && <Btn kind="danger" style={{ marginRight: "auto" }} disabled={busy} onClick={quitar}>Quitar</Btn>}
          <Btn type="button" onClick={onCancel}>{linea ? "Cancelar" : "Listo"}</Btn>
          <Btn kind="pri" type="button" disabled={busy} onClick={guardar}>{busy ? "Guardando…" : linea ? "Guardar" : "Agregar"}</Btn>
        </div>
      </>)}
    </div>
  );
}
