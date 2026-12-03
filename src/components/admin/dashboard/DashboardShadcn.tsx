"use client";
import { useState, useEffect, useCallback } from "react";
import { useAdminSession } from "@/lib/admin/useAdminSession";
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Cell } from "recharts";
import { Store, QrCode, ShoppingCart, Cake, Wallet, RefreshCw } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const GOLD = "#F4A623";
const PERIODS = [
  { key: "today", label: "Hoy" }, { key: "yesterday", label: "Ayer" },
  { key: "week", label: "Semana" }, { key: "month", label: "Mes" }, { key: "custom", label: "Rango" },
] as const;

interface DashData {
  period: string; from: string; to: string;
  totalSessions: number; uniqueGuests: number; avgDurationSec: number; birthdaysSaved: number;
  restaurantRanking: { name: string; uniqueGuests: number }[];
  birthdaysByRestaurant: { name: string; count: number }[];
}
interface EcomData {
  overview: { totalOrders: number; paidOrders: number; totalRevenue: number; avgTicket: number; uniqueCustomers: number; repeatRate: number; pickupCount: number; deliveryCount: number };
  byRestaurant: { id: string; name: string; orders: number; revenue: number }[];
  topDishes: { name: string; qty: number; revenue: number }[];
}
interface BillingRow {
  id: string; name: string; plan: string; subscriptionStatus: string;
  currentPeriodEnd: string | null; lastPaymentAt: string | null; trialEndsAt: string | null;
  billingExempt: boolean; daysLeft: number | null; netAmount: number; grossAmount: number; method: string; billingRut: string | null;
}
interface BillingData { restaurants: BillingRow[]; totalMonthlyRevenue: number }

const fmtMoney = (n: number) => `$${n.toLocaleString("es-CL")}`;
const fmtDate = (iso: string | null) => !iso ? "—" : new Date(iso).toLocaleDateString("es-CL", { day: "numeric", month: "short", year: "numeric" });
const fmtDuration = (sec: number) => !sec ? "—" : sec < 60 ? `${sec}s` : `${Math.floor(sec / 60)}m ${sec % 60}s`;

const STATUS: Record<string, { label: string; variant: "success" | "secondary" | "destructive" | "warning" | "outline" }> = {
  ACTIVE: { label: "Activo", variant: "success" }, TRIALING: { label: "Trial", variant: "secondary" },
  CANCELED: { label: "Cancelado", variant: "destructive" }, PAST_DUE: { label: "Vencido", variant: "warning" },
  UNPAID: { label: "Sin pagar", variant: "warning" }, NONE: { label: "Sin plan", variant: "outline" },
};
const PLAN_COLOR: Record<string, string> = { PREMIUM: "#a855f7", GOLD: "#d97706", SILVER: "#64748b", FREE: "#78716c" };
const BAR_COLORS = ["#F4A623", "#fbbf24", "#fcd34d", "#fde68a", "#60a5fa", "#93c5fd", "#34d399", "#6ee7b7", "#f472b6", "#f9a8d4"];

function StatCard({ label, value, sub, icon: Icon, tint }: { label: string; value: string | number; sub?: string; icon: React.ComponentType<{ size?: number }>; tint: string }) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-1 p-4">
        <div className="mb-1 grid h-9 w-9 place-items-center rounded-lg" style={{ background: `${tint}1a`, color: tint }}>
          <Icon size={18} />
        </div>
        <p className="text-2xl font-extrabold leading-none text-foreground">{value}</p>
        <p className="text-xs font-medium text-muted-foreground">{label}</p>
        {sub && <p className="text-[11px] text-muted-foreground/80">{sub}</p>}
      </CardContent>
    </Card>
  );
}

function ChartCard({ title, data, valueFmt }: { title: string; data: { name: string; value: number; extra?: string }[]; valueFmt?: (n: number) => string }) {
  const h = Math.max(140, data.length * 34);
  return (
    <Card>
      <CardHeader className="pb-2"><CardTitle className="text-sm">{title}</CardTitle></CardHeader>
      <CardContent className="pt-0">
        <ResponsiveContainer width="100%" height={h}>
          <BarChart data={data} layout="vertical" margin={{ left: 0, right: 48, top: 4, bottom: 4 }}>
            <XAxis type="number" hide />
            <YAxis type="category" dataKey="name" width={130} tick={{ fontSize: 12, fill: "#57534e" }} tickLine={false} axisLine={false} />
            <Tooltip cursor={{ fill: "rgba(244,166,35,0.06)" }} formatter={(v: number) => [valueFmt ? valueFmt(v) : v, ""]} contentStyle={{ borderRadius: 10, border: "1px solid #e7e5e4", fontSize: 12 }} />
            <Bar dataKey="value" radius={[4, 4, 4, 4]} barSize={16}>
              {data.map((_, i) => <Cell key={i} fill={BAR_COLORS[i % BAR_COLORS.length]} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </CardContent>
    </Card>
  );
}

function BillingSection({ data }: { data: BillingData }) {
  const [tab, setTab] = useState<"activos" | "trial" | "vencidos" | "todos">("activos");
  const rows = data.restaurants.filter(r => {
    if (tab === "activos") return r.subscriptionStatus === "ACTIVE" && !r.billingExempt;
    if (tab === "trial") return r.subscriptionStatus === "TRIALING";
    if (tab === "vencidos") return ["CANCELED", "PAST_DUE", "UNPAID"].includes(r.subscriptionStatus);
    return true;
  });
  const count = (k: typeof tab) => k === "todos" ? data.restaurants.length
    : k === "activos" ? data.restaurants.filter(r => r.subscriptionStatus === "ACTIVE" && !r.billingExempt).length
    : k === "trial" ? data.restaurants.filter(r => r.subscriptionStatus === "TRIALING").length
    : data.restaurants.filter(r => ["CANCELED", "PAST_DUE", "UNPAID"].includes(r.subscriptionStatus)).length;
  const totalGross = data.totalMonthlyRevenue + Math.round(data.totalMonthlyRevenue * 0.19);
  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0">
        <CardTitle className="flex items-center gap-2 text-sm"><Wallet size={16} /> Facturación</CardTitle>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          Ingresos mensuales: <span className="text-base font-extrabold text-emerald-600">{fmtMoney(data.totalMonthlyRevenue)}</span> neto · {fmtMoney(totalGross)} c/IVA
        </div>
      </CardHeader>
      <CardContent>
        <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)} className="mb-3">
          <TabsList>
            <TabsTrigger value="activos">Activos ({count("activos")})</TabsTrigger>
            <TabsTrigger value="trial">Trial ({count("trial")})</TabsTrigger>
            <TabsTrigger value="vencidos">Vencidos ({count("vencidos")})</TabsTrigger>
            <TabsTrigger value="todos">Todos ({count("todos")})</TabsTrigger>
          </TabsList>
        </Tabs>
        {rows.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Sin registros</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Local</TableHead><TableHead>Plan</TableHead><TableHead>Estado</TableHead>
                <TableHead className="text-right">Monto</TableHead><TableHead className="text-center">Días</TableHead>
                <TableHead>Vence</TableHead><TableHead>Método</TableHead><TableHead>RUT</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map(r => {
                const st = STATUS[r.subscriptionStatus] || STATUS.NONE;
                const urgent = r.daysLeft !== null && r.daysLeft <= 5;
                return (
                  <TableRow key={r.id}>
                    <TableCell className="max-w-[180px] truncate font-semibold text-foreground">{r.name}</TableCell>
                    <TableCell><span className="text-xs font-bold" style={{ color: PLAN_COLOR[r.plan] || "#78716c" }}>{r.plan}</span></TableCell>
                    <TableCell>{r.billingExempt ? <Badge variant="secondary">Bonificado</Badge> : <Badge variant={st.variant}>{st.label}</Badge>}</TableCell>
                    <TableCell className="text-right font-bold" style={{ color: r.subscriptionStatus === "ACTIVE" && !r.billingExempt ? "#059669" : "#78716c" }}>{r.billingExempt ? "—" : fmtMoney(r.netAmount)}</TableCell>
                    <TableCell className="text-center">
                      {r.daysLeft === null ? <span className="text-muted-foreground">—</span>
                        : r.daysLeft <= 0 ? <span className="font-bold text-rose-500">Vencido</span>
                        : <span className={urgent ? "font-bold text-orange-500" : "text-muted-foreground"}>{r.daysLeft}d</span>}
                    </TableCell>
                    <TableCell className={urgent ? "text-orange-500" : "text-muted-foreground"}>{fmtDate(r.currentPeriodEnd || r.trialEndsAt)}</TableCell>
                    <TableCell><span className="text-xs font-semibold text-muted-foreground">{r.method}</span></TableCell>
                    <TableCell className="font-mono text-foreground">{r.billingRut ? r.billingRut.replace(/\./g, "") : "—"}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

export default function DashboardShadcn() {
  const { restaurants, isSuper, loading: sessionLoading, selectedRestaurantId } = useAdminSession();
  const [filterRestaurant, setFilterRestaurant] = useState("");
  const [period, setPeriod] = useState<string>("today");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [data, setData] = useState<DashData | null>(null);
  const [billing, setBilling] = useState<BillingData | null>(null);
  const [ecom, setEcom] = useState<EcomData | null>(null);
  const [loading, setLoading] = useState(true);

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
    fetch(`/api/admin/dashboard?${params}`).then(r => r.json()).then(d => { if (!d.error) setData(d); }).catch(() => {}).finally(() => setLoading(false));
  }, [sessionLoading, isSuper, filterRestaurant, selectedRestaurantId, period, customFrom, customTo]);

  useEffect(() => { fetchData(); }, [fetchData]);
  useEffect(() => {
    if (!isSuper) return;
    fetch("/api/admin/billing").then(r => r.json()).then(setBilling).catch(() => {});
    fetch("/api/admin/ecommerce-dashboard").then(r => r.json()).then(d => { if (!d.error) setEcom(d); }).catch(() => {});
  }, [isSuper]);

  if (loading || sessionLoading) {
    return (
      <div className="grid place-items-center py-24 text-muted-foreground">
        <RefreshCw className="mb-3 animate-spin" style={{ color: GOLD }} />
        <p className="text-sm">Cargando…</p>
      </div>
    );
  }
  if (!data) return <div className="py-16 text-center text-muted-foreground">Sin datos disponibles</div>;

  const periodLabel = PERIODS.find(p => p.key === period)?.label || period;
  const ov = ecom?.overview;

  return (
    <div className="mx-auto max-w-5xl pb-10">
      {/* Header */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-foreground">Dashboard</h1>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {periodLabel} · {new Date(data.from).toLocaleDateString("es-CL", { day: "numeric", month: "short" })} → {new Date(data.to).toLocaleDateString("es-CL", { day: "numeric", month: "short" })}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isSuper && (
            <select value={filterRestaurant} onChange={e => setFilterRestaurant(e.target.value)}
              className="h-9 rounded-md border border-input bg-background px-3 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <option value="">Todos los locales</option>
              {restaurants.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          )}
          <Button variant="outline" size="icon" onClick={fetchData} title="Actualizar"><RefreshCw size={16} /></Button>
        </div>
      </div>

      {/* Periodo */}
      <div className="mb-5 flex flex-wrap gap-2">
        {PERIODS.map(p => (
          <Button key={p.key} variant={period === p.key ? "default" : "outline"} size="sm" className="rounded-full" onClick={() => setPeriod(p.key)}>{p.label}</Button>
        ))}
      </div>
      {period === "custom" && (
        <div className="mb-5 flex flex-wrap items-center gap-2">
          <input type="date" value={customFrom} onChange={e => setCustomFrom(e.target.value)} className="h-9 rounded-md border border-input bg-background px-3 text-sm outline-none" />
          <span className="text-muted-foreground">→</span>
          <input type="date" value={customTo} onChange={e => setCustomTo(e.target.value)} className="h-9 rounded-md border border-input bg-background px-3 text-sm outline-none" />
          <Button size="sm" onClick={fetchData}>Aplicar</Button>
        </div>
      )}

      {/* Stat cards */}
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        {isSuper && billing && (
          <StatCard icon={Wallet} tint="#059669" label="MRR" value={fmtMoney(billing.totalMonthlyRevenue)}
            sub={`${billing.restaurants.filter(r => r.subscriptionStatus === "ACTIVE" && !r.billingExempt).length} locales activos`} />
        )}
        <StatCard icon={QrCode} tint={GOLD} label="Visitas carta QR" value={data.uniqueGuests} sub={`${data.totalSessions} sesiones · ${fmtDuration(data.avgDurationSec)} prom.`} />
        {ov && ov.totalOrders > 0 && (
          <StatCard icon={ShoppingCart} tint="#2563eb" label="Pedidos tienda" value={ov.totalOrders} sub={`${ov.paidOrders} pagados · ${ov.uniqueCustomers} clientes`} />
        )}
        <StatCard icon={Cake} tint="#db2777" label="Cumpleaños" value={data.birthdaysSaved} />
      </div>

      {/* Rankings (charts) */}
      <div className="mb-5 grid gap-3 md:grid-cols-2">
        {data.restaurantRanking.length > 1 && (
          <ChartCard title="Visitas carta QR por local" data={data.restaurantRanking.slice(0, 10).map(r => ({ name: r.name, value: r.uniqueGuests }))} />
        )}
        {ecom && ecom.byRestaurant.length > 0 && (
          <ChartCard title="Pedidos tienda por local" data={ecom.byRestaurant.slice(0, 10).map(r => ({ name: r.name, value: r.orders }))} />
        )}
        {ecom && ecom.topDishes.length > 0 && (
          <ChartCard title="Top platos vendidos" data={ecom.topDishes.slice(0, 8).map(d => ({ name: d.name, value: d.qty }))} />
        )}
        {data.birthdaysByRestaurant && data.birthdaysByRestaurant.length > 0 && (
          <ChartCard title="Cumpleaños por local" data={data.birthdaysByRestaurant.slice(0, 10).map(r => ({ name: r.name, value: r.count }))} />
        )}
      </div>

      {isSuper && billing && <BillingSection data={billing} />}
    </div>
  );
}
