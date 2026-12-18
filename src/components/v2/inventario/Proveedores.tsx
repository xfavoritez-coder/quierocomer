"use client";
// Inventario › Proveedores (diseño nuevo, 004 «Inventario v61»).
// Usa las APIs existentes: /api/panel/bodega/proveedores y /api/panel/bodega/compras.
// «Archivar» = DELETE (borrado suave: activo=false); sus compras siguen intactas.
// Días de entrega y hora límite: columnas nuevas (migración 20261204_inventario_v61).
import { useCallback, useEffect, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { useSessionContext } from "@/lib/admin/SessionContext";
import { Av, Btn, Empty, Field, Panel, PageHead, Pill, Row, Stats, Toast, V2Styles, fmt, initials, slugify } from "@/components/v2/ui";

import CargaQC from "@/components/v2/CargaQC";
type Proveedor = {
  id: string; nombre: string; rut: string | null; razonSocial: string | null; telefono: string | null;
  correo: string | null; direccion: string | null; web: string | null;
  ctaNombre: string | null; ctaRut: string | null; ctaBanco: string | null; ctaTipo: string | null; ctaNumero: string | null;
  contactoNombre: string | null; contactoTelefono: string | null; contactoCorreo: string | null;
  diasEntrega?: number[] | null; horaLimite?: string | null;
  _count: { compras: number };
};
type Compra = { id: string; fecha: string; proveedorId: string | null; documentoTipo: string | null; documentoFolio: string | null; totalDeclarado: number | null; estadoPago: string | null };

const DIAS = ["L", "M", "M", "J", "V", "S", "D"];
const DIAS_N = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];
const TIPO_CTA: [string, string][] = [["corriente", "Cuenta corriente"], ["vista", "Cuenta vista"], ["ahorro", "Cuenta de ahorro"], ["rut", "Cuenta RUT"]];
const DOC: Record<string, string> = { factura: "Factura", boleta: "Boleta", nota_entrega: "Nota de entrega" };
const EMPTY: Omit<Proveedor, "id" | "_count"> = { nombre: "", rut: null, razonSocial: null, telefono: null, correo: null, direccion: null, web: null, ctaNombre: null, ctaRut: null, ctaBanco: null, ctaTipo: null, ctaNumero: null, contactoNombre: null, contactoTelefono: null, contactoCorreo: null, diasEntrega: [], horaLimite: null };

export function entregaTxt(d?: number[] | null, h?: string | null) {
  if (!d || !d.length) return "";
  const s = [...d].sort((a, b) => a - b);
  let t: string;
  if (s.length === 7) t = "Entrega todos los días";
  else if (s.length === 6 && !s.includes(6)) t = "Entrega de lunes a sábado";
  else if (s.length === 5 && s.every((x) => x < 5)) t = "Entrega de lunes a viernes";
  else t = "Entrega " + s.map((x) => DIAS_N[x]).join(s.length === 2 ? " y " : ", ");
  return h ? `${t} · pide antes de las ${h}` : t;
}

function useUrlParam(key: string): [string | null, (v: string | null) => void] {
  const [v, setV] = useState<string | null>(null);
  useEffect(() => { setV(new URLSearchParams(window.location.search).get(key)); }, [key]);
  const set = useCallback((n: string | null) => {
    const u = new URL(window.location.href);
    if (n) u.searchParams.set(key, n); else u.searchParams.delete(key);
    window.history.replaceState(null, "", u.pathname + u.search);
    setV(n);
  }, [key]);
  return [v, set];
}

export default function ProveedoresV2() {
  const session = useSessionContext();
  const restaurantId = session?.selectedRestaurantId;
  const [list, setList] = useState<Proveedor[] | null>(null);
  const [compras, setCompras] = useState<Compra[]>([]);
  const [sel, setSel] = useUrlParam("proveedor");
  const [form, setForm] = useState<typeof EMPTY>(EMPTY);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");
  const [toast, setToast] = useState<string | null>(null);
  const say = (t: string) => { setToast(t); setTimeout(() => setToast(null), 2600); };

  const load = useCallback(async () => {
    if (!restaurantId) return;
    const [p, c] = await Promise.all([
      fetch(`/api/panel/bodega/proveedores?restaurantId=${restaurantId}`).then((r) => r.json()).catch(() => ({})),
      fetch(`/api/panel/bodega/compras?restaurantId=${restaurantId}`).then((r) => r.json()).catch(() => ({})),
    ]);
    setList(p.proveedores || []);
    setCompras(c.compras || []);
  }, [restaurantId]);
  useEffect(() => { load(); }, [load]);

  const now = new Date();
  const stats = useMemo(() => {
    const m: Record<string, { debe: number; mes: number; n: number; ult: Compra[] }> = {};
    for (const c of compras) {
      if (!c.proveedorId) continue;
      const s = (m[c.proveedorId] ||= { debe: 0, mes: 0, n: 0, ult: [] });
      const t = c.totalDeclarado || 0;
      s.n++; if (s.ult.length < 4) s.ult.push(c);
      if (c.estadoPago !== "pagada") s.debe += t;
      const f = new Date(c.fecha);
      if (f.getFullYear() === now.getFullYear() && f.getMonth() === now.getMonth()) s.mes += t;
    }
    return m;
  }, [compras]); // eslint-disable-line react-hooks/exhaustive-deps
  const mesNombre = now.toLocaleDateString("es-CL", { month: "long" });

  const current = sel === "nuevo" ? null : list?.find((p) => slugify(p.nombre) === sel) || null;
  useEffect(() => {
    if (sel === "nuevo") setForm(EMPTY);
    else if (current) { const { id: _i, _count: _c, ...rest } = current; setForm({ ...EMPTY, ...rest, diasEntrega: current.diasEntrega || [] }); }
    setErr("");
  }, [sel, current?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (k: keyof typeof EMPTY, v: any) => setForm((f) => ({ ...f, [k]: v }));
  const save = async () => {
    if (!form.nombre.trim()) { setErr("El nombre es obligatorio."); return; }
    setSaving(true); setErr("");
    const body = JSON.stringify({ restaurantId, ...form });
    const r = sel === "nuevo"
      ? await fetch("/api/panel/bodega/proveedores", { method: "POST", headers: { "Content-Type": "application/json" }, body })
      : await fetch(`/api/panel/bodega/proveedores/${current!.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body });
    const d = await r.json().catch(() => ({}));
    setSaving(false);
    if (!r.ok) { setErr(d.error || "No se pudo guardar."); return; }
    say(sel === "nuevo" ? "Proveedor creado" : "Proveedor guardado");
    setSel(null); load();
  };
  const archive = async () => {
    if (!current) return;
    if (!confirm(`¿Archivar a ${current.nombre}? Sus compras se mantienen.`)) return;
    const r = await fetch(`/api/panel/bodega/proveedores/${current.id}?restaurantId=${restaurantId}`, { method: "DELETE" });
    if (r.ok) { say("Proveedor archivado. Sus compras se mantienen"); setSel(null); load(); } else say("No se pudo archivar");
  };

  const st = current ? stats[current.id] : undefined;
  const open = sel === "nuevo" || !!current;

  return (
    <div className="q">
      <V2Styles />
      <PageHead title="Proveedores" lead="Quiénes te venden. Sus datos se usan para enviarles pedidos y pagarles."
        actions={<Btn kind="pri" onClick={() => setSel("nuevo")}><Plus />Nuevo proveedor</Btn>} />

      {list === null ? <CargaQC enPagina /> : !list.length ? (
        <div className="q-box"><Empty title="Aún no tienes proveedores" text="Agrégalos para enviarles pedidos y saber cuánto les debes." action={<Btn kind="pri" onClick={() => setSel("nuevo")}><Plus />Nuevo proveedor</Btn>} /></div>
      ) : (
        <div className="q-box">
          {list.map((p) => {
            const s = stats[p.id];
            const sub = [p.telefono ? "WhatsApp " + p.telefono : "", entregaTxt(p.diasEntrega, p.horaLimite)].filter(Boolean).join(" · ") || (p.correo || "Sin datos de contacto");
            return (
              <Row key={p.id} onClick={() => setSel(slugify(p.nombre))} lead={<Av text={initials(p.nombre)} />} title={p.nombre} sub={sub}
                right={s?.debe ? <><b className="q-warn">{fmt(s.debe)}</b><small>por pagar</small></> : <><b>{fmt(s?.mes || 0)}</b><small>en {mesNombre}</small></>} />
            );
          })}
        </div>
      )}
      <p className="q-note">Las compras de cada proveedor están en <a className="q-link" href="/panel/bodega/compras">Compras</a>. Lo que le pides a cada uno se define en <a className="q-link" href="/panel/bodega/por-comprar">Por comprar</a>.</p>

      <Panel open={open} onClose={() => setSel(null)} title={sel === "nuevo" ? "Nuevo proveedor" : current?.nombre}
        lead={current ? <Av text={initials(current.nombre)} /> : undefined}
        footer={<>
          {current && <Btn kind="danger" style={{ marginRight: "auto" }} onClick={archive}>Archivar</Btn>}
          <Btn onClick={() => setSel(null)}>Cancelar</Btn>
          <Btn kind="pri" disabled={saving} onClick={save}>{saving ? "Guardando…" : sel === "nuevo" ? "Crear proveedor" : "Guardar"}</Btn>
        </>}>
        {current && <div className="q-sec"><Stats items={[
          { label: `En ${mesNombre}`, value: fmt(st?.mes || 0) },
          { label: "Por pagar", value: fmt(st?.debe || 0), tone: st?.debe ? "warn" : undefined },
          { label: "Compras", value: current._count.compras },
        ]} /></div>}
        {err && <div className="q-err">{err}</div>}
        <div className="q-sec"><h4>Datos</h4>
          <Field label="Nombre"><input value={form.nombre} onChange={(e) => set("nombre", e.target.value)} placeholder="Ej: Distribuidora Sur" /></Field>
          <div className="q-g2">
            <Field label="Razón social" opt><input value={form.razonSocial || ""} onChange={(e) => set("razonSocial", e.target.value)} /></Field>
            <Field label="RUT" opt><input value={form.rut || ""} onChange={(e) => set("rut", e.target.value)} placeholder="76.123.456-7" /></Field>
          </div>
          <div className="q-g2">
            <Field label="WhatsApp"><input value={form.telefono || ""} onChange={(e) => set("telefono", e.target.value)} placeholder="+56 9 …" inputMode="tel" /></Field>
            <Field label="Correo"><input value={form.correo || ""} onChange={(e) => set("correo", e.target.value)} placeholder="pedidos@…" inputMode="email" /></Field>
          </div>
          <Field label="Dirección" opt><input value={form.direccion || ""} onChange={(e) => set("direccion", e.target.value)} placeholder="Calle, comuna" /></Field>
        </div>
        <div className="q-sec"><h4>Persona de contacto</h4>
          <Field label="Nombre" opt><input value={form.contactoNombre || ""} onChange={(e) => set("contactoNombre", e.target.value)} placeholder="Ej: Juan Pérez (vendedor)" /></Field>
          <div className="q-g2">
            <Field label="Teléfono" opt><input value={form.contactoTelefono || ""} onChange={(e) => set("contactoTelefono", e.target.value)} placeholder="+56 9 …" inputMode="tel" /></Field>
            <Field label="Correo" opt><input value={form.contactoCorreo || ""} onChange={(e) => set("contactoCorreo", e.target.value)} placeholder="nombre@…" inputMode="email" /></Field>
          </div>
          <small className="q-hint">El vendedor o dueño con quien tratas. Distinto del WhatsApp/correo de pedidos de arriba.</small>
        </div>
        <div className="q-sec"><h4>¿Cuándo entrega?</h4>
          <div className="q-dias">{DIAS.map((d, i) => {
            const on = (form.diasEntrega || []).includes(i);
            return <button key={i} type="button" className={on ? "on" : ""} aria-pressed={on} aria-label={DIAS_N[i]}
              onClick={() => set("diasEntrega", on ? (form.diasEntrega || []).filter((x) => x !== i) : [...(form.diasEntrega || []), i])}>{d}</button>;
          })}</div>
          <div className="q-g2" style={{ marginTop: 12 }}>
            <Field label="Pedir antes de las" opt><input value={form.horaLimite || ""} onChange={(e) => set("horaLimite", e.target.value)} placeholder="18:00" /></Field><div />
          </div>
          <small className="q-hint">Se muestra en Por comprar y sirve para elegir «para cuándo» al enviar el pedido.</small>
        </div>
        <div className="q-sec"><h4>Cuenta para pagarle</h4>
          <div className="q-g2">
            <Field label="Titular"><input value={form.ctaNombre || ""} onChange={(e) => set("ctaNombre", e.target.value)} /></Field>
            <Field label="RUT del titular"><input value={form.ctaRut || ""} onChange={(e) => set("ctaRut", e.target.value)} /></Field>
          </div>
          <div className="q-g2">
            <Field label="Banco"><input value={form.ctaBanco || ""} onChange={(e) => set("ctaBanco", e.target.value)} placeholder="Ej: Banco Estado" /></Field>
            <Field label="Tipo de cuenta"><select value={form.ctaTipo || ""} onChange={(e) => set("ctaTipo", e.target.value || null)}><option value="">Elegir</option>{TIPO_CTA.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
          </div>
          <Field label="N° de cuenta" hint="Aparece en cada compra por pagar, con «Copiar datos»."><input value={form.ctaNumero || ""} onChange={(e) => set("ctaNumero", e.target.value)} /></Field>
        </div>
        {current && <div className="q-sec"><h4>Últimas compras</h4>
          {st?.ult.length ? st.ult.map((c) => (
            <a key={c.id} className="q-pvc" href={`/panel/bodega/compras/${c.id}`}>
              <span><b>{DOC[c.documentoTipo || ""] || "Compra"}{c.documentoFolio ? " " + c.documentoFolio : ""}</b><small>{new Date(c.fecha).toLocaleDateString("es-CL", { day: "numeric", month: "short" })}</small></span>
              <Pill tone={c.estadoPago === "pagada" ? "ok" : "warn"}>{c.estadoPago === "pagada" ? "Pagada" : "Por pagar"}</Pill>
              <b>{fmt(c.totalDeclarado || 0)}</b>
            </a>
          )) : <p className="q-note" style={{ margin: 0 }}>Aún no hay compras de este proveedor.</p>}
        </div>}
      </Panel>
      <Toast text={toast} />
      <style>{`
        .q-dias{display:flex;gap:6px;flex-wrap:wrap}
        .q-dias button{width:40px;height:40px;border-radius:10px;box-shadow:inset 0 0 0 1px var(--pline);background:#fff;font-weight:700;color:var(--ink2)}
        .q-dias button.on{background:var(--amber);box-shadow:none;color:#fff}
        .q-pvc{display:flex;align-items:center;gap:10px;padding:10px 0;border-top:1px solid #F3F1EC;color:inherit;text-decoration:none}
        .q-pvc>span:first-child{flex:1;display:flex;flex-direction:column}.q-pvc small{font-size:12px;color:var(--ink3)}
        .q-pvc>b{font-variant-numeric:tabular-nums}
      `}</style>
    </div>
  );
}
