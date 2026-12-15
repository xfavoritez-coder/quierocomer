"use client";
import BuscadorLocal from "@/components/admin/BuscadorLocal";
import { useState, useEffect, useCallback, useRef } from "react";
import { useAdminSession } from "@/lib/admin/useAdminSession";

const F = "var(--font-display)";
const GOLD = "#F4A623";
/** Días de holgura tras vencer el plan: igual que el cron grace-period (que pausa al pasar) y Mi suscripción. */
const HOLGURA_DIAS = 5;
const PERIODS = [
  { key: "today", label: "Hoy" },
  { key: "yesterday", label: "Ayer" },
  { key: "week", label: "Esta semana" },
  { key: "month", label: "Este mes" },
  { key: "custom", label: "Rango" },
] as const;

interface DashData {
  period: string; from: string; to: string;
  totalSessions: number; uniqueGuests: number; avgDurationSec: number; birthdaysSaved: number;
  restaurantRanking: { name: string; uniqueGuests: number }[];
  birthdaysByRestaurant: { name: string; count: number }[];
}

interface EcomData {
  overview: {
    totalOrders: number; paidOrders: number; totalRevenue: number;
    avgTicket: number; uniqueCustomers: number; repeatRate: number;
    pickupCount: number; deliveryCount: number;
  };
  byRestaurant: { id: string; name: string; orders: number; revenue: number }[];
  topDishes: { name: string; qty: number; revenue: number; local?: string }[];
}

type VentaLocal = { id: string; name: string; orders: number; revenue: number };

interface BillingRow {
  id: string; name: string; plan: string; subscriptionStatus: string; logo?: string | null; sucursal?: string | null;
  currentPeriodEnd: string | null; lastPaymentAt: string | null; trialEndsAt: string | null;
  billingExempt: boolean; daysLeft: number | null; autoRenew?: boolean; netAmount: number; grossAmount: number; method: string;
  billingRut: string | null;
  items?: string[] | null; lastPayment?: { monto: number | null; tipo: string | null; at: string } | null;
}

interface BillingData {
  restaurants: BillingRow[];
  totalMonthlyRevenue: number;
  /** Lo que de verdad entró este mes (pagos exitosos del plan). Se muestra con IVA (bruto). */
  ingresoMes?: { neto: number; bruto?: number; pagos: number; locales: number; desde: string; lista: { restaurantId: string; nombre: string; sucursal?: string | null; neto: number; bruto?: number; at: string }[] };
}

const card: React.CSSProperties = {
  background: "var(--adm-card)", border: "1px solid var(--adm-card-border)",
  borderRadius: 16, padding: "20px 22px", boxShadow: "var(--adm-card-shadow)",
};

const sectionTitle: React.CSSProperties = {
  fontFamily: F, fontSize: "0.7rem", color: "var(--adm-text3)",
  textTransform: "uppercase", letterSpacing: "0.1em", fontWeight: 700, margin: "0 0 16px",
};

function fmtDate(iso: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("es-CL", { day: "numeric", month: "short", year: "numeric" });
}

function fmtMoney(n: number) {
  return `$${n.toLocaleString("es-CL")}`;
}

function fmtDuration(sec: number) {
  if (!sec) return "—";
  if (sec < 60) return `${sec}s`;
  return `${Math.floor(sec / 60)}m ${sec % 60}s`;
}

function StatCard({ label, value, sub, accent, icon }: { label: string; value: string | number; sub?: string; accent?: string; icon?: string }) {
  return (
    <div style={{ ...card, display: "flex", flexDirection: "column", gap: 4 }}>
      {icon && <span style={{ fontSize: "1.3rem", marginBottom: 2 }}>{icon}</span>}
      <p style={{ fontFamily: F, fontSize: "1.9rem", fontWeight: 800, color: accent || "var(--adm-text)", margin: 0, lineHeight: 1 }}>{value}</p>
      <p style={{ fontFamily: F, fontSize: "0.76rem", color: "var(--adm-text2)", margin: 0 }}>{label}</p>
      {sub && <p style={{ fontFamily: F, fontSize: "0.66rem", color: "var(--adm-text3)", margin: 0 }}>{sub}</p>}
    </div>
  );
}

type Resumen = { total: number; ventas: number; porCanal: { local: number; online: number; apps: number }; serie: number[]; porHora: boolean };

// Caché local del Dashboard (dueño, dic 2026: «que entrar al admin sea instantáneo»): se pinta al tiro lo último que
// se vio y se actualiza por detrás. Solo comodidad: si el navegador no deja guardar, carga normal.
const CK = "qc_adm_dash2:";
function leerCache<T>(k: string): T | null { try { const v = localStorage.getItem(CK + k); return v ? (JSON.parse(v) as T) : null; } catch { return null; } }
function guardarCache(k: string, v: unknown) { try { localStorage.setItem(CK + k, JSON.stringify(v)); } catch { /* sin espacio o bloqueado */ } }

const QUE: Record<string, string> = { today: "hoy", yesterday: "ayer", week: "esta semana", month: "este mes", custom: "en el rango" };
const VS: Record<string, string> = { today: "vs. el mismo día la semana pasada", yesterday: "vs. el mismo día la semana pasada", week: "vs. la semana anterior", month: "vs. los 30 días anteriores", custom: "vs. el período anterior" };

function Curva({ serie, hasta }: { serie: number[]; hasta: number }) {
  const s = serie.slice(0, Math.max(2, hasta));
  const max = Math.max(1, ...s);
  const W = 400, H = 84;
  const pts = s.map((v, i) => [(i / (s.length - 1)) * W, H - 6 - (v / max) * (H - 18)]);
  // Curva suave (Catmull-Rom → Bézier)
  let d = `M${pts[0][0]} ${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
    d += ` C${p1[0] + (p2[0] - p0[0]) / 6} ${p1[1] + (p2[1] - p0[1]) / 6}, ${p2[0] - (p3[0] - p1[0]) / 6} ${p2[1] - (p3[1] - p1[1]) / 6}, ${p2[0]} ${p2[1]}`;
  }
  return (
    <svg className="pu-sp" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
      <defs><linearGradient id="puga" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={GOLD} stopOpacity=".32" /><stop offset="1" stopColor={GOLD} stopOpacity="0" /></linearGradient></defs>
      <path d={`${d} L${W} ${H} L0 ${H}Z`} fill="url(#puga)" />
      <path d={d} fill="none" stroke={GOLD} strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** Arranque del Dashboard (opción A del dueño, dic 2026): lo vendido a través de QuieroComer y el ingreso mensual. */
function Pulso({ parte, period, resumen, prev, billing, data, ov }: { parte: "kpis" | "ingresos"; period: string; resumen: Resumen | null; prev: Resumen | null; billing: BillingData | null; data: DashData | null; ov: EcomData["overview"] | undefined }) {
  const delta = resumen && prev && prev.total > 0 ? Math.round(((resumen.total - prev.total) / prev.total) * 100) : null;
  const ahora = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Santiago" })).getHours() + 1;
  const hasta = resumen ? (resumen.porHora ? (period === "today" ? ahora : 24) : resumen.serie.length) : 0;
  // Mismos grupos que la sección de cobros de abajo.
  const rs = billing?.restaurants || [];
  const esActivo = (r: BillingRow) => r.subscriptionStatus === "ACTIVE" && !r.billingExempt;
  const esVencido = (r: BillingRow) => ["CANCELED", "PAST_DUE", "UNPAID"].includes(r.subscriptionStatus) || (esActivo(r) && r.daysLeft !== null && r.daysLeft <= 0);
  const alDia = rs.filter((r) => esActivo(r) && !esVencido(r)).length;
  const prueba = rs.filter((r) => r.subscriptionStatus === "TRIALING").length;
  const holgura = rs.filter((r) => esVencido(r) && esActivo(r)).length;
  const vencidos = rs.filter((r) => esVencido(r) && !esActivo(r) && r.subscriptionStatus !== "CANCELED").length;
  const pagando = rs.filter(esActivo).length;
  const tot = Math.max(1, alDia + prueba + holgura + vencidos);
  const sk = <span className="pu-sk" />;
  const [verPagos, setVerPagos] = useState(false);
  const [vista, setVista] = useState<"ingresos" | "ventas">("ingresos");
  const hoyDia = Number(new Date().toLocaleDateString("en-US", { day: "numeric", timeZone: "America/Santiago" })) || 1;
  const serieMes = (() => {
    const porDia = Array(hoyDia).fill(0);
    for (const x of billing?.ingresoMes?.lista || []) {
      const d = Number(new Date(x.at).toLocaleDateString("en-US", { day: "numeric", timeZone: "America/Santiago" }));
      if (d >= 1 && d <= hoyDia) porDia[d - 1] += x.bruto ?? x.neto;
    }
    let acc = 0;
    return [0, ...porDia.map((v) => (acc += v))];
  })();
  const mesNombre = new Date().toLocaleDateString("es-CL", { month: "long", timeZone: "America/Santiago" });
  return (<>
    <style>{`
      .pu{display:grid;grid-template-columns:1.35fr 1fr;gap:12px;margin-bottom:12px}
      .pu-c{background:var(--adm-card);border:1px solid var(--adm-card-border);border-radius:18px;box-shadow:var(--adm-card-shadow);padding:20px 22px;min-width:0}
      .pu-g{display:flex;flex-direction:column;padding-bottom:0;overflow:hidden;background:linear-gradient(150deg,rgba(254,172,1,.12) 0%,var(--adm-card) 58%)}
      .pu-k{font-family:${F};font-size:.68rem;font-weight:700;letter-spacing:.09em;text-transform:uppercase;color:var(--adm-text3)}
      .pu-n{font-family:${F};font-size:2.5rem;font-weight:800;letter-spacing:-.035em;line-height:1;margin-top:10px;color:var(--adm-text);font-variant-numeric:tabular-nums}
      .pu-r{display:flex;align-items:center;gap:6px 8px;flex-wrap:wrap;margin-top:8px;font-family:${F};font-size:.78rem;color:var(--adm-text2)}
      .pu-up{color:#16A34A;font-weight:700}.pu-dn{color:#DC2626;font-weight:700}
      .pu-sp{display:block;width:calc(100% + 44px);margin:12px -22px 0;height:78px}
      .pu-ch{display:flex;gap:18px;flex-wrap:wrap;margin-top:14px;font-family:${F};font-size:.74rem;color:var(--adm-text2)}
      .pu-ch b{display:block;font-size:.95rem;color:var(--adm-text);margin-top:2px;font-variant-numeric:tabular-nums}
      .pu-ch i{display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:6px}
      .pu-m .pu-n{font-size:2rem}
      .pu-bar{display:flex;height:10px;border-radius:8px;overflow:hidden;margin-top:16px;gap:2px;background:var(--adm-card-border)}
      .pu-lg{display:grid;grid-template-columns:1fr 1fr;gap:7px 12px;margin-top:12px;font-family:${F};font-size:.76rem;color:var(--adm-text2)}
      .pu-lg b{color:var(--adm-text)}.pu-lg i{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:7px}
      .pu-w{margin-top:14px;padding:9px 12px;border-radius:12px;background:rgba(254,172,1,.12);font-family:${F};font-size:.76rem;color:var(--adm-text);display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;width:100%;border:0;cursor:pointer;text-align:left}
      .pu-w:hover,.pu-w.on{background:rgba(254,172,1,.2)}.pu-w i{font-style:normal;margin-left:4px;color:var(--adm-text3)}
      .pu-wl{margin-top:6px;display:grid;gap:2px;font-family:${F};font-size:.76rem}
      .pu-wl>div{display:flex;justify-content:space-between;gap:10px;align-items:center;padding:7px 12px;border-radius:10px;background:var(--adm-card-border)}
      .pu-wl>div>span:first-child{min-width:0}.pu-wl b{color:var(--adm-text)}.pu-wl small{display:block;color:var(--adm-text3);font-size:.7rem}
      .pu-lk{border:0;background:none;padding:0;font:inherit;color:inherit;cursor:pointer;text-align:left}.pu-lk u{text-decoration:underline dotted;text-underline-offset:3px;color:var(--adm-text)}.pu-lk:hover u,.pu-lk.on u{color:${GOLD}}.pu-lk i{font-style:normal;margin-left:2px;color:var(--adm-text3)}
      .pu-pg{margin-top:10px}
      .pu-wd{flex:none;text-align:right;color:var(--adm-text2)}.pu-wd b{display:block;font-variant-numeric:tabular-nums}
      .pu-rec{display:flex;justify-content:space-between;align-items:baseline;gap:8px;flex-wrap:wrap;margin-top:12px;padding-top:10px;border-top:1px dashed var(--adm-card-border);font-family:${F};font-size:.76rem;color:var(--adm-text3)}
      .pu-rec b{color:var(--adm-text2);font-size:.86rem;font-variant-numeric:tabular-nums}.pu-rec small{font-weight:500;color:var(--adm-text3);font-size:.72rem}
      .pu-one{margin-bottom:20px;display:flex;flex-direction:column}
      .pu-one.pu-g{padding-bottom:0;overflow:hidden}
      .pu-tb{display:flex;gap:22px;margin-bottom:18px;box-shadow:inset 0 -1px 0 var(--adm-card-border)}
      .pu-tb button{position:relative;border:0;background:none;padding:2px 0 11px;font-family:${F};font-size:.86rem;font-weight:600;color:var(--adm-text3);cursor:pointer;white-space:nowrap;transition:color .15s}
      .pu-tb button:hover{color:var(--adm-text2)}
      .pu-tb button.on{color:var(--adm-text);font-weight:700}
      .pu-tb button.on::after{content:"";position:absolute;left:0;right:0;bottom:0;height:3px;border-radius:3px 3px 0 0;background:#FEAC01}
      .pu-de{font-size:.95rem;font-weight:600;letter-spacing:0;color:var(--adm-text3);margin-left:10px}
      
      .pu-mini{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-top:16px}
      .pu-mini>div{background:rgba(255,255,255,.72);border:1px solid var(--adm-card-border);border-radius:14px;padding:11px 13px;font-family:${F};backdrop-filter:blur(6px)}
      .pu-mini small{display:flex;align-items:center;font-size:.72rem;color:var(--adm-text3)}.pu-mini small i{width:7px;height:7px;border-radius:50%;margin-right:6px;flex:none}
      .pu-mini b{display:block;font-size:1.15rem;color:var(--adm-text);margin-top:2px;font-variant-numeric:tabular-nums}
      @media(max-width:700px){.pu-tl{display:none}.pu-tb{flex-wrap:nowrap}.pu-mini{grid-template-columns:1fr 1fr}.pu-de{display:block;margin:6px 0 0;font-size:.85rem}}
      .pu-kp{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin-bottom:20px}
      .pu-kp .pu-c{padding:15px 16px}.pu-kp .pu-n{font-size:1.6rem;margin-top:8px}
      .pu-kp small{display:block;font-family:${F};font-size:.7rem;color:var(--adm-text3);margin-top:5px;line-height:1.35}
      .pu-sk{display:inline-block;width:140px;max-width:70%;height:.8em;border-radius:8px;background:var(--adm-card-border);animation:pusk 1.2s ease-in-out infinite alternate}
      @keyframes pusk{to{opacity:.45}}
      @media(max-width:700px){.pu{grid-template-columns:1fr}.pu-kp{grid-template-columns:1fr 1fr;gap:10px}.pu-kp>.pu-c:last-child{grid-column:1/-1}.pu-n{font-size:2.1rem}}
    `}</style>
    {/* Una sola tarjeta con pestañas (opción B del dueño, dic 2026): lo que cobra QuieroComer y lo que venden los locales. */}
    {/* Va abajo, justo antes de Facturación (dueño, dic 2026); arriba quedan las 4 tarjetas chicas. */}
    {parte === "ingresos" && <div className="pu-c pu-one pu-g">
      <div className="pu-tb" role="tablist">
        <button type="button" role="tab" aria-selected={vista === "ingresos"} className={vista === "ingresos" ? "on" : ""} onClick={() => setVista("ingresos")}>Ingresos<span className="pu-tl"> QuieroComer</span></button>
        <button type="button" role="tab" aria-selected={vista === "ventas"} className={vista === "ventas" ? "on" : ""} onClick={() => setVista("ventas")}>Ventas<span className="pu-tl"> de los locales</span></button>
      </div>
      {vista === "ingresos" ? <>
        {/* Ingreso real: lo que de verdad pagaron este mes, contra lo que entraría si todos pagan (recurrente). */}
        <span className="pu-k">{mesNombre}</span>
        <div className="pu-n">{billing ? (billing.ingresoMes ? fmtMoney(billing.ingresoMes.bruto ?? billing.ingresoMes.neto) : "—") : sk}{billing && <span className="pu-de">IVA incluido</span>}</div>
        <div className="pu-r">{billing && <>
          {billing.ingresoMes && billing.ingresoMes.pagos > 0
            // Se puede tocar para ver qué locales pagaron.
            ? <button type="button" className={`pu-lk${verPagos ? " on" : ""}`} onClick={() => setVerPagos(!verPagos)} aria-expanded={verPagos}><u>{billing.ingresoMes.pagos === 1 ? "1 pago exitoso" : `${billing.ingresoMes.pagos} pagos exitosos`}</u> <i>{verPagos ? "▴" : "▾"}</i></button>
            : <span>sin pagos todavía</span>}
          <span>·</span><span>{pagando} {pagando === 1 ? "local pagando" : "locales pagando"}</span>
        </>}</div>
        {verPagos && billing?.ingresoMes && <div className="pu-wl pu-pg">{[...billing.ingresoMes.lista].sort((a, b) => b.at.localeCompare(a.at)).map((x, i) => (
          <div key={x.restaurantId + x.at + i}><span><b>{x.nombre || "Local"}</b><small>{x.sucursal ? `${x.sucursal} · ` : ""}{new Date(x.at).toLocaleDateString("es-CL", { day: "numeric", month: "long", timeZone: "America/Santiago" })}</small></span><span className="pu-wd"><b>{fmtMoney(x.bruto ?? x.neto)}</b></span></div>
        ))}</div>}
        {billing && <>
          <div className="pu-mini">
            <div><small><i style={{ background: "#22A06B" }} />Al día</small><b>{alDia}</b></div>
            <div><small><i style={{ background: "#8B5CF6" }} />En prueba</small><b>{prueba}</b></div>
            <div><small><i style={{ background: GOLD }} />En holgura</small><b>{holgura}</b></div>
            <div><small><i style={{ background: "#E5484D" }} />Vencidos</small><b>{vencidos}</b></div>
          </div>
        </>}
        {/* Línea del mes: lo cobrado acumulado día a día (pagos exitosos de ingresoMes). */}
        {billing?.ingresoMes && billing.ingresoMes.neto > 0 ? <Curva serie={serieMes} hasta={serieMes.length} /> : <div style={{ height: 18 }} />}
      </> : <>
        <span className="pu-k">Vendido a través de QuieroComer {QUE[period] || ""}</span>
        <div className="pu-n">{resumen ? fmtMoney(resumen.total) : sk}</div>
        <div className="pu-r">
          {delta != null && <span className={delta >= 0 ? "pu-up" : "pu-dn"}>{delta >= 0 ? "▲" : "▼"} {Math.abs(delta)}%</span>}
          {delta != null && <span>{VS[period] || ""}</span>}
          {resumen && <span>{delta != null ? "· " : ""}{resumen.ventas.toLocaleString("es-CL")} ventas</span>}
        </div>
        {resumen && resumen.total > 0 && <div className="pu-ch">
          <div><i style={{ background: GOLD }} />En el local<b>{fmtMoney(resumen.porCanal.local)}</b></div>
          <div><i style={{ background: "#60A5FA" }} />Tienda online<b>{fmtMoney(resumen.porCanal.online)}</b></div>
          {resumen.porCanal.apps > 0 && <div><i style={{ background: "#A78BFA" }} />Apps de delivery<b>{fmtMoney(resumen.porCanal.apps)}</b></div>}
        </div>}
        {resumen && resumen.total > 0 ? <Curva serie={resumen.serie} hasta={hasta} /> : <div style={{ height: 18 }} />}
      </>}
    </div>}
    {parte === "kpis" && <div className="pu-kp">
      <div className="pu-c"><span className="pu-k">📱 Carta QR</span><div className="pu-n">{data ? data.uniqueGuests.toLocaleString("es-CL") : sk}</div><small>{data ? `${data.totalSessions.toLocaleString("es-CL")} sesiones · ${fmtDuration(data.avgDurationSec)} prom.` : " "}</small></div>
      <div className="pu-c"><span className="pu-k">🛒 Tienda online</span><div className="pu-n">{ov ? ov.totalOrders.toLocaleString("es-CL") : sk}</div><small>{ov ? (ov.totalOrders ? `${fmtMoney(ov.totalRevenue)} · ticket ${fmtMoney(Math.round(ov.avgTicket))}` : "Sin pedidos en el período") : " "}</small></div>
      <div className="pu-c"><span className="pu-k">🔁 Vuelven</span><div className="pu-n">{ov ? `${Math.round(ov.repeatRate)}%` : sk}</div><small>{ov ? `de ${ov.uniqueCustomers.toLocaleString("es-CL")} clientes de la tienda` : " "}</small></div>
    </div>}
  </>);
}

type Opinion = { id: string; nombre: string | null; nota: number | null; comentario: string | null; local: string; at: string };
const iniciales = (n: string) => n.replace(/[^\p{L}\p{N} ]/gu, " ").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "·";
function hace(iso: string) {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 60) return m <= 1 ? "recién" : `hace ${m} min`;
  const h = Math.round(m / 60); if (h < 24) return `hace ${h} h`;
  const d = Math.round(h / 24); if (d < 7) return d === 1 ? "ayer" : `hace ${d} días`;
  return new Date(iso).toLocaleDateString("es-CL", { day: "numeric", month: "short", timeZone: "America/Santiago" }).replace(".", "");
}
function Estrellas({ n }: { n: number | null }) {
  if (n == null) return null;
  const r = Math.round(n);
  return <span className="rk-st" aria-label={`${n} de 5`}>{"★★★★★".slice(0, r)}<i>{"★★★★★".slice(r)}</i><b>{String(n).replace(".", ",")}</b></span>;
}

/** Rankings por local (opción A del dueño, dic 2026): una tarjeta con pestañas, sin números ni medallas. */
function Rankings({ data, ecom, ventaLocal, period, rid }: { data: DashData; ecom: EcomData | null; ventaLocal: VentaLocal[] | null; period: string; rid: string }) {
  type Tab = "venta" | "tienda" | "qr" | "encuestas" | "resenas" | "cumple";
  const [tab, setTab] = useState<Tab>("venta");
  const [todos, setTodos] = useState(false);
  const [op, setOp] = useState<{ encuestas: Opinion[]; resenas: Opinion[] } | null>(null);
  useEffect(() => { setOp(null); }, [rid]);
  useEffect(() => {
    if ((tab !== "encuestas" && tab !== "resenas") || op) return;
    fetch(`/api/admin/opiniones${rid ? `?restaurantId=${rid}` : ""}`).then((r) => r.json()).then((d) => setOp({ encuestas: d.encuestas || [], resenas: d.resenas || [] })).catch(() => setOp({ encuestas: [], resenas: [] }));
  }, [tab, op, rid]);
  useEffect(() => { setTodos(false); }, [tab]);
  const q = QUE[period] || "";
  const tabs: [Tab, string][] = [["venta", "Venta total"], ["tienda", "Pedidos tienda"], ["qr", "Visitas carta QR"], ["encuestas", "Encuestas"], ["resenas", "Reseñas carta"], ["cumple", "Cumpleaños"]];
  type Fila = { k: string; n: string; v: number; main: string; sub?: string };
  let filas: Fila[] | null = null, kick = "", total = "", vacio = "";
  if (tab === "venta") {
    filas = ventaLocal ? ventaLocal.map((r) => ({ k: r.id, n: r.name, v: r.revenue, main: fmtMoney(r.revenue), sub: `${r.orders.toLocaleString("es-CL")} ${r.orders === 1 ? "venta" : "ventas"}` })) : null;
    const t = (ventaLocal || []).reduce((a, r) => a + r.revenue, 0), c = (ventaLocal || []).reduce((a, r) => a + r.orders, 0);
    kick = `Venta total ${q} · ${(ventaLocal || []).length} locales`; total = ventaLocal ? `${fmtMoney(t)}` : ""; vacio = "Sin ventas en el período."; if (ventaLocal) kick += ` · ${c.toLocaleString("es-CL")} ventas`;
  } else if (tab === "tienda") {
    const b = ecom?.byRestaurant || [];
    filas = ecom ? b.map((r) => ({ k: r.id, n: r.name, v: r.orders, main: `${r.orders.toLocaleString("es-CL")} ${r.orders === 1 ? "pedido" : "pedidos"}`, sub: fmtMoney(r.revenue) })) : null;
    kick = `Pedidos de la tienda online ${q}`; total = ecom ? `${b.reduce((a, r) => a + r.orders, 0).toLocaleString("es-CL")} pedidos · ${fmtMoney(b.reduce((a, r) => a + r.revenue, 0))}` : ""; vacio = "Sin pedidos de la tienda en el período.";
  } else if (tab === "qr") {
    filas = data.restaurantRanking.map((r, i) => ({ k: r.name + i, n: r.name, v: r.uniqueGuests, main: r.uniqueGuests.toLocaleString("es-CL"), sub: "visitas" }));
    kick = `Personas que abrieron la carta QR ${q}`; total = data.restaurantRanking.reduce((a, r) => a + r.uniqueGuests, 0).toLocaleString("es-CL"); vacio = "Sin visitas en el período.";
  } else if (tab === "cumple") {
    const b = data.birthdaysByRestaurant || [];
    filas = b.map((r, i) => ({ k: r.name + i, n: r.name, v: r.count, main: r.count.toLocaleString("es-CL"), sub: r.count === 1 ? "cumpleaños" : "cumpleaños" }));
    kick = `Cumpleaños guardados ${q}`; total = b.reduce((a, r) => a + r.count, 0).toLocaleString("es-CL"); vacio = "Sin cumpleaños guardados en el período.";
  }
  const max = Math.max(1, ...(filas || []).map((f) => f.v));
  const lista = tab === "encuestas" ? op?.encuestas : tab === "resenas" ? op?.resenas : null;
  const LIM = 8;
  return (
    <div className="pu-c pu-g rk">
      <style>{`
        .rk{margin-bottom:20px;padding-bottom:14px}
        .rk .pu-tb{flex-wrap:nowrap;overflow-x:auto;overflow-y:hidden;scrollbar-width:none;margin:0 -22px 16px;padding:0 22px}.rk .pu-tb::-webkit-scrollbar{display:none}
        .rk .pu-tb button{flex:none}
        .rk-tot{font-family:${F};font-size:1.9rem;font-weight:800;letter-spacing:-.03em;color:var(--adm-text);margin:8px 0 14px;font-variant-numeric:tabular-nums}
        .rk-l{display:flex;flex-direction:column;gap:2px}
        .rk-r{display:flex;align-items:center;gap:12px;padding:9px 10px;border-radius:12px;font-family:${F}}
        .rk-r.top{background:rgba(254,172,1,.12)}
        .rk-av{width:34px;height:34px;border-radius:10px;background:#FFF4D6;color:#A86E00;display:grid;place-items:center;font-weight:800;font-size:.75rem;flex:none;box-shadow:inset 0 0 0 1px #F7DD9A}
        .rk-n{flex:1;min-width:0}.rk-n b{display:block;font-size:.88rem;font-weight:600;color:var(--adm-text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .rk-bar{height:5px;border-radius:9px;background:rgba(0,0,0,.06);margin-top:6px;overflow:hidden}.rk-bar i{display:block;height:100%;border-radius:9px;background:linear-gradient(90deg,#FEAC01,#F59E0B)}
        .rk-v{text-align:right;flex:none}.rk-v b{display:block;font-size:.92rem;color:var(--adm-text);font-variant-numeric:tabular-nums}.rk-v small{font-size:.72rem;color:var(--adm-text3)}
        .rk-mas{border:0;background:none;font-family:${F};font-size:.8rem;font-weight:700;color:#C98500;cursor:pointer;padding:8px 10px 0}
        .rk-e{font-family:${F};font-size:.82rem;color:var(--adm-text3);padding:18px 10px}
        .rk-o{display:flex;gap:12px;padding:12px 10px;border-radius:12px;font-family:${F}}.rk-o+.rk-o{border-top:1px solid var(--adm-card-border)}
        .rk-ob{flex:1;min-width:0}.rk-oh{display:flex;align-items:baseline;justify-content:space-between;gap:10px;flex-wrap:wrap}
        .rk-oh b{font-size:.88rem;color:var(--adm-text)}.rk-oh small{font-size:.72rem;color:var(--adm-text3);white-space:nowrap}
        .rk-ol{font-size:.74rem;color:var(--adm-text3);margin-top:1px}
        .rk-oc{margin-top:6px;font-size:.84rem;color:var(--adm-text2);line-height:1.45;background:rgba(255,255,255,.7);border:1px solid var(--adm-card-border);border-radius:10px;padding:8px 11px}
        .rk-st{color:#FEAC01;font-size:.85rem;letter-spacing:1px;white-space:nowrap}.rk-st i{font-style:normal;color:rgba(0,0,0,.12)}.rk-st b{color:var(--adm-text);font-size:.8rem;margin-left:6px;letter-spacing:0}
        .rk-st.mal{color:#E5484D}
      `}</style>
      <div className="pu-tb" role="tablist">
        {tabs.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      {tab !== "encuestas" && tab !== "resenas" && <>
        <span className="pu-k">{kick}</span>
        <div className="rk-tot">{total || <span className="pu-sk" />}</div>
        {filas === null ? <p className="rk-e">Calculando…</p> : filas.length === 0 ? <p className="rk-e">{vacio}</p> : <div className="rk-l">
          {(todos ? filas : filas.slice(0, LIM)).map((f, i) => (
            <div key={f.k} className={`rk-r${i === 0 ? " top" : ""}`}>
              <span className="rk-av">{iniciales(f.n)}</span>
              <div className="rk-n"><b title={f.n}>{f.n}</b><div className="rk-bar"><i style={{ width: `${Math.max(2, (f.v / max) * 100)}%`, opacity: i === 0 ? 1 : 0.75 }} /></div></div>
              <div className="rk-v"><b>{f.main}</b>{f.sub && <small>{f.sub}</small>}</div>
            </div>
          ))}
          {filas.length > LIM && <button type="button" className="rk-mas" onClick={() => setTodos(!todos)}>{todos ? "Ver menos ▴" : `Ver los ${filas.length} ▾`}</button>}
        </div>}
      </>}
      {(tab === "encuestas" || tab === "resenas") && <>
        <span className="pu-k">{tab === "encuestas" ? "Últimas encuestas de la tienda online" : "Últimas reseñas privadas de la carta"}</span>
        {lista && lista.length > 0 && (() => { const ns = lista.map((o) => o.nota).filter((n): n is number => n != null); const p = ns.length ? Math.round((ns.reduce((a, b) => a + b, 0) / ns.length) * 10) / 10 : null; return <div className="rk-tot">{p != null ? <>{String(p).replace(".", ",")} <span style={{ fontSize: "1rem", color: "#FEAC01" }}>★</span> <span style={{ fontSize: ".85rem", fontWeight: 600, color: "var(--adm-text3)", letterSpacing: 0 }}>promedio de las últimas {lista.length}</span></> : "—"}</div>; })()}
        {!lista ? <p className="rk-e">Cargando…</p> : lista.length === 0 ? <p className="rk-e">{tab === "encuestas" ? "Todavía no hay encuestas respondidas." : "Todavía no hay reseñas."}</p> : <div className="rk-l" style={{ gap: 0 }}>
          {(todos ? lista : lista.slice(0, LIM)).map((o) => (
            <div key={o.id} className="rk-o">
              <span className="rk-av">{iniciales(o.nombre || o.local)}</span>
              <div className="rk-ob">
                <div className="rk-oh"><b>{o.nombre || "Cliente"}</b><Estrellas n={o.nota} /></div>
                <div className="rk-ol">{o.local} · {hace(o.at)}</div>
                {o.comentario && <div className="rk-oc">«{o.comentario}»</div>}
              </div>
            </div>
          ))}
          {lista.length > LIM && <button type="button" className="rk-mas" onClick={() => setTodos(!todos)}>{todos ? "Ver menos ▴" : `Ver las ${lista.length} ▾`}</button>}
        </div>}
      </>}
    </div>
  );
}

function BarList({ items }: { items: { label: string; value: number; sub?: string; value2?: string }[] }) {
  const max = items[0]?.value || 1;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {items.map((item, i) => (
        <div key={i}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: item.sub ? 1 : 5 }}>
            <span style={{ fontFamily: F, fontSize: "0.82rem", color: "var(--adm-text)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 }}>{item.label}</span>
            <span style={{ display: "flex", alignItems: "baseline", gap: 8, flexShrink: 0 }}>
              <span style={{ fontFamily: F, fontSize: "0.82rem", color: GOLD, fontWeight: 700 }}>{item.value}</span>
              {item.value2 && <span style={{ fontFamily: F, fontSize: "0.68rem", color: "var(--adm-text3)", fontWeight: 600 }}>{item.value2}</span>}
            </span>
          </div>
          {item.sub && <div style={{ fontFamily: F, fontSize: "0.68rem", color: "var(--adm-text3)", marginBottom: 5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.sub}</div>}
          <div style={{ height: 5, borderRadius: 3, background: "var(--adm-card-border)", overflow: "hidden" }}>
            <div style={{ width: `${Math.min((item.value / max) * 100, 100)}%`, height: "100%", borderRadius: 3, background: i === 0 ? GOLD : `rgba(244,166,35,${Math.max(0.2, 0.7 - i * 0.06)})` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

const STATUS_CONFIG: Record<string, { label: string; color: string; bg: string }> = {
  ACTIVE:    { label: "Activo",    color: "#4ade80", bg: "rgba(74,222,128,0.1)" },
  TRIALING:  { label: "Trial",     color: "#60a5fa", bg: "rgba(96,165,250,0.1)" },
  CANCELED:  { label: "Cancelado", color: "#f87171", bg: "rgba(248,113,113,0.1)" },
  PAST_DUE:  { label: "Vencido",   color: "#fb923c", bg: "rgba(251,146,60,0.1)" },
  UNPAID:    { label: "Sin pagar", color: "#fbbf24", bg: "rgba(251,191,36,0.1)" },
  NONE:      { label: "Sin plan",  color: "#888",    bg: "rgba(136,136,136,0.1)" },
};

const PLAN_COLOR: Record<string, string> = {
  PREMIUM: "#a855f7", GOLD: "#F4A623", SILVER: "#94a3b8", FREE: "#888",
};

const ESTADO: Record<string, [string, string]> = {
  ACTIVE: ["Al día", "ok"], TRIALING: ["En prueba", "pr"], PAST_DUE: ["Vencido", "mal"], UNPAID: ["Sin pagar", "mal"], CANCELED: ["Cancelado", "off"], NONE: ["Sin plan", "off"],
};
const fechaCorta = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("es-CL", { day: "numeric", month: "short" }).replace(".", "") : "—");

// Facturación (dueño, dic 2026): lo que paga cada local, con IVA incluido. Nada de neto.
/** Logo del local en la tabla de facturación; si no tiene o no carga, la inicial. */
function LogoFx({ src, nombre }: { src?: string | null; nombre: string }) {
  const [mal, setMal] = useState(false);
  if (src && !mal) return <span className="fx-av fx-avi"><img src={src} alt="" onError={() => setMal(true)} /></span>;
  return <span className="fx-av">{nombre.trim()[0]?.toUpperCase()}</span>;
}

function BillingSection({ data }: { data: BillingData }) {
  const [tab, setTab] = useState<"activos" | "trial" | "holgura" | "vencidos" | "todos">("activos");
  const esActivo = (r: BillingRow) => r.subscriptionStatus === "ACTIVE" && !r.billingExempt;
  const esVencido = (r: BillingRow) => ["CANCELED", "PAST_DUE", "UNPAID"].includes(r.subscriptionStatus) || (esActivo(r) && r.daysLeft !== null && r.daysLeft <= 0);
  const grupos = {
    activos: data.restaurants.filter(esActivo),
    trial: data.restaurants.filter((r) => r.subscriptionStatus === "TRIALING"),
    // En holgura: plan activo con el período vencido (aún no se corta). Vencidos: los demás atrasados o cancelados.
    holgura: data.restaurants.filter((r) => esVencido(r) && esActivo(r)),
    vencidos: data.restaurants.filter((r) => esVencido(r) && !esActivo(r)),
    todos: data.restaurants,
  };
  // Orden (dueño, dic 2026): por defecto los que vencen primero arriba y los que ya renovaron abajo. Se cambia
  // tocando «Vence» o «Monto» (otro toque invierte el sentido). Sin fecha o bonificados van siempre al final.
  const [orden, setOrden] = useState<{ col: "dias" | "monto"; asc: boolean }>({ col: "dias", asc: true });
  const ordenar = (col: "dias" | "monto") => setOrden((o) => (o.col === col ? { col, asc: !o.asc } : { col, asc: col === "dias" }));
  const rows = [...grupos[tab]].sort((a, b) => {
    const va = orden.col === "dias" ? (a.billingExempt ? null : a.daysLeft) : (a.billingExempt ? null : a.grossAmount);
    const vb = orden.col === "dias" ? (b.billingExempt ? null : b.daysLeft) : (b.billingExempt ? null : b.grossAmount);
    if (va === null || va === undefined) return vb === null || vb === undefined ? 0 : 1;
    if (vb === null || vb === undefined) return -1;
    return orden.asc ? va - vb : vb - va;
  });
  // Flecha simple (dueño, dic 2026: «nada de ↕»): tenue si la columna no ordena; hacia arriba o abajo según el sentido.
  const flecha = (col: "dias" | "monto") => (
    <svg className={`fx-fl${orden.col === col ? " on" : ""}${orden.col === col && orden.asc ? " up" : ""}`} width="11" height="11" viewBox="0 0 12 12" aria-hidden="true">
      <path d="M6 2v8M2.5 6.5 6 10l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
  const activos = grupos.activos;
  const totalMes = activos.reduce((s, r) => s + r.grossAmount, 0);
  const porVencer = activos.filter((r) => r.daysLeft !== null && r.daysLeft > 0 && r.daysLeft <= 5).length;
  const promedio = activos.length ? Math.round(totalMes / activos.length) : 0;

  return (
    <div className="fx">
      <style>{`
        .fx{background:var(--adm-card);border:1px solid var(--adm-card-border);border-radius:20px;box-shadow:var(--adm-card-shadow);margin-bottom:20px;overflow:hidden;font-family:${F}}
        .fx-top{display:flex;flex-wrap:wrap;gap:18px;align-items:flex-end;justify-content:space-between;padding:22px 24px 18px;background:linear-gradient(180deg,rgba(254,172,1,.09),transparent)}
        .fx-t{display:flex;align-items:center;gap:12px}.fx-ic{width:40px;height:40px;border-radius:12px;background:#FFF4D6;color:#A86E00;box-shadow:inset 0 0 0 1px #F7DD9A;display:grid;place-items:center;font-size:19px}
        .fx-t h3{margin:0;font-size:1.05rem;font-weight:800;color:var(--adm-text)}.fx-t small{display:block;font-size:.76rem;color:var(--adm-text3);margin-top:2px}
        .fx-kp{display:flex;gap:10px;flex-wrap:wrap}
        .fx-k{background:var(--adm-card);border:1px solid var(--adm-card-border);border-radius:14px;padding:10px 14px;min-width:120px}
        .fx-k span{display:block;font-size:.68rem;font-weight:700;color:var(--adm-text3);text-transform:uppercase;letter-spacing:.06em}
        .fx-k b{display:block;font-size:1.05rem;font-weight:800;color:var(--adm-text);margin-top:3px;font-variant-numeric:tabular-nums}
        .fx-k.big{border-color:#FEAC01;box-shadow:0 0 0 3px rgba(254,172,1,.12)}.fx-k.big b{font-size:1.45rem;letter-spacing:-.5px}
        .fx-k.warn b{color:#C2410C}
        .fx-tabs{display:flex;gap:4px;margin:0 24px 6px;padding:4px;background:var(--adm-select-bg,#F3F1EC);border-radius:12px;width:max-content;max-width:calc(100% - 48px);overflow-x:auto}
        .fx-tabs button{border:0;background:none;padding:7px 14px;border-radius:9px;font:inherit;font-size:.8rem;font-weight:600;color:var(--adm-text3);cursor:pointer;white-space:nowrap}
        .fx-tabs button.on{background:var(--adm-card);color:var(--adm-text);box-shadow:0 1px 2px rgba(0,0,0,.08),0 0 0 1px var(--adm-card-border)}
        .fx-tabs i{font-style:normal;opacity:.6;margin-left:4px}
        .fx-l{padding:6px 12px 12px}
        .fx-r{display:grid;grid-template-columns:minmax(0,1fr) 220px 210px;gap:20px;align-items:center;padding:14px 14px;border-radius:0}
        a.fx-r{color:inherit;text-decoration:none;cursor:pointer}.fx-r+.fx-r{border-top:1px solid var(--adm-card-border)}.fx-r:hover{background:var(--adm-select-bg,#FAF8F5);border-radius:12px}.fx-r:hover+.fx-r{border-top-color:transparent}
        .fx-avi{background:#fff!important;border:1px solid var(--adm-card-border);overflow:hidden}.fx-avi img{width:100%;height:100%;object-fit:cover}
        .fx-n b small{font-weight:500;color:var(--adm-text3);font-size:.82rem}
        .fx-n .fx-mods{margin-top:4px;font-size:.74rem;color:var(--adm-text3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.fx-n .fx-mods b{display:inline;font-size:inherit;font-weight:700;color:var(--adm-text2)}
        .fx-n{display:flex;gap:12px;align-items:center;min-width:0}
        .fx-av{flex:none;width:42px;height:42px;border-radius:12px;background:#FFF4D6;color:#A86E00;display:grid;place-items:center;font-weight:800;font-size:.95rem}
        .fx-n>div{min-width:0}.fx-n b{display:block;font-size:.92rem;color:var(--adm-text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .fx-ch{display:flex;gap:4px;flex-wrap:nowrap;overflow:hidden;margin-top:6px}.fx-ch span{font-size:.68rem;font-weight:600;color:var(--adm-text2);background:var(--adm-select-bg,#F5F3EF);border-radius:6px;padding:3px 7px;white-space:nowrap}
        .fx-st{display:flex;flex-direction:column;gap:6px;min-width:0}
        .fx-p{display:inline-flex;width:max-content;font-size:.7rem;font-weight:700;padding:3px 9px;border-radius:999px}
        .fx-p.ok{background:#ECFDF3;color:#15803D}.fx-p.pr{background:#EFF6FF;color:#1D4ED8}.fx-p.mal{background:#FEF2F2;color:#B91C1C}.fx-p.off{background:#F5F5F4;color:#78716C}.fx-p.bo{background:#FAEBFC;color:#86198F}
        .fx-v{font-size:.74rem;color:var(--adm-text3)}.fx-v.u{color:#C2410C;font-weight:700}
        .fx-bar{height:4px;border-radius:9px;background:var(--adm-select-bg,#F3F1EC);overflow:hidden;max-width:160px}.fx-bar i{display:block;height:100%;background:#FEAC01;border-radius:9px}.fx-bar i.u{background:#F97316}.fx-bar i.x{background:#FCA5A5}.fx-st{align-items:flex-start}@media(min-width:761px){.fx-st .fx-bar{width:100%;max-width:200px}}
        .fx-m{text-align:right}.fx-m b{display:block;font-size:1.12rem;font-weight:800;color:var(--adm-text);font-variant-numeric:tabular-nums;letter-spacing:-.3px}.fx-m b small{font-size:.7rem;font-weight:600;color:var(--adm-text3);margin-left:2px}
        .fx-m span{display:block;font-size:.7rem;color:var(--adm-text3);margin-top:3px;white-space:nowrap}.fx-m em{font-style:normal;font-weight:700;color:#A86E00}
        .fx-hd{display:grid;grid-template-columns:minmax(0,1fr) 220px 210px;gap:20px;align-items:center;padding:6px 14px 8px;border-bottom:1px solid var(--adm-card-border)}
        .fx-hd>span,.fx-hd button{font:inherit;font-size:.68rem;font-weight:700;color:var(--adm-text3);text-transform:uppercase;letter-spacing:.06em}
        .fx-hd button{border:0;background:none;padding:4px 0;cursor:pointer;text-align:left;display:flex;align-items:baseline;gap:6px;white-space:nowrap}.fx-hd button.r{justify-content:flex-end;text-align:right}
        .fx-hd button:hover,.fx-hd button.on{color:#A86E00}.fx-hd button{align-items:center}.fx-fl{flex:none;opacity:.35;transition:transform .15s}.fx-fl.on{opacity:1}.fx-fl.up{transform:rotate(180deg)}.fx-hd small{font-size:.66rem;font-weight:500;text-transform:none;letter-spacing:0;color:var(--adm-text3)}
        .fx-e{padding:26px;text-align:center;color:var(--adm-text3);font-size:.85rem}
        @media(max-width:760px){.fx-top{padding:18px 16px 14px}.fx-kp{width:100%;display:grid!important;grid-template-columns:1fr 1fr;gap:8px}.fx-k{flex:1;min-width:0}.fx-tabs{margin:0 16px 6px;max-width:calc(100% - 32px)}.fx-l{padding:4px 6px 10px}
          .fx-r{grid-template-columns:minmax(0,1fr) auto;grid-template-areas:"n m" "s s";gap:10px 12px;padding:14px 10px}.fx-n{grid-area:n}.fx-m{grid-area:m}.fx-st{grid-area:s;flex-direction:row;align-items:center;flex-wrap:wrap;gap:8px}.fx-bar{flex:1;min-width:80px}
          .fx-hd{display:flex;gap:16px;padding:6px 10px 8px}.fx-hd>span{display:none}.fx-hd small{display:none}}
      `}</style>
      <div className="fx-top">
        <div className="fx-t"><span className="fx-ic">💳</span><div><h3>Facturación</h3><small>Lo que paga cada local al mes, IVA incluido</small></div></div>
        <div className="fx-kp">
          <div className="fx-k big"><span>Ingresos esperados del mes</span><b>{fmtMoney(totalMes)}</b></div>
          <div className="fx-k"><span>Pagando</span><b>{activos.length}</b></div>
          <div className="fx-k"><span>Promedio</span><b>{fmtMoney(promedio)}</b></div>
          <div className={`fx-k${porVencer ? " warn" : ""}`}><span>Vencen en 5 días</span><b>{porVencer}</b></div>
        </div>
      </div>
      <div className="fx-tabs" role="tablist">
        {([["activos", "Pagando"], ["trial", "En prueba"], ["holgura", "En holgura"], ["vencidos", "Vencidos"], ["todos", "Todos"]] as [typeof tab, string][]).map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{l}<i>{grupos[k].length}</i></button>
        ))}
      </div>
      {rows.length === 0 ? <p className="fx-e">Sin locales en esta lista.</p> : (
        <div className="fx-l">
          <div className="fx-hd">
            <span>Local</span>
            <button type="button" className={orden.col === "dias" ? "on" : ""} onClick={() => ordenar("dias")} title={orden.col === "dias" && orden.asc ? "Primero los que vencen antes" : "Primero los que tienen más días"}>
              Vence{flecha("dias")}<small>{orden.col === "dias" ? (orden.asc ? "primero los que vencen" : "primero los renovados") : ""}</small>
            </button>
            <button type="button" className={`r${orden.col === "monto" ? " on" : ""}`} onClick={() => ordenar("monto")}>
              Monto{flecha("monto")}<small>{orden.col === "monto" ? (orden.asc ? "menor primero" : "mayor primero") : ""}</small>
            </button>
          </div>
          {rows.map((r) => {
            const enHolgura = !r.billingExempt && esVencido(r) && r.subscriptionStatus === "ACTIVE";
            // Holgura: HOLGURA_DIAS desde el vencimiento (mismo plazo que el cron grace-period, que la pausa al pasar).
            const finH = enHolgura && r.currentPeriodEnd ? new Date(new Date(r.currentPeriodEnd).getTime() + HOLGURA_DIAS * 864e5) : null;
            const qh = finH ? Math.ceil((finH.getTime() - Date.now()) / 864e5) : null;
            const lblH = r.autoRenew || qh === null ? "En holgura" : qh > 1 ? `En holgura · quedan ${qh} días` : qh === 1 ? "En holgura · último día" : "Holgura terminada";
            const [lbl, cls] = r.billingExempt ? ["Bonificado", "bo"] : enHolgura ? [lblH, "mal"] : ESTADO[r.subscriptionStatus] || ESTADO.NONE;
            const dl = r.daysLeft;
            const urg = dl !== null && dl <= 5;
            const fin = r.currentPeriodEnd || r.trialEndsAt;
            return (
              // Clic en el local → su ficha en Clientes, pestaña «Plan y cobro» (dueño, dic 2026).
              <a key={r.id} className="fx-r" href={`/admin/lifecycle?cliente=${encodeURIComponent(r.id)}&pestana=plan`} title={`Ver ficha de ${r.name}`}>
                <div className="fx-n">
                  <LogoFx src={r.logo} nombre={r.name} />
                  <div><b title={r.name}>{r.name}{r.sucursal && <small> · {r.sucursal}</small>}</b>
                  </div>
                </div>
                <div className="fx-st">
                  <span className={`fx-p ${cls}`}>{lbl}</span>
                  {!r.billingExempt && fin && <>
                    <span className={`fx-v${urg ? " u" : ""}`}>{dl !== null && dl <= 0 ? `Venció el ${fechaCorta(fin)}${enHolgura ? (r.autoRenew ? " · Flow reintenta el cobro" : finH && qh !== null && qh > 0 ? ` · se pausa el ${fechaCorta(finH.toISOString())}` : " · se pausa hoy") : ""}` : `Vence el ${fechaCorta(fin)}${dl !== null ? ` · ${dl} ${dl === 1 ? "día" : "días"}` : ""}`}</span>
                    {dl !== null && <div className="fx-bar"><i className={dl <= 0 ? "x" : urg ? "u" : ""} style={{ width: dl <= 0 ? (enHolgura && !r.autoRenew && qh !== null ? `${Math.max(4, Math.min(100, (qh / HOLGURA_DIAS) * 100))}%` : "100%") : `${Math.min(100, (dl / 30) * 100)}%` }} /></div>}
                  </>}
                </div>
                <div className="fx-m">
                  {r.billingExempt ? <b style={{ color: "var(--adm-text3)" }}>$0</b> : <b>{fmtMoney(r.grossAmount)}<small>/mes</small></b>}
                  {r.lastPayment?.monto != null
                    ? <span>Pagó <em>{fmtMoney(r.lastPayment.monto)}</em> · {fechaCorta(r.lastPayment.at)}{r.method !== "—" ? ` · ${r.method}` : ""}</span>
                    : <span>Sin pagos aún</span>}
                </div>
              </a>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function AdminDashboard() {
  const { restaurants, isSuper, loading: sessionLoading, selectedRestaurantId } = useAdminSession();
  const [filterRestaurant, setFilterRestaurant] = useState("");
  const [period, setPeriod] = useState<string>("today");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [data, setData] = useState<DashData | null>(null);
  const [billing, setBilling] = useState<BillingData | null>(null);
  const [ecom, setEcom] = useState<EcomData | null>(null);
  const [ventaLocal, setVentaLocal] = useState<VentaLocal[] | null>(null);
  const [resumen, setResumen] = useState<Resumen | null>(null);
  const [prev, setPrev] = useState<Resumen | null>(null);
  const [loading, setLoading] = useState(true);
  const pedido = useRef(0);

  // Calcula fecha inicio del período en hora Chile (igual que el dashboard API)
  const getPeriodSince = () => {
    const chileNow = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Santiago" }));
    const ymd = `${chileNow.getFullYear()}-${String(chileNow.getMonth() + 1).padStart(2, "0")}-${String(chileNow.getDate()).padStart(2, "0")}`;
    const todayStart = new Date(ymd + "T00:00:00.000-03:00");
    switch (period) {
      case "today": return todayStart.toISOString();
      case "yesterday": return new Date(todayStart.getTime() - 86400000).toISOString();
      case "week": return new Date(todayStart.getTime() - 7 * 86400000).toISOString();
      case "month": return new Date(todayStart.getTime() - 30 * 86400000).toISOString();
      case "custom": return customFrom ? new Date(customFrom).toISOString() : new Date(todayStart.getTime() - 7 * 86400000).toISOString();
      default: return todayStart.toISOString();
    }
  };

  // Carga del Dashboard (dueño, dic 2026: «que cargue solo una vez y rápido, sin números que cambian encima»):
  //  · Todo se pide EN PARALELO (antes la comparación esperaba a la venta por local) y se pinta de UNA vez.
  //  · Lo guardado de la visita anterior solo se muestra si tiene menos de 3 minutos (casi seguro igual a lo nuevo);
  //    si es más viejo, se espera lo nuevo con la carga en vez de mostrar números que después saltan.
  const FRESCO = 3 * 60_000;
  const fetchData = useCallback(() => {
    if (sessionLoading) return;
    const rid = isSuper ? filterRestaurant : selectedRestaurantId;
    type Snap = { t?: number; data?: DashData; ecom?: EcomData | null; ventaLocal?: VentaLocal[]; resumen?: Resumen | null; prev?: Resumen | null; billing?: BillingData | null };
    const key = `${isSuper ? "s" : "o"}|${period}|${rid || ""}|${customFrom}|${customTo}`;
    const n = ++pedido.current;
    const vivo = () => n === pedido.current; // si cambiaste de período, las respuestas viejas no pisan las nuevas
    const conCache = period !== "custom";
    const snap = conCache ? leerCache<Snap>(key) : null;
    const pintar = (x: Snap) => {
      if (x.data) setData(x.data);
      setEcom(x.ecom ?? null); setVentaLocal(x.ventaLocal ?? null); setResumen(x.resumen ?? null); setPrev(x.prev ?? null);
      if (x.billing) setBilling(x.billing);
    };
    if (snap?.data && snap.t && Date.now() - snap.t < FRESCO) { pintar(snap); setLoading(false); }
    else setLoading(true);

    const json = (u: string) => fetch(u).then(r => r.json()).catch(() => null);
    const params = new URLSearchParams();
    if (rid) params.set("restaurantId", rid);
    params.set("period", period);
    if (period === "custom" && customFrom) params.set("from", customFrom);
    if (period === "custom" && customTo) params.set("to", customTo);
    params.set("mode", "admin");
    const pDash = json(`/api/admin/dashboard?${params}`);

    let pEcom: Promise<unknown> = Promise.resolve(null), pVentas: Promise<unknown> = Promise.resolve(null), pPrev: Promise<unknown> = Promise.resolve(null), pBill: Promise<unknown> = Promise.resolve(null);
    if (isSuper) {
      const ecomParams = new URLSearchParams();
      ecomParams.set("since", getPeriodSince());
      if (rid) ecomParams.set("restaurantId", rid);
      pEcom = json(`/api/admin/ecommerce-dashboard?${ecomParams}`);
      const since = new Date(getPeriodSince());
      let until: Date | null = null;
      if (period === "yesterday") until = new Date(since.getTime() + 86400000 - 1);
      else if (period === "custom" && customTo) until = new Date(customTo + "T23:59:59.999-03:00");
      const vParams = new URLSearchParams(ecomParams);
      if (until) vParams.set("until", until.toISOString());
      pVentas = json(`/api/admin/ventas-por-local?${vParams}`);
      // Comparación: misma ventana desplazada (hoy/ayer/semana → 7 días; mes → 30; rango → su largo).
      const fin = until ?? new Date(Math.floor(Date.now() / 60000) * 60000); // al minuto: la caché del servidor sirve
      const shift = period === "month" ? 30 * 86400000 : period === "custom" ? Math.max(86400000, fin.getTime() - since.getTime()) : 7 * 86400000;
      const pParams = new URLSearchParams();
      pParams.set("since", new Date(since.getTime() - shift).toISOString());
      pParams.set("until", new Date(fin.getTime() - shift).toISOString());
      if (rid) pParams.set("restaurantId", rid);
      pPrev = json(`/api/admin/ventas-por-local?${pParams}`);
      pBill = json("/api/admin/billing");
    }
    Promise.all([pDash, pEcom, pVentas, pPrev, pBill]).then(([d, e, v, pv, b]) => {
      const dd = d as (DashData & { error?: string }) | null, ee = e as (EcomData & { error?: string }) | null;
      const vv = v as { error?: string; ventaTotalPorLocal?: VentaLocal[]; resumen?: Resumen } | null;
      const pp = pv as { resumen?: Resumen } | null, bb = b as (BillingData & { error?: string }) | null;
      const x: Snap = {
        t: Date.now(),
        data: dd && !dd.error ? dd : snap?.data,
        ecom: ee && !ee.error ? ee : null,
        ventaLocal: vv && !vv.error && Array.isArray(vv.ventaTotalPorLocal) ? vv.ventaTotalPorLocal : [],
        resumen: vv?.resumen ?? null, prev: pp?.resumen ?? null,
        billing: bb && !bb.error ? bb : snap?.billing ?? null,
      };
      if (conCache && x.data) guardarCache(key, x);
      if (!vivo()) return;
      pintar(x); setLoading(false);
    });
  }, [sessionLoading, isSuper, filterRestaurant, selectedRestaurantId, period, customFrom, customTo]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { fetchData(); }, [fetchData]);

  if (loading || sessionLoading) {
    return (
      <div style={{ padding: 80, display: "flex", justifyContent: "center" }}>
        <div style={{ width: 32, height: 32, border: "3px solid #F4A623", borderTopColor: "transparent", borderRadius: "50%", animation: "qcSpin 0.8s linear infinite" }} />
        <style>{`@keyframes qcSpin { to { transform: rotate(360deg) } }`}</style>
      </div>
    );
  }

  if (!data) {
    return <div style={{ padding: 40, textAlign: "center" }}><p style={{ fontFamily: F, color: "var(--adm-text2)" }}>Sin datos disponibles</p></div>;
  }

  const periodLabel = PERIODS.find(p => p.key === period)?.label || period;
  const ov = ecom?.overview;

  return (
    <div style={{ maxWidth: 900, margin: "0 auto", padding: "0 0 40px", overflowX: "hidden" }}>
      <style>{`
        @media (max-width: 600px) {
          .adm-stat-cards { grid-template-columns: repeat(2, 1fr) !important; gap: 10px !important; }
          .adm-dh { flex-direction: column; align-items: stretch !important; gap: 12px !important; margin-bottom: 14px !important; }
          .adm-dh-c { flex-wrap: nowrap !important; width: 100%; }
          .adm-dh-c select { flex: 1; min-width: 0; width: auto !important; height: 40px; font-size: 0.85rem !important; }
          .adm-dh-c button { width: 40px !important; height: 40px !important; flex: none; }
          .adm-per { flex-wrap: nowrap !important; overflow-x: auto; scrollbar-width: none; margin: 0 -16px 16px !important; padding: 0 16px; }
          .adm-per::-webkit-scrollbar { display: none; }
          .adm-per button { flex: none; white-space: nowrap; padding: 7px 14px !important; }
        }
      `}</style>

      {/* ── Header ── */}
      <div className="adm-dh" style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 10, marginBottom: 22 }}>
        <div>
          <h1 style={{ fontFamily: F, fontSize: "1.5rem", color: "var(--adm-text)", margin: 0, fontWeight: 800 }}>Dashboard</h1>
          <p style={{ fontFamily: F, fontSize: "0.75rem", color: "var(--adm-text3)", margin: "3px 0 0" }}>{periodLabel} · {new Date(data.from).toLocaleDateString("es-CL", { day: "numeric", month: "short" })} → {new Date(data.to).toLocaleDateString("es-CL", { day: "numeric", month: "short" })}</p>
        </div>
        <div className="adm-dh-c" style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
          {isSuper && (
            <BuscadorLocal locales={restaurants} value={filterRestaurant} onChange={setFilterRestaurant} font={F} />
          )}
          <button onClick={fetchData} title="Actualizar"
            style={{ width: 34, height: 34, borderRadius: 10, border: "1px solid var(--adm-card-border)", background: "var(--adm-select-bg)", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", color: "var(--adm-text3)", fontSize: "1rem" }}>
            ↻
          </button>
        </div>
      </div>

      {/* ── Period selector ── */}
      <div className="adm-per" style={{ display: "flex", gap: 6, marginBottom: 20, flexWrap: "wrap" }}>
        {PERIODS.map(p => (
          <button key={p.key} onClick={() => setPeriod(p.key)} style={{
            padding: "6px 16px", borderRadius: 999, cursor: "pointer",
            border: period === p.key ? `1.5px solid ${GOLD}` : "1.5px solid var(--adm-card-border)",
            background: period === p.key ? "rgba(244,166,35,0.12)" : "transparent",
            color: period === p.key ? GOLD : "var(--adm-text3)",
            fontFamily: F, fontSize: "0.78rem", fontWeight: 600, transition: "all 0.15s",
          }}>{p.label}</button>
        ))}
      </div>

      {period === "custom" && (
        <div style={{ display: "flex", gap: 8, marginBottom: 18, alignItems: "center", flexWrap: "wrap" }}>
          <input type="date" value={customFrom} onChange={e => setCustomFrom(e.target.value)}
            style={{ padding: "7px 12px", background: "var(--adm-select-bg)", border: "1px solid var(--adm-card-border)", borderRadius: 10, color: "var(--adm-text)", fontFamily: F, fontSize: "0.78rem", outline: "none" }} />
          <span style={{ color: "var(--adm-text3)", fontSize: "0.8rem" }}>→</span>
          <input type="date" value={customTo} onChange={e => setCustomTo(e.target.value)}
            style={{ padding: "7px 12px", background: "var(--adm-select-bg)", border: "1px solid var(--adm-card-border)", borderRadius: 10, color: "var(--adm-text)", fontFamily: F, fontSize: "0.78rem", outline: "none" }} />
          <button onClick={fetchData}
            style={{ padding: "7px 16px", borderRadius: 10, background: GOLD, color: "#fff", fontFamily: F, fontSize: "0.78rem", fontWeight: 700, border: "none", cursor: "pointer" }}>
            Aplicar
          </button>
        </div>
      )}

      {/* ── Pulso (super) / Stat cards (dueño) ── */}
      {isSuper ? <Pulso parte="kpis" period={period} resumen={resumen} prev={prev} billing={billing} data={data} ov={ov} /> :
      <div className="adm-stat-cards" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: 12, marginBottom: 20 }}>
        <StatCard icon="📱" label="Visitas carta QR" value={data.uniqueGuests} accent={GOLD}
          sub={`${data.totalSessions} sesiones · ${fmtDuration(data.avgDurationSec)} prom.`} />
        {ov && ov.totalOrders > 0 && (
          <StatCard icon="🛒" label="Pedidos tienda" value={ov.totalOrders} accent="#60a5fa"
            sub={`${ov.paidOrders} pagados · ${ov.uniqueCustomers} clientes`} />
        )}
        <StatCard icon="🎂" label="Cumpleaños" value={data.birthdaysSaved} accent="#f472b6" />
      </div>}

      {/* ── Rankings: una tarjeta con pestañas (super) / grilla de siempre (dueño) ── */}
      {isSuper ? <Rankings data={data} ecom={ecom} ventaLocal={ventaLocal} period={period} rid={filterRestaurant} /> : <>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12, marginBottom: 20 }}>
        {data.restaurantRanking.length > 1 && (
          <div style={card}>
            <h3 style={sectionTitle}>📱 Visitas carta QR por local</h3>
            <BarList items={data.restaurantRanking.slice(0, 10).map((r, i) => ({ label: `${i + 1}. ${r.name}`, value: r.uniqueGuests }))} />
          </div>
        )}
        {ecom && ecom.byRestaurant.length > 0 && (
          <div style={card}>
            <h3 style={sectionTitle}>🛒 Pedidos tienda por local</h3>
            <BarList items={ecom.byRestaurant.slice(0, 10).map((r, i) => ({
              label: `${i + 1}. ${r.name}`,
              value: r.orders,
              value2: fmtMoney(r.revenue),
            }))} />
          </div>
        )}
        {isSuper && (
          <div style={card}>
            <h3 style={sectionTitle}>💰 Venta total por local</h3>
            {ventaLocal === null ? (
              <p style={{ fontFamily: F, fontSize: "0.8rem", color: "var(--adm-text3)", textAlign: "center", padding: "20px 0" }}>Calculando ventas por local…</p>
            ) : ventaLocal.length === 0 ? (
              <p style={{ fontFamily: F, fontSize: "0.8rem", color: "var(--adm-text3)", textAlign: "center", padding: "20px 0" }}>Sin ventas en el período.</p>
            ) : (
              <BarList items={ventaLocal.slice(0, 12).map((r, i) => ({
                label: `${i + 1}. ${r.name}`,
                value: r.orders,
                value2: fmtMoney(r.revenue),
              }))} />
            )}
          </div>
        )}
        {data.birthdaysByRestaurant && data.birthdaysByRestaurant.length > 0 && (
          <div style={card}>
            <h3 style={sectionTitle}>🎂 Cumpleaños por local</h3>
            <BarList items={data.birthdaysByRestaurant.slice(0, 10).map(r => ({ label: r.name, value: r.count }))} />
          </div>
        )}
      </div>

      </>}

      {/* ── Billing ── */}
      {isSuper && <Pulso parte="ingresos" period={period} resumen={resumen} prev={prev} billing={billing} data={data} ov={ov} />}
      {isSuper && billing && <BillingSection data={billing} />}

    </div>
  );
}
