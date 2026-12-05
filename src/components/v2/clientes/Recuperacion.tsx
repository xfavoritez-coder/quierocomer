"use client";
// Clientes › Recuperación (diseño nuevo, 004 «Clientes v56» · capturas clientes-recuperacion-*).
// Funciona como hoy (solo correo, solo clientes perdidos con 2 o más pedidos): encuesta «¿por qué no volviste?» y,
// 3 días después, un cupón. Esta pantalla solo muestra y configura.
// APIs: /api/panel/recuperacion-v2 (lectura) · /api/panel/ecommerce/settings (guardar config, ya existía) ·
//       /api/panel/ecommerce/recovery/import (clientes de antes, ya existía).
// Direcciones: ?ver=recuperados|en-espera|no-volvieron|proximos · ?cliente=<nombre> (panel) · ?configurar=1 (panel).
import { useVistaSucursal } from "@/components/v2/vistaSucursal";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronRight, Plus } from "lucide-react";
import { useSessionContext } from "@/lib/admin/SessionContext";
import { Btn, Panel, Toast, V2Styles, fmt, slugify, Girando } from "@/components/v2/ui";
import { Avi, CrmStyles, Franja, Interruptor, Kpis, Seg, fechaCorta, sale, useUrl } from "./crm";

type Estado = "recuperada" | "en-espera" | "no-volvio" | "proximo";
type Fila = {
  id: string; nombre: string; email: string; clienteId: string | null; estado: Estado;
  venia: number | null; sinVenir: number | null; ultimo: string | null;
  encuesta: { paso: "enviada" | "abierta" | "respondida" | "cola"; fecha: string | null; motivo: string | null; detalle: string | null; comentario: string | null } | null;
  cupon: { codigo: string | null; paso: "enviado" | "abierto" | "usado" | "cola"; fecha: string | null } | null;
  volvio: { fecha: string; canal: string; detalle: string; monto: number; descuento: number; despues: { n: number; monto: number; pedidos: boolean } } | null;
  sale: string | null; saleQue: "encuesta" | "cupon" | null;
};
type Datos = {
  config: { activa: boolean; cupon: number; maxCorreos: number; diasEncuesta: number };
  kpis: { contactados: number; volvieron: number; venta: number; cuponesEnviados: number; cuponesUsados: number };
  motivos: [string, number][]; respuestas: number; filas: Fila[]; totalProximos: number; importados: number;
};

const VER: [string, string, Estado | null][] = [
  ["todos", "Todos", null], ["recuperados", "Recuperados", "recuperada"], ["en-espera", "En espera", "en-espera"],
  ["no-volvieron", "No volvieron", "no-volvio"], ["proximos", "Próximos envíos", "proximo"],
];
const PILL: Record<Estado, [string, string]> = { recuperada: ["Recuperada", "ok"], "en-espera": ["En espera", "pay"], "no-volvio": ["No volvió", "anon"], proximo: ["Próximo envío", "pay"] };
const DIA = 864e5;

const EPill = ({ e }: { e: Estado }) => <span className={`cr-pp ${PILL[e][1]}`}>{PILL[e][0]}</span>;

function pasos(r: Fila) {
  if (r.estado === "proximo") return <>Encuesta sale {r.sale ? sale(r.sale) : "pronto"}</>;
  const e = r.encuesta;
  const enc = !e ? null : e.paso === "respondida" ? <>Encuesta: {e.motivo || "respondida"}</> : e.paso === "abierta" ? "Encuesta abierta, sin responder" : e.paso === "cola" ? "Encuesta en cola" : "Encuesta sin abrir";
  const c = r.cupon;
  const cup = c ? (c.paso === "usado" ? "cupón usado" : c.paso === "abierto" ? "cupón sin usar" : c.paso === "cola" ? "cupón en cola" : "cupón sin abrir") : r.sale ? `cupón sale ${sale(r.sale)}` : null;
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
      .then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.error || "Error"); setDatos(d); })
      .catch((e) => setErr(e.message || "No se pudo cargar la recuperación"));
  }, [rid, suc]);
  useEffect(() => { setDatos(null); }, [suc]);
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
  const conteo = useMemo(() => {
    const c: Record<string, number> = { todos: datos?.filas.length || 0 };
    for (const [k, , e] of VER) if (e) c[k] = (datos?.filas || []).filter((f) => f.estado === e).length;
    if (datos) { c.proximos = datos.totalProximos; c.todos = datos.filas.filter((f) => f.estado !== "proximo").length + datos.totalProximos; }
    return c;
  }, [datos]);
  const lista = useMemo(() => {
    const e = VER.find((v) => v[0] === ver)?.[2];
    return (datos?.filas || []).filter((f) => !e || f.estado === e);
  }, [datos, ver]);
  const abierto = clienteSlug ? slugs.m.get(clienteSlug) || null : null;

  const k = datos?.kpis;
  const pct = datos?.config.cupon || 15;
  const on = !!datos?.config.activa;

  return (
    <div className="q cr">
      <V2Styles /><CrmStyles />
      <div className="cr-hd">
        <h1>Recuperación</h1>
        <p>Les escribimos solos a los clientes que dejaron de venir: primero una encuesta y después un cupón.{ids ? <> · <b>{vista.tipo === "marca" ? `Todas · ${vista.marca}` : "Todas las sucursales"}</b> ({ids.length}). La configuración se cambia en cada sucursal.</> : null}</p>
      </div>
      {err && <div className="cr-err">{err} <button className="cr-lnk" onClick={load}>Reintentar</button></div>}
      {!datos ? (!err && <Girando texto="Cargando recuperación…" />) : (<>
        <Franja on={on} accion={ids ? undefined : on ? "Configurar" : "Activar"} onAccion={() => setSp({ configurar: "1", cliente: null })}>
          {on ? <><b>Recuperación automática activada.</b> <span className="cr-only-d">Cada mañana revisa quién dejó de venir y le escribe por correo.</span></>
            : <><b>Recuperación automática apagada.</b> No se envía nada.</>}
        </Franja>
        <Kpis items={[
          { c: "#16a34a", label: "Volvieron", value: k!.volvieron.toLocaleString("es-CL"), sub: `de ${k!.contactados.toLocaleString("es-CL")} contactados${k!.contactados ? ` · ${Math.round((k!.volvieron / k!.contactados) * 100)}%` : ""}` },
          { c: "#7c3aed", label: "Venta recuperada", value: fmt(k!.venta), sub: "en su primer pedido al volver" },
          { c: "#FEAC01", label: "Cupones usados", value: <>{k!.cuponesUsados.toLocaleString("es-CL")} <span className="kof">de {k!.cuponesEnviados.toLocaleString("es-CL")}</span></>, sub: `cupón de ${pct}%` },
        ]} />
        <div className="cr-flow">
          <span><b>Deja de venir</b><small>{datos.config.diasEncuesta} días, o 2,5 veces lo que tardaba en volver</small></span><i>→</i>
          <span><b>Encuesta</b><small>¿por qué no volviste?</small></span><i>→</i>
          <span><b>Cupón {pct}%</b><small>3 días después</small></span><i>→</i>
          <span><b>Vuelve</b><small>lo ves aquí</small></span>
        </div>
        <div className="cr-grid">
          <div>
            <div className="cr-cats" role="tablist">
              {VER.map(([key, l]) => (
                <button key={key} role="tab" aria-selected={ver === key} className={ver === key ? "is-on" : ""} onClick={() => setSp({ ver: key === "todos" ? null : key })}>
                  {l} <span>{(conteo[key] || 0).toLocaleString("es-CL")}</span>
                </button>
              ))}
            </div>
            <div className="cr-list">
              {lista.length ? lista.map((r, i) => (
                <button key={r.id} className="cr-row" onClick={() => setSp({ cliente: slugs.por.get(r.id) || null, configurar: null })}>
                  <Avi nombre={r.nombre} i={i} />
                  <span className="cr-nm"><b>{r.nombre}</b><small>{pasos(r)}</small></span>
                  <span className="cr-cst cr-only-d"><small>Sin venir</small><b>{r.sinVenir != null ? `${r.sinVenir} días` : "—"}</b></span>
                  <span className="cr-rs"><EPill e={r.estado} />{r.volvio && <b>{fmt(r.volvio.monto)}</b>}</span>
                  <ChevronRight className="cr-chev" />
                </button>
              )) : (
                <div className="cr-empty">
                  <b>{ver === "proximos" ? "No hay envíos en cola" : datos.filas.length ? "Nada por aquí" : "Todavía no le escribimos a nadie"}</b>
                  {ver === "proximos" ? (on ? "Cuando un cliente deje de venir, aparece aquí antes de recibir la encuesta." : "La recuperación automática está apagada.")
                    : datos.filas.length ? "Prueba con otro filtro." : on ? "Cada mañana revisamos quién dejó de venir. Los primeros correos aparecen aquí." : "Actívala y cada mañana les escribimos a los clientes que dejaron de venir."}
                </div>
              )}
            </div>
            {datos.totalProximos > 60 && ver === "proximos" && <p className="cr-hint">Se muestran los 60 envíos más cercanos de {datos.totalProximos.toLocaleString("es-CL")}.</p>}
            <p className="cr-hint">Solo se escribe a clientes perdidos que ya habían pedido 2 veces o más. Un mismo cliente recibe la encuesta y el cupón una sola vez.</p>
          </div>
          <div className="cr-box cr-mot">
            <div className="cr-eb">¿Por qué se van?</div>
            <small>{datos.respuestas.toLocaleString("es-CL")} {datos.respuestas === 1 ? "respuesta" : "respuestas"} a la encuesta</small>
            {datos.motivos.length ? datos.motivos.map(([m, n]) => (
              <div key={m} className="cr-mb" title={`${m}: ${n} ${n === 1 ? "respuesta" : "respuestas"}`}>
                <span>{m}</span><b>{n}</b><i><u style={{ width: `${(n / datos.motivos[0][1]) * 100}%` }} /></i>
              </div>
            )) : <p className="cr-mu" style={{ margin: "6px 0 0" }}>Cuando respondan la encuesta, aquí ves los motivos.</p>}
          </div>
        </div>
      </>)}

      {datos && <Detalle r={abierto} pct={pct} onClose={() => setSp({ cliente: null })}
        onFicha={(id) => router.push(`/panel/clientes?cliente=${encodeURIComponent(id)}`)} />}
      {datos && configurar && rid && !ids && <Configurar rid={rid} datos={datos} onClose={() => setSp({ configurar: null })} onSaved={(t) => { say(t); load(); }} onErr={say} />}
      <Toast text={toast} />
    </div>
  );
}

function Paso({ ok, t, d, children }: { ok: boolean; t: string; d: React.ReactNode; children?: React.ReactNode }) {
  return <div className={`cr-tl${ok ? " ok" : ""}`}><i /><div><b>{t}</b><small>{d}</small>{children}</div></div>;
}

function Detalle({ r, pct, onClose, onFicha }: { r: Fila | null; pct: number; onClose: () => void; onFicha: (id: string) => void }) {
  if (!r) return null;
  const e = r.encuesta, c = r.cupon, v = r.volvio;
  const diasCupon = c?.fecha ? Math.floor((Date.now() - new Date(c.fecha).getTime()) / DIA) : null;
  return (
    <Panel open onClose={onClose} lead={<Avi nombre={r.nombre} i={0} />} title={r.nombre}
      footer={<><Btn onClick={onClose}>Cerrar</Btn>{r.clienteId && <Btn kind="pri" onClick={() => onFicha(r.clienteId!)}>Ver ficha del cliente</Btn>}</>}>
      <div className="cr-pes">
        <div className="cr-ist">
          <div><small>Venía cada</small><b>{r.venia != null ? `${r.venia} días` : "—"}</b></div>
          <div><small>Sin venir</small><b>{r.sinVenir != null ? `${r.sinVenir} días` : "—"}</b></div>
          <div><small>Estado</small><b><EPill e={r.estado} /></b></div>
        </div>
      </div>
      <div className="cr-pes">
        <h4>Qué pasó</h4>
        <Paso ok t="Dejó de venir" d={r.ultimo ? `Último pedido el ${fechaCorta(r.ultimo)}` : "Cliente importado de otro sistema"} />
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
        {v ? (
          <Paso ok t="Volvió" d={`${fechaCorta(v.fecha)} · ${v.canal}`}>
            <div className="cr-tq">
              <div className="cr-p2"><span>{v.detalle}</span><b style={{ fontFamily: "var(--mono)" }}>{fmt(v.monto)}</b></div>
              {v.descuento > 0 && <div className="cr-p2"><span>Descuento del cupón</span><span style={{ fontFamily: "var(--mono)" }}>−{fmt(v.descuento)}</span></div>}
              <div className="cr-p2"><span>Después</span><b>{v.despues.n ? `${v.despues.n} ${v.despues.pedidos ? (v.despues.n === 1 ? "pedido" : "pedidos") : v.despues.n === 1 ? "visita" : "visitas"} más · ${fmt(v.despues.monto)}` : "Todavía no vuelve a comprar"}</b></div>
            </div>
          </Paso>
        ) : r.estado === "recuperada" ? <Paso ok t="Volvió" d="Compró después del correo" />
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
      onClose(); onSaved(on ? `Guardado · cupón de ${pct}%` : "Guardado · recuperación apagada");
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
        <small className="cr-hint">Un solo uso, en cualquier local de tu marca. Ejemplo: en un pedido de {fmt(18000)} descuenta {fmt((18000 * pct) / 100)}.</small>
      </div>
      <div className="cr-pes">
        <h4>Máximo de correos al mes por cliente</h4>
        <Seg value={max} options={[1, 2, 3].map((p) => [p, String(p)] as [number, string])} onChange={setMax} />
        <small className="cr-hint">Cuenta todos los correos automáticos. El cupón no cuenta para este límite.</small>
      </div>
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
