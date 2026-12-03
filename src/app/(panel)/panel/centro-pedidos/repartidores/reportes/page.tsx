"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, BarChart3, Package, CheckCircle2, Bike, Bell, RefreshCw, Banknote, SlidersHorizontal, Users, ChefHat, Hourglass, Timer, Coffee } from "lucide-react";
import { useSessionContext } from "@/lib/admin/SessionContext";

const F = "var(--font-display)";
const FB = "var(--font-body)";
const ACCENT = "#F4A623";

const clp = (n: number) => "$" + Math.round(n || 0).toLocaleString("es-CL");
const todayYmd = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const fmtSecs = (s: number | null) => {
  if (s === null || s === undefined) return "—";
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
};

type Summary = {
  driver_name: string; total_orders: number; pct_on_time: number | null; cnt_on_time: number; cnt_with_delivery: number;
  avg_kitchen_sec: number | null; avg_wait_driver_sec: number | null; avg_delivery_sec: number | null; avg_total_sec: number | null;
  inactive_sec: number | null; sum_earnings: number; amount_to_charge: number;
};
type Report = {
  ok: boolean;
  kpi: { orders: number; delivered: number; out_for_delivery: number; ready: number; resends: number; earnings: number };
  summary: Summary[];
  chart: { month: string; labels: [string, string][]; counts: number[] };
  resends: { order_label: string; customer: string; driver: string; amount: number }[];
  drivers: string[];
};

const STATUS_OPTS: Record<string, string> = { preparing: "En preparación", ready: "Listo para entregar", out_for_delivery: "En reparto", delivered: "Entregado" };

const card: React.CSSProperties = { background: "var(--adm-card)", border: "1px solid var(--adm-card-border)", borderRadius: 14, padding: 16 };
const inp: React.CSSProperties = { padding: "8px 10px", background: "var(--adm-input, var(--adm-card))", border: "1px solid var(--adm-input-border, var(--adm-card-border))", borderRadius: 9, color: "var(--adm-text)", fontFamily: FB, fontSize: "0.84rem", outline: "none", boxSizing: "border-box" };
const lab: React.CSSProperties = { display: "block", fontFamily: F, fontSize: "0.68rem", fontWeight: 700, letterSpacing: ".04em", color: "var(--adm-text3)", textTransform: "uppercase", marginBottom: 3 };

export default function ReportesMotoristasPage() {
  const session = useSessionContext();
  const restaurantId = session?.selectedRestaurantId;

  const [from, setFrom] = useState(todayYmd());
  const [to, setTo] = useState(todayYmd());
  const [driver, setDriver] = useState("");
  const [status, setStatus] = useState("");
  const [tip, setTip] = useState(false);
  const [chartMonth, setChartMonth] = useState(todayYmd().slice(0, 7));
  const [data, setData] = useState<Report | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(() => {
    if (!restaurantId) return;
    setLoading(true);
    const qs = new URLSearchParams({ restaurantId, from, to, chart_month: chartMonth });
    if (driver) qs.set("driver", driver);
    if (status) qs.set("status", status);
    if (tip) qs.set("tip", "1");
    fetch(`/api/panel/centro-pedidos/driver-reports?${qs.toString()}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d?.ok) setData(d); })
      .finally(() => setLoading(false));
  }, [restaurantId, from, to, driver, status, tip, chartMonth]);

  useEffect(() => { load(); }, [restaurantId, chartMonth]); // eslint-disable-line react-hooks/exhaustive-deps

  const kpi = data?.kpi;
  const KPIS: { icon: React.ReactNode; label: string; val: string; color: string; bg: string }[] = kpi ? [
    { icon: <Package size={15} />, label: "Pedidos", val: String(kpi.orders), color: "#1d4ed8", bg: "#1d4ed815" },
    { icon: <CheckCircle2 size={15} />, label: "Entregados", val: String(kpi.delivered), color: "#16a34a", bg: "#16a34a15" },
    { icon: <Bike size={15} />, label: "En reparto", val: String(kpi.out_for_delivery), color: "#ea580c", bg: "#ea580c15" },
    { icon: <Bell size={15} />, label: "Listos", val: String(kpi.ready), color: "#6366f1", bg: "#6366f115" },
    { icon: <RefreshCw size={15} />, label: "Reenvíos", val: String(kpi.resends), color: "#e11d48", bg: "#e11d4815" },
    { icon: <Banknote size={15} />, label: "Total driver", val: clp(kpi.earnings), color: "#059669", bg: "#05966915" },
  ] : [];

  const maxCount = data ? Math.max(1, ...data.chart.counts) : 1;

  return (
    <div style={{ maxWidth: 1000, margin: "0 auto", padding: "8px 4px 60px" }}>
      <Link href="/panel/centro-pedidos/repartidores" style={{ display: "inline-flex", alignItems: "center", gap: 6, fontFamily: FB, fontSize: "0.82rem", color: "var(--adm-text3)", textDecoration: "none", marginBottom: 16 }}>
        <ArrowLeft size={15} /> Repartidores
      </Link>

      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 18 }}>
        <div style={{ width: 42, height: 42, borderRadius: 12, background: `${ACCENT}1a`, display: "flex", alignItems: "center", justifyContent: "center" }}><BarChart3 size={20} color={ACCENT} /></div>
        <div>
          <h1 style={{ fontFamily: F, fontSize: "1.3rem", fontWeight: 800, color: "var(--adm-text)", margin: 0 }}>Reportes motoristas</h1>
          <p style={{ fontFamily: FB, fontSize: "0.8rem", color: "var(--adm-text2)", margin: "2px 0 0" }}>Rendimiento de reparto por motorista: tiempos, entregas y montos.</p>
        </div>
      </div>

      {/* FILTROS */}
      <div style={{ ...card, marginBottom: 14 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 12 }}>
          <SlidersHorizontal size={15} color="#3b82f6" />
          <span style={{ fontFamily: F, fontSize: "0.9rem", fontWeight: 800, color: "var(--adm-text)" }}>Filtros</span>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "flex-end" }}>
          <div style={{ flex: "1 1 130px", minWidth: 120 }}><label style={lab}>Desde</label><input type="date" value={from} onChange={(e) => setFrom(e.target.value)} style={{ ...inp, width: "100%" }} /></div>
          <div style={{ flex: "1 1 130px", minWidth: 120 }}><label style={lab}>Hasta</label><input type="date" value={to} onChange={(e) => setTo(e.target.value)} style={{ ...inp, width: "100%" }} /></div>
          <button onClick={() => { setFrom(todayYmd()); setTo(todayYmd()); }} style={{ ...inp, cursor: "pointer", fontWeight: 700, color: "var(--adm-text2)" }}>Hoy</button>
          <div style={{ flex: "1 1 150px", minWidth: 140 }}><label style={lab}>Repartidor</label>
            <select value={driver} onChange={(e) => setDriver(e.target.value)} style={{ ...inp, width: "100%", cursor: "pointer" }}>
              <option value="">Todos</option>
              {data?.drivers.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          </div>
          <div style={{ flex: "1 1 150px", minWidth: 140 }}><label style={lab}>Estado</label>
            <select value={status} onChange={(e) => setStatus(e.target.value)} style={{ ...inp, width: "100%", cursor: "pointer" }}>
              <option value="">Todos</option>
              {Object.entries(STATUS_OPTS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </div>
          <label style={{ display: "inline-flex", alignItems: "center", gap: 6, ...inp, cursor: "pointer", fontWeight: 700, color: tip ? "#b45309" : "var(--adm-text3)", background: tip ? "#f59e0b22" : (inp.background as string), borderColor: tip ? "#f59e0b55" : (inp.border as string) }}>
            <input type="checkbox" checked={tip} onChange={(e) => setTip(e.target.checked)} /> Solo con propina
          </label>
          <button onClick={load} style={{ padding: "8px 16px", borderRadius: 9, border: "none", background: ACCENT, color: "#fff", fontFamily: F, fontWeight: 800, fontSize: "0.84rem", cursor: "pointer" }}>Filtrar</button>
        </div>
      </div>

      {loading && !data ? <p style={{ fontFamily: FB, color: "var(--adm-text3)", padding: 20 }}>Cargando…</p> : data && (
        <>
          {/* KPIs */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 10, marginBottom: 14 }}>
            {KPIS.map((k) => (
              <div key={k.label} style={{ ...card, display: "flex", flexDirection: "column", gap: 7 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                  <div style={{ width: 26, height: 26, borderRadius: 8, background: k.bg, color: k.color, display: "flex", alignItems: "center", justifyContent: "center" }}>{k.icon}</div>
                  <span style={{ fontFamily: F, fontSize: "0.66rem", fontWeight: 700, letterSpacing: ".04em", color: "var(--adm-text3)", textTransform: "uppercase" }}>{k.label}</span>
                </div>
                <div style={{ fontFamily: F, fontSize: "1.5rem", fontWeight: 900, color: k.color, textAlign: "right" }}>{k.val}</div>
              </div>
            ))}
          </div>

          {/* GRÁFICO */}
          <div style={{ ...card, marginBottom: 14 }}>
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 12 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                <BarChart3 size={15} color="#3b82f6" />
                <span style={{ fontFamily: F, fontSize: "0.9rem", fontWeight: 800, color: "var(--adm-text)" }}>Pedidos entregados por día</span>
              </div>
              <input type="month" value={chartMonth} onChange={(e) => setChartMonth(e.target.value)} style={inp} />
            </div>
            <div style={{ display: "flex", alignItems: "flex-end", gap: 2, height: 180, overflowX: "auto" }}>
              {data.chart.counts.map((c, i) => (
                <div key={i} style={{ flex: "1 0 18px", display: "flex", flexDirection: "column", alignItems: "center", gap: 3, minWidth: 18 }}>
                  <span style={{ fontFamily: FB, fontSize: "0.6rem", color: "var(--adm-text3)", height: 12 }}>{c > 0 ? c : ""}</span>
                  <div title={`${data.chart.labels[i]?.[0]} ${data.chart.labels[i]?.[1]}: ${c}`} style={{ width: "72%", height: `${(c / maxCount) * 130}px`, minHeight: c > 0 ? 3 : 0, background: "#93c5fd", borderRadius: "4px 4px 0 0" }} />
                  <span style={{ fontFamily: FB, fontSize: "0.56rem", color: "var(--adm-text3)", lineHeight: 1 }}>{data.chart.labels[i]?.[1]}</span>
                </div>
              ))}
            </div>
          </div>

          {/* RESUMEN POR REPARTIDOR */}
          <div style={{ ...card, marginBottom: 14, overflowX: "auto" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 12 }}>
              <Users size={15} color="#3b82f6" />
              <span style={{ fontFamily: F, fontSize: "0.9rem", fontWeight: 800, color: "var(--adm-text)" }}>Resumen por repartidor</span>
            </div>
            <table style={{ width: "100%", borderCollapse: "collapse", fontFamily: FB, fontSize: "0.82rem", minWidth: 760 }}>
              <thead>
                <tr style={{ textAlign: "left", color: "var(--adm-text3)", fontSize: "0.66rem", textTransform: "uppercase", letterSpacing: ".04em" }}>
                  <th style={{ padding: "6px 8px" }}>Repartidor</th>
                  <th style={{ padding: "6px 8px", textAlign: "center" }}>Pedidos</th>
                  <th style={{ padding: "6px 8px", textAlign: "center" }}><CheckCircle2 size={12} style={{ verticalAlign: "-2px" }} /> A tiempo</th>
                  <th style={{ padding: "6px 8px", textAlign: "center" }}><ChefHat size={12} style={{ verticalAlign: "-2px" }} /> Cocina</th>
                  <th style={{ padding: "6px 8px", textAlign: "center" }}><Hourglass size={12} style={{ verticalAlign: "-2px" }} /> Espera</th>
                  <th style={{ padding: "6px 8px", textAlign: "center" }}><Bike size={12} style={{ verticalAlign: "-2px" }} /> Reparto</th>
                  <th style={{ padding: "6px 8px", textAlign: "center" }}><Timer size={12} style={{ verticalAlign: "-2px" }} /> Total</th>
                  <th style={{ padding: "6px 8px", textAlign: "center" }}><Coffee size={12} style={{ verticalAlign: "-2px" }} /> Inactivo</th>
                  <th style={{ padding: "6px 8px", textAlign: "right" }}>Ganado</th>
                  <th style={{ padding: "6px 8px", textAlign: "right" }}>A cobrar</th>
                </tr>
              </thead>
              <tbody>
                {data.summary.length ? data.summary.map((s) => {
                  const pctColor = s.pct_on_time === null ? "var(--adm-text3)" : s.pct_on_time >= 90 ? "#16a34a" : s.pct_on_time >= 70 ? "#b45309" : "#dc2626";
                  const pctBg = s.pct_on_time === null ? "transparent" : s.pct_on_time >= 90 ? "#16a34a18" : s.pct_on_time >= 70 ? "#f59e0b18" : "#dc262618";
                  return (
                    <tr key={s.driver_name} style={{ borderTop: "1px solid var(--adm-card-border)", color: "var(--adm-text2)" }}>
                      <td style={{ padding: "8px", fontWeight: 800, color: "var(--adm-text)" }}>{s.driver_name}</td>
                      <td style={{ padding: "8px", textAlign: "center" }}><span style={{ background: "var(--adm-input, var(--adm-card))", borderRadius: 6, padding: "2px 8px", fontWeight: 700 }}>{s.total_orders}</span></td>
                      <td style={{ padding: "8px", textAlign: "center" }}>
                        {s.pct_on_time === null ? <span style={{ color: "var(--adm-text3)" }}>—</span> : (
                          <><span style={{ color: pctColor, background: pctBg, borderRadius: 999, padding: "2px 8px", fontWeight: 900, fontSize: "0.78rem" }}>{s.pct_on_time}%</span><span style={{ display: "block", fontSize: "0.62rem", color: "var(--adm-text3)", marginTop: 2 }}>{s.cnt_on_time}/{s.cnt_with_delivery}</span></>
                        )}
                      </td>
                      <td style={{ padding: "8px", textAlign: "center", fontVariantNumeric: "tabular-nums", fontSize: "0.76rem" }}>{fmtSecs(s.avg_kitchen_sec)}</td>
                      <td style={{ padding: "8px", textAlign: "center", fontVariantNumeric: "tabular-nums", fontSize: "0.76rem" }}>{fmtSecs(s.avg_wait_driver_sec)}</td>
                      <td style={{ padding: "8px", textAlign: "center", fontVariantNumeric: "tabular-nums", fontSize: "0.76rem" }}>{fmtSecs(s.avg_delivery_sec)}</td>
                      <td style={{ padding: "8px", textAlign: "center", fontVariantNumeric: "tabular-nums", fontSize: "0.76rem" }}>{fmtSecs(s.avg_total_sec)}</td>
                      <td style={{ padding: "8px", textAlign: "center", fontVariantNumeric: "tabular-nums", fontSize: "0.76rem", color: (s.inactive_sec ?? 0) > 0 ? "#b45309" : "var(--adm-text3)" }}>{fmtSecs(s.inactive_sec)}</td>
                      <td style={{ padding: "8px", textAlign: "right", fontWeight: 700 }}>{clp(s.sum_earnings)}</td>
                      <td style={{ padding: "8px", textAlign: "right", fontWeight: 900, color: "#16a34a" }}>{clp(s.amount_to_charge)}</td>
                    </tr>
                  );
                }) : <tr><td colSpan={10} style={{ padding: 20, textAlign: "center", color: "var(--adm-text3)" }}>No hay datos para ese filtro.</td></tr>}
              </tbody>
            </table>
          </div>

          {/* REENVÍOS */}
          <div style={card}>
            <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 12 }}>
              <RefreshCw size={15} color="#3b82f6" />
              <span style={{ fontFamily: F, fontSize: "0.9rem", fontWeight: 800, color: "var(--adm-text)" }}>Reenvíos</span>
              <span style={{ marginLeft: "auto", background: "var(--adm-input, var(--adm-card))", borderRadius: 6, padding: "2px 8px", fontFamily: FB, fontSize: "0.72rem", fontWeight: 700, color: "var(--adm-text2)" }}>{data.resends.length}</span>
            </div>
            {data.resends.length ? (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 10 }}>
                {data.resends.map((r, i) => (
                  <div key={i} style={{ border: "1px solid var(--adm-card-border)", borderRadius: 10, padding: 12, background: "var(--adm-input, var(--adm-card))" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                      <span style={{ fontFamily: F, fontWeight: 800, color: "var(--adm-text)", fontSize: "0.84rem" }}>Pedido {r.order_label} · {r.customer}</span>
                      {r.amount > 0 && <span style={{ background: "#f59e0b22", color: "#b45309", borderRadius: 6, padding: "1px 7px", fontFamily: FB, fontSize: "0.72rem", fontWeight: 800, whiteSpace: "nowrap" }}>{clp(r.amount)}</span>}
                    </div>
                    <p style={{ fontFamily: FB, fontSize: "0.74rem", color: "var(--adm-text3)", margin: "4px 0 0" }}>{r.driver}</p>
                  </div>
                ))}
              </div>
            ) : <p style={{ fontFamily: FB, fontSize: "0.82rem", color: "var(--adm-text3)", textAlign: "center", padding: 16 }}>No hay reenvíos registrados para ese filtro.</p>}
          </div>
        </>
      )}
    </div>
  );
}
