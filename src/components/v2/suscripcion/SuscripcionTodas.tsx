"use client";
// Mi suscripción con «Todas las sucursales» (o «Todas · marca»): pagar la mensualidad de varias sucursales
// en un solo pago. Cada sucursal mantiene su plan y su período; el plan se cambia entrando a cada una.
// La casilla de cada sucursal también recuerda si esta persona la paga (p. ej. una sucursal de un socio):
// queda guardada y la próxima vez aparece igual. Servidor: /api/billing/group-pay.
import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Lock, RefreshCw, X } from "lucide-react";
import { useSessionContext } from "@/lib/admin/SessionContext";
import { guardarVista } from "@/components/v2/vistaSucursal";
import { Box, Btn, Pill, Toast, V2Styles, fmt } from "@/components/v2/ui";
import CargaQC from "@/components/v2/CargaQC";

type Fila = { id: string; nombre: string; estado: string; vence: string | null; mensual: number; plan: string[]; automatico: boolean; laPago: boolean };
const fecha = (s: string | null) => (s ? new Date(s).toLocaleDateString("es-CL", { day: "numeric", month: "long" }) : "—");

export default function SuscripcionTodas({ ids, titulo }: { ids: string[]; titulo: string }) {
  const session = useSessionContext();
  const [filas, setFilas] = useState<Fila[] | null>(null);
  const [err, setErr] = useState(false);
  const [sel, setSel] = useState<Record<string, boolean>>({});
  const [confirmar, setConfirmar] = useState(false);
  const [pagando, setPagando] = useState(false);
  const [toast, setToastS] = useState<string | null>(null);
  const [aviso, setAviso] = useState<"ok" | "auto-ok" | "auto-error" | null>(null);
  const flash = (t: string) => { setToastS(t); setTimeout(() => setToastS(null), 3000); };
  const idsKey = ids.join(",");

  const cargar = useCallback(() => {
    setErr(false);
    fetch(`/api/billing/group-pay?ids=${encodeURIComponent(idsKey)}`).then((r) => r.json()).then((d) => {
      if (!Array.isArray(d.sucursales)) return setErr(true);
      setFilas(d.sucursales);
      setSel(Object.fromEntries((d.sucursales as Fila[]).map((f) => [f.id, pagable(f) && f.laPago])));
    }).catch(() => setErr(true));
  }, [idsKey]);
  useEffect(() => { cargar(); }, [cargar]);
  useEffect(() => {
    const s = new URLSearchParams(window.location.search);
    if (s.get("pago") === "ok" || s.get("upgraded") === "ok") setAviso("ok");
    else if (s.get("autopago") === "ok") setAviso("auto-ok");
    else if (s.get("autopago") === "error") setAviso("auto-error");
  }, []);

  const elegidas = useMemo(() => (filas || []).filter((f) => sel[f.id]), [filas, sel]);
  const total = elegidas.reduce((s, f) => s + f.mensual, 0);
  const pendientes = elegidas.filter((f) => ["PAST_DUE", "UNPAID"].includes(f.estado)).length;

  // La casilla es también la preferencia «yo pago esta sucursal»: se recuerda.
  const marcar = (f: Fila) => {
    const v = !sel[f.id];
    setSel({ ...sel, [f.id]: v });
    fetch("/api/billing/group-pay", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: f.id, incluir: v }) }).catch(() => {});
  };
  const verPlan = (id: string) => {
    guardarVista("");
    session?.setSelectedRestaurant(id);
    window.location.href = "/panel/suscripcion";
  };
  // Una sola tarjeta para todas las elegidas: cada mes se cobra a cada sucursal su monto, en su fecha.
  const activarAuto = async () => {
    setPagando(true);
    const res = await fetch("/api/billing/autopago", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantIds: elegidas.map((f) => f.id) }) });
    const d = await res.json().catch(() => ({}));
    if (res.ok && d.url) { window.location.href = d.url; return; }
    setPagando(false); flash(d.error || "No pudimos activar el pago automático");
  };
  const conAuto = (filas || []).filter((f) => f.automatico).length;
  const pagar = async () => {
    setPagando(true);
    const res = await fetch("/api/billing/group-pay", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantIds: elegidas.map((f) => f.id) }) });
    const d = await res.json().catch(() => ({}));
    if (res.ok && d.url) { window.location.href = d.url; return; }
    setPagando(false); setConfirmar(false); flash(d.error || "No pudimos crear el pago");
  };

  return (
    <div className="q"><V2Styles /><Estilos />
      <div className="q-hd"><div><h1>Mi suscripción</h1><p className="q-lead">{titulo} ({ids.length})</p></div></div>
      {aviso && <div className={`st-avs${aviso === "auto-error" ? " err" : ""}`}><span>{aviso === "ok" ? <><b>¡Pago recibido!</b> Tus sucursales quedaron al día. El comprobante te llega al correo.</> : aviso === "auto-ok" ? <><b>Pago automático activado.</b> Cada mes se cobra solo a cada sucursal con tu tarjeta.</> : <><b>No se pudo registrar tu tarjeta.</b> No te cobramos nada. Puedes intentarlo de nuevo.</>}</span><button type="button" aria-label="Cerrar aviso" onClick={() => setAviso(null)}><X /></button></div>}
      {err ? <Box><p className="q-note" style={{ margin: 18 }}>No pudimos cargar tus sucursales. <button type="button" className="st-lnk" onClick={cargar}>Reintentar</button></p></Box> : !filas ? <CargaQC enPagina /> : (<>
        <div className="q-box st-hero">
          <div className="st-hl">
            {pendientes ? <Pill tone="warn">{pendientes} con pago pendiente</Pill> : <Pill tone="ok">Todo en orden</Pill>}
            <h3>{elegidas.length ? `Pagas ${elegidas.length} de ${filas.length} sucursales juntas` : filas.some(pagable) ? "Elige qué sucursales pagas" : "No hay pagos por hacer aquí"}</h3>
            <p>{filas.some(pagable) ? "Un solo pago y cada sucursal queda al día 30 días más. Marca abajo las que pagas tú: lo recordamos para la próxima vez." : "Estas sucursales no tienen plan con cobro, o se pagan solas con pago automático."}</p>
          </div>
          {elegidas.length > 0 && <div className="st-hr">
            <b>{fmt(total)}</b>
            <Btn kind="pri" className="st-btn" onClick={() => setConfirmar(true)}>Pagar {elegidas.length === 1 ? "1 sucursal" : `${elegidas.length} sucursales`}</Btn>
            <small>IVA incluido</small>
            <span className="st-seg"><Lock />Pago seguro con Webpay</span>
          </div>}
          <div className="st-auto">
            {conAuto > 0 && <span className="q-pill q-pill-ok">✓ Pago automático activado en {conAuto === 1 ? "1 sucursal" : `${conAuto} sucursales`}</span>}
            {elegidas.length > 0 && <><Btn onClick={activarAuto} disabled={pagando} className="st-autob"><RefreshCw />Activar pago automático{elegidas.length > 1 ? ` en ${elegidas.length}` : ""}</Btn><small>Registras tu tarjeta una vez y cada mes se cobra solo.</small></>}
          </div>
        </div>

        <Box>
          {filas.map((f) => {
            const ok = pagable(f);
            const on = !!sel[f.id];
            return (
              <div key={f.id} className={`st-row${on ? "" : " off"}`}>
                <button type="button" className={`st-ck${on ? " on" : ""}`} disabled={!ok} onClick={() => marcar(f)} aria-label={`${on ? "No pagar" : "Pagar"} ${f.nombre}`} aria-pressed={on}>{on && <Check />}</button>
                <span className="st-nm"><b>{f.nombre}</b><small>{f.plan.length ? f.plan.slice(0, 3).join(" · ") + (f.plan.length > 3 ? ` · +${f.plan.length - 3}` : "") : "Sin plan"}</small></span>
                <span className="st-est">{estado(f)}</span>
                <span className="st-mo">{f.estado === "EXEMPT" ? "Sin costo" : f.mensual > 0 ? <>{fmt(f.mensual)}<small>/mes con IVA</small></> : "—"}</span>
                <span className="st-ft">
                  {f.automatico ? "✓ Pago automático activado. " : !ok ? "" : !on ? "No la incluyes en tu pago (por ejemplo, si la paga un socio). " : ""}
                  <button type="button" className="st-lnk" onClick={() => verPlan(f.id)}>{f.mensual > 0 ? "Ver o cambiar su plan" : "Elegir su plan"}</button>
                </span>
              </div>
            );
          })}
        </Box>
        <p className="q-note">Para cambiar el plan o los módulos de una sucursal, entra a ella: ahí se suman los cambios a su carrito.</p>
      </>)}

      {confirmar && <div className="st-ov" onMouseDown={(e) => { if (e.target === e.currentTarget && !pagando) setConfirmar(false); }}>
        <div className="st-sh" role="dialog" aria-modal="true" aria-label="Confirmar pago">
          <h3>Pagar {elegidas.length === 1 ? "1 sucursal" : `${elegidas.length} sucursales`}</h3>
          <p className="st-sub">Un solo pago. Cada sucursal suma 30 días a su plan.</p>
          <div className="st-ls">{elegidas.map((f) => <div key={f.id}><span>{f.nombre}<small>{f.estado === "ACTIVE" && f.vence ? `Al día hasta el ${fecha(f.vence)}` : etiqueta(f.estado)}</small></span><b>{fmt(f.mensual)}</b></div>)}</div>
          <div className="st-tt"><span>Total</span><b>{fmt(total)}</b></div>
          <Btn kind="pri" disabled={pagando} onClick={pagar} className="st-btn st-full">{pagando ? "Procesando…" : "Ir a pagar con Webpay"}</Btn>
          <Btn disabled={pagando} onClick={() => setConfirmar(false)} className="st-full">Volver</Btn>
          <p className="st-seg st-c"><Lock />Tus datos de tarjeta nunca pasan por QuieroComer</p>
        </div>
      </div>}
      <Toast text={toast} />
    </div>
  );
}

/** Se puede pagar en grupo si tiene monto, no está exenta y no se cobra sola (evita cobrar dos veces). */
function pagable(f: Fila) { return f.estado !== "EXEMPT" && f.mensual > 0 && !f.automatico; }

function etiqueta(e: string) {
  return ({ ACTIVE: "Al día", TRIALING: "En prueba", PAST_DUE: "Pago pendiente", UNPAID: "Vencida", CANCELED: "Cancelada" } as Record<string, string>)[e] || "Sin plan";
}
function estado(f: Fila) {
  if (f.estado === "EXEMPT") return <Pill tone="ok">Sin costo</Pill>;
  if (f.estado === "PAST_DUE") return <Pill tone="warn">Pago pendiente</Pill>;
  if (f.estado === "UNPAID") return <Pill tone="dn">Vencida</Pill>;
  if (f.estado === "TRIALING") return <Pill tone="warn">En prueba</Pill>;
  if (f.estado === "ACTIVE") return <Pill tone="ok">Al día</Pill>;
  if (f.estado === "CANCELED") return <Pill>Cancelada</Pill>;
  return <Pill>Sin plan</Pill>;
}

function Estilos() {
  return <style>{`
    .st-lnk{background:none;border:0;padding:0;color:#B45309;font:inherit;font-weight:600;cursor:pointer;text-decoration:underline;text-underline-offset:2px}
    .st-avs{display:flex;align-items:flex-start;gap:10px;padding:12px 14px;border-radius:12px;margin-bottom:14px;font-size:13.5px;background:#ECFDF3;color:#15803D}.st-avs>span{flex:1}.st-avs button{background:none;border:0;cursor:pointer;color:inherit}.st-avs svg{width:16px;height:16px}
    .st-hero{display:flex;flex-wrap:wrap;gap:14px 24px;padding:20px;align-items:center;margin-bottom:16px}
    .st-avs.err{background:#FEF2F2;color:#B91C1C}
    .st-auto{flex-basis:100%;display:flex;align-items:center;flex-wrap:wrap;gap:8px 10px;padding-top:14px;border-top:1px solid #F3F1EC}.st-auto small{color:var(--ink3);font-size:12.5px}
    .st-autob{padding:7px 12px!important;font-size:13px!important}.st-autob svg{width:14px;height:14px}
    .st-hl{flex:1;min-width:0}.st-hl h3{margin:8px 0 4px;font-size:18px;letter-spacing:-.015em}.st-hl p{margin:0;color:var(--ink2);font-size:13.5px;max-width:520px}
    .st-hr{display:flex;flex-direction:column;align-items:flex-end;gap:8px;text-align:right;flex:none}.st-hr>b{font-size:28px;letter-spacing:-.02em;line-height:1;font-variant-numeric:tabular-nums}.st-hr small{color:var(--ink3);font-size:12.5px}
    .st-btn{padding:11px 20px!important;font-size:14.5px!important}
    .st-seg{display:inline-flex;align-items:center;gap:5px;font-size:12px;color:var(--ink3);margin:0}.st-seg svg{width:13px;height:13px}.st-c{display:flex;justify-content:center;margin-top:10px}
    .st-row{display:grid;grid-template-columns:auto minmax(0,1fr) auto auto;gap:4px 14px;align-items:center;padding:14px 18px;border-top:1px solid #F3F1EC}.st-row:first-child{border-top:0}
    .st-ck{width:22px;height:22px;border-radius:7px;border:1.5px solid #D6D3CD;background:#fff;display:grid;place-items:center;padding:0;cursor:pointer;color:#fff}.st-ck.on{background:#FEAC01;border-color:#FEAC01}.st-ck svg{width:14px;height:14px;stroke-width:3}.st-ck:disabled{cursor:default;background:#F5F4F1}
    .st-nm b{display:block;font-size:14.5px}.st-nm small{display:block;color:var(--ink3);font-size:12.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .st-mo{font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap;text-align:right;min-width:96px}.st-mo small{display:block;font-weight:500;color:var(--ink3);font-size:12px}
    .st-row.off .st-nm,.st-row.off .st-mo{opacity:.55}
    .st-ft{grid-column:2/-1;font-size:12.5px;color:var(--ink3)}
    .st-ov{position:fixed;inset:0;z-index:1300;background:rgba(41,37,36,.42);display:grid;place-items:center;padding:16px}
    .st-sh{width:min(460px,100%);max-height:92vh;overflow:auto;background:#fff;border-radius:20px;padding:22px;box-shadow:0 30px 80px rgba(41,37,36,.28)}
    .st-sh h3{margin:0 0 2px;font-size:19px;letter-spacing:-.015em}.st-sub{margin:0 0 12px;color:var(--ink3);font-size:13.5px}
    .st-ls{border-top:1px dashed var(--line);padding:8px 0}.st-ls>div{display:flex;justify-content:space-between;gap:12px;padding:6px 0;font-size:14px}.st-ls small{display:block;color:var(--ink3);font-size:12px}.st-ls b{font-variant-numeric:tabular-nums;white-space:nowrap;font-weight:600}
    .st-tt{display:flex;justify-content:space-between;border-top:1px solid var(--line);padding-top:12px;font-size:17px;font-weight:700}.st-tt b{font-size:22px;font-variant-numeric:tabular-nums}
    .st-full{width:100%;justify-content:center;margin-top:8px}
    @media(max-width:640px){.st-hero{flex-direction:column;align-items:stretch;padding:18px}.st-hr{align-items:stretch;text-align:left}.st-hr>b{font-size:26px}
      .st-row{grid-template-columns:auto minmax(0,1fr) auto;padding:13px 14px}.st-est{grid-column:2;grid-row:2}.st-mo{grid-column:3;grid-row:1/3}.st-ft{grid-column:2/-1}
      .st-ov{align-items:end;padding:0}.st-sh{border-radius:20px 20px 0 0}}
  `}</style>;
}
