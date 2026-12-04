"use client";
// Inventario › Mermas (diseño nuevo, 004 «Inventario v61»). Pantalla nueva.
// Lee /api/panel/bodega/mermas (retiros con motivo "merma", también los hechos desde Stock).
// «Un plato» (descuenta la receta) queda para cuando exista Recetas (004 · v54).
import { useCallback, useEffect, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { useSessionContext } from "@/lib/admin/SessionContext";
import { Box, Btn, Empty, Field, PageHead, Panel, Pill, Stats, Toast, V2Styles, fmt, qty } from "@/components/v2/ui";
import { MERMA_MOTIVOS, mermaLabel } from "@/lib/bodega/mermas";
import { UNIDAD_LABEL } from "@/lib/bodega/labels";

import CargaQC from "@/components/v2/CargaQC";
type Merma = { id: string; fecha: string; cantidad: number; costoTotal: number | null; nota: string | null; mermaMotivo: string | null; registradoPor: string | null; insumo: { id: string; nombre: string; unidadBase: string } };
type Insumo = { id: string; nombre: string; unidadBase: string; precioConIva: number | null; ultimoPrecio: number | null };
const u = (x: string) => UNIDAD_LABEL[x] || x.toLowerCase();

function dia(s: string) {
  const f = new Date(s), hoy = new Date(), ayer = new Date(Date.now() - 864e5);
  const same = (a: Date, b: Date) => a.toDateString() === b.toDateString();
  const t = f.toLocaleDateString("es-CL", { weekday: "long", day: "numeric", month: "long" });
  return same(f, hoy) ? `Hoy · ${t}` : same(f, ayer) ? `Ayer · ${t}` : t[0].toUpperCase() + t.slice(1);
}

export default function MermasV2() {
  const session = useSessionContext();
  const restaurantId = session?.selectedRestaurantId;
  const [data, setData] = useState<{ mermas: Merma[]; compradoMes: number } | null>(null);
  const [insumos, setInsumos] = useState<Insumo[]>([]);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ insumoId: "", cantidad: "", motivo: "SE_ECHO_A_PERDER", nota: "" });
  const [err, setErr] = useState("");
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const load = useCallback(() => {
    if (!restaurantId) return;
    fetch(`/api/panel/bodega/mermas?restaurantId=${restaurantId}`).then((r) => r.json()).then((d) => setData({ mermas: d.mermas || [], compradoMes: d.compradoMes || 0 })).catch(() => setData({ mermas: [], compradoMes: 0 }));
    fetch(`/api/panel/bodega/insumos?restaurantId=${restaurantId}`).then((r) => r.json()).then((d) => setInsumos(d.insumos || [])).catch(() => {});
  }, [restaurantId]);
  useEffect(() => { load(); }, [load]);
  // Dirección propia del panel: ?nueva=1
  useEffect(() => { if (new URLSearchParams(window.location.search).get("nueva")) setOpen(true); }, []);
  const setPanel = (v: boolean) => {
    const url = new URL(window.location.href);
    if (v) url.searchParams.set("nueva", "1"); else url.searchParams.delete("nueva");
    window.history.replaceState(null, "", url.pathname + url.search);
    setOpen(v); setErr("");
    if (v) setF({ insumoId: "", cantidad: "", motivo: "SE_ECHO_A_PERDER", nota: "" });
  };

  const ms = data?.mermas || [];
  const total = ms.reduce((s, m) => s + (m.costoTotal || 0), 0);
  const porMotivo = useMemo(() => {
    const g: Record<string, number> = {};
    ms.forEach((m) => { const k = m.mermaMotivo || "SIN"; g[k] = (g[k] || 0) + (m.costoTotal || 0); });
    return Object.entries(g).sort((a, b) => b[1] - a[1]);
  }, [ms]);
  const top = useMemo(() => {
    const g: Record<string, number> = {};
    ms.forEach((m) => { g[m.insumo.nombre] = (g[m.insumo.nombre] || 0) + (m.costoTotal || 0); });
    return Object.entries(g).sort((a, b) => b[1] - a[1])[0];
  }, [ms]);
  const dias = useMemo(() => {
    const g: [string, Merma[]][] = [];
    ms.forEach((m) => { const k = new Date(m.fecha).toDateString(); const last = g[g.length - 1]; if (last && last[0] === k) last[1].push(m); else g.push([k, [m]]); });
    return g;
  }, [ms]);
  const mes = new Date().toLocaleDateString("es-CL", { month: "long" });

  const sel = insumos.find((i) => i.id === f.insumoId);
  const cant = Number(f.cantidad.replace(",", "."));
  const precioU = sel ? (sel.precioConIva ?? (sel.ultimoPrecio != null ? sel.ultimoPrecio * 1.19 : 0)) : 0;
  const estimado = sel && Number.isFinite(cant) && cant > 0 ? precioU * cant : null;

  const guardar = async () => {
    setSaving(true); setErr("");
    const r = await fetch("/api/panel/bodega/mermas", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ restaurantId, insumoId: f.insumoId, cantidad: cant, mermaMotivo: f.motivo, nota: f.nota }) });
    const d = await r.json().catch(() => ({}));
    setSaving(false);
    if (!r.ok) { setErr(d.error || "No se pudo registrar"); return; }
    setPanel(false); load(); setToast("Merma registrada. Se descontó del stock"); setTimeout(() => setToast(null), 2600);
  };

  return (
    <div className="q">
      <V2Styles />
      <PageHead title="Mermas" lead="Lo que se pierde: vencido, se cayó, mal preparado. Saber cuánto y por qué ayuda a perder menos."
        actions={<Btn kind="pri" onClick={() => setPanel(true)}><Plus />Registrar merma</Btn>} />
      {data === null ? <CargaQC enPagina /> : !ms.length ? (
        <Box><Empty title={`Sin mermas en ${mes}`} text="Cuando algo se pierda, regístralo aquí o desde Stock con «Retiro o merma»." action={<Btn kind="pri" onClick={() => setPanel(true)}><Plus />Registrar merma</Btn>} /></Box>
      ) : (<>
        <Stats items={[
          { label: `Perdiste en ${mes}`, value: fmt(total), tone: "dn" },
          { label: "De lo que compraste", value: data.compradoMes ? `${((total / data.compradoMes) * 100).toFixed(1).replace(".", ",")}%` : "—" },
          { label: "Lo que más se pierde", value: top?.[0] || "—", sub: top ? fmt(top[1]) : undefined },
        ]} />
        <Box title="Por qué se pierde" className="q-mmot">
          {porMotivo.map(([k, v]) => (
            <div key={k} className="q-mmr"><span>{k === "SIN" ? "Sin motivo" : mermaLabel(k)}</span><span className="q-mmb"><i style={{ width: `${(v / (porMotivo[0][1] || 1)) * 100}%` }} /></span><b>{fmt(v)}</b></div>
          ))}
        </Box>
        {dias.map(([k, list]) => (
          <div key={k}>
            <div className="q-rgh">{dia(list[0].fecha)}</div>
            <Box>{list.map((m) => (
              <div key={m.id} className="q-mrow">
                <span className="q-row-t"><b>{m.insumo.nombre}</b><small>{qty(m.cantidad)} {u(m.insumo.unidadBase)}{m.registradoPor ? ` · ${m.registradoPor}` : ""}{m.nota ? ` · «${m.nota}»` : ""}</small></span>
                <Pill>{m.mermaMotivo ? mermaLabel(m.mermaMotivo) : "Sin motivo"}</Pill>
                <b className="q-mv">{fmt(m.costoTotal || 0)}</b>
              </div>
            ))}</Box>
          </div>
        ))}
      </>)}
      <p className="q-note">Las mermas bajan el stock y cuentan en el consumo de «Alcanza para». También se registran desde Stock con «Retiro o merma».</p>

      <Panel open={open} onClose={() => setPanel(false)} title="Registrar merma"
        footer={<><Btn onClick={() => setPanel(false)}>Cancelar</Btn><Btn kind="pri" disabled={saving || !f.insumoId || !(cant > 0)} onClick={guardar}>{saving ? "Registrando…" : "Registrar merma"}</Btn></>}>
        {err && <div className="q-err" style={{ marginTop: 16 }}>{err}</div>}
        <div className="q-sec"><h4>¿Qué se perdió?</h4>
          <Field label="Insumo"><select value={f.insumoId} onChange={(e) => setF({ ...f, insumoId: e.target.value })}><option value="">Elegir insumo</option>{insumos.map((i) => <option key={i.id} value={i.id}>{i.nombre}</option>)}</select></Field>
          <div className="q-g2">
            <Field label="Cantidad"><div className="q-cin"><input inputMode="decimal" value={f.cantidad} onChange={(e) => setF({ ...f, cantidad: e.target.value })} placeholder="0" /><em>{sel ? u(sel.unidadBase) : ""}</em></div></Field>
            <Field label="Se pierde aprox."><div className="q-mval">{estimado != null ? fmt(estimado) : "—"}</div></Field>
          </div>
        </div>
        <div className="q-sec"><h4>Motivo</h4>
          <div className="q-tgs">{MERMA_MOTIVOS.map(([k, l]) => <button key={k} type="button" className={f.motivo === k ? "on" : ""} onClick={() => setF({ ...f, motivo: k })}>{l}</button>)}</div>
          <Field label="Nota" opt><input value={f.nota} onChange={(e) => setF({ ...f, nota: e.target.value })} placeholder="Ej: se quemó la quinoa" /></Field>
        </div>
      </Panel>
      <Toast text={toast} />
      <style>{`
        .q-rgh{font-size:13px;font-weight:700;color:var(--ink2);margin:16px 2px 8px}
        .q-mmot{padding-bottom:10px}
        .q-mmr{display:grid;grid-template-columns:170px 1fr 90px;align-items:center;gap:12px;padding:6px 18px;font-size:13.5px}
        .q-mmb{height:10px;background:#F3F1EC;border-radius:9px;overflow:hidden}.q-mmb i{display:block;height:100%;background:#FEAC01;border-radius:0 4px 4px 0}
        .q-mmr b{text-align:right;font-variant-numeric:tabular-nums}
        .q-mrow{display:flex;align-items:center;gap:12px;padding:12px 16px;border-top:1px solid #F3F1EC}.q-box>.q-mrow:first-child{border-top:0}
        .q-mv{width:90px;text-align:right;font-variant-numeric:tabular-nums;flex:none}
        .q-tgs{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:14px}
        .q-tgs button{padding:7px 12px;border-radius:999px;box-shadow:inset 0 0 0 1px var(--pline);font-weight:600;font-size:13px;color:var(--ink2)}
        .q-tgs button.on{background:var(--amber-tint);box-shadow:inset 0 0 0 1px #FBD786;color:#8A5A00}
        .q-cin{display:flex;align-items:center;gap:6px}.q-cin em{font-style:normal;font-size:12.5px;color:var(--ink3);min-width:20px}
        .q-mval{padding:10px 12px;border-radius:10px;background:#FAF9F7;border:1px solid #F3F1EC;font-weight:700;font-variant-numeric:tabular-nums}
        @media(max-width:700px){.q-mmr{grid-template-columns:105px 1fr 70px;padding:6px 14px;font-size:12.5px}
          .q-mrow{display:grid;grid-template-columns:1fr auto;row-gap:6px}.q-mrow .q-pill{grid-row:2;justify-self:start}.q-mrow .q-mv{grid-row:1/3;grid-column:2;width:auto}}
      `}</style>
    </div>
  );
}
