"use client";
// Mi carta › Horarios especiales v2 (004 · prototipo v53). Misma API que HappyHoursTab:
// GET/POST/PUT/DELETE /api/admin/happy-hours. Días: 0=Dom … 6=Sáb (como lib/happyHour.ts).
// Dirección: /panel/menus?tab=horarios y el editor en &horario=<id>|nuevo.

import { useCallback, useEffect, useMemo, useState } from "react";
import { Plus, Clock, Store, Search, X } from "lucide-react";
import { useSessionContext } from "@/lib/admin/SessionContext";
import { Btn, Empty, Panel, Toast, V2Styles, fmt } from "@/components/v2/ui";

import CargaQC from "@/components/v2/CargaQC";
type Tipo = "PERCENTAGE" | "FIXED_AMOUNT" | "FIXED_PRICE";
type HH = { id: string; name: string; days: number[]; startTime: string; endTime: string; discountType: Tipo; discountValue: number; categoryIds: string[]; dishIds: string[]; channels: string[]; bannerText: string | null; isActive: boolean };
type Cat = { id: string; name: string };
type Prod = { id: string; name: string; price: number; categoryId: string };

const DIAS: [number, string][] = [[1, "Lun"], [2, "Mar"], [3, "Mié"], [4, "Jue"], [5, "Vie"], [6, "Sáb"], [0, "Dom"]];
const CANAL: Record<string, string> = { qr: "Menú digital", ecommerce: "Tienda online" };

function diasTxt(d: number[]) {
  const s = [...d].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
  const k = s.map((x) => (x + 6) % 7).join(",");
  if (s.length === 7 || s.length === 0) return "Todos los días";
  if (k === "0,1,2,3,4") return "Lun a vie";
  if (k === "5,6") return "Sáb y dom";
  return s.map((x) => DIAS.find((y) => y[0] === x)![1]).join(", ");
}
const chileAhora = () => new Date(new Date().toLocaleString("en-US", { timeZone: "America/Santiago" }));
function corriendo(h: HH) {
  if (!h.isActive) return false;
  const n = chileAhora(), t = `${String(n.getHours()).padStart(2, "0")}:${String(n.getMinutes()).padStart(2, "0")}`;
  return h.days.includes(n.getDay()) && t >= h.startTime && t < h.endTime;
}
function precioCon(tipo: Tipo, v: number, p: number) {
  if (tipo === "PERCENTAGE") return Math.max(0, Math.round(p * (1 - v / 100)));
  if (tipo === "FIXED_AMOUNT") return Math.max(0, p - v);
  return v;
}
function irA(params: Record<string, string | null>, push = false) {
  const u = new URL(window.location.href);
  for (const [k, v] of Object.entries(params)) v ? u.searchParams.set(k, v) : u.searchParams.delete(k);
  (push ? window.history.pushState : window.history.replaceState).call(window.history, null, "", u.pathname + u.search);
}

export default function HorariosEspeciales() {
  const session = useSessionContext();
  const rid = session?.selectedRestaurantId || null;
  const [lista, setLista] = useState<HH[] | null>(null);
  const [cats, setCats] = useState<Cat[]>([]);
  const [prods, setProds] = useState<Prod[]>([]);
  const [abierto, setAbierto] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const avisar = (t: string) => { setToast(t); setTimeout(() => setToast(null), 2600); };

  const cargar = useCallback(async () => {
    if (!rid) return;
    const [a, b] = await Promise.all([
      fetch(`/api/admin/happy-hours?restaurantId=${rid}`).then((r) => r.json()).catch(() => []),
      fetch(`/api/panel/carta?restaurantId=${rid}`).then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ]);
    setLista(Array.isArray(a) ? a : []);
    if (b) { setCats(b.categorias || []); setProds(b.productos || []); }
  }, [rid]);
  useEffect(() => { cargar(); }, [cargar]);
  const leer = useCallback(() => setAbierto(new URLSearchParams(window.location.search).get("horario")), []);
  useEffect(() => { leer(); window.addEventListener("popstate", leer); return () => window.removeEventListener("popstate", leer); }, [leer]);
  const abrir = (k: string | null) => { setAbierto(k); irA({ horario: k }, true); };

  const nombreCat = useMemo(() => new Map(cats.map((c) => [c.id, c.name])), [cats]);
  const nombreProd = useMemo(() => new Map(prods.map((p) => [p.id, p.name])), [prods]);
  const destino = (h: HH) => {
    const n = [...h.categoryIds.map((i) => nombreCat.get(i)), ...h.dishIds.map((i) => nombreProd.get(i))].filter(Boolean) as string[];
    return n.length ? (n.length > 2 ? `${n.slice(0, 2).join(", ")} y ${n.length - 2} más` : n.join(" y ")) : "sus productos";
  };
  const frase = (h: HH) => h.discountType === "PERCENTAGE" ? <><b>{h.discountValue}% menos</b> en {destino(h)}</>
    : h.discountType === "FIXED_AMOUNT" ? <><b>{fmt(h.discountValue)} menos</b> en {destino(h)}</>
    : <>{destino(h)} <b>a {fmt(h.discountValue)}</b></>;

  async function activar(h: HH, v: boolean) {
    setLista((l) => l && l.map((x) => (x.id === h.id ? { ...x, isActive: v } : x)));
    const r = await fetch("/api/admin/happy-hours", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: h.id, isActive: v }) }).catch(() => null);
    if (!r?.ok) { avisar("No se pudo cambiar"); cargar(); } else avisar(v ? `«${h.name}» activo` : `«${h.name}» en pausa`);
  }
  const actual = abierto && abierto !== "nuevo" ? lista?.find((h) => h.id === abierto) || null : null;

  if (!rid) return null;
  return (
    <div className="q">
      <V2Styles /><Estilos />
      <div className="he-hd"><div style={{ flex: 1, minWidth: 0 }}><h1>Horarios especiales</h1>
        <p className="q-lead">Precios distintos en ciertos días y horas: happy hour, almuerzo, noches temáticas.</p></div>
        <Btn kind="pri" onClick={() => abrir("nuevo")}><Plus />Nuevo horario</Btn></div>

      {!lista && <CargaQC enPagina />}
      {lista && !lista.length && <Empty title="Todavía no tienes horarios especiales" text="Por ejemplo, un happy hour de 17 a 20 h con 20% menos en bebidas." action={<Btn kind="pri" onClick={() => abrir("nuevo")}><Plus />Crear el primero</Btn>} />}
      <div className="he-list">{(lista || []).map((h) => { const ya = corriendo(h); return (
        <div key={h.id} className={`he-card${h.isActive ? "" : " off"}`} role="button" tabIndex={0} onClick={() => abrir(h.id)} onKeyDown={(e) => { if (e.key === "Enter") abrir(h.id); }}>
          <span className={`he-hora${ya ? " ya" : ""}`}><b>{h.startTime}</b><small>a {h.endTime}</small></span>
          <span className="he-tx"><span className="he-t"><b>{h.name}</b>{ya ? <em className="he-now">Ahora</em> : !h.isActive && <em className="he-pau">Pausado</em>}</span>
            <span className="he-fr">{frase(h)}</span>
            <span className="he-meta"><span><Clock />{diasTxt(h.days)}</span><span><Store />{(h.channels?.length ? h.channels : ["qr", "ecommerce"]).map((c) => CANAL[c] || c).join(" y ")}</span></span></span>
          <button type="button" role="switch" aria-checked={h.isActive} aria-label={`Activar ${h.name}`} className={`q-swb${h.isActive ? " on" : ""}`} onClick={(e) => { e.stopPropagation(); activar(h, !h.isActive); }} />
        </div>); })}</div>
      {lista && !!lista.length && <p className="he-pie">Usa la hora de Chile. Fuera del horario, cada plato vuelve a su precio normal.</p>}

      {(abierto === "nuevo" || actual) && <Editor key={abierto!} h={actual} rid={rid} cats={cats} prods={prods} onClose={() => abrir(null)}
        onListo={(t) => { avisar(t); cargar(); }} onDuplicar={(nuevo) => { avisar("Horario duplicado"); cargar().then(() => abrir(nuevo)); }} />}
      <Toast text={toast} />
    </div>
  );
}

function Editor({ h, rid, cats, prods, onClose, onListo, onDuplicar }: { h: HH | null; rid: string; cats: Cat[]; prods: Prod[]; onClose: () => void; onListo: (t: string) => void; onDuplicar: (id: string) => void }) {
  const [nombre, setNombre] = useState(h?.name || "");
  const [dias, setDias] = useState<number[]>(h?.days || [1, 2, 3, 4, 5]);
  const [desde, setDesde] = useState(h?.startTime || "17:00");
  const [hasta, setHasta] = useState(h?.endTime || "20:00");
  const [tipo, setTipo] = useState<Tipo>(h?.discountType || "PERCENTAGE");
  const [valor, setValor] = useState(h ? String(h.discountValue) : "");
  const [catIds, setCatIds] = useState<string[]>(h?.categoryIds || []);
  const [dishIds, setDishIds] = useState<string[]>(h?.dishIds || []);
  const [canales, setCanales] = useState<string[]>(h?.channels?.length ? h.channels : ["qr", "ecommerce"]);
  const [aviso, setAviso] = useState(h?.bannerText || "");
  const [buscando, setBuscando] = useState(false);
  const [q, setQ] = useState("");
  const [borrar, setBorrar] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ejemplo = prods.find((p) => catIds.includes(p.categoryId) || dishIds.includes(p.id)) || prods[0];
  const v = Number(valor) || 0;
  const payload = () => ({ restaurantId: rid, name: nombre.trim(), days: dias, startTime: desde, endTime: hasta, discountType: tipo, discountValue: v, categoryIds: catIds, dishIds, channels: canales, bannerText: aviso.trim() || null });
  const req = (method: string, body: object) => fetch("/api/admin/happy-hours", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

  async function guardar() {
    setError(null);
    if (!nombre.trim()) return setError("Ponle un nombre");
    if (!v || v < 0 || (tipo === "PERCENTAGE" && v > 100)) return setError(tipo === "PERCENTAGE" ? "El descuento va entre 1 y 100%" : "Escribe un monto");
    if (!catIds.length && !dishIds.length) return setError("Elige al menos una categoría o producto");
    if (!canales.length) return setError("Elige dónde aplica");
    if (desde >= hasta) return setError("La hora de término tiene que ser después de la de inicio");
    setGuardando(true);
    const r = await (h ? req("PUT", { id: h.id, ...payload() }) : req("POST", payload())).catch(() => null);
    setGuardando(false);
    if (!r?.ok) return setError((await r?.json().catch(() => ({})))?.error || "No se pudo guardar");
    onListo(h ? "Cambios guardados" : "Horario creado"); onClose();
  }
  async function duplicar() {
    const r = await req("POST", { ...payload(), name: `${nombre.trim()} (copia)` }).catch(() => null);
    if (r?.ok) { const d = await r.json(); onDuplicar(d.id); } else setError("No se pudo duplicar");
  }
  async function eliminar() {
    const r = await req("DELETE", { id: h!.id }).catch(() => null);
    if (r?.ok) { onListo("Horario eliminado"); onClose(); } else setError("No se pudo eliminar");
  }

  const ql = q.toLowerCase();
  const opCats = cats.filter((c) => !catIds.includes(c.id) && c.name.toLowerCase().includes(ql));
  const opProds = prods.filter((p) => !dishIds.includes(p.id) && p.name.toLowerCase().includes(ql)).slice(0, 30);
  return (
    <Panel open onClose={onClose} title={h ? h.name : "Nuevo horario"}
      footer={<><Btn onClick={onClose}>Cancelar</Btn><Btn kind="pri" disabled={guardando} onClick={guardar}>{guardando ? "Guardando…" : h ? "Guardar" : "Crear horario"}</Btn></>}>
      <div className="q-sec"><div className="q-f"><label>Nombre</label><input value={nombre} placeholder="Ej: Happy hour de kombucha" onChange={(e) => setNombre(e.target.value)} /></div></div>

      <div className="q-sec"><h4>¿Cuándo?</h4>
        <div className="he-dias">{DIAS.map(([d, l]) => <button key={d} type="button" className={dias.includes(d) ? "is-on" : ""} onClick={() => setDias(dias.includes(d) ? dias.filter((x) => x !== d) : [...dias, d])}>{l}</button>)}</div>
        <div className="he-2"><div className="q-f"><label>Desde</label><input type="time" value={desde} onChange={(e) => setDesde(e.target.value)} /></div>
          <div className="q-f"><label>Hasta</label><input type="time" value={hasta} onChange={(e) => setHasta(e.target.value)} /></div></div>
        <small className="q-hint">{dias.length ? "Con la hora de Chile." : "Si no eliges días, no se activa nunca. Elige al menos uno."}</small>
      </div>

      <div className="q-sec"><h4>¿Qué precio tienen?</h4>
        <div className="he-seg">{([["PERCENTAGE", "% de descuento"], ["FIXED_AMOUNT", "$ de descuento"], ["FIXED_PRICE", "Precio fijo"]] as const).map(([k, l]) => <button key={k} type="button" className={tipo === k ? "is-on" : ""} onClick={() => setTipo(k)}>{l}</button>)}</div>
        <div className="q-f" style={{ marginTop: 12 }}><label>{tipo === "PERCENTAGE" ? "Porcentaje de descuento" : tipo === "FIXED_AMOUNT" ? "Monto de descuento" : "Precio fijo"}</label>
          <div className="he-num">{tipo !== "PERCENTAGE" && <span>$</span>}<input inputMode="numeric" value={valor} placeholder="0" onChange={(e) => setValor(e.target.value.replace(/[^\d]/g, ""))} />{tipo === "PERCENTAGE" && <span>%</span>}</div></div>
        {ejemplo && v > 0 && <div className="he-ej"><span>Ejemplo</span><span><b>{ejemplo.name}</b> <s>{fmt(ejemplo.price)}</s> <b>{fmt(precioCon(tipo, v, ejemplo.price))}</b></span></div>}
      </div>

      <div className="q-sec"><h4>¿A qué productos?</h4>
        {catIds.map((id) => { const n = prods.filter((p) => p.categoryId === id).length; return (
          <div key={id} className="he-it"><span><b>{cats.find((c) => c.id === id)?.name || "Categoría"}</b> · Categoría, {n} producto{n === 1 ? "" : "s"}</span><button type="button" className="he-lnk" onClick={() => setCatIds(catIds.filter((x) => x !== id))}>Quitar</button></div>); })}
        {dishIds.map((id) => { const p = prods.find((x) => x.id === id); return (
          <div key={id} className="he-it"><span><b>{p?.name || "Producto"}</b> · Producto{p ? `, ${fmt(p.price)}` : ""}</span><button type="button" className="he-lnk" onClick={() => setDishIds(dishIds.filter((x) => x !== id))}>Quitar</button></div>); })}
        {buscando ? <div className="he-pick">
          <div className="he-srch"><Search /><input autoFocus value={q} placeholder="Busca una categoría o un producto" onChange={(e) => setQ(e.target.value)} /><button type="button" aria-label="Cerrar" onClick={() => { setBuscando(false); setQ(""); }}><X /></button></div>
          <div className="he-ops">
            {opCats.map((c) => <button key={c.id} type="button" onClick={() => { setCatIds([...catIds, c.id]); setBuscando(false); setQ(""); }}><b>{c.name}</b><small>Categoría</small></button>)}
            {opProds.map((p) => <button key={p.id} type="button" onClick={() => { setDishIds([...dishIds, p.id]); setBuscando(false); setQ(""); }}><b>{p.name}</b><small>{fmt(p.price)}</small></button>)}
            {!opCats.length && !opProds.length && <p className="he-mut">No hay coincidencias.</p>}
          </div></div>
          : <Btn onClick={() => setBuscando(true)}><Plus />Agregar categoría o producto</Btn>}
      </div>

      <div className="q-sec"><h4>Dónde aplica</h4>
        <div className="he-2">{(["qr", "ecommerce"] as const).map((c) => <div key={c} className="he-swr"><span>{CANAL[c]}</span>
          <button type="button" role="switch" aria-checked={canales.includes(c)} aria-label={CANAL[c]} className={`q-swb${canales.includes(c) ? " on" : ""}`} onClick={() => setCanales(canales.includes(c) ? canales.filter((x) => x !== c) : [...canales, c])} /></div>)}</div>
        <small className="q-hint">El punto de venta cobra el precio normal.</small>
      </div>

      <div className="q-sec"><h4>Aviso para el cliente <small className="he-opt">opcional</small></h4>
        <div className="q-f"><input value={aviso} placeholder="Ej: 🍹 Kombucha 20% menos hasta las 20 h" onChange={(e) => setAviso(e.target.value)} /></div>
        {aviso.trim() && <div className="he-prev"><small>Así se ve arriba de tu menú</small><div>{aviso}</div></div>}
      </div>

      {h && <div className="q-sec he-row"><Btn onClick={duplicar}>Duplicar</Btn><Btn kind="danger" onClick={() => setBorrar(true)}>Eliminar horario</Btn></div>}
      {error && <p className="q-err">{error}</p>}
      {borrar && <div className="he-mod" onMouseDown={(e) => { if (e.target === e.currentTarget) setBorrar(false); }}><div className="he-modb" role="dialog" aria-modal="true">
        <h3>¿Eliminar «{h!.name}»?</h3><p>Si solo es por un tiempo, mejor apágalo con el interruptor: así no lo pierdes.</p>
        <div className="he-row" style={{ justifyContent: "flex-end" }}><Btn onClick={() => setBorrar(false)}>Cancelar</Btn><Btn kind="danger" onClick={eliminar}>Eliminar</Btn></div></div></div>}
    </Panel>
  );
}

function Estilos() {
  return <style>{`
    .he-hd{display:flex;align-items:flex-end;gap:16px;margin-bottom:16px}.he-hd h1{margin:0 0 4px}.he-hd .q-lead{margin:0}
    .he-mut{color:var(--ink3);font-size:13.5px;padding:14px}
    .he-list{display:grid;gap:10px;max-width:760px}
    .he-card{display:flex;align-items:center;gap:16px;background:#fff;border:1px solid var(--line);border-radius:14px;padding:14px 16px;cursor:pointer}
    .he-card:hover{border-color:#D6D3CD}.he-card.off .he-tx,.he-card.off .he-hora{opacity:.55}
    .he-hora{width:84px;height:70px;border-radius:12px;background:#F7F6F3;border:1px solid #EFEDE8;display:flex;flex-direction:column;align-items:center;justify-content:center;flex:none}
    .he-hora b{font:700 17px var(--mono,ui-monospace,monospace);color:var(--ink)}.he-hora small{font-size:12.5px;color:var(--ink3)}
    .he-hora.ya{background:#ECFDF3;border-color:#BBF7D0}.he-hora.ya b{color:#15803D}
    .he-tx{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px}.he-t{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.he-t b{font-size:15px}
    .he-now{font-style:normal;font-size:12.5px;font-weight:600;color:#15803D;display:inline-flex;align-items:center;gap:5px}.he-now:before{content:"";width:7px;height:7px;border-radius:50%;background:#22C55E}
    .he-pau{font:600 10px var(--mono,ui-monospace,monospace);font-style:normal;letter-spacing:.05em;text-transform:uppercase;color:var(--ink3);background:#F1EFEA;padding:2px 7px;border-radius:999px}
    .he-fr{font-size:14.5px;color:#44403C}.he-fr b{color:var(--ink)}
    .he-meta{display:flex;gap:14px;flex-wrap:wrap;font-size:12.5px;color:var(--ink3)}.he-meta span{display:inline-flex;align-items:center;gap:5px}.he-meta svg{width:13px;height:13px}
    .he-pie{font-size:12.5px;color:var(--ink3);margin:10px 0 0}
    .he-dias{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px}
    .q .he-dias button{padding:6px 12px;border-radius:999px;border:1px solid var(--pline);background:#fff;box-shadow:none;font:inherit;font-size:13px;font-weight:600;color:var(--ink2);cursor:pointer}
    .q .he-dias button.is-on{background:#FFF1D1;border-color:#FBD786;color:#B45309}
    .he-2{display:grid;grid-template-columns:1fr 1fr;gap:10px}
    .he-seg{display:grid;grid-template-columns:repeat(3,1fr);background:#F1EFEA;border-radius:10px;padding:3px;gap:2px}
    .q .he-seg button{padding:8px 6px;border-radius:8px;border:0;background:none;box-shadow:none;font:inherit;font-size:13px;font-weight:600;color:var(--ink2);cursor:pointer}
    .q .he-seg button.is-on{background:#fff;color:var(--ink);box-shadow:0 1px 2px rgba(0,0,0,.08)}
    .he-num{display:inline-flex;align-items:center;gap:4px;border:1px solid var(--pline);border-radius:10px;background:#fff;padding:0 12px;width:160px}
    .q .he-num input{border:0!important;box-shadow:none!important;padding:9px 0;margin:0;text-align:right;font:600 15px var(--mono,ui-monospace,monospace);width:100%;background:none}.he-num span{color:var(--ink3);font-family:var(--mono,ui-monospace,monospace)}
    .he-ej{display:flex;justify-content:space-between;gap:10px;background:#FAF9F7;border-radius:10px;padding:10px 12px;margin-top:10px;font-size:13.5px}.he-ej>span:first-child{color:var(--ink3)}.he-ej s{color:var(--ink3)}
    .he-it{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:9px 0;border-bottom:1px dashed #E7E5E0;font-size:13.5px;color:var(--ink3)}.he-it b{color:var(--ink)}
    .q .he-lnk{background:none;border:0;box-shadow:none;padding:0;color:var(--ink2);font:inherit;font-size:13px;cursor:pointer}
    .he-pick{border:1px solid var(--line);border-radius:12px;margin-top:10px;overflow:hidden}
    .he-srch{display:flex;align-items:center;gap:8px;padding:0 10px;border-bottom:1px solid var(--line)}.he-srch svg{width:15px;height:15px;color:var(--ink3)}
    .q .he-srch input{border:0!important;box-shadow:none!important;padding:9px 0;margin:0;flex:1;font:inherit;font-size:14px}.q .he-srch button{background:none;border:0;box-shadow:none;padding:4px;cursor:pointer;color:var(--ink3)}
    .he-ops{max-height:240px;overflow:auto}.q .he-ops button{display:flex;justify-content:space-between;width:100%;padding:9px 12px;background:none;border:0;box-shadow:none;border-top:1px solid #F3F1EC;font:inherit;font-size:13.5px;text-align:left;cursor:pointer;color:var(--ink)}
    .he-ops button:hover{background:#FAF9F7}.he-ops small{color:var(--ink3)}
    .he-swr{display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid #F3F1EC;font-size:14px}
    .he-opt{font:500 11px var(--mono,ui-monospace,monospace);color:var(--ink3);margin-left:4px}
    .he-prev{background:#FAF9F7;border:1px solid #EFEDE8;border-radius:12px;padding:10px;margin-top:4px}.he-prev small{display:block;color:var(--ink3);font-size:12px;margin-bottom:6px}
    .he-prev div{background:#FFF1D1;color:#8A5A00;font-weight:600;font-size:13.5px;text-align:center;border-radius:8px;padding:9px}
    .he-row{display:flex;gap:8px;flex-wrap:wrap}
    .he-mod{position:fixed;inset:0;z-index:80;background:rgba(28,25,23,.4);display:grid;place-items:center;padding:16px}
    .he-modb{background:#fff;border-radius:16px;max-width:420px;width:100%;padding:20px}.he-modb h3{margin:0 0 8px;font-size:17px}.he-modb p{margin:0 0 14px;color:var(--ink2);font-size:14px;line-height:1.5}
    @media(max-width:760px){.he-hd{align-items:flex-start}.he-card{gap:12px;padding:12px}.he-hora{width:68px;height:62px}.he-hora b{font-size:15px}.he-seg button{font-size:12px}}
  `}</style>;
}
