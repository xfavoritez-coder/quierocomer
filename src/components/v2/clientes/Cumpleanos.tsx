"use client";
// Módulo extra «Mensajes de cumpleaños» (004 «Clientes v56», v57-v59 · captura modulo-mensajes-de-cumpleanos-*).
// Ya no es una página de Clientes (Revisión final): vive en Más módulos (/panel/mas-modulos/mensajes-de-cumpleanos).
// La página muestra quiénes cumplen años (dato que ya se guarda) y el modal del módulo con su precio según los
// cumpleaños del mes. El envío de los correos y el cobro todavía no existen: «Añadir al plan» lo explica sin cobrar.
// API: /api/panel/cumpleanos-v2 (solo lectura).
// Direcciones: ?detalle=1 (modal del módulo) · ?ver=30|60 (próximos días).
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Banknote, Bell, ChevronRight, Gift, Plus, Sparkles, X } from "lucide-react";
import { useSessionContext } from "@/lib/admin/SessionContext";
import { Btn, V2Styles, fmt, Girando } from "@/components/v2/ui";
import { Avi, CrmStyles, Franja, Kpis, MESES, MESES_L, useUrl } from "./crm";

type Prox = { id: string; nombre: string; dia: number; mes: number; faltan: number; origen: "menu" | "loy" | "ambos" };
type Datos = { local: string; logo: string | null; mesActual: number; porMes: number[]; conFecha: number; clientes: number; proximos: Prox[]; ticket: number | null };

/** Precio según cuántos cumplen años ese mes (decidido por el dueño). */
const T1 = 4990, T2 = 19990, EXTRA = 25;
export const precioCumple = (n: number) => (n <= 0 ? 0 : n <= 100 ? T1 : n <= 500 ? T2 : T2 + (n - 500) * EXTRA);
const ORIGEN: Record<Prox["origen"], string> = { menu: "Menú digital", loy: "Loyalty", ambos: "Menú digital y Loyalty" };
const POR_PERSONA = 12000; // ejemplo del prototipo: mesa de 4 ≈ $48.000

export default function CumpleanosV2() {
  const session = useSessionContext();
  const rid = session?.selectedRestaurantId || null;
  const router = useRouter();
  const [sp, setSp] = useUrl();
  const detalle = sp.get("detalle") === "1";
  const ver = sp.get("ver") === "60" ? 60 : 30;

  const [datos, setDatos] = useState<Datos | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(() => {
    if (!rid) return;
    setErr(null);
    fetch(`/api/panel/cumpleanos-v2?restaurantId=${rid}`)
      .then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.error || "Error"); setDatos(d); })
      .catch((e) => setErr(e.message || "No se pudieron cargar los cumpleaños"));
  }, [rid]);
  useEffect(() => { load(); }, [load]);

  const sig = datos ? (datos.mesActual + 1) % 12 : 0;
  const lista = useMemo(() => (datos?.proximos || []).filter((p) => p.faltan <= ver), [datos, ver]);

  return (
    <div className="q cr">
      <V2Styles /><CrmStyles /><CuStyles />
      <div className="cr-hd cu-hd">
        <div>
          <h1>Mensajes de cumpleaños</h1>
          <p>Un regalo por correo el día de su cumpleaños, y te avisamos cuando viene a celebrar.</p>
        </div>
        <Btn kind="pri" onClick={() => setSp({ detalle: "1" })}><Gift />Ver precio y cómo funciona</Btn>
      </div>
      {err && <div className="cr-err">{err} <button className="cr-lnk" onClick={load}>Reintentar</button></div>}
      {!datos ? (!err && <Girando texto="Cargando cumpleaños…" />) : (<>
        <Franja on={false} accion="Ver detalle" onAccion={() => setSp({ detalle: "1" })}>
          <b>Módulo sin activar.</b> <span className="cr-only-d">Pruébalo 7 días gratis. Mientras tanto, aquí ves quiénes cumplen años.</span>
        </Franja>
        <Kpis items={[
          { c: "#DB2777", label: "Cumplen este mes", value: datos.porMes[datos.mesActual].toLocaleString("es-CL"), sub: `en ${MESES_L[datos.mesActual]}` },
          { c: "#FEAC01", label: `Cumplen en ${MESES_L[sig]}`, value: datos.porMes[sig].toLocaleString("es-CL"), sub: datos.porMes[sig] ? `pagarías ${fmt(precioCumple(datos.porMes[sig]))}` : "ese mes no pagarías" },
          { c: "#16a34a", label: "Con su cumpleaños", value: datos.conFecha.toLocaleString("es-CL"), sub: `de ${datos.clientes.toLocaleString("es-CL")} clientes` },
        ]} />
        <div className="cr-grid">
          <div>
            <div className="cr-cats" role="tablist">
              {[30, 60].map((d) => (
                <button key={d} role="tab" aria-selected={ver === d} className={ver === d ? "is-on" : ""} onClick={() => setSp({ ver: d === 30 ? null : String(d) })}>
                  Próximos {d} días <span>{(datos.proximos.filter((p) => p.faltan <= d).length).toLocaleString("es-CL")}</span>
                </button>
              ))}
            </div>
            <div className="cr-list">
              {lista.length ? lista.map((p, i) => (
                <button key={p.id} className="cr-row" onClick={() => router.push(`/panel/clientes?cliente=${encodeURIComponent(p.id)}`)}>
                  <Avi nombre={p.nombre} i={i} />
                  <span className="cr-nm"><b>{p.nombre}</b><small>{ORIGEN[p.origen]}</small></span>
                  <span className="cu-when"><b>🎂 {p.dia} {MESES[p.mes]}</b><small>{p.faltan === 0 ? "hoy" : p.faltan === 1 ? "mañana" : `en ${p.faltan} días`}</small></span>
                  <ChevronRight className="cr-chev" />
                </button>
              )) : (
                <div className="cr-empty">
                  <b>{datos.conFecha ? `Nadie cumple años en los próximos ${ver} días` : "Todavía no tienes cumpleaños guardados"}</b>
                  {datos.conFecha ? "Prueba con más días." : "Se guardan cuando un cliente deja su cumpleaños en el menú digital o en la tarjeta de Loyalty."}
                </div>
              )}
            </div>
            <p className="cr-hint">El cumpleaños sale del menú digital y de Loyalty, y también se ve en la ficha de cada cliente. El aviso de cumpleaños de la tarjeta de Loyalty sigue igual, incluido en Loyalty.</p>
          </div>
          <div className="cr-box cr-mot">
            <div className="cr-eb">Cumpleaños por mes</div>
            <small>Próximos 6 meses y lo que pagarías</small>
            {Array.from({ length: 6 }, (_, i) => (datos.mesActual + i) % 12).map((m) => ({ n: datos.porMes[m], m })).map(({ n, m }) => (
              <div key={m} className="cr-mb" title={`${MESES_L[m]}: ${n} cumpleaños`}>
                <span>{MESES_L[m][0].toUpperCase() + MESES_L[m].slice(1)} · {n}</span><b>{n ? fmt(precioCumple(n)) : "$0"}</b>
                <i><u style={{ width: `${(n / Math.max(1, ...datos.porMes)) * 100}%` }} /></i>
              </div>
            ))}
          </div>
        </div>
      </>)}
      {detalle && <ModalCumple d={datos} onClose={() => setSp({ detalle: null })} />}
    </div>
  );
}

function ModalCumple({ d, onClose }: { d: Datos | null; onClose: () => void }) {
  const [pedido, setPedido] = useState(false);
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h);
  }, [onClose]);
  const sig = d ? (d.mesActual + 1) % 12 : 0;
  const n = d ? d.porMes[sig] : 0;
  const p = precioCumple(n);
  const mesas = n ? Math.max(1, Math.round((n * 8) / 84)) : 0;
  const local = d?.local || "Tu local";
  const vence = new Date(Date.now() + 17 * 864e5);
  return (
    <div className="cu-ov" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="cu-mx" role="dialog" aria-modal="true" aria-label="Mensajes de cumpleaños">
        <div className="cu-l">
          <div className="cu-top"><span className="cu-i"><Gift /></span><span className="cu-tag">7 días gratis</span></div>
          <small className="cu-n">Mensajes de cumpleaños</small>
          <h2>Que celebren su cumpleaños contigo</h2>
          <div className="cu-v">
            <div className="cu-mvm">
              <div className="cu-mvh">{d?.logo ? <img className="cu-mvl" src={d.logo} alt="" /> : <span className="cu-mvl">{local[0]?.toUpperCase()}</span>}<span><b>{local}</b><small>para Martina</small></span></div>
              <div className="cu-mvb"><div className="cu-emo">🎂</div><b>¡Feliz cumpleaños, Martina!</b><small>Hoy te regalamos un postre de la casa. Vale hasta el {vence.getDate()} de {MESES_L[vence.getMonth()]}.</small><span className="cu-btn">Ver mi regalo</span></div>
            </div>
            <div className="cu-mvt"><span className="cu-ti"><Bell /></span><span><b>Martina vino a celebrar</b><small>Mesa 4 · 4 personas · gastaron {fmt(48200)}</small></span></div>
          </div>
        </div>
        <div className="cu-r">
          <button className="q-btn q-ghost q-ico cu-x" onClick={onClose} aria-label="Cerrar"><X /></button>
          <div className="cu-fr"><Sparkles />Gratis los primeros 7 días</div>
          <div className="cu-p"><small>Desde</small><b>{fmt(T1)}</b><span>/mes + IVA</span></div>
          <div className="cu-tr">
            <span className={n > 0 && n <= 100 ? "is-on" : ""}>Hasta 100 cumpleaños<b>{fmt(T1)}</b></span>
            <span className={n > 100 && n <= 500 ? "is-on" : ""}>101 a 500<b>{fmt(T2)}</b></span>
            <span className={n > 500 ? "is-on" : ""}>Más de 500<b>+{fmt(EXTRA)} c/u</b></span>
          </div>
          <p className="cu-note">
            {d ? <>En {MESES_L[sig]} cumplen años <b>{n.toLocaleString("es-CL")}</b> de tus clientes: {n ? <>pagarías <b>{fmt(p)}</b>.</> : "no pagarías nada."} Si un mes nadie cumple años, no pagas.</>
              : "Si un mes nadie cumple años, no pagas."}
          </p>
          <div className="cu-g">
            <div><span><Gift /></span><p><b>Un regalo que tú eliges</b><small>Un postre, un % o un monto. Llega solo el día de su cumpleaños.</small></p></div>
            <div><span><Bell /></span><p><b>Sabes cuándo vino</b><small>Te avisamos cuando usa el regalo, escanea tu carta o compra online.</small></p></div>
            <div><span><Banknote /></span><p><b>Y cuánto gastó la mesa</b><small>Un cumpleaños casi nunca se celebra solo.</small></p></div>
          </div>
          {mesas > 0 && (
            <div className="cu-roi">
              <span>Ejemplo: si {mesas} de tus {n.toLocaleString("es-CL")} cumpleañeros vienen con 3 amigos</span>
              <b>{fmt(mesas * 4 * POR_PERSONA)} en ventas</b><small>por {fmt(p)} al mes</small>
            </div>
          )}
          <div className="cu-cta">
            <div className="cu-br">
              <button className="q-btn q-pri cu-go" onClick={() => setPedido(true)}><Plus />Añadir al plan</button>
              <small>Pruébalo 7 días gratis.<br />Sin permanencia.</small>
            </div>
            {pedido && (
              <p className="cu-soon">Muy pronto: estamos terminando el envío de los correos de cumpleaños. <Link href="/panel/ayuda">Escríbenos en Soporte</Link> y lo activamos apenas esté. No se te cobra nada.</p>
            )}
          </div>
          <small className="cu-wh">Lo encuentras en el menú en <b>Más módulos › Mensajes de cumpleaños</b>. Se cobra a fin de mes, según los cumpleaños.</small>
        </div>
      </div>
    </div>
  );
}

function CuStyles() {
  return <style>{`
.cu-hd{display:flex;align-items:flex-start;justify-content:space-between;gap:16px}
.cu-hd>div{min-width:0}
.cu-when{flex:none;text-align:right}.cu-when b{display:block;font-size:13.5px;font-weight:600;white-space:nowrap}.cu-when small{display:block;font-size:11.5px;color:var(--ink3)}
.cu-ov{position:fixed;inset:0;z-index:130;background:rgba(15,15,16,.45);display:grid;place-items:center;padding:24px 16px;overflow-y:auto}
.cu-mx{width:min(940px,100%);display:grid;grid-template-columns:minmax(0,1.05fr) minmax(0,1fr);overflow:hidden;border-radius:26px;max-height:min(90vh,760px);box-shadow:0 40px 100px rgba(41,37,36,.35);background:#fff;animation:cuin .25s ease-out}
@keyframes cuin{from{opacity:0;transform:translateY(12px) scale(.98)}}
.cu-l{position:relative;padding:28px 28px 0;background:radial-gradient(120% 80% at 0% 0%,#FFF4E2 0%,#FDEBD0 45%,#F7DDBA 100%);display:flex;flex-direction:column;overflow:hidden;min-height:0}
.cu-l::after{content:"";position:absolute;right:-80px;top:-80px;width:260px;height:260px;border-radius:50%;background:radial-gradient(circle,rgba(255,255,255,.7),rgba(255,255,255,0) 70%)}
.cu-top{display:flex;align-items:center;gap:10px;position:relative;z-index:1}
.cu-i{width:46px;height:46px;border-radius:14px;background:#fff;color:#B45F06;display:grid;place-items:center;box-shadow:0 6px 18px rgba(180,95,6,.18)}.cu-i svg{width:22px;height:22px}
.cu-tag{font-size:11.5px;font-weight:700;padding:4px 10px;border-radius:99px;background:var(--amber);color:#fff;letter-spacing:.02em}
.cu-n{display:block;margin-top:18px;font-size:12.5px;font-weight:700;color:#8A5A00;letter-spacing:.04em;text-transform:uppercase;position:relative;z-index:1}
.cu-l h2{font-size:27px;line-height:1.15;letter-spacing:-.02em;margin:6px 0 0;color:#57534E;max-width:380px;position:relative;z-index:1;font-weight:800}
.cu-v{flex:1;display:flex;flex-direction:column;justify-content:flex-end;gap:12px;padding:24px 0 28px;position:relative;z-index:1;min-height:250px}
.cu-mvm{background:#fff;border-radius:18px;box-shadow:0 18px 40px rgba(120,70,10,.16);overflow:hidden;transform:rotate(-1.5deg);max-width:340px}
.cu-mvh{display:flex;align-items:center;gap:10px;padding:12px 14px;border-bottom:1px solid #F3F1EC;text-align:left}.cu-mvh b{display:block;font-size:13px}.cu-mvh small{display:block;font-size:11.5px;color:var(--ink3)}
.cu-mvl{width:30px;height:30px;border-radius:9px;background:var(--amber);color:#fff;font-weight:800;display:grid;place-items:center;font-size:14px;object-fit:cover;flex:none}
.cu-mvb{padding:16px 16px 18px;text-align:center}.cu-mvb>b{display:block;font-size:16.5px;letter-spacing:-.01em}.cu-mvb>small{display:block;color:var(--ink2);font-size:12.5px;margin:6px 0 12px;line-height:1.4}
.cu-emo{font-size:34px;line-height:1;margin-bottom:8px}
.cu-btn{display:inline-block;background:var(--amber);color:#fff;font-weight:700;font-size:12.5px;padding:8px 16px;border-radius:99px}
.cu-mvt{display:flex;align-items:center;gap:10px;background:rgba(255,255,255,.92);border-radius:16px;padding:11px 14px;box-shadow:0 12px 30px rgba(120,70,10,.14);max-width:330px;margin-left:auto}
.cu-mvt b{display:block;font-size:13.5px}.cu-mvt small{display:block;font-size:12px;color:var(--ink2);margin-top:1px}
.cu-ti{width:34px;height:34px;border-radius:11px;background:var(--amber-tint2);color:#B45F06;display:grid;place-items:center;flex:none}.cu-ti svg{width:17px;height:17px}
.cu-r{position:relative;padding:28px 28px 22px;overflow-y:auto;display:flex;flex-direction:column;gap:16px;background:#fff;min-width:0}
.cu-x{position:absolute;top:16px;right:16px}
.cu-fr{display:inline-flex;align-self:flex-start;align-items:center;gap:6px;font-size:12.5px;font-weight:700;color:#15803D;background:#F0FDF4;border:1px solid #DCFCE7;border-radius:99px;padding:5px 11px;margin-bottom:-8px}.cu-fr svg{width:14px;height:14px}
.cu-p{display:flex;align-items:baseline;gap:6px;padding-right:40px}.cu-p small{font-size:13px;color:var(--ink3);font-weight:600}.cu-p b{font-size:38px;letter-spacing:-.03em;color:#57534E;font-weight:800}.cu-p span{color:var(--ink3);font-size:13.5px}
.cu-tr{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}.cu-tr span{border:1px solid #EFEDE8;border-radius:12px;padding:8px 10px;font-size:11.5px;color:var(--ink3)}
.cu-tr b{display:block;color:#57534E;font-size:14px;margin-top:2px}.cu-tr .is-on{border-color:var(--amber);background:var(--amber-tint2);color:#6B4600}
.cu-note{margin:-8px 0 0;color:var(--ink2);font-size:13px;line-height:1.5}
.cu-g{display:flex;flex-direction:column;gap:14px;padding:4px 0}.cu-g>div{display:flex;gap:12px;align-items:flex-start}
.cu-g>div>span{width:36px;height:36px;border-radius:11px;background:#FAF6EE;color:#B45F06;display:grid;place-items:center;flex:none}.cu-g svg{width:18px;height:18px}
.cu-g p{margin:0}.cu-g b{display:block;font-size:14.5px}.cu-g small{display:block;color:var(--ink2);font-size:13px;line-height:1.45;margin-top:2px}
.cu-roi{background:#F0FDF4;border:1px solid #DCFCE7;border-radius:14px;padding:12px 14px}.cu-roi span{display:block;font-size:12.5px;color:#4B7A5A}.cu-roi b{font-size:20px;color:#15803D;letter-spacing:-.01em}.cu-roi small{color:#4B7A5A;font-size:12.5px;margin-left:6px}
.cu-cta{display:flex;flex-direction:column;align-items:stretch;gap:10px;margin-top:auto;padding-top:4px}
.cu-br{display:flex;align-items:center;gap:16px;flex-wrap:wrap}.cu-br>small{font-size:12.5px;line-height:1.35;color:var(--ink3)}
.cu-go{height:46px;padding:0 22px 0 18px!important;font-size:15px!important;font-weight:700!important;border-radius:12px!important;gap:8px;box-shadow:0 1px 0 rgba(255,255,255,.25) inset,0 4px 12px rgba(254,172,1,.22);justify-content:center}
.cu-go svg{width:17px!important;height:17px!important;stroke-width:2.4}
.cu-soon{margin:0;background:var(--amber-tint2);border-radius:10px;padding:9px 12px;font-size:13px;color:#6B4600;line-height:1.5}.cu-soon a{color:var(--amber-ink);font-weight:600}
.cu-wh{color:var(--ink3);font-size:12px;text-align:center}
@media(max-width:760px){
 .cu-ov{place-items:end stretch;padding:0}
 .cu-mx{grid-template-columns:1fr;max-height:calc(100vh - 64px);max-height:calc(100dvh - 64px);border-radius:24px 24px 0 0;overflow-y:auto}
 .cu-l{padding:22px 20px 0}.cu-l h2{font-size:23px}.cu-v{min-height:0;padding:18px 0 22px}
 .cu-r{overflow:visible;padding:22px 20px 18px}.cu-mvm{transform:none}
}
@media(max-width:700px){
 .cu-hd{flex-direction:column}
 .cu-hd .q-btn{width:100%;justify-content:center}
}
`}</style>;
}
