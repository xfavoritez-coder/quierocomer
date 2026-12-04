"use client";
// Mi carta › Tabla de precios v2 (004 «Mi carta: diseño aprobado… (pantalla Productos)» · Tabla de precios; prototipo preciosPage).
// Lee la lista liviana /api/panel/carta (precio base + precio propio de cada canal) y guarda solo el campo que cambia:
//   - Precio base → PUT /api/admin/dishes/[id] { price } (la API de siempre; no toca el código de Toteat ni nada más).
//   - Uber Eats  → PUT /api/admin/dishes/[id] { uberEatsPrice } (vacío = null = usa el precio base). Se publica en Uber con
//     /api/admin/ubereats/sync-menu.
//   - Menú digital, Tienda online, WhatsApp y POS → PATCH /api/panel/carta/precios (ProductoCanal.precio; vacío = null = usa
//     el precio base). Se cobran de verdad: carta QR y /pedir (lib/qr/queries/getRestaurant + conPrecioCanal), tienda y su
//     checkout (dishEffectivePricing / api/ecommerce/checkout) y POS (loadEcommerceStorefront forPos y /api/pos/catalog).
//     Las ofertas (discountPrice) y happy hours se calculan sobre el precio del canal; un precio fijo solo vale si es menor.
//   - App (app móvil de la tienda, si el local la tiene) → PATCH /api/panel/carta/precios canal «app» = Dish.appPrice (el
//     «precio exclusivo app» de siempre; vacío = usa el precio de la tienda). En la app manda sobre oferta y happy hour.
//   - PedidosYa: no hay integración que publique la carta (solo el courier), así que la celda muestra el precio base y no se
//     escribe. La API ya acepta el canal para cuando se conecte.
// Dirección: /panel/menus?tab=precios [&categoria=<id>] y el cambio masivo en
// &ajustar=base|menu|tienda|app|whatsapp|pos|uber [&cambio=&cuanto=&productos=&redondeo=] [&revisar=1].
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Lock, SlidersHorizontal, ArrowRight } from "lucide-react";
import { useAdminSession } from "@/lib/admin/useAdminSession";
import { Btn, Empty, Panel, Toast, V2Styles, fmt } from "@/components/v2/ui";
import { EstilosComun, useUrl } from "./comun";

import CargaQC from "@/components/v2/CargaQC";
type Canal = "menu" | "tienda" | "app" | "whatsapp" | "pos" | "uber" | "pedidosya";
type Prod = { id: string; name: string; price: number; categoryId: string; estado: string; canales: Record<Canal, boolean>; precios: Partial<Record<Canal, number | null>> };
type Cat = { id: string; name: string };
type Data = { canalesActivos: Canal[]; categorias: Cat[]; productos: Prod[] };

const CL: Record<Canal, string> = { menu: "Menú digital", tienda: "Tienda", app: "App", whatsapp: "WhatsApp", pos: "POS", uber: "Uber Eats", pedidosya: "PedidosYa" };
/** Canales donde se puede guardar un precio propio que de verdad se cobra (PedidosYa aún no publica la carta). */
const EDITABLE: Canal[] = ["menu", "tienda", "app", "whatsapp", "pos", "uber"];
/** Precio propio guardado del producto en ese canal (null = usa el precio base). */
const propio = (p: Prod, k: Canal) => p.precios?.[k] ?? null;
/** Precio que usa el canal cuando no tiene uno propio: el base; la App usa el de la tienda (precio propio de tienda o base). */
const baseDe = (p: Prod, k: Canal | "base") => (k === "app" ? propio(p, "tienda") ?? p.price : p.price);
const miles = (n: number) => Math.round(n).toLocaleString("es-CL");
const num = (s: string) => { const d = s.replace(/\D/g, ""); return d ? Number(d) : null; };

async function putDish(id: string, body: object) {
  const r = await fetch(`/api/admin/dishes/${id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!r.ok) { const d = await r.json().catch(() => ({})); throw new Error(d.error || "No se pudo guardar"); }
}
/** Precio propio de canal (menú, tienda, WhatsApp, POS) en ProductoCanal. precio null = vuelve al precio base. */
async function patchPrecios(restaurantId: string, canal: Canal, precios: { dishId: string; precio: number | null }[]) {
  const r = await fetch("/api/panel/carta/precios", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId, canal, precios }) });
  if (!r.ok) { const d = await r.json().catch(() => ({})); throw new Error(d.error || "No se pudo guardar"); }
}

export default function TablaPrecios() {
  const { selectedRestaurantId: rid } = useAdminSession();
  const { sp, set } = useUrl();
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState(false);
  const [uberPend, setUberPend] = useState(false);
  const [publicando, setPublicando] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const tt = useRef<ReturnType<typeof setTimeout> | null>(null);
  const avisar = (t: string) => { setToast(t); if (tt.current) clearTimeout(tt.current); tt.current = setTimeout(() => setToast(null), 2600); };

  const cargar = useCallback(async () => {
    if (!rid) return;
    try {
      const r = await fetch(`/api/panel/carta?restaurantId=${rid}`);
      const d = await r.json();
      if (!r.ok || d.error || !Array.isArray(d.productos)) { setErr(true); return; }
      setData(d); setErr(false);
    } catch { setErr(true); }
  }, [rid]);
  useEffect(() => { cargar(); }, [cargar]);

  const cat = sp?.get("categoria") || "todas";
  const ajustar = sp?.get("ajustar") || null;
  const canales = (data?.canalesActivos || []).filter((c) => c in CL);
  const prods = data?.productos || [];
  const catsUsadas = (data?.categorias || []).filter((c) => prods.some((p) => p.categoryId === c.id));
  const grupos = useMemo(() => {
    const l = prods.filter((p) => cat === "todas" || p.categoryId === cat);
    return catsUsadas.map((c) => [c, l.filter((p) => p.categoryId === c.id)] as [Cat, Prod[]]).filter((g) => g[1].length);
  }, [prods, cat, catsUsadas]);
  const hayFijos = canales.some((c) => !EDITABLE.includes(c));

  const cambiarLocal = (id: string, ch: (p: Prod) => Prod) => setData((d) => (d ? { ...d, productos: d.productos.map((p) => (p.id === id ? ch(p) : p)) } : d));

  async function guardarBase(p: Prod, v: number | null): Promise<boolean> {
    if (v == null || v <= 0) { avisar("El precio base no puede quedar vacío"); return false; }
    if (v === p.price) return false;
    try { await putDish(p.id, { price: v }); cambiarLocal(p.id, (x) => ({ ...x, price: v })); avisar("Precio guardado"); return true; }
    catch (e) { avisar((e as Error).message); return false; }
  }
  async function guardarCanal(p: Prod, k: Canal, v: number | null): Promise<boolean> {
    // Igual al precio que usaría igual (base; en la App, el de la tienda) = no tiene precio propio (la celda queda vacía).
    const nuevo = v == null || v === baseDe(p, k) ? null : v;
    if (nuevo === propio(p, k)) return false;
    try {
      if (k === "uber") await putDish(p.id, { uberEatsPrice: nuevo });
      else await patchPrecios(rid!, k, [{ dishId: p.id, precio: nuevo }]);
      cambiarLocal(p.id, (x) => ({ ...x, precios: { ...x.precios, [k]: nuevo } }));
      if (k === "uber") setUberPend(true);
      avisar(nuevo == null ? (k === "app" ? "Vuelve al precio de la tienda" : "Vuelve al precio base") : "Precio guardado");
      return true;
    } catch (e) { avisar((e as Error).message); return false; }
  }
  async function publicarUber() {
    setPublicando(true);
    try {
      const r = await fetch("/api/admin/ubereats/sync-menu", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: rid }) });
      const d = await r.json().catch(() => ({}));
      if (r.ok) { setUberPend(false); avisar("Tu menú quedó publicado en Uber Eats"); } else avisar(d.error || "No se pudo publicar en Uber Eats");
    } catch { avisar("No se pudo publicar en Uber Eats"); }
    setPublicando(false);
  }

  if (!rid) return null;
  return (
    <div className="q">
      <V2Styles /><EstilosComun /><Estilos />
      <div className="mc-hd"><div style={{ flex: 1, minWidth: 0 }}><h1>Tabla de precios</h1>
        <p className="q-lead">El precio de cada producto en cada canal. Escribe directo en la celda: se guarda solo.</p></div>
        {!!prods.length && <div className="mc-hd-a"><Btn onClick={() => set({ ajustar: "base" }, true)}><SlidersHorizontal /><span className="tp-dsk">Subir o bajar precios</span><span className="tp-mob">Subir o bajar</span></Btn></div>}</div>

      {err ? <div className="q-box"><Empty title="No pudimos cargar tus precios" text="Puede ser tu conexión. Tus datos están a salvo." action={<Btn kind="pri" onClick={cargar}>Reintentar</Btn>} /></div>
        : !data ? <CargaQC enPagina />
        : !prods.length ? <div className="q-box"><Empty title="Todavía no tienes productos" text="Cuando agregues productos en Mi carta, aquí ves y cambias sus precios." /></div>
        : <>
          <div className="tp-leg"><span><i />Usa el precio base</span>{canales.some((c) => EDITABLE.includes(c)) && <span><i className="lo" />Precio propio del canal</span>}<span><i className="ln" />Oculto en ese canal (se cambia en Mi carta)</span></div>
          {uberPend && <div className="mc-aviso tp-pub"><span>Cambiaste precios de Uber Eats. Se ven en Uber cuando publicas tu menú.</span><Btn kind="pri" disabled={publicando} onClick={publicarUber}>{publicando ? "Publicando…" : "Publicar en Uber Eats"}</Btn></div>}
          <div className="tp-cats">
            <button type="button" className={cat === "todas" ? "is-on" : ""} onClick={() => set({ categoria: null }, true)}>Todas<small>{prods.length}</small></button>
            {catsUsadas.map((c) => <button type="button" key={c.id} className={cat === c.id ? "is-on" : ""} onClick={() => set({ categoria: c.id }, true)}>{c.name}<small>{prods.filter((p) => p.categoryId === c.id).length}</small></button>)}
          </div>
          <div className="tp-swipe tp-mob-b">Desliza la tabla hacia el lado para ver todos los canales →</div>
          <div className="tp-tab"><div className="tp-sc"><table>
            <thead><tr><th className="tp-st">Producto</th><th>Precio base</th>{canales.map((c) => <th key={c}>{CL[c]}</th>)}</tr></thead>
            {grupos.map(([c, l]) => <tbody key={c.id}>
              <tr className="tp-gr"><td className="tp-st">{c.name}<span>{l.length}</span></td><td colSpan={canales.length + 1} /></tr>
              {l.map((p) => <tr key={p.id} className={p.estado === "oculto" ? "tp-dim" : ""}>
                <td className="tp-st"><b className="tp-nom">{p.name}</b></td>
                <td><Celda base valor={p.price} placeholder="" etiqueta={`Precio base de ${p.name}`} onGuardar={(v) => guardarBase(p, v)} /></td>
                {canales.map((k) => <td key={k}>{!p.canales[k]
                  ? <span className="tp-oc" title={`Este producto está oculto en ${CL[k]}. Se cambia en Mi carta › Se ve en`} aria-label={`Oculto en ${CL[k]}`}><Lock />Oculto</span>
                  : EDITABLE.includes(k)
                    ? <Celda valor={propio(p, k)} placeholder={miles(baseDe(p, k))} etiqueta={`${p.name} en ${CL[k]}`} onGuardar={(v) => guardarCanal(p, k, v)} />
                    : <span className="tp-fija" title={`En ${CL[k]} se usa el precio base: se podrá cambiar cuando se conecte ${CL[k]}.`}>{fmt(p.price)}</span>}</td>)}
              </tr>)}
            </tbody>)}
          </table></div></div>
          <p className="tp-nota">Celda vacía = ese canal usa el precio base. «Oculto» es solo informativo: el producto no se muestra en ese canal y se cambia en Mi carta › Se ve en.{canales.includes("app") && " En la App, vacío = usa el precio de la tienda; un precio propio de la App manda sobre ofertas y happy hours y el producto sale en «Exclusivo de la APP»."}{hayFijos && ` ${canales.filter((c) => !EDITABLE.includes(c)).map((c) => CL[c]).join(", ")} usa el precio base hasta que se conecte.`}</p>
        </>}

      {ajustar && data && <Ajustar rid={rid} data={data} sp={sp!} set={set} onClose={() => set({ ajustar: null, cambio: null, cuanto: null, productos: null, redondeo: null, revisar: null })}
        onListo={(t, uber) => { avisar(t); if (uber) setUberPend(true); cargar(); }} />}
      <Toast text={toast} />
    </div>
  );
}

/** Celda de precio: se guarda al salir o con Enter; borde verde un instante si quedó guardada. */
function Celda({ valor, placeholder, etiqueta, base, onGuardar }: { valor: number | null; placeholder: string; etiqueta: string; base?: boolean; onGuardar: (v: number | null) => Promise<boolean> }) {
  const [txt, setTxt] = useState(valor != null ? miles(valor) : "");
  const [ok, setOk] = useState(false);
  const foco = useRef(false);
  useEffect(() => { if (!foco.current) setTxt(valor != null ? miles(valor) : ""); }, [valor]);
  async function salir() {
    foco.current = false;
    const v = num(txt);
    if (v === valor || (v == null && valor == null)) { setTxt(valor != null ? miles(valor) : ""); return; }
    const g = await onGuardar(v);
    if (g) { setOk(true); setTimeout(() => setOk(false), 1200); } else setTxt(valor != null ? miles(valor) : "");
  }
  return (
    <label className={`tp-ce${base ? " base" : valor != null ? " own" : ""}${ok ? " ok" : ""}`}><span>$</span>
      <input inputMode="numeric" value={txt} placeholder={placeholder} aria-label={etiqueta}
        onFocus={() => { foco.current = true; }} onBlur={salir}
        onChange={(e) => { const v = num(e.target.value); setTxt(v != null ? miles(v) : ""); }}
        onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") { setTxt(valor != null ? miles(valor) : ""); foco.current = false; (e.target as HTMLInputElement).blur(); } }} /></label>
  );
}

// ── Subir o bajar precios (panel lateral con dirección propia) ──
const CAMBIOS: [string, string][] = [["subir-pct", "Subir %"], ["bajar-pct", "Bajar %"], ["subir-monto", "Subir $"], ["bajar-monto", "Bajar $"]];
function Ajustar({ rid, data, sp, set, onClose, onListo }: { rid: string; data: Data; sp: URLSearchParams; set: (p: Record<string, string | null>, push?: boolean) => void; onClose: () => void; onListo: (t: string, uber: boolean) => void }) {
  // Canales que se pueden ajustar: los activos del local con precio propio editable.
  const opcionesCanal = data.canalesActivos.filter((c) => c in CL && EDITABLE.includes(c));
  const pedido = sp.get("ajustar") as Canal | null;
  const canal: Canal | "base" = pedido && opcionesCanal.includes(pedido) ? pedido : "base";
  const cambio = CAMBIOS.some((c) => c[0] === sp.get("cambio")) ? sp.get("cambio")! : "subir-pct";
  const cuantoUrl = sp.get("cuanto") || "";
  const productos = sp.get("productos") || "todas";
  const redondeo = Number(sp.get("redondeo") ?? "10") || 0;
  const revisar = sp.get("revisar") === "1";
  const [cuanto, setCuanto] = useState(cuantoUrl);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { setCuanto(cuantoUrl); }, [cuantoUrl]);
  const pct = cambio.endsWith("pct");
  const signo = cambio.startsWith("subir") ? 1 : -1;
  const cats = data.categorias.filter((c) => data.productos.some((p) => p.categoryId === c.id));

  const filas = useMemo(() => {
    const n = Number(cuantoUrl.replace(",", ".")) || 0;
    return data.productos
      .filter((p) => (productos === "todas" || p.categoryId === productos) && (canal === "base" || p.canales[canal]))
      .map((p) => {
        const antes = canal === "base" ? p.price : propio(p, canal) ?? baseDe(p, canal);
        let d = pct ? antes * (1 + (signo * n) / 100) : antes + signo * n;
        if (redondeo) d = Math.round(d / redondeo) * redondeo;
        return { p, antes, despues: Math.max(0, Math.round(d)) };
      });
  }, [data, cuantoUrl, productos, canal, pct, signo, redondeo]);
  const cambian = filas.filter((f) => f.despues !== f.antes);
  const malos = filas.filter((f) => f.despues <= 0);

  function ver() {
    setError(null);
    const n = Number(cuanto.replace(",", "."));
    if (!cuanto.trim() || !(n > 0)) return setError(pct ? "Escribe cuánto porcentaje (ej: 10)" : "Escribe cuántos pesos (ej: 500)");
    if (pct && signo < 0 && n >= 100) return setError("No se puede bajar 100% o más");
    set({ cuanto: String(n), revisar: "1" }, true);
  }
  async function guardar() {
    if (malos.length) return setError("Algún precio queda en $0 o menos. Cambia el monto.");
    setGuardando(true); setError(null);
    let ok = 0;
    if (canal === "base" || canal === "uber") {
      const campo = canal === "uber" ? "uberEatsPrice" : "price";
      const cola = [...cambian];
      const trabajador = async () => { for (let f = cola.shift(); f; f = cola.shift()) { try { await putDish(f.p.id, { [campo]: canal === "uber" && f.despues === f.p.price ? null : f.despues }); ok++; } catch { /* se informa abajo */ } } };
      await Promise.all(Array.from({ length: 4 }, trabajador));
    } else {
      // Menú, tienda, App, WhatsApp o POS: todo en una sola llamada (de a 200 por si la carta es muy larga).
      // Si queda igual al precio base se guarda vacío (= usa el base).
      const lista = cambian.map((f) => ({ dishId: f.p.id, precio: f.despues === baseDe(f.p, canal) ? null : f.despues }));
      for (let i = 0; i < lista.length; i += 200) {
        const parte = lista.slice(i, i + 200);
        try { await patchPrecios(rid, canal, parte); ok += parte.length; } catch { /* se informa abajo */ }
      }
    }
    setGuardando(false);
    onListo(ok === cambian.length ? `${ok} precio${ok === 1 ? "" : "s"} cambiado${ok === 1 ? "" : "s"}` : `Se cambiaron ${ok} de ${cambian.length}; revisa y vuelve a intentar`, canal === "uber");
    onClose();
  }

  const nombreProd = productos === "todas" ? `Todos (${data.productos.length})` : cats.find((c) => c.id === productos)?.name || "Todos";
  return (
    <Panel open onClose={onClose} title="Subir o bajar precios"
      footer={revisar
        ? <><Btn onClick={() => set({ revisar: null })}>Volver</Btn><Btn kind="pri" disabled={guardando || !cambian.length} onClick={guardar}>{guardando ? "Guardando…" : `Guardar ${cambian.length} precio${cambian.length === 1 ? "" : "s"}`}</Btn></>
        : <><Btn onClick={onClose}>Cancelar</Btn><Btn kind="pri" onClick={ver}>Ver cómo quedan</Btn></>}>
      {!revisar ? <>
        <div className="q-sec"><p className="tp-lead">Cambia varios precios de una vez. Ves cómo quedan antes de guardar.</p>
          <div className="q-f"><label>Canal</label><select value={canal} onChange={(e) => set({ ajustar: e.target.value })}>
            <option value="base">Precio base (todos los canales que lo usan)</option>{opcionesCanal.map((c) => <option key={c} value={c}>{CL[c]}</option>)}</select></div>
          <div className="tp-g2">
            <div className="q-f"><label>Cambio</label><select value={cambio} onChange={(e) => set({ cambio: e.target.value === "subir-pct" ? null : e.target.value })}>{CAMBIOS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
            <div className="q-f"><label>Cuánto</label><span className="tp-in">{!pct && <i>$</i>}<input inputMode="decimal" value={cuanto} placeholder={pct ? "10" : "500"} onChange={(e) => setCuanto(e.target.value.replace(/[^\d,.]/g, ""))} onKeyDown={(e) => { if (e.key === "Enter") ver(); }} />{pct && <i>%</i>}</span></div>
          </div>
          <div className="q-f"><label>Productos</label><select value={productos} onChange={(e) => set({ productos: e.target.value === "todas" ? null : e.target.value })}>
            <option value="todas">Todos ({data.productos.length})</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
          <div className="q-f" style={{ marginBottom: 0 }}><label>Redondear</label><select value={String(redondeo)} onChange={(e) => set({ redondeo: e.target.value === "10" ? null : e.target.value })}>
            <option value="10">A $10</option><option value="100">A $100</option><option value="0">Sin redondear</option></select></div>
          {canal !== "base" && <small className="q-hint">Se calcula sobre el precio que hoy tiene cada producto en {CL[canal]} (o {canal === "app" ? "el de la tienda" : "el base"}, si no tiene uno propio). Los ocultos en {CL[canal]} no cambian.</small>}
        </div>
      </> : <>
        <div className="q-sec"><p className="tp-lead"><b>{CAMBIOS.find((c) => c[0] === cambio)![1].replace("%", `${cuantoUrl}%`).replace("$", fmt(Number(cuantoUrl)))}</b> · {canal === "base" ? "Precio base" : CL[canal]} · {nombreProd}</p>
          {!cambian.length ? <p className="mc-mut" style={{ padding: 0 }}>Con este cambio ningún precio cambia.</p>
            : <div className="tp-rev">{cambian.map((f) => <div key={f.p.id} className="tp-rr"><b>{f.p.name}</b><span><s>{fmt(f.antes)}</s><ArrowRight /><em>{fmt(f.despues)}</em></span></div>)}</div>}
          {canal === "uber" && !!cambian.length && <small className="q-hint">Después publica tu menú en Uber Eats para que se vean.</small>}
        </div>
      </>}
      {error && <p className="q-err">{error}</p>}
    </Panel>
  );
}

function Estilos() {
  return <style>{`
    .tp-mob,.tp-mob-b{display:none}
    .tp-leg{display:flex;flex-wrap:wrap;gap:6px 16px;font-size:12.5px;color:var(--ink2);margin:0 0 12px}.tp-leg span{display:flex;align-items:center;gap:6px}
    .tp-leg i{width:14px;height:14px;border-radius:4px;border:1px solid var(--pline);background:#fff}.tp-leg i.lo{background:var(--amber-tint);border-color:#FBD786}.tp-leg i.ln{border-style:dashed;background:#F5F4F1;border-color:#CFCAC0}
    .tp-pub{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:12px}
    .tp-cats{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 14px}
    .q .tp-cats button{display:inline-flex;align-items:center;gap:6px;padding:6px 12px;border-radius:999px;background:#fff;box-shadow:inset 0 0 0 1px var(--pline);font-size:13px;font-weight:600;color:var(--ink2);white-space:nowrap}
    .q .tp-cats button small{font:500 11px var(--mono);color:var(--mute)}
    .q .tp-cats button.is-on{box-shadow:inset 0 0 0 1.5px var(--amber);color:var(--ink);background:var(--amber-tint2)}
    .tp-tab{position:relative;background:#fff;border:1px solid var(--line);border-radius:14px}
    .tp-sc{overflow-x:auto;-webkit-overflow-scrolling:touch;border-radius:14px}
    .tp-tab table{width:100%;border-collapse:collapse;font-size:13.5px}
    .tp-tab th{font-size:12px;font-weight:600;color:var(--ink3);padding:10px 6px;border-bottom:1px solid var(--line);text-align:center;white-space:nowrap}
    .tp-tab td{padding:8px 6px;border-top:1px solid #F3F1EC;text-align:center;vertical-align:middle}
    .tp-tab .tp-st{position:sticky;left:0;z-index:1;background:#fff;box-shadow:1px 0 0 #EFEDE8;text-align:left;padding-left:16px;padding-right:12px}
    .tp-gr td,.tp-tab .tp-gr .tp-st{background:#FAF9F7;font:600 10.5px var(--mono);letter-spacing:.06em;text-transform:uppercase;color:var(--ink3);padding-top:7px;padding-bottom:7px}
    .tp-gr span{margin-left:8px;color:var(--mute)}
    .tp-nom{font-size:14px;font-weight:600;display:block}
    .tp-ce{display:inline-flex;align-items:center;gap:2px;border:1px solid var(--pline);border-radius:9px;background:#fff;padding:0 8px;height:34px;width:104px;transition:border-color .12s,box-shadow .12s;cursor:text}
    .tp-ce span{font:600 13px var(--mono);color:var(--mute)}
    .q .tp-ce input{width:100%;min-width:0;border:0;outline:0;background:none;font:700 13px var(--mono);color:var(--ink);text-align:right;padding:0}
    .q .tp-ce input::placeholder{color:#B5B0A6;font-weight:500}
    .tp-ce:hover{border-color:#C4BFB4}.tp-ce:focus-within{border-color:var(--amber);box-shadow:0 0 0 3px var(--amber-tint2)}
    .tp-ce.own{background:var(--amber-tint2);border-color:#FBD786}.q .tp-ce.own input{color:#8A5A00}
    .tp-ce.base{background:#FAF9F7}
    .tp-ce.ok{border-color:#16A34A;box-shadow:0 0 0 3px #DCFCE7}
    .tp-fija{display:inline-flex;align-items:center;justify-content:flex-end;gap:2px;width:104px;height:34px;padding:0 9px;border:1px solid transparent;border-radius:9px;background:none;font:500 13px var(--mono);color:#A8A399;cursor:default}
    .tp-oc{display:inline-flex;align-items:center;justify-content:center;gap:5px;width:104px;height:34px;font-size:12px;font-weight:600;color:#8A847A;border:1px dashed #CFCAC0;border-radius:9px;background:#F5F4F1;white-space:nowrap;cursor:not-allowed}
    .tp-oc svg{width:12px;height:12px}
    .tp-dim .tp-nom{color:var(--ink3)}.tp-dim .tp-ce:not(.base),.tp-dim .tp-oc,.tp-dim .tp-fija{opacity:.55}
    .tp-nota{font-size:12.5px;color:var(--ink3);margin:12px 2px 0;line-height:1.5}
    .tp-swipe{font-size:12.5px;color:var(--ink3);margin:-4px 0 8px}
    .tp-lead{color:var(--ink2);margin:0 0 14px;font-size:14px;line-height:1.5}
    .tp-g2{display:grid;grid-template-columns:1fr 1fr;gap:10px}
    .tp-in{display:flex;align-items:center;gap:4px;border:1px solid var(--pline);border-radius:10px;padding:0 12px;background:#fff}
    .tp-in:focus-within{border-color:var(--amber);box-shadow:0 0 0 4px var(--amber-tint2)}
    .tp-in i{font-style:normal;font:600 14px var(--mono);color:var(--mute)}
    .q .q-f .tp-in input{border:0!important;box-shadow:none!important;padding:10px 0;font:700 14.5px var(--mono);text-align:right}
    .tp-rev{border:1px solid var(--line);border-radius:12px;overflow:hidden}
    .tp-rr{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 14px;border-top:1px solid #F3F1EC;font-size:14px}.tp-rr:first-child{border-top:0}
    .tp-rr b{font-weight:600;min-width:0}
    .tp-rr span{display:inline-flex;align-items:center;gap:6px;font:600 13px var(--mono);white-space:nowrap}.tp-rr s{color:var(--mute);font-weight:500}.tp-rr svg{width:13px;height:13px;color:var(--mute)}
    .tp-rr em{font-style:normal;color:#8A5A00;background:var(--amber-tint2);padding:2px 7px;border-radius:6px}
    @media(max-width:760px){
      .tp-dsk{display:none}.tp-mob{display:inline}.tp-mob-b{display:block}
      .tp-cats{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none;margin:0 -16px 12px;padding:0 16px 2px}.tp-cats::-webkit-scrollbar{display:none}
      .tp-tab .tp-st{width:150px;min-width:150px;max-width:150px;padding-left:12px}
      .tp-nom{font-size:13.5px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;white-space:normal}
      .tp-tab::after{content:'';position:absolute;top:1px;right:1px;bottom:1px;width:28px;border-radius:0 14px 14px 0;background:linear-gradient(90deg,rgba(255,255,255,0),#fff);pointer-events:none}
      .tp-pub .q-btn{width:100%;justify-content:center}
    }
  `}</style>;
}
