"use client";
// Inventario › Por comprar (diseño nuevo, 004 «Inventario v60: Por comprar y Compras»).
// APIs existentes: /api/panel/bodega/familias (GET/PUT), /insumos (precio y nombres) y /proveedores (WhatsApp, correo, entrega).
// Direcciones: ?pestana=familias · ?familia=<slug> (panel) · ?enviar=<proveedor> (ventana de envío).
// El pedido se abre en WhatsApp (wa.me) o en el correo (mailto) con el texto armado; no se envía solo.
// «Pedido enviado» (dic 2026): al abrir WhatsApp o el correo se guarda una orden de compra (/api/panel/bodega/ordenes)
// que queda «por recibir» en Compras; «Recibir» arma la compra con sus líneas y «Pedir de nuevo» la anula.
import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Mail, MessageCircle, X } from "lucide-react";
import { useSessionContext } from "@/lib/admin/SessionContext";
import { Av, Box, Btn, Empty, Field, PageHead, Panel, Pill, Row, Seg, Toast, V2Styles, fmt, initials, qty, slugify } from "@/components/v2/ui";
import { entregaTxt } from "@/components/v2/inventario/Proveedores";
import { UNIDAD_LABEL } from "@/lib/bodega/labels";

import CargaQC from "@/components/v2/CargaQC";
type Cfg = { stockMinimo: number; cantidadSolicitar: number; proveedorId: string | null; proveedorNombre: string | null };
type Familia = { familia: string; sumStock: number; insumos: number; unidad: string; config: Cfg | null };
type Prov = { id: string; nombre: string; telefono: string | null; correo: string | null; diasEntrega?: number[] | null; horaLimite?: string | null };
type Insumo = { id: string; nombre: string; familia: string | null; stockActual: number; unidadBase: string; precioConIva: number | null; ultimoPrecio: number | null };
type Canal = "ws" | "em";

const u = (x: string) => UNIDAD_LABEL[x] || x.toLowerCase();
const DIA_MS = 864e5;
const isLow = (f: Familia) => !!f.config && f.sumStock <= f.config.stockMinimo;
const waNum = (t: string) => { let d = t.replace(/\D/g, ""); if (d.length === 9 && d.startsWith("9")) d = "56" + d; return d; };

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

export default function PorComprarV2() {
  const session = useSessionContext();
  const restaurantId = session?.selectedRestaurantId;
  const local = session?.restaurants.find((r) => r.id === restaurantId)?.name || "";
  const [sp, setSp] = useParams();
  const pestana = sp.get("pestana") === "familias" ? "familias" : "pedir";
  const famSel = sp.get("familia");
  const enviar = sp.get("enviar");

  const [fams, setFams] = useState<Familia[] | null>(null);
  const [provs, setProvs] = useState<Prov[]>([]);
  const [insumos, setInsumos] = useState<Insumo[]>([]);
  const [qs, setQs] = useState<Record<string, number>>({});
  const [txt, setTxt] = useState<Record<string, string>>({});
  const [off, setOff] = useState<Record<string, boolean>>({});
  const [ordenes, setOrdenes] = useState<{ id: string; proveedorId: string | null; createdAt: string }[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const say = (t: string) => { setToast(t); setTimeout(() => setToast(null), 2800); };

  const load = useCallback(() => {
    if (!restaurantId) return;
    fetch(`/api/panel/bodega/familias?restaurantId=${restaurantId}`).then((r) => r.json()).then((d) => setFams(d.familias || [])).catch(() => setFams([]));
    fetch(`/api/panel/bodega/proveedores?restaurantId=${restaurantId}`).then((r) => r.json()).then((d) => setProvs(d.proveedores || [])).catch(() => {});
    fetch(`/api/panel/bodega/insumos?restaurantId=${restaurantId}`).then((r) => r.json()).then((d) => setInsumos(d.insumos || [])).catch(() => {});
    cargarOrdenes();
  }, [restaurantId]); // eslint-disable-line react-hooks/exhaustive-deps
  function cargarOrdenes() {
    if (!restaurantId) return;
    fetch(`/api/panel/bodega/ordenes?restaurantId=${restaurantId}&estado=enviada`).then((r) => r.json()).then((d) => setOrdenes(d.ordenes || [])).catch(() => {});
  }
  useEffect(() => { load(); }, [load]);
  // Pedido enviado = orden de compra «por recibir» de ese proveedor (la más reciente).
  const ordenDe = useMemo(() => { const m = new Map<string, { id: string; createdAt: string }>(); ordenes.forEach((o) => { if (o.proveedorId && !m.has(o.proveedorId)) m.set(o.proveedorId, o); }); return m; }, [ordenes]);
  const sent = useMemo(() => Object.fromEntries([...ordenDe].map(([k, o]) => [k, new Date(o.createdAt).getTime()])) as Record<string, number>, [ordenDe]);
  const marcarEnviado = async (pid: string, G: Familia[], canal: Canal, paraFecha: string | null) => {
    const items = G.filter((f) => !off[f.familia]).map((f) => {
      const ins = insDe.get(f.familia) || [];
      return { n: f.familia, q: qOf(f), un: u(f.unidad), insumoId: ins.length === 1 ? ins[0].id : null };
    });
    setOrdenes((o) => [{ id: "tmp", proveedorId: pid, createdAt: new Date().toISOString() }, ...o]);
    await fetch("/api/panel/bodega/ordenes", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ restaurantId, proveedorId: pid, proveedorNombre: provMap.get(pid)?.nombre || "", items, canal, paraFecha }) }).catch(() => null);
    cargarOrdenes();
  };
  const olvidarEnviado = async (pid: string) => {
    const o = ordenDe.get(pid);
    setOrdenes((x) => x.filter((y) => y.proveedorId !== pid));
    if (o && o.id !== "tmp") await fetch("/api/panel/bodega/ordenes", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId, id: o.id, estado: "anulada" }) }).catch(() => null);
    cargarOrdenes();
  };

  const provMap = useMemo(() => new Map(provs.map((p) => [p.id, p])), [provs]);
  const insDe = useMemo(() => {
    const m = new Map<string, Insumo[]>();
    insumos.forEach((i) => { if (i.familia) { const k = i.familia.trim(); (m.get(k) || m.set(k, []).get(k)!).push(i); } });
    return m;
  }, [insumos]);
  // Precio aprox. por unidad de la familia: promedio del precio con IVA de sus insumos.
  const precioFam = (fam: string) => {
    const ps = (insDe.get(fam) || []).map((i) => i.precioConIva ?? (i.ultimoPrecio != null ? i.ultimoPrecio * 1.19 : null)).filter((x): x is number => x != null);
    return ps.length ? ps.reduce((a, b) => a + b, 0) / ps.length : 0;
  };
  const sinFamilia = insumos.filter((i) => !i.familia);

  const all = fams || [];
  const low = all.filter(isLow);
  const qOf = (f: Familia) => qs[f.familia] ?? f.config!.cantidadSolicitar;
  const grupos = useMemo(() => {
    const g = new Map<string, Familia[]>();
    low.forEach((f) => { const k = f.config!.proveedorId || "__"; (g.get(k) || g.set(k, []).get(k)!).push(f); });
    return [...g.entries()].sort(([a], [b]) => Number(a === "__") - Number(b === "__") || Number(!!sent[a]) - Number(!!sent[b])
      || (provMap.get(a)?.nombre || "").localeCompare(provMap.get(b)?.nombre || ""));
  }, [low, sent, provMap]); // eslint-disable-line react-hooks/exhaustive-deps
  const totalDe = (G: Familia[]) => G.filter((f) => !off[f.familia]).reduce((s, f) => s + qOf(f) * precioFam(f.familia), 0);
  const porEnviar = grupos.filter(([k]) => k !== "__" && !sent[k]);
  const apx = porEnviar.reduce((s, [, G]) => s + totalDe(G), 0);

  const famCur = famSel ? all.find((f) => slugify(f.familia) === famSel) || null : null;
  const envCur = enviar ? grupos.find(([k]) => k !== "__" && slugify(provMap.get(k)?.nombre || k) === enviar) || null : null;

  const linea = (f: Familia, sinProv: boolean) => {
    const q = qOf(f), x = off[f.familia], un = u(f.unidad);
    const nombres = (insDe.get(f.familia) || []).map((i) => i.nombre);
    return (
      <div key={f.familia} className={`q-cpli${x ? " off" : ""}${sinProv ? " np" : ""}`}>
        {!sinProv && <button type="button" className={`q-cpck${x ? "" : " on"}`} aria-pressed={!x} aria-label={`Incluir ${f.familia}`} onClick={() => setOff({ ...off, [f.familia]: !x })}><Check /></button>}
        <span className="q-row-t"><b>{f.familia}</b>
          <small>Quedan <em className="q-dn">{qty(f.sumStock)} {un}</em> · mín. {qty(f.config!.stockMinimo)}{nombres.length > 1 ? ` · ${nombres.join(" + ")}` : ""}</small></span>
        {sinProv ? <Btn onClick={() => setSp({ familia: slugify(f.familia) })}>Asignar proveedor</Btn> : (<>
          <span className="q-cpstp">
            <button type="button" aria-label="Menos" onClick={() => { setTxt({}); setQs({ ...qs, [f.familia]: Math.max(0, q - 1) }); }}>−</button>
            <span><input inputMode="decimal" aria-label={`Cantidad de ${f.familia}`} value={txt[f.familia] ?? qty(q)} onBlur={() => setTxt({ ...txt, [f.familia]: undefined as any })}
              onChange={(e) => { const v = e.target.value; setTxt({ ...txt, [f.familia]: v }); const n = Number(v.replace(/\./g, "").replace(",", ".")); if (v.trim() && Number.isFinite(n) && n >= 0) setQs({ ...qs, [f.familia]: n }); }} /><small>{un}</small></span>
            <button type="button" aria-label="Más" onClick={() => { setTxt({}); setQs({ ...qs, [f.familia]: q + 1 }); }}>+</button>
          </span>
          <span className="q-cplp">{precioFam(f.familia) ? fmt(q * precioFam(f.familia)) : "—"}</span>
        </>)}
      </div>
    );
  };

  return (
    <div className="q">
      <V2Styles />
      <PageHead title="Por comprar" lead="Lo que llegó a su mínimo, por proveedor. Revisa cuánto pedir y envía el pedido." />
      <div className="q-cptabs"><Seg value={pestana} onChange={(v) => setSp({ pestana: v === "familias" ? "familias" : null })}
        options={[["pedir", `Por pedir · ${low.length}`], ["familias", `Familias · ${all.length}`]]} /></div>

      {sinFamilia.length > 0 && (
        <a className="q-cpsf" href="/panel/bodega/por-comprar/sin-familia">
          <span><b>{sinFamilia.length} {sinFamilia.length === 1 ? "insumo sin familia no aparece" : "insumos sin familia no aparecen"} aquí:</b> {sinFamilia.slice(0, 4).map((i) => i.nombre).join(", ")}{sinFamilia.length > 4 ? ` y ${sinFamilia.length - 4} más` : ""}.</span>
          <span className="q-link">Asignar familia →</span>
        </a>
      )}

      {fams === null ? <CargaQC enPagina /> : pestana === "familias" ? (<>
        <p className="q-cpfh">Agrupa insumos que se compran juntos o se reemplazan entre sí (por ejemplo, dos marcas de tofu). El mínimo es de la familia completa. Para crear, renombrar o eliminar familias, ve a <a className="q-link" href="/panel/bodega/familias">Familias</a>.</p>
        {!all.length ? <Box><Empty title="Aún no hay familias" text="Asigna una familia a tus insumos (en Stock) para configurar cuándo pedirlos." /></Box> : (
          <Box className="q-cpfam">{all.map((f) => {
            const un = u(f.unidad);
            return (
              <Row key={f.familia} onClick={() => setSp({ familia: slugify(f.familia) })}
                title={<>{f.familia}{isLow(f) && <> <Pill tone="dn">Bajo el mínimo</Pill></>}</>}
                sub={<>{[`${f.insumos} ${f.insumos === 1 ? "insumo" : "insumos"}`, `hay ${qty(f.sumStock)} ${un}`, f.config ? `mín. ${qty(f.config.stockMinimo)} · pide ${qty(f.config.cantidadSolicitar)} ${un}` : "sin mínimo"].join(" · ")}<span className="q-only-m">{f.config?.proveedorNombre ? ` · ${f.config.proveedorNombre}` : <> · <span className="q-warn">{f.config ? "Sin proveedor" : "Configurar"}</span></>}</span></>}
                right={f.config?.proveedorNombre ? <small className="q-cpfp">{f.config.proveedorNombre}</small> : <small className="q-warn">{f.config ? "Sin proveedor" : "Configurar"}</small>} />
            );
          })}</Box>
        )}
      </>) : !low.length ? (
        <Box><Empty title="Nada por comprar" text={all.some((f) => f.config) ? "Todas tus familias están sobre su mínimo." : "Aún no configuras el mínimo de ninguna familia."}
          action={!all.some((f) => f.config) && all.length ? <Btn onClick={() => setSp({ pestana: "familias" })}>Configurar familias</Btn> : undefined} /></Box>
      ) : (<>
        <p className="q-cpsum"><b>{low.length} {low.length === 1 ? "cosa" : "cosas"}</b> para {grupos.length} {grupos.length === 1 ? "proveedor" : "proveedores"}{apx ? <> · por enviar aprox. <b>{fmt(apx)}</b></> : null}</p>
        {grupos.map(([k, G]) => {
          if (k === "__") return (
            <div key={k} className="q-box q-cpc nop">
              <div className="q-cpch"><Av text="?" /><span className="q-row-t"><b>Sin proveedor asignado</b><small>Asígnale uno para poder enviar el pedido.</small></span></div>
              {G.map((f) => linea(f, true))}
            </div>
          );
          const P = provMap.get(k), nombre = P?.nombre || G[0].config!.proveedorNombre || "Proveedor";
          const canal = P?.telefono ? "ws" : P?.correo ? "em" : null;
          if (sent[k]) {
            const dias = Math.floor((Date.now() - sent[k]) / DIA_MS);
            return (
              <div key={k} className="q-box q-cpc sent">
                <div className="q-cpch"><Av text={initials(nombre)} /><span className="q-row-t"><b>{nombre}</b><small>{G.map((f) => f.familia).join(", ")}</small></span>
                  <span className="q-cpsent"><Check />Pedido enviado {dias === 0 ? "hoy" : dias === 1 ? "ayer" : `hace ${dias} días`}</span>
                  <span className="q-cpsa"><Btn kind="link" onClick={() => olvidarEnviado(k)}>Pedir de nuevo</Btn><Btn onClick={() => (window.location.href = `/panel/bodega/compras/nueva?proveedor=${k}${ordenDe.get(k) && ordenDe.get(k)!.id !== "tmp" ? `&orden=${ordenDe.get(k)!.id}` : ""}`)}>Recibir →</Btn></span></div>
              </div>
            );
          }
          return (
            <div key={k} className="q-box q-cpc">
              <div className="q-cpch"><Av text={initials(nombre)} />
                <span className="q-row-t"><b>{nombre}</b><small>{entregaTxt(P?.diasEntrega, P?.horaLimite) || (canal ? "Sin días de entrega" : "Sin WhatsApp ni correo")}</small></span>
                <span className="q-cpap"><small>aprox.</small><b>{fmt(totalDe(G))}</b></span>
                {canal ? <Btn kind="pri" disabled={!G.some((f) => !off[f.familia])} onClick={() => setSp({ enviar: slugify(nombre) })}>{canal === "ws" ? <MessageCircle /> : <Mail />}Enviar pedido</Btn>
                  : <Btn onClick={() => (window.location.href = `/panel/bodega/proveedores?proveedor=${slugify(nombre)}`)}>Agregar contacto</Btn>}
              </div>
              {G.map((f) => linea(f, false))}
            </div>
          );
        })}
        <p className="q-note">Aparece aquí cuando el stock de la familia llega a su mínimo. La cantidad a pedir y el proveedor se cambian en <button type="button" className="q-btn q-link" style={{ fontSize: "inherit" }} onClick={() => setSp({ pestana: "familias" })}>Familias</button>.</p>
      </>)}

      {famCur && restaurantId && (
        <FamiliaPanel key={famCur.familia} restaurantId={restaurantId} f={famCur} provs={provs} ins={insDe.get(famCur.familia) || []}
          onClose={() => setSp({ familia: null })} onSaved={() => { setSp({ familia: null }); load(); say("Familia guardada"); }} />
      )}
      {envCur && (
        <EnviarModal prov={provMap.get(envCur[0]) || null} nombre={provMap.get(envCur[0])?.nombre || envCur[1][0].config!.proveedorNombre || ""} local={local}
          items={envCur[1].filter((f) => !off[f.familia]).map((f) => ({ n: f.familia, q: qOf(f), un: u(f.unidad) }))}
          onClose={() => setSp({ enviar: null })}
          onSent={(c, f) => { marcarEnviado(envCur[0], envCur[1], c, f); setSp({ enviar: null }); say(c === "ws" ? "Se abrió WhatsApp con el pedido" : "Se abrió tu correo con el pedido"); }} />
      )}
      <Toast text={toast} />
      <style>{`
        .q-cptabs{margin-bottom:12px}.q-only-m{display:none}
        .q-cpsf{display:flex;align-items:center;gap:12px;justify-content:space-between;background:#FFF1D1;border:1px solid #F5D9A8;border-radius:12px;padding:12px 14px;margin-bottom:12px;color:#7A4A00;text-decoration:none;font-size:13.5px;line-height:1.45}
        .q-cpsf .q-link{flex:none;font-weight:600}
        .q-cpsum{margin:4px 2px 10px;color:var(--ink2);font-size:14px}
        .q-cpfh{margin:0 2px 12px;color:var(--ink3);font-size:13.5px;line-height:1.5}
        .q-cpfp{font-size:13px!important;color:var(--ink2)!important;font-weight:600}
        .q-cpc.nop{border-style:dashed;border-color:#D6D3CD}
        .q-cpch{display:flex;align-items:center;gap:12px;padding:14px 16px;border-bottom:1px solid #F3F1EC}
        .q-cpc.sent .q-cpch{border-bottom:0}
        .q-cpap{display:flex;flex-direction:column;align-items:flex-end;flex:none}.q-cpap small{font-size:11.5px;color:var(--ink3)}.q-cpap b{font-variant-numeric:tabular-nums}
        .q-cpsent{display:inline-flex;align-items:center;gap:5px;color:#15803D;font-weight:600;font-size:13px;flex:none}.q-cpsent svg{width:15px;height:15px}
        .q-cpsa{display:flex;align-items:center;gap:12px;flex:none}
        .q-cpli{display:flex;align-items:center;gap:12px;padding:11px 16px;border-top:1px solid #F3F1EC}.q-cpch+.q-cpli{border-top:0}
        .q-cpli.off .q-row-t,.q-cpli.off .q-cpstp,.q-cpli.off .q-cplp{opacity:.45}
        .q-cpli em{font-style:normal}
        .q-cpck{width:22px;height:22px;border-radius:7px;box-shadow:inset 0 0 0 1.5px #D6D3CD;display:grid;place-items:center;flex:none;color:transparent}
        .q-cpck.on{background:var(--amber)!important;box-shadow:none;color:#fff}.q-cpck svg{width:14px;height:14px}
        .q-cpstp{display:flex;align-items:center;border:1px solid var(--pline);border-radius:10px;overflow:hidden;flex:none}
        .q-cpstp>button{width:34px;height:38px;font-size:17px;font-weight:700;color:var(--ink2)}.q-cpstp>button:hover{background:var(--hover)}
        .q-cpstp>span{display:flex;align-items:baseline;gap:3px;padding:0 4px;border-left:1px solid #F3F1EC;border-right:1px solid #F3F1EC;height:38px;align-items:center}
        .q-cpstp input{width:46px;border:0;outline:0;text-align:right;font:inherit;font-weight:700;font-variant-numeric:tabular-nums;background:none;color:var(--ink)}
        .q-cpstp small{font-size:12px;color:var(--ink3);min-width:18px}
        .q-cplp{width:86px;text-align:right;font-variant-numeric:tabular-nums;flex:none;font-weight:600}
        @media(max-width:700px){
          .q-cpch{flex-wrap:wrap;padding:12px 14px}.q-cpch .q-row-t{flex:1 1 calc(100% - 140px)}
          .q-cpch>.q-btn{width:100%;justify-content:center}
          .q-cpsent{order:3}.q-cpsa{order:4;width:100%;justify-content:space-between}
          .q-cpli{display:grid;grid-template-columns:22px 1fr auto;row-gap:8px;column-gap:10px;padding:11px 14px}
          .q-cpli .q-row-t{grid-column:2/4}.q-cpli .q-cpstp{grid-column:2;justify-self:start}.q-cpli .q-cplp{grid-column:3;width:auto;align-self:center}
          .q-cpli.np{grid-template-columns:1fr}.q-cpli.np .q-row-t{grid-column:1}.q-cpli.np .q-btn{justify-self:start}
          .q-cpsf{flex-direction:column;align-items:flex-start;gap:6px}
          .q-cpfam .q-row-r{display:none}.q-only-m{display:inline}
        }
      `}</style>
    </div>
  );
}

function FamiliaPanel({ restaurantId, f, provs, ins, onClose, onSaved }: { restaurantId: string; f: Familia; provs: Prov[]; ins: Insumo[]; onClose: () => void; onSaved: () => void }) {
  const [min, setMin] = useState(f.config ? String(f.config.stockMinimo) : "");
  const [pide, setPide] = useState(f.config ? String(f.config.cantidadSolicitar) : "");
  const [pid, setPid] = useState(f.config?.proveedorId || "");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");
  const un = u(f.unidad);
  const P = provs.find((p) => p.id === pid);
  const guardar = async () => {
    setSaving(true); setErr("");
    const r = await fetch("/api/panel/bodega/familias", { method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ restaurantId, familia: f.familia, stockMinimo: min || 0, cantidadSolicitar: pide || 0, proveedorId: pid || null }) });
    const d = await r.json().catch(() => ({}));
    setSaving(false);
    if (!r.ok) { setErr(d.error || "No se pudo guardar."); return; }
    onSaved();
  };
  return (
    <Panel open onClose={onClose} title={f.familia}
      footer={<><Btn onClick={onClose}>Cancelar</Btn><Btn kind="pri" disabled={saving} onClick={guardar}>{saving ? "Guardando…" : "Guardar"}</Btn></>}>
      {err && <div className="q-err" style={{ marginTop: 16 }}>{err}</div>}
      <div className="q-sec"><h4>Insumos de esta familia</h4>
        {ins.length ? <div className="q-cpchips">{ins.map((i) => <a key={i.id} className="q-cpchip" href={`/panel/bodega?insumo=${i.id}`}>{i.nombre} <small>{qty(i.stockActual)} {u(i.unidadBase)}</small></a>)}</div>
          : <p className="q-note" style={{ margin: 0 }}>No tiene insumos activos.</p>}
        <p className="q-note">Se suma el stock de todos: hoy hay <b>{qty(f.sumStock)} {un}</b>. Para agregar o quitar insumos, cambia su familia en <a className="q-link" href="/panel/bodega">Stock</a>.</p>
      </div>
      <div className="q-sec"><h4>Cuándo pedir</h4>
        <div className="q-g2">
          <Field label="Mínimo"><div className="q-cin"><input inputMode="decimal" value={min} onChange={(e) => setMin(e.target.value.replace(/[^\d.]/g, ""))} placeholder="0" /><em>{un}</em></div></Field>
          <Field label="Cuánto pedir"><div className="q-cin"><input inputMode="decimal" value={pide} onChange={(e) => setPide(e.target.value.replace(/[^\d.]/g, ""))} placeholder="0" /><em>{un}</em></div></Field>
        </div>
        <p className="q-note" style={{ marginTop: 0 }}>Cuando el stock de la familia baja de <b>{min || "0"} {un}</b>, aparece en Por comprar con esta cantidad.</p>
      </div>
      <div className="q-sec"><h4>Proveedor</h4>
        <Field label="Se le pide a" hint={P ? entregaTxt(P.diasEntrega, P.horaLimite) || undefined : undefined}>
          <select value={pid} onChange={(e) => setPid(e.target.value)}><option value="">Sin proveedor</option>{provs.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select>
        </Field>
      </div>
      <style>{`
        .q-cin{display:flex;align-items:center;gap:6px}.q-cin em{font-style:normal;font-size:12.5px;color:var(--ink3);min-width:20px}
        .q-cpchips{display:flex;flex-wrap:wrap;gap:6px}
        .q-cpchip{display:inline-flex;align-items:center;gap:6px;padding:6px 11px;border-radius:999px;background:#FAF9F7;box-shadow:inset 0 0 0 1px var(--pline);font-size:13px;font-weight:600;color:var(--ink2);text-decoration:none}
        .q-cpchip small{font-weight:500;color:var(--ink3)}
      `}</style>
    </Panel>
  );
}

function EnviarModal({ prov, nombre, local, items, onClose, onSent }: { prov: Prov | null; nombre: string; local: string; items: { n: string; q: number; un: string }[]; onClose: () => void; onSent: (c: Canal, paraFecha: string | null) => void }) {
  const [canal, setCanal] = useState<Canal>(prov?.telefono ? "ws" : "em");
  const hoy = new Date(); hoy.setHours(12, 0, 0, 0);
  const d1 = new Date(+hoy + DIA_MS), d2 = new Date(+hoy + 2 * DIA_MS);
  const [cuando, setCuando] = useState<"d1" | "d2" | "otra">("d1");
  const [otra, setOtra] = useState("");
  useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); }; window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h); }, [onClose]);
  const corto = (d: Date) => d.toLocaleDateString("es-CL", { weekday: "short", day: "numeric", month: "short" }).replace(".", "");
  const largo = (d: Date) => d.toLocaleDateString("es-CL", { weekday: "long", day: "numeric", month: "long" });
  const fecha = cuando === "d1" ? d1 : cuando === "d2" ? d2 : otra ? new Date(otra + "T12:00:00") : null;
  const para = cuando === "d1" ? `mañana ${largo(d1)}` : fecha ? `el ${largo(fecha)}` : "";
  const msg = `Hola ${nombre} 👋\nLes hago un pedido${para ? ` para ${para}` : ""}:\n\n${items.map((i) => `• ${i.n}: ${qty(i.q)} ${i.un}`).join("\n")}\n\n${local ? local + "\n" : ""}¡Gracias!`;
  const asunto = `Pedido ${local}${fecha ? ` · ${corto(fecha)}` : ""}`.trim();
  const abrir = () => {
    const url = canal === "ws"
      ? `https://wa.me/${waNum(prov?.telefono || "")}?text=${encodeURIComponent(msg)}`
      : `mailto:${prov?.correo || ""}?subject=${encodeURIComponent(asunto)}&body=${encodeURIComponent(msg)}`;
    window.open(url, canal === "ws" ? "_blank" : "_self");
    onSent(canal, fecha ? `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, "0")}-${String(fecha.getDate()).padStart(2, "0")}` : null);
  };
  const opts: [Canal, string][] = [];
  if (prov?.telefono) opts.push(["ws", "WhatsApp"]);
  if (prov?.correo) opts.push(["em", "Correo"]);
  return (
    <div className="q-ov q-mov-ov" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="q-mo" role="dialog" aria-modal="true" aria-label={`Pedido a ${nombre}`}>
        <div className="q-mo-h"><h3>Pedido a {nombre}</h3><button className="q-btn q-ghost q-ico" onClick={onClose} aria-label="Cerrar"><X /></button></div>
        <div className="q-mo-b">
          {opts.length > 1 && <div className="q-mo-r"><label>Enviar por</label><Seg value={canal} onChange={setCanal} options={opts} /></div>}
          <div className="q-mo-r"><label>Para cuándo</label>
            <div className="q-tgs">
              <button type="button" className={cuando === "d1" ? "on" : ""} onClick={() => setCuando("d1")}>Mañana · {corto(d1)}</button>
              <button type="button" className={cuando === "d2" ? "on" : ""} onClick={() => setCuando("d2")}>{corto(d2)[0].toUpperCase() + corto(d2).slice(1)}</button>
              <button type="button" className={cuando === "otra" ? "on" : ""} onClick={() => setCuando("otra")}>Otra fecha</button>
            </div>
            {cuando === "otra" && <input type="date" className="q-mo-date" value={otra} onChange={(e) => setOtra(e.target.value)} aria-label="Fecha de entrega" />}
          </div>
          {canal === "ws" ? (
            <div className="q-wa"><small>{prov?.telefono}</small><div className="q-bub">{msg}</div></div>
          ) : (
            <div className="q-em"><div><span>Para</span><b>{prov?.correo}</b></div><div><span>Asunto</span><b>{asunto}</b></div><p>{msg}</p></div>
          )}
        </div>
        <div className="q-mo-f"><small>Se abre {canal === "ws" ? "WhatsApp" : "tu correo"} con el mensaje listo. Puedes cambiarlo ahí antes de enviarlo.</small>
          <Btn kind="pri" disabled={!items.length} onClick={abrir}>{canal === "ws" ? <MessageCircle /> : <Mail />}Abrir {canal === "ws" ? "WhatsApp" : "correo"}</Btn></div>
      </div>
      <style>{`
        .q-mov-ov{justify-content:center;align-items:center;padding:16px}
        .q-mo{width:min(540px,100%);max-height:calc(100vh - 32px);background:#fff;border-radius:16px;display:flex;flex-direction:column;box-shadow:0 20px 60px rgba(23,22,15,.25);overflow:hidden}
        .q-mo-h{display:flex;align-items:center;gap:12px;padding:16px 20px;border-bottom:1px solid var(--line)}.q-mo-h h3{flex:1;margin:0;font-size:18px;font-weight:700}
        .q-mo-b{padding:16px 20px;overflow:auto}
        .q-mo-r{margin-bottom:14px}.q-mo-r>label{display:block;font-size:13px;font-weight:600;margin-bottom:6px}
        .q-mo-date{font:inherit;padding:9px 12px;border:1px solid var(--pline);border-radius:10px;margin-top:-4px}
        .q-tgs{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px}
        .q-tgs button{padding:7px 12px;border-radius:999px;box-shadow:inset 0 0 0 1px var(--pline);background:#fff;font-weight:600;font-size:13px;color:var(--ink2)}
        .q-tgs button.on{background:var(--amber-tint);box-shadow:inset 0 0 0 1px #FBD786;color:#8A5A00}
        .q-wa{background:#EFEAE2;border-radius:12px;padding:12px 14px}.q-wa small{display:block;font-size:12px;color:var(--ink3);margin-bottom:6px}
        .q-bub{background:#DCF8C6;border-radius:10px 10px 2px 10px;padding:10px 12px;white-space:pre-wrap;font-size:13.5px;line-height:1.5;margin-left:auto;max-width:92%;box-shadow:0 1px 1px rgba(0,0,0,.06)}
        .q-em{border:1px solid var(--line);border-radius:12px;overflow:hidden;font-size:13.5px}
        .q-em>div{display:flex;gap:10px;padding:9px 14px;border-bottom:1px solid #F3F1EC}.q-em span{width:52px;color:var(--ink3);flex:none}
        .q-em p{margin:0;padding:12px 14px;white-space:pre-wrap;line-height:1.5}
        .q-mo-f{display:flex;align-items:center;gap:14px;padding:14px 20px;border-top:1px solid var(--line)}.q-mo-f small{flex:1;color:var(--ink3);font-size:12.5px;line-height:1.45}
        @media(max-width:700px){.q-mov-ov{align-items:flex-end;padding:0}.q-mo{border-radius:16px 16px 0 0;max-height:calc(100vh - 64px);max-height:calc(100dvh - 64px)}.q-mo-f{flex-direction:column;align-items:stretch}.q-mo-f .q-btn{justify-content:center}}
      `}</style>
    </div>
  );
}
