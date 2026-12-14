"use client";
// Inventario › Familias (diseño nuevo). Administra las familias de la bodega:
// crear, renombrar, configurar (mínimo / cuánto pedir / proveedor) y eliminar.
// Las familias agrupan insumos que se compran juntos o se reemplazan entre sí;
// el mínimo y el pedido son de la familia completa (ver Por comprar).
// API: /api/panel/bodega/familias (GET lista · POST crear · PUT config · PATCH renombrar · DELETE eliminar).
import { useCallback, useEffect, useMemo, useState } from "react";
import { Search, Plus, X } from "lucide-react";
import { useSessionContext } from "@/lib/admin/SessionContext";
import { Box, Btn, Empty, Field, PageHead, Panel, Pill, Row, Toast, V2Styles, qty } from "@/components/v2/ui";
import { UNIDAD_LABEL } from "@/lib/bodega/labels";
import CargaQC from "@/components/v2/CargaQC";

type Cfg = { stockMinimo: number; cantidadSolicitar: number; proveedorId: string | null; proveedorNombre: string | null };
type Familia = { familia: string; sumStock: number; insumos: number; unidad: string; config: Cfg | null };
type Prov = { id: string; nombre: string };
type Insumo = { id: string; nombre: string; familia: string | null; unidadBase: string; stockActual: number };

const u = (x: string) => UNIDAD_LABEL[x] || x.toLowerCase();

export default function FamiliasV2() {
  const session = useSessionContext();
  const restaurantId = session?.selectedRestaurantId;
  const [fams, setFams] = useState<Familia[] | null>(null);
  const [provs, setProvs] = useState<Prov[]>([]);
  const [sinFamilia, setSinFamilia] = useState(0);
  const [editing, setEditing] = useState<Familia | null>(null);
  const [creando, setCreando] = useState(false);
  const [buscar, setBuscar] = useState("");
  const [toast, setToast] = useState<string | null>(null);
  const say = (t: string) => { setToast(t); setTimeout(() => setToast(null), 2800); };

  const load = useCallback(() => {
    if (!restaurantId) return;
    fetch(`/api/panel/bodega/familias?restaurantId=${restaurantId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d) { setFams(d.familias || []); setProvs(d.proveedores || []); setSinFamilia(d.sinFamilia || 0); } })
      .catch(() => setFams([]));
  }, [restaurantId]);
  useEffect(() => { load(); }, [load]);

  const q = buscar.trim().toLowerCase();
  const visibles = useMemo(() => (fams || []).filter((f) => !q || f.familia.toLowerCase().includes(q)), [fams, q]);

  return (
    <div className="q">
      <V2Styles />
      <PageHead title="Familias" lead="Agrupa insumos que se compran juntos o se reemplazan entre sí (por ejemplo, dos marcas de tofu). El mínimo y el pedido son de la familia completa."
        actions={<Btn kind="pri" onClick={() => setCreando(true)}>Nueva familia</Btn>} />

      {sinFamilia > 0 && (
        <a className="q-fam-sf" href="/panel/bodega/por-comprar/sin-familia">
          <span><b>{sinFamilia} {sinFamilia === 1 ? "insumo sin familia" : "insumos sin familia"}.</b> No aparecen en Por comprar.</span>
          <span className="q-link">Asignar familia →</span>
        </a>
      )}

      {fams === null ? <CargaQC enPagina /> : !fams.length ? (
        <Box><Empty title="Aún no hay familias" text="Crea una familia y luego asígnala a tus insumos en Stock, o créala directamente desde el insumo." action={<Btn kind="pri" onClick={() => setCreando(true)}>Nueva familia</Btn>} /></Box>
      ) : (<>
        {fams.length > 4 && (
          <label className="q-fam-srch"><Search size={16} /><input value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Buscar familia…" aria-label="Buscar familia" />{buscar && <button type="button" aria-label="Limpiar" onClick={() => setBuscar("")}><X size={15} /></button>}</label>
        )}
        {!visibles.length ? (
          <Box><Empty title={`Sin familias para «${buscar}»`} text="Prueba con otro nombre." /></Box>
        ) : (
        <Box>{visibles.map((f) => {
          const un = u(f.unidad);
          return (
            <Row key={f.familia} onClick={() => setEditing(f)}
              title={<>{f.familia}{f.insumos === 0 && <> <Pill>Sin insumos</Pill></>}</>}
              sub={[`${f.insumos} ${f.insumos === 1 ? "insumo" : "insumos"}`, `hay ${qty(f.sumStock)} ${un}`, f.config ? `mín. ${qty(f.config.stockMinimo)} · pide ${qty(f.config.cantidadSolicitar)} ${un}` : "sin mínimo"].join(" · ")}
              right={f.config?.proveedorNombre ? <small className="q-fam-p">{f.config.proveedorNombre}</small> : undefined} />
          );
        })}</Box>
        )}
      </>)}

      {creando && restaurantId && (
        <CrearPanel restaurantId={restaurantId} onClose={() => setCreando(false)} onCreada={(nombre) => { setCreando(false); load(); say(`Familia «${nombre}» creada`); }} />
      )}
      {editing && restaurantId && (
        <AdminPanel key={editing.familia} restaurantId={restaurantId} f={editing} provs={provs} say={say} onReload={load}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); load(); say("Familia guardada"); }}
          onDeleted={(n) => { setEditing(null); load(); say(`Familia «${n}» eliminada`); }} />
      )}

      <Toast text={toast} />
      <style>{`
        .q-fam-sf{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 14px;margin-bottom:14px;border-radius:12px;background:#fff8ec;box-shadow:inset 0 0 0 1px #f3d9a4;font-size:13px;color:var(--ink2);text-decoration:none}
        .q-fam-p{color:var(--ink3);font-weight:600}
        .q-cin{display:flex;align-items:center;gap:6px}.q-cin em{font-style:normal;font-size:12.5px;color:var(--ink3);min-width:20px}
        .q-fam-srch{display:flex;align-items:center;gap:8px;margin-bottom:12px;padding:0 12px;border-radius:12px;background:#fff;box-shadow:inset 0 0 0 1px var(--line);height:42px;color:var(--ink3)}
        .q-fam-srch input{flex:1;border:0;outline:0;background:0;font-size:14px;color:var(--ink)}
        .q-fam-srch button{display:flex;border:0;background:0;color:var(--ink3);cursor:pointer;padding:4px}
        .q-fam-ins{display:flex;align-items:center;gap:10px;padding:9px 2px;border-bottom:1px solid var(--line)}
        .q-fam-ins:last-child{border-bottom:0}
        .q-fam-ins .nm{flex:1;min-width:0;font-size:13.5px;color:var(--ink)}
        .q-fam-ins .nm small{display:block;color:var(--ink3);font-size:12px}
        .q-fam-ins .rm{display:flex;border:0;background:0;color:var(--ink3);cursor:pointer;padding:6px;border-radius:8px}
        .q-fam-ins .rm:hover{background:#fdeaea;color:#c0392b}
        .q-fam-add{width:100%;justify-content:flex-start}
        .q-fam-cand{max-height:230px;overflow:auto;margin-top:8px}
      `}</style>
    </div>
  );
}

function CrearPanel({ restaurantId, onClose, onCreada }: { restaurantId: string; onClose: () => void; onCreada: (nombre: string) => void }) {
  const [nombre, setNombre] = useState("");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");
  const crear = async () => {
    const familia = nombre.trim();
    if (!familia) { setErr("Escribe un nombre."); return; }
    setSaving(true); setErr("");
    const r = await fetch("/api/panel/bodega/familias", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId, familia }) });
    const d = await r.json().catch(() => ({}));
    setSaving(false);
    if (!r.ok) { setErr(d.error || "No se pudo crear."); return; }
    onCreada(familia);
  };
  return (
    <Panel open onClose={onClose} title="Nueva familia"
      footer={<><Btn onClick={onClose}>Cancelar</Btn><Btn kind="pri" disabled={saving} onClick={crear}>{saving ? "Creando…" : "Crear familia"}</Btn></>}>
      {err && <div className="q-err" style={{ marginTop: 16 }}>{err}</div>}
      <div className="q-sec">
        <Field label="Nombre de la familia" hint="Ej: «Aceite», «Bebidas», «Verduras». Después la asignas a tus insumos en Stock.">
          <input autoFocus value={nombre} maxLength={80} onChange={(e) => setNombre(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") crear(); }} placeholder="Nombre de la familia" />
        </Field>
      </div>
    </Panel>
  );
}

function AdminPanel({ restaurantId, f, provs, say, onReload, onClose, onSaved, onDeleted }: {
  restaurantId: string; f: Familia; provs: Prov[]; say: (t: string) => void; onReload: () => void; onClose: () => void; onSaved: () => void; onDeleted: (nombre: string) => void;
}) {
  const [nombre, setNombre] = useState(f.familia);
  const [min, setMin] = useState(f.config ? String(f.config.stockMinimo) : "");
  const [pide, setPide] = useState(f.config ? String(f.config.cantidadSolicitar) : "");
  const [pid, setPid] = useState(f.config?.proveedorId || "");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");
  const [confirmDel, setConfirmDel] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const un = u(f.unidad);

  // Insumos de la familia (y disponibles para agregar). La asignación usa el nombre
  // ACTUAL de la familia (f.familia); si la renombras, el PATCH de renombrado reasigna todo.
  const [insumos, setInsumos] = useState<Insumo[] | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [addQ, setAddQ] = useState("");
  const [moviendo, setMoviendo] = useState<string | null>(null);
  useEffect(() => {
    fetch(`/api/panel/bodega/insumos?restaurantId=${restaurantId}`).then((r) => (r.ok ? r.json() : null))
      .then((d) => setInsumos(d?.insumos || [])).catch(() => setInsumos([]));
  }, [restaurantId]);
  const miembros = (insumos || []).filter((i) => (i.familia || "") === f.familia);
  const aq = addQ.trim().toLowerCase();
  const candidatos = (insumos || []).filter((i) => (i.familia || "") !== f.familia && (!aq || i.nombre.toLowerCase().includes(aq)));

  const mover = async (ins: Insumo, familia: string | null) => {
    setMoviendo(ins.id);
    const r = await fetch(`/api/panel/bodega/insumos/${ins.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId, familia: familia ?? "" }) });
    setMoviendo(null);
    if (!r.ok) { const d = await r.json().catch(() => ({})); say(d.error || "No se pudo mover el insumo."); return; }
    setInsumos((xs) => (xs || []).map((x) => (x.id === ins.id ? { ...x, familia } : x)));
    onReload();
    say(familia ? `«${ins.nombre}» agregado a la familia` : `«${ins.nombre}» quitado de la familia`);
  };

  const guardar = async () => {
    setSaving(true); setErr("");
    let familiaActual = f.familia;
    const nuevo = nombre.trim();
    if (!nuevo) { setErr("El nombre no puede quedar vacío."); setSaving(false); return; }
    // 1) Renombrar si cambió.
    if (nuevo !== f.familia) {
      const r = await fetch("/api/panel/bodega/familias", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId, familia: f.familia, nuevoNombre: nuevo }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErr(d.error || "No se pudo renombrar."); setSaving(false); return; }
      familiaActual = d.familia || nuevo;
    }
    // 2) Guardar configuración (mínimo / cuánto pedir / proveedor).
    const r2 = await fetch("/api/panel/bodega/familias", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId, familia: familiaActual, stockMinimo: min || 0, cantidadSolicitar: pide || 0, proveedorId: pid || null }) });
    const d2 = await r2.json().catch(() => ({}));
    setSaving(false);
    if (!r2.ok) { setErr(d2.error || "No se pudo guardar la configuración."); return; }
    onSaved();
  };

  const eliminar = async () => {
    setDeleting(true); setErr("");
    const r = await fetch(`/api/panel/bodega/familias?restaurantId=${restaurantId}&familia=${encodeURIComponent(f.familia)}`, { method: "DELETE" });
    const d = await r.json().catch(() => ({}));
    setDeleting(false);
    if (!r.ok) { setErr(d.error || "No se pudo eliminar."); setConfirmDel(false); return; }
    onDeleted(f.familia);
  };

  return (
    <Panel open onClose={onClose} title={f.familia}
      footer={<>
        <Btn kind="danger" style={{ marginRight: "auto" }} disabled={deleting} onClick={() => setConfirmDel(true)}>Eliminar</Btn>
        <Btn onClick={onClose}>Cancelar</Btn>
        <Btn kind="pri" disabled={saving} onClick={guardar}>{saving ? "Guardando…" : "Guardar"}</Btn>
      </>}>
      {err && <div className="q-err" style={{ marginTop: 16 }}>{err}</div>}

      <div className="q-sec">
        <Field label="Nombre de la familia" hint="Si lo cambias, se renombra en todos sus insumos.">
          <input value={nombre} maxLength={80} onChange={(e) => setNombre(e.target.value)} placeholder="Nombre de la familia" />
        </Field>
        <p className="q-note" style={{ marginBottom: 0 }}>Si cambias el nombre, se renombra en todos sus insumos.</p>
      </div>

      <div className="q-sec"><h4>Insumos de esta familia{insumos ? ` · ${miembros.length}` : ""}</h4>
        {insumos === null ? <p className="q-note" style={{ marginTop: 0 }}>Cargando insumos…</p> : (<>
          {miembros.length === 0 && !addOpen && <p className="q-note" style={{ marginTop: 0 }}>Todavía no tiene insumos. Agrega los que se compran juntos o se reemplazan entre sí.</p>}
          {miembros.map((i) => (
            <div key={i.id} className="q-fam-ins">
              <span className="nm">{i.nombre}<small>hay {qty(i.stockActual)} {u(i.unidadBase)}</small></span>
              <button type="button" className="rm" disabled={moviendo === i.id} title="Quitar de la familia" aria-label={`Quitar ${i.nombre}`} onClick={() => mover(i, null)}><X size={16} /></button>
            </div>
          ))}
          {addOpen ? (
            <div style={{ marginTop: 10 }}>
              <label className="q-fam-srch"><Search size={16} /><input autoFocus value={addQ} onChange={(e) => setAddQ(e.target.value)} placeholder="Buscar insumo para agregar…" />{addQ && <button type="button" aria-label="Limpiar" onClick={() => setAddQ("")}><X size={15} /></button>}</label>
              <div className="q-fam-cand">
                {candidatos.length === 0 ? <p className="q-note">{aq ? "Sin insumos para esa búsqueda." : "No hay más insumos para agregar."}</p>
                  : candidatos.slice(0, 50).map((i) => (
                    <div key={i.id} className="q-fam-ins">
                      <span className="nm">{i.nombre}<small>{i.familia ? `familia: ${i.familia}` : "sin familia"} · hay {qty(i.stockActual)} {u(i.unidadBase)}</small></span>
                      <Btn kind="pri" disabled={moviendo === i.id} onClick={() => mover(i, f.familia)}>{moviendo === i.id ? "…" : "Agregar"}</Btn>
                    </div>
                  ))}
              </div>
              <div style={{ marginTop: 8 }}><Btn onClick={() => { setAddOpen(false); setAddQ(""); }}>Listo</Btn></div>
            </div>
          ) : (
            <Btn className="q-fam-add" onClick={() => setAddOpen(true)}><Plus size={15} />Agregar insumos</Btn>
          )}
          <p className="q-note" style={{ marginBottom: 0 }}>¿Falta un producto nuevo? <a className="q-link" href="/panel/bodega?insumo=nuevo">Créalo en Stock</a> y elige esta familia.</p>
        </>)}
      </div>

      <div className="q-sec"><h4>Cuándo pedir</h4>
        <div className="q-g2">
          <Field label="Mínimo"><div className="q-cin"><input inputMode="decimal" value={min} onChange={(e) => setMin(e.target.value.replace(/[^\d.]/g, ""))} placeholder="0" /><em>{un}</em></div></Field>
          <Field label="Cuánto pedir"><div className="q-cin"><input inputMode="decimal" value={pide} onChange={(e) => setPide(e.target.value.replace(/[^\d.]/g, ""))} placeholder="0" /><em>{un}</em></div></Field>
        </div>
        <p className="q-note" style={{ marginTop: 0 }}>Cuando el stock de la familia baja de <b>{min || "0"} {un}</b>, aparece en Por comprar con esta cantidad.</p>
      </div>

      <div className="q-sec"><h4>Proveedor</h4>
        <Field label="Se le pide a">
          <select value={pid} onChange={(e) => setPid(e.target.value)}><option value="">Sin proveedor</option>{provs.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select>
        </Field>
      </div>

      {confirmDel && (
        <div className="q-sec">
          <div className="q-err" style={{ marginTop: 0 }}>
            <p style={{ margin: "0 0 10px" }}>¿Eliminar la familia «{f.familia}»?{f.insumos ? ` Sus ${f.insumos} ${f.insumos === 1 ? "insumo quedará" : "insumos quedarán"} sin familia (no se borran).` : ""} Se borra su configuración de pedido. No se puede deshacer.</p>
            <div style={{ display: "flex", gap: 8 }}>
              <Btn onClick={() => setConfirmDel(false)}>Cancelar</Btn>
              <Btn kind="danger" disabled={deleting} onClick={eliminar}>{deleting ? "Eliminando…" : "Sí, eliminar"}</Btn>
            </div>
          </div>
        </div>
      )}
    </Panel>
  );
}
