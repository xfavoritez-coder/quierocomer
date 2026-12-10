"use client";
// Configuración › Métodos de pago v2 (004): una sola lista para todos los canales. Sin migración: hoy hay 3 listas
// y esta pantalla las edita juntas, cada una con su API de siempre:
// - Punto de venta: centroPedidosConfig.paymentMethods [{ key, label, emitsFiscal }] vía /api/panel/ecommerce/pos-orders/settings.
//   Esa lista también decide si un pago emite boleta (lib/sharkpos/emit-sale.ts), incluso los pagos de la web.
// - Tienda online: ecommerceStoreConfig.paymentMethods (webpay, flow, mercadopago, tuu, efectivo, transferencia, tarjeta)
//   vía /api/panel/ecommerce/settings (se manda la config completa, como hace la pantalla de la tienda).
// - Pedidos WhatsApp: Restaurant.orderingPaymentMethods ("efectivo,transferencia,tarjeta") vía /api/admin/locales/[id].

import { useCallback, useEffect, useState } from "react";
import { TIPOS_CUENTA, type DatosTransferencia } from "@/lib/ecommerce/transferencia";
import { useSessionContext } from "@/lib/admin/SessionContext";
import { Btn, Field, Panel, Toast, V2Styles } from "@/components/v2/ui";

import CargaQC from "@/components/v2/CargaQC";
type PM = { key: string; label: string; emitsFiscal: boolean };
type Fila = { id: string; nombre: string; ayuda: string; pos: string[]; tienda?: string; wa?: string; propio?: boolean };
type Borrador = { id: string; nombre: string; pos: boolean; tienda: boolean; wa: boolean; boleta: boolean };

const POS_DEF: PM[] = [
  { key: "efectivo", label: "Efectivo", emitsFiscal: true }, { key: "debito", label: "Débito", emitsFiscal: true },
  { key: "credito", label: "Crédito", emitsFiscal: true }, { key: "transferencia", label: "Transferencia", emitsFiscal: true },
  { key: "webpay", label: "Webpay", emitsFiscal: true },
];
const FIJAS: Fila[] = [
  { id: "efectivo", nombre: "Efectivo", ayuda: "Pago al recibir o en la caja", pos: ["efectivo"], tienda: "efectivo", wa: "efectivo" },
  { id: "tarjeta", nombre: "Débito y crédito", ayuda: "Con máquina en el local o al entregar", pos: ["debito", "credito", "tarjeta"], tienda: "tarjeta", wa: "tarjeta" },
  { id: "transferencia", nombre: "Transferencia", ayuda: "El cliente transfiere y muestra el comprobante", pos: ["transferencia"], tienda: "transferencia", wa: "transferencia" },
  { id: "webpay", nombre: "Webpay", ayuda: "Pago online con tarjeta", pos: ["webpay"], tienda: "webpay" },
  { id: "flow", nombre: "Flow", ayuda: "Pago online", pos: ["flow"], tienda: "flow" },
  { id: "mercadopago", nombre: "Mercado Pago", ayuda: "Pago online", pos: ["mercadopago", "mercado_pago"], tienda: "mercadopago" },
  { id: "tuu", nombre: "TUU", ayuda: "Pago online", pos: ["tuu"], tienda: "tuu" },
];
const FIJAS_KEYS = new Set(FIJAS.flatMap((f) => f.pos));
const slug = (s: string) => s.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40);

function leerUrl() {
  if (typeof window === "undefined") return null;
  return new URLSearchParams(window.location.search).get("metodo");
}

export default function MetodosPago() {
  const session = useSessionContext();
  const rid = session?.selectedRestaurantId || null;
  const rest = session?.restaurants.find((r) => r.id === rid);
  const tiendaActiva = !!rest?.ecommerceEnabled;

  const [cargado, setCargado] = useState(false);
  const [pos, setPos] = useState<PM[]>([]);
  const [boletas, setBoletas] = useState(false);
  const [tiendaCfg, setTiendaCfg] = useState<Record<string, unknown> | null>(null);
  const [tiendaPosibles, setTiendaPosibles] = useState<string[]>([]);
  const [tienda, setTienda] = useState<string[]>([]);
  const [waActivo, setWaActivo] = useState(false);
  const [wa, setWa] = useState<string[]>([]);
  const [metodo, setMetodo] = useState<string | null>(leerUrl);
  const [bor, setBor] = useState<Borrador | null>(null);
  const [confirmar, setConfirmar] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  // Pagos online (dueño, dic 2026): conectados o no (Integraciones) y si ya pidió conectarlos (/api/panel/pasarelas).
  const [conectadas, setConectadas] = useState<Record<string, boolean>>({});
  const [solicitadas, setSolicitadas] = useState<Record<string, string>>({});
  const [sol, setSol] = useState<{ nota: string; telefono: string }>({ nota: "", telefono: "" });
  const [enviando, setEnviando] = useState(false);
  // Datos bancarios para la transferencia en la tienda online (se muestran al cliente con botones para copiar).
  const VACIO: DatosTransferencia = { titular: "", rut: "", banco: "", tipoCuenta: "Cuenta corriente", numero: "", email: "" };
  const [banco, setBanco] = useState<DatosTransferencia>(VACIO);
  const [bancoIni, setBancoIni] = useState<string>("");
  const avisar = (t: string) => { setToast(t); setTimeout(() => setToast(null), 2600); };

  const irA = useCallback((v: string | null) => {
    const p = new URLSearchParams(window.location.search);
    if (v) p.set("metodo", v); else p.delete("metodo");
    const q = p.toString();
    window.history.pushState(null, "", `${window.location.pathname}${q ? `?${q}` : ""}`);
    setMetodo(v);
  }, []);
  useEffect(() => { const f = () => setMetodo(leerUrl()); window.addEventListener("popstate", f); return () => window.removeEventListener("popstate", f); }, []);

  useEffect(() => {
    if (!rid) return;
    setCargado(false);
    Promise.all([
      fetch(`/api/panel/ecommerce/pos-orders/settings?restaurantId=${rid}`).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      tiendaActiva ? fetch(`/api/panel/ecommerce/settings?restaurantId=${rid}`).then((r) => (r.ok ? r.json() : null)).catch(() => null) : Promise.resolve(null),
      fetch(`/api/admin/locales/${rid}`).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetch(`/api/panel/integraciones?restaurantId=${rid}`).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetch(`/api/panel/pasarelas?restaurantId=${rid}`).then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ]).then(([p, t, l, ig, ps]) => {
      const integ = (ig?.integraciones || {}) as Record<string, boolean>;
      setConectadas({ webpay: !!integ.webpay, flow: !!integ.flow, mercadopago: !!integ.mercadopago });
      setSolicitadas((ps?.solicitadas || {}) as Record<string, string>);
      const lista = Array.isArray(p?.config?.paymentMethods) && p.config.paymentMethods.length ? (p.config.paymentMethods as PM[]) : POS_DEF;
      setPos(lista.map((m) => ({ key: m.key, label: m.label || m.key, emitsFiscal: m.emitsFiscal !== false })));
      setBoletas(!!p?.sharkposEnabled);
      if (t?.config) { setTiendaCfg(t.config); setTienda(Array.isArray(t.config.paymentMethods) ? t.config.paymentMethods : []); setTiendaPosibles(Array.isArray(t.allMethods) ? t.allMethods : []); }
      setWaActivo(!!l?.orderingEnabled);
      setWa(String(l?.orderingPaymentMethods ?? "efectivo,transferencia,tarjeta").split(",").map((s) => s.trim()).filter(Boolean));
      setCargado(true);
    });
  }, [rid, tiendaActiva]);

  // Filas: las fijas que se pueden usar en algún canal + los métodos propios de la caja.
  const filas: Fila[] = [
    ...FIJAS.filter((f) => f.id !== "tuu" || tiendaPosibles.includes("tuu") || pos.some((m) => m.key === "tuu") || tienda.includes("tuu")),
    ...pos.filter((m) => !FIJAS_KEYS.has(m.key)).map((m) => ({ id: m.key, nombre: m.label, ayuda: "Método propio", pos: [m.key], propio: true })),
  ];
  const enPos = (f: Fila) => pos.some((m) => f.pos.includes(m.key));
  const enTienda = (f: Fila) => !!f.tienda && tienda.includes(f.tienda);
  const enWa = (f: Fila) => !!f.wa && wa.includes(f.wa);
  const boletaDe = (f: Fila) => { const m = pos.find((x) => f.pos.includes(x.key)); return m ? m.emitsFiscal : true; };
  const puedeTienda = (f: Fila) => tiendaActiva && !!f.tienda && (tiendaPosibles.includes(f.tienda) || tienda.includes(f.tienda));
  const puedeWa = (f: Fila) => (waActivo || wa.length > 0) && !!f.wa;

  // Webpay, Mercado Pago y Flow sin conectar: no se activan aquí, se piden (llega un correo a QuieroComer).
  const ONLINE = ["webpay", "mercadopago", "flow"];
  const porConectar = (f: Fila) => ONLINE.includes(f.id) && !conectadas[f.id] && !enTienda(f) && !enPos(f);
  async function solicitar(id: string) {
    if (!rid) return;
    setEnviando(true); setError(null);
    const r = await fetch("/api/panel/pasarelas", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: rid, pasarela: id, ...sol }) }).then((x) => x.json().then((j) => ({ ok: x.ok, j }))).catch(() => null);
    setEnviando(false);
    if (!r?.ok) return setError("No se pudo enviar. Intenta de nuevo.");
    setSolicitadas((x) => ({ ...x, [id]: r.j.at }));
    avisar("Solicitud enviada. Te contactamos pronto.");
    irA(null);
  }

  function canalesTxt(f: Fila) {
    if (porConectar(f)) return solicitadas[f.id] ? `Solicitado el ${new Date(solicitadas[f.id]).toLocaleDateString("es-CL", { day: "numeric", month: "short" })} · te contactamos` : "Sin conectar";
    const c = [enPos(f) && "POS", enTienda(f) && "Tienda", enWa(f) && "WhatsApp"].filter(Boolean) as string[];
    if (!c.length) return "Desactivado";
    return c.join(" · ") + (boletas && enPos(f) && boletaDe(f) ? " · emite boleta" : "");
  }

  useEffect(() => {
    if (!rid || !tiendaActiva || metodo !== "transferencia") return;
    let vivo = true;
    fetch(`/api/panel/ecommerce/transferencia?restaurantId=${rid}`).then((r) => (r.ok ? r.json() : null)).catch(() => null).then((j) => {
      if (!vivo || !j?.datos) return;
      const d = { ...j.datos, tipoCuenta: j.datos.tipoCuenta || "Cuenta corriente" } as DatosTransferencia;
      setBanco(d); setBancoIni(JSON.stringify(d));
    });
    return () => { vivo = false; };
  }, [rid, tiendaActiva, metodo]);

  useEffect(() => {
    setConfirmar(false); setError(null); setSol({ nota: "", telefono: "" });
    if (!metodo || !cargado) { setBor(null); return; }
    if (metodo === "nuevo") { setBor({ id: "", nombre: "", pos: true, tienda: false, wa: false, boleta: true }); return; }
    const f = filas.find((x) => x.id === metodo);
    setBor(f ? { id: f.id, nombre: f.nombre, pos: enPos(f), tienda: enTienda(f), wa: enWa(f), boleta: boletaDe(f) } : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [metodo, cargado]);
  const fila = bor && bor.id ? filas.find((x) => x.id === bor.id) : null;

  async function guardar(borrar = false) {
    if (!rid || !bor) return;
    setError(null);
    const nuevo = !bor.id;
    const f: Fila = fila || { id: slug(bor.nombre), nombre: bor.nombre.trim(), ayuda: "", pos: [slug(bor.nombre)], propio: true };
    if (nuevo) {
      if (!bor.nombre.trim()) return setError("Ponle un nombre al método.");
      if (!f.id || pos.some((m) => m.key === f.id) || FIJAS_KEYS.has(f.id)) return setError("Ya existe un método con ese nombre.");
    }
    // Punto de venta
    let p2 = pos.map((m) => ({ ...m }));
    const posOn = borrar ? false : bor.pos;
    if (posOn) {
      const keys = f.id === "tarjeta" ? ["debito", "credito"] : f.id === "mercadopago" ? ["mercadopago"] : f.pos.slice(0, 1);
      for (const k of keys) if (!p2.some((m) => m.key === k)) p2.push({ key: k, label: k === "debito" ? "Débito" : k === "credito" ? "Crédito" : f.propio ? bor.nombre.trim() || f.nombre : f.nombre, emitsFiscal: bor.boleta });
      p2 = p2.map((m) => (f.pos.includes(m.key) ? { ...m, emitsFiscal: bor.boleta, ...(f.propio && bor.nombre.trim() ? { label: bor.nombre.trim().slice(0, 40) } : {}) } : m));
    } else p2 = p2.filter((m) => !f.pos.includes(m.key));
    if (!p2.length) return setError("La caja necesita al menos un método de pago.");
    // Tienda y WhatsApp
    const t2 = f.tienda ? (bor.tienda && !borrar ? [...new Set([...tienda, f.tienda])] : tienda.filter((x) => x !== f.tienda)) : tienda;
    const w2 = f.wa ? (bor.wa && !borrar ? [...new Set([...wa, f.wa])] : wa.filter((x) => x !== f.wa)) : wa;
    if (tiendaActiva && tiendaCfg && !t2.length) return setError("La tienda online necesita al menos un método de pago.");
    if (waActivo && !w2.length) return setError("Pedidos Wsp necesita al menos un método de pago.");

    setGuardando(true);
    const cambiosPos = JSON.stringify(p2) !== JSON.stringify(pos);
    const cambiosT = JSON.stringify(t2) !== JSON.stringify(tienda);
    const cambiosW = JSON.stringify(w2) !== JSON.stringify(wa);
    const reqs: Promise<Response | null>[] = [];
    if (cambiosPos) reqs.push(fetch("/api/panel/ecommerce/pos-orders/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: rid, config: { paymentMethods: p2 } }) }).catch(() => null));
    if (cambiosT && tiendaCfg) reqs.push(fetch("/api/panel/ecommerce/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: rid, config: { ...tiendaCfg, paymentMethods: t2 } }) }).catch(() => null));
    if (cambiosW) reqs.push(fetch(`/api/admin/locales/${rid}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ orderingPaymentMethods: w2.join(",") }) }).catch(() => null));
    const res = await Promise.all(reqs);
    // Datos bancarios: después del resto, para no pisarse con el guardado de la configuración de la tienda.
    const cambiosBanco = f.id === "transferencia" && tiendaActiva && !borrar && JSON.stringify(banco) !== bancoIni;
    if (cambiosBanco) {
      if ((banco.titular || banco.banco || banco.numero) && !(banco.titular.trim() && banco.banco.trim() && banco.numero.trim())) { setGuardando(false); return setError("Para mostrar tus datos completa titular, banco y número de cuenta."); }
      res.push(await fetch("/api/panel/ecommerce/transferencia", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: rid, datos: banco }) }).catch(() => null));
    }
    setGuardando(false);
    if (res.some((r) => !r?.ok)) return setError("No se pudo guardar. Revisa tu conexión e intenta de nuevo.");
    setPos(p2); setTienda(t2); setWa(w2);
    if (cambiosBanco) setBancoIni(JSON.stringify(banco));
    if (cambiosT && tiendaCfg) setTiendaCfg({ ...tiendaCfg, paymentMethods: t2 });
    avisar(borrar ? `${f.nombre} eliminado` : nuevo ? `${bor.nombre.trim()} agregado` : "Cambios guardados");
    irA(null);
  }

  const sw = (on: boolean, fn: () => void, label: string) => <button type="button" role="switch" aria-checked={on} aria-label={label} className={`q-swb${on ? " on" : ""}`} onClick={fn} />;

  return (
    <div className="q">
      <V2Styles />
      <style>{`
.mp2-b{max-width:760px}
.mp2-bk{display:grid;grid-template-columns:1fr 1fr;gap:12px}
@media(max-width:560px){.mp2-bk{grid-template-columns:1fr}}
.q button.mp2-r{display:flex;width:100%;text-align:left;align-items:center;gap:14px;padding:13px 18px;border:0;border-top:1px solid #F3F1EC;background:#fff;cursor:pointer;font:inherit;color:var(--ink)}
.q button.mp2-r:hover{background:#FAF9F7}.mp2-b .q-eb+button.mp2-r{border-top:0}
.mp2-r>div{flex:1;min-width:0}.mp2-r b{display:block;font-weight:600;font-size:14px}.mp2-r small{display:block;color:var(--ink3);font-size:12.5px;margin-top:2px}
.mp2-r.is-off b{color:var(--ink3)}
.mp2-add{padding:12px 18px 16px}
.mp2-pie{color:var(--ink3);font-size:12.5px;margin:4px 2px 40px;max-width:760px;line-height:1.5}
.mp2-c{display:flex;align-items:center;gap:14px;padding:12px 0;border-top:1px solid #F3F1EC}.mp2-c:first-of-type{border-top:0}
.mp2-c>div{flex:1;min-width:0}.mp2-c b{display:block;font-weight:600;font-size:14px}.mp2-c small{display:block;color:var(--ink3);font-size:12.5px;line-height:1.45;margin-top:2px}
.mp2-h{font:600 11px var(--mono);letter-spacing:.08em;text-transform:uppercase;color:var(--mute);margin:18px 0 2px}
.mp2-h:first-child{margin-top:4px}
.q .mp2-p input[type=text]{width:100%;border:1px solid var(--pline);border-radius:10px;padding:9px 12px;font:inherit;font-size:14px;background:#fff;color:var(--ink);box-sizing:border-box}
.mp2-sol{flex:none;font-size:12.5px;font-weight:700;color:#fff;background:#FEAC01;border-radius:999px;padding:6px 12px;white-space:nowrap}
.mp2-ok{flex:none;font-size:12px;font-weight:700;color:#15803D;background:#ECFDF3;border-radius:999px;padding:5px 10px;white-space:nowrap}
.mp2-pi{background:#FFF6DF;border:1px solid #F7DD9A;border-radius:12px;padding:12px 14px;font-size:13.5px;line-height:1.5;color:#57534E;margin-bottom:14px}
.mp2-pi b{color:#A86E00}
.q .mp2-p textarea{width:100%;border:1px solid var(--pline);border-radius:10px;padding:9px 12px;font:inherit;font-size:14px;background:#fff;color:var(--ink);box-sizing:border-box;min-height:80px;resize:vertical}
.mp2-del{border-top:1px solid #F3F1EC;margin-top:18px;padding-top:16px}.mp2-del p{margin:0 0 10px;font-size:13.5px;color:var(--ink2)}
`}</style>
      <h1 style={{ margin: "0 0 4px" }}>Métodos de pago</h1>
      <p className="q-lead" style={{ margin: "0 0 16px", maxWidth: 640 }}>Una sola lista para todos los canales. Eliges en qué canal aparece cada uno.</p>

      {!cargado ? <CargaQC enPagina /> : (
        <>
          {([["Métodos", filas.filter((f) => !ONLINE.includes(f.id) && f.id !== "tuu")], ["Pagos online", filas.filter((f) => ONLINE.includes(f.id) || f.id === "tuu")]] as [string, Fila[]][]).map(([titulo, lista], k) => (
          <div className="q-box mp2-b" key={titulo} style={k ? { marginTop: 16 } : undefined}>
            <div className="q-eb">{titulo}</div>
            {lista.map((f) => {
              const off = !enPos(f) && !enTienda(f) && !enWa(f);
              const pc = porConectar(f);
              return (
                <button type="button" key={f.id} className={`mp2-r${off ? " is-off" : ""}`} onClick={() => irA(f.id)}>
                  <div><b>{f.nombre}</b><small>{canalesTxt(f)}</small></div>
                  {pc && !solicitadas[f.id] ? <span className="mp2-sol">Solicitar conexión</span> : pc ? <span className="mp2-ok">Solicitado</span> : <span aria-hidden="true">›</span>}
                </button>
              );
            })}
            {!k && <div className="mp2-add"><Btn onClick={() => irA("nuevo")}>+ Nuevo método</Btn></div>}
          </div>
          ))}
          <p className="mp2-pie">Los pagos online le cobran al cliente al pedir en tu tienda online y el dinero llega a tu cuenta. Para conectarlos toca «Solicitar conexión» y nosotros lo dejamos funcionando. Los métodos propios, como «Junaeb» o «Cheque», solo aparecen en la caja del punto de venta.</p>
        </>
      )}

      <Panel open={!!bor} onClose={() => irA(null)} title={bor?.id ? bor.nombre : "Nuevo método de pago"}
        footer={fila && porConectar(fila)
          ? <><Btn onClick={() => irA(null)}>{solicitadas[fila.id] ? "Cerrar" : "Cancelar"}</Btn>{!solicitadas[fila.id] && <Btn kind="pri" disabled={enviando} onClick={() => solicitar(fila.id)}>{enviando ? "Enviando…" : "Solicitar conexión"}</Btn>}</>
          : <><Btn onClick={() => irA(null)}>Cancelar</Btn><Btn kind="pri" disabled={guardando} onClick={() => guardar()}>{guardando ? "Guardando…" : bor?.id ? "Guardar" : "Agregar método"}</Btn></>}>
        {bor && fila && porConectar(fila) ? (
          <div className="mp2-p">
            <div className="mp2-pi">Con <b>{fila.nombre}</b> tus clientes pagan online al pedir en tu tienda: con tarjeta de débito o crédito, sin efectivo ni máquina, y el dinero llega a tu cuenta.</div>
            {solicitadas[fila.id] ? (
              <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5 }}>Ya lo solicitaste el {new Date(solicitadas[fila.id]).toLocaleDateString("es-CL", { day: "numeric", month: "long" })}. Te contactamos para dejarlo funcionando; cuando esté conectado lo activas aquí mismo.</p>
            ) : <>
              <p style={{ margin: "0 0 14px", fontSize: 14, lineHeight: 1.5 }}>Lo conectamos nosotros: te pedimos los datos de tu cuenta de {fila.nombre} (o te ayudamos a crearla) y lo dejamos listo en tu tienda.</p>
              <Field label="Teléfono de contacto" opt><input type="text" maxLength={30} placeholder="9 1234 5678" value={sol.telefono} onChange={(e) => setSol({ ...sol, telefono: e.target.value })} /></Field>
              <div style={{ marginTop: 12 }}><Field label="Mensaje" opt hint="Por ejemplo: ya tengo cuenta, o necesito crearla."><textarea maxLength={500} value={sol.nota} onChange={(e) => setSol({ ...sol, nota: e.target.value })} /></Field></div>
            </>}
            {error && <p className="q-err">{error}</p>}
          </div>
        ) : bor && (
          <div className="mp2-p">
            {(!bor.id || fila?.propio) && <Field label="Nombre" hint={!bor.id ? "Por ejemplo: Junaeb, Cheque, Edenred." : undefined}><input type="text" maxLength={40} value={bor.nombre} onChange={(e) => setBor({ ...bor, nombre: e.target.value })} /></Field>}
            <div className="mp2-h">Dónde aparece</div>
            <div className="mp2-c"><div><b>Punto de venta</b><small>Como opción al cobrar en la caja.</small></div>{sw(bor.pos, () => setBor({ ...bor, pos: !bor.pos }), "Punto de venta")}</div>
            {fila && puedeTienda(fila) && <div className="mp2-c"><div><b>Tienda online</b><small>{fila.tienda === "efectivo" || fila.tienda === "tarjeta" || fila.tienda === "transferencia" ? "El cliente lo elige al pedir y paga al recibir." : "El cliente paga online al pedir."}</small></div>{sw(bor.tienda, () => setBor({ ...bor, tienda: !bor.tienda }), "Tienda online")}</div>}
            {fila && puedeWa(fila) && <div className="mp2-c"><div><b>Pedidos Wsp</b><small>Aparece en el pedido que llega por WhatsApp.</small></div>{sw(bor.wa, () => setBor({ ...bor, wa: !bor.wa }), "Pedidos Wsp")}</div>}
            {fila?.id === "transferencia" && tiendaActiva && (
              <>
                <div className="mp2-h">Datos para transferir</div>
                <p style={{ margin: "0 0 12px", fontSize: 13, lineHeight: 1.5, color: "var(--ink3)" }}>Se muestran al cliente al pagar en tu tienda online, con botones para copiar, y le pedimos que te mande el comprobante por WhatsApp. Si los dejas vacíos, coordinas la transferencia como hasta ahora.</p>
                <div className="mp2-bk">
                  <Field label="Titular"><input type="text" maxLength={80} value={banco.titular} onChange={(e) => setBanco({ ...banco, titular: e.target.value })} /></Field>
                  <Field label="RUT"><input type="text" maxLength={20} placeholder="12.345.678-9" value={banco.rut} onChange={(e) => setBanco({ ...banco, rut: e.target.value })} /></Field>
                  <Field label="Banco"><input type="text" maxLength={60} placeholder="Banco de Chile" value={banco.banco} onChange={(e) => setBanco({ ...banco, banco: e.target.value })} /></Field>
                  <Field label="Tipo de cuenta"><select value={banco.tipoCuenta} onChange={(e) => setBanco({ ...banco, tipoCuenta: e.target.value })}>{TIPOS_CUENTA.map((t) => <option key={t}>{t}</option>)}</select></Field>
                  <Field label="N° de cuenta"><input type="text" maxLength={40} inputMode="numeric" value={banco.numero} onChange={(e) => setBanco({ ...banco, numero: e.target.value })} /></Field>
                  <Field label="Correo" opt><input type="email" maxLength={120} value={banco.email} onChange={(e) => setBanco({ ...banco, email: e.target.value })} /></Field>
                </div>
              </>
            )}
            {boletas && (
              <>
                <div className="mp2-h">Boleta</div>
                <div className="mp2-c"><div><b>Emite boleta electrónica</b><small>{bor.pos ? "Al pagar con este método se emite la boleta automáticamente." : "Se emite boleta por defecto. Para cambiarlo, el método tiene que estar en el punto de venta."}</small></div>
                  {bor.pos ? sw(bor.boleta, () => setBor({ ...bor, boleta: !bor.boleta }), "Emite boleta") : null}</div>
              </>
            )}
            {error && <p className="q-err">{error}</p>}
            {fila?.propio && (
              <div className="mp2-del">
                {confirmar ? <><p>¿Eliminar {fila.nombre}? Deja de aparecer en la caja. Los pagos ya hechos no cambian.</p><div style={{ display: "flex", gap: 8 }}><Btn onClick={() => setConfirmar(false)}>No</Btn><Btn kind="danger" onClick={() => guardar(true)}>Sí, eliminar</Btn></div></>
                  : <Btn kind="danger" onClick={() => setConfirmar(true)}>Eliminar método…</Btn>}
              </div>
            )}
          </div>
        )}
      </Panel>
      <Toast text={toast} />
    </div>
  );
}
