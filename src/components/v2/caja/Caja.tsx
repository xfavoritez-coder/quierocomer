"use client";
// Punto de venta › Caja y turnos v2 (004 · prototipo v49, simplificada a pedido del dueño).
// Dirección: /panel/caja-y-turnos, con ?vista=historial, &solo=diferencias, &periodo=, &turno=<id>,
// &caja=<id> (detalle por pago), &abrir=1 («Abrir otra caja») y &billetes=1 («Contar por billete»).
// El servidor manda (/api/pos/cash, sin cambios). Las ventas se calculan IGUAL que la caja del POS:
// cuentas locales del POS (Dexie, mismo motor de sincronización) + cobros del Centro (/api/pos/cash/sales).
// Flujo de siempre: abrir turno → (abrir caja → cerrar caja)* → cerrar turno (con la barrera flushAndVerify).

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, Clock, Bell, FileText, Check } from "lucide-react";
import { v4 as uuidv4 } from "uuid";
import { useSessionContext } from "@/lib/admin/SessionContext";
import { useRouter } from "next/navigation";
import { usePosSync, useOpenAccounts, useSessionSummary, flushAndVerify } from "@/lib/pos";
import { usePosCash, toLegacyCashSession, type ServerCaja } from "@/lib/pos/cashApi";
import { printCashClose, getBridgeUrl } from "@/lib/pos/bridge";
import { Btn, V2Styles, fmt, Girando } from "@/components/v2/ui";
import { Estilos, Modal, PillDif, conPuntos, diaSiNoHoy, hora, dia, metodo, quien, reciboGuardado, soloDigitos, useAviso, useDireccion, type CajaH, type Mov } from "./comun";
import Historial from "./Historial";

const METODOS_FIJOS = ["efectivo", "debito", "credito", "transferencia", "app_pago", "webpay"];
const BILLETES = [20000, 10000, 5000, 2000, 1000, 500, 100, 50, 10];

// Forma del recibo que generan `recibo()` y `reciboGuardado()`.
interface ReciboPDF {
  restaurantName?: string;
  date: string; openedAt: string; closedAt: string; closedAccounts: number;
  methods: { label: string; amount: number; count: number }[];
  totalTips: number; totalSales: number; opening: number; cashSales: number;
  movimientos: { tipo: string; monto: number; motivo: string | null }[];
  expectedCash: number; countedCash: number | null; difference: number | null; note?: string;
}
const escHtml = (s: string) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));

// Imprime el cierre como PDF usando el diálogo del navegador. Es el fallback
// cuando NO hay agente de impresión / impresora local (getBridgeUrl() vacío):
// abre un iframe oculto con el recibo y lanza print() → el usuario elige
// «Guardar como PDF» o cualquier impresora del sistema.
function imprimirReciboPDF(p: ReciboPDF) {
  const line = (l: string, v: string, strong = false) =>
    `<div class="r${strong ? " s" : ""}"><span>${escHtml(l)}</span><b>${escHtml(v)}</b></div>`;
  const metodos = (p.methods || []).filter((m) => m.amount || m.count)
    .map((m) => line(`${m.label}${m.count ? ` (${m.count})` : ""}`, fmt(m.amount))).join("");
  const movs = (p.movimientos || [])
    .map((m) => line(`${m.tipo === "retiro" ? "Retiro" : "Ingreso"}${m.motivo ? " · " + m.motivo : ""}`, `${m.tipo === "retiro" ? "−" : "+"}${fmt(m.monto)}`)).join("");
  const dif = p.difference;
  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Cierre de caja</title>
<style>
  @page { margin: 10mm; }
  * { box-sizing: border-box; }
  body { font-family: -apple-system, system-ui, Arial, sans-serif; color: #111; margin: 0; }
  .t { width: 320px; max-width: 100%; margin: 0 auto; padding: 8px 4px; font-size: 13px; }
  h1 { font-size: 16px; text-align: center; margin: 0 0 2px; }
  .sub { text-align: center; font-size: 12px; color: #555; margin: 0 0 10px; }
  .r { display: flex; justify-content: space-between; gap: 10px; padding: 2px 0; }
  .r span { color: #333; } .r b { font-variant-numeric: tabular-nums; white-space: nowrap; }
  .r.s { font-weight: 800; font-size: 14px; border-top: 1.5px solid #111; margin-top: 4px; padding-top: 5px; }
  .sec { font-weight: 800; margin: 10px 0 2px; font-size: 11px; text-transform: uppercase; letter-spacing: .4px; color: #666; }
  hr { border: none; border-top: 1px dashed #bbb; margin: 8px 0; }
  .note { margin-top: 8px; font-size: 12px; color: #444; white-space: pre-wrap; }
  .ft { text-align: center; color: #999; font-size: 11px; margin-top: 14px; }
</style></head><body><div class="t">
  <h1>${escHtml(p.restaurantName || "Cierre de caja")}</h1>
  <p class="sub">Cierre de caja · ${escHtml(p.date)}</p>
  ${line("Abierta", p.openedAt)}
  ${line("Cerrada", p.closedAt)}
  ${line("Cuentas cerradas", String(p.closedAccounts ?? 0))}
  <div class="sec">Ventas por método</div>
  ${metodos || line("—", fmt(0))}
  ${line("Total ventas", fmt(p.totalSales), true)}
  ${p.totalTips ? line("Propinas", fmt(p.totalTips)) : ""}
  <hr>
  ${line("Apertura (fondo)", fmt(p.opening))}
  ${line("Ventas en efectivo", fmt(p.cashSales))}
  ${movs ? `<div class="sec">Movimientos</div>${movs}` : ""}
  <hr>
  ${line("Efectivo esperado", fmt(p.expectedCash), true)}
  ${p.countedCash != null ? line("Efectivo contado", fmt(p.countedCash)) : ""}
  ${dif != null ? line("Diferencia", `${dif > 0 ? "+" : ""}${fmt(dif)}`) : ""}
  ${p.note ? `<div class="note"><b>Nota:</b> ${escHtml(p.note)}</div>` : ""}
  <div class="ft">QuieroComer · ${escHtml(new Date().toLocaleString("es-CL"))}</div>
</div></body></html>`;

  const ifr = document.createElement("iframe");
  ifr.setAttribute("aria-hidden", "true");
  ifr.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
  document.body.appendChild(ifr);
  const win = ifr.contentWindow;
  if (!win) { ifr.remove(); return; }
  win.document.open(); win.document.write(html); win.document.close();
  // Margen para que renderice (onload no siempre dispara con document.write).
  setTimeout(() => { try { win.focus(); win.print(); } catch { /* noop */ } setTimeout(() => ifr.remove(), 1500); }, 300);
}
const PASOS = ["Abrir turno", "Abrir caja", "Cerrar caja", "Cerrar turno"];

type Info = {
  arqueoCiego: boolean; movimientosOk: boolean;
  ultimoTurno: { id: string; openedAt: string; closedAt: string | null; closedBy: string | null; cajas: number; total: number; diferencia: number } | null;
  turnoActual: { id: string; cajas: number; total: number; diferencia: number } | null;
  ultimaCaja: CajaH | null; ultimaApertura: number | null;
  canales: { canal: string; monto: number }[]; movimientos: Mov[];
};
type Ventas = { byMethod: Record<string, { amount: number; tip: number; count: number }>; total: number; tips: number; count: number };
type Pendiente = { id: string; nombre: string; detalle: string };

/** Acciones: las MISMAS de /api/pos/cash que usa el POS (contrato sin cambios). */
async function accion(body: Record<string, unknown>) {
  const r = await fetch("/api/pos/cash", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j?.error || "Error de caja");
  return j;
}

export default function CajaV2() {
  const router = useRouter();
  const session = useSessionContext();
  const rid = session?.selectedRestaurantId || null;
  const { sp, ir } = useDireccion();
  const vista = sp.get("vista") === "historial" ? "historial" : "hoy";
  const volver = () => { router.push("/panel/punto-de-venta"); };

  return (
    <div className="q cj">
      <V2Styles /><Estilos />
      <div className="cj-hd"><button className="cj-bk" onClick={volver} aria-label="Volver a los pedidos" title="Volver a los pedidos"><ChevronLeft /></button><h2>Caja y turnos</h2></div>
      {!rid ? <div className="cj-b2">Elige una sucursal en el menú para ver su caja.</div> : <>
        <div className="cj-tabs" role="tablist">
          <button role="tab" aria-selected={vista === "hoy"} className={vista === "hoy" ? "is-on" : ""} onClick={() => ir({ vista: null, solo: null, periodo: null, turno: null, caja: null })}>Caja de hoy</button>
          <button role="tab" aria-selected={vista === "historial"} className={vista === "historial" ? "is-on" : ""} onClick={() => ir({ vista: "historial", abrir: null, billetes: null })}>Historial de cierres</button>
        </div>
        {vista === "historial" ? <Historial key={rid} rid={rid} sp={sp} ir={ir} /> : <Hoy key={rid} rid={rid} sp={sp} ir={ir} />}
      </>}
    </div>
  );
}

function Hoy({ rid, sp, ir }: { rid: string; sp: URLSearchParams; ir: (p: Record<string, string | null>, push?: boolean) => void }) {
  const router = useRouter();
  const session = useSessionContext();
  const nombre = session?.name?.trim() || "pos";
  const rol = session?.role || "";
  const local = session?.restaurants.find((r) => r.id === rid);
  usePosSync(rid);
  const { caja, shift, step, loading, refresh } = usePosCash(rid);
  const legacy = toLegacyCashSession(caja, rid);
  const cuentasAbiertas = useOpenAccounts(rid);
  const resumen = useSessionSummary(legacy ?? undefined, rid);
  const { avisar, aviso } = useAviso();

  // Lo que /api/pos/cash no trae: plan (arqueo ciego), último turno, canales y movimientos.
  const [info, setInfo] = useState<Info | null>(null);
  const infoRef = useRef<Info | null>(null);
  infoRef.current = info;
  const cargarInfo = useCallback((reintento = false) => {
    const fallo = () => { if (!reintento && !infoRef.current) window.setTimeout(() => cargarInfo(true), 2000); };
    fetch(`/api/panel/caja-v2?restaurantId=${rid}`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((d) => { if (d) setInfo(d); else fallo(); }).catch(fallo);
  }, [rid]);
  // Rapidez (dueño, dic 2026): se pide al entrar (en paralelo con la caja) y después solo cuando cambia la caja, el
  // turno o el paso. Antes se pedía DOS veces al entrar (al montar y otra vez apenas llegaba la caja).
  const claveInfo = useRef<string | null>(null);
  useEffect(() => {
    const k = loading ? "cargando" : `${caja?.id}|${shift?.id}|${step}`;
    if (claveInfo.current === k) return;
    const antes = claveInfo.current;
    claveInfo.current = k;
    if (antes === "cargando") return; // ya se pidió al entrar, con este mismo estado
    cargarInfo();
  }, [loading, cargarInfo, caja?.id, shift?.id, step]);
  useEffect(() => { if (!caja) return; const t = setInterval(() => cargarInfo(), 30000); return () => clearInterval(t); }, [caja, cargarInfo]);

  // Ventas de ESTA caja en el servidor (Centro de pedidos), igual que la caja del POS.
  const [web, setWeb] = useState<Ventas>({ byMethod: {}, total: 0, tips: 0, count: 0 });
  // Depende del id y la apertura de la caja (no del objeto, que llega nuevo cada 12 s y hacía repetir la consulta).
  const cajaId = caja?.id, cajaDesde = caja?.openedAt;
  useEffect(() => {
    if (!cajaId || !cajaDesde) { setWeb({ byMethod: {}, total: 0, tips: 0, count: 0 }); return; }
    let vivo = true;
    const load = () => fetch(`/api/pos/cash/sales?restaurantId=${rid}&from=${encodeURIComponent(cajaDesde)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null)).then((d) => { if (vivo && d) setWeb({ byMethod: d.byMethod ?? {}, total: d.total ?? 0, tips: d.tips ?? 0, count: d.count ?? 0 }); }).catch(() => {});
    load(); const t = setInterval(load, 20000);
    return () => { vivo = false; clearInterval(t); };
  }, [rid, cajaId, cajaDesde]);

  const porMetodo = useMemo(() => {
    const out: Record<string, { amount: number; tip: number; count: number }> = {};
    for (const m of new Set([...METODOS_FIJOS, ...Object.keys(resumen.byMethod), ...Object.keys(web.byMethod)])) {
      const a = resumen.byMethod[m], b = web.byMethod[m];
      if (a || b) out[m] = { amount: (a?.amount ?? 0) + (b?.amount ?? 0), tip: (a?.tip ?? 0) + (b?.tip ?? 0), count: (a?.count ?? 0) + (b?.count ?? 0) };
    }
    return out;
  }, [resumen, web]);
  const extra = Object.keys(porMetodo).filter((m) => !METODOS_FIJOS.includes(m));
  const totalVentas = resumen.totalSales + web.total;
  const totalPropinas = resumen.totalTips + web.tips;
  const cuentas = resumen.closedAccounts + web.count;
  const movs = info?.movimientos ?? [];
  const netoMov = movs.reduce((s, x) => s + (x.tipo === "ingreso" ? x.monto : -x.monto), 0);
  const inicial = caja?.initialAmount ?? 0;
  const ventasEfectivo = porMetodo.efectivo?.amount ?? 0;
  const esperado = inicial + ventasEfectivo + netoMov;

  // Canales: los del servidor + las cuentas locales del POS (mesas y venta rápida).
  const canales = useMemo(() => {
    const m = new Map<string, number>((info?.canales ?? []).map((c) => [c.canal, c.monto]));
    if (resumen.totalSales) m.set("Mesa y venta rápida", (m.get("Mesa y venta rápida") || 0) + resumen.totalSales);
    const orden = ["Mesa y venta rápida", "Tienda online", "Uber Eats y PedidosYa", "Toteat", "WhatsApp"];
    return [...m.entries()].filter(([, v]) => v > 0).sort((a, b) => orden.indexOf(a[0]) - orden.indexOf(b[0]));
  }, [info, resumen.totalSales]);

  // Arqueo ciego: el local lo tiene (plan Expande) y la persona NO tiene «Ver el monto esperado al cerrar».
  // Dueño y administrador tienen todos los permisos de caja (roles sugeridos del 004).
  const verEsperado = !info?.arqueoCiego || rol === "OWNER" || rol === "ADMIN" || rol === "SUPERADMIN" || !!session?.isSuper;
  const ciego = !verEsperado;

  // ── Formularios ──
  const [inicialTxt, setInicialTxt] = useState<string | null>(null);
  const [contado, setContado] = useState("");
  const [billetes, setBilletes] = useState<Record<number, string>>({});
  const [nota, setNota] = useState("");
  const [imprimir, setImprimir] = useState(true);
  const [revelado, setRevelado] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [pendientes, setPendientes] = useState<Pendiente[] | null>(null);
  const [confTurno, setConfTurno] = useState(false);
  const [movAbierto, setMovAbierto] = useState(false);
  const verBilletes = sp.get("billetes") === "1";
  const abrirOtra = sp.get("abrir") === "1";
  useEffect(() => { setContado(""); setBilletes({}); setNota(""); setRevelado(false); }, [caja?.id]);
  const montoInicial = inicialTxt ?? (info?.ultimaApertura != null ? String(info.ultimaApertura) : "");

  const hayContado = contado.length > 0;
  const n = Number(contado) || 0;
  const dif = hayContado ? n - esperado : null;
  const setBillete = (b: number, v: string) => {
    const nx = { ...billetes, [b]: soloDigitos(v).slice(0, 5) };
    setBilletes(nx);
    const suma = BILLETES.reduce((s, x) => s + x * (Number(nx[x]) || 0), 0);
    setContado(suma ? String(suma) : ""); setRevelado(false);
  };

  // ── Recibo (mismo formato que el POS; lo imprime el agente local, igual que hoy) ──
  const recibo = (c: ServerCaja) => {
    const now = new Date();
    return {
      jobId: "cierre_" + uuidv4(), restaurantName: local?.name, date: now.toLocaleDateString("es-CL"), openedAt: hora(c.openedAt),
      closedAt: hora(now.toISOString()), closedAccounts: cuentas,
      methods: [...METODOS_FIJOS, ...extra].map((m) => ({ label: metodo(m), amount: porMetodo[m]?.amount ?? 0, count: porMetodo[m]?.count ?? 0 })),
      totalTips: totalPropinas, totalSales: totalVentas, opening: inicial, cashSales: ventasEfectivo,
      movimientos: movs.map((m) => ({ tipo: m.tipo, monto: m.monto, motivo: m.motivo })),
      expectedCash: esperado,
      countedCash: hayContado ? n : null, difference: hayContado ? (dif as number) : null, note: nota || undefined,
    };
  };
  async function imprimirParcial() {
    if (!caja) return;
    const p = recibo(caja);
    if (getBridgeUrl()) {
      const r = await printCashClose(p);
      avisar(r.ok ? "Enviado a la impresora de caja" : `No se pudo imprimir: ${r.error || "revisa el agente de impresión"}`);
    } else {
      imprimirReciboPDF(p);
      avisar("Sin impresora detectada · abriendo PDF del cierre");
    }
  }

  // ── Acciones ──
  async function abrirTurno() {
    setOcupado(true);
    try { await accion({ restaurantId: rid, action: "shift_open", openedBy: nombre }); await refresh(); avisar("Turno abierto"); }
    catch (e) { avisar((e as Error).message || "No se pudo abrir el turno"); } finally { setOcupado(false); }
  }
  async function abrirCaja() {
    setOcupado(true);
    try {
      await accion({ restaurantId: rid, action: "caja_open", initialAmount: Number(montoInicial) || 0, openedBy: nombre });
      await refresh(); setInicialTxt(null); ir({ abrir: null }, false); avisar("Caja abierta");
    } catch (e) { avisar((e as Error).message || "No se pudo abrir la caja"); } finally { setOcupado(false); }
  }
  async function cerrarCaja(forzar = false) {
    if (!caja) return;
    if (ciego && !hayContado) { avisar("Cuenta el efectivo antes de cerrar"); return; }
    if (ciego && !revelado) { setRevelado(true); avisar("Así quedó el arqueo. Toca «Cerrar caja» otra vez para confirmar", 4200); return; }
    if (!forzar) {
      const lista: Pendiente[] = cuentasAbiertas.map((a) => ({
        id: a.id,
        nombre: a.type === "mesa" ? `Mesa ${a.table_label || a.table_number || ""}`.trim() : a.type === "mostrador" ? "Mostrador" : `Retiro${a.customer_name ? " · " + a.customer_name : ""}`,
        detalle: [a.covers ? `${a.covers} persona${a.covers === 1 ? "" : "s"}` : a.paid > 0 ? "Pagada en parte" : "Sin cobrar", fmt(a.total)].join(" · "),
      }));
      // Aviso «pedidos abiertos al cerrar caja» (config alertOpenOrdersOnClose), igual que el POS.
      try {
        const d = await fetch(`/api/panel/ecommerce/pos-orders?restaurantId=${rid}&scope=activos`, { cache: "no-store" }).then((r) => r.json());
        if (d?.alertOpenOrdersOnClose && Array.isArray(d.orders)) {
          for (const o of d.orders as { id: string; tableLabel?: string | null; orderReference?: string | null; customerName?: string | null; opsStage?: string; posStatus?: string; totalAmount?: number | null }[]) {
            if (o.opsStage === "delivered" || o.posStatus === "canceled") continue;
            lista.push({ id: o.id, nombre: o.tableLabel ? `Mesa ${o.tableLabel}` : o.orderReference ? `Pedido #${o.orderReference}` : o.customerName || "Pedido", detalle: `Sin entregar · ${fmt(o.totalAmount || 0)}` });
          }
        }
      } catch { /* si la consulta falla, no bloquear el cierre */ }
      if (lista.length) { setPendientes(lista); return; }
    }
    setPendientes(null); setOcupado(true);
    try {
      const metodos = [...METODOS_FIJOS, ...extra];
      const contados = Object.fromEntries(metodos.map((m) => [m, m === "efectivo" ? (hayContado ? n : esperado) : porMetodo[m]?.amount ?? 0]));
      const esperados = Object.fromEntries(metodos.map((m) => [m, m === "efectivo" ? esperado : porMetodo[m]?.amount ?? 0]));
      const payload = recibo(caja);
      await accion({
        restaurantId: rid, action: "caja_close", sessionId: caja.id, closedBy: nombre,
        countedAmounts: contados, expectedAmounts: esperados, difference: hayContado ? dif : 0, note: nota || undefined,
        totalSales: totalVentas, totalTips: totalPropinas, closedAccounts: cuentas,
      });
      await refresh();
      if (imprimir && getBridgeUrl()) {
        const pr = await printCashClose(payload);
        avisar(pr.ok ? "Caja cerrada · se imprimió el cierre" : `El cierre se guardó. No se pudo imprimir: ${pr.error || "revisa el agente de impresión"}`, pr.ok ? 3200 : 6000);
      } else if (imprimir) {
        // Sin agente/impresora local → PDF por el diálogo del navegador.
        imprimirReciboPDF(payload);
        avisar("Caja cerrada · sin impresora, abriendo PDF del cierre", 4200);
      } else avisar("Caja cerrada");
    } catch (e) { avisar((e as Error).message || "No se pudo cerrar la caja"); } finally { setOcupado(false); }
  }
  async function cerrarTurno() {
    if (!shift) return;
    if (caja) { avisar("Primero cierra la caja; después puedes cerrar el turno"); return; }
    setConfTurno(false); setOcupado(true); avisar("Cerrando turno: sincronizando con la nube…", 20000);
    try {
      // Barrera de hoy: sube todo lo local a la nube; si algo no sube, NO se cierra.
      const res = await flushAndVerify(rid);
      if (!res.ok) { avisar(`No se pudo cerrar el turno: faltan ${res.pending} evento(s) por subir a la nube. Revisa tu conexión e inténtalo de nuevo.`, 7000); return; }
      const out = await accion({ restaurantId: rid, action: "shift_close", shiftId: shift.id, closedBy: nombre });
      await refresh();
      const c = out?.shift?.cajaCount ?? 0;
      avisar(`Turno cerrado · ${c} caja${c === 1 ? "" : "s"} · ${fmt(out?.shift?.totalSales ?? 0)} · todo sincronizado ✓`, 6000);
    } catch (e) { avisar((e as Error).message || "No se pudo cerrar el turno"); } finally { setOcupado(false); }
  }
  async function reimprimirUltima() {
    const c = info?.ultimaCaja;
    if (!c) return;
    const p = reciboGuardado(c, local?.name);
    if (getBridgeUrl()) {
      const r = await printCashClose(p);
      avisar(r.ok ? "Enviado a la impresora de caja" : `No se pudo imprimir: ${r.error || "revisa el agente de impresión"}`);
    } else {
      imprimirReciboPDF(p);
      avisar("Sin impresora detectada · abriendo PDF del cierre");
    }
  }

  if (loading || !info) return <Girando texto="Cargando la caja…" />;

  const cur = (step - 1) as 0 | 1 | 2 | 3;
  const pasos = (
    <div className="cj-prog" aria-label={`Paso ${cur + 1} de 4: ${PASOS[cur]}`}>
      <div className="cj-pt"><span>Paso {cur + 1} de 4</span><b>{PASOS[cur]}</b></div>
      <div className="cj-pb">{PASOS.map((_, i) => <i key={i} className={i < cur ? "is-d" : i === cur ? "is-now" : ""} />)}</div>
      <div className="cj-pl">{PASOS.map((a, i) => <span key={a} className={i < cur ? "is-d" : i === cur ? "is-now" : ""}>{i < cur ? "✓ " : ""}{a}</span>)}</div>
    </div>
  );
  const ultCaja = info.ultimaCaja && shift && info.ultimaCaja.shiftId === shift.id ? info.ultimaCaja : null;
  const tA = info.turnoActual;
  const franjaTurno = shift && (
    <div className="cj-turn"><span className="cj-dot" /><div style={{ flex: 1, minWidth: 0 }}><b>Turno abierto</b>
      <small>Desde las {hora(shift.openedAt)}{diaSiNoHoy(shift.openedAt)}{quien(shift.openedBy) ? ` · lo abrió ${quien(shift.openedBy)}` : ""}{step === 4 && tA?.cajas ? ` · ${tA.cajas} caja${tA.cajas === 1 ? "" : "s"} cerrada${tA.cajas === 1 ? "" : "s"}` : ""}</small></div>
      {step === 2 && <Btn className="cj-sm" onClick={() => setConfTurno(true)} disabled={ocupado}>Cerrar turno</Btn>}
    </div>
  );
  const formAbrir = (
    <div className="cj-b2 cj-open">
      <h3>{step === 4 ? "Abrir otra caja" : "Abrir caja"}</h3>
      <p className="cj-mu" style={{ margin: "0 0 0", fontSize: 13 }}>Cuenta el efectivo con que partes (el sencillo para dar vuelto).</p>
      <label htmlFor="cj-ini">Monto inicial en efectivo</label>
      <div className="cj-in"><span>$</span><input id="cj-ini" inputMode="numeric" placeholder="0" value={conPuntos(montoInicial)} onChange={(e) => setInicialTxt(soloDigitos(e.target.value))} /></div>
      <div className="cj-tgs">
        {info.ultimaApertura != null && info.ultimaApertura > 0 && <button type="button" className={`cj-tg${montoInicial === String(info.ultimaApertura) ? " is-on" : ""}`} onClick={() => setInicialTxt(String(info.ultimaApertura))}>{mismoQue(info.ultimaCaja?.openedAt)} · {fmt(info.ultimaApertura)}</button>}
        <button type="button" className={`cj-tg${montoInicial === "0" ? " is-on" : ""}`} onClick={() => setInicialTxt("0")}>Parto sin efectivo</button>
      </div>
      <div className="cj-acts" style={{ marginTop: 16 }}>
        <Btn kind="pri" onClick={abrirCaja} disabled={ocupado}>{ocupado ? "Abriendo…" : "Abrir caja"}</Btn>
        {step === 4 && <Btn onClick={() => ir({ abrir: null })}>Volver</Btn>}
      </div>
    </div>
  );

  return (
    <>
      {pasos}

      {/* 1 · Sin turno */}
      {step === 1 && <>
        <div className="cj-b2 cj-big"><span className="cj-bi"><Clock /></span>
          <div style={{ flex: 1, minWidth: 0 }}><b>Abre el turno para empezar</b><p>El turno es tu día de trabajo. Dentro puede haber una o varias cajas, por ejemplo una en la mañana y otra en la tarde.</p></div>
          <Btn kind="pri" onClick={abrirTurno} disabled={ocupado}>{ocupado ? "Abriendo…" : "Abrir turno"}</Btn></div>
        {info.ultimoTurno && <div className="cj-b2 cj-last"><div className="cj-eb">Último turno</div>
          <div className="cj-lrow"><div style={{ flex: 1, minWidth: 0 }}><b>{dia(info.ultimoTurno.openedAt)} · {hora(info.ultimoTurno.openedAt)} – {hora(info.ultimoTurno.closedAt)}</b>
            <small className="cj-mu">{info.ultimoTurno.cajas} caja{info.ultimoTurno.cajas === 1 ? "" : "s"}{quien(info.ultimoTurno.closedBy) ? ` · cerró ${quien(info.ultimoTurno.closedBy)}` : ""}</small></div>
            <b className="mono">{fmt(info.ultimoTurno.total)}</b><PillDif d={info.ultimoTurno.diferencia} /></div>
          <button className="cj-lnk" onClick={() => ir({ vista: "historial" })}>Ver historial de cierres →</button></div>}
      </>}

      {/* 2 · Turno sin caja */}
      {step === 2 && <>{franjaTurno}{formAbrir}</>}

      {/* 4 · Caja cerrada, falta el turno */}
      {step === 4 && <>{franjaTurno}
        {abrirOtra ? formAbrir : <>
          <div className="cj-b2 cj-done"><span className="cj-ok"><Check /></span><div style={{ flex: 1, minWidth: 0 }}><b>Caja cerrada · falta cerrar el turno</b>
            {ultCaja && <p>Cerró{quien(ultCaja.closedBy) ? ` ${quien(ultCaja.closedBy)}` : ""} a las {hora(ultCaja.closedAt)} · ventas {fmt(ultCaja.totalSales ?? 0)} · <PillDif d={ultCaja.difference ?? 0} /></p>}</div></div>
          <div className="cj-b2"><p style={{ margin: "0 0 14px", color: "var(--ink2)", lineHeight: 1.5 }}>Si el local sigue atendiendo (por ejemplo, cambio de cajero), <b>abre otra caja</b>. Si terminaste el día, <b>cierra el turno</b>: subimos todo a la nube y queda el resumen del día.</p>
            <div className="cj-acts" style={{ marginTop: 0 }}>
              <Btn kind="pri" onClick={() => setConfTurno(true)} disabled={ocupado}>Cerrar turno</Btn>
              <Btn onClick={() => ir({ abrir: "1" })}>Abrir otra caja</Btn>
              {ultCaja && <Btn onClick={reimprimirUltima}><FileText />Reimprimir cierre</Btn>}
            </div></div>
        </>}
      </>}

      {/* 3 · Caja abierta */}
      {step === 3 && caja && <div className="cj-lay">
        <div>
          <div className="cj-b2">
            <div className="cj-h1"><span className="cj-dot" /><b>Caja abierta</b><small className="cj-mu" style={{ display: "inline" }}>desde las {hora(caja.openedAt)}{diaSiNoHoy(caja.openedAt)}{quien(caja.openedBy) ? ` · ${quien(caja.openedBy)}` : ""}</small></div>
            <div className="cj-v"><small>Vendido</small><b>{fmt(totalVentas)}</b><span className="cj-mu">{cuentas} cuenta{cuentas === 1 ? "" : "s"} · {fmt(totalPropinas)} en propinas</span></div>
            <details className="cj-det"><summary>Ver detalle de ventas</summary>
              <div className="cj-g2">
                <div><div className="cj-eb">Cómo te pagaron</div>
                  {Object.entries(porMetodo).filter(([, v]) => v.amount > 0).sort((a, b) => b[1].amount - a[1].amount).map(([k, v]) => <div key={k} className="cj-ln"><span>{metodo(k)}<small>{v.count} pago{v.count === 1 ? "" : "s"}</small></span><b>{fmt(v.amount)}</b></div>)}
                  {!totalVentas && <p className="cj-mu" style={{ margin: 0 }}>Todavía no hay ventas en esta caja.</p>}
                  {totalVentas > 0 && <div className="cj-ln cj-tot"><span>Total<small>+ {fmt(totalPropinas)} en propinas</small></span><b>{fmt(totalVentas)}</b></div>}</div>
                <div><div className="cj-eb">Por canal</div>
                  {canales.map(([k, v]) => <div key={k} className="cj-ln"><span>{k}</span><b>{fmt(v)}</b></div>)}
                  {!canales.length && <p className="cj-mu" style={{ margin: 0 }}>Sin ventas todavía.</p>}
                  <small className="cj-mu" style={{ marginTop: 6 }}>Lo pagado online, en Uber, PedidosYa y Toteat entra solo a esta caja.</small></div>
              </div>
              <Btn className="cj-sm" style={{ marginTop: 10 }} onClick={imprimirParcial}><FileText />Imprimir parcial</Btn>
            </details>
          </div>
          {cuentasAbiertas.length > 0 && <div className="cj-warn"><Bell /><div style={{ flex: 1, minWidth: 0 }}><b>{cuentasAbiertas.length} cuenta{cuentasAbiertas.length === 1 ? " sigue abierta" : "s siguen abiertas"}</b><small>Cóbralas antes de cerrar para que entren a esta caja.</small></div><Btn className="cj-sm" onClick={() => { router.push("/panel/punto-de-venta"); }}>Ver</Btn></div>}
          <Btn kind="pri" className="cj-go" onClick={() => document.getElementById("cj-cierre")?.scrollIntoView({ behavior: "smooth", block: "start" })}>Contar el efectivo y cerrar caja ↓</Btn>
        </div>

        <aside className="cj-b2 cj-close" id="cj-cierre"><h3>Cerrar caja</h3>
          {ciego ? <p className="cj-ciego">🙈 Arqueo ciego: cuenta el efectivo sin ver cuánto debería haber. Al cerrar te mostramos si cuadró.</p> : <>
            <div className="cj-exp"><span>Debería haber en efectivo</span><b>{fmt(esperado)}</b></div>
            <details className="cj-det2"><summary>¿De dónde sale?</summary>
              <div className="cj-ln"><span>Partió con</span><b>{fmt(inicial)}</b></div>
              <div className="cj-ln"><span>Ventas en efectivo</span><b>+{fmt(ventasEfectivo)}</b></div>
              {movs.map((m) => <div key={m.id} className="cj-ln"><span>{m.tipo === "retiro" ? "Retiro" : "Ingreso"}{m.motivo ? ` · ${m.motivo}` : ""}<small>{hora(m.at)}{quien(m.por) ? ` · ${quien(m.por)}` : ""}</small></span><b>{m.tipo === "retiro" ? "−" : "+"}{fmt(m.monto)}</b></div>)}
            </details></>}
          <label htmlFor="cj-cnt">¿Cuánto efectivo hay en la caja?</label>
          <div className="cj-in"><span>$</span><input id="cj-cnt" inputMode="numeric" placeholder="0" value={conPuntos(contado)} onChange={(e) => { setContado(soloDigitos(e.target.value)); setRevelado(false); }} /></div>
          <div className="cj-links">
            <button className="cj-lnk" onClick={() => ir({ billetes: verBilletes ? null : "1" }, false)}>{verBilletes ? "Ocultar billetes" : "Contar por billete"}</button>
            {info.movimientosOk && <button className="cj-lnk" onClick={() => setMovAbierto(true)}>Retiro o ingreso de plata</button>}
          </div>
          {verBilletes && <div className="cj-bills">{BILLETES.map((b) => <label key={b} className="cj-bl"><span>{fmt(b)}</span>×<input inputMode="numeric" placeholder="0" aria-label={`Cantidad de ${fmt(b)}`} value={billetes[b] || ""} onChange={(e) => setBillete(b, e.target.value)} /></label>)}</div>}
          {dif != null && (!ciego || revelado) && <div className={`cj-dif ${dif === 0 ? "is-ok" : dif < 0 ? "is-neg" : "is-pos"}`}>{dif === 0 ? "✓ Cuadra perfecto" : dif < 0 ? `Faltan ${fmt(-dif)}` : `Sobran ${fmt(dif)}`}</div>}
          <details className="cj-det2" style={{ marginTop: 10 }} open={!!nota}><summary>Agregar una nota</summary><textarea rows={2} value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Ej: faltaron billetes de $1.000, se pagó en otra caja…" /></details>
          <Btn kind="pri" style={{ width: "100%", justifyContent: "center", marginTop: 14 }} onClick={() => cerrarCaja()} disabled={ocupado}>{ocupado ? "Cerrando…" : "Cerrar caja"}</Btn>
          <label className="cj-prt"><input type="checkbox" checked={imprimir} onChange={(e) => setImprimir(e.target.checked)} /> Imprimir el cierre <small style={{ opacity: .7 }}>(PDF si no hay impresora)</small></label>
        </aside>
      </div>}

      {pendientes && <Modal title={`Hay ${pendientes.length} cuenta${pendientes.length === 1 ? "" : "s"} abierta${pendientes.length === 1 ? "" : "s"}`} onClose={() => setPendientes(null)}>
        <p>Si cierras ahora, no entran a esta caja y quedan para la siguiente.</p>
        {pendientes.map((x) => <div key={x.id} className="cj-ln"><span><b className="cj-n">{x.nombre}</b></span><span>{x.detalle}</span></div>)}
        <div className="cj-acts"><Btn onClick={() => cerrarCaja(true)} disabled={ocupado}>Cerrar igual</Btn><Btn kind="pri" onClick={() => { router.push("/panel/punto-de-venta"); }}>Ir a cobrarlas</Btn></div>
      </Modal>}

      {confTurno && <Modal title="¿Cerrar el turno?" onClose={() => setConfTurno(false)}>
        <p>Subimos a la nube todo lo del día antes de cerrar. Si algo no alcanza a subir, el turno <b>no</b> se cierra y te avisamos.</p>
        <div className="cj-b2" style={{ padding: "6px 14px", marginBottom: 4 }}>
          <div className="cj-ln"><span>Cajas</span><b>{tA?.cajas ?? 0}</b></div>
          <div className="cj-ln"><span>Ventas del día</span><b>{fmt(tA?.total ?? 0)}</b></div>
          <div className="cj-ln"><span>Diferencia</span><b>{fmt(tA?.diferencia ?? 0)}</b></div>
        </div>
        <div className="cj-acts"><Btn onClick={() => setConfTurno(false)}>Volver</Btn><Btn kind="pri" onClick={cerrarTurno} disabled={ocupado}>Cerrar turno</Btn></div>
      </Modal>}

      {movAbierto && caja && <Movimiento rid={rid} cajaId={caja.id} por={nombre} onClose={() => setMovAbierto(false)} onListo={(t) => { setMovAbierto(false); avisar(t); cargarInfo(); }} />}
      {aviso}
    </>
  );
}

/** «Lo mismo que ayer», o la caja anterior de hoy, o la última vez. */
function mismoQue(iso?: string | null) {
  const k = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago" }).format(d);
  if (!iso) return "Lo mismo que la última vez";
  const d = k(new Date(iso));
  if (d === k(new Date())) return "Lo mismo que la caja anterior";
  return d === k(new Date(Date.now() - 864e5)) ? "Lo mismo que ayer" : "Lo mismo que la última vez";
}

/** Modal «Movimiento de efectivo» (retiro o ingreso). NUEVO: entra al arqueo. */
function Movimiento({ rid, cajaId, por, onClose, onListo }: { rid: string; cajaId: string; por: string; onClose: () => void; onListo: (t: string) => void }) {
  const [tipo, setTipo] = useState<"retiro" | "ingreso">("retiro");
  const [monto, setMonto] = useState("");
  const [motivo, setMotivo] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  async function guardar() {
    if (!Number(monto)) { setErr("Escribe el monto"); return; }
    setOcupado(true); setErr(null);
    const r = await fetch("/api/panel/caja-v2/movimientos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: rid, cajaId, tipo, monto: Number(monto), motivo, por }) }).catch(() => null);
    setOcupado(false);
    if (!r?.ok) { const j = await r?.json().catch(() => null); setErr(j?.error || "No se pudo registrar"); return; }
    onListo("Movimiento registrado");
  }
  return (
    <Modal title="Movimiento de efectivo" onClose={onClose}>
      <div className="cj-tgs" style={{ margin: "0 0 4px" }}>
        <button type="button" className={`cj-tg${tipo === "retiro" ? " is-on" : ""}`} onClick={() => setTipo("retiro")}>Retiro (sale plata)</button>
        <button type="button" className={`cj-tg${tipo === "ingreso" ? " is-on" : ""}`} onClick={() => setTipo("ingreso")}>Ingreso (entra plata)</button>
      </div>
      <label htmlFor="cj-mm">Monto</label>
      <div className="cj-in"><span>$</span><input id="cj-mm" inputMode="numeric" placeholder="0" value={conPuntos(monto)} onChange={(e) => setMonto(soloDigitos(e.target.value))} autoFocus /></div>
      <label htmlFor="cj-mt">Motivo</label>
      <input id="cj-mt" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej: pago a proveedor, compra de hielo, sencillo del banco" />
      {err && <div className="q-err" style={{ marginTop: 12, marginBottom: 0 }}>{err}</div>}
      <div className="cj-acts" style={{ marginTop: 16 }}><Btn onClick={onClose}>Cancelar</Btn><Btn kind="pri" onClick={guardar} disabled={ocupado}>{ocupado ? "Registrando…" : "Registrar"}</Btn></div>
    </Modal>
  );
}
