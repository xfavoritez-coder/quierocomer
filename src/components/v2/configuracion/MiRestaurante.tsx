"use client";
// Configuración › Mi restaurante v2 (004 · «Configuración (general)»).
// Mismos campos y la misma API que /panel/configuracion/general (GET/PUT /api/admin/locales/[id]).
// Se quitó «Modo del panel» (claro/oscuro) y el idioma pasó a Mi perfil.
// La contraseña de Delifast pasó a Integraciones (solo si Delifast la rechaza). Los ajustes del Centro de
// pedidos siguen aquí hasta rediseñar Punto de venta › Configuración (dueño, 4 dic 2026).

import { useCallback, useEffect, useState } from "react";
import { Copy, ExternalLink } from "lucide-react";
import { useSessionContext } from "@/lib/admin/SessionContext";
import SubirFoto from "@/components/SubirFoto";
import AddressPicker from "@/components/admin/AddressPicker";
import CentroPedidosConfig from "@/components/ecommerce/CentroPedidosConfig";
import { Btn, Toast, V2Styles, initials } from "@/components/v2/ui";

import CargaQC from "@/components/v2/CargaQC";
const DIETAS: [string, string][] = [["OMNIVORE", "Omnívoro"], ["VEGETARIAN", "Vegetariano"], ["VEGAN", "Vegano"]];

type Datos = {
  name: string; description: string; logoUrl: string; dietType: string; address: string; addressDetail: string; lat: number | null; lng: number | null;
  phone: string; whatsapp: string; googleMapsUrl: string; instagram: string; tiktok: string; facebook: string; youtube: string; website: string;
  slug: string; cartaAccentColor: string | null; cartaColorMode: "LIGHT" | "DARK";
};
const VACIO: Datos = { name: "", description: "", logoUrl: "", dietType: "OMNIVORE", address: "", addressDetail: "", lat: null, lng: null, phone: "", whatsapp: "", googleMapsUrl: "", instagram: "", tiktok: "", facebook: "", youtube: "", website: "", slug: "", cartaAccentColor: null, cartaColorMode: "LIGHT" };

export default function MiRestaurante() {
  const session = useSessionContext();
  const rid = session?.selectedRestaurantId || null;
  const [d, setD] = useState<Datos>(VACIO);
  const [orig, setOrig] = useState<Datos>(VACIO);
  const [cargado, setCargado] = useState(false);
  const [slug, setSlug] = useState("");
  const [guardando, setGuardando] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const avisar = (t: string) => { setToast(t); setTimeout(() => setToast(null), 2600); };

  const cargar = useCallback(async () => {
    if (!rid) return;
    const r = await fetch(`/api/admin/locales/${rid}`).catch(() => null);
    if (!r?.ok) { setError("No se pudieron cargar los datos del local"); return; }
    const j = await r.json();
    const x: Datos = {
      name: j.name || "", description: j.description || "", logoUrl: j.logoUrl || "", dietType: j.dietType || "OMNIVORE",
      address: j.address || "", addressDetail: (j.ecommerceStoreConfig && typeof j.ecommerceStoreConfig === "object" ? j.ecommerceStoreConfig.addressDetail : "") || "", lat: j.lat ?? null, lng: j.lng ?? null, phone: j.phone || "", whatsapp: j.whatsapp || "",
      googleMapsUrl: j.googleMapsUrl || "", instagram: j.instagram || "", tiktok: j.tiktok || "", facebook: j.facebook || "",
      youtube: j.youtube || "", website: j.website || "", slug: j.slug || "", cartaAccentColor: j.cartaAccentColor || null,
      cartaColorMode: j.cartaColorMode === "DARK" ? "DARK" : "LIGHT",
    };
    setD(x); setOrig(x); setSlug(x.slug);
    setCargado(true);
  }, [rid]);
  useEffect(() => { cargar(); }, [cargar]);

  async function guardar(campos: Partial<Datos> & Record<string, unknown>, que: string, ok = "Guardado") {
    if (!rid) return false;
    setGuardando(que); setError(null);
    try {
      const r = await fetch(`/api/admin/locales/${rid}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(campos) });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "No se pudo guardar");
      setOrig((o) => ({ ...o, ...campos })); avisar(ok); return true;
    } catch (e) { setError((e as Error).message); return false; }
    finally { setGuardando(""); }
  }
  const set = <K extends keyof Datos>(k: K, v: Datos[K]) => setD((x) => ({ ...x, [k]: v }));
  const nulo = (s: string) => s.trim() || null;
  const datosCambiados = (["name", "description", "dietType"] as const).some((k) => d[k] !== orig[k]);
  const contactoCambiado = (["address", "addressDetail", "phone", "whatsapp", "googleMapsUrl"] as const).some((k) => d[k] !== orig[k]) || d.lat !== orig.lat;
  const redesCambiadas = (["instagram", "tiktok", "facebook", "youtube", "website"] as const).some((k) => d[k] !== orig[k]);
  const link = orig.slug ? `https://quierocomer.com/${orig.slug}` : null;

  async function guardarSlug() {
    const nuevo = slug.trim().toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
    if (!nuevo || nuevo === orig.slug) return;
    if (await guardar({ slug: nuevo }, "slug", "Link actualizado")) { set("slug", nuevo); setSlug(nuevo); } else setSlug(orig.slug);
  }

  if (!rid) return <div className="q"><V2Styles /><p>Elige una sucursal.</p></div>;
  return (
    <div className="q">
      <V2Styles /><Estilos />
      <h1 className="mr-h1">Mi restaurante</h1>
      <p className="q-lead mr-lead">Los datos de tu local. Se usan en la carta, la tienda, los pedidos por WhatsApp y Google.</p>
      {!cargado && !error && <CargaQC enPagina />}
      {error && <p className="q-err">{error}</p>}

      {cargado && <div className="mr-g">
        <div className="mr-col">
          <div className="q-box mr-b">
            <div className="q-eb">El local</div>
            <div className="mr-logo">
              {d.logoUrl ? <img src={d.logoUrl} alt="" /> : <span className="mr-l0">{initials(d.name)}</span>}
              <div><b>Logo</b><small>Cuadrado, se ve en la carta, la tienda y los pedidos.</small>
                <SubirFoto folder="logos" label="Cambiar logo" height="38px" onUpload={(url: string) => { set("logoUrl", url); guardar({ logoUrl: url }, "logo", "Logo actualizado"); }} /></div>
            </div>
            <div className="q-f"><label>Nombre</label><input value={d.name} onChange={(e) => set("name", e.target.value)} /></div>
            <div className="q-f"><label>Descripción <small>opcional</small></label><textarea rows={3} value={d.description} placeholder="Ej: Cocina vegana de barrio, bowls y burgers" onChange={(e) => set("description", e.target.value)} /></div>
            <div className="q-f"><label>Tipo de cocina</label>
              <div className="mr-seg">{DIETAS.map(([v, l]) => <button key={v} type="button" className={d.dietType === v ? "is-on" : ""} onClick={() => set("dietType", v)}>{l}</button>)}</div></div>
            <div className="mr-a"><Btn kind="pri" disabled={!datosCambiados || !d.name.trim() || guardando === "datos"} onClick={() => guardar({ name: d.name.trim(), description: nulo(d.description) as string, dietType: d.dietType }, "datos")}>Guardar</Btn></div>
          </div>

          <div className="q-box mr-b">
            <div className="q-eb">Dirección y contacto</div>
            <div className="q-f"><label>Dirección</label><AddressPicker address={d.address} lat={d.lat} lng={d.lng} onChange={(a, la, ln) => setD((x) => ({ ...x, address: a, lat: la, lng: ln }))} /></div>
            <div className="q-f"><label>Local, depto u oficina <small>opcional</small></label><input value={d.addressDetail} maxLength={60} placeholder="Ej: Local 66, Depto 302, Oficina 4" onChange={(e) => set("addressDetail", e.target.value)} /></div>
            <div className="mr-2">
              <div className="q-f"><label>Teléfono</label><input value={d.phone} placeholder="+56 2 2345 6789" onChange={(e) => set("phone", e.target.value)} /></div>
              <div className="q-f"><label>WhatsApp</label><input value={d.whatsapp} placeholder="+56 9 1234 5678" onChange={(e) => set("whatsapp", e.target.value)} /></div>
            </div>
            <div className="q-f"><label>Link de Google Maps <small>opcional</small></label><input value={d.googleMapsUrl} placeholder="https://maps.app.goo.gl/…" onChange={(e) => set("googleMapsUrl", e.target.value)} /></div>
            <div className="mr-a"><Btn kind="pri" disabled={!contactoCambiado || guardando === "contacto"} onClick={() => guardar({ address: nulo(d.address) as string, addressDetail: d.addressDetail.trim(), lat: d.lat, lng: d.lng, phone: nulo(d.phone) as string, whatsapp: nulo(d.whatsapp) as string, googleMapsUrl: nulo(d.googleMapsUrl) as string }, "contacto")}>Guardar</Btn></div>
          </div>
        </div>

        <div className="mr-col">
          <div className="q-box mr-b">
            <div className="q-eb">Redes</div>
            {([["instagram", "Instagram", "@tulocal"], ["tiktok", "TikTok", "@tulocal"], ["facebook", "Facebook", "facebook.com/tulocal"], ["youtube", "YouTube", "youtube.com/@tulocal"], ["website", "Sitio web", "https://tulocal.cl"]] as const).map(([k, l, ph]) => (
              <div key={k} className="q-f mr-in"><label>{l}</label><input value={d[k]} placeholder={ph} onChange={(e) => set(k, e.target.value)} /></div>))}
            <div className="mr-a"><Btn kind="pri" disabled={!redesCambiadas || guardando === "redes"} onClick={() => guardar({ instagram: nulo(d.instagram) as string, tiktok: nulo(d.tiktok) as string, facebook: nulo(d.facebook) as string, youtube: nulo(d.youtube) as string, website: nulo(d.website) as string }, "redes")}>Guardar</Btn></div>
          </div>

          <div className="q-box mr-b">
            <div className="q-eb">Link público</div>
            <p className="mr-mut">El color y el modo de tu carta están en <a href="/panel/ajustes">Menú digital › Configuración</a>; los de tu página de links, en <a href="/panel/pagina-links">Página de links</a>.</p>
            <div className="q-f">
              <div className="mr-slug"><span>quierocomer.com/</span><input value={slug} onChange={(e) => setSlug(e.target.value)} /></div>
              <small className="q-hint">⚠️ Si lo cambias, los QR que ya imprimiste dejan de funcionar.</small>
              <div className="mr-a" style={{ justifyContent: "space-between" }}>
                {link ? <span className="mr-lk"><a href={link} target="_blank" rel="noreferrer"><ExternalLink />Ver página</a><button type="button" onClick={() => { navigator.clipboard?.writeText(link); avisar("Link copiado"); }}><Copy />Copiar</button></span> : <span />}
                <Btn disabled={!slug.trim() || slug === orig.slug || guardando === "slug"} onClick={guardarSlug}>Cambiar link</Btn></div>
            </div>
          </div>

          <RegaloCumple rid={rid} tienda={!!session?.restaurants.find((r) => r.id === rid)?.ecommerceEnabled} avisar={avisar} />
        </div>
      </div>}

      {cargado && <div className="mr-cp">
        <div className="q-eb mr-ebx">Punto de venta y Centro de pedidos</div>
        <p className="mr-mut" style={{ marginBottom: 10 }}>Estos ajustes se mudan a Punto de venta › Configuración. Mientras tanto siguen aquí, igual que antes.</p>
        <CentroPedidosConfig />
      </div>}
      <Toast text={toast} />
    </div>
  );
}

// Regalo de cumpleaños (gratis, no es parte de ningún módulo): el día de su cumpleaños el cliente con cuenta en la
// tienda online ve un saludo y este regalo, que se aplica solo al pagar. Uno por cliente al año.
type Regalo = { tipo: "saludo" | "pct" | "regalo"; pct: number; texto: string; dias: number };
function RegaloCumple({ rid, tienda, avisar }: { rid: string; tienda: boolean; avisar: (t: string) => void }) {
  const [r, setR] = useState<Regalo | null>(null);
  const [orig, setOrig] = useState<Regalo | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let vivo = true;
    fetch(`/api/panel/cumple-regalo?restaurantId=${rid}`).then((x) => (x.ok ? x.json() : null)).then((j) => {
      if (vivo && j?.regalo) {
        setR(j.regalo); setOrig(j.regalo);
        // Desde Campañas › Cumpleaños («Cambiar el regalo») se llega con #regalo-cumple: bajar hasta la caja.
        if (location.hash === "#regalo-cumple") requestAnimationFrame(() => document.getElementById("regalo-cumple")?.scrollIntoView({ behavior: "smooth", block: "center" }));
      }
    }).catch(() => {});
    return () => { vivo = false; };
  }, [rid]);
  if (!r || !orig) return null;
  const cambiado = JSON.stringify(r) !== JSON.stringify(orig);
  const valido = r.tipo !== "regalo" || !!r.texto.trim();
  async function guardar() {
    if (!r) return;
    setGuardando(true); setErr(null);
    try {
      const x = await fetch("/api/panel/cumple-regalo", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: rid, ...r }) });
      const j = await x.json().catch(() => ({}));
      if (!x.ok) throw new Error(j.error || "No se pudo guardar");
      setR(j.regalo); setOrig(j.regalo); avisar("Regalo de cumpleaños guardado");
    } catch (e) { setErr((e as Error).message); }
    setGuardando(false);
  }
  const TIPOS: [Regalo["tipo"], string][] = [["saludo", "Solo el saludo"], ["pct", "% de descuento"], ["regalo", "Un regalo"]];
  return (
    <div className="q-box mr-b" id="regalo-cumple">
      <div className="q-eb">Regalo de cumpleaños</div>
      <p className="mr-mut">El día de su cumpleaños, el cliente ve un saludo y tu regalo al entrar a tu tienda online, y se aplica solo al pagar. Si tienes Campañas y recuperación con el correo de <a href="/panel/campanas/automaticas">Cumpleaños</a> encendido, ese día también le llega por correo, con este mismo regalo. Un solo regalo por cliente al año.</p>
      {!tienda && <p className="mr-av">Se muestra en tu tienda online, que esta sucursal aún no tiene activa.</p>}
      <div className="q-f"><label>Qué le regalas</label>
        <div className="mr-seg mr-segw">{TIPOS.map(([v, l]) => <button key={v} type="button" className={r.tipo === v ? "is-on" : ""} onClick={() => setR({ ...r, tipo: v })}>{l}</button>)}</div></div>
      {r.tipo === "pct" && (
        <div className="q-f"><label>Descuento</label>
          <div className="mr-pct"><input type="number" min={5} max={50} value={r.pct} onChange={(e) => setR({ ...r, pct: Number(e.target.value) || 0 })} /><span>% en su pedido</span></div>
          <small className="q-hint">Entre 5% y 50%. Se descuenta de la comida, no del despacho.</small></div>
      )}
      {r.tipo === "regalo" && (
        <div className="q-f"><label>Cuál es el regalo</label>
          <input value={r.texto} maxLength={40} placeholder="Ej: Un postre, Una bebida, Un rollo de 5 piezas" onChange={(e) => setR({ ...r, texto: e.target.value })} />
          <small className="q-hint">Queda escrito en el pedido para que cocina lo agregue.</small></div>
      )}
      {r.tipo !== "saludo" && (
        <div className="q-f"><label>Puede usarlo</label>
          <div className="mr-seg mr-segw">{([[1, "Solo ese día"], [7, "7 días"], [30, "30 días"]] as const).map(([v, l]) => <button key={v} type="button" className={r.dias === v ? "is-on" : ""} onClick={() => setR({ ...r, dias: v })}>{l}</button>)}</div></div>
      )}
      {err && <p className="q-err">{err}</p>}
      <div className="mr-a"><Btn kind="pri" disabled={!cambiado || !valido || guardando} onClick={guardar}>{guardando ? "Guardando…" : "Guardar"}</Btn></div>
    </div>
  );
}

function Estilos() {
  return <style>{`
    .mr-h1{margin:0 0 4px}.mr-lead{margin:0 0 16px}
    .mr-g{display:grid;grid-template-columns:1fr 1fr;gap:12px;align-items:start;max-width:1040px}.mr-col{display:grid;gap:12px;min-width:0}
    .mr-b{padding:16px}.mr-b>.q-eb,.mr-ebx{padding:0 0 10px!important}
    .mr-a{display:flex;justify-content:flex-end;gap:8px;margin-top:4px;align-items:center}
    .mr-mut{color:var(--ink2);font-size:13.5px;line-height:1.5;margin:0 0 10px}.mr-mut a{color:#B45309;font-weight:600}
    .mr-logo{display:flex;gap:14px;align-items:center;margin-bottom:14px}.mr-logo img,.mr-l0{width:64px;height:64px;border-radius:14px;object-fit:cover;flex:none;background:#F3F1EC}
    .mr-l0{display:grid;place-items:center;font-weight:700;color:var(--ink2)}.mr-logo b{display:block;font-size:14px}.mr-logo small{display:block;color:var(--ink3);font-size:12.5px;margin-bottom:6px}
    .q .mr-b textarea{width:100%;box-sizing:border-box;border:1px solid var(--pline);border-radius:10px;padding:10px 12px;font:inherit;font-size:14px;resize:vertical}
    .mr-seg{display:inline-flex;background:#F1EFEA;border-radius:10px;padding:3px;gap:2px}
    .q .mr-seg button{padding:7px 14px;border-radius:8px;border:0;background:none;box-shadow:none;font:inherit;font-size:13.5px;font-weight:600;color:var(--ink2);cursor:pointer}
    .q .mr-seg button.is-on{background:#fff;color:var(--ink);box-shadow:0 1px 2px rgba(0,0,0,.08)}
    .mr-2{display:grid;grid-template-columns:1fr 1fr;gap:10px}
    .mr-cols{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:6px}
    .q .mr-dot{width:30px;height:30px;border-radius:50%;border:0;box-shadow:inset 0 0 0 1px rgba(0,0,0,.08);cursor:pointer;padding:0;position:relative}
    .q .mr-dot.is-on{box-shadow:0 0 0 2px #fff,0 0 0 4px #57534E}
    .mr-cus{display:inline-block;background-image:conic-gradient(from 0deg,#ef4444,#f59e0b,#22c55e,#3b82f6,#a855f7,#ef4444)!important}.mr-cus.is-on{background-image:none!important}
    .mr-cus input{opacity:0;position:absolute;inset:0;width:100%;height:100%;cursor:pointer}
    .mr-slug{display:flex;align-items:center;border:1px solid var(--pline);border-radius:10px;background:#fff;overflow:hidden}
    .mr-slug span{padding:0 0 0 12px;color:var(--ink3);font-size:14px;white-space:nowrap}.q .mr-slug input{border:0!important;box-shadow:none!important;padding-left:2px;margin:0}
    .mr-lk{display:flex;gap:14px;font-size:13px}.mr-lk a,.q .mr-lk button{display:inline-flex;align-items:center;gap:5px;color:#B45309;font:inherit;font-weight:600;text-decoration:none;background:none;border:0;box-shadow:none;padding:0;cursor:pointer}
    .mr-lk svg{width:14px;height:14px}
    .mr-cp{margin-top:20px;max-width:1040px}
    .mr-segw{display:flex;flex-wrap:wrap}.q .mr-segw button{flex:1 1 auto;white-space:nowrap}
    .mr-av{margin:0 0 10px;padding:8px 11px;border-radius:9px;background:#FFF4D6;border:1px solid #F7DD9A;color:#A86E00;font-size:13px;line-height:1.45}
    .mr-pct{display:flex;align-items:center;gap:8px}.q .mr-pct input{width:84px;margin:0}.mr-pct span{color:var(--ink2);font-size:13.5px}
    @media(max-width:860px){.mr-g{grid-template-columns:1fr}.mr-2{grid-template-columns:1fr}}
  `}</style>;
}
