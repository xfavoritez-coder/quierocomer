"use client";
// Clientes › Recuperación (diseño nuevo, 004 «Clientes v56» · capturas clientes-recuperacion-*).
// Funciona como hoy (solo correo, solo clientes perdidos con 2 o más pedidos): encuesta «¿por qué no volviste?» y,
// 3 días después, un cupón. Esta pantalla solo muestra y configura.
// APIs: /api/panel/recuperacion-v2 (lectura) · /api/panel/ecommerce/settings (guardar config, ya existía) ·
//       /api/panel/ecommerce/recovery/import (clientes de antes, ya existía).
// Direcciones: ?ver=recuperados|en-espera|no-volvieron|proximos · ?cliente=<nombre> (panel) · ?configurar=1 (panel) ·
//   ?como=1 (modal «¿Cómo funciona?») · ?periodo=7d|30d|mes|mes-pasado (Resultados; sin nada = desde siempre) · ?orden=recuperado|contacto|sin-venir|monto&dir=asc (lista; por defecto lo más nuevo arriba).
import { useVistaSucursal } from "@/components/v2/vistaSucursal";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, ChevronRight, CircleHelp, Plus, Search, Store } from "lucide-react";
import { useSessionContext } from "@/lib/admin/SessionContext";
import { Btn, Panel, Toast, V2Styles, fmt, slugify, Girando } from "@/components/v2/ui";
import { diasPrueba, type Local } from "@/components/v2/modulos/catalogo";
import { Avi, CrmStyles, Franja, Interruptor, Seg, fechaCorta, fijarAlto, sale, useUrl } from "./crm";
import { RecuperacionResultados, PERIODOS_REC, haceCuanto } from "./RecuperacionResultados";

const RESP_CSS = `
.cr-resp{margin-bottom:22px}
.cr-rr{align-items:flex-start!important}
.cr-rb{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px}
.cr-rh{display:flex;align-items:baseline;justify-content:space-between;gap:10px}
.cr-rh b{font-size:14px;color:var(--ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cr-rh time{flex:none;font-size:12px;color:var(--ink3);white-space:nowrap}
.cr-re{font-size:12px;color:var(--ink3);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cr-rm{font-size:13px;color:var(--ink2)}.cr .cr-rm b{display:inline;font-size:13px;color:var(--ink)}
.cr-rb q{display:block;margin-top:4px;background:#FFF8E6;border:1px solid #FCE3A6;border-radius:10px;padding:8px 10px;font-size:13px;font-style:italic;color:var(--ink2);white-space:pre-wrap;overflow-wrap:anywhere}
.cr-rb q::before{content:"«"}.cr-rb q::after{content:"»"}
.cr-rn{font-size:12px;color:var(--mute)}
.cr-mas{display:block;width:100%;padding:12px;border-top:1px solid #F3F1EC;background:#fff;font:600 13px inherit;font-family:inherit;color:var(--amber-ink);cursor:pointer}
.cr-mas:hover{background:#FCFBF9}
.cr-pag{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:12px 2px 0;font-size:12.5px;color:var(--ink3);flex-wrap:wrap}
.cr-pag>div{display:flex;align-items:center;gap:4px}
.q .cr-pag button{min-width:32px;height:32px;padding:0 8px;border-radius:9px;border:1px solid var(--line);background:#fff;font-size:13px;font-weight:600;color:var(--ink2)}
.q .cr-pag button:hover:not(:disabled){border-color:#D6D3D1}
.q .cr-pag button.on{background:#FFF4D6;color:#A86E00;border-color:#F7DD9A}
.q .cr-pag button:disabled{opacity:.4;cursor:default}
.cr-pag em{font-style:normal;padding:0 2px;color:var(--mute)}
@media (max-width:640px){.cr-rh{flex-direction:column;gap:1px}.cr-rr>svg.cr-chev{display:none}}
.cr .q-ov{z-index:1100}
.cr-bus{display:flex;align-items:center;gap:8px;padding:0 12px;height:40px;margin:0 0 10px;border:1px solid #E7E5E0;border-radius:12px;background:#fff;max-width:420px}
.cr-bus:focus-within{border-color:#F7DD9A;box-shadow:0 0 0 3px #FFF8E8}
.cr-bus svg{width:16px;height:16px;color:#A8A29E;flex:none}
.cr-bus input{flex:1;min-width:0;border:0;outline:0;background:none;font:inherit;font-size:14px;color:var(--ink)}
.q .cr-bus button{flex:none;font-size:18px;line-height:1;color:#A8A29E;padding:0 2px}
.cr-rsm{padding:9px 0;border-bottom:1px solid #F3F1EC;font-size:13px;color:#57534E}.cr-rsm:last-of-type{border-bottom:0}
.q button.cr-rsm{display:block;width:100%;text-align:left}.q button.cr-rsm:hover b{text-decoration:underline}
.cr-rsm b{color:#292524;font-weight:600}.cr-rsm time{float:right;font-size:11.5px;color:#A8A29E;margin-left:8px}
.cr-rsm q{display:block;margin-top:4px;background:#FFF8E6;border:1px solid #FCE3A6;border-radius:9px;padding:6px 9px;font-style:italic;color:#57534E;font-size:12.5px;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.cr-rsm q::before{content:"«"}.cr-rsm q::after{content:"»"}
.cr-rsp{display:flex;flex-direction:column}
.cr-rsp .cr-cats{margin:0 20px 8px}
.cr-dh{display:flex;flex-wrap:wrap;gap:6px;margin:4px 0 2px}
.cr-dh span{font-size:12px;font-weight:600;padding:3px 10px;border-radius:99px;background:#F5F4F1;color:#57534E;border:1px solid #ECEAE5}
.cr-ped{border:1px solid #EFEDE8;border-radius:14px;padding:12px 14px;background:#FCFBF9}
.cr-ped .cr-p2{font-size:13.5px}
.cr-ped .tot b{font:700 16px var(--mono);color:#15803d}
.cr-ins{margin:10px 0 0;font-size:12.5px;color:var(--ink3);line-height:1.5}
`;


type Estado = "recuperada" | "en-espera" | "no-volvio" | "proximo";
type Fila = {
  id: string; nombre: string; email: string; clienteId: string | null; estado: Estado;
  venia: number | null; sinVenir: number | null; ultimo: string | null;
  encuesta: { paso: "enviada" | "abierta" | "respondida" | "cola"; fecha: string | null; motivo: string | null; detalle: string | null; comentario: string | null } | null;
  cupon: { codigo: string | null; paso: "enviado" | "abierto" | "usado" | "cola"; fecha: string | null; enviado?: string | null } | null;
  contacto?: string | null;
  sucursal?: string | null;
  volvio: { fecha: string; canal: string; en?: string | null; detalle: string; monto: number; descuento: number; despues: { n: number; monto: number; pedidos: boolean } } | null;
  sale: string | null; saleQue: "encuesta" | "cupon" | null;
};
type Datos = {
  config: { activa: boolean; cupon: number; maxCorreos: number; diasEncuesta: number };
  kpis: { contactados: number; volvieron: number; venta: number; cuponesEnviados: number; cuponesUsados: number };
  motivos: [string, number][]; respuestas: number; filas: Fila[]; totalProximos: number; importados: number;
  activas?: string[];
  hermanas?: { id: string; nombre: string; activa: boolean }[];
};

// Lo último que se cargó, para mostrarlo al instante al volver (y se actualiza por detrás).
const CACHE = new Map<string, Datos>();
const SS = (k: string) => `qc_recup:${k}`;
function leerCache(k: string): Datos | null {
  const m = CACHE.get(k); if (m) return m;
  try { const v = sessionStorage.getItem(SS(k)); if (v) { const d = JSON.parse(v) as Datos; CACHE.set(k, d); return d; } } catch { /* sin caché */ }
  return null;
}
function guardarCache(k: string, d: Datos) {
  CACHE.set(k, d);
  try { const v = JSON.stringify(d); if (v.length < 1_500_000) sessionStorage.setItem(SS(k), v); } catch { /* sin caché */ }
}

const VER: [string, string, Estado | null][] = [
  ["todos", "Todos", null], ["recuperados", "Recuperados", "recuperada"], ["en-espera", "En espera", "en-espera"],
  ["no-volvieron", "No volvieron", "no-volvio"], ["proximos", "Próximos envíos", "proximo"],
];
const PILL: Record<Estado, [string, string]> = { recuperada: ["Recuperada", "ok"], "en-espera": ["En espera", "pay"], "no-volvio": ["No volvió", "anon"], proximo: ["Próximo envío", "pay"] };
const DIA = 864e5;
const norm = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

const EPill = ({ e }: { e: Estado }) => <span className={`cr-pp ${PILL[e][1]}`}>{PILL[e][0]}</span>;

function pasos(r: Fila) {
  if (r.estado === "proximo") return <>Encuesta sale {r.sale ? sale(r.sale) : "pronto"}</>;
  const e = r.encuesta;
  const enc = !e ? null : e.paso === "respondida" ? <>Encuesta: {e.motivo || "respondida"}</> : e.paso === "abierta" ? "Encuesta abierta, sin responder" : e.paso === "cola" ? "Encuesta en cola" : "Encuesta sin abrir";
  const c = r.cupon;
  const cup = c ? (c.paso === "usado" ? <>usó el cupón {c.codigo ? <b className="cr-cod">{c.codigo}</b> : null}</> : c.paso === "abierto" ? "cupón sin usar" : c.paso === "cola" ? "cupón en cola" : "cupón sin abrir") : r.sale ? `cupón sale ${sale(r.sale)}` : null;
  return <>{enc}{enc && cup ? " · " : ""}{cup}</>;
}

export default function RecuperacionV2() {
  const session = useSessionContext();
  const rid = session?.selectedRestaurantId || null;
  const router = useRouter();
  const [sp, setSp] = useUrl();
  const ver = VER.some((v) => v[0] === sp.get("ver")) ? sp.get("ver")! : "todos";
  const clienteSlug = sp.get("cliente");
  const configurar = sp.get("configurar") === "1";
  const como = sp.get("como") === "1";
  const ORDEN = ["reciente", "recuperado", "sin-venir", "monto"] as const;
  const orden = (ORDEN as readonly string[]).includes(sp.get("orden") || "") ? (sp.get("orden") as (typeof ORDEN)[number]) : "reciente";
  const asc = sp.get("dir") === "asc";

  const [datos, setDatos] = useState<Datos | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const say = (t: string) => { setToast(t); setTimeout(() => setToast(null), 2800); };

  // Vista «Todas las sucursales» o «Todas · {marca}»: la recuperación de todas juntas (ids=a,b,c).
  const vista = useVistaSucursal();
  const ids = vista.tipo !== "una" && vista.ids.length > 1 ? vista.ids : null;
  const suc = ids ? `ids=${ids.join(",")}` : `restaurantId=${rid}`;
  const load = useCallback(() => {
    if (!rid) return;
    setErr(null);
    fetch(`/api/panel/recuperacion-v2?${suc}`)
      .then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.error || "Error"); setDatos(d); guardarCache(suc, d); })
      .catch((e) => setErr(e.message || "No se pudo cargar la recuperación"));
  }, [rid, suc]);
  useEffect(() => { setDatos(leerCache(suc)); }, [suc]);
  useEffect(() => { load(); }, [load]);

  // Nombre en la dirección (/…?cliente=paula-herrera); si se repite, con un número.
  const slugs = useMemo(() => {
    const m = new Map<string, Fila>(); const por = new Map<string, string>();
    for (const f of datos?.filas || []) {
      const b = slugify(f.nombre) || "cliente"; let s = b; let i = 2;
      while (m.has(s)) s = `${b}-${i++}`;
      m.set(s, f); por.set(f.id, s);
    }
    return { m, por };
  }, [datos]);
  const abrir = (id: string) => setSp({ cliente: slugs.por.get(id) || null, configurar: null });
  // Buscador de la lista (dueño, dic 2026): por nombre, correo o cupón; sin tildes ni mayúsculas.
  const [busca, setBusca] = useState("");
  const q = norm(busca.trim());
  const base = useMemo(() => (datos?.filas || []).filter((f) => !q || norm(`${f.nombre} ${f.email} ${f.cupon?.codigo || ""}`).includes(q)), [datos, q]);
  const conteo = useMemo(() => {
    const c: Record<string, number> = { todos: base.length };
    for (const [k, , e] of VER) if (e) c[k] = base.filter((f) => f.estado === e).length;
    if (datos && !q) { c.proximos = datos.totalProximos; c.todos = datos.filas.filter((f) => f.estado !== "proximo").length + datos.totalProximos; }
    return c;
  }, [datos, base, q]);
  const lista = useMemo(() => {
    const e = VER.find((v) => v[0] === ver)?.[2];
    const l = base.filter((f) => !e || f.estado === e);
    if (orden === "reciente" && !asc) return l; // ya viene de lo más nuevo a lo más viejo
    const t = (d?: string | null) => (d ? new Date(d).getTime() : null);
    const v = (f: Fila): number | null => orden === "recuperado" ? t(f.volvio?.fecha) : orden === "sin-venir" ? f.sinVenir : orden === "monto" ? (f.volvio?.monto ?? null)
      : t(f.volvio?.fecha) ?? Math.max(...[f.encuesta?.fecha, f.cupon?.fecha, f.contacto].map(t).filter((x): x is number => x != null), 0);
    return l.slice().sort((a, b) => {
      const x = v(a), y = v(b);
      if (x == null || y == null) return x == null && y == null ? 0 : x == null ? 1 : -1; // sin dato, al final
      return asc ? x - y : y - x;
    });
  }, [base, ver, orden, asc]);
  // Lista de a 10 (dueño, dic 2026): con miles de clientes pintarlos todos hacía lenta la pantalla.
  const POR_PAG = 10;
  const [pag, setPag] = useState(1);
  useEffect(() => { setPag(1); }, [ver, orden, asc, suc, q]);
  const nPags = Math.max(1, Math.ceil(lista.length / POR_PAG));
  const pagina = lista.slice((Math.min(pag, nPags) - 1) * POR_PAG, Math.min(pag, nPags) * POR_PAG);
  const listaRef = useRef<HTMLDivElement>(null);
  const irPag = (n: number) => { setPag(n); listaRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }); };
  const ordenar = (k: (typeof ORDEN)[number]) => setSp({ orden: k === "reciente" ? null : k, dir: k === orden && !asc ? "asc" : null });
  const conVolvio = lista.some((f) => f.volvio);
  const abierto = clienteSlug ? slugs.m.get(clienteSlug) || null : null;

  const k = datos?.kpis;
  const pct = datos?.config.cupon || 15;
  const on = !!datos?.config.activa;
  // Encender o apagar desde la franja (una sucursal, o todas las de la vista).
  // Sucursales de la vista sin el módulo (dueño, dic 2026): se nombran una vez en la franja y no se encienden.
  const sinMod = ids ? ids.map((id) => session?.restaurants.find((x) => x.id === id) as (Local & { name: string; campanasOn?: boolean }) | undefined).filter((x): x is Local & { name: string; campanasOn?: boolean } => !!x && x.campanasOn === false) : [];
  const sinModTxt = sinMod.length ? <small>{sinMod.length === 1 ? sinMod[0].name : `${sinMod.slice(0, -1).map((x) => x.name).join(", ")} y ${sinMod[sinMod.length - 1].name}`} {sinMod.length === 1 ? "no tiene" : "no tienen"} Campañas y recuperación.</small> : null;
  const objetivo = ids ? ids.filter((id) => !sinMod.some((x) => x.id === id)) : rid ? [rid] : [];
  const nAct = ids ? (datos?.activas || []).filter((x) => ids.includes(x)).length : on ? 1 : 0;
  const [cambiando, setCambiando] = useState(false);
  const prueba = diasPrueba((session?.restaurants.find((x) => x.id === rid) as Local | undefined)?.pruebas?.["recuperacion-de-clientes"]);
  const [apagar, setApagar] = useState(false);
  const cambiar = async (v: boolean) => {
    setCambiando(true); setApagar(false);
    try {
      for (const id of objetivo) {
        const g = await fetch(`/api/panel/ecommerce/settings?restaurantId=${id}`);
        const d = await g.json();
        if (!g.ok || !d?.config) throw new Error(d?.error || "No se pudo leer la configuración");
        if (!!d.config.recovery?.enabled === v) continue;
        d.config.recovery = { ...d.config.recovery, enabled: v };
        const p = await fetch("/api/panel/ecommerce/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: id, config: d.config }) });
        if (!p.ok) throw new Error((await p.json().catch(() => ({}))).error || "No se pudo guardar");
      }
      say(v ? "Recuperación automática activada" : "Recuperación automática apagada");
      try { Object.keys(sessionStorage).filter((k) => k.startsWith("qc_cnt_cli")).forEach((k) => sessionStorage.removeItem(k)); } catch {}
      window.dispatchEvent(new CustomEvent("qc-recuperacion", { detail: v }));
      load();
    } catch (e) { say((e as Error).message || "No se pudo guardar"); }
    finally { setCambiando(false); }
  };

  // Nunca la usó y está apagada (una sucursal): la vitrina del módulo, con prueba gratis de 7 días.
  // Sin el módulo «Campañas y recuperación» la página lleva a su vitrina (ConModulo, en la ruta).

  return (
    <div className="q cr">
      <V2Styles /><CrmStyles /><style>{RESP_CSS}</style>
      <div className="cr-hd">
        <div className="cr-ttl"><h1>Recuperación</h1><button className="cr-como" onClick={() => setSp({ como: "1", cliente: null, configurar: null })}><CircleHelp />¿Cómo funciona?</button></div>
        <p>Encuesta y cupón automáticos para los que dejaron de venir.</p>
        <AvisoTienda ids={ids || (rid ? [rid] : [])} />
      </div>
      {err && <div className="cr-err">{err} <button className="cr-lnk" onClick={load}>Reintentar</button></div>}
      {!datos ? (!err && <Girando texto="Cargando recuperación…" />) : (<>
        <Franja on={on} accion={ids ? undefined : "Configurar"} onAccion={() => setSp({ configurar: "1", cliente: null })}
          extra={<button type="button" role="switch" aria-checked={on} aria-label={on ? "Apagar la recuperación automática" : "Activar la recuperación automática"} title={on ? "Apagar" : "Activar"}
            disabled={cambiando} className={`cr-sw${on ? " is-on" : ""}`} onClick={() => (on ? setApagar(true) : cambiar(true))} />}>
          {on && ids ? <><b>{nAct >= ids.length ? `Activa en las ${ids.length} sucursales` : `Activa en ${nAct} de ${ids.length} sucursales`}</b>{sinModTxt || <small className="cr-only-d">Cada mañana revisa quién dejó de venir y le escribe por correo.</small>}</>
            : on ? <><b>Recuperación automática activada.</b> <span className="cr-only-d">{prueba ? <>Prueba gratis: {prueba === 1 ? "queda 1 día" : `quedan ${prueba} días`}.</> : "Cada mañana revisa quién dejó de venir y le escribe por correo."}</span></>
            : <><b>Recuperación automática apagada.</b> No se envía nada.{sinModTxt}</>}
        </Franja>
        <RecuperacionResultados filas={datos.filas} multi={!!ids}
          periodo={PERIODOS_REC.some((p) => p[0] === sp.get("periodo")) ? sp.get("periodo")! : "todo"}
          onPeriodo={(p) => setSp({ periodo: p === "todo" ? null : p })}
          onAbrir={abrir}
          lado={<Respuestas filas={datos.filas} onAbrir={abrir} />} />
        <h2 className="cr-lt">Clientes</h2>
        <div className="cr-grid cr-g1">
          <div>
            <label className="cr-bus"><Search /><input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar cliente por nombre, correo o cupón" aria-label="Buscar cliente" />
              {busca && <button type="button" onClick={() => setBusca("")} aria-label="Limpiar búsqueda">×</button>}</label>
            <div className="cr-cats" role="tablist">
              {VER.map(([key, l]) => (
                <button key={key} role="tab" aria-selected={ver === key} className={ver === key ? "is-on" : ""} onClick={(e) => { fijarAlto(e.currentTarget); setSp({ ver: key === "todos" ? null : key }); }}>
                  {l} <span>{(conteo[key] || 0).toLocaleString("es-CL")}</span>
                </button>
              ))}
            </div>
            <div className="cr-list" ref={listaRef}>
              {lista.length > 1 && ver !== "proximos" && (
                <div className="cr-ord">
                  <span>Ordenar:</span>
                  {([["reciente", "Más reciente"], ["recuperado", "Fecha en que volvió"], ["monto", "Monto"], ["sin-venir", "Días sin venir"]] as const)
                    .filter(([k]) => conVolvio || (k !== "recuperado" && k !== "monto")).map(([k, l]) => (
                    <button key={k} className={orden === k ? "on" : ""} onClick={(e) => { fijarAlto(e.currentTarget); ordenar(k); }}>{l}{orden === k && (asc ? <ArrowUp /> : <ArrowDown />)}</button>
                  ))}
                </div>
              )}
              {lista.length ? pagina.map((r, i) => (
                <button key={r.id} className="cr-row" onClick={() => abrir(r.id)}>
                  <Avi nombre={r.nombre} i={i} neutro />
                  <span className="cr-nm"><b>{r.nombre}</b><small>{ids && r.sucursal && r.estado !== "proximo" ? `${r.sucursal} · ` : ""}{pasos(r)}{r.volvio?.en ? ` · volvió en ${r.volvio.en}` : ""}</small></span>
                  {conVolvio && <span className="cr-cst cr-only-d"><small>Volvió</small><b>{r.volvio ? fechaCorta(r.volvio.fecha) : "—"}</b></span>}
                  <span className="cr-cst cr-only-d"><small>Sin venir</small><b>{r.sinVenir != null ? `${r.sinVenir} días` : "—"}</b></span>
                  <span className="cr-rs"><EPill e={r.estado} />{r.volvio && <b>{fmt(r.volvio.monto)}</b>}</span>
                  <ChevronRight className="cr-chev" />
                </button>
              )) : (
                <div className="cr-empty">
                  <b>{q ? `Nadie coincide con «${busca.trim()}»` : ver === "proximos" ? "No hay envíos en cola" : datos.filas.length ? "Nada por aquí" : "Todavía no le escribimos a nadie"}</b>
                  {q ? "Prueba con otro nombre, correo o cupón." : ver === "proximos" ? (on ? "Cuando un cliente deje de venir, aparece aquí antes de recibir la encuesta." : "La recuperación automática está apagada.")
                    : datos.filas.length ? "Prueba con otro filtro." : on ? "Cada mañana revisamos quién dejó de venir. Los primeros correos aparecen aquí." : "Actívala y cada mañana les escribimos a los clientes que dejaron de venir."}
                </div>
              )}
            </div>
            {nPags > 1 && <Paginas pag={Math.min(pag, nPags)} n={nPags} total={lista.length} porPag={POR_PAG} onIr={irPag} />}
            {datos.totalProximos > 60 && ver === "proximos" && <p className="cr-hint">Se muestran los 60 envíos más cercanos de {datos.totalProximos.toLocaleString("es-CL")}.</p>}
            <p className="cr-hint">Solo se escribe a clientes perdidos que ya habían pedido 2 veces o más. Un mismo cliente recibe la encuesta y el cupón una sola vez.</p>
          </div>
        </div>
      </>)}

      {datos && <Detalle r={abierto} pct={pct} multi={!!ids} onClose={() => setSp({ cliente: null })}
        onFicha={(id) => router.push(`/panel/clientes?cliente=${encodeURIComponent(id)}`)} />}
      {datos && <ComoFunciona open={como} datos={datos} onClose={() => setSp({ como: null })} />}
      {datos && configurar && rid && !ids && <Configurar rid={rid} datos={datos} onClose={() => setSp({ configurar: null })} onSaved={(t) => { say(t); load(); }} onErr={say} />}
      {apagar && createPortal(
        <div className="cr-cfm-ov" onMouseDown={(e) => { if (e.target === e.currentTarget) setApagar(false); }}>
          <div className="cr-cfm" role="dialog" aria-modal="true" aria-label="Apagar la recuperación">
            <b>¿Apagar la recuperación automática?</b>
            <p>{ids ? `En las ${objetivo.length} sucursales de esta vista. ` : ""}Se dejan de enviar encuestas y cupones a los clientes que dejaron de venir. Lo que ya se envió sigue igual y puedes volver a activarla cuando quieras.</p>
            <div><button type="button" className="q-btn q-ghost" onClick={() => setApagar(false)}>Cancelar</button><button type="button" className="q-btn q-pri" onClick={() => cambiar(false)}>Apagar</button></div>
          </div>
        </div>, document.body)}
      <Toast text={toast} />
    </div>
  );
}

// La recuperación funciona a través de la tienda online: el correo lleva al cliente a la tienda y el cupón se usa al
// pedir ahí. Si la sucursal (o alguna de la vista) no tiene la tienda activa, se avisa con un link para activarla;
// si la tiene, solo una línea sutil que lo explica.
function AvisoTienda({ ids }: { ids: string[] }) {
  const session = useSessionContext();
  const router = useRouter();
  if (!session || !ids.length) return null;
  const locs = ids.map((id) => session.restaurants.find((r) => r.id === id)).filter(Boolean) as { id: string; name: string; branchName?: string | null; ecommerceEnabled?: boolean }[];
  if (!locs.length) return null;
  const sin = locs.filter((r) => !r.ecommerceEnabled);
  // Con tienda en todas: no se repite aquí (dueño, dic 2026: «mucho texto»); la explicación está en «¿Cómo funciona?».
  if (!sin.length) return null;
  const nom = (r: { name: string; branchName?: string | null }) => r.branchName || r.name;
  return (
    <div className="cr-tnd is-sin">
      <Store />
      <span>
        <b>La recuperación funciona a través de la tienda online.</b> El correo lleva al cliente a tu tienda y el cupón se usa al pedir ahí.{" "}
        {locs.length === 1 ? "Esta sucursal aún no tiene la tienda activa, así que el cliente no tendría dónde usarlo."
          : sin.length === locs.length ? "Ninguna sucursal de esta vista tiene la tienda activa."
          : `Sin tienda online: ${sin.map(nom).join(", ")}.`}{" "}
        <button type="button" onClick={() => router.push("/panel/mas-modulos/tienda-online")}>Activar tienda online</button>
      </span>
    </div>
  );
}

// Paginador de la lista: ‹ 1 2 3 … 12 › y «11–20 de 1.234».
function Paginas({ pag, n, total, porPag, onIr }: { pag: number; n: number; total: number; porPag: number; onIr: (n: number) => void }) {
  const nums: (number | "…")[] = [];
  for (let i = 1; i <= n; i++) {
    if (i === 1 || i === n || Math.abs(i - pag) <= 1) nums.push(i);
    else if (nums[nums.length - 1] !== "…") nums.push("…");
  }
  return (
    <nav className="cr-pag" aria-label="Páginas">
      <span>{((pag - 1) * porPag + 1).toLocaleString("es-CL")}–{Math.min(pag * porPag, total).toLocaleString("es-CL")} de {total.toLocaleString("es-CL")}</span>
      <div>
        <button type="button" disabled={pag <= 1} onClick={() => onIr(pag - 1)} aria-label="Página anterior">‹</button>
        {nums.map((x, i) => x === "…" ? <em key={`e${i}`}>…</em> : <button key={x} type="button" className={x === pag ? "on" : ""} aria-current={x === pag ? "page" : undefined} onClick={() => onIr(x)}>{x}</button>)}
        <button type="button" disabled={pag >= n} onClick={() => onIr(pag + 1)} aria-label="Página siguiente">›</button>
      </div>
    </nav>
  );
}

// Respuestas de la encuesta «¿por qué no volviste?»: en la página, las 3 últimas (junto a «¿Por qué se van?»);
// «Ver todas» abre un modal centrado con filtro (con o sin comentario) y de a 20.
const RESP: [string, string][] = [["todas", "Todas"], ["con", "Con comentario"], ["sin", "Sin comentario"]];
const fechaHora = (iso: string) => new Intl.DateTimeFormat("es-CL", { timeZone: "America/Santiago", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
function Respuestas({ filas, onAbrir }: { filas: Fila[]; onAbrir: (id: string) => void }) {
  const [modal, setModal] = useState(false);
  const todas = useMemo(() => filas.filter((f) => f.encuesta?.paso === "respondida")
    .sort((a, b) => new Date(b.encuesta!.fecha || 0).getTime() - new Date(a.encuesta!.fecha || 0).getTime()), [filas]);
  return (
    <div className="crr-box">
      <div className="crr-h3"><h3>Respuestas de la encuesta</h3>{todas.length > 3 ? <button type="button" className="crr-lnk" onClick={() => setModal(true)}>Ver todas ({todas.length.toLocaleString("es-CL")}) →</button> : <small>{todas.length} {todas.length === 1 ? "respuesta" : "respuestas"}</small>}</div>
      {todas.length ? todas.slice(0, 3).map((r) => (
        <button key={r.id} type="button" className="cr-rsm" onClick={() => onAbrir(r.id)}>
          {r.encuesta!.fecha && <time>{haceCuanto(r.encuesta!.fecha)}</time>}
          <b>{r.nombre}</b> · {r.encuesta!.motivo || "Sin motivo"}
          {r.encuesta!.comentario?.trim() && <q>{r.encuesta!.comentario.trim()}</q>}
        </button>
      )) : <p className="crr-vacio">Cuando un cliente responda la encuesta, su respuesta aparece aquí.</p>}
      {modal && <RespuestasModal todas={todas} onAbrir={onAbrir} onClose={() => setModal(false)} />}
    </div>
  );
}

function RespuestasModal({ todas, onAbrir, onClose }: { todas: Fila[]; onAbrir: (id: string) => void; onClose: () => void }) {
  const [f, setF] = useState("todas");
  const [max, setMax] = useState(20);
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector(".q-pan")) onClose(); };
    window.addEventListener("keydown", h);
    const o = document.body.style.overflow; document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", h); document.body.style.overflow = o; };
  }, [onClose]);
  const n = { todas: todas.length, con: todas.filter((r) => r.encuesta!.comentario?.trim()).length, sin: 0 };
  n.sin = n.todas - n.con;
  const lista = todas.filter((r) => f === "todas" || (f === "con") === !!r.encuesta!.comentario?.trim());
  return createPortal(
    <div className="q cr crr-ov" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <style>{RESP_CSS}</style>
      <div className="crr-m cr-rsp" role="dialog" aria-modal="true" aria-label="Respuestas de la encuesta">
        <div className="crr-mh">
          <div><h2>Respuestas de la encuesta</h2><small>{n.todas.toLocaleString("es-CL")} {n.todas === 1 ? "respuesta" : "respuestas"} · {n.con.toLocaleString("es-CL")} con comentario</small></div>
          <button type="button" className="crr-x" onClick={onClose} aria-label="Cerrar">×</button>
        </div>
        <div className="cr-cats" role="tablist">
          {RESP.map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={f === k} className={f === k ? "is-on" : ""} onClick={() => { setF(k); setMax(20); }}>
              {l} <span>{n[k as keyof typeof n].toLocaleString("es-CL")}</span>
            </button>
          ))}
        </div>
        <div className="crr-msc">
          {lista.length ? lista.slice(0, max).map((r) => {
            const e = r.encuesta!;
            return (
              <button key={r.id} type="button" className="cr-row cr-rr" onClick={() => onAbrir(r.id)}>
                <Avi nombre={r.nombre} i={0} neutro />
                <span className="cr-rb">
                  <span className="cr-rh"><b>{r.nombre}</b>{e.fecha && <time>{fechaHora(e.fecha)}</time>}</span>
                  {r.email && <small className="cr-re">{r.email}</small>}
                  <span className="cr-rm"><b>{e.motivo || "Sin motivo"}</b>{e.detalle && <> · {e.detalle}</>}</span>
                  {e.comentario?.trim() ? <q>{e.comentario.trim()}</q> : <small className="cr-rn">Sin comentario</small>}
                </span>
              </button>
            );
          }) : <div className="cr-empty"><b>Nada por aquí</b>{f === "con" ? "Nadie ha dejado comentario todavía." : "Todos los que respondieron dejaron comentario."}</div>}
          {lista.length > max && <button type="button" className="cr-mas" onClick={() => setMax((m) => m + 20)}>Ver más ({(lista.length - max).toLocaleString("es-CL")})</button>}
        </div>
      </div>
    </div>, document.body);
}

function Paso({ ok, t, d, children }: { ok: boolean; t: string; d: React.ReactNode; children?: React.ReactNode }) {
  return <div className={`cr-tl${ok ? " ok" : ""}`}><i /><div><b>{t}</b><small>{d}</small>{children}</div></div>;
}

// Detalle del cliente (panel lateral): qué pidió al volver, con qué cupón, cómo se recuperó paso a paso y qué
// compró después. Se abre desde la lista, «Últimos recuperados», «Ver todos» y las respuestas de la encuesta.
function Detalle({ r, pct, multi, onClose, onFicha }: { r: Fila | null; pct: number; multi: boolean; onClose: () => void; onFicha: (id: string) => void }) {
  if (!r) return null;
  const e = r.encuesta, c = r.cupon, v = r.volvio;
  const diasCupon = c?.fecha ? Math.floor((Date.now() - new Date(c.fecha).getTime()) / DIA) : null;
  // Cuánto tardó en volver desde el primer correo (o desde el cupón, si lo usó).
  const desde = c?.paso === "usado" && c.fecha ? c.fecha : r.contacto || e?.fecha || null;
  const tardo = v && desde ? Math.max(0, Math.floor((new Date(v.fecha).getTime() - new Date(desde).getTime()) / DIA)) : null;
  const [pedido, ...items] = v ? v.detalle.split(" · ") : [];
  const lugar = v?.en || (multi ? r.sucursal : null);
  return (
    <Panel open onClose={onClose} lead={<Avi nombre={r.nombre} i={0} neutro />}
      title={<>{r.nombre}{r.email && <small style={{ display: "block", fontSize: 12.5, fontWeight: 500, color: "var(--ink3)", marginTop: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.email}</small>}</>}
      footer={<><Btn onClick={onClose}>Cerrar</Btn>{r.clienteId && <Btn kind="pri" onClick={() => onFicha(r.clienteId!)}>Ver ficha del cliente</Btn>}</>}>
      <div className="cr-pes">
        <div className="cr-dh"><EPill e={r.estado} />{lugar && <span>{lugar}</span>}{c?.paso === "usado" && c.codigo && <span className="cr-cod">{c.codigo}</span>}</div>
        <div className="cr-ist" style={{ marginTop: 10 }}>
          <div><small>Venía cada</small><b>{r.venia != null ? `${r.venia} días` : "—"}</b></div>
          <div><small>{v ? "Volvió tras" : "Sin venir"}</small><b>{r.sinVenir != null ? `${r.sinVenir} días` : "—"}</b></div>
          <div><small>{v ? "Gastó al volver" : "Estado"}</small><b>{v ? fmt(v.monto) : PILL[r.estado][0]}</b></div>
        </div>
      </div>
      {v && (
        <div className="cr-pes">
          <h4>Qué pidió al volver <small>{fechaCorta(v.fecha)} · {v.canal}</small></h4>
          <div className="cr-ped">
            <div className="cr-p2"><span>{pedido}</span><small>{haceCuanto(v.fecha)}</small></div>
            {items.length > 0 && <div className="cr-p2"><span>{items.join(" · ")}</span></div>}
            {v.descuento > 0 && <div className="cr-p2"><span>Cupón {c?.codigo ? <span className="cr-cod">{c.codigo}</span> : null} · {pct}%</span><span style={{ fontFamily: "var(--mono)" }}>−{fmt(v.descuento)}</span></div>}
            <div className="cr-p2 tot"><span>Total</span><b>{fmt(v.monto)}</b></div>
          </div>
          <p className="cr-ins">
            {c?.paso === "usado" ? "Volvió con el cupón" : "Volvió sin usar el cupón"}{tardo != null ? (tardo === 0 ? " el mismo día del correo" : ` ${tardo} ${tardo === 1 ? "día" : "días"} después del ${c?.paso === "usado" ? "cupón" : "primer correo"}`) : ""}.
            {" "}{v.despues.n ? <>Después compró <b>{v.despues.n} {v.despues.pedidos ? (v.despues.n === 1 ? "vez" : "veces") : v.despues.n === 1 ? "visita" : "visitas"} más</b> ({fmt(v.despues.monto)}): sigue siendo cliente.</> : "Todavía no vuelve a comprar después de eso."}
          </p>
        </div>
      )}
      <div className="cr-pes">
        <h4>Cómo se recuperó</h4>
        <Paso ok t="Dejó de venir" d={r.ultimo ? `Último pedido el ${fechaCorta(r.ultimo)}${r.venia ? ` (venía cada ${r.venia} días)` : ""}` : "Cliente importado de otro sistema"} />
        {r.estado === "proximo" || !e ? (
          r.estado === "proximo" ? <Paso ok={false} t="Encuesta" d={`Sale ${r.sale ? sale(r.sale) : "pronto"} por correo`} /> : null
        ) : (
          <Paso ok t={e.paso === "respondida" ? "Respondió la encuesta" : e.paso === "abierta" ? "Abrió la encuesta, sin responder" : e.paso === "cola" ? "Encuesta en cola" : "Encuesta enviada, sin abrir"} d={fechaCorta(e.fecha)}>
            {e.paso === "respondida" && (
              <div className="cr-tq"><b>{e.motivo || "Sin motivo"}</b>{e.detalle && <> · {e.detalle}</>}{e.comentario && <p>«{e.comentario}»</p>}</div>
            )}
          </Paso>
        )}
        {c ? (
          <Paso ok t={c.paso === "usado" ? "Usó el cupón" : c.paso === "abierto" ? "Abrió el cupón, sin usarlo" : c.paso === "cola" ? "Cupón en cola" : "Cupón enviado, sin abrir"}
            d={<><span style={{ fontFamily: "var(--mono)" }}>{c.codigo || "—"}</span> · {pct}% · {fechaCorta(c.fecha)}</>} />
        ) : r.estado === "proximo" ? <Paso ok={false} t="Cupón" d="3 días después de la encuesta" />
          : r.sale ? <Paso ok={false} t="Cupón" d={`Sale ${sale(r.sale)} por correo`} /> : null}
        {v ? <Paso ok t={v.en ? `Volvió en ${v.en}` : "Volvió"} d={`${fechaCorta(v.fecha)} · ${v.canal} · ${fmt(v.monto)}`} />
          : r.estado === "recuperada" ? <Paso ok t="Volvió" d="Compró después del correo" />
          : r.estado !== "proximo" ? <Paso ok={false} t="Todavía no vuelve" d={r.estado === "no-volvio" && diasCupon != null ? `Pasaron ${diasCupon} días desde el cupón` : "El cupón no vence"} /> : null}
      </div>
    </Panel>
  );
}

function Configurar({ rid, datos, onClose, onSaved, onErr }: { rid: string; datos: Datos; onClose: () => void; onSaved: (t: string) => void; onErr: (t: string) => void }) {
  const [on, setOn] = useState(datos.config.activa);
  const [pct, setPct] = useState(datos.config.cupon);
  const [max, setMax] = useState(datos.config.maxCorreos);
  const [busy, setBusy] = useState(false);
  const [imp, setImp] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  // Aplicar el mismo % y máximo de correos a las otras sucursales de la marca que tienen la recuperación activa.
  const otras = (datos.hermanas || []).filter((h) => h.activa);
  const [aTodas, setATodas] = useState(false);

  const guardar = async () => {
    setBusy(true);
    try {
      const g = await fetch(`/api/panel/ecommerce/settings?restaurantId=${rid}`);
      const d = await g.json();
      if (!g.ok || !d?.config) throw new Error(d?.error || "No se pudo leer la configuración");
      const cfg = d.config;
      cfg.recovery = { ...cfg.recovery, enabled: on, maxEmailsPerMonth: max, recoveryIncentive: { ...cfg.recovery?.recoveryIncentive, couponPercent: pct } };
      const p = await fetch("/api/panel/ecommerce/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: rid, config: cfg }) });
      const pd = await p.json().catch(() => ({}));
      if (!p.ok) throw new Error(pd.error || "No se pudo guardar");
      let fallaron = 0;
      if (aTodas && otras.length) {
        // Solo el % del cupón y el máximo de correos: cada sucursal mantiene su interruptor y su lista importada.
        const r = await Promise.all(otras.map(async (h) => {
          try {
            const gh = await fetch(`/api/panel/ecommerce/settings?restaurantId=${h.id}`); const dh = await gh.json();
            if (!gh.ok || !dh?.config) return false;
            const c2 = dh.config;
            c2.recovery = { ...c2.recovery, maxEmailsPerMonth: max, recoveryIncentive: { ...c2.recovery?.recoveryIncentive, couponPercent: pct } };
            const ph = await fetch("/api/panel/ecommerce/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: h.id, config: c2 }) });
            return ph.ok;
          } catch { return false; }
        }));
        fallaron = r.filter((x) => !x).length;
      }
      onClose();
      onSaved(fallaron ? `Guardado aquí · no se pudo aplicar en ${fallaron} sucursal${fallaron > 1 ? "es" : ""}` : aTodas && otras.length ? `Guardado en ${otras.length + 1} sucursales · cupón de ${pct}%` : on ? `Guardado · cupón de ${pct}%` : "Guardado · recuperación apagada");
    } catch (e) { onErr((e as Error).message || "No se pudo guardar"); }
    finally { setBusy(false); }
  };
  const importar = async (f: File) => {
    setImp("Subiendo…");
    try {
      const res = await fetch(`/api/panel/ecommerce/recovery/import?restaurantId=${rid}`, { method: "POST", headers: { "Content-Type": "text/csv" }, body: await f.text() });
      const d = await res.json().catch(() => null);
      if (!res.ok || !d?.ok) { setImp(d?.error || "No se pudo leer el archivo."); return; }
      setImp(`Listo: ${d.added} agregados${d.updated ? `, ${d.updated} actualizados` : ""}${d.invalid ? `, ${d.invalid} inválidos` : ""}. Total guardado: ${d.total}.`);
    } catch { setImp("No se pudo leer el archivo."); }
  };

  return (
    <Panel open onClose={onClose} title="Configurar recuperación"
      footer={<><Btn onClick={onClose}>Cancelar</Btn><Btn kind="pri" onClick={guardar} disabled={busy}>{busy ? "Guardando…" : "Guardar"}</Btn></>}>
      <div className="cr-pes">
        <Interruptor on={on} onChange={setOn} label="Recuperación automática" hint="Cada mañana revisa quién dejó de venir y le escribe por correo." />
      </div>
      <div className="cr-pes">
        <h4>¿Cuándo se les escribe?</h4>
        <div className="cr-p2"><span><b>Encuesta</b> <small>· ¿por qué no volviste?</small></span><small style={{ textAlign: "right" }}>A los {datos.config.diasEncuesta} días sin venir, o 2,5 veces lo que tardaba en volver (máx. 90)</small></div>
        <div className="cr-p2"><span><b>Cupón</b></span><small style={{ textAlign: "right" }}>3 días después de la encuesta, aunque no la responda</small></div>
        <small className="cr-hint">Solo a clientes que pidieron 2 veces o más. Los que se dieron de baja no reciben nada.</small>
      </div>
      <div className="cr-pes">
        <h4>Descuento del cupón</h4>
        <Seg value={pct} options={[10, 15, 20, 25].map((p) => [p, `${p}%`] as [number, string])} onChange={setPct} />
        <small className="cr-hint">Un solo uso, en esta sucursal y en las de tu marca con la recuperación activa. Ejemplo: en un pedido de {fmt(18000)} descuenta {fmt((18000 * pct) / 100)}.</small>
      </div>
      <div className="cr-pes">
        <h4>Máximo de correos al mes por cliente</h4>
        <Seg value={max} options={[1, 2, 3].map((p) => [p, String(p)] as [number, string])} onChange={setMax} />
        <small className="cr-hint">Cuenta todos los correos automáticos. El cupón no cuenta para este límite.</small>
      </div>
      {otras.length > 0 && (
        <div className="cr-pes">
          <label style={{ display: "flex", gap: 10, alignItems: "flex-start", cursor: "pointer", fontSize: 14, lineHeight: 1.45 }}>
            <input type="checkbox" checked={aTodas} onChange={(e) => setATodas(e.target.checked)} style={{ width: 18, height: 18, marginTop: 1, accentColor: "#FEAC01", flex: "none" }} />
            <span><b>Aplicar a todas las sucursales</b><br /><small className="cr-mu">Deja el mismo % del cupón y el mismo máximo de correos en {otras.map((h) => h.nombre).join(", ")}. Así el cliente recibe la misma oferta venga de donde venga.</small></span>
          </label>
        </div>
      )}
      <div className="cr-pes">
        <h4>Clientes de antes</h4>
        <p className="cr-mu" style={{ margin: "0 0 10px", fontSize: 13.5 }}>Si tienes una lista de clientes de otro sistema, súbela y también entran a la recuperación.{datos.importados ? ` Ya tienes ${datos.importados.toLocaleString("es-CL")} cargados.` : ""}</p>
        <Btn className="cr-sm" onClick={() => file.current?.click()}><Plus />Importar desde Excel o CSV</Btn>
        <input ref={file} type="file" accept=".csv,text/csv,.txt" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) importar(f); e.target.value = ""; }} />
        {imp && <small className="cr-hint">{imp}</small>}
      </div>
    </Panel>
  );
}

// «¿Cómo funciona?»: el recorrido de un cliente, dibujado, con los números de esta sucursal.
function ComoFunciona({ open, datos, onClose }: { open: boolean; datos: Datos; onClose: () => void }) {
  const c = datos.config, k = datos.kpis;
  const pasos: { n: string; t: string; d: React.ReactNode; ico: React.ReactNode; tono: string }[] = [
    { n: "1", t: "Deja de venir", tono: "#E04F5F", ico: <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>,
      d: <>Pasan <b>{c.diasEncuesta} días</b> sin pedir, o 2,5 veces lo que solía tardar en volver (máximo 90). Solo clientes que ya pidieron <b>2 veces o más</b>.</> },
    { n: "2", t: "Le llega una encuesta", tono: "#2E90FA", ico: <svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></svg>,
      d: <>Un correo con tu logo: <b>«¿por qué no volviste?»</b>. Responde con un clic y tú ves el motivo.</> },
    { n: "3", t: "Recibe un cupón de descuento", tono: "#F5A300", ico: <svg viewBox="0 0 24 24"><path d="M3 9V6a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v3a3 3 0 0 0 0 6v3a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-3a3 3 0 0 0 0-6Z" /><path d="M10 9h.01M14 15h.01M14 9l-4 6" /></svg>,
      d: <><b>Tú eliges el descuento</b> (hoy {c.cupon}%). Le llega <b>3 días después</b>, con un código único para su próximo pedido, en la tienda online o en el local.</> },
    { n: "4", t: "Vuelve y lo ves aquí", tono: "#0E9384", ico: <svg viewBox="0 0 24 24"><path d="M20 6 9 17l-5-5" /></svg>,
      d: <>Cuando usa el cupón o vuelve a pedir, queda como <b>recuperado</b>: cuándo volvió, qué pidió y cuánto gastó.</> },
  ];
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", h);
    const o = document.body.style.overflow; document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", h); document.body.style.overflow = o; };
  }, [open, onClose]);
  if (!open || typeof document === "undefined") return null;
  // Modal centrado (dueño, dic 2026): cabecera ámbar, los 4 pasos como recorrido gráfico y los resultados.
  return createPortal(
    <div className="cf-ov" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="cf-m" role="dialog" aria-modal="true" aria-labelledby="cf-t">
        <button type="button" className="cf-x" onClick={onClose} aria-label="Cerrar">×</button>
        <div className="cf-sc">
        <div className="cf-hero">
          <span className="cf-tag">Automático · cada mañana</span>
          <h2 id="cf-t">Así recuperamos a tus clientes</h2>
          <p>Le escribimos solos a los que dejaron de venir. Tú no tienes que hacer nada.</p>
          <div className="cf-deco" aria-hidden><i /><i /><i /></div>
        </div>
        <ol className="cf-pasos">
          {pasos.map((p) => (
            <li key={p.n} style={{ ["--t" as string]: p.tono }}>
              <span className="cf-ic">{p.ico}<em>{p.n}</em></span>
              <b>{p.t}</b>
              <p>{p.d}</p>
            </li>
          ))}
        </ol>
        <div className="cf-res">
          <div className="cf-res-t">Lo que ya lograste</div>
          <div className="cf-res-g">
            <div><b>{k.contactados.toLocaleString("es-CL")}</b><small>clientes contactados</small></div>
            <div><b>{k.volvieron.toLocaleString("es-CL")}</b><small>volvieron a comprar</small></div>
            <div className="cf-res-v"><b>{fmt(k.venta)}</b><small>venta recuperada</small></div>
          </div>
        </div>
        <p className="cf-nota">Funciona con tu tienda online: el correo invita al cliente a tu tienda y el cupón se usa al pedir ahí. Cada cliente recibe la encuesta y el cupón una sola vez. Nunca le escribimos a quien se dio de baja de los correos{c.maxCorreos ? `, y se envían como máximo ${c.maxCorreos.toLocaleString("es-CL")} correos al mes` : ""}.</p>
        </div>
        <div className="cf-pie">
          <button type="button" className="cf-ok" onClick={onClose}>Entendido</button>
        </div>
      </div>
      <style>{CF_CSS}</style>
    </div>,
    document.body,
  );
}

const CF_CSS = `
.cf-ov{position:fixed;inset:0;z-index:1000;background:rgba(41,37,36,.45);backdrop-filter:blur(3px);display:grid;place-items:center;padding:16px;animation:cfF .18s ease}
.cf-m{position:relative;width:min(820px,100%);max-height:calc(100vh - 32px);max-height:calc(100dvh - 32px);overflow:hidden;display:flex;flex-direction:column;background:#fff;border-radius:24px;box-shadow:0 30px 80px rgba(41,37,36,.28);animation:cfU .26s cubic-bezier(.2,.9,.3,1.2);font-family:Inter,system-ui,sans-serif;color:#292524}
.cf-m *{font-family:inherit}
.cf-sc{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch}
.cf-ov{padding:max(16px,env(safe-area-inset-top)) 16px max(16px,env(safe-area-inset-bottom))}
@keyframes cfF{from{opacity:0}}@keyframes cfU{from{opacity:0;transform:translateY(14px) scale(.98)}}
.cf-x{position:absolute;top:12px;right:12px;z-index:3;box-shadow:0 1px 4px rgba(0,0,0,.08)!important;width:34px;height:34px;border-radius:50%!important;border:0!important;background:rgba(255,255,255,.75)!important;color:#57534E;font-size:22px;line-height:1;cursor:pointer;box-shadow:none!important;padding:0!important;min-height:0!important}
.cf-x:hover{background:#fff!important}
.cf-hero{position:relative;overflow:hidden;padding:30px 32px 26px;background:radial-gradient(120% 140% at 0% 0%,#FFF1C2 0%,#FFF8E6 50%,#fff 100%);border-bottom:1px solid #F3EEE2;color:#3B2A00}
.cf-tag{display:inline-block;font-size:11.5px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:#A86E00;background:#FFF4D6;padding:4px 10px;border-radius:99px}
.cf-hero h2{margin:12px 0 6px;font-size:26px;line-height:1.15;font-weight:800;letter-spacing:-.02em;max-width:520px}
.cf-hero p{margin:0;font-size:15px;max-width:480px;color:#5C4300}
.cf-deco i{position:absolute;border-radius:50%;background:rgba(254,172,1,.08)}
.cf-deco i:nth-child(1){width:180px;height:180px;right:-40px;top:-60px}
.cf-deco i:nth-child(2){width:110px;height:110px;right:110px;bottom:-60px;background:rgba(254,172,1,.06)}
.cf-deco i:nth-child(3){width:46px;height:46px;right:70px;top:40px;background:rgba(254,172,1,.06)}
.cf-pasos{list-style:none;margin:0;padding:28px 26px 8px;display:grid;grid-template-columns:repeat(4,1fr);gap:16px;position:relative}
.cf-pasos::before{content:"";position:absolute;top:56px;left:calc(26px + 12.5% - 8px);right:calc(26px + 12.5% - 8px);border-top:2px dashed #EAD9B0}
.cf-pasos li{position:relative;text-align:center}
.cf-ic{position:relative;display:grid;place-items:center;width:58px;height:58px;margin:0 auto 12px;border-radius:18px;background:color-mix(in srgb,var(--t) 14%,#fff);color:var(--t);box-shadow:0 0 0 5px #fff}
.cf-ic svg{width:26px;height:26px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.cf-ic em{position:absolute;top:-7px;right:-7px;width:22px;height:22px;border-radius:50%;background:var(--t);color:#fff;font-style:normal;font-size:12px;font-weight:800;display:grid;place-items:center;box-shadow:0 0 0 3px #fff}
.cf-pasos b{display:block;font-size:15px;margin-bottom:5px}
.cf-pasos p{margin:0;font-size:13px;line-height:1.5;color:#57534E}.cf-pasos p b{display:inline;font-size:inherit;margin:0}
.cf-res{margin:18px 26px 0;border-radius:18px;background:#FFF8E6;border:1px solid #FDE7A8;padding:16px 18px}
.cf-res-t{font-size:12px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:#A86E00;margin-bottom:10px}
.cf-res-g{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
.cf-res-g div{background:#fff;border-radius:14px;padding:12px 14px}
.cf-res-g b{display:block;font-size:24px;font-weight:800;letter-spacing:-.02em}
.cf-res-g small{font-size:12.5px;color:#78716C}
.cf-res-v b{color:#0E9384}
.cf-pie{flex:none;display:flex;align-items:center;gap:18px;padding:16px 26px 20px;border-top:1px solid #F3EEE2;background:#fff}
.cf-nota{margin:14px 26px 18px;font-size:12.5px;color:#78716C;line-height:1.5}
.cf-pie{justify-content:flex-end}
.cf-ok{flex:none;border:0!important;background:#FEAC01!important;color:#fff!important;font:inherit;font-weight:700;font-size:14.5px;padding:11px 22px!important;border-radius:12px!important;cursor:pointer;box-shadow:0 6px 16px rgba(254,172,1,.35)!important}
.cf-ok:hover{background:#F5A300!important}
@media(max-width:720px){
  .cf-hero{padding:26px 20px 22px}.cf-hero h2{font-size:22px;padding-right:30px}
  .cf-pasos{grid-template-columns:1fr;gap:0;padding:20px 20px 4px}
  .cf-pasos::before{display:none}
  .cf-pasos li{text-align:left;display:grid;grid-template-columns:58px 1fr;column-gap:14px;padding-bottom:16px}
  .cf-pasos li:not(:last-child)::after{content:"";position:absolute;left:28px;top:64px;bottom:4px;border-left:2px dashed #EAD9B0}
  .cf-ic{grid-row:span 2;margin:0}
  .cf-res{margin:10px 20px 0}.cf-res-g{grid-template-columns:1fr 1fr}.cf-res-v{grid-column:span 2}
  .cf-pie{flex-direction:column;align-items:stretch;padding:12px 20px 16px}.cf-nota{margin:12px 20px 16px}
}
`;
