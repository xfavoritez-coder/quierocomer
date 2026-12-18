"use client";
// Clientes › Satisfacción y reseñas (diseño nuevo, 004 «Clientes v56» · capturas clientes-satisfaccion-* y clientes-resenas-carta-*).
// Encuesta de pedidos: como hoy, solo pedidos de la Tienda online con correo (estrellas de 1 a 5 por pregunta + comentario).
// Reseñas de la carta: el sistema de valoraciones del menú digital (no mostrar · ir a Google · que quede aquí).
// APIs: /api/panel/satisfaccion-v2 (lectura) · /api/panel/ecommerce/settings (guardar encuesta) ·
//       /api/panel/valoraciones (opción de reseñas) · /api/panel/resenas (marcar leída). Las tres ya existían.
// Direcciones: ?pestana=resenas · ?estrellas=1..5 · ?pagina=2 (20 por página) · ?respuesta=pedido-5397 (panel) · ?configurar=1 (panel).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Mail, Phone, Plus, Receipt, UserRound } from "lucide-react";
import { useSessionContext } from "@/lib/admin/SessionContext";
import { useVistaSucursal, tituloDeVista } from "@/components/v2/vistaSucursal";
import { Btn, Panel, Toast, V2Styles } from "@/components/v2/ui";
import { CrmStyles, Franja, Interruptor, Kpis, Paginador, SNum, Seg, Stars, ValoracionFila, VfStyles, cuando, n1, useUrl } from "./crm";

const POR_PAGINA = 20;

import CargaQC from "@/components/v2/CargaQC";
type Resp = {
  id: string; nombre: string; nota: number | null; promedio: number | null; comentario: string | null; fecha: string; sucursal: string;
  notas: { id: string; texto: string; v: number | null }[]; pedido: { id?: string; numero: number | null; items: string; tipo: string } | null;
  email: string | null; clienteId: string | null; restaurantId?: string;
};
type Resena = { id: string; nota: number; comentario: string; autor: string; nueva: boolean; fecha: string; sucursal?: string };
type Datos = {
  local: string; tienda: boolean;
  encuesta: { activa: boolean; horas: number; asunto: string; intro: string; gracias?: string; preguntas: { id: string; texto: string }[] };
  kpis: { promedio: number | null; respuestasMes: number; pedidosMes: number; bajas: number; total: number };
  respuestas: Resp[]; preguntas: { id: string; texto: string; promedio: number | null; n: number }[];
  semanas: { desde: string; promedio: number | null; n: number }[];
  resenas: { modo: "off" | "google" | "private"; google: string; regalo: string; lista: Resena[]; promedio: number | null; delMes: number; sinLeer: number };
  /** Solo en «Todas las sucursales» / «Todas · {marca}»: la configuración de cada una. */
  sucursales?: { id: string; nombre: string; encuesta: boolean; resenas: "off" | "google" | "private" }[];
};

const HORAS: [number, string][] = [[1, "1 hora"], [3, "3 horas"], [6, "6 horas"], [24, "Al otro día"]];
const horasTxt = (h: number) => (h >= 24 ? "al otro día de entregar" : h === 1 ? "1 hora después de entregar" : `${h} horas después de entregar`);
const slugResp = (r: Resp) => (r.pedido?.numero ? `pedido-${r.pedido.numero}` : `r-${r.id.slice(-8)}`);

/** `solo` (dic 2026): la encuesta vive en Tienda online › Encuesta y las reseñas en Menú digital › Reseñas.
 *  Sin `solo` se ve como antes (las dos pestañas). */
export default function SatisfaccionV2({ solo }: { solo?: "encuesta" | "resenas" } = {}) {
  const session = useSessionContext();
  const rid = session?.selectedRestaurantId || null;
  // «Todas las sucursales» / «Todas · {marca}»: se juntan; la configuración queda en cada sucursal.
  const vista = useVistaSucursal();
  const ids = vista.tipo === "una" ? null : vista.ids;
  const suc = ids ? `ids=${ids.join(",")}` : rid ? `restaurantId=${rid}` : "";
  const router = useRouter();
  const [sp, setSp] = useUrl();
  const pestana = solo || (sp.get("pestana") === "resenas" ? "resenas" : "encuesta");
  const estrellas = Math.min(5, Math.max(0, Number(sp.get("estrellas")) || 0));
  const respSlug = sp.get("respuesta");
  const configurar = sp.get("configurar") === "1";
  const pagina = Math.max(1, Number(sp.get("pagina")) || 1);

  const [datos, setDatos] = useState<Datos | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const say = (t: string) => { setToast(t); setTimeout(() => setToast(null), 2800); };

  const load = useCallback(() => {
    if (!suc) return;
    setErr(null); setDatos(null);
    fetch(`/api/panel/satisfaccion-v2?${suc}`)
      .then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.error || "Error"); setDatos(d); })
      .catch((e) => setErr(e.message || "No se pudo cargar"));
  }, [suc]);
  useEffect(() => { load(); }, [load]);

  const abierta = useMemo(() => (respSlug && datos ? datos.respuestas.find((r) => slugResp(r) === respSlug) || null : null), [respSlug, datos]);

  return (
    <div className="q cr">
      <V2Styles /><CrmStyles /><SaStyles />
      <div className="cr-hd">
        <h1>{solo === "encuesta" ? "Encuestas" : solo === "resenas" ? "Reseñas de la carta" : "Satisfacción y reseñas"}</h1>
        <p>{solo === "encuesta" ? "Qué opinan tus clientes de sus pedidos online." : solo === "resenas" ? "Lo que dejan tus clientes desde la carta del menú digital." : "Qué opinan tus clientes de sus pedidos y de tu local."}{ids ? <> · <b>{tituloDeVista(vista)}</b> ({ids.length})</> : null}</p>
      </div>
      {err && <div className="cr-err">{err} <button className="cr-lnk" onClick={load}>Reintentar</button></div>}
      {!datos ? (!err && <CargaQC enPagina />) : (<>
        {!solo && <div className="cr-tabs" role="tablist">
          <button role="tab" aria-selected={pestana === "encuesta"} className={pestana === "encuesta" ? "is-on" : ""} onClick={() => setSp({ pestana: null, pagina: null })}>
            Encuesta de pedidos <span className="cn">{datos.kpis.total.toLocaleString("es-CL")}</span>
          </button>
          <button role="tab" aria-selected={pestana === "resenas"} className={pestana === "resenas" ? "is-on" : ""} onClick={() => setSp({ pestana: "resenas", estrellas: null, respuesta: null, configurar: null, pagina: null })}>
            Reseñas de la carta {datos.resenas.sinLeer > 0 ? <span className="cn al">{datos.resenas.sinLeer} {datos.resenas.sinLeer === 1 ? "nueva" : "nuevas"}</span> : <span className="cn">{datos.resenas.lista.length}</span>}
          </button>
        </div>}
        {pestana === "encuesta"
          ? <Encuesta d={datos} estrellas={estrellas} setSp={setSp} pagina={pagina} />
          : <Resenas d={datos} rid={rid!} say={say} onChange={(r) => setDatos({ ...datos, resenas: r })} pagina={pagina} setSp={setSp} />}
      </>)}

      {datos && pestana === "encuesta" && (
        <Respuesta r={abierta} onClose={() => setSp({ respuesta: null })} onFicha={(id) => router.push(`/panel/clientes?cliente=${encodeURIComponent(id)}`)} local={datos.local} />
      )}
      {datos && pestana === "encuesta" && configurar && rid && !datos.sucursales && (
        <ConfigEncuesta rid={rid} d={datos} onClose={() => setSp({ configurar: null })} onSaved={() => { say("Encuesta guardada"); load(); }} onErr={say} />
      )}
      <Toast text={toast} />
    </div>
  );
}

// Ir a otra página: la escribe en la URL (la 1 no se escribe) y sube al inicio de la lista.
const irPagina = (setSp: (p: Record<string, string | null>) => void, n: number) => {
  setSp({ pagina: n > 1 ? String(n) : null });
  (document.querySelector(".cr-tabs") || document.querySelector(".cr-hd"))?.scrollIntoView({ behavior: "smooth", block: "start" });
};

function Encuesta({ d, estrellas, setSp, pagina }: { d: Datos; estrellas: number; setSp: (p: Record<string, string | null>) => void; pagina: number }) {
  const e = d.encuesta, k = d.kpis;
  const lista = d.respuestas.filter((r) => !estrellas || r.nota === estrellas);
  const cuenta = (s: number) => d.respuestas.filter((r) => r.nota === s).length;
  const conPreg = d.preguntas.filter((p) => p.promedio != null || e.preguntas.some((q) => q.id === p.id));
  return (<>
    {d.sucursales ? (() => {
      const on = d.sucursales.filter((x) => x.encuesta);
      return (
        <Franja on={on.length > 0}>
          <b>Encuesta activada en {on.length} de {d.sucursales.length} sucursales.</b>{" "}
          <span className="cr-only-d">{on.length < d.sucursales.length && on.length > 0 ? `Apagada en ${d.sucursales.filter((x) => !x.encuesta).map((x) => x.nombre).join(", ")}. ` : ""}Se configura en cada sucursal.</span>
        </Franja>
      );
    })() : (
    <Franja on={e.activa} accion={e.activa ? "Configurar" : "Activar"} onAccion={() => setSp({ configurar: "1", respuesta: null })}>
      {e.activa ? <><b>Encuesta activada.</b> <span className="cr-only-d">Llega por correo {horasTxt(e.horas)} un pedido online.</span></>
        : <><b>Encuesta apagada.</b> No se envía.</>}
    </Franja>)}
    <Kpis items={[
      { c: "#F59E0B", label: "Nota promedio", value: k.promedio != null ? `★ ${n1(k.promedio)}` : "—", sub: `${k.respuestasMes.toLocaleString("es-CL")} ${k.respuestasMes === 1 ? "respuesta" : "respuestas"} este mes` },
      { c: "#2563eb", label: "Respondieron", value: k.pedidosMes ? `${Math.round((k.respuestasMes / k.pedidosMes) * 100)}%` : "—", sub: `de ${k.pedidosMes.toLocaleString("es-CL")} pedidos online` },
      { c: "#dc2626", label: "Notas bajas", value: k.bajas.toLocaleString("es-CL"), sub: "1 o 2 estrellas" },
    ]} />
    <div className="cr-grid">
      <div>
        <div className="cr-cats" role="tablist">
          {[0, 5, 4, 3, 2, 1].map((s) => (
            <button key={s} role="tab" aria-selected={estrellas === s} className={estrellas === s ? "is-on" : ""} onClick={() => setSp({ estrellas: s ? String(s) : null, pagina: null })}>
              {s ? `${s} ★` : "Todas"} <span>{(s ? cuenta(s) : d.respuestas.length).toLocaleString("es-CL")}</span>
            </button>
          ))}
        </div>
        <VfStyles />
        <div className={lista.length ? "vf-list" : "cr-list"}>
          {lista.length ? lista.slice((Math.min(pagina, Math.max(1, Math.ceil(lista.length / POR_PAGINA))) - 1) * POR_PAGINA).slice(0, POR_PAGINA).map((r) => (
            <ValoracionFila key={r.id} nombre={r.nombre} nota={r.promedio ?? r.nota} comentario={r.comentario} lugar={r.sucursal} fecha={r.fecha}
              onClick={() => setSp({ respuesta: slugResp(r), configurar: null })} />
          )) : (
            <div className="cr-empty">
              <b>{d.respuestas.length ? "No hay respuestas con esa nota" : "Todavía no hay respuestas"}</b>
              {d.respuestas.length ? "Prueba con otra nota." : d.tienda ? (e.activa ? "Cuando tus clientes respondan la encuesta, aparecen aquí." : "Activa la encuesta y les llega por correo después de cada pedido online.") : "La encuesta llega a los pedidos de la Tienda online con correo."}
            </div>
          )}
        </div>
        <Paginador pagina={pagina} total={lista.length} porPagina={POR_PAGINA} onPagina={(n) => irPagina(setSp, n)} />
        <p className="cr-hint">Solo pedidos de la Tienda online con correo. Los pedidos del punto de venta y de las mesas no reciben encuesta.</p>
      </div>
      <div className="cr-box cr-mot">
        <div className="cr-eb">Por pregunta</div>
        <small>Promedio de 1 a 5</small>
        {conPreg.length ? conPreg.map((p) => (
          <div key={p.id} className="cr-mb" title={`${p.texto}: ${p.promedio != null ? n1(p.promedio) : "sin respuestas"} (${p.n} respuestas)`}>
            <span>{p.texto}</span><b>{p.promedio != null ? n1(p.promedio) : "—"}</b><i><u className="st" style={{ width: `${((p.promedio || 0) / 5) * 100}%` }} /></i>
          </div>
        )) : <p className="cr-mu" style={{ margin: "6px 0 0" }}>Sin preguntas todavía.</p>}
        <div className="cr-eb">Últimas 8 semanas</div>
        <div className="cr-swk">
          {d.semanas.map((w, j) => (
            <span key={j} title={w.promedio != null ? `Semana del ${new Date(w.desde).toLocaleDateString("es-CL", { day: "numeric", month: "short" })}: ${n1(w.promedio)} (${w.n})` : "Sin respuestas"}>
              <i className={w.promedio == null ? "na" : ""} style={{ height: `${w.promedio != null ? Math.max(2, ((w.promedio - 3) / 2) * 100) : 2}%` }} />
              <small>{w.promedio != null ? n1(w.promedio) : "–"}</small>
            </span>
          ))}
        </div>
        <small className="cr-mu" style={{ display: "block", marginTop: 4 }}>La barra empieza en 3 estrellas.</small>
      </div>
    </div>
  </>);
}

type Detalle = {
  items: { nombre: string; qty: number; total: number; opciones: string[]; nota: string | null }[];
  total: number; envio: number; descuento: number; cupon: string | null; pago: string; pagado: boolean;
  tipo: string; direccion: string | null; telefono: string | null; notas: string | null; estado: string; fecha: string;
};
type RespFull = Resp & { detalle?: Detalle | null };
const peso = (n: number) => `$${Math.round(n).toLocaleString("es-CL")}`;
const PAGO: Record<string, string> = { webpay: "Webpay", flow: "Flow", mercadopago: "Mercado Pago", efectivo: "Efectivo", cash: "Efectivo", transferencia: "Transferencia", tarjeta: "Tarjeta", pendiente: "Paga al recibir" };

/** La valoración en un panel, para abrirla desde otras pantallas (Inicio › Últimas valoraciones). Se abre al tiro con lo
 *  que ya se ve en la lista (nombre, nota y comentario) y completa el resto (respuestas y pedido) sin cambiar de página. */
export function ValoracionPanel({ id, inicial, onClose }: { id: string; inicial?: { name: string | null; comment: string | null; avg: number | null; at: string }; onClose: () => void }) {
  const router = useRouter();
  const r: Resp = {
    id, nombre: inicial?.name || "Valoración", nota: inicial?.avg != null ? Math.round(inicial.avg) : null, promedio: inicial?.avg ?? null,
    comentario: inicial?.comment || null, fecha: inicial?.at || new Date().toISOString(), sucursal: "", notas: [], pedido: null, email: null, clienteId: null,
  };
  return <><CrmStyles /><Respuesta r={r} onClose={onClose} onFicha={(cid) => router.push(`/panel/clientes?cliente=${encodeURIComponent(cid)}`)} local="" /></>;
}

function Respuesta({ r: r0, onClose, onFicha }: { r: Resp | null; onClose: () => void; onFicha: (id: string) => void; local: string }) {
  // El detalle completo (respuestas y pedido con sus productos) se trae aparte: no depende de la sucursal elegida.
  const [full, setFull] = useState<RespFull | null | undefined>(undefined);
  const rid = r0?.id;
  useEffect(() => {
    if (!rid) return;
    let vivo = true; setFull(undefined);
    fetch(`/api/panel/satisfaccion-v2/una?id=${encodeURIComponent(rid)}`).then((x) => (x.ok ? x.json() : null)).then((d) => { if (vivo) setFull(d); }).catch(() => { if (vivo) setFull(null); });
    return () => { vivo = false; };
  }, [rid]);
  // Antes del «return null»: si no, al abrir una valoración en Satisfacción cambia el número de hooks y el panel se cae.
  const [ver, irVer] = useVer();
  if (!r0) return null;
  const r: RespFull = full ? { ...full, clienteId: r0.clienteId ?? full.clienteId, nombre: full.nombre || r0.nombre } : r0;
  const cargando = full === undefined;
  const d = r.detalle;
  // Navegación dentro del mismo panel (dueño, dic 2026): «Ver pedido» y «Ver ficha del cliente» se abren aquí mismo,
  // con flecha para volver. Cada vista con su dirección: ?ver=pedido | ?ver=cliente.
  // Sale apenas se abre (dueño, dic 2026: «se demora en aparecer»); si se toca antes de que llegue el detalle, el panel
  // del correo espera ese detalle y sigue solo.
  const mail = r.email && full !== null && <Btn onClick={() => irVer("correo")}><Mail />Escribirle por correo</Btn>;
  const volver = <button type="button" className="cr-back" onClick={() => irVer(null)} aria-label="Volver a la valoración"><ChevronLeft /></button>;
  if (ver === "cliente" && r.clienteId) return (
    <Panel portal="cr" open onClose={onClose} lead={volver} title={r.nombre}
      footer={<><Btn onClick={() => irVer(null)}><ChevronLeft />Volver</Btn><Btn kind="pri" onClick={() => onFicha(r.clienteId!)}>Abrir ficha completa</Btn></>}>
      <MiniFicha id={r.clienteId} rid={full?.restaurantId || null} />
    </Panel>
  );
  if (ver === "correo" && r.email && full) return <Correo r={r} volver={volver} onClose={onClose} onListo={() => irVer(null)} />;
  if (ver === "correo" && r.email && cargando) return (
    <Panel portal="cr" open onClose={onClose} lead={volver} title="Escribirle por correo"><CargaQC enLinea /></Panel>
  );
  if (ver === "pedido" && r.pedido) return (
    <Panel portal="cr" open onClose={onClose} lead={volver} title={r.pedido.numero ? `Pedido #${r.pedido.numero}` : "Pedido"}
      footer={<><Btn onClick={() => irVer(null)}><ChevronLeft />Volver</Btn>{mail}</>}>
      <div className="cr-pes"><Pedido r={r} d={d} /></div>
    </Panel>
  );
  return (
    <Panel portal="cr" open onClose={onClose} lead={<SNum n={r.nota} />} title={r.nombre}
      footer={<>{mail}<Btn kind="pri" onClick={onClose}>Listo</Btn></>}>
      {r.comentario && <div className="cr-pes"><div className="cr-quote">«{r.comentario}»</div></div>}
      <div className="cr-pes">
        <h4>Sus respuestas</h4>
        {r.notas.length ? r.notas.map((n) => <div key={n.id} className="cr-p2"><span>{n.texto}</span>{n.v ? <Stars v={n.v} /> : <small>—</small>}</div>)
          : cargando ? <div className="cr-skl"><i /><i /><i /></div> : <p className="cr-mu" style={{ margin: 0 }}>Sin notas.</p>}
      </div>
      {cargando && !r.pedido ? <div className="cr-pes"><h4>El pedido</h4><div className="cr-skl"><i /><i /></div></div> : (r.pedido || r.clienteId) && (
        <div className="cr-pes">
          <h4>Más detalle</h4>
          <div className="cr-nav">
            {r.pedido && <button type="button" onClick={() => irVer("pedido")}>
              <span className="cr-nav-i"><Receipt /></span>
              <span className="cr-nav-t"><b>Ver pedido{r.pedido.numero ? ` #${r.pedido.numero}` : ""}</b><small>{[d?.tipo || r.pedido.tipo, d ? peso(d.total) : null, cuando(d?.fecha || r.fecha)].filter(Boolean).join(" · ")}</small></span>
              <ChevronRight />
            </button>}
            {r.clienteId && <button type="button" onClick={() => irVer("cliente")}>
              <span className="cr-nav-i"><UserRound /></span>
              <span className="cr-nav-t"><b>Ver ficha del cliente</b><small>{r.email || r.nombre}</small></span>
              <ChevronRight />
            </button>}
          </div>
        </div>
      )}
      {r.nota != null && r.nota <= 2 && (
        <div className="cr-pes"><div className="cr-warn">Nota baja. Escríbele para saber qué pasó: un cliente bien atendido después de un mal pedido suele volver.</div></div>
      )}
    </Panel>
  );
}

function ConfigEncuesta({ rid, d, onClose, onSaved, onErr }: { rid: string; d: Datos; onClose: () => void; onSaved: () => void; onErr: (t: string) => void }) {
  const e = d.encuesta;
  const [on, setOn] = useState(e.activa);
  const [horas, setHoras] = useState(HORAS.some((h) => h[0] === e.horas) ? e.horas : 3);
  const [asunto, setAsunto] = useState(e.asunto);
  const [intro, setIntro] = useState(e.intro);
  const [gracias, setGracias] = useState(e.gracias || "");
  const [correoPrueba, setCorreoPrueba] = useState("");
  const [probando, setProbando] = useState(false);
  const [okPrueba, setOkPrueba] = useState<string | null>(null);
  const [preg, setPreg] = useState(e.preguntas.map((q) => ({ ...q })));
  const [busy, setBusy] = useState(false);
  const ultimo = useRef<HTMLInputElement>(null);
  const [foco, setFoco] = useState(false);
  useEffect(() => { if (foco) { ultimo.current?.focus(); setFoco(false); } }, [foco]);

  const rep = (s: string) => s.replace(/\{nombre\}/g, "Martina").replace(/\{local\}/g, d.local);
  const guardar = async () => {
    const qs = preg.map((q) => ({ ...q, texto: q.texto.trim() })).filter((q) => q.texto);
    if (!qs.length) { onErr("Deja al menos una pregunta"); return; }
    setBusy(true);
    try {
      const g = await fetch(`/api/panel/ecommerce/settings?restaurantId=${rid}`);
      const gd = await g.json();
      if (!g.ok || !gd?.config) throw new Error(gd?.error || "No se pudo leer la configuración");
      const cfg = gd.config;
      const viejas: { id: string; text: string; active: boolean }[] = cfg.survey?.questions || [];
      // Las preguntas apagadas en la pantalla anterior se conservan (al final), sin mostrarse.
      const apagadas = viejas.filter((q) => q.active === false && !qs.some((x) => x.id === q.id));
      cfg.survey = {
        ...cfg.survey, enabled: on, hoursAfter: horas, subject: asunto.trim() || cfg.survey?.subject, intro: intro.trim() || cfg.survey?.intro,
        thankYou: gracias.trim() || cfg.survey?.thankYou,
        questions: [...qs.map((q) => ({ id: q.id, text: q.texto.slice(0, 160), active: true })), ...apagadas],
      };
      const p = await fetch("/api/panel/ecommerce/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: rid, config: cfg }) });
      const pd = await p.json().catch(() => ({}));
      if (!p.ok) throw new Error(pd.error || "No se pudo guardar");
      // El menú (Tienda online › Encuesta) muestra «Activar» cuando está apagada: se actualiza al tiro.
      try { Object.keys(sessionStorage).filter((k) => k.startsWith("qc_cnt_cli")).forEach((k) => sessionStorage.removeItem(k)); } catch {}
      window.dispatchEvent(new CustomEvent("qc-encuesta", { detail: on }));
      onClose(); onSaved();
    } catch (x) { onErr((x as Error).message || "No se pudo guardar"); }
    finally { setBusy(false); }
  };

  // Prueba: la misma API de antes (/api/panel/ecommerce/survey/test). Usa lo que está guardado, no lo que se está escribiendo.
  const ini = useRef(JSON.stringify([on, horas, asunto, intro, gracias, preg]));
  const cambios = JSON.stringify([on, horas, asunto, intro, gracias, preg]) !== ini.current;
  const probar = async () => {
    const to = correoPrueba.trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) { onErr("Escribe un correo válido"); return; }
    setProbando(true); setOkPrueba(null);
    try {
      const r = await fetch("/api/panel/ecommerce/survey/test", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: rid, email: to }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "No se pudo enviar");
      setOkPrueba(to); setCorreoPrueba("");
    } catch (x) { onErr((x as Error).message || "No se pudo enviar"); }
    finally { setProbando(false); }
  };

  return (
    <Panel open onClose={onClose} title="Configurar encuesta"
      footer={<><Btn onClick={onClose}>Cancelar</Btn><Btn kind="pri" onClick={guardar} disabled={busy}>{busy ? "Guardando…" : "Guardar"}</Btn></>}>
      <div className="cr-pes">
        <Interruptor on={on} onChange={setOn} label="Enviar encuesta después de cada pedido online" hint="Por correo, a los clientes que dejaron su email." />
      </div>
      <div className="cr-pes">
        <h4>¿Cuándo llega?</h4>
        <Seg value={horas} options={HORAS} onChange={setHoras} />
        <small className="cr-hint">Después de marcar el pedido como entregado.</small>
      </div>
      <div className="cr-pes">
        <h4>El correo</h4>
        <label className="lb" htmlFor="sa-asunto">Asunto</label>
        <input id="sa-asunto" value={asunto} maxLength={160} onChange={(x) => setAsunto(x.target.value)} />
        <label className="lb" htmlFor="sa-intro">Texto de arriba</label>
        <textarea id="sa-intro" rows={2} value={intro} maxLength={400} onChange={(x) => setIntro(x.target.value)} />
        <small className="cr-hint">{"{nombre}"} y {"{local}"} se cambian solos por los datos reales.</small>
      </div>
      <div className="cr-pes">
        <h4>Preguntas <small>de 1 a 5 estrellas · hasta 12</small></h4>
        {preg.map((q, i) => (
          <div key={q.id} className="cr-sqr">
            <input ref={i === preg.length - 1 ? ultimo : undefined} value={q.texto} maxLength={160} aria-label={`Pregunta ${i + 1}`}
              onChange={(x) => setPreg(preg.map((p, j) => (j === i ? { ...p, texto: x.target.value } : p)))} />
            <button type="button" className="cr-x" aria-label={`Quitar ${q.texto}`} onClick={() => setPreg(preg.filter((_, j) => j !== i))}>✕</button>
          </div>
        ))}
        {preg.length < 12 && (
          <Btn className="cr-sm" style={{ marginTop: 6 }} onClick={() => { setPreg([...preg, { id: `s_${Math.random().toString(36).slice(2, 10)}`, texto: "" }]); setFoco(true); }}>
            <Plus />Agregar pregunta
          </Btn>
        )}
        <small className="cr-hint">Al final siempre va un espacio para comentarios.</small>
      </div>
      <div className="cr-pes">
        <h4>Después de responder</h4>
        <label className="lb" htmlFor="sa-gracias">Texto de agradecimiento</label>
        <input id="sa-gracias" value={gracias} maxLength={200} placeholder="¡Gracias por tu respuesta!" onChange={(x) => setGracias(x.target.value)} />
        <small className="cr-hint">Lo ve el cliente al enviar la encuesta.</small>
      </div>
      <div className="cr-pes">
        <h4>Así le llega</h4>
        <div className="cr-prev">
          <b>{rep(asunto)}</b>
          <p>{rep(intro)}</p>
          {preg.filter((q) => q.texto.trim()).map((q) => <div key={q.id} className="cr-prq"><span>{q.texto}</span><Stars v={0} /></div>)}
          <small>Toca las estrellas para responder.</small>
        </div>
      </div>
      <div className="cr-pes">
        <h4>Enviar una prueba</h4>
        <div className="sa-pr">
          <input type="email" inputMode="email" aria-label="Correo para la prueba" placeholder="tucorreo@ejemplo.com" value={correoPrueba} onChange={(x) => { setCorreoPrueba(x.target.value); setOkPrueba(null); }} />
          <Btn onClick={probar} disabled={probando || !correoPrueba.trim()}><Mail />{probando ? "Enviando…" : "Enviar prueba"}</Btn>
        </div>
        {okPrueba ? <small className="cr-hint sa-ok">Listo, le enviamos la prueba a {okPrueba}.</small>
          : <small className="cr-hint">{cambios ? "Guarda primero: la prueba usa la encuesta guardada." : "No necesita un pedido real y no cuenta en las respuestas."}</small>}
      </div>
    </Panel>
  );
}

function Resenas({ d, rid, say, onChange, pagina, setSp }: { d: Datos; rid: string; say: (t: string) => void; onChange: (r: Datos["resenas"]) => void; pagina: number; setSp: (p: Record<string, string | null>) => void }) {
  const r = d.resenas;
  const [modo, setModo] = useState<Datos["resenas"]["modo"]>(r.modo);
  const [google, setGoogle] = useState(r.google);
  const [regalo, setRegalo] = useState(r.regalo);
  const guardado = useRef({ modo: r.modo, google: r.google, regalo: r.regalo });

  const guardar = async (m = modo, gl = google, rg = regalo) => {
    const prev = guardado.current;
    if (m === prev.modo && gl.trim() === prev.google && rg.trim() === prev.regalo) return;
    if (m === "google" && !gl.trim()) { say("Pega el link de tu página de Google para guardar"); return; }
    try {
      const res = await fetch("/api/panel/valoraciones", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restaurantId: rid, reviewMode: m, googleReviewUrl: gl.trim() || null, reviewReward: rg.trim() || null }),
      });
      if (!res.ok) throw new Error();
      guardado.current = { modo: m, google: gl.trim(), regalo: rg.trim() };
      onChange({ ...r, modo: m, google: gl.trim(), regalo: rg.trim() });
      say(m === "off" ? "Listo: la carta no muestra el botón de reseña" : m === "google" ? "Listo: el botón lleva a Google" : "Listo: las reseñas quedan aquí");
    } catch { say("No se pudo guardar"); }
  };
  const marcar = async (id: string) => {
    onChange({ ...r, lista: r.lista.map((x) => (x.id === id ? { ...x, nueva: false } : x)), sinLeer: Math.max(0, r.sinLeer - 1) });
    try { await fetch("/api/panel/resenas", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) }); }
    catch { say("No se pudo marcar"); }
  };

  if (d.sucursales) {
    const MODO = { off: "No muestra el botón", google: "Lleva a Google", private: "Se reciben en el panel" } as const;
    return (<>
      <div className="cr-box sa-rvm">
        <div className="cr-eb" style={{ marginTop: 0 }}>Reseñas desde la carta en cada sucursal</div>
        <div className="sa-sl">{d.sucursales.map((x) => <span key={x.id}><b>{x.nombre}</b><small>{MODO[x.resenas]}</small></span>)}</div>
        <small className="cr-hint">Se configura en cada sucursal. Las reseñas de Google se ven en Google.</small>
      </div>
      <Kpis items={[
        { c: "#F59E0B", label: "Nota promedio", value: r.promedio != null ? `★ ${n1(r.promedio)}` : "—", sub: `${r.delMes.toLocaleString("es-CL")} ${r.delMes === 1 ? "reseña" : "reseñas"} este mes` },
        { c: "#FEAC01", label: "Sin leer", value: r.sinLeer.toLocaleString("es-CL"), sub: "llegaron por la carta" },
      ]} />
      <ListaResenas lista={r.lista} marcar={marcar} pagina={pagina} onPagina={(n) => irPagina(setSp, n)} />
    </>);
  }

  return (<>
    <div className="cr-box sa-rvm">
      <div className="cr-eb" style={{ marginTop: 0 }}>Cuando alguien quiere dejar una reseña desde la carta</div>
      <Seg value={modo} options={[["off", "No mostrar"], ["google", "Ir a Google"], ["private", "En mi panel"]]} onChange={(m) => { setModo(m); if (m !== "google" || google.trim()) guardar(m); }} />
      <small className="cr-hint">
        {modo === "off" ? "La carta no muestra el botón de reseña." : modo === "google" ? "El botón de la carta lleva directo a tu página de Google." : "Las reseñas llegan solo a ti. Te avisamos por correo cada vez que llega una."}
      </small>
      {modo === "google" && (<>
        <label className="lb" htmlFor="sa-google">Link de tu página de Google</label>
        <input id="sa-google" className="cr-in" value={google} placeholder="https://g.page/r/…/review" onChange={(x) => setGoogle(x.target.value)} onBlur={() => guardar()} />
      </>)}
      {modo !== "off" && (<>
        <label className="lb" htmlFor="sa-regalo">Regalo por dejar una reseña <small>opcional</small></label>
        <input id="sa-regalo" className="cr-in" value={regalo} placeholder="Ej.: un café gratis en tu próxima visita" maxLength={120} onChange={(x) => setRegalo(x.target.value)} onBlur={() => guardar()} />
      </>)}
    </div>
    {modo === "private" && (<>
      <Kpis items={[
        { c: "#F59E0B", label: "Nota promedio", value: r.promedio != null ? `★ ${n1(r.promedio)}` : "—", sub: `${r.delMes.toLocaleString("es-CL")} ${r.delMes === 1 ? "reseña" : "reseñas"} este mes` },
        { c: "#FEAC01", label: "Sin leer", value: r.sinLeer.toLocaleString("es-CL"), sub: "llegaron por la carta" },
      ]} />
      <ListaResenas lista={r.lista} marcar={marcar} pagina={pagina} onPagina={(n) => irPagina(setSp, n)} />
    </>)}
    {modo === "google" && <p className="cr-hint">Las reseñas de Google se ven y se responden en Google. Aquí no aparecen.</p>}
  </>);
}

function ListaResenas({ lista, marcar, pagina, onPagina }: { lista: Resena[]; marcar: (id: string) => void; pagina: number; onPagina: (n: number) => void }) {
  const p = Math.min(pagina, Math.max(1, Math.ceil(lista.length / POR_PAGINA)));
  return (<>
    <VfStyles />
    <div className={lista.length ? "vf-list" : "cr-list"}>
      {lista.length ? lista.slice((p - 1) * POR_PAGINA, p * POR_PAGINA).map((x) => (
        <ValoracionFila key={x.id} nombre={x.autor} nota={x.nota} comentario={x.comentario} lugar={x.sucursal} fecha={x.fecha}
          extra={x.nueva && <span className="vf-nu"><em className="cr-nud">Nueva</em><Btn className="cr-sm" onClick={() => marcar(x.id)}>Marcar leída</Btn></span>} />
      )) : <div className="cr-empty"><b>Todavía no hay reseñas</b>Cuando alguien deje una desde la carta, aparece aquí.</div>}
    </div>
    <Paginador pagina={p} total={lista.length} porPagina={POR_PAGINA} onPagina={onPagina} />
  </>);
}

function SaStyles() {
  return <style>{`
.sa-rvm{padding:14px 16px}
.sa-pr{display:flex;gap:8px;align-items:center}
.sa-pr input{flex:1;min-width:0}
.sa-pr .q-btn{flex:none;white-space:nowrap}
.sa-ok{color:#15803d}
.sa-rvm .cr-seg{margin-top:4px}
.sa-rvm label.lb{display:block;font-size:13px;font-weight:600;margin:12px 0 5px}
.sa-rvm label.lb small{font-weight:500;color:var(--mute)}
.sa-rv.nu{background:#FFFCF6}
.sa-f{flex:none;font-size:12px;color:var(--ink3);white-space:nowrap;text-align:right}
.sa-fs{display:block;font-size:11.5px;color:var(--ink3)}
.sa-sl{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:8px;margin-top:6px}
.sa-sl>span{display:flex;flex-direction:column;padding:9px 12px;border:1px solid var(--line);border-radius:10px}
.sa-sl b{font-size:13.5px}.sa-sl small{font-size:12px;color:var(--ink3)}
.cr .cr-kc+.cr-list{margin-top:0}
.sa-rvm+.cr-kc{margin-top:12px}
@media(max-width:700px){
 .sa-rv{flex-wrap:wrap;row-gap:6px}
 .sa-rv .cr-nm{flex:1 1 calc(100% - 56px)}
 .sa-rv .sa-f{margin-left:52px;flex:1}
 .cr .q-pan-f>a.q-btn{flex:1;justify-content:center}
}
`}</style>;
}

/** El pedido de una valoración, completo (productos, totales, pago y entrega). */
function Pedido({ r, d }: { r: RespFull; d: RespFull["detalle"] }) {
  if (!r.pedido) return null;
  return (<>
          <div className="cr-p2"><span><b>{r.pedido.numero ? `Pedido #${r.pedido.numero}` : "Pedido"}</b> <small>· Tienda online · {d?.tipo || r.pedido.tipo}</small></span><small>{cuando(d?.fecha || r.fecha)}</small></div>
          {d ? (<>
            <ul className="cr-its">{d.items.map((it, i) => (
              <li key={i}><span className="q">{it.qty}×</span><span className="n">{it.nombre}{it.opciones.length > 0 && <small>{it.opciones.join(" · ")}</small>}{it.nota && <small>Nota: {it.nota}</small>}</span><b>{it.total ? peso(it.total) : ""}</b></li>
            ))}</ul>
            <div className="cr-tot">
              {d.descuento > 0 && <div><span>Descuento{d.cupon ? ` (${d.cupon})` : ""}</span><span>−{peso(d.descuento)}</span></div>}
              {d.envio > 0 && <div><span>Envío</span><span>{peso(d.envio)}</span></div>}
              <div className="t"><span>Total</span><span>{peso(d.total)}</span></div>
            </div>
            <div className="cr-kv">
              <div><span>Pago</span><b>{PAGO[d.pago] || d.pago}{d.pagado ? " · pagado" : ""}</b></div>
              <div><span>Entrega</span><b>{d.tipo}{d.direccion ? ` · ${d.direccion}` : ""}</b></div>
              {d.telefono && <div><span>Teléfono</span><b><a href={`tel:${d.telefono}`}>{d.telefono}</a></b></div>}
              {r.email && <div><span>Correo</span><b>{r.email}</b></div>}
              {d.notas && <div><span>Nota del pedido</span><b>{d.notas}</b></div>}
              {r.sucursal && <div><span>Sucursal</span><b>{r.sucursal}</b></div>}
            </div>
          </>) : <div className="cr-p2"><span>{r.pedido.items || "—"}</span><small>{r.sucursal}</small></div>}
          </>);
}

/** ?ver=pedido|cliente dentro del panel de la valoración (con atrás del navegador). */
function useVer(): ["pedido" | "cliente" | "correo" | null, (v: "pedido" | "cliente" | "correo" | null) => void] {
  const leer = () => { if (typeof window === "undefined") return null; const v = new URLSearchParams(window.location.search).get("ver"); return v === "pedido" || v === "cliente" || v === "correo" ? v : null; };
  const [ver, setVer] = useState<"pedido" | "cliente" | "correo" | null>(leer);
  useEffect(() => { const h = () => setVer(leer()); window.addEventListener("popstate", h); return () => window.removeEventListener("popstate", h); }, []);
  useEffect(() => () => { const u = new URL(window.location.href); if (u.searchParams.has("ver")) { u.searchParams.delete("ver"); window.history.replaceState(window.history.state, "", u.pathname + u.search); } }, []);
  const ir = (v: "pedido" | "cliente" | "correo" | null) => {
    const u = new URL(window.location.href);
    if (v) { u.searchParams.set("ver", v); window.history.pushState(window.history.state, "", u.pathname + u.search); }
    else { u.searchParams.delete("ver"); window.history.replaceState(window.history.state, "", u.pathname + u.search); }
    setVer(v);
  };
  return [ver, ir];
}

type MF = {
  anonimo?: boolean; nombre: string; email: string | null; telefono: string | null; estado: string; pedidos: number; gastado: number; ticket: number;
  frecuenciaDias: number | null; favoritos: string[]; canal: string[]; satisfaccion: { promedio: number; n: number } | null; cumple: string | null;
  eventos: { t: string; tipo: string; titulo: string; detalle: string }[];
};
const ESTADO_TXT: Record<string, [string, string]> = { activo: ["Activo", "ok"], nuevo: ["Nuevo", "pay"], riesgo: ["En riesgo", "pay"], perdido: ["Perdido", "anon"] };

/** Resumen de la ficha del cliente dentro del panel (misma API que Clientes: /api/panel/clientes-v2/ficha). */
function MiniFicha({ id, rid }: { id: string; rid: string | null }) {
  const [f, setF] = useState<MF | null | undefined>(undefined);
  useEffect(() => {
    if (!rid) return;
    let vivo = true; setF(undefined);
    fetch(`/api/panel/clientes-v2/ficha?restaurantId=${rid}&id=${encodeURIComponent(id)}`).then((x) => (x.ok ? x.json() : null)).then((j) => { if (vivo) setF(j && !j.anonimo ? j : null); }).catch(() => { if (vivo) setF(null); });
    return () => { vivo = false; };
  }, [id, rid]);
  if (f === undefined) return <div className="cr-pes"><div className="cr-skl"><i /><i /><i /><i /><i /></div></div>;
  if (!f) return <div className="cr-pes"><p className="cr-mu" style={{ margin: 0 }}>No encontramos la ficha de este cliente.</p></div>;
  const est = ESTADO_TXT[f.estado] || [f.estado, "anon"];
  return (<>
    <div className="cr-pes">
      <div className="cr-mf-h"><span className={`cr-pp ${est[1]}`}>{est[0]}</span>{f.satisfaccion && <span className="cr-mf-s">★ {n1(f.satisfaccion.promedio)} <small>({f.satisfaccion.n})</small></span>}</div>
      <div className="cr-mf-c">
        {f.email && <span><Mail />{f.email}</span>}
        {f.telefono && <span><Phone /><a href={`tel:${f.telefono}`}>{f.telefono}</a></span>}
      </div>
      <div className="cr-mf-k">
        <div><small>Pedidos</small><b>{f.pedidos.toLocaleString("es-CL")}</b></div>
        <div><small>Gastado</small><b>{peso(f.gastado)}</b></div>
        <div><small>Ticket</small><b>{peso(f.ticket)}</b></div>
        <div><small>Vuelve cada</small><b>{f.frecuenciaDias ? `${f.frecuenciaDias} días` : "—"}</b></div>
      </div>
    </div>
    {f.favoritos.length > 0 && <div className="cr-pes"><h4>Lo que más pide</h4><div className="cr-mf-t">{f.favoritos.slice(0, 6).map((x) => <span key={x}>{x}</span>)}</div></div>}
    {f.eventos.length > 0 && <div className="cr-pes"><h4>Últimos movimientos</h4>
      <ul className="cr-mf-e">{f.eventos.slice(0, 6).map((e, i) => <li key={i}><span><b>{e.titulo}</b>{e.detalle && <small>{e.detalle}</small>}</span><small>{cuando(e.t)}</small></li>)}</ul>
    </div>}
  </>);
}

// ── Escribirle por correo (dueño, dic 2026): descuento, agradecimiento, disculpa o un correo propio ──────────────
// Las plantillas las escribimos nosotros (cambian según el descuento y la nota); el local puede sumar un mensaje suyo.
// Con descuento se crea un cupón de un solo uso para la tienda online (30 días). API: /api/panel/satisfaccion-v2/correo.
type TipoC = "descuento" | "gracias" | "disculpa" | "libre";
const OPC: { k: TipoC; ico: string; t: string; d: string }[] = [
  { k: "descuento", ico: "🎁", t: "Enviarle un descuento", d: "Un cupón para su próximo pedido, con un mensaje que se adapta a su nota." },
  { k: "gracias", ico: "💛", t: "Agradecer su comentario", d: "Para las buenas valoraciones. Puedes sumarle un descuento." },
  { k: "disculpa", ico: "🙏", t: "Pedir disculpas", d: "Una disculpa bien escrita, sin descuento." },
  { k: "libre", ico: "✍️", t: "Escribirlo yo", d: "Tu propio asunto y mensaje, con tu logo y colores." },
];
const PCTS = [10, 15, 20, 25, 30];

function Correo({ r, volver, onClose, onListo }: { r: RespFull; volver: React.ReactNode; onClose: () => void; onListo: () => void }) {
  const [tipo, setTipo] = useState<TipoC>(r.nota != null && r.nota >= 4 ? "gracias" : "descuento");
  const [pct, setPct] = useState<number>(r.nota != null && r.nota >= 4 ? 0 : 15);
  const [mensaje, setMensaje] = useState("");
  const [asunto, setAsunto] = useState("");
  const [cuerpo, setCuerpo] = useState("");
  // Botón propio al final de «Escribirlo yo» (dueño, dic 2026). destino «tienda» = la tienda online del local.
  const [btTexto, setBtTexto] = useState("");
  const [btDestino, setBtDestino] = useState<"tienda" | "otro">("tienda");
  const [btLink, setBtLink] = useState("");
  const [vista, setVista] = useState<{ subject: string; html: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [hecho, setHecho] = useState<{ to: string; codigo: string | null; vence: string | null } | null>(null);
  const [previos, setPrevios] = useState<{ tipo: string; at: string; codigo?: string | null }[]>([]);
  const pctEf = tipo === "disculpa" ? 0 : tipo === "descuento" ? pct || 15 : pct;
  const btUrl = btDestino === "tienda" ? "tienda" : btLink;
  useEffect(() => { fetch(`/api/panel/satisfaccion-v2/correo?id=${encodeURIComponent(r.id)}`).then((x) => (x.ok ? x.json() : null)).then((j) => setPrevios(j?.enviados || [])).catch(() => {}); }, [r.id]);
  // Vista previa del correo real (la arma el servidor), con una pausa mientras se escribe.
  useEffect(() => {
    let vivo = true;
    const t = setTimeout(() => {
      fetch("/api/panel/satisfaccion-v2/correo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: r.id, tipo, pct: pctEf, mensaje, asunto: asunto || "Asunto", cuerpo: cuerpo || "Escribe aquí tu mensaje…", botonTexto: btTexto, botonUrl: btTexto ? btUrl : "", vista: true }) })
        .then((x) => (x.ok ? x.json() : null)).then((j) => { if (vivo && j?.html) setVista({ subject: j.subject, html: j.html }); }).catch(() => {});
    }, 350);
    return () => { vivo = false; clearTimeout(t); };
  }, [r.id, tipo, pctEf, mensaje, asunto, cuerpo, btTexto, btUrl]);
  const enviar = async () => {
    setBusy(true); setErr(null);
    const res = await fetch("/api/panel/satisfaccion-v2/correo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: r.id, tipo, pct: pctEf, mensaje, asunto, cuerpo, botonTexto: btTexto, botonUrl: btTexto ? btUrl : "" }) }).catch(() => null);
    const d = res ? await res.json().catch(() => ({})) : {};
    setBusy(false);
    if (!res?.ok) { setErr(d.error || "No se pudo enviar. Intenta de nuevo."); return; }
    setHecho({ to: d.to, codigo: d.codigo, vence: d.vence });
  };
  if (hecho) return (
    <Panel portal="cr" open onClose={onClose} lead={volver} title="Correo enviado" footer={<Btn kind="pri" onClick={onListo}>Listo</Btn>}>
      <div className="cr-pes"><div className="cm-ok"><span>✓</span><div><b>Le enviamos el correo a {hecho.to}</b>
        {hecho.codigo ? <p>Con el cupón <b className="cr-cod">{hecho.codigo}</b> de {pctEf}% para la tienda online, de un solo uso{hecho.vence ? `, válido hasta el ${hecho.vence}` : ""}. Lo ves en tus cupones.</p> : <p>Si responde, la respuesta llega al correo de QuieroComer del local.</p>}
      </div></div></div>
    </Panel>
  );
  const libre = tipo === "libre";
  const puede = libre ? !!asunto.trim() && !!cuerpo.trim() && (!btTexto.trim() || btDestino === "tienda" || !!btLink.trim()) : true;
  return (
    <Panel portal="cr" open onClose={onClose} lead={volver} title={`Escribirle a ${r.nombre.split(" ")[0]}`}
      footer={<><Btn onClick={onListo}>Cancelar</Btn><Btn kind="pri" onClick={enviar} disabled={busy || !puede}><Mail />{busy ? "Enviando…" : "Enviar correo"}</Btn></>}>
      <div className="cr-pes">
        {previos.length > 0 && <p className="cm-prev">Ya le escribiste {previos.length === 1 ? "una vez" : `${previos.length} veces`} desde esta valoración (la última, {cuando(previos[0].at)}).</p>}
        <h4>¿Qué le quieres enviar?</h4>
        <div className="cm-ops">{OPC.map((o) => (
          <button key={o.k} type="button" className={tipo === o.k ? "on" : ""} aria-pressed={tipo === o.k} onClick={() => { setTipo(o.k); if (o.k === "descuento" && !pct) setPct(15); }}>
            <span className="cm-i">{o.ico}</span><span><b>{o.t}</b><small>{o.d}</small></span>
          </button>
        ))}</div>
      </div>
      {tipo !== "disculpa" && <div className="cr-pes">
        <h4>Descuento{tipo !== "descuento" && <small className="cm-op"> · opcional</small>}</h4>
        <div className="cm-pcts">
          {tipo !== "descuento" && <button type="button" className={!pct ? "on" : ""} onClick={() => setPct(0)}>Sin descuento</button>}
          {PCTS.map((x) => <button key={x} type="button" className={pctEf === x ? "on" : ""} onClick={() => setPct(x)}>{x}%</button>)}
        </div>
        {pctEf > 0 && <p className="cm-n">Creamos un cupón de un solo uso para la tienda online, válido 30 días.</p>}
      </div>}
      <div className="cr-pes">
        {libre ? (<>
          <h4>Tu correo</h4>
          <input className="cr-in" placeholder="Asunto" value={asunto} maxLength={140} onChange={(e) => setAsunto(e.target.value)} />
          <textarea className="cr-in cm-ta" placeholder="Escribe tu mensaje…" value={cuerpo} maxLength={4000} rows={6} onChange={(e) => setCuerpo(e.target.value)} />
          <h4 style={{ marginTop: 16 }}>Botón al final <small className="cm-op">· opcional</small></h4>
          <input className="cr-in" placeholder="Texto del botón (ej: Reservar mesa, Ver la promo)" value={btTexto} maxLength={40} onChange={(e) => setBtTexto(e.target.value)} />
          {btTexto.trim() && (<>
            <p className="cm-n" style={{ margin: "10px 0 6px" }}>¿A dónde lleva?</p>
            <div className="cm-pcts">
              <button type="button" className={btDestino === "tienda" ? "on" : ""} onClick={() => setBtDestino("tienda")}>Mi tienda online</button>
              <button type="button" className={btDestino === "otro" ? "on" : ""} onClick={() => setBtDestino("otro")}>Otro link</button>
            </div>
            {btDestino === "otro" && <input className="cr-in" style={{ marginTop: 8 }} type="url" inputMode="url" placeholder="https://…" value={btLink} maxLength={500} onChange={(e) => setBtLink(e.target.value)} />}
          </>)}
        </>) : (<>
          <h4>Tu mensaje <small className="cm-op">· opcional</small></h4>
          <textarea className="cr-in cm-ta" placeholder="Algo que quieras decirle con tus palabras. Va al final, firmado por tu local." value={mensaje} maxLength={1200} rows={3} onChange={(e) => setMensaje(e.target.value)} />
        </>)}
        {err && <p className="cm-err">{err}</p>}
      </div>
      <div className="cr-pes">
        <h4>Así le llega</h4>
        {vista ? (<div className="cm-pv"><div className="cm-pvh"><small>Para: {r.email}</small><b>{vista.subject}</b></div><iframe title="Vista previa del correo" srcDoc={vista.html} sandbox="" /></div>) : <div className="cr-skl"><i /><i /><i /></div>}
      </div>
    </Panel>
  );
}
