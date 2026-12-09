"use client";
import { useState, useEffect, useCallback } from "react";
import { useAdminSession } from "@/lib/admin/useAdminSession";

const F = "var(--font-display)";
const GOLD = "#F4A623";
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
  billingExempt: boolean; daysLeft: number | null; netAmount: number; grossAmount: number; method: string;
  billingRut: string | null;
  items?: string[] | null; lastPayment?: { monto: number | null; tipo: string | null; at: string } | null;
}

interface BillingData {
  restaurants: BillingRow[];
  totalMonthlyRevenue: number;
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
  const rows = [...grupos[tab]].sort((a, b) => (b.billingExempt ? -1 : b.grossAmount) - (a.billingExempt ? -1 : a.grossAmount));
  const activos = grupos.activos;
  const totalMes = activos.reduce((s, r) => s + r.grossAmount, 0);
  const porVencer = activos.filter((r) => r.daysLeft !== null && r.daysLeft > 0 && r.daysLeft <= 5).length;
  const promedio = activos.length ? Math.round(totalMes / activos.length) : 0;

  return (
    <div className="fx">
      <style>{`
        .fx{background:var(--adm-card);border:1px solid var(--adm-card-border);border-radius:20px;box-shadow:var(--adm-card-shadow);margin-bottom:20px;overflow:hidden;font-family:${F}}
        .fx-top{display:flex;flex-wrap:wrap;gap:18px;align-items:flex-end;justify-content:space-between;padding:22px 24px 18px;background:linear-gradient(180deg,rgba(254,172,1,.09),transparent)}
        .fx-t{display:flex;align-items:center;gap:12px}.fx-ic{width:40px;height:40px;border-radius:12px;background:#FEAC01;color:#fff;display:grid;place-items:center;font-size:19px;box-shadow:0 6px 14px -6px rgba(254,172,1,.8)}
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
        .fx-r+.fx-r{border-top:1px solid var(--adm-card-border)}.fx-r:hover{background:var(--adm-select-bg,#FAF8F5);border-radius:12px}.fx-r:hover+.fx-r{border-top-color:transparent}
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
        .fx-e{padding:26px;text-align:center;color:var(--adm-text3);font-size:.85rem}
        @media(max-width:760px){.fx-top{padding:18px 16px 14px}.fx-kp{width:100%;display:grid!important;grid-template-columns:1fr 1fr;gap:8px}.fx-k{flex:1;min-width:0}.fx-tabs{margin:0 16px 6px;max-width:calc(100% - 32px)}.fx-l{padding:4px 6px 10px}
          .fx-r{grid-template-columns:minmax(0,1fr) auto;grid-template-areas:"n m" "s s";gap:10px 12px;padding:14px 10px}.fx-n{grid-area:n}.fx-m{grid-area:m}.fx-st{grid-area:s;flex-direction:row;align-items:center;flex-wrap:wrap;gap:8px}.fx-bar{flex:1;min-width:80px}}
      `}</style>
      <div className="fx-top">
        <div className="fx-t"><span className="fx-ic">💳</span><div><h3>Facturación</h3><small>Lo que paga cada local al mes, IVA incluido</small></div></div>
        <div className="fx-kp">
          <div className="fx-k big"><span>Ingresos del mes</span><b>{fmtMoney(totalMes)}</b></div>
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
          {rows.map((r) => {
            const [lbl, cls] = r.billingExempt ? ["Bonificado", "bo"] : esVencido(r) && r.subscriptionStatus === "ACTIVE" ? ["En holgura", "mal"] : ESTADO[r.subscriptionStatus] || ESTADO.NONE;
            const dl = r.daysLeft;
            const urg = dl !== null && dl <= 5;
            const fin = r.currentPeriodEnd || r.trialEndsAt;
            const items = r.items?.length ? r.items : [r.plan];
            return (
              <div key={r.id} className="fx-r">
                <div className="fx-n">
                  <LogoFx src={r.logo} nombre={r.name} />
                  <div><b title={r.name}>{r.name}{r.sucursal && <small> · {r.sucursal}</small>}</b>
                    <div className="fx-mods" title={items.join(", ")}><b>{items.length} {items.length === 1 ? "módulo" : "módulos"}</b> · {items.join(", ")}</div>
                  </div>
                </div>
                <div className="fx-st">
                  <span className={`fx-p ${cls}`}>{lbl}</span>
                  {!r.billingExempt && fin && <>
                    <span className={`fx-v${urg ? " u" : ""}`}>{dl !== null && dl <= 0 ? `Venció el ${fechaCorta(fin)}` : `Vence el ${fechaCorta(fin)}${dl !== null ? ` · ${dl} ${dl === 1 ? "día" : "días"}` : ""}`}</span>
                    {dl !== null && <div className="fx-bar"><i className={dl <= 0 ? "x" : urg ? "u" : ""} style={{ width: dl <= 0 ? "100%" : `${Math.min(100, (dl / 30) * 100)}%` }} /></div>}
                  </>}
                </div>
                <div className="fx-m">
                  {r.billingExempt ? <b style={{ color: "var(--adm-text3)" }}>$0</b> : <b>{fmtMoney(r.grossAmount)}<small>/mes</small></b>}
                  {r.lastPayment?.monto != null
                    ? <span>Pagó <em>{fmtMoney(r.lastPayment.monto)}</em> · {fechaCorta(r.lastPayment.at)}{r.method !== "—" ? ` · ${r.method}` : ""}</span>
                    : <span>Sin pagos aún</span>}
                </div>
              </div>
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
  const [loading, setLoading] = useState(true);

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

  const fetchData = useCallback(() => {
    if (sessionLoading) return;
    setLoading(true);
    const rid = isSuper ? filterRestaurant : selectedRestaurantId;
    const params = new URLSearchParams();
    if (rid) params.set("restaurantId", rid);
    params.set("period", period);
    if (period === "custom" && customFrom) params.set("from", customFrom);
    if (period === "custom" && customTo) params.set("to", customTo);
    params.set("mode", "admin");
    fetch(`/api/admin/dashboard?${params}`)
      .then(r => r.json())
      .then(d => { if (!d.error) setData(d); })
      .catch(() => {})
      .finally(() => setLoading(false));

    // Ecommerce data — misma fecha inicio que el dashboard
    if (isSuper) {
      const ecomParams = new URLSearchParams();
      ecomParams.set("since", getPeriodSince());
      if (rid) ecomParams.set("restaurantId", rid);
      fetch(`/api/admin/ecommerce-dashboard?${ecomParams}`)
        .then(r => r.json())
        .then(d => { if (!d.error) setEcom(d); })
        .catch(() => {});

      // Venta total por local: aparte (es lo más pesado) → no bloquea el dashboard.
      setVentaLocal(null);
      fetch(`/api/admin/ventas-por-local?${ecomParams}`)
        .then(r => r.json())
        .then(d => { if (!d.error && Array.isArray(d.ventaTotalPorLocal)) setVentaLocal(d.ventaTotalPorLocal); else setVentaLocal([]); })
        .catch(() => setVentaLocal([]));
    }
  }, [sessionLoading, isSuper, filterRestaurant, selectedRestaurantId, period, customFrom, customTo]);

  useEffect(() => { fetchData(); }, [fetchData]);

  useEffect(() => {
    if (!isSuper) return;
    fetch("/api/admin/billing")
      .then(r => r.json())
      .then(d => setBilling(d))
      .catch(() => {});
  }, [isSuper]);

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
            <select value={filterRestaurant} onChange={e => setFilterRestaurant(e.target.value)}
              style={{ padding: "7px 12px", background: "var(--adm-select-bg)", border: "1px solid var(--adm-card-border)", borderRadius: 10, color: "var(--adm-text)", fontFamily: F, fontSize: "0.78rem", outline: "none" }}>
              <option value="" style={{ background: "var(--adm-select-bg)" }}>Todos los locales</option>
              {restaurants.map(r => <option key={r.id} value={r.id} style={{ background: "var(--adm-select-bg)" }}>{r.name}</option>)}
            </select>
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

      {/* ── Stat cards ── */}
      <div className="adm-stat-cards" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: 12, marginBottom: 20 }}>
        <StatCard icon="📱" label="Visitas carta QR" value={data.uniqueGuests} accent={GOLD}
          sub={`${data.totalSessions} sesiones · ${fmtDuration(data.avgDurationSec)} prom.`} />
        {ov && ov.totalOrders > 0 && (
          <StatCard icon="🛒" label="Pedidos tienda" value={ov.totalOrders} accent="#60a5fa"
            sub={`${ov.paidOrders} pagados · ${ov.uniqueCustomers} clientes`} />
        )}
        <StatCard icon="🎂" label="Cumpleaños" value={data.birthdaysSaved} accent="#f472b6" />
      </div>

      {/* ── Rankings grid ── */}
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
        {ecom && ecom.topDishes.length > 0 && (
          <div style={card}>
            <h3 style={sectionTitle}>🍽️ Top platos vendidos</h3>
            <BarList items={ecom.topDishes.slice(0, 8).map(d => ({
              label: d.name,
              sub: d.local ? `(${d.local})` : undefined,
              value: d.qty,
              value2: fmtMoney(d.revenue),
            }))} />
          </div>
        )}
        {data.birthdaysByRestaurant && data.birthdaysByRestaurant.length > 0 && (
          <div style={card}>
            <h3 style={sectionTitle}>🎂 Cumpleaños por local</h3>
            <BarList items={data.birthdaysByRestaurant.slice(0, 10).map(r => ({ label: r.name, value: r.count }))} />
          </div>
        )}
      </div>

      {/* ── Billing ── */}
      {isSuper && billing && <BillingSection data={billing} />}

    </div>
  );
}
