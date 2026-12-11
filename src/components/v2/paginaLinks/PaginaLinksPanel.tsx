"use client";
// Canales de venta › Página de links (dic 2026). El dueño arma su página pública quierocomer.com/<slug>:
// qué botones se muestran y en qué orden, links propios, redes, frase y horario. Y sus dos QR por separado:
// uno a la página de links y otro directo a la carta.
// Direcciones: ?agregar=1 (agregar link) · ?editar=<id> (editar link propio).
import { useEffect, useMemo, useRef, useState } from "react";
import { ColoresMarca } from "@/components/v2/ColoresMarca";
import { QRCodeCanvas } from "qrcode.react";
import { ArrowRight, BookOpen, Calendar, Camera, Copy, Download, ExternalLink, Gift, GripVertical, Heart, Link2, MapPin, MessageCircle, Music, Pencil, Phone, Plus, Printer, QrCode, ShoppingBag, Star, Trash2 } from "lucide-react";
import { useAdminSession } from "@/lib/admin/useAdminSession";
import { Btn, Field, Girando, Panel, Switch, Toast, V2Styles } from "@/components/v2/ui";
import { useParams } from "@/components/v2/reportes/Reportes";
import PaginaLinksVista from "@/components/paginaLinks/PaginaLinksVista";
import SubirFoto from "@/components/SubirFoto";
import AddressPicker from "@/components/admin/AddressPicker";
import { ICONOS_PROPIOS, NOMBRE_BASE, botonesDe, limpiarUrl, saltoDe, type ConfigLinks, type Disponibles, type Horas, type IconoPropio, type LinkItem, type TipoBase } from "@/lib/paginaLinks/tipos";

const BASE = "https://quierocomer.com";
const ICONO: Record<string, React.ComponentType<{ className?: string }>> = {
  tienda: ShoppingBag, carta: BookOpen, whatsapp: MessageCircle, fidelidad: Gift, resena: Star,
  link: Link2, calendario: Calendar, mapa: MapPin, estrella: Star, regalo: Gift, corazon: Heart, musica: Music, camara: Camera, telefono: Phone, bolsa: ShoppingBag,
};
// Módulo al que pertenece cada link (va bajo el título) y dónde se activa si el local no lo tiene (botón directo).
const MODULO_BASE: Record<TipoBase, string> = { tienda: "Tienda online", carta: "Menú digital", whatsapp: "Pedidos Wsp", fidelidad: "Loyalty", resena: "Reseñas" };
const ACTIVAR_EN: Record<TipoBase, string> = {
  tienda: "/panel/mas-modulos/tienda-online", carta: "/panel/mas-modulos/menu-digital", whatsapp: "/panel/mas-modulos/pedidos-whatsapp",
  fidelidad: "/panel/mas-modulos/loyalty", resena: "/panel/pagina-links/resenas",
};

type Datos = {
  config: ConfigLinks; disponibles: Disponibles; guardada: boolean; qrHoy: "links" | "carta";
  /** «handroll.cl/carta-qr» si la tienda tiene dominio propio (o de marca); null si no. */
  cartaDominio?: string | null;
  local: { nombre: string; slug: string; address: string; lat: number | null; lng: number | null; logoUrl: string | null; oscuro: boolean; acento: string; horas: Horas | null };
};

/** Secciones (dueño, dic 2026): Página de links › Diseño · Botones · Configuración (y Reseñas, aparte), y Menú digital ›
 *  Tu QR (QR de la carta, qué abren los QR ya impresos y carta en tu dominio). Misma pantalla y mismo guardado. */
export type SeccionLinks = "diseno" | "botones" | "config" | "qr";
const TITULOS: Record<SeccionLinks, [string, string, string]> = {
  diseno: ["Página de links", "Diseño", "Cómo se ve tu página: portada, colores, texto, horario y redes."],
  botones: ["Página de links", "Botones", "Qué botones aparecen, en qué orden y tus links propios."],
  config: ["Página de links", "Configuración", "Tu link y qué se abre al entrar."],
  qr: ["Menú digital", "Tu QR", "El QR de tu carta para las mesas y qué abren los QR que ya imprimiste."],
};

export default function PaginaLinksPanel({ seccion = "diseno" }: { seccion?: SeccionLinks }) {
  const { selectedRestaurantId: rid } = useAdminSession();
  const [sp, setSp] = useParams();
  const [d, setD] = useState<Datos | null>(null);
  const [cfg, setCfg] = useState<ConfigLinks | null>(null);
  const [orig, setOrig] = useState("");
  // Dirección del local (la misma de Configuración › Mi restaurante): si se cambia aquí, se cambia en todas partes.
  const [dir, setDir] = useState<{ address: string; lat: number | null; lng: number | null }>({ address: "", lat: null, lng: null });
  const [dirOrig, setDirOrig] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [verIgual, setVerIgual] = useState(false);
  const [verPrev, setVerPrev] = useState(false); // celular: la vista previa se abre con «Ver cómo queda»
  const say = (t: string) => { setToast(t); setTimeout(() => setToast(null), 2600); };

  useEffect(() => {
    if (!rid) return;
    setD(null); setErr(null);
    fetch(`/api/panel/pagina-links?restaurantId=${rid}`).then((r) => r.json()).then((j) => {
      if (j.error) { setErr(j.error); return; }
      setD(j); setCfg(j.config); setOrig(JSON.stringify(j.config));
      const di = { address: j.local.address || "", lat: j.local.lat ?? null, lng: j.local.lng ?? null };
      setDir(di); setDirOrig(JSON.stringify(di));
    }).catch(() => setErr("No pudimos cargar tu página de links."));
  }, [rid]);

  const dirCambio = JSON.stringify(dir) !== dirOrig;
  const cambios = (!!cfg && JSON.stringify(cfg) !== orig) || dirCambio;
  const editarId = sp.get("editar");
  const abiertoLink = sp.get("agregar") === "1" || !!editarId;

  const guardar = async () => {
    if (!cfg || !rid) return;
    if (dirCambio && dir.address.trim() && (dir.lat == null || dir.lng == null)) { say("Elige la dirección de la lista para ubicarla en el mapa."); return; }
    setGuardando(true);
    try {
      if (dirCambio) {
        const rd = await fetch(`/api/admin/locales/${rid}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ address: dir.address.trim() || null, lat: dir.lat, lng: dir.lng }) });
        if (!rd.ok) throw new Error("No se pudo guardar la dirección");
        setDirOrig(JSON.stringify(dir));
      }
      const r = await fetch("/api/panel/pagina-links", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: rid, config: cfg }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "No se pudo guardar");
      setCfg(j.config); setOrig(JSON.stringify(j.config)); say("Cambios guardados. Tu página ya está actualizada.");
    } catch (e) { say(e instanceof Error ? e.message : "No se pudo guardar"); }
    setGuardando(false);
  };

  if (!rid) return <div className="q"><V2Styles /><Girando /></div>;
  if (err) return <div className="q"><V2Styles /><p className="q-lead">{err}</p></div>;
  if (!d || !cfg) return <div className="q"><V2Styles /><Girando /></div>;

  const url = `${BASE}/${d.local.slug}`;
  const set = (p: Partial<ConfigLinks>) => setCfg({ ...cfg, ...p });
  const salto = saltoDe(cfg, botonesDe(cfg, d.disponibles));
  const editando = editarId ? cfg.links.find((l) => l.id === editarId && l.tipo === "propio") : undefined;

  const [eb, titulo, lead] = TITULOS[seccion];
  const vistaPrevia = (
    <div className={`q-pl-phone${salto && !verIgual ? " salta" : ""}`}>
      {salto && !verIgual && (
        <div className="q-pl-skip"><b><ArrowRight />Tu link se salta esta página</b>
          <small>Quien entre a {url.replace("https://", "")} llega directo a <b>{salto.titulo}</b>.</small>
          <button type="button" onClick={() => setVerIgual(true)}>Ver la página igual</button></div>
      )}
      <PaginaLinksVista previa nombre={d.local.nombre} logoUrl={d.local.logoUrl} frase={cfg.frase} portada={cfg.portada} botones={botonesDe(cfg, d.disponibles)} redes={{ ...cfg.redes, maps: cfg.redes.maps && dir.address ? (dir.lat != null ? `https://www.google.com/maps/search/?api=1&query=${dir.lat},${dir.lng}` : dir.address) : "" }}
        horas={d.local.horas} mostrarHorario={cfg.horario} oscuro={(cfg.modo || (d.local.oscuro ? "DARK" : "LIGHT")) === "DARK"} acento={cfg.color || d.local.acento} />
    </div>
  );

  return (
    <div className="q q-pl">
      <V2Styles /><PlStyles />
      <div className="q-pl-eb">{eb}</div>
      <h1>{titulo}</h1>
      <p className="q-lead">{lead}</p>

      {seccion === "qr" ? (
        <TuQr slug={d.local.slug} nombre={d.local.nombre} qr={cfg.qrImpreso || d.qrHoy} setQr={(k) => set({ qrImpreso: k })}
          cartaDominio={d.cartaDominio || null} enDominio={!!cfg.cartaEnDominio} setEnDominio={(v) => set({ cartaEnDominio: v || undefined })} />
      ) : (
        <div className="q-pl-grid">
          <div className="q-pl-ed">
            {seccion === "diseno" && <>
            <section className="q-pl-card">
              <h2>Portada</h2>
              <p className="q-pl-sub">Una foto de tu local o tus platos arriba de la página. Se difumina hacia abajo. Mejor horizontal.</p>
              {cfg.portada && (
                <div className="q-pl-cov">
                  <img src={cfg.portada} alt="Portada" />
                  <button type="button" className="q-pl-covx" onClick={() => set({ portada: undefined })}><Trash2 />Quitar</button>
                </div>
              )}
              <div className={`q-pl-up${cfg.portada ? " sm" : ""}`}>
                <SubirFoto key={cfg.portada || "nueva"} folder="portadas" label={cfg.portada ? "Cambiar foto" : "Subir portada"} height={cfg.portada ? "48px" : "120px"} onUpload={(url: string) => set({ portada: url })} />
              </div>
            </section>

            <section className="q-pl-card">
              <h2>Colores</h2>
              <p className="q-pl-sub">El color y el modo de tu página de links. El de tu carta QR se cambia en Menú digital › Configuración.</p>
              <ColoresMarca color={cfg.color || d.local.acento} modo={cfg.modo || (d.local.oscuro ? "DARK" : "LIGHT")}
                onColor={(c) => set({ color: c || "#f4a623" })} onModo={(m) => set({ modo: m })} labelColor="Color de los botones" />
            </section>

            <section className="q-pl-card">
              <h2>Texto y horario</h2>
              <Field label="Frase bajo tu nombre" opt hint="Por ejemplo: «Pizzas a la piedra en Ñuñoa desde 2015»."><input className="q-in" maxLength={120} value={cfg.frase || ""} onChange={(e) => set({ frase: e.target.value })} /></Field>
              <div style={{ marginTop: 14 }}>
                <Switch on={cfg.horario && !!d.local.horas} onChange={(v) => set({ horario: v })} label="Mostrar si estás abierto"
                  hint={d.local.horas ? "Muestra «Abierto ahora» y al tocarlo se ven los horarios de toda la semana." : "Aún no tienes horario configurado en Pedidos o Tienda online."} />
              </div>
            </section>

            <section className="q-pl-card">
              <h2>Redes sociales</h2>
              <p className="q-pl-sub">Aparecen como íconos arriba de los botones. Deja vacío lo que no uses.</p>
              <div className="q-pl-redes">
                {([["instagram", "Instagram", "@tulocal"], ["tiktok", "TikTok", "@tulocal"], ["facebook", "Facebook", "facebook.com/tulocal"], ["whatsapp", "WhatsApp", "9 1234 5678"]] as const).map(([k, l, ph]) => (
                  <Field key={k} label={l}><input className="q-in" value={cfg.redes[k] || ""} placeholder={ph} onChange={(e) => set({ redes: { ...cfg.redes, [k]: e.target.value } })} /></Field>
                ))}
              </div>
              <div className="q-pl-mapa">
                <Switch on={!!cfg.redes.maps} onChange={(v) => set({ redes: { ...cfg.redes, maps: v ? "on" : "" } })} label="Mostrar «Cómo llegar»"
                  hint="Abre Google Maps con la dirección de tu local. Si la cambias aquí, se cambia en todas partes (carta, tienda y configuración)." />
                {!!cfg.redes.maps && <div className="q-pl-dir"><AddressPicker mapa={false} address={dir.address} lat={dir.lat} lng={dir.lng} onChange={(a, la, ln) => setDir({ address: a, lat: la, lng: ln })} /></div>}
              </div>
            </section>
            </>}

            {seccion === "botones" && <Botones cfg={cfg} d={d.disponibles} set={set} abrir={(id) => setSp(id ? { editar: id } : { agregar: "1" })} />}

            {seccion === "config" && <>
            <section className="q-pl-card">
              <h2>Tu link</h2>
              <p className="q-pl-sub">Ponlo en tu Instagram, WhatsApp y Google.</p>
              <div className="q-pl-url">
                <span className="q-pl-urlt"><Link2 /><b>{url.replace("https://", "")}</b></span>
                <Btn onClick={() => { navigator.clipboard?.writeText(url).then(() => say("Link copiado")).catch(() => say(url)); }}><Copy />Copiar</Btn>
                <a className="q-btn q-ghost" href={`/${d.local.slug}`} target="_blank" rel="noreferrer"><ExternalLink />Abrir</a>
              </div>
            </section>
            <QueSeAbre cfg={cfg} d={d} set={set} />
            {/* El QR de la página de links tiene su propia pantalla (dueño, dic 2026): Página de links › Tu QR. */}
            <section className="q-pl-card q-pl-cardh">
              <div><h2>QR de tu página de links</h2><p className="q-pl-sub" style={{ marginBottom: 0 }}>Descárgalo, imprime un cartel o una hoja para recortar, y mira cuántas personas entran por él.</p></div>
              <a className="q-btn q-ghost" href="/panel/pagina-links/tu-qr" style={{ textDecoration: "none", whiteSpace: "nowrap", flex: "none" }}><QrCode />Ir a Tu QR</a>
            </section>
            </>}
          </div>
          <aside className={`q-pl-prev${verPrev ? " abierta" : ""}`} onClick={(e) => { if (e.target === e.currentTarget) setVerPrev(false); }}>
            <div className="q-pl-prevh">Así se ve{verPrev && <button type="button" className="q-pl-prevx" onClick={() => setVerPrev(false)}>Cerrar</button>}</div>
            {vistaPrevia}
          </aside>
          <button type="button" className={`q-pl-verfab${cambios ? " alto" : ""}`} onClick={() => setVerPrev(true)}><ExternalLink />Ver cómo queda</button>
        </div>
      )}

      {cambios && (
        <div className="q-pl-save">
          <span>Tienes cambios sin guardar</span>
          <Btn onClick={() => { setCfg(JSON.parse(orig)); setDir(JSON.parse(dirOrig)); }}>Descartar</Btn>
          <Btn kind="pri" disabled={guardando} onClick={guardar}>{guardando ? "Guardando…" : "Guardar cambios"}</Btn>
        </div>
      )}

      <LinkPropio key={editarId || (abiertoLink ? "nuevo" : "x")} open={abiertoLink} item={editando} onClose={() => setSp({ agregar: null, editar: null })}
        onSave={(l) => {
          const existe = cfg.links.some((x) => x.id === l.id);
          set({ links: existe ? cfg.links.map((x) => (x.id === l.id ? l : x)) : [...cfg.links, l] });
          setSp({ agregar: null, editar: null });
        }} />
      <Toast text={toast} />
    </div>
  );
}

// ── Lista de botones: encender, ordenar (arrastrando o con flechas), renombrar ──
function Botones({ cfg, d, set, abrir }: { cfg: ConfigLinks; d: Disponibles; set: (p: Partial<ConfigLinks>) => void; abrir: (id?: string) => void }) {
  const [arr, setArr] = useState<number | null>(null);
  const mover = (de: number, a: number) => {
    if (a < 0 || a >= cfg.links.length || de === a) return;
    const xs = [...cfg.links]; const [x] = xs.splice(de, 1); xs.splice(a, 0, x); set({ links: xs });
  };
  const cambiar = (id: string, p: Partial<LinkItem>) => set({ links: cfg.links.map((l) => (l.id === id ? { ...l, ...p } : l)) });
  return (
    <section className="q-pl-card">
      <div className="q-pl-cardh"><div><h2>Botones</h2><p className="q-pl-sub">Arrastra para ordenarlos.</p></div>
        <Btn kind="pri" onClick={() => abrir()}><Plus />Agregar link</Btn></div>
      <ul className="q-pl-list">
        {cfg.links.map((l, i) => {
          const base = l.tipo !== "propio" ? d[l.tipo as TipoBase] : null;
          const falta = l.tipo !== "propio" && !base;
          const Ico = ICONO[l.tipo === "propio" ? l.icono || "link" : l.tipo] || Link2;
          const nombre = l.tipo === "propio" ? l.titulo || "Link" : NOMBRE_BASE[l.tipo as TipoBase];
          return (
            <li key={l.id} data-i={i} className={`q-pl-it${falta ? " off" : ""}${arr === i ? " arr" : ""}`} draggable={!falta}
              onDragStart={(e) => { setArr(i); e.dataTransfer.effectAllowed = "move"; }}
              onDragOver={(e) => { e.preventDefault(); if (arr !== null && arr !== i) { mover(arr, i); setArr(i); } }}
              onDragEnd={() => setArr(null)}>
              {/* Arrastrar con el dedo (celular): el drag nativo del navegador no funciona con touch. */}
              <span className="q-pl-grip" aria-hidden="true"
                onTouchStart={() => { if (!falta) setArr(i); }}
                onTouchMove={(e) => {
                  if (arr === null) return;
                  const t = e.touches[0];
                  const li = document.elementFromPoint(t.clientX, t.clientY)?.closest("li[data-i]") as HTMLElement | null;
                  const j = li ? Number(li.dataset.i) : NaN;
                  if (Number.isInteger(j) && j !== arr) { mover(arr, j); setArr(j); }
                }}
                onTouchEnd={() => setArr(null)} onTouchCancel={() => setArr(null)}><GripVertical /></span>
              <span className="q-pl-ico"><Ico /></span>
              <span className="q-pl-tx">
                {l.tipo === "propio" ? <b>{l.titulo}</b>
                  : <input className="q-pl-tit" value={l.titulo ?? base?.titulo ?? nombre} disabled={falta} aria-label={`Texto del botón ${nombre}`}
                      onChange={(e) => { const v = e.target.value; cambiar(l.id, { titulo: !v.trim() || v === base?.titulo ? undefined : v }); }} />}
                <small>{l.tipo === "propio" ? (l.url || "").replace(/^https?:\/\//, "").replace(/\/$/, "") : falta ? <>{MODULO_BASE[l.tipo as TipoBase]} · No lo tienes activo · <a className="q-pl-act" href={ACTIVAR_EN[l.tipo as TipoBase]}>Activar</a></> : MODULO_BASE[l.tipo as TipoBase]}</small>
              </span>
              <span className="q-pl-acc">
                {l.tipo === "propio" && <>
                  <button className="q-pl-mini" aria-label="Editar" onClick={() => abrir(l.id)}><Pencil /></button>
                  <button className="q-pl-mini dn" aria-label="Eliminar" onClick={() => { if (confirm(`¿Eliminar «${l.titulo}»?`)) set({ links: cfg.links.filter((x) => x.id !== l.id) }); }}><Trash2 /></button>
                </>}
                <button type="button" role="switch" aria-checked={l.on && !falta} aria-label={`Mostrar ${nombre}`} disabled={falta}
                  className={`q-swb${l.on && !falta ? " on" : ""}`} onClick={() => cambiar(l.id, { on: !l.on })} />
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

// ── Agregar o editar un link propio (?agregar=1 · ?editar=<id>) ──
function LinkPropio({ open, item, onClose, onSave }: { open: boolean; item?: LinkItem; onClose: () => void; onSave: (l: LinkItem) => void }) {
  const [titulo, setTitulo] = useState(item?.titulo || "");
  const [url, setUrl] = useState(item?.url || "");
  const [icono, setIcono] = useState<IconoPropio>(item?.icono || "link");
  const [error, setError] = useState<string | null>(null);
  const ok = () => {
    const u = limpiarUrl(url);
    if (!titulo.trim()) return setError("Escribe el texto del botón.");
    if (!u) return setError("Ese link no es válido. Ejemplo: instagram.com/tulocal");
    onSave({ id: item?.id || `p${Date.now().toString(36)}`, tipo: "propio", on: item?.on ?? true, titulo: titulo.trim().slice(0, 60), url: u, icono });
  };
  return (
    <Panel open={open} onClose={onClose} title={item ? "Editar link" : "Agregar link"}
      footer={<><Btn onClick={onClose}>Cancelar</Btn><Btn kind="pri" onClick={ok}>{item ? "Guardar" : "Agregar"}</Btn></>}>
      <Field label="Texto del botón"><input className="q-in" autoFocus maxLength={60} value={titulo} placeholder="Ej: Reserva tu mesa" onChange={(e) => { setTitulo(e.target.value); setError(null); }} /></Field>
      <Field label="Link"><input className="q-in" value={url} placeholder="Ej: instagram.com/tulocal" inputMode="url" onChange={(e) => { setUrl(e.target.value); setError(null); }} /></Field>
      <Field label="Ícono">
        <div className="q-pl-icos">
          {ICONOS_PROPIOS.map(([k, l]) => { const I = ICONO[k]; return <button key={k} type="button" title={l} aria-label={l} className={icono === k ? "on" : ""} onClick={() => setIcono(k)}><I /></button>; })}
        </div>
      </Field>
      {error && <p className="q-pl-err">{error}</p>}
    </Panel>
  );
}

// ── Códigos QR: página de links y carta, por separado ──
// ── ¿Qué se abre? (dueño, dic 2026): el link quierocomer.com/<slug> muestra la página, va directo a un botón o
// decide solo (un botón → directo). Y qué abren los QR ya impresos (quierocomer.com/qr/<slug>). ──
function QueSeAbre({ cfg, d, set }: { cfg: ConfigLinks; d: Datos; set: (p: Partial<ConfigLinks>) => void }) {
  const activos = botonesDe(cfg, d.disponibles);
  const chips = cfg.links.map((l) => {
    const b = activos.find((x) => x.id === l.id);
    return { id: l.id, titulo: b?.titulo || l.titulo || (l.tipo === "propio" ? "Link" : NOMBRE_BASE[l.tipo]), on: !!b };
  });
  const modo = cfg.entrada || "auto";
  const elegido = cfg.entrada === "directo" && activos.some((x) => x.id === cfg.directo) ? cfg.directo : undefined;
  const elegir = (m: "links" | "directo" | "auto") => {
    if (m === "auto") return set({ entrada: undefined, directo: undefined });
    if (m === "links") return set({ entrada: "links", directo: undefined });
    set({ entrada: "directo", directo: elegido || activos.find((x) => x.id === "carta")?.id || activos[0]?.id });
  };
  return (
    <section className="q-pl-card q-pl-abre">
      <h2>¿Qué se abre?</h2>
      <p className="q-pl-sub">Cuando alguien entra a tu link (el de Instagram, WhatsApp o Google), ¿qué ve primero?</p>
      <div className="q-pl-op1">
        <button type="button" className={modo === "auto" ? "on" : ""} onClick={() => elegir("auto")}><i /><span><b>Automático</b><small>Si tu página tiene un solo botón (por ejemplo, solo «Ver la carta»), el cliente llega directo ahí. Si tiene dos o más, ve tu página para elegir.</small></span></button>
        <button type="button" className={modo === "links" ? "on" : ""} onClick={() => elegir("links")}><i /><span><b>Mi página de links, siempre</b><small>Con tu logo, portada, horario y redes, aunque tengas un solo botón.</small></span></button>
        <div role="button" tabIndex={0} className={`q-pl-opd${modo === "directo" ? " on" : ""}`} onClick={() => modo !== "directo" && elegir("directo")} onKeyDown={(e) => { if (e.key === "Enter" && modo !== "directo") elegir("directo"); }}>
          <i /><span><b>Ir directo a…</b><small>Se salta la página y abre lo que elijas.</small>
            {modo === "directo" && <span className="q-pl-dest">{chips.map((c) => (
              <button type="button" key={c.id} disabled={!c.on} title={c.on ? undefined : "Está apagado"} className={elegido === c.id ? "on" : ""}
                onClick={(e) => { e.stopPropagation(); set({ entrada: "directo", directo: c.id }); }}>{c.titulo}</button>
            ))}</span>}
            {modo === "directo" && !elegido && <small className="q-pl-warn">Elige a dónde va. Mientras no elijas, funciona en automático.</small>}
          </span>
        </div>
      </div>
    </section>
  );
}

function TuQr({ slug, nombre, qr, setQr, cartaDominio, enDominio, setEnDominio }: {
  slug: string; nombre: string; qr: "links" | "carta"; setQr: (k: "links" | "carta") => void;
  cartaDominio: string | null; enDominio: boolean; setEnDominio: (v: boolean) => void;
}) {
  const url = cartaDominio && enDominio ? `https://${cartaDominio}` : `${BASE}/qr/${slug}?carta=1`;
  return (
    <div className="q-pl-tqr">
      <QrCard id="qr-carta" titulo="QR de tu carta" sub="Para las mesas: abre tu carta directo, sin pasos extra." url={url} archivo={`qr-carta-${slug}.png`} nombre={nombre} />
      <div className="q-pl-tqrd">
        <section className="q-pl-card">
          <h2>Tus QR ya impresos</h2>
          <p className="q-pl-sub">Los QR que imprimiste antes (quierocomer.com/qr/{slug}). ¿Qué abren?</p>
          <div className="q-pl-opts">
            {([["carta", "Abrir la carta directo", "Ideal si están en las mesas."], ["links", "Mi página de links", "Abre lo mismo que tu link (Página de links › Configuración)."]] as const).map(([k, t, sub]) => (
              <button type="button" key={k} className={qr === k ? "on" : ""} onClick={() => setQr(k)}><i /><span><b>{t}</b><small>{sub}</small></span></button>
            ))}
          </div>
        </section>
        {cartaDominio && (
          <section className="q-pl-card">
            <h2>Tu carta en tu dominio</h2>
            <Switch on={enDominio} onChange={setEnDominio} label={`Abrir en ${cartaDominio.split("/")[0]}`}
              hint={`Tu carta queda en ${cartaDominio}. Tus QR de siempre siguen funcionando y llevan solos ahí. Así quien mira tu carta y después compra en tu tienda online es la misma persona en Clientes: ves lo que miró y lo que pidió.`} />
          </section>
        )}
      </div>
    </div>
  );
}

function QrCard({ id, titulo, sub, url, archivo, nombre }: { id: string; titulo: string; sub: string; url: string; archivo: string; nombre: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const png = () => ref.current?.querySelector("canvas")?.toDataURL("image/png") || "";
  const descargar = () => { const a = document.createElement("a"); a.href = png(); a.download = archivo; a.click(); };
  const imprimir = () => {
    const w = window.open("", "_blank"); if (!w) return;
    w.document.write(`<!doctype html><title>${titulo}</title><body style="margin:0;display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:100vh;font-family:Inter,system-ui,sans-serif;color:#57534E"><img src="${png()}" style="width:9cm;height:9cm"><h2 style="margin:18px 0 4px">${nombre.replace(/</g, "&lt;")}</h2><p style="margin:0">${url.replace("https://", "")}</p><script>onload=()=>{print()}</script></body>`);
    w.document.close();
  };
  const corto = useMemo(() => url.replace("https://", ""), [url]);
  return (
    <section className="q-pl-card q-pl-qr" id={id}>
      <div ref={ref} className="q-pl-qrimg"><QRCodeCanvas value={url} size={600} marginSize={2} fgColor="#3F3A36" style={{ width: 180, height: 180 }} /></div>
      <h2>{titulo}</h2>
      <p className="q-pl-sub">{sub}</p>
      <code>{corto}</code>
      <div className="q-pl-qra"><Btn kind="pri" onClick={descargar}><Download />Descargar</Btn><Btn onClick={imprimir}><Printer />Imprimir</Btn></div>
    </section>
  );
}

function PlStyles() {
  return <style>{`
    .q-pl{padding-bottom:90px}
    .q-pl-eb{font-size:12.5px;font-weight:600;color:var(--amber-ink);margin-bottom:4px}
    .q-pl-url{display:flex;align-items:center;gap:8px;margin:18px 0 18px;flex-wrap:wrap}
    .q-pl-urlt{display:flex;align-items:center;gap:8px;flex:1;min-width:200px;padding:10px 14px;border-radius:12px;background:#fff;box-shadow:inset 0 0 0 1px var(--pline);font-family:var(--mono);font-size:13px;overflow:hidden}
    .q-pl-urlt b{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.q-pl-urlt svg{width:16px;height:16px;color:var(--amber-ink);flex:none}
    .q-pl-url a.q-btn{text-decoration:none}
    .q-pl-tabs{display:flex;gap:6px;margin-bottom:16px}
    .q-pl-tabs button{padding:7px 14px;border-radius:999px;box-shadow:inset 0 0 0 1px var(--pline);background:#fff;font-weight:600;font-size:13.5px;color:var(--ink2)}
    .q-pl-tabs button.on{background:var(--dark);color:#fff;box-shadow:none}
    .q-pl-grid{display:grid;grid-template-columns:minmax(0,1fr) 340px;gap:22px;align-items:start}
    .q-pl-ed{display:flex;flex-direction:column;gap:16px;min-width:0}
    .q-pl-card{background:#fff;border-radius:16px;box-shadow:inset 0 0 0 1px var(--line);padding:20px}
    .q-pl-card h2{font-size:16px;font-weight:700;margin:0;color:var(--ink)}
    .q-pl-sub{margin:3px 0 14px;font-size:13px;color:var(--ink3);line-height:1.45}
    .q-pl-cardh{display:flex;justify-content:space-between;gap:12px;align-items:flex-start}
    .q-in{width:100%;padding:10px 12px;border-radius:10px;border:0;box-shadow:inset 0 0 0 1px var(--pline);font:inherit;color:var(--ink);background:#fff;outline:none}
    .q-in:focus{box-shadow:inset 0 0 0 2px var(--amber)}
    .q-pl-cov{position:relative;border-radius:12px;overflow:hidden;height:150px}
    .q-pl-cov img{width:100%;height:100%;object-fit:cover;display:block}
    .q-pl-covx{position:absolute;right:10px;bottom:10px;display:inline-flex;align-items:center;gap:6px;padding:7px 12px;border-radius:9px;background:rgba(255,255,255,.94)!important;box-shadow:0 4px 12px -4px rgba(87,83,78,.4);color:#B91C1C;font-weight:600;font-size:13px}
    .q-pl-covx svg{width:14px;height:14px}
    .q-pl-up{margin-top:10px}
    .q-pl-up>div>div:not(:first-child){border:1.5px dashed #F3D58A!important;background:var(--amber-tint2)!important}
    .q-pl-up span{color:var(--amber-ink)!important;font-weight:600;font-size:13px!important}
    .q-pl-up.sm>div>div>div>div:first-child{display:none}
    .q-pl-up img{display:none!important}
    .q-pl-mapa{margin-top:14px;padding-top:14px;border-top:1px solid var(--line)}
    .q-pl-dir{margin-top:10px}
    .q-pl-dir input{background:#fff!important;border:0!important;box-shadow:inset 0 0 0 1px var(--pline);border-radius:10px!important;font-size:14px!important;color:var(--ink)!important}
    .q-pl-redes{display:grid;grid-template-columns:1fr 1fr;gap:4px 14px}
    .q-pl-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}
    .q-pl-it{display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:12px;box-shadow:inset 0 0 0 1px var(--line);background:#fff}
    .q-pl-it.arr{box-shadow:inset 0 0 0 2px var(--amber);background:var(--amber-tint2)}
    .q-pl-it.off .q-pl-ico,.q-pl-it.off .q-pl-tit{opacity:.5}
    .q-pl-grip{color:var(--mute);cursor:grab;display:flex;touch-action:none;padding:6px 2px;margin:-6px 0}.q-pl-grip svg{width:16px;height:16px}
    .q-pl-it.off .q-pl-grip{visibility:hidden}
    .q-pl-ico{width:34px;height:34px;border-radius:10px;background:var(--amber-tint);color:var(--amber-ink);display:flex;align-items:center;justify-content:center;flex:none}.q-pl-ico svg{width:17px;height:17px}
    .q-pl-tx{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
    .q-pl-tx b{font-weight:600;font-size:14px;padding:4px 0}
    .q-pl-tx small{font-size:13px;color:var(--ink3);display:flex;align-items:center;gap:5px;flex-wrap:wrap;overflow:hidden;text-overflow:ellipsis}
    .q .q-pl-act{color:#B45309;font-weight:700;text-decoration:none;padding:2px 9px;border-radius:99px;background:var(--amber-tint2,#FFF7E0)}.q .q-pl-act:hover{text-decoration:underline}
    .q-pl-tit{border:0;background:transparent;font:inherit;font-weight:600;font-size:14px;color:var(--ink);padding:4px 6px;margin-left:-6px;border-radius:7px;outline:none;width:100%}
    .q-pl-tit:hover{background:var(--hover)}.q-pl-tit:focus{background:#fff;box-shadow:inset 0 0 0 2px var(--amber)}
    .q-pl-tit::placeholder{color:var(--ink)!important;opacity:1!important}
    .q-pl-acc{display:flex;align-items:center;gap:4px;flex:none}
    .q-pl-mini{width:30px;height:30px;border-radius:8px;display:flex;align-items:center;justify-content:center;color:var(--ink3)}
    .q-pl-mini:hover{background:var(--hover)}.q-pl-mini:disabled{opacity:.3;cursor:default}.q-pl-mini svg{width:15px;height:15px}.q-pl-mini.dn{color:#B91C1C}
    .q-pl-acc .q-swb{margin-left:6px}.q-swb:disabled{opacity:.4;cursor:default}
    .q-pl-prev{position:sticky;top:16px}
    .q-pl-prevh{font-size:12.5px;font-weight:600;color:var(--ink3);margin:0 0 8px 4px}
    .q-pl-phone{border-radius:34px;padding:10px;background:#E7E4DD;box-shadow:0 18px 40px -22px rgba(87,83,78,.5)}
    .q-pl-phone>main{border-radius:26px;overflow:hidden;height:620px;overflow-y:auto}
    .q-pl-save{position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:40;display:flex;align-items:center;gap:10px;background:#fff;border-radius:14px;padding:10px 10px 10px 18px;box-shadow:0 10px 30px -8px rgba(87,83,78,.35),inset 0 0 0 1px var(--line)}
    .q-pl-save span{font-weight:600;font-size:13.5px;color:var(--ink2);margin-right:6px}
    .q-pl-icos{display:grid;grid-template-columns:repeat(5,1fr);gap:8px}
    .q-pl-icos button{height:44px;border-radius:11px;box-shadow:inset 0 0 0 1px var(--pline);display:flex;align-items:center;justify-content:center;color:var(--ink2)}
    .q-pl-icos button.on{box-shadow:inset 0 0 0 2px var(--amber);background:var(--amber-tint2);color:var(--amber-ink)}.q-pl-icos svg{width:18px;height:18px}
    .q-pl-err{color:#B91C1C;font-size:13px;margin:6px 0 0}
    .q-pl-qrs{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:16px}
    .q-pl-qr{display:flex;flex-direction:column;align-items:center;text-align:center}
    .q-pl-qrimg{padding:12px;border-radius:16px;box-shadow:inset 0 0 0 1px var(--line);margin-bottom:14px;line-height:0}
    .q-pl-qr code{font-family:var(--mono);font-size:12px;color:var(--ink2);background:var(--hover);padding:5px 9px;border-radius:7px;margin-bottom:14px;word-break:break-all}
    .q-pl-qra{display:flex;gap:8px}
    .q-pl-ar{display:flex;align-items:center;gap:10px;margin:4px 0 10px}.q-pl-ar2{margin-top:18px;padding-top:16px;border-top:1px solid var(--line)}
    .q-pl-ar b{display:block;font-size:14.5px}.q-pl-ar small{display:block;font:500 12px var(--mono);color:var(--ink3);overflow-wrap:anywhere}
    .q-pl-ari{width:34px;height:34px;border-radius:10px;flex:none;display:grid;place-items:center;background:var(--amber-tint2);color:#A86E00;box-shadow:inset 0 0 0 1px #F7DD9A}.q-pl-ari svg{width:17px;height:17px}
    .q-pl-op1{display:grid;gap:8px}
    .q-pl-op1>button,.q-pl-opd{display:flex;gap:12px;align-items:flex-start;text-align:left;padding:13px 14px;border-radius:12px;box-shadow:inset 0 0 0 1px var(--pline);background:#fff;cursor:pointer;width:100%}
    .q-pl-op1>.on{box-shadow:inset 0 0 0 2px var(--amber);background:var(--amber-tint2)}
    .q-pl-op1 i{width:18px;height:18px;border-radius:50%;box-shadow:inset 0 0 0 2px var(--pline);flex:none;margin-top:1px}.q-pl-op1 .on>i{box-shadow:inset 0 0 0 5px var(--amber)}
    .q-pl-op1 b{display:block;font-size:14px}.q-pl-op1 small{display:block;font-size:12.5px;color:var(--ink3)}
    .q-pl-op1 em{font-style:normal;font-size:10.5px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:var(--ink3);margin-left:6px}
    .q-pl-dest{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}
    .q-pl-dest button{font-size:13px;font-weight:600;padding:6px 12px;border-radius:99px;box-shadow:inset 0 0 0 1.5px var(--pline);background:#fff;color:var(--ink2);white-space:nowrap}
    .q-pl-dest button.on{box-shadow:inset 0 0 0 1.5px var(--amber);color:#A86E00;background:#FFF6DF}
    .q-pl-dest button:disabled{opacity:.45;cursor:not-allowed}
    .q-pl-warn{color:#B45309!important;margin-top:6px}
    .q-pl-phone{position:relative}.q-pl-phone.salta>main{opacity:.45;filter:saturate(.6)}
    .q-pl-skip{position:absolute;left:22px;right:22px;bottom:24px;z-index:3;background:#fff;border-radius:16px;padding:14px;box-shadow:0 18px 40px -14px rgba(41,37,36,.35),inset 0 0 0 1px #F7DD9A}
    .q-pl-skip>b{display:flex;gap:8px;align-items:center;font-size:13.5px}.q-pl-skip>b svg{width:16px;height:16px;color:#A86E00}
    .q-pl-skip small{display:block;margin-top:4px;font-size:12.5px;color:var(--ink2);line-height:1.4}
    .q-pl-skip button{margin-top:8px;padding:0!important;background:none!important;box-shadow:none!important;font-size:12.5px;font-weight:600;color:#A86E00!important;text-decoration:underline;text-underline-offset:3px}
    .q-pl-opts{display:grid;grid-template-columns:1fr 1fr;gap:10px}
    .q-pl-opts button{display:flex;gap:12px;align-items:flex-start;text-align:left;padding:14px;border-radius:12px;box-shadow:inset 0 0 0 1px var(--pline);background:#fff}
    .q-pl-opts button.on{box-shadow:inset 0 0 0 2px var(--amber);background:var(--amber-tint2)}
    .q-pl-opts i{width:18px;height:18px;border-radius:50%;box-shadow:inset 0 0 0 2px var(--pline);flex:none;margin-top:1px}
    .q-pl-opts button.on i{box-shadow:inset 0 0 0 5px var(--amber)}
    .q-pl-opts b{display:block;font-size:14px}.q-pl-opts small{font-size:12.5px;color:var(--ink3)}
    .q-pl-verfab{display:none}
    .q-pl-prevx{float:right;border:0;background:#fff;color:#57534E;font:inherit;font-size:13px;font-weight:700;border-radius:999px;padding:6px 14px;cursor:pointer}
    .q-pl-tqr{display:grid;grid-template-columns:minmax(0,320px) minmax(0,1fr);gap:16px;align-items:start}.q-pl-tqrd{display:flex;flex-direction:column;gap:16px}
    @media(max-width:980px){.q-pl-grid{grid-template-columns:1fr}.q-pl-phone{max-width:360px;margin:0 auto}
      .q-pl-prev{display:none}
      .q-pl-prev.abierta{display:block;position:fixed;inset:0;z-index:80;background:rgba(41,37,36,.55);padding:72px 16px 24px;overflow:auto}
      .q-pl-prev.abierta .q-pl-prevh{color:#fff;max-width:360px;margin:0 auto 10px;line-height:30px}
      .q-pl-verfab{display:inline-flex;align-items:center;gap:8px;position:fixed;right:16px;bottom:20px;z-index:70;border:0;border-radius:999px;padding:12px 18px;background:#FEAC01;color:#fff;font:inherit;font-size:14px;font-weight:700;white-space:nowrap;box-shadow:0 10px 24px -10px rgba(168,110,0,.7);cursor:pointer}
      .q-pl-verfab svg{width:16px;height:16px}.q-pl-verfab.alto{bottom:88px}
      .q-pl-tqr{grid-template-columns:1fr}}
    @media(max-width:700px){.q-pl-redes,.q-pl-qrs,.q-pl-opts{grid-template-columns:1fr}.q-pl-cardh{flex-direction:column}.q-pl-mini{width:28px}.q-pl-save{left:12px;right:12px;transform:none}.q-pl-save span{display:none}.q-pl-save .q-btn{flex:1;justify-content:center}}
  `}</style>;
}
