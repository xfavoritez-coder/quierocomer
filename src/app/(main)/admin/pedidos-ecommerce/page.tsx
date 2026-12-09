"use client";
import { useState, useEffect, useCallback, useMemo } from "react";
import { useAdminSession } from "@/lib/admin/useAdminSession";
import { juntarOpciones } from "@/lib/modificadores/texto";

const ACCENT = "#F4A623";
const RED = "#ef4444";
const F = "var(--font-display, system-ui)";

const CHEVRON = "data:image/svg+xml,%3Csvg%20xmlns='http://www.w3.org/2000/svg'%20width='12'%20height='12'%20viewBox='0%200%2024%2024'%20fill='none'%20stroke='%23999'%20stroke-width='2.5'%20stroke-linecap='round'%20stroke-linejoin='round'%3E%3Cpolyline%20points='6%209%2012%2015%2018%209'/%3E%3C/svg%3E";
const SELECT_STYLE: React.CSSProperties = {
  padding: "9px 38px 9px 14px", borderRadius: 10, border: "1px solid #333", background: "#1a1a1a",
  color: "#f0f0f0", fontSize: 14, outline: "none", cursor: "pointer",
  appearance: "none", WebkitAppearance: "none",
  backgroundImage: `url("${CHEVRON}")`, backgroundRepeat: "no-repeat", backgroundPosition: "right 13px center", backgroundSize: "12px",
};

interface OrderItem { dishName: string; quantity: number; unitTotal: number; selectedOptions: { optionName: string }[]; notes?: string; }
interface Order {
  id: string;
  orderNumber: number | null;
  restaurantId: string;
  restaurant: { name: string; slug: string };
  customerName: string;
  customerPhone: string;
  customerEmail: string | null;
  orderType: string;
  deliveryAddress: string | null;
  paymentMethod: string;
  paymentStatus: string;
  status: string;
  items: OrderItem[];
  total: number;
  notes: string | null;
  createdAt: string;
}
interface Stats { totalOrders: number; paidOrders: number; failedOrders: number; pendingOrders: number; failedAttempts: number; revenue: number; }
interface ApiResp { date: string; hourly: number[]; stats: Stats; pendingByMethod: { method: string; count: number; online: boolean }[]; topFailRestaurants: { name: string; count: number }[]; orders: Order[]; }

const PAY_LABELS: Record<string, string> = { paid: "Pagado", failed: "Fallido", pending: "Pendiente" };
const PAY_COLORS: Record<string, string> = { paid: "#22c55e", failed: RED, pending: "#f59e0b" };

function fmtCLP(n: number) { return `$${Math.round(n).toLocaleString("es-CL")}`; }
function fmtHour(iso: string) {
  return new Date(iso).toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit", timeZone: "America/Santiago" });
}
// Hoy (YYYY-MM-DD) en Chile.
function todayChile() {
  return new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "America/Santiago" }).format(new Date());
}
// Suma n días a una fecha YYYY-MM-DD (al mediodía para evitar saltos por DST).
function addDays(ymd: string, n: number) {
  const d = new Date(`${ymd}T12:00:00`);
  d.setDate(d.getDate() + n);
  return new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}
function prettyDate(ymd: string) {
  const d = new Date(`${ymd}T12:00:00`);
  let s = d.toLocaleDateString("es-CL", { weekday: "long", day: "numeric", month: "long" });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function StatCard({ label, value, sub, color }: { label: string; value: string; sub?: string; color?: string }) {
  return (
    <div style={{ background: "#1a1a1a", borderRadius: 14, padding: "18px 20px", border: "1px solid #262626" }}>
      <p style={{ fontSize: 11, color: "#999", margin: "0 0 6px", textTransform: "uppercase", letterSpacing: "0.05em", fontFamily: F }}>{label}</p>
      <p style={{ fontSize: 22, fontWeight: 800, color: color || ACCENT, margin: 0, fontFamily: F }}>{value}</p>
      {sub && <p style={{ fontSize: 11, color: "#999", margin: "4px 0 0", fontFamily: F }}>{sub}</p>}
    </div>
  );
}

// Gráfico de barras por hora (00–23) de pagos fallidos.
function HourlyFailChart({ hourly }: { hourly: number[] }) {
  const max = Math.max(1, ...hourly);
  const total = hourly.reduce((a, b) => a + b, 0);
  return (
    <div style={{ background: "#1a1a1a", borderRadius: 16, padding: "18px 20px 14px", border: "1px solid #262626", marginBottom: 20 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 16 }}>
        <p style={{ fontSize: 11, color: "#999", margin: 0, textTransform: "uppercase", letterSpacing: "0.05em", fontFamily: F, fontWeight: 700 }}>
          Pagos fallidos por hora
        </p>
        <span style={{ fontSize: 13, color: total > 0 ? RED : "#666", fontWeight: 700, fontFamily: F }}>{total} fallidos</span>
      </div>
      {total === 0 ? (
        <div style={{ padding: "26px 0", textAlign: "center", color: "#555", fontSize: 13 }}>Sin pagos fallidos este día 🎉</div>
      ) : (
        <div style={{ display: "flex", alignItems: "flex-end", gap: 3, height: 160 }}>
          {hourly.map((n, h) => (
            <div key={h} title={`${String(h).padStart(2, "0")}:00 — ${n} fallido${n === 1 ? "" : "s"}`}
              style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 4, height: "100%", justifyContent: "flex-end" }}>
              {n > 0 && <span style={{ fontSize: 10, fontWeight: 700, color: "#f87171", fontFamily: F }}>{n}</span>}
              <div style={{
                width: "100%", borderRadius: "4px 4px 2px 2px",
                height: `${Math.max(n > 0 ? 6 : 0, Math.round((n / max) * 128))}px`,
                background: n > 0 ? `linear-gradient(180deg, ${RED}, #b91c1c)` : "#232323",
                minHeight: n > 0 ? 6 : 3, transition: "height .2s",
              }} />
              <span style={{ fontSize: 9, color: h % 3 === 0 ? "#888" : "transparent", fontFamily: F }}>{String(h).padStart(2, "0")}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function PedidosEcommercePage() {
  const { loading: authLoading, restaurants: adminRestaurants, isSuper } = useAdminSession();
  const [date, setDate] = useState(todayChile());
  const [restaurantFilter, setRestaurantFilter] = useState("");
  const [data, setData] = useState<ApiResp | null>(null);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Order | null>(null);
  const [payFilter, setPayFilter] = useState(""); // "" todos, paid, failed, pending

  const fetchData = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams({ date });
    if (restaurantFilter) params.set("restaurantId", restaurantFilter);
    const res = await fetch(`/api/admin/ecommerce-orders?${params}`);
    if (res.ok) setData(await res.json());
    setLoading(false);
  }, [date, restaurantFilter]);

  useEffect(() => { if (!authLoading) fetchData(); }, [authLoading, fetchData]);

  const isToday = date === todayChile();
  const orders = useMemo(() => {
    const list = data?.orders || [];
    return payFilter ? list.filter(o => (o.paymentStatus || "pending") === payFilter) : list;
  }, [data, payFilter]);

  if (authLoading) return null;
  const stats = data?.stats;

  return (
    <div style={{ minHeight: "100vh", background: "#0e0e0e", color: "#f0f0f0", fontFamily: F, padding: "24px" }}>
      {/* Header */}
      <div style={{ marginBottom: 20 }}>
        <h1 style={{ fontFamily: F, fontSize: 28, fontWeight: 800, margin: "0 0 6px", color: "#fff" }}>Pedidos online</h1>
        <p style={{ color: "#777", fontSize: 14, margin: 0 }}>
          Pedidos que los clientes hacen por el ecommerce de cada local · {prettyDate(date)}
        </p>
      </div>

      {/* Controles: día + local */}
      <div style={{ display: "flex", gap: 10, marginBottom: 20, flexWrap: "wrap", alignItems: "center" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <button onClick={() => setDate(d => addDays(d, -1))} title="Día anterior"
            style={{ width: 38, height: 38, borderRadius: 10, border: "1px solid #333", background: "#1a1a1a", color: "#ccc", fontSize: 18, cursor: "pointer" }}>‹</button>
          <input type="date" value={date} max={todayChile()} onChange={e => e.target.value && setDate(e.target.value)}
            style={{ padding: "9px 14px", borderRadius: 10, border: "1px solid #333", background: "#1a1a1a", color: "#f0f0f0", fontSize: 14, outline: "none", colorScheme: "dark" }} />
          <button onClick={() => setDate(d => addDays(d, 1))} disabled={isToday} title="Día siguiente"
            style={{ width: 38, height: 38, borderRadius: 10, border: "1px solid #333", background: "#1a1a1a", color: isToday ? "#555" : "#ccc", fontSize: 18, cursor: isToday ? "default" : "pointer" }}>›</button>
          {!isToday && (
            <button onClick={() => setDate(todayChile())} style={{ padding: "9px 14px", borderRadius: 10, border: "1px solid #333", background: "transparent", color: "#999", fontSize: 13, cursor: "pointer" }}>Hoy</button>
          )}
        </div>
        {isSuper && adminRestaurants.length > 1 && (
          <select value={restaurantFilter} onChange={e => setRestaurantFilter(e.target.value)} style={SELECT_STYLE}>
            <option value="">Todos los locales</option>
            {adminRestaurants.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        )}
        <button onClick={fetchData} style={{ padding: "9px 18px", borderRadius: 10, border: "none", background: "#262626", color: "#ccc", fontSize: 14, cursor: "pointer" }}>↺ Refrescar</button>
      </div>

      {/* Stats */}
      {stats && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 12, marginBottom: 16 }}>
          <StatCard label="Pedidos del día" value={String(stats.totalOrders)} color={ACCENT} />
          <StatCard label="Pagados" value={String(stats.paidOrders)} sub={fmtCLP(stats.revenue)} color="#22c55e" />
          <StatCard label="Pendientes" value={String(stats.pendingOrders)} color="#f59e0b" />
          <StatCard label="Pedidos fallidos" value={String(stats.failedOrders)} color={RED} />
          <StatCard label="Intentos de pago fallidos" value={String(stats.failedAttempts)} sub="incluye reintentos" color="#f87171" />
        </div>
      )}

      {/* Pendientes por método de pago */}
      {data && data.pendingByMethod.length > 0 && (
        <div style={{ background: "#1a1a1a", borderRadius: 14, padding: "16px 20px", border: "1px solid #262626", marginBottom: 20 }}>
          <p style={{ fontSize: 11, color: "#999", margin: "0 0 12px", textTransform: "uppercase", letterSpacing: "0.05em", fontFamily: F, fontWeight: 700 }}>Pendientes por método de pago</p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {data.pendingByMethod.map(p => (
              <span key={p.method} title={p.online ? "Pago online sin confirmar — vale la pena revisar" : "Método offline (se paga en el local) — normal que quede pendiente"}
                style={{ fontSize: 12.5, color: p.online ? "#fbbf24" : "#ccc", background: "#111", border: `1px solid ${p.online ? "#f59e0b55" : "#2a2a2a"}`, borderRadius: 20, padding: "5px 12px", textTransform: "capitalize", fontFamily: F }}>
                {p.method} <b style={{ color: p.online ? "#f59e0b" : "#fff", marginLeft: 4 }}>{p.count}</b>
              </span>
            ))}
          </div>
          <p style={{ fontSize: 11, color: "#666", margin: "12px 0 0", fontFamily: F }}>
            Efectivo y transferencia quedan pendientes porque se pagan en el local (normal). En <span style={{ color: "#fbbf24" }}>ámbar</span>, los pagos online sin confirmar.
          </p>
        </div>
      )}

      {/* Gráfico por hora */}
      {data && <HourlyFailChart hourly={data.hourly} />}

      {/* Top locales con fallos */}
      {data && data.topFailRestaurants.length > 0 && (
        <div style={{ background: "#1a1a1a", borderRadius: 14, padding: "16px 20px", border: "1px solid #262626", marginBottom: 20 }}>
          <p style={{ fontSize: 11, color: "#999", margin: "0 0 12px", textTransform: "uppercase", letterSpacing: "0.05em", fontFamily: F, fontWeight: 700 }}>Locales con más pagos fallidos</p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {data.topFailRestaurants.map(r => (
              <span key={r.name} style={{ fontSize: 12.5, color: "#ddd", background: "#111", border: "1px solid #2a2a2a", borderRadius: 20, padding: "5px 12px", fontFamily: F }}>
                {r.name} <b style={{ color: RED, marginLeft: 4 }}>{r.count}</b>
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Filtro por estado de pago */}
      <div style={{ display: "flex", gap: 8, marginBottom: 14, flexWrap: "wrap" }}>
        {[["", "Todos"], ["paid", "Pagados"], ["pending", "Pendientes"], ["failed", "Fallidos"]].map(([v, l]) => (
          <button key={v} onClick={() => setPayFilter(v)}
            style={{ padding: "7px 14px", borderRadius: 20, border: `1px solid ${payFilter === v ? (PAY_COLORS[v] || ACCENT) : "#333"}`, background: payFilter === v ? `${(PAY_COLORS[v] || ACCENT)}22` : "transparent", color: payFilter === v ? (PAY_COLORS[v] || ACCENT) : "#999", fontSize: 13, fontWeight: payFilter === v ? 700 : 500, cursor: "pointer" }}>
            {l}
          </button>
        ))}
      </div>

      {/* Tabla */}
      <div style={{ background: "#1a1a1a", borderRadius: 16, border: "1px solid #262626", overflow: "hidden" }}>
        {loading ? (
          <div style={{ padding: 48, textAlign: "center", color: "#999" }}>Cargando...</div>
        ) : orders.length === 0 ? (
          <div style={{ padding: 48, textAlign: "center", color: "#999" }}>No hay pedidos de ecommerce este día</div>
        ) : (
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr style={{ borderBottom: "1px solid #262626" }}>
                {["Local", "#", "Cliente", "Tipo", "Pago", "Estado pago", "Total", "Hora", ""].map(h => (
                  <th key={h} style={{ padding: "12px 16px", textAlign: "left", fontSize: 11, fontWeight: 600, color: "#999", textTransform: "uppercase", letterSpacing: "0.06em" }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {orders.map(o => (
                <tr key={o.id} style={{ borderBottom: "1px solid #1e1e1e" }}
                  onMouseEnter={e => (e.currentTarget.style.background = "#202020")}
                  onMouseLeave={e => (e.currentTarget.style.background = "transparent")}>
                  <td style={{ padding: "12px 16px", fontSize: 13 }}>
                    <span style={{ fontWeight: 600, color: "#fff" }}>{o.restaurant?.name}</span>
                    <span style={{ display: "block", fontSize: 11, color: "#999" }}>{o.restaurant?.slug}</span>
                  </td>
                  <td style={{ padding: "12px 16px", fontSize: 12, color: "#888" }}>{o.orderNumber ? `#${o.orderNumber}` : "—"}</td>
                  <td style={{ padding: "12px 16px", fontSize: 13 }}>
                    <span style={{ color: "#ddd" }}>{o.customerName}</span>
                    <span style={{ display: "block", fontSize: 11, color: "#999" }}>{o.customerPhone}</span>
                  </td>
                  <td style={{ padding: "12px 16px", fontSize: 12, color: "#aaa" }}>{o.orderType === "PICKUP" ? "🏠 Retiro" : "🚚 Delivery"}</td>
                  <td style={{ padding: "12px 16px", fontSize: 12, color: "#aaa", textTransform: "capitalize" }}>{o.paymentMethod}</td>
                  <td style={{ padding: "12px 16px" }}>
                    <span style={{ fontSize: 12, fontWeight: 700, color: PAY_COLORS[o.paymentStatus] || "#aaa", background: `${PAY_COLORS[o.paymentStatus] || "#666"}1a`, border: `1px solid ${PAY_COLORS[o.paymentStatus] || "#333"}55`, borderRadius: 20, padding: "3px 10px" }}>
                      {PAY_LABELS[o.paymentStatus] || o.paymentStatus}
                    </span>
                  </td>
                  <td style={{ padding: "12px 16px", fontSize: 13, fontWeight: 700, color: ACCENT }}>{fmtCLP(o.total)}</td>
                  <td style={{ padding: "12px 16px", fontSize: 11, color: "#999" }}>{fmtHour(o.createdAt)}</td>
                  <td style={{ padding: "12px 16px" }}>
                    <button onClick={() => setSelected(o)} style={{ fontSize: 12, color: ACCENT, background: "none", border: `1px solid ${ACCENT}30`, borderRadius: 6, padding: "4px 10px", cursor: "pointer" }}>Ver</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Detalle */}
      {selected && (
        <div onClick={() => setSelected(null)} style={{ position: "fixed", inset: 0, zIndex: 100, background: "rgba(0,0,0,0.7)", backdropFilter: "blur(4px)", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
          <div onClick={e => e.stopPropagation()} style={{ background: "#1a1a1a", borderRadius: 20, border: "1px solid #2a2a2a", width: "100%", maxWidth: 520, maxHeight: "85vh", overflow: "auto" }}>
            <div style={{ padding: "20px 22px", borderBottom: "1px solid #262626", display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
              <div>
                <h2 style={{ fontFamily: F, fontSize: 20, fontWeight: 800, margin: "0 0 4px", color: "#fff" }}>Pedido {selected.orderNumber ? `#${selected.orderNumber}` : ""}</h2>
                <p style={{ fontSize: 12, color: "#999", margin: 0 }}>{fmtHour(selected.createdAt)} · {selected.restaurant?.name}</p>
              </div>
              <button onClick={() => setSelected(null)} style={{ width: 30, height: 30, borderRadius: "50%", border: "none", background: "#262626", color: "#aaa", cursor: "pointer", fontSize: 16 }}>✕</button>
            </div>
            <div style={{ padding: "20px 22px" }}>
              <div style={{ marginBottom: 16, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: PAY_COLORS[selected.paymentStatus] || "#aaa", background: `${PAY_COLORS[selected.paymentStatus] || "#666"}1a`, border: `1px solid ${PAY_COLORS[selected.paymentStatus] || "#333"}55`, borderRadius: 20, padding: "4px 12px" }}>
                  {PAY_LABELS[selected.paymentStatus] || selected.paymentStatus}
                </span>
                <span style={{ fontSize: 12, color: "#aaa", textTransform: "capitalize" }}>{selected.paymentMethod}</span>
              </div>
              <div style={{ marginBottom: 18 }}>
                <p style={{ fontSize: 11, color: "#999", margin: "0 0 6px", textTransform: "uppercase", letterSpacing: "0.06em" }}>Cliente</p>
                <p style={{ fontSize: 15, fontWeight: 600, color: "#fff", margin: "0 0 2px" }}>{selected.customerName}</p>
                <p style={{ fontSize: 13, color: "#aaa", margin: 0 }}>{selected.customerPhone}{selected.customerEmail ? ` · ${selected.customerEmail}` : ""}</p>
              </div>
              <div style={{ display: "flex", gap: 12, marginBottom: 18 }}>
                <div style={{ flex: 1, background: "#111", borderRadius: 10, padding: "12px 14px" }}>
                  <p style={{ fontSize: 11, color: "#999", margin: "0 0 4px", textTransform: "uppercase" }}>Tipo</p>
                  <p style={{ fontSize: 14, fontWeight: 600, color: "#ddd", margin: 0 }}>{selected.orderType === "PICKUP" ? "🏠 Retiro" : "🚚 Delivery"}</p>
                  {selected.deliveryAddress && <p style={{ fontSize: 12, color: "#777", margin: "4px 0 0" }}>{selected.deliveryAddress}</p>}
                </div>
              </div>
              <div style={{ marginBottom: 18 }}>
                <p style={{ fontSize: 11, color: "#999", margin: "0 0 10px", textTransform: "uppercase", letterSpacing: "0.06em" }}>Productos</p>
                {(selected.items || []).map((item, i) => (
                  <div key={i} style={{ display: "flex", justifyContent: "space-between", marginBottom: 10, paddingBottom: 10, borderBottom: "1px solid #222" }}>
                    <div>
                      <span style={{ fontSize: 14, color: "#fff" }}>{item.quantity}× {item.dishName}</span>
                      {item.selectedOptions?.length > 0 && (
                        <span style={{ display: "block", fontSize: 11, color: "#999" }}>{juntarOpciones(item.selectedOptions.map(o => o.optionName))}</span>
                      )}
                      {item.notes && <span style={{ display: "block", fontSize: 11, color: "#999", fontStyle: "italic" }}>&quot;{item.notes}&quot;</span>}
                    </div>
                    <span style={{ fontSize: 14, fontWeight: 600, color: ACCENT, flexShrink: 0, marginLeft: 12 }}>{fmtCLP(item.unitTotal * item.quantity)}</span>
                  </div>
                ))}
                <div style={{ display: "flex", justifyContent: "space-between", paddingTop: 6 }}>
                  <span style={{ fontSize: 14, fontWeight: 700, color: "#fff" }}>Total</span>
                  <span style={{ fontSize: 16, fontWeight: 800, color: ACCENT }}>{fmtCLP(selected.total)}</span>
                </div>
              </div>
              {selected.notes && (
                <div style={{ background: "#111", borderRadius: 10, padding: "12px 14px" }}>
                  <p style={{ fontSize: 11, color: "#999", margin: "0 0 4px", textTransform: "uppercase" }}>Notas</p>
                  <p style={{ fontSize: 13, color: "#aaa", margin: 0 }}>{selected.notes}</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
