"use client";
// Mi suscripción con «Todas las sucursales» (o «Todas · marca»): pagar la mensualidad de varias sucursales
// en un solo pago. Cada sucursal mantiene su plan y su período. El plan y los módulos de cada una se pueden
// cambiar aquí mismo (modal «Editar plan»): el cambio va al carrito y se aplica al confirmarse el pago.
// La casilla de cada sucursal también recuerda si esta persona la paga (p. ej. una sucursal de un socio):
// queda guardada y la próxima vez aparece igual. Servidor: /api/billing/group-pay.
import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Gift, Lock, X, ShoppingCart, Tag } from "lucide-react";
import { iconoMod } from "./iconos";
import { aplicarMulti, aplicarPrecios, calcular, dctoMulti, idCatalogo, incluidosDePlanes, seleccionDe, TRAMOS_MULTI } from "@/lib/precios/catalogo";
import type { PedidosCiclo } from "./VitrinaPlan";
import { useSessionContext } from "@/lib/admin/SessionContext";
import { guardarVista } from "@/components/v2/vistaSucursal";
import { Box, Btn, Pill, Toast, V2Styles, fmt } from "@/components/v2/ui";
import CargaQC from "@/components/v2/CargaQC";

type Fila = { id: string; nombre: string; estado: string; vence: string | null; mensual: number; plan: string[]; itemIds: string[]; automatico: boolean; laPago: boolean; precioEspecial?: boolean; alDia?: boolean; posDe?: string | null; marca?: string; logo?: string | null };
/** Cambio de plan de una sucursal que está en el carrito (aún no aplicado). */
type Cambio = { itemIds: string[]; mensual: number; nombres: string[]; mas: string[]; menos: string[]; pr: Prorr };
/** Con el período vigente se paga hoy solo la diferencia por los días que quedan (con IVA); null = el mes completo. */
type Prorr = { hoy: number; quedan: number; hasta: string } | null;
const fecha = (s: string | null) => (s ? new Date(s).toLocaleDateString("es-CL", { day: "numeric", month: "long" }) : "—");

export default function SuscripcionTodas({ ids, titulo }: { ids: string[]; titulo: string }) {
  const session = useSessionContext();
  const [filas, setFilas] = useState<Fila[] | null>(null);
  const [fuera, setFuera] = useState(0);
  const [err, setErr] = useState(false);
  const [sel, setSel] = useState<Record<string, boolean>>({});
  const [confirmar, setConfirmar] = useState(false);
  const [pagando, setPagando] = useState(false);
  const [toast, setToastS] = useState<string | null>(null);
  const [aviso, setAviso] = useState<"ok" | "pendiente" | "error" | null>(null);
  const [cambios, setCambiosS] = useState<Record<string, Cambio>>({});
  const [editar, setEditarS] = useState<string | null>(null);
  const flash = (t: string) => { setToastS(t); setTimeout(() => setToastS(null), 3000); };
  const idsKey = ids.join(",");
  const CLAVE = `qc_carrito_grupo:${idsKey}`;
  // El carrito se guarda en la pestaña (si recargas no se pierde). Se borra al pagar.
  const setCambios = (c: Record<string, Cambio>) => { setCambiosS(c); try { if (Object.keys(c).length) sessionStorage.setItem(CLAVE, JSON.stringify(c)); else sessionStorage.removeItem(CLAVE); } catch {} };
  // El modal de cada sucursal tiene su URL: ?sucursal=<id>
  const setEditar = (id: string | null) => {
    const u = new URL(window.location.href);
    if (id) u.searchParams.set("sucursal", id); else u.searchParams.delete("sucursal");
    window.history.replaceState(null, "", u.pathname + u.search); setEditarS(id);
  };

  const cargar = useCallback(() => {
    setErr(false);
    fetch(`/api/billing/group-pay?ids=${encodeURIComponent(idsKey)}`).then((r) => r.json()).then((d) => {
      if (!Array.isArray(d.sucursales)) return setErr(true);
      if (Array.isArray(d.tramos)) aplicarMulti((d.tramos as [number, number | null, number][]).map(([desde, , pct]) => ({ desde, pct })));
      let guardado: Record<string, Cambio> = {};
      try { guardado = JSON.parse(sessionStorage.getItem(CLAVE) || "{}"); } catch {}
      const fs = d.sucursales as Fila[];
      guardado = Object.fromEntries(Object.entries(guardado).filter(([id, c]) => fs.some((f) => f.id === id) && c && "pr" in c));
      setFilas(fs); setCambiosS(guardado); setFuera(typeof d.fuera === "number" ? d.fuera : 0);
      setSel(Object.fromEntries(fs.map((f) => [f.id, pagable(f, guardado[f.id]) && (!!guardado[f.id] || (f.laPago && !yaPagada(f)))])));
    }).catch(() => setErr(true));
  }, [idsKey, CLAVE]);
  useEffect(() => { cargar(); }, [cargar]);
  // Deja listo el catálogo y los pedidos de cada sucursal, para que su modal abra sin espera.
  useEffect(() => {
    if (!filas) return;
    filas.forEach((f, i) => setTimeout(() => {
      if (f.id in pedCache) return;
      fetch(`/api/billing/subscription-data?restaurantId=${f.id}`).then((r) => r.json()).then((d) => { if (d?.catalog && !catCache) catCache = d.catalog; pedCache[f.id] = d?.restaurant?.pedidosCiclo ?? null; }).catch(() => {});
    }, 300 + i * 250));
  }, [filas]);
  useEffect(() => {
    const s = new URLSearchParams(window.location.search);
    // «pendiente»: Flow aún no confirma el pago (o falló el aviso); se reintenta solo y la página se actualiza.
    if (s.get("pago") === "pendiente") setAviso("pendiente");
    if (s.get("pago") === "error") setAviso("error");
    if (s.get("pago") === "ok" || s.get("upgraded") === "ok") { setAviso("ok"); try { Object.keys(sessionStorage).filter((k) => k.startsWith("qc_carrito_grupo:")).forEach((k) => sessionStorage.removeItem(k)); } catch {} }
    const su = s.get("sucursal"); if (su) setEditarS(su);
  }, []);

  // Pago en confirmación: revisa cada 15 s (hasta ~8 min). Cuando las sucursales quedan al día, avisa «¡Pago recibido!».
  useEffect(() => {
    if (aviso !== "pendiente") return;
    let n = 0;
    const tok = new URLSearchParams(window.location.search).get("t");
    const t = setInterval(async () => {
      n++; if (n > 30) { clearInterval(t); return; }
      if (tok) {
        const d = await fetch(`/api/billing/group-pay/estado?t=${encodeURIComponent(tok)}`).then((r) => r.json()).catch(() => null);
        if (d?.estado === "confirmado") { clearInterval(t); setAviso("ok"); try { Object.keys(sessionStorage).filter((k) => k.startsWith("qc_carrito_grupo:")).forEach((k) => sessionStorage.removeItem(k)); } catch {} }
        if (d?.estado === "rechazado") { clearInterval(t); setAviso("error"); }
      }
      cargar();
    }, 15000);
    return () => clearInterval(t);
  }, [aviso, cargar]);

  const elegidas = useMemo(() => (filas || []).filter((f) => sel[f.id]), [filas, sel]);
  const monto = (f: Fila) => cambios[f.id]?.mensual ?? f.mensual;
  // Descuento multisucursal (dueño, dic 2026): según cuántas sucursales van en este pago; cubre todo lo del local.
  // Las de precio especial negociado no llevan descuento. El servidor (group-pay) hace la misma cuenta.
  const pagan = elegidas.filter((f) => monto(f) > 0);
  // También cuentan las sucursales del dueño que ya están al día y no van en este pago (dueño, dic 2026).
  const alDiaFuera = (filas || []).filter((f) => !sel[f.id] && f.alDia).length + fuera;
  const pct = dctoMulti(pagan.length + alDiaFuera);
  // Lo que se paga hoy: el mes, o solo la diferencia por los días que quedan si cambia el plan con el período vigente
  // (sin descuento multisucursal, igual que el cambio de plan de una sucursal). El servidor cobra lo mismo.
  const pr = (f: Fila) => cambios[f.id]?.pr ?? null;
  const cobro = (f: Fila) => pr(f)?.hoy ?? monto(f);
  const conDcto = (f: Fila) => (pct && !f.precioEspecial && !pr(f) ? Math.round(monto(f) * (1 - pct / 100)) : cobro(f));
  const soloDif = elegidas.length > 0 && elegidas.every((f) => pr(f));
  const subtotal = elegidas.reduce((s, f) => s + cobro(f), 0);
  const total = elegidas.reduce((s, f) => s + conDcto(f), 0);
  const ahorro = subtotal - total;
  const sinMarcar = (filas || []).filter((f) => !sel[f.id] && !f.alDia && pagable(f, cambios[f.id]));
  const pctMas = dctoMulti(pagan.length + alDiaFuera + 1);
  const ahorroMas = sinMarcar[0] && pctMas > 0 && !sinMarcar[0].precioEspecial ? Math.round(monto(sinMarcar[0]) * pctMas / 100) : 0;
  const conCambios = Object.keys(cambios).length;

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
  const conAuto = (filas || []).filter((f) => f.automatico).length;
  const pagar = async () => {
    setPagando(true);
    const res = await fetch("/api/billing/group-pay", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantIds: elegidas.map((f) => f.id), cambios: Object.fromEntries(elegidas.filter((f) => cambios[f.id]).map((f) => [f.id, cambios[f.id].itemIds])) }) });
    const d = await res.json().catch(() => ({}));
    if (res.ok && d.url) { window.location.href = d.url; return; }
    // Diferencia mínima: el cambio se aplica sin pago (igual que en Mi suscripción de una sucursal).
    if (res.ok && d.guardado) { setPagando(false); setConfirmar(false); setCambios({}); flash("Cambios guardados"); cargar(); return; }
    setPagando(false); setConfirmar(false); flash(d.error || "No pudimos crear el pago");
  };

  return (
    <div className="q"><V2Styles /><Estilos />
      <div className="q-hd"><div><h1>Mi suscripción</h1><p className="q-lead">{titulo} ({ids.length})</p></div></div>
      {aviso && <div className={`st-avs${aviso === "error" ? " err" : aviso === "pendiente" ? " pend" : ""}`}><span>{aviso === "ok" ? <><b>¡Pago recibido!</b> Tus sucursales quedaron al día. El comprobante te llega al correo.</> : aviso === "pendiente" ? <><b>Tu pago está siendo procesado.</b> Se verá reflejado en unos minutos; esta página se actualiza sola. No necesitas pagar de nuevo.</> : <><b>El pago no se realizó.</b> No se hizo ningún cobro. Puedes intentarlo de nuevo.</>}</span><button type="button" aria-label="Cerrar aviso" onClick={() => setAviso(null)}><X /></button></div>}
      {err ? <Box><p className="q-note" style={{ margin: 18 }}>No pudimos cargar tus sucursales. <button type="button" className="st-lnk" onClick={cargar}>Reintentar</button></p></Box> : !filas ? <CargaQC enPagina /> : (<>
        {/* Opción A (dueño, dic 2026): bloque dorado con el total (normal tachado y con descuento), las sucursales
            como logos y una línea de progreso con los tramos del descuento multisucursal. */}
        {/* Pago en confirmación: no se muestra el bloque de pagar (ni montos), para no invitar a pagar de nuevo. */}
        {aviso !== "pendiente" && (() => {
          const nT = pagan.length + alDiaFuera;
          const varias = filas.filter((f) => f.estado !== "EXEMPT").length > 1;
          const tramos = [[1, 1, 0], ...TRAMOS_MULTI] as [number, number | null, number][];
          const idx = Math.max(0, tramos.findIndex(([d, h]) => nT >= d && (h == null || nT <= h)));
          const fuera = filas.filter((f) => !sel[f.id] && f.alDia);
          return <div className="st-hx">
            <div className="st-hx-top">
              <div className="st-hx-l">
                <span className="st-hx-eb">{elegidas.length ? (elegidas.length === 1 ? "PAGAS 1 SUCURSAL" : `PAGAS ${elegidas.length} SUCURSALES JUNTAS`) : "ELIGE QUÉ SUCURSALES PAGAS"}</span>
                {/* Título (dueño, dic 2026): llena el lado izquierdo, que quedaba vacío junto al total. */}
                <h2 className="st-hx-h">{elegidas.length > 1 ? "Un solo pago y todas quedan al día" : elegidas.length ? "Deja tu sucursal al día" : "Paga tus sucursales en un solo pago"}</h2>
                {elegidas.length > 0 && ahorro > 0 && <span className="st-hx-bd st-hx-bd2"><Gift />Descuento multisucursal <em>−{pct}%</em></span>}
                <div className="st-hx-av">
                  <span className="st-hx-lg">{elegidas.slice(0, 5).map((f) => <Logo key={f.id} f={f} />)}{fuera.slice(0, 2).map((f) => <Logo key={f.id} f={f} tenue />)}</span>
                  <small>{elegidas.length ? `${soloDif ? "Pagas solo los días que quedan de su mes" : "Cada una queda al día 30 días más"}${fuera.length ? ` · ${fuera.map((f) => (f.marca || f.nombre).split(" · ")[0]).join(", ")} ya al día` : ""}` : "Marca abajo las sucursales que pagas tú."}{conAuto > 0 ? ` · ${conAuto} con pago automático` : ""}</small>
                </div>
              </div>
              {elegidas.length > 0 && <div className="st-hx-r">
                {/* Netos (dueño, dic 2026): el IVA se suma solo en el modal de pago. */}
                <div className="st-hx-tot">{ahorro > 0 && <s>{fmt(neto(subtotal))}</s>}<b>{fmt(neto(total))}</b><small className="st-hx-iva">+ IVA</small></div>
                <Btn kind="pri" className="st-btn st-hx-btn" onClick={() => setConfirmar(true)}>Pagar {elegidas.length === 1 ? "1 sucursal" : `${elegidas.length} sucursales`} →</Btn>
                <small className="st-seg"><Lock />Pago seguro con Webpay</small>
              </div>}
            </div>
            {varias && <div className="st-hx-tr" aria-label="Descuento multisucursal">
              <div className="st-hx-trh"><span>Mientras más sucursales al día, más descuento en cada una</span><b>Tienes {nT}</b></div>
              <div className="st-hx-tc">
                {tramos.map(([d, h, p], k) => <div key={d} className={k < idx ? "ok" : k === idx ? "on" : ""}>
                  {k === idx && <i>TÚ ESTÁS AQUÍ</i>}
                  <b>{p ? `−${p}%` : "0%"}</b><small>{h == null ? `${d} o más` : d === h ? (d === 1 ? "1 sucursal" : `${d} sucursales`) : `${d} a ${h}`}</small>
                </div>)}
              </div>
            </div>}
          </div>;
        })()}
        <Box>
          {filas.map((f) => {
            const c = cambios[f.id];
            const ok = pagable(f, c);
            const on = !!sel[f.id] && ok;
            return (
              <div key={f.id} className={`st-row${on ? "" : " off"}`}>
                <button type="button" className={`st-ck${on ? " on" : ""}`} disabled={!ok} onClick={() => marcar(f)} aria-label={`${on ? "No pagar" : "Pagar"} ${f.nombre}`} aria-pressed={on}>{on && <Check />}</button>
                <Logo f={f} />
                <span className="st-nm"><b>{f.nombre}{estado(f)}</b><small>{resumenPlan(c ? c.nombres : f.plan)}</small>{f.posDe && <small className="st-pc">Usa el punto de venta de {f.posDe}</small>}</span>
                <span className="st-mo">{/* Netos (+ IVA), igual que Mi suscripción de una sucursal; el IVA se suma en el modal de pago. */}
                  {f.estado === "EXEMPT" ? "Sin costo" : c?.pr ? <>{fmt(neto(c.pr.hoy))}<small>hoy + IVA · {c.pr.quedan === 1 ? "1 día" : `${c.pr.quedan} días`} de diferencia</small><small>Luego {fmt(neto(c.mensual))}/mes + IVA</small></> : on && pct > 0 && !f.precioEspecial && monto(f) > 0 ? <>{fmt(neto(conDcto(f)))}<s>{fmt(neto(monto(f)))}</s><small>/mes + IVA −{pct}%</small></> : c ? <>{fmt(neto(c.mensual))}{c.mensual !== f.mensual && f.mensual > 0 && <s>{fmt(neto(f.mensual))}</s>}<small>/mes + IVA</small></> : f.mensual > 0 ? <>{fmt(neto(f.mensual))}<small>/mes + IVA</small></> : "—"}</span>
                {c && <span className="st-cb"><ShoppingCart />{[...c.mas.map((x) => `+ ${x}`), ...c.menos.map((x) => `− ${x}`)].join(" · ") || "Plan cambiado"}<button type="button" className="st-lnk" onClick={() => { const n = { ...cambios }; delete n[f.id]; setCambios(n); setSel({ ...sel, [f.id]: pagable(f) && f.laPago && !yaPagada(f) }); }}>Quitar del carrito</button></span>}
                <span className="st-ft">
                  {f.automatico && !c ? "✓ Pago automático activado. " : !ok ? "" : !on ? (yaPagada(f) ? `Ya está pagada hasta el ${fecha(f.vence)}. Márcala solo si quieres adelantar el próximo mes. ` : "No la incluyes en tu pago (por ejemplo, si la paga un socio). ") : ""}
                  {f.estado !== "EXEMPT" && <button type="button" className="st-ed" onClick={() => setEditar(f.id)}>{f.itemIds.length || c ? "Editar plan y módulos" : "Elegir su plan"}</button>}
                  <button type="button" className="st-lnk st-ir" onClick={() => verPlan(f.id)}>Ir a la sucursal</button>
                </span>
              </div>
            );
          })}
        </Box>
        {aviso !== "pendiente" && conCambios > 0 && elegidas.length > 0 && <div className="st-cart">
          <span className="st-ci" aria-hidden><ShoppingCart /><i>{conCambios}</i></span>
          <span className="st-ct"><b>{fmt(neto(total))}<span> + IVA</span></b><button type="button" className="q-lnkb" onClick={() => setConfirmar(true)}>{conCambios === 1 ? "Ver 1 sucursal" : `Ver ${conCambios} sucursales`}</button></span>
          <Btn kind="pri" className="st-btn" onClick={() => setConfirmar(true)}>Revisar y pagar</Btn>
        </div>}
      </>)}
      {editar && filas && (() => { const f = filas.find((x) => x.id === editar); return f ? <EditarSucursal f={f} cambio={cambios[f.id]} onClose={() => setEditar(null)}
        onGuardado={() => { const n = { ...cambios }; delete n[f.id]; setCambios(n); setEditar(null); flash("Cambios guardados. Se aplican desde su próximo cobro"); cargar(); }}
        onListo={(c) => { const n = { ...cambios }; if (c) n[f.id] = c; else delete n[f.id]; setCambios(n); if (c) setSel({ ...sel, [f.id]: true }); setEditar(null); if (c) flash(cambios[f.id] || !c.itemIds.some((x) => !f.itemIds.includes(x)) ? "Carrito actualizado" : "Agregado al carrito"); }} /> : null; })()}

      {confirmar && <Capa onFuera={() => { if (!pagando) setConfirmar(false); }}>
        {/* Opción C (dueño, dic 2026): logos arriba, el total en una tarjeta ámbar y cada sucursal con su estado. */}
        <div className="st-sh st-pm" role="dialog" aria-modal="true" aria-label="Confirmar pago">
          <div className="st-pm-hd"><h3>Pagar {elegidas.length === 1 ? "1 sucursal" : `${elegidas.length} sucursales`}</h3><span className="st-hx-lg">{elegidas.slice(0, 5).map((f) => <Logo key={f.id} f={f} />)}</span></div>
          <div className="st-pm-cd"><small>Total a pagar hoy · IVA incluido</small><b>{fmt(total)}</b>
            {ahorro > 0 ? <span><Gift />−{pct}% multisucursal · antes {fmt(subtotal)}</span> : <span>{soloDif ? "Solo la diferencia por los días que quedan de su mes" : "Cada sucursal suma 30 días a su plan"}</span>}</div>
          {!!conCambios && <p className="st-sub">Los cambios de plan se activan apenas se confirme el pago.</p>}
          <div className="st-pm-ls">{elegidas.map((f) => <div key={f.id}><span><b>{f.nombre}</b>{cambios[f.id] ? <small>Plan nuevo: {resumenPlan(cambios[f.id].nombres)}{cambios[f.id].pr ? ` · diferencia por ${cambios[f.id].pr!.quedan} días, hasta el ${fecha(cambios[f.id].pr!.hasta)}` : ""}</small> : <EstadoPago f={f} />}</span><em>{fmt(neto(conDcto(f)))}</em></div>)}</div>
          {/* En Mi suscripción los precios van netos (dueño, dic 2026): aquí el neto, el IVA y el total que se cobra. */}
          <div className="st-pm-iva"><div><span>Neto</span><b>{fmt(neto(total))}</b></div><div><span>IVA (19%)</span><b>{fmt(total - neto(total))}</b></div><div className="t"><span>Total con IVA</span><b>{fmt(total)}</b></div></div>
          <Btn kind="pri" disabled={pagando} onClick={pagar} className="st-btn st-full">{pagando ? "Procesando…" : `Pagar ${fmt(total)} →`}</Btn>
          <Btn disabled={pagando} onClick={() => setConfirmar(false)} className="st-full">Volver</Btn>
          <p className="st-seg st-c"><Lock />IVA incluido · tus datos de tarjeta nunca pasan por QuieroComer</p>
        </div>
      </Capa>}
      <Toast text={toast} />
    </div>
  );
}

/** Texto rojo de un plan vencido en holgura (5 días, cron grace-period): «Vencido · quedan N días». */
function vencidoTxt(vence: string) {
  const quedan = Math.ceil((+new Date(vence) + 5 * 864e5 - Date.now()) / 864e5);
  return quedan > 1 ? `Vencido · quedan ${quedan} días` : quedan === 1 ? "Vencido · queda 1 día" : "Vencido · se desactiva hoy";
}

/** Estado en el modal de pago: verde si está al día; rojo con los días de holgura que le quedan si venció. */
function EstadoPago({ f }: { f: Fila }) {
  if (f.estado === "ACTIVE" && f.vence) {
    const v = +new Date(f.vence);
    if (v >= Date.now()) return <small className="st-pm-ok">Al día hasta el {fecha(f.vence)}</small>;
    return <small className="st-pm-no">{vencidoTxt(f.vence)}</small>;
  }
  if (f.estado === "PAST_DUE" || f.estado === "UNPAID") return <small className="st-pm-no">Vencido</small>;
  return <small>{etiqueta(f.estado)}</small>;
}

/** Logo (favicon) de la marca de la sucursal; sin logo, su inicial. */
function Logo({ f, tenue }: { f: Fila; tenue?: boolean }) {
  const [mal, setMal] = useState(false);
  const ini = (f.marca || f.nombre).trim().charAt(0).toUpperCase();
  return <span className={`st-lg${tenue ? " tenue" : ""}`} title={f.nombre}>{f.logo && !mal ? <img src={f.logo} alt="" onError={() => setMal(true)} /> : ini}</span>;
}

/**
 * Se puede pagar en grupo si tiene monto, no está exenta y no se cobra sola (evita cobrar dos veces).
 * Con un cambio de plan en el carrito sí se puede (se paga el mes con el plan nuevo).
 */
/**
 * Ya pagada: plan activo al que le quedan más de 7 días. No se marca sola en el pago conjunto
 * (dueño, dic 2026: «si Horus ya pagó, no sumarlo»); se puede marcar a mano para adelantar el mes.
 * Igual cuenta para el descuento multisucursal (alDia).
 */
function yaPagada(f: Fila) { return f.estado === "ACTIVE" && !!f.vence && +new Date(f.vence) > Date.now() + 7 * 864e5; }
function pagable(f: Fila, c?: Cambio) { return f.estado !== "EXEMPT" && (c ? c.mensual > 0 : f.mensual > 0 && !f.automatico); }
/** Monto neto (sin IVA) de un monto con IVA. */
const neto = (conIva: number) => Math.round(conIva / 1.19);
const resumenPlan = (p: string[]) => (p.length ? p.slice(0, 3).join(" · ") + (p.length > 3 ? ` · +${p.length - 3}` : "") : "Sin plan");

function etiqueta(e: string) {
  return ({ ACTIVE: "Al día", TRIALING: "En prueba", PAST_DUE: "Pago pendiente", UNPAID: "Vencida", CANCELED: "Cancelada" } as Record<string, string>)[e] || "Sin plan";
}
function estado(f: Fila) {
  if (f.estado === "EXEMPT") return <Pill tone="ok">Sin costo</Pill>;
  if (f.estado === "PAST_DUE") return <Pill tone="warn">Pago pendiente</Pill>;
  if (f.estado === "UNPAID") return <Pill tone="dn">Vencida</Pill>;
  if (f.estado === "TRIALING") return <Pill tone="warn">En prueba</Pill>;
  // Plan activo con la fecha ya pasada = días de holgura (dueño, dic 2026: decía «Al día» estando en holgura).
  if (f.estado === "ACTIVE" && f.vence && +new Date(f.vence) < Date.now()) return <Pill tone="dn">{vencidoTxt(f.vence)}</Pill>;
  if (f.estado === "ACTIVE") return <Pill tone="ok">Al día</Pill>;
  if (f.estado === "CANCELED") return <Pill>Cancelada</Pill>;
  return <Pill>Sin plan</Pill>;
}

type Item = { id: string; name: string; price: number; categoryId?: string; comingSoon?: boolean; features?: string[] };

/**
 * Modal de una sucursal: su punto de venta, su tienda online y sus módulos. No guarda nada solo:
 * «Agregar al carrito» deja el cambio en el carrito del pago conjunto (se aplica al confirmarse el pago).
 * Si el cambio baja el monto, también se puede «Guardar sin pagar» (el mismo guardado de siempre de su Mi suscripción).
 */
let catCache: { plans: Item[]; addons: Item[] } | null = null;
const pedCache: Record<string, PedidosCiclo | null> = {};
const LIM_TIENDA: Record<string, number | null> = { "tienda-pequeno": 100, "tienda-crecer": 500, "tienda-alto": null };
const diaCorto = (iso: string) => new Date(iso).toLocaleDateString("es-CL", { day: "numeric", month: "short", timeZone: "America/Santiago" }).replace(".", "");

function EditarSucursal({ f, cambio, onClose, onListo, onGuardado }: { f: Fila; cambio?: Cambio; onClose: () => void; onListo: (c: Cambio | null) => void; onGuardado: () => void }) {
  // El catálogo es el mismo para todas las sucursales: se guarda y el modal abre al tiro (sin pantalla de carga).
  const [cat, setCat] = useState<{ plans: Item[]; addons: Item[] } | null>(catCache);
  const [ped, setPed] = useState<PedidosCiclo | null>(pedCache[f.id] ?? null);
  const [err, setErr] = useState(false);
  const [sel, setSel] = useState<string[]>(cambio?.itemIds ?? f.itemIds);
  const [cotizado, setCotizado] = useState<{ key: string; valor: number; pr: Prorr } | null>(cambio ? { key: [...cambio.itemIds].sort().join(","), valor: cambio.mensual, pr: cambio.pr ?? null } : null);
  const [errCot, setErrCot] = useState<string | null>(null); // selección cuyo precio no se pudo calcular
  const [guardando, setGuardando] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  // Planes o módulos que QuieroComer le bonifica a esta sucursal (van en $0): se ven en morado con el precio tachado.
  const [bonos, setBonos] = useState<Set<string>>(new Set());

  useEffect(() => {
    fetch(`/api/billing/subscription-data?restaurantId=${f.id}`).then((r) => r.json()).then((d) => {
      const subs: { itemId: string; bonificado?: boolean }[] = Array.isArray(d?.subscriptions) ? d.subscriptions : [];
      setBonos(new Set(subs.filter((s) => s.bonificado).flatMap((s) => [s.itemId, idCatalogo(s.itemId)])));
      if (d?.catalog) { try { aplicarPrecios(d.catalog); } catch { /* precios base */ } catCache = d.catalog; setCat(d.catalog); } else if (!catCache) setErr(true);
      const pc = d?.restaurant?.pedidosCiclo ?? null; pedCache[f.id] = pc; setPed(pc);
    }).catch(() => { if (!catCache) setErr(true); });
  }, [f.id]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape" && !guardando) onClose(); };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  }, [onClose, guardando]);

  const iguales = sel.length === f.itemIds.length && sel.every((x) => f.itemIds.includes(x));
  // ¿Suma algo nuevo al plan actual? Si solo quita, el botón dice «Actualizar carrito».
  const agrega = sel.some((x) => !f.itemIds.includes(x));
  // Precio con IVA según el servidor (respeta descuentos y precios especiales de la sucursal).
  const selKey = [...sel].sort().join(",");
  const mensual = iguales ? f.mensual : cotizado?.key === selKey ? cotizado.valor : null;
  useEffect(() => {
    if (iguales) return;
    let vivo = true;
    fetch("/api/billing/group-pay/cotizar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: f.id, itemIds: selKey ? selKey.split(",") : [] }) })
      .then((r) => r.json()).then((d) => { if (!vivo) return; if (typeof d.mensual === "number") setCotizado({ key: selKey, valor: d.mensual, pr: typeof d.hoy === "number" ? { hoy: d.hoy, quedan: d.quedan, hasta: d.hasta } : null }); else setErrCot(selKey); }).catch(() => { if (vivo) setErrCot(selKey); });
    return () => { vivo = false; };
  }, [selKey, iguales, f.id]);

  const pos = cat?.plans.filter((p) => !p.categoryId || p.categoryId === "__plans") || [];
  const tienda = cat?.plans.filter((p) => p.categoryId === "tienda-online") || [];
  const mods = cat?.addons || [];
  const todos = [...pos, ...tienda, ...mods];
  const nombre = (id: string) => todos.find((x) => x.id === id)?.name || id;
  // Como en Mi suscripción de una sucursal: al elegir un plan, los módulos que trae quedan marcados («Incluido»,
  // en $0) y los que traía el plan anterior se quitan.
  const elegirPlan = (grupo: Item[], id: string | null) => setSel((s) => {
    const antes = incluidosDePlanes(s.filter((x) => grupo.some((g) => g.id === x)));
    const sinPlan = s.filter((x) => !grupo.some((g) => g.id === x));
    const quedan = incluidosDePlanes(sinPlan); // lo que trae el plan del otro grupo (POS o tienda)
    const base = sinPlan.filter((x) => !antes.has(x) || quedan.has(x));
    const nuevo = [...base, ...(id ? [id] : [])];
    return [...nuevo, ...[...incluidosDePlanes(nuevo)].filter((m) => !nuevo.includes(m))];
  });
  const incluidos = incluidosDePlanes(sel);
  // Ahorro por los módulos que traen los planes elegidos (igual que la línea del carrito de Mi suscripción):
  // lo que valdrían sueltos frente al precio del plan. Neto al mes.
  const ahorroInc = useMemo(() => { if (!cat) return 0; const c = calcular(seleccionDe(sel.map((itemId) => ({ itemId })))); return Math.max(0, c.ref - (c.sumP + c.sumE)); }, [sel, cat]);
  const toggle = (id: string) => { if (incluidos.has(id)) return; setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id])); };

  const listo = () => {
    if (iguales) return onListo(null);
    if (mensual == null) return;
    const orden = [...pos, ...tienda, ...mods].filter((x) => sel.includes(x.id));
    onListo({ itemIds: sel, mensual, pr: cotizado?.key === selKey ? cotizado.pr : null, nombres: orden.map((x) => x.name), mas: sel.filter((x) => !f.itemIds.includes(x)).map(nombre), menos: f.itemIds.filter((x) => !sel.includes(x)).map(nombre) });
  };
  // Bajar el plan no necesita pago: se guarda igual que en Mi suscripción de la sucursal.
  const puedeGuardar = !iguales && mensual != null && f.mensual > 0 && mensual <= f.mensual && f.estado === "ACTIVE";
  const guardarSinPagar = async () => {
    setGuardando(true); setMsg(null);
    // Mismo guardado que Mi suscripción de una sucursal (/api/billing/plan/pagar, modo «cambio»): deja los módulos
    // incluidos en $0, recalcula el combo y respeta lo bonificado. Con el período vigente y bajando, no cobra nada.
    const seleccion = seleccionDe(sel.map((itemId) => ({ itemId })));
    const res = await fetch("/api/billing/plan/pagar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: f.id, seleccion, modo: "cambio" }) });
    const d = await res.json().catch(() => ({}));
    if (res.ok && d.action === "pay" && d.url) { window.location.href = d.url; return; }
    if (res.ok) return onGuardado();
    setGuardando(false); setMsg(d.error || "No se pudo guardar");
  };

  const tarjetaPlan = (grupo: Item[], vacio: string) => {
    const actual = grupo.find((g) => sel.includes(g.id))?.id ?? null;
    return <div className="se-pl">
      <button type="button" className={actual === null ? "on" : ""} onClick={() => elegirPlan(grupo, null)}><b>{vacio}</b><span>$0</span></button>
      {grupo.map((g) => { const soon = g.comingSoon && !f.itemIds.includes(g.id); return (
        <button type="button" key={g.id} disabled={soon} className={`${actual === g.id ? "on" : ""}${bonos.has(g.id) ? " bo" : ""}`} onClick={() => elegirPlan(grupo, g.id)}>
          <b>{g.name}{f.itemIds.includes(g.id) && <em>Actual</em>}</b>
          {bonos.has(g.id) ? <span className="se-bo"><s>{fmt(g.price)}</s>$0<em><Gift />Bonificado</em></span>
            : <span>{soon ? "Próximamente" : <>{fmt(g.price)}<small> /mes + IVA</small></>}</span>}
        </button>); })}
    </div>;
  };

  return (
    <Capa onFuera={() => { if (!guardando) onClose(); }}>
      <div className="st-sh se" role="dialog" aria-modal="true" aria-label={`Plan de ${f.nombre}`}>
        <div className="se-h"><div><small>Plan de la sucursal</small><h3>{f.nombre}</h3></div><button type="button" className="se-x" aria-label="Cerrar" onClick={onClose}><X /></button></div>
        <div className="se-b">
          {err ? <p className="q-note">No pudimos cargar los planes. Cierra e intenta de nuevo.</p> : !cat ? <div className="se-sk">{[0, 1, 2].map((i) => <div key={i} />)}</div> : <>
            <h4>Punto de venta</h4>
            {/* POS compartido: sus pedidos online llegan al POS de otra sucursal (Sucursales › «Se prepara en»). */}
            {f.posDe && <p className="se-pc">{pos.some((g) => sel.includes(g.id)) ? "Además, sus pedidos online" : "No necesita POS propio: sus pedidos online"} llegan al punto de venta de <b>{f.posDe}</b>.</p>}
            {tarjetaPlan(pos, "Sin POS")}
            {tienda.length > 0 && <><h4>Tienda online</h4>
              {ped && (ped.plan || ped.usados > 0) && (() => {
                const pl = tienda.find((g) => sel.includes(g.id))?.id; const lim = pl ? LIM_TIENDA[pl] ?? null : null;
                const corto = lim != null && Math.max(ped.usados, ped.proyeccion) > lim;
                // Igual que en Mi suscripción de una sucursal (VitrinaPlan): fechas del ciclo y proyección al cierre.
                return <div className={`se-use${corto ? " warn" : ""}`}>
                  <div className="se-uh"><span>Pedidos de la tienda este ciclo</span><b>{ped.usados.toLocaleString("es-CL")}{lim != null && <small> de {lim}</small>}</b></div>
                  {lim != null && <i className="se-ub"><i style={{ width: `${Math.min(100, (ped.usados / lim) * 100)}%` }} /></i>}
                  <p>Del {diaCorto(ped.inicio)} al {diaCorto(ped.fin)} · se reinicia el {diaCorto(ped.fin)}{ped.usados > 0 ? ` · proyección al cierre: ${ped.proyeccion.toLocaleString("es-CL")} pedidos` : ""}.
                    {corto && <b> {ped.usados >= lim! ? "Esta sucursal llegó al límite de este plan." : "Este plan le quedaría corto."}</b>}</p>
                </div>;
              })()}
              {tarjetaPlan(tienda, "Sin tienda")}</>}
            {mods.length > 0 && <><h4>Módulos</h4><div className="se-md">
              {mods.map((m) => { const inc = incluidos.has(m.id); const on = inc || sel.includes(m.id); const soon = !inc && m.comingSoon && !f.itemIds.includes(m.id); return (
                <button type="button" key={m.id} disabled={soon || inc} className={`${on ? "on" : ""}${inc ? " inc" : ""}`} onClick={() => toggle(m.id)} aria-pressed={on}>
                  <span className="se-ic">{iconoMod(m)}</span>
                  <span className="se-mn"><b>{m.name}</b><small>{inc ? <><s>{fmt(m.price)}</s> Incluido en el plan</> : bonos.has(m.id) ? <span className="se-bom"><s>{fmt(m.price)}</s> $0 · Bonificado</span> : soon ? "Próximamente" : <>{fmt(m.price)} /mes + IVA{on && <em className="se-ex">Extra</em>}</>}</small></span>
                  <span className={`st-ck${on ? " on" : ""}`}>{on && <Check />}</span>
                </button>); })}
            </div>
            </>}
          </>}
        </div>
        <div className="se-f">
          <span className="se-tot">{iguales ? <><small>Sin cambios</small><b>{fmt(neto(f.mensual))}<span> /mes + IVA</span></b></> : <><small>Nuevo mensual{f.mensual > 0 ? <> · antes <s>{fmt(neto(f.mensual))}</s></> : null}</small>{mensual == null && errCot === selKey ? <b className="se-noc">No pudimos calcular el precio. Cierra e intenta de nuevo.</b> : <><b>{mensual == null ? "…" : fmt(neto(mensual))}<span> /mes + IVA</span></b>{cotizado?.key === selKey && cotizado.pr ? <small className="se-hoy">Hoy pagas {fmt(neto(cotizado.pr.hoy))} + IVA · solo los {cotizado.pr.quedan === 1 ? "1 día" : `${cotizado.pr.quedan} días`} que quedan de su mes</small> : null}</>}</>}</span>
          {msg && <span className="se-err">{msg}</span>}
          {puedeGuardar && <Btn disabled={guardando} onClick={guardarSinPagar}>{guardando ? "Guardando…" : "Guardar sin pagar"}</Btn>}
          <Btn kind="pri" disabled={guardando || (!iguales && mensual == null)} onClick={listo}>{iguales ? (cambio ? "Quitar del carrito" : "Listo") : (cambio || !agrega) ? "Actualizar carrito" : "Agregar al carrito"}</Btn>
        </div>
      </div>
    </Capa>
  );
}

/**
 * Fondo oscuro + hoja, montado en <body> (fuera del contenedor con scroll del panel): así en el iPhone
 * la cabecera no lo tapa y su contenido se puede deslizar. Mientras está abierto, la página de atrás no se mueve.
 */
function Capa({ onFuera, children }: { onFuera: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, []);
  return createPortal(
    <div className="q st-ov" onMouseDown={(e) => { if (e.target === e.currentTarget) onFuera(); }}><Estilos />{children}</div>,
    document.body,
  );
}

function Estilos() {
  return <style>{`
    .st-lnk{background:none;border:0;padding:0;color:#B45309;font:inherit;font-weight:600;cursor:pointer;text-decoration:underline;text-underline-offset:2px}
    .st-avs{display:flex;align-items:flex-start;gap:10px;padding:12px 14px;border-radius:12px;margin-bottom:14px;font-size:13.5px;background:#ECFDF3;color:#15803D}.st-avs>span{flex:1}.st-avs button{background:none;border:0;cursor:pointer;color:inherit}.st-avs svg{width:16px;height:16px}
    .st-hero{display:flex;flex-wrap:wrap;gap:14px 24px;padding:20px;align-items:center;margin-bottom:16px}
    .st-avs.pend{background:#FFF4D6;color:#A86E00}.st-avs.err{background:#FEF2F2;color:#B91C1C}
    .st-auto{flex-basis:100%;display:flex;align-items:center;flex-wrap:wrap;gap:8px 10px;padding-top:14px;border-top:1px solid #F3F1EC}.st-auto small{color:var(--ink3);font-size:12.5px}
    .st-autob{padding:7px 12px!important;font-size:13px!important}.st-autob svg{width:14px;height:14px}
    .st-hl{flex:1;min-width:0}.st-hl h3{margin:8px 0 4px;font-size:18px;letter-spacing:-.015em}.st-hl p{margin:0;color:var(--ink2);font-size:13.5px;max-width:520px}
    .st-hr{display:flex;flex-direction:column;align-items:flex-end;gap:8px;text-align:right;flex:none}.st-hr>b{font-size:28px;letter-spacing:-.02em;line-height:1;font-variant-numeric:tabular-nums}.st-pr{display:flex;align-items:baseline;gap:8px}.st-pr b{font-size:26px;font-weight:800;letter-spacing:-.02em;line-height:1;font-variant-numeric:tabular-nums}.st-pr .st-was{font-size:13.5px}
    .st-hl h3{margin-top:0!important}.st-hl .q-pill{margin-bottom:6px}
    .st-dm{flex-basis:100%;display:flex;flex-wrap:wrap;align-items:center;gap:8px 14px;padding-top:14px;border-top:1px solid #F3F1EC}
    .st-dm-t{font-size:13.5px;font-weight:600;color:#57534E;line-height:1.5}.st-dm-t svg{display:inline-block;vertical-align:-2px;margin-right:7px;width:15px;height:15px;color:#D97706}.st-dm-t b{color:#15803D}.st-dm-t small{font-weight:500;color:var(--ink3);font-size:12.5px}
    .st-dm-l{display:inline-flex;flex-wrap:wrap;gap:6px;margin-left:auto}.st-dm-l i{font-style:normal;font-size:12px;color:var(--ink3);background:#F7F5F0;border-radius:999px;padding:3px 10px;font-variant-numeric:tabular-nums}.st-dm-l i.on{background:#FEF3D7;color:#92400E;font-weight:700}
    .st-dm-x{flex-basis:100%;font-size:12.5px;color:var(--ink3)}
    @media(max-width:640px){.st-dm-l{margin-left:0}.st-hr{align-items:stretch;text-align:left;width:100%}.st-pr{justify-content:space-between}}.st-hr small{color:var(--ink3);font-size:12.5px}
    .st-btn{padding:11px 20px!important;font-size:14.5px!important}
    .st-seg{display:inline-flex;align-items:center;gap:5px;font-size:12px;color:var(--ink3);margin:0}.st-seg svg{width:13px;height:13px}.st-c{display:flex;justify-content:center;margin-top:10px}
    .st-row{display:grid;grid-template-columns:auto auto minmax(0,1fr) auto;gap:4px 14px;align-items:center;padding:15px 20px;border-top:1px solid #F3F1EC}
    .st-lg{width:36px;height:36px;border-radius:11px;background:#F5F1E8;display:grid;place-items:center;overflow:hidden;font-weight:800;font-size:14px;color:#92400E;flex:none}.st-lg img{width:100%;height:100%;object-fit:cover}
    .st-nm b{display:flex!important;align-items:center;gap:8px;flex-wrap:wrap}.st-nm b .q-pill{font-size:11px;padding:2px 8px}
    .st-hx{position:relative;overflow:hidden;border-radius:22px;padding:24px 24px 20px;margin-bottom:14px;background:radial-gradient(120% 140% at 100% 0%,#FFE9B0 0%,#FFF6DD 42%,#FFFDF7 78%);border:1px solid #F8DE9B}
    .st-hx-top{display:flex;justify-content:space-between;align-items:flex-end;gap:18px;flex-wrap:wrap}.st-hx-l{min-width:0}.st-hx-l .q-pill{margin-bottom:8px}
    .st-hx-eb{display:block;font-size:12px;font-weight:700;letter-spacing:.06em;color:#B45309}
    .st-hx-h{margin:8px 0 0!important;font-size:28px!important;font-weight:800!important;letter-spacing:-.03em;line-height:1.12;color:#292524;max-width:440px}
    .st-hx-ah{display:inline-flex;align-items:center;gap:6px;margin-top:10px;font-size:13.5px;color:#16794C;font-weight:600}.st-hx-ah b{font-weight:800}.st-hx-ah svg{width:15px;height:15px;flex:none}
    .st-hx-tot{display:flex;align-items:baseline;gap:10px;margin:8px 0 2px}.st-hx-tot b{font-size:42px;font-weight:800;letter-spacing:-.03em;line-height:1;color:#292524;font-variant-numeric:tabular-nums}.st-hx-tot s{font-size:16px;color:#A8A29E;font-weight:600}
    .st-hx-av{display:flex;align-items:center;gap:14px;margin-top:14px;flex-wrap:wrap}.st-hx-av small{font-size:13px;color:#57534E}
    .st-hx-lg{display:flex}.st-hx-lg .st-lg{width:34px;height:34px;border-radius:50%;border:2.5px solid #FFF8E6;margin-right:-9px;background:#fff}.st-hx-lg .st-lg.tenue{opacity:.55}
    .st-hx-r{display:flex;flex-direction:column;align-items:flex-end;gap:8px}.st-hx-btn{padding:13px 22px!important;font-size:15px!important;border-radius:14px!important;justify-content:center!important;text-align:center}
    .st-hx-bd{display:inline-flex;align-items:center;gap:6px;background:#fff;border:1px solid #F5D27A;color:#B45309;font-size:12.5px;font-weight:700;padding:5px 11px 5px 9px;border-radius:99px;box-shadow:0 1px 2px rgba(180,83,9,.08)}.st-hx-bd svg{width:15px;height:15px}
    .st-hx-bd2{margin-top:12px}.st-hx-l .st-hx-bd2+.st-hx-av{margin-top:12px}
    .st-hx-bd em{font-style:normal;color:#B45309;font-weight:800;padding-left:7px;margin-left:1px;border-left:1px solid #F5D27A}
    .st-hx-r .st-hx-tot{margin:0}.st-hx-iva{font-size:15px;font-weight:700;color:#78716C}
    .st-hx-tr{margin-top:20px;background:#fff;border:1px solid #F3E3B8;border-radius:16px;padding:14px 16px}
    .st-hx-trh{display:flex;justify-content:space-between;gap:10px;font-size:13px;color:#57534E;margin-bottom:14px}.st-hx-trh b{color:#292524;white-space:nowrap}
    .st-hx-tc{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}
    .st-hx-tc div{position:relative;border:1.5px solid #EEEAE2;border-radius:12px;padding:10px 6px;text-align:center;background:#FCFBF8}
    .st-hx-tc b{display:block;font-size:20px;font-weight:800;color:#A8A29E;letter-spacing:-.02em}.st-hx-tc small{font-size:12px;color:#78716C;white-space:nowrap}
    .st-hx-tc .ok{background:#FFFAEC;border-color:#F8E3AE}.st-hx-tc .ok b{color:#D97706}
    .st-hx-tc .on{background:#fff;border:2px solid #FEAC01;box-shadow:0 0 0 4px rgba(254,172,1,.14)}.st-hx-tc .on b{color:#B45309;font-size:22px}.st-hx-tc .on small{color:#292524;font-weight:700}
    .st-hx-tc .on i{position:absolute;top:-10px;left:50%;transform:translateX(-50%);background:#57534E;color:#fff;font-style:normal;font-size:10px;font-weight:700;letter-spacing:.03em;padding:2px 8px;border-radius:99px;white-space:nowrap}
    @media(max-width:640px){.st-hx{padding:20px 16px 16px}.st-hx-h{font-size:22px!important}.st-hx-ah{font-size:12.5px;align-items:flex-start}.st-hx-tot b{font-size:34px}.st-hx-r{width:100%;align-items:stretch}.st-hx-r .st-seg{justify-content:center}.st-hx-r .st-hx-bd{align-self:flex-start}.st-hx-tc{grid-template-columns:repeat(2,1fr);row-gap:14px}.st-hx-tc b{font-size:18px}.st-hx-trh{font-size:12.5px}}.st-row:first-child{border-top:0}
    .st-ck,.q .st-ck{flex:none;box-sizing:border-box;width:22px;height:22px;border-radius:7px;border:2px solid #A8A29E!important;background:#fff!important;box-shadow:none!important;display:grid;place-items:center;padding:0;cursor:pointer;color:#fff;transition:border-color .12s,background .12s}.st-ck:hover:not(:disabled){border-color:#FEAC01!important}.st-ck.on,.q .st-ck.on{background:#FEAC01!important;border-color:#FEAC01!important}.st-ck svg{width:14px;height:14px;stroke-width:3}.st-ck:disabled,.q .st-ck:disabled{cursor:default;background:#F5F4F1!important;border-color:#D6D3CD!important}
    .st-nm b{display:block;font-size:14.5px}.st-nm small{display:block;color:var(--ink3);font-size:12.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.st-nm small.st-pc{color:#B45309;font-weight:600}
    .st-mo{font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap;text-align:right;min-width:96px}.st-mo small{display:block;font-weight:500;color:var(--ink3);font-size:12px}
    .st-row.off .st-nm,.st-row.off .st-mo,.st-row.off .st-lg{opacity:.55}
    .st-ft{grid-column:3/-1;font-size:12.5px;color:var(--ink3)}
    .st-mo s{display:block;font-weight:500;color:var(--ink3);font-size:12px}
    .st-cb{grid-column:3/-1;display:flex;align-items:center;flex-wrap:wrap;gap:6px 10px;font-size:12.5px;color:#92400E;background:#FFF8E6;border-radius:9px;padding:6px 10px}.st-cb svg{width:14px;height:14px}
    .st-ft{display:flex;flex-wrap:wrap;align-items:center;gap:6px 14px}
    .q .st-ed{border:1px solid #E7E5E0;background:#fff;border-radius:9px;padding:6px 11px;font:inherit;font-size:12.5px;font-weight:700;color:#44403C;cursor:pointer}.q .st-ed:hover{border-color:#FEAC01}
    .st-ir{color:var(--ink3)!important;font-weight:500!important}
    .st-cart{position:sticky;bottom:-32px;z-index:20;margin:16px 0 -32px;display:flex;align-items:center;gap:14px;padding:10px 12px 10px 14px;border-radius:18px;background:#fff;box-shadow:0 0 0 1px #FBD786,0 14px 34px -14px rgba(120,80,0,.4)}
    .st-ci{position:relative;width:44px;height:44px;border-radius:12px;background:#FFF4D6;color:#B45309;display:grid;place-items:center;flex:none}.st-ci svg{width:21px;height:21px}
    .st-ci i{position:absolute;top:-6px;right:-6px;min-width:20px;height:20px;padding:0 5px;border-radius:999px;background:#FEAC01;color:#fff;font-size:11.5px;font-weight:700;line-height:20px;font-style:normal;text-align:center;box-shadow:0 0 0 2px #fff}
    .st-ct{flex:1;min-width:0;line-height:1.25}.st-ct b{display:block;font-size:17px;font-variant-numeric:tabular-nums;white-space:nowrap}.st-ct b span{font-size:12.5px;font-weight:500;color:var(--ink3)}.q .st-ct .q-lnkb{font-size:12.5px;font-weight:600;color:#B45309;text-align:left;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%;display:block}
    .st-sh.se{width:min(760px,100%);max-height:min(92vh,92dvh);padding:0;display:flex;flex-direction:column;overflow:hidden}
    .se-pc{margin:0 0 10px;padding:9px 12px;border-radius:10px;background:#FFF6DF;border:1px solid #F7DD9A;color:#57534E;font-size:13px;line-height:1.45}.se-pc b{color:#A86E00}
    .se-h{display:flex;justify-content:space-between;gap:12px;padding:18px 20px 10px}.se-h small{color:var(--ink3);font-size:12px}.se-h h3{margin:2px 0 0}
    .q .se-x{background:none;border:0;cursor:pointer;color:var(--ink3);padding:4px}.se-x svg{width:20px;height:20px}
    .se-sk{display:grid;gap:10px;padding-top:16px}.se-sk div{height:74px;border-radius:14px;background:linear-gradient(90deg,#F5F3EF 25%,#FAF9F7 50%,#F5F3EF 75%);background-size:200% 100%;animation:sesk 1.2s linear infinite}@keyframes sesk{to{background-position:-200% 0}}
    .se-use{margin:0 0 12px;padding:12px 16px;border-radius:14px;background:#fff;box-shadow:0 0 0 1px var(--line)}
    .se-uh{display:flex;justify-content:space-between;align-items:baseline;gap:10px;font-size:13.5px;color:var(--ink2)}.se-uh b{font-size:20px;font-weight:800;color:#57534E;font-variant-numeric:tabular-nums}.se-uh small{font-size:13px;font-weight:600;color:var(--ink3)}
    .se-ub{display:block;height:6px;margin-top:8px;border-radius:6px;background:#EEEBE5;overflow:hidden}.se-ub i{display:block;height:100%;background:#FEAC01;border-radius:6px}
    .se-use p{margin:7px 0 0;font-size:12.5px;color:var(--ink3);line-height:1.45}
    .se-use.warn{box-shadow:0 0 0 1px #FBD5B5;background:#FFF7F0}.se-use.warn .se-ub i{background:#EA580C}.se-use.warn p b{color:#C2410C}
    .se-b{padding:0 20px 16px;overflow-y:auto;flex:1;min-height:0;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;touch-action:pan-y}.se-b h4{margin:16px 0 8px;font-size:11.5px;letter-spacing:.08em;text-transform:uppercase;color:var(--ink3);font-weight:600}
    .q .se-pl button.bo{background:linear-gradient(180deg,#FAF7FF,#fff);border-color:#E2D5F8}.q .se-pl button.bo.on{border-color:#FEAC01}
    .se-pl .se-bo{display:flex!important;align-items:baseline;flex-wrap:wrap;gap:4px 6px;color:#6B3FB8}.se-pl .se-bo s{font-weight:500;color:#A8A29E;font-size:12px}
    .se-pl .se-bo em{display:inline-flex;align-items:center;gap:3px;color:#6B3FB8!important;background:#F2ECFC!important}.se-pl .se-bo em svg{width:11px;height:11px}
    .se-bom{color:#6B3FB8;font-weight:700}.se-bom s{font-weight:500;color:#A8A29E;margin-right:2px}
    .se-pl{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px}
    .q .se-pl button,.q .se-md button{border:1.5px solid #E7E5E0;background:#fff;border-radius:12px;padding:10px 12px;text-align:left;font:inherit;cursor:pointer;color:inherit}
    .se-pl button b{display:flex;align-items:center;gap:6px;font-size:13.5px}.se-pl button em{font-style:normal;font-size:10.5px;font-weight:700;color:#15803D;background:#ECFDF3;border-radius:6px;padding:1px 6px}
    .se-pl button span{display:block;margin-top:3px;font-size:13px;font-weight:700}.se-pl button small{font-weight:500;color:var(--ink3);font-size:11.5px}
    .q .se-pl button.on,.q .se-md button.on{border-color:#FEAC01;background:#FFFBF0}
    .q .se-pl button:disabled,.q .se-md button:disabled{opacity:.5;cursor:default}
    .q .se-md button.inc:disabled{opacity:1}.se-md button.inc small s{color:#A8A29E;margin-right:4px}.se-md button.inc .st-ck{cursor:default}
    .se-ah{display:flex;align-items:center;gap:7px;margin:12px 0 0;padding:9px 12px;border-radius:10px;background:#ECFDF3;color:#15803D;font-size:13px;font-weight:500}.se-ah svg{width:15px;height:15px;flex:none}.se-ah b{font-weight:800}
    /* Extra (lo pide aparte) vs incluido en el plan (dueño, dic 2026): el incluido va crema y con check suave;
       el extra, blanco con borde ámbar, check lleno y la etiqueta «Extra». */
    .q .se-md button.on.inc{background:#FFFBF0;border-color:#F6E2AE}.se-md button.inc .st-ck.on{background:#FCE9BC!important;border-color:#FCE9BC!important;color:#B45309}
    .q .se-md button.on:not(.inc){background:#fff;border-color:#FEAC01;box-shadow:0 0 0 3px rgba(254,172,1,.12)}
    .se-ex{display:inline-block;margin-left:6px;font-style:normal;font-size:10.5px;font-weight:700;letter-spacing:.02em;color:#B45309;border:1px solid #F5C451;border-radius:99px;padding:0 6px;line-height:15px;vertical-align:1px}
    .se-noc{font-size:13px!important;font-weight:600!important;color:#B42318!important;letter-spacing:0!important}
    .se-md{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:8px}
    .q .se-md button{display:flex;align-items:center;gap:10px}
    .se-ic{width:32px;height:32px;border-radius:9px;background:#F5F4F1;color:#78716C;display:grid;place-items:center;flex:none}.se-ic svg{width:16px;height:16px}
    .se-md button.on .se-ic{background:#FFF4D6;color:#B45309}
    .se-mn{flex:1;min-width:0}.se-mn b{display:block;font-size:13.5px}.se-mn small{color:var(--ink3);font-size:12px}
    .se-md .st-ck{flex:none;cursor:pointer}
    .se-f{display:flex;align-items:center;flex-wrap:wrap;gap:8px;padding:14px 20px;border-top:1px solid #EDEBE6;background:#FAF9F7}
    .se-tot{margin-right:auto}.se-tot small{display:block;color:var(--ink3);font-size:12px}.se-tot b{font-size:20px;font-variant-numeric:tabular-nums}.se-tot b span{font-size:12.5px;font-weight:500;color:var(--ink3)}.se-tot .se-hoy{margin-top:3px;color:var(--a-ink,#A86E00);font-weight:600}
    .se-err{width:100%;color:#B91C1C;font-size:12.5px;font-weight:600}
    .q.st-ov{position:fixed;inset:0;z-index:2000;overscroll-behavior:contain;background:rgba(41,37,36,.42);display:grid;place-items:center;padding:16px}
    .st-sh{width:min(460px,100%);max-height:92vh;overflow:auto;background:#fff;border-radius:20px;padding:22px;box-shadow:0 30px 80px rgba(41,37,36,.28)}
    .st-pm-hd{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:14px}.st-pm-hd h3{margin:0!important;font-weight:700}.st-pm-hd .st-hx-lg{flex:none}.st-pm-hd .st-hx-lg .st-lg{border-color:#fff;background:#FFF3D6;color:#B45309;display:grid;place-items:center;font-weight:800;font-size:13px;overflow:hidden}
    .st-pm-cd{position:relative;overflow:hidden;border-radius:18px;padding:16px 18px;margin-bottom:12px;background:radial-gradient(120% 140% at 100% 0%,#FFE9B0 0%,#FFF6DD 50%,#FFFBF0 100%);border:1px solid #F8DE9B;color:#292524}
    .st-pm-cd:after{content:"";position:absolute;right:-34px;top:-34px;width:130px;height:130px;border-radius:50%;background:rgba(254,172,1,.08)}
    .st-pm-cd small{display:block;font-size:12.5px;font-weight:700;color:#B45309}.st-pm-cd b{display:block;font-size:36px;font-weight:800;letter-spacing:-.03em;line-height:1.1;margin:2px 0 8px;font-variant-numeric:tabular-nums}
    .st-pm-cd span{display:inline-flex;align-items:center;gap:5px;font-size:12.5px;font-weight:700;color:#B45309;background:#fff;border:1px solid #F5D27A;padding:3px 10px;border-radius:99px}.st-pm-cd span svg{width:14px;height:14px}
    .st-pm-ls{margin-bottom:14px}.st-pm-ls>div{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:10px 0;border-bottom:1px solid #F5F5F4}
    .st-pm-ls b{display:block;font-size:14px;font-weight:600}.st-pm-ls small{display:inline-block;margin-top:4px;font-size:11.5px;font-weight:700;padding:2px 8px;border-radius:99px;background:#F5F5F4;color:#57534E}
    .st-pm-ls .st-pm-ok{background:#DCFCE7;color:#15803D}.st-pm-ls .st-pm-no{background:#FEE2E2;color:#B91C1C}.st-pm-ls em{font-style:normal;font-weight:700;font-size:14px;font-variant-numeric:tabular-nums;white-space:nowrap}
    .st-pm-iva{margin:-4px 0 14px;font-size:13.5px;color:#57534E}.st-pm-iva div{display:flex;justify-content:space-between;padding:3px 0}.st-pm-iva b{font-weight:600;font-variant-numeric:tabular-nums}.st-pm-iva .t{color:#292524;font-weight:700;border-top:1px dashed #E7E5E4;margin-top:4px;padding-top:8px}.st-pm-iva .t b{font-weight:800}
    .st-pm .st-btn{color:#fff!important;box-shadow:0 6px 16px rgba(254,172,1,.32);padding:14px!important;font-size:15px!important;border-radius:14px!important;justify-content:center!important}
    .st-sh h3{margin:0 0 2px;font-size:19px;letter-spacing:-.015em}.st-sub{margin:0 0 12px;color:var(--ink3);font-size:13.5px}
    .st-ls{border-top:1px dashed var(--line);padding:8px 0}.st-ls>div{display:flex;justify-content:space-between;gap:12px;padding:6px 0;font-size:14px}.st-ls small{display:block;color:var(--ink3);font-size:12px}.st-ls b{font-variant-numeric:tabular-nums;white-space:nowrap;font-weight:600}
    .st-was{color:var(--ink3);font-size:14px;margin-bottom:-6px}
    .st-tr{background:#fff;border-radius:18px;box-shadow:0 0 0 1px var(--line);padding:18px 20px 16px;margin-bottom:14px}
    .st-tr-h{display:flex;align-items:center;gap:12px;margin-bottom:16px}
    .st-tr-i{flex:none;width:38px;height:38px;border-radius:12px;display:grid;place-items:center;background:#FFF4D6;color:#A86E00}.st-tr-i svg{width:19px;height:19px}
    .st-tr-t{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}.st-tr-t b{font-size:15px;color:#57534E}.st-tr-t span{font-size:13px;color:var(--ink3);line-height:1.35}
    .st-tr-st{flex:none;font-style:normal;font-size:12.5px;font-weight:700;padding:6px 11px;border-radius:999px;background:#ECFDF3;color:#15803D;box-shadow:0 0 0 1px #BBF7D0}.st-tr-st.n{background:#F5F3EF;color:var(--ink3);box-shadow:none}
    .st-tr-l{padding-top:34px;display:grid;grid-template-columns:repeat(var(--n,4),1fr);gap:10px;align-items:end}
    .st-tr-c{display:flex;flex-direction:column;align-items:stretch;gap:8px;min-width:0}
    .st-tr-c>span{font-size:12.5px;color:var(--ink3);text-align:center;font-weight:600}
    .st-tr-b{border-radius:12px 12px 6px 6px;background:#F5F3EF;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;transition:height .3s,background .2s}
    .st-tr-b b{font-size:17px;font-weight:800;color:#A8A29E;font-variant-numeric:tabular-nums;letter-spacing:-.3px}
    .st-tr-b small{font-size:10.5px;font-weight:700;text-transform:uppercase;letter-spacing:.4px;color:#fff;opacity:.95}
    .st-tr-c.ok .st-tr-b{background:#FFF1C7}.st-tr-c.ok .st-tr-b b{color:#A86E00}
    .st-tr-c.on .st-tr-b{background:linear-gradient(180deg,#FEBE2E,#FEAC01);box-shadow:0 8px 18px -8px rgba(254,172,1,.7)}.st-tr-c.on .st-tr-b b{color:#fff;font-size:19px}
    .st-tr-c.on>span{color:#57534E;font-weight:700}
    .st-tr-b{position:relative}
    .st-tr-pin{position:absolute;bottom:calc(100% + 9px);left:50%;transform:translateX(-50%);font-style:normal;white-space:nowrap;font-size:11.5px;font-weight:700;color:#fff;background:#57534E;padding:4px 10px;border-radius:999px;box-shadow:0 4px 10px -4px rgba(87,83,78,.5);animation:st-pin 1.8s ease-in-out infinite}
    .st-tr-pin::after{content:"";position:absolute;top:100%;left:50%;transform:translateX(-50%);border:5px solid transparent;border-top-color:#57534E}
    @keyframes st-pin{0%,100%{transform:translate(-50%,0)}50%{transform:translate(-50%,-3px)}}
    @media(prefers-reduced-motion:reduce){.st-tr-pin{animation:none}}
    .st-tr-c.z.on .st-tr-b{background:#E7E5E4;box-shadow:none}.st-tr-c.z.on .st-tr-b b{color:#57534E}.st-tr-c.z.on .st-tr-b small{color:#78716C}
    .st-tr-x{margin:12px 0 0;padding:10px 13px;border-radius:12px;background:#FFFAEB;box-shadow:0 0 0 1px #F5E6C4;font-size:13px;line-height:1.45;color:var(--ink2)}.st-tr-x b{color:#A86E00}
    .st-st,.st-dc{display:flex;justify-content:space-between;gap:12px;font-size:14px;padding:4px 0}.st-st{border-top:1px dashed var(--line);padding-top:10px;font-weight:600}.st-dc{color:#15803D;font-weight:600}.st-st b,.st-dc b{font-variant-numeric:tabular-nums;white-space:nowrap}
    @media(max-width:560px){.st-tr-h{flex-wrap:wrap;align-items:flex-start}.st-tr-t{flex:1 1 calc(100% - 50px)}.st-tr-st{margin-left:50px}.st-tr-l{gap:6px}.st-tr-b b{font-size:15px}.st-tr-c.on .st-tr-b b{font-size:16px}.st-tr-b small{font-size:9px}.st-tr-c>span{font-size:11px}}
    .st-tt{display:flex;justify-content:space-between;border-top:1px solid var(--line);padding-top:12px;font-size:17px;font-weight:700}.st-tt b{font-size:22px;font-variant-numeric:tabular-nums}
    .st-full{width:100%;justify-content:center;margin-top:8px}
    @media(max-width:900px){.st-cart{bottom:calc(10px + env(safe-area-inset-bottom,0px));margin:14px 0 0}}
    @media(max-width:640px){.st-hero{flex-direction:column;align-items:stretch;padding:18px}.st-hr{align-items:stretch;text-align:left}.st-hr>b{font-size:26px}
      .st-row{grid-template-columns:auto auto minmax(0,1fr) auto;padding:13px 14px;gap:4px 10px}.st-row .st-lg{width:30px;height:30px}.st-ft{grid-column:3/-1}
      .q.st-ov{align-items:end;padding:0;bottom:auto;height:100vh;height:100dvh}.st-sh{border-radius:20px 20px 0 0}
      .st-sh{max-height:calc(100vh - 64px);max-height:calc(100dvh - 64px);padding-bottom:calc(22px + env(safe-area-inset-bottom,0px))}.st-sh.se{padding-bottom:0}.se-f{padding-bottom:calc(16px + env(safe-area-inset-bottom,0px))}.se-md{grid-template-columns:1fr}.se-pl{grid-template-columns:1fr 1fr}.se-f .q-btn,.se-f button{flex:1;justify-content:center}.se-tot{flex-basis:100%}
      .st-cart{gap:12px;padding:9px 9px 9px 12px;border-radius:16px}}
  `}</style>;
}
