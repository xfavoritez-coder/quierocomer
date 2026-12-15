"use client";
// Mi carta › Ofertas v2 (004 · prototipo v53, sin «Sugeridas»). Misma API que AdminPromos (promocionesPage):
// GET/POST/PUT /api/admin/promotions con los mismos cuerpos (eliminar = PUT status DELETED; copiar = POST action copy).
// La gráfica se sube como hoy: POST /api/upload (folder general) y se guarda como promoType "graphic".
// Dirección: /panel/menus?tab=ofertas [&ver=activas|pausadas] y el editor en &oferta=<id>|nueva [&tipo=grafica].
// Lo que el modelo NO guarda (horario por hora, canales por oferta, «al tocarla lleva a») no se muestra.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Plus, Clock, Utensils, ImageIcon, CalendarDays, Upload } from "lucide-react";
import { useAdminSession } from "@/lib/admin/useAdminSession";
import { toChileDateStr } from "@/lib/promoDates";
import { Btn, Empty, Panel, Toast, V2Styles, fmt } from "@/components/v2/ui";
import { Buscador, Confirmar, DIAS, EstilosComun, diasTxt, subirImagen, useCarta, useUrl, type CartaProd } from "./comun";

import CargaQC from "@/components/v2/CargaQC";
type PDish = { id: string; name: string; price: number; photos?: string[] };
type Promo = {
  id: string; restaurantId: string; name: string; description: string | null; status: string; promoType?: string;
  imageUrl?: string | null; thumbUrl?: string | null; dishId?: string | null; promoName?: string | null;
  promoPrice?: number | null; originalPrice?: number | null; daysOfWeek?: number[]; validFrom?: string | null; validUntil?: string | null;
  dishes?: PDish[]; dish?: PDish | null;
};
type Plato = { id: string; name: string; price: number; foto: string | null };

const API = "/api/admin/promotions";
async function reqJson(method: string, body: object) {
  const r = await fetch(API, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "No se pudo guardar");
  return d;
}
const esGrafica = (p: Promo) => p.promoType === "graphic";
const ahorroPct = (normal: number | null | undefined, oferta: number | null | undefined) => (normal && oferta && oferta < normal ? Math.round((1 - oferta / normal) * 100) : null);
const fechaCorta = (s: string) => new Date(s).toLocaleDateString("es-CL", { day: "numeric", month: "short", timeZone: "America/Santiago" }).replace(".", "");
function vigencia(p: Promo) {
  const now = Date.now();
  if (p.validUntil && new Date(p.validUntil).getTime() < now) return `Terminó el ${fechaCorta(p.validUntil)}`;
  if (p.validFrom && new Date(p.validFrom).getTime() > now) return `Desde el ${fechaCorta(p.validFrom)}${p.validUntil ? ` al ${fechaCorta(p.validUntil)}` : ""}`;
  if (p.validUntil) return `Hasta el ${fechaCorta(p.validUntil)}`;
  return null;
}
// Una oferta con fecha de término ya pasada: no corre aunque su status siga en ACTIVE
// (syncDishDiscounts ya la ignora). Se muestra como «Vencida», no como activa.
const vencida = (p: Promo) => !!p.validUntil && new Date(p.validUntil).getTime() < Date.now();
const platosDe = (p: Promo): PDish[] => (p.dishes?.length ? p.dishes : p.dish ? [p.dish] : []);

function Miniatura({ fotos, imagen, grafica, chica }: { fotos: (string | null | undefined)[]; imagen?: string | null; grafica: boolean; chica?: boolean }) {
  const f = fotos.filter(Boolean) as string[];
  const cls = `of-mini${chica ? " chica" : ""}`;
  if (grafica && imagen) return <span className={cls}><img src={imagen} alt="" /></span>;
  if (!grafica && f.length >= 2) return <span className={`${cls} dos`}><img src={f[0]} alt="" /><img src={f[1]} alt="" /></span>;
  if (!grafica && f.length === 1) return <span className={cls}><img src={f[0]} alt="" /></span>;
  return <span className={`${cls} vacia`}>{grafica ? <ImageIcon /> : <Utensils />}</span>;
}

export default function Ofertas() {
  const { selectedRestaurantId: rid, restaurants } = useAdminSession();
  const { cats, prods } = useCarta(rid);
  const { sp, set } = useUrl();
  const [lista, setLista] = useState<Promo[] | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const avisar = (t: string) => { setToast(t); setTimeout(() => setToast(null), 2600); };

  const cargar = useCallback(async () => {
    if (!rid) return;
    const d = await fetch(`${API}?restaurantId=${rid}`).then((r) => r.json()).catch(() => null);
    // Las «Sugeridas» (status SUGGESTED) no se muestran en el diseño nuevo.
    setLista(((d?.promotions || []) as Promo[]).filter((p) => p.status === "ACTIVE" || p.status === "PAUSED"));
  }, [rid]);
  useEffect(() => { cargar(); }, [cargar]);

  const ver = sp?.get("ver") || "todas";
  const abierto = sp?.get("oferta") || null;
  const cuenta = {
    todas: lista?.length || 0,
    activas: lista?.filter((p) => p.status === "ACTIVE" && !vencida(p)).length || 0,
    pausadas: lista?.filter((p) => p.status === "PAUSED" && !vencida(p)).length || 0,
    vencidas: lista?.filter((p) => vencida(p)).length || 0,
  };
  const filtradas = useMemo(() => (lista || []).filter((p) =>
    ver === "activas" ? p.status === "ACTIVE" && !vencida(p)
    : ver === "pausadas" ? p.status === "PAUSED" && !vencida(p)
    : ver === "vencidas" ? vencida(p)
    : true), [lista, ver]);
  const actual = abierto && abierto !== "nueva" ? lista?.find((p) => p.id === abierto) || null : null;

  async function activar(p: Promo, v: boolean) {
    setLista((l) => l && l.map((x) => (x.id === p.id ? { ...x, status: v ? "ACTIVE" : "PAUSED" } : x)));
    try { await reqJson("PUT", { id: p.id, status: v ? "ACTIVE" : "PAUSED" }); avisar(v ? `«${p.name}» activa` : `«${p.name}» en pausa`); }
    catch { avisar("No se pudo cambiar"); cargar(); }
  }

  if (!rid) return null;
  return (
    <div className="q">
      <V2Styles /><EstilosComun /><Estilos />
      <div className="mc-hd"><div style={{ flex: 1, minWidth: 0 }}><h1>Ofertas</h1>
        <p className="q-lead">Combos y precios especiales que se ven en tu menú, tu tienda y el punto de venta.</p></div>
        <div className="mc-hd-a"><Btn kind="pri" onClick={() => set({ oferta: "nueva", tipo: null }, true)}><Plus />Nueva oferta</Btn></div></div>

      <div className="of-fil">{([["todas", "Todas"], ["activas", "Activas"], ["pausadas", "Pausadas"], ...(cuenta.vencidas ? [["vencidas", "Vencidas"] as const] : [])] as const).map(([kk, l]) =>
        <button key={kk} type="button" className={ver === kk ? "is-on" : ""} onClick={() => set({ ver: kk === "todas" ? null : kk })}>{l}<small>{cuenta[kk]}</small></button>)}</div>

      {!lista && <CargaQC enPagina />}
      {lista && !lista.length && <Empty title="Todavía no tienes ofertas" text="Por ejemplo, un plato a precio especial los martes, o tu propio flyer de verano." action={<Btn kind="pri" onClick={() => set({ oferta: "nueva" }, true)}><Plus />Crear la primera</Btn>} />}
      {lista && !!lista.length && !filtradas.length && <div className="q-box mc-mut">No hay ofertas {ver === "activas" ? "activas" : ver === "vencidas" ? "vencidas" : "en pausa"}.</div>}

      <div className="of-grid">{filtradas.map((p) => {
        const ds = platosDe(p), g = esGrafica(p), vc = vencida(p), on = p.status === "ACTIVE" && !vc, pct = ahorroPct(p.originalPrice, p.promoPrice), vg = vigencia(p);
        return (
          <div key={p.id} className={`of-card${on ? "" : " off"}`} role="button" tabIndex={0} onClick={() => set({ oferta: p.id }, true)} onKeyDown={(e) => { if (e.key === "Enter") set({ oferta: p.id }, true); }}>
            <div className="of-top"><Miniatura fotos={ds.map((d) => d.photos?.[0])} imagen={p.thumbUrl || p.imageUrl} grafica={g} />
              <span className="of-tx"><b>{p.name}</b><small>{g ? "Oferta con tu propia gráfica" : ds.length ? ds.map((d) => d.name).join(" + ") : "Sin platos"}</small>
                {p.promoPrice != null && <span className="of-pr"><strong>{fmt(p.promoPrice)}</strong>{p.originalPrice != null && p.originalPrice > p.promoPrice && <s>{fmt(p.originalPrice)}</s>}{pct != null && <em>−{pct}%</em>}</span>}</span></div>
            <div className="of-pie"><span><Clock />{diasTxt(p.daysOfWeek || [])}</span>{vg && <span><CalendarDays />{vg}</span>}
              {vc ? <span className="of-venc">Vencida</span>
                : <button type="button" role="switch" aria-checked={on} aria-label={`Activar ${p.name}`} className={`q-swb${on ? " on" : ""}`} onClick={(e) => { e.stopPropagation(); activar(p, !on); }} />}</div>
          </div>);
      })}</div>

      {(abierto === "nueva" || actual) && <Editor key={abierto!} p={actual} rid={rid} restaurants={restaurants || []} cats={cats} prods={prods} tipoUrl={sp?.get("tipo") === "grafica" ? "graphic" : "product"}
        onTipo={(t) => set({ tipo: t === "graphic" ? "grafica" : null })} onClose={() => set({ oferta: null, tipo: null })}
        onListo={(t) => { avisar(t); cargar(); }} onAbrir={(id) => { cargar().then(() => set({ oferta: id, tipo: null })); }} />}
      <Toast text={toast} />
    </div>
  );
}

function Editor({ p, rid, restaurants, cats, prods, tipoUrl, onTipo, onClose, onListo, onAbrir }: {
  p: Promo | null; rid: string; restaurants: { id: string; name: string; slug: string }[]; cats: { id: string; name: string }[]; prods: CartaProd[];
  tipoUrl: "product" | "graphic"; onTipo: (t: "product" | "graphic") => void; onClose: () => void; onListo: (t: string) => void; onAbrir: (id: string) => void;
}) {
  const tipo: "product" | "graphic" = p ? (esGrafica(p) ? "graphic" : "product") : tipoUrl;
  const fotoDe = (id: string, d?: PDish) => d?.photos?.[0] || prods.find((x) => x.id === id)?.foto || null;
  const [nombre, setNombre] = useState(p?.name || "");
  const [desc, setDesc] = useState(p?.description || "");
  const [platos, setPlatos] = useState<Plato[]>(p ? platosDe(p).map((d) => ({ id: d.id, name: d.name, price: d.price, foto: fotoDe(d.id, d) })) : []);
  const [promoName, setPromoName] = useState(p?.promoName || "");
  const [precio, setPrecio] = useState(p?.promoPrice != null ? String(p.promoPrice) : "");
  const [dias, setDias] = useState<number[]>(p?.daysOfWeek || []);
  const [desde, setDesde] = useState(toChileDateStr(p?.validFrom || null));
  const [hasta, setHasta] = useState(toChileDateStr(p?.validUntil || null));
  const [imagen, setImagen] = useState<string>(p?.imageUrl || "");
  const [subiendo, setSubiendo] = useState(false);
  const [buscando, setBuscando] = useState(false);
  const [borrar, setBorrar] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [destinos, setDestinos] = useState<string[]>([]);
  const [copia, setCopia] = useState<{ ok: boolean; text: string } | null>(null);
  const [copiando, setCopiando] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const normal = platos.reduce((s, x) => s + (x.price || 0), 0);
  const oferta = Number(precio.replace(/\D/g, "")) || 0;
  const pct = ahorroPct(normal, oferta);
  const varios = platos.length > 1;

  function payload() {
    const base = { name: nombre.trim(), description: desc.trim() || null, daysOfWeek: dias, validFrom: desde || null, validUntil: hasta || null };
    if (tipo === "graphic") return { ...base, imageUrl: imagen || null };
    const ids = platos.map((x) => x.id);
    const dishId = ids.length === 1 ? ids[0] : p?.dishId && ids.includes(p.dishId) ? p.dishId : null;
    return { ...base, dishIds: ids, dishId, promoName: ids.length === 1 ? promoName.trim() || null : p?.promoName ?? null, promoPrice: oferta || null, originalPrice: normal || null };
  }
  function validar(): string | null {
    if (!nombre.trim()) return "Ponle un nombre a la oferta";
    if (desde && hasta && desde > hasta) return "La fecha de término tiene que ser después de la de inicio";
    if (tipo === "graphic") return imagen ? null : "Sube la imagen de tu oferta";
    if (!platos.length) return "Agrega el plato de la oferta";
    if (!oferta) return "Escribe el precio de oferta";
    if (oferta >= normal) return "El precio de oferta tiene que ser menor que el precio normal";
    return null;
  }
  async function crear(nombreFinal: string) {
    const body = { ...payload(), name: nombreFinal, restaurantId: rid, promoType: tipo, ...(tipo === "graphic" ? { thumbUrl: imagen } : {}) };
    const d = await reqJson("POST", body);
    return d.promotion as Promo;
  }
  async function guardar() {
    setError(null);
    const e = validar(); if (e) return setError(e);
    setGuardando(true);
    try {
      if (p) { await reqJson("PUT", { id: p.id, ...payload() }); onListo("Cambios guardados"); onClose(); }
      else { await crear(nombre.trim()); onListo("Oferta creada"); onClose(); }
    } catch (x) { setError((x as Error).message); }
    setGuardando(false);
  }
  async function duplicar() {
    const e = validar(); if (e) return setError(e);
    try {
      const n = await crear(`${nombre.trim()} (copia)`);
      await reqJson("PUT", { id: n.id, status: "PAUSED" }); // la copia parte en pausa para no cobrar dos ofertas a la vez
      onListo("Copia creada en pausa"); onAbrir(n.id);
    } catch (x) { setError((x as Error).message); }
  }
  async function eliminar() {
    try { await reqJson("PUT", { id: p!.id, status: "DELETED" }); onListo("Oferta eliminada"); onClose(); } catch (x) { setError((x as Error).message); setBorrar(false); }
  }
  async function copiar() {
    if (!p || !destinos.length) return;
    setCopiando(true); setCopia(null);
    try {
      const d = await reqJson("POST", { action: "copy", promoId: p.id, targetRestaurantIds: destinos });
      const nom = (id: string) => restaurants.find((r) => r.id === id)?.name || id;
      const lineas = (d.results || []).map((r: { restaurantId: string; ok: boolean; replaced?: boolean; missing?: string[]; error?: string }) =>
        r.ok ? `✓ ${nom(r.restaurantId)}: ${r.replaced ? "actualizada" : "copiada"}${r.missing?.length ? ` (falta: ${r.missing.join(", ")})` : ""}` : `✗ ${nom(r.restaurantId)}: ${r.error || "no se pudo"}`);
      setCopia({ ok: !!d.ok, text: lineas.join("\n") }); if (d.ok) setDestinos([]);
    } catch (x) { setCopia({ ok: false, text: (x as Error).message }); }
    setCopiando(false);
  }
  async function subir(f: File) {
    setSubiendo(true); setError(null);
    try { setImagen(await subirImagen(f)); } catch (x) { setError((x as Error).message); }
    setSubiendo(false);
  }
  const otras = restaurants.filter((r) => r.id !== (p?.restaurantId || rid));
  const etiqueta = (r: { name: string; slug: string }) => (restaurants.filter((x) => x.name === r.name).length > 1 ? `${r.name} · ${r.slug}` : r.name);

  return (
    <Panel open onClose={onClose} title={p ? p.name : "Nueva oferta"}
      footer={<><Btn onClick={onClose}>Cancelar</Btn><Btn kind="pri" disabled={guardando || subiendo} onClick={guardar}>{guardando ? "Guardando…" : p ? "Guardar" : "Crear oferta"}</Btn></>}>
      {!p && <div className="q-sec"><h4>¿Qué tipo de oferta?</h4>
        <div className="of-tipos">
          <button type="button" className={tipo === "product" ? "is-on" : ""} onClick={() => onTipo("product")}><Utensils /><b>Precio especial</b><small>Eliges un plato y le pones un precio.</small></button>
          <button type="button" className={tipo === "graphic" ? "is-on" : ""} onClick={() => onTipo("graphic")}><ImageIcon /><b>Con tu propia gráfica</b><small>Subes un flyer o una imagen.</small></button>
        </div></div>}

      <div className="q-sec">
        <div className="q-f"><label>Nombre</label><input value={nombre} placeholder={tipo === "graphic" ? "Ej: Promo de verano" : "Ej: Martes de Bowl"} onChange={(e) => setNombre(e.target.value)} /></div>
        <div className="q-f" style={{ marginBottom: 0 }}><label>Descripción <small>opcional</small></label><textarea rows={2} value={desc} placeholder="Lo que ve el cliente bajo el nombre" onChange={(e) => setDesc(e.target.value)} /></div>
      </div>

      {tipo === "product" ? <>
        <div className="q-sec"><h4>{varios ? "Platos de la oferta" : "Plato de la oferta"}</h4>
          {platos.map((x) => <div key={x.id} className="of-pl">{x.foto ? <img src={x.foto} alt="" /> : <span className="of-pl-v"><Utensils /></span>}<b>{x.name}</b><span>{fmt(x.price)}</span><button type="button" className="mc-lnk" onClick={() => setPlatos(platos.filter((y) => y.id !== x.id))}>Quitar</button></div>)}
          {!platos.length && (buscando ? <Buscador cats={cats} prods={prods} sinCats quitar={new Set()} placeholder="Busca un plato" onCerrar={() => setBuscando(false)}
            onProd={(x) => { setPlatos([{ id: x.id, name: x.name, price: x.price, foto: x.foto }]); setBuscando(false); }} />
            : <div className="mc-row" style={{ marginTop: 6 }}><Btn onClick={() => setBuscando(true)}><Plus />Agregar plato</Btn></div>)}
          {varios && <small className="q-hint">Esta oferta se creó con varios platos en la pantalla anterior. El precio de oferta se aplica a cada plato por separado, así que no se pueden agregar más.</small>}
          {platos.length === 1 && <div className="q-f" style={{ margin: "12px 0 0" }}><label>Nombre del plato mientras dura la oferta <small>opcional</small></label>
            <input value={promoName} placeholder={platos[0].name} onChange={(e) => setPromoName(e.target.value)} /><small className="q-hint">Vacío: se ve con su nombre de siempre.</small></div>}
        </div>

        <div className="q-sec"><h4>Precio</h4>
          <div className="q-g2">
            <div className="q-f" style={{ marginBottom: 0 }}><label>Precio normal</label><input value={normal ? fmt(normal) : ""} placeholder="—" readOnly className="of-ro" /></div>
            <div className="q-f" style={{ marginBottom: 0 }}><label>Precio de oferta</label><input inputMode="numeric" value={oferta ? fmt(oferta) : ""} placeholder="$0" onChange={(e) => setPrecio(e.target.value.replace(/\D/g, ""))} /></div>
          </div>
          {pct != null && <div className="of-ah"><span>El cliente ahorra</span><span><b>{fmt(normal - oferta)}</b><em>−{pct}%</em></span></div>}
          <small className="q-hint">El precio normal es {varios ? "la suma de los platos" : "el del plato"}. Se actualiza solo si cambias su precio.</small>
        </div>
      </> : <div className="q-sec"><h4>Gráfica</h4>
        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) subir(f); e.target.value = ""; }} />
        {imagen ? <div className="of-img"><img src={imagen} alt="" /><span><b>Imagen cargada</b><small>JPG, PNG o WebP</small></span><Btn onClick={() => fileRef.current?.click()} disabled={subiendo}>{subiendo ? "Subiendo…" : "Cambiar"}</Btn></div>
          : <button type="button" className="of-drop" disabled={subiendo} onClick={() => fileRef.current?.click()} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) subir(f); }}>
            <Upload /><b>{subiendo ? "Subiendo…" : "Sube tu imagen"}</b><small>JPG, PNG o WebP · hasta 10 MB · ideal 1080 × 1080</small></button>}
      </div>}

      <div className="q-sec"><h4>¿Cuándo?</h4>
        <div className="mc-dias">{DIAS.map(([d, l]) => <button key={d} type="button" className={dias.includes(d) ? "is-on" : ""} onClick={() => setDias(dias.includes(d) ? dias.filter((x) => x !== d) : [...dias, d])}>{l}</button>)}</div>
        <small className="q-hint" style={{ margin: "0 0 12px" }}>Si no eliges días, se ve todos los días.</small>
        <div className="q-g2">
          <div className="q-f" style={{ marginBottom: 0 }}><label>Desde el día <small>opcional</small></label><input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} /></div>
          <div className="q-f" style={{ marginBottom: 0 }}><label>Hasta el día <small>opcional</small></label><input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} /></div>
        </div>
        <small className="q-hint">Sin fechas, dura hasta que la pauses. Con la hora de Chile.</small>
      </div>

      <div className="q-sec"><h4>Así se ve en tu menú</h4>
        <div className="of-prev"><Miniatura chica fotos={platos.map((x) => x.foto)} imagen={imagen} grafica={tipo === "graphic"} />
          <span className="of-pv"><em>Oferta</em><b>{nombre.trim() || (tipo === "graphic" ? "Promo de verano" : "Tu oferta")}</b>{desc.trim() && <small>{desc.trim()}</small>}
            {tipo === "product" && oferta > 0 && <span className="of-pr"><strong>{fmt(oferta)}</strong>{normal > oferta && <s>{fmt(normal)}</s>}</span>}</span></div>
        {tipo === "product" && <small className="q-hint">El precio de oferta queda en el plato los días que corresponde, así se cobra igual en tu menú digital, tu tienda y el punto de venta.</small>}
      </div>

      {p && otras.length > 0 && <div className="q-sec"><h4>Copiar a otra sucursal</h4>
        <small className="q-hint" style={{ margin: "0 0 10px" }}>Crea la misma oferta en las sucursales que elijas, buscando el plato por su nombre. Si ya tiene una oferta con este nombre, se reemplaza. Guarda antes si hiciste cambios.</small>
        <div className="mc-dias">{otras.map((r) => { const on = destinos.includes(r.id); return <button key={r.id} type="button" className={on ? "is-on" : ""} onClick={() => setDestinos(on ? destinos.filter((x) => x !== r.id) : [...destinos, r.id])}>{etiqueta(r)}</button>; })}</div>
        <Btn disabled={!destinos.length || copiando} onClick={copiar}>{copiando ? "Copiando…" : destinos.length ? `Copiar a ${destinos.length} sucursal${destinos.length > 1 ? "es" : ""}` : "Copiar"}</Btn>
        {copia && <pre className={`of-copia${copia.ok ? "" : " mal"}`}>{copia.text}</pre>}
      </div>}

      {p && <div className="q-sec mc-row"><Btn onClick={duplicar}>Duplicar</Btn><Btn kind="danger" onClick={() => setBorrar(true)}>Eliminar oferta</Btn></div>}
      {error && <p className="q-err">{error}</p>}
      {borrar && <Confirmar titulo={`¿Eliminar «${p!.name}»?`} texto="Si es solo por un tiempo, mejor ponla en pausa con el interruptor de la tarjeta: así no la pierdes." si="Eliminar" onSi={eliminar} onNo={() => setBorrar(false)} />}
    </Panel>
  );
}

function Estilos() {
  return <style>{`
    .of-fil{display:flex;gap:6px;margin-bottom:14px;flex-wrap:wrap}
    .q .of-fil button{display:inline-flex;align-items:center;gap:6px;padding:7px 14px;border-radius:999px;border:1px solid transparent;font-size:13.5px;font-weight:600;color:var(--ink2)}
    .q .of-fil button small{font:500 11px var(--mono);color:var(--mute)}
    .q .of-fil button.is-on{border-color:#FBD786;background:#fff;color:#B45309}.q .of-fil button.is-on small{color:#B45309}
    .of-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:12px;align-items:start}
    .of-card{background:#fff;border:1px solid var(--line);border-radius:14px;padding:16px;cursor:pointer}
    .of-card:hover{border-color:#D6D3CD}.of-card.off .of-top{opacity:.55}
    .of-top{display:flex;gap:14px;align-items:flex-start}
    .of-mini{width:60px;height:60px;border-radius:12px;overflow:hidden;flex:none;display:flex;background:#F4F3F0}
    .of-mini.chica{width:68px;height:68px}
    .of-mini img{width:100%;height:100%;object-fit:cover;display:block}.of-mini.dos img{width:50%}.of-mini.dos img+img{border-left:2px solid #fff}
    .of-mini.vacia{background:#FFF1D1;color:#B45309;align-items:center;justify-content:center}.of-mini.vacia svg{width:22px;height:22px}
    .of-tx{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}.of-tx b{font-size:15.5px}.of-tx small{color:var(--ink3);font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .of-pr{display:flex;align-items:baseline;gap:8px;margin-top:6px;flex-wrap:wrap}.of-pr strong{font:700 16px var(--mono)}.of-pr s{color:var(--mute);font-size:13px}
    .of-pr em,.of-ah em{font-style:normal;font:700 11.5px var(--mono);color:#15803D;background:#ECFDF3;padding:2px 7px;border-radius:999px}
    .of-pie{display:flex;align-items:center;gap:14px;flex-wrap:wrap;border-top:1px solid #F1EFEA;margin-top:12px;padding-top:12px;font-size:13px;color:var(--ink3)}
    .of-pie span{display:inline-flex;align-items:center;gap:5px}.of-pie svg{width:14px;height:14px}.of-pie .q-swb{margin-left:auto}
    .q .of-venc{margin-left:auto;font:600 11.5px var(--mono);color:var(--mute);background:#F4F3F0;padding:3px 10px;border-radius:999px;letter-spacing:.02em}
    .of-tipos{display:grid;grid-template-columns:1fr 1fr;gap:10px}
    .q .of-tipos button{display:flex;flex-direction:column;align-items:flex-start;gap:4px;text-align:left;border:1px solid var(--pline);border-radius:12px;padding:14px;background:#fff}
    .q .of-tipos button svg{width:18px;height:18px;color:var(--ink2);margin-bottom:4px}.of-tipos small{color:var(--ink3);font-size:12.5px}
    .q .of-tipos button.is-on{border-color:#F0A640;box-shadow:0 0 0 3px var(--amber-tint2);background:#FFFCF6}
    .of-pl{display:flex;align-items:center;gap:12px;padding:9px 0;border-bottom:1px dashed #E7E5E0;font-size:14px}
    .of-pl img,.of-pl-v{width:34px;height:34px;border-radius:8px;object-fit:cover;flex:none}.of-pl-v{display:grid;place-items:center;background:#F4F3F0;color:var(--mute)}.of-pl-v svg{width:15px;height:15px}
    .of-pl b{flex:1;min-width:0}.of-pl>span:not(.of-pl-v){font:600 13px var(--mono);color:var(--ink2)}
    .q .of-ro{background:#FAF9F7!important;color:var(--ink3)!important}
    .of-ah{display:flex;justify-content:space-between;align-items:center;margin-top:12px;font-size:13.5px;color:var(--ink2)}.of-ah>span:last-child{display:flex;gap:8px;align-items:center}.of-ah b{font-family:var(--mono)}
    .q .of-drop{width:100%;display:flex;flex-direction:column;align-items:center;gap:4px;padding:26px 16px;border:1.5px dashed #D6D3CD;border-radius:12px;background:#FAF9F7;color:var(--ink)}
    .of-drop svg{width:20px;height:20px;color:var(--ink3)}.of-drop small{color:var(--ink3);font-size:12.5px}
    .of-img{display:flex;align-items:center;gap:12px;border:1px solid var(--line);border-radius:12px;padding:10px}
    .of-img img{width:64px;height:64px;border-radius:8px;object-fit:cover}.of-img>span{flex:1;display:flex;flex-direction:column}.of-img small{color:var(--ink3);font-size:12.5px}
    .of-prev{display:flex;gap:14px;align-items:center;border:1px solid var(--line);border-radius:12px;padding:12px}
    .of-pv{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
    .of-pv>em{align-self:flex-start;font:700 10px var(--mono);font-style:normal;letter-spacing:.06em;text-transform:uppercase;color:#8A5A00;background:#FFF1D1;padding:2px 7px;border-radius:6px;margin-bottom:2px}
    .of-prev b{font-size:15px}.of-prev small{color:var(--ink3);font-size:13px}
    .of-copia{white-space:pre-wrap;font:12.5px var(--mono);margin:10px 0 0;color:#15803D}.of-copia.mal{color:#B91C1C}
    @media(max-width:760px){.of-grid{grid-template-columns:1fr}.of-tipos{grid-template-columns:1fr}}
  `}</style>;
}
