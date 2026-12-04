"use client";
import { useState, useEffect, useMemo, useRef } from "react";
import { STAGE_META, ENGAGEMENT_CRITERIA, type LifecycleStage } from "@/lib/admin/lifecycle";

const F = "var(--font-display)";
const GOLD = "#F4A623";

type Stage = LifecycleStage;

const STAGE_FILTERS: { key: string; label: string; stages: Stage[] }[] = [
  { key: "todos",     label: "Todos",        stages: [] },
  { key: "leads",     label: "Leads",        stages: ["LEAD_PROCESANDO", "LEAD_FALLIDO", "LEAD_NO_VIO", "LEAD_VIO_NO_ACTIVO"] },
  { key: "trial",     label: "Trial",        stages: ["TRIAL_USANDO", "TRIAL_ACTIVO", "TRIAL_DORMIDO"] },
  { key: "activos",   label: "Activos",      stages: ["ACTIVO", "BONIFICADO"] },
  { key: "dormidos",  label: "Dormidos",     stages: ["DORMIDO", "ACTIVADO_SIN_USO", "TRIAL_DORMIDO"] },
  { key: "vencidos",  label: "Vencidos",     stages: ["TRIAL_VENCIDO"] },
  { key: "demo",      label: "Demo",         stages: ["DEMO"] },
];

interface Entry {
  id: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  commune: string | null;
  owner: { name: string; email: string; whatsapp: string | null } | null;
  stage: Stage;
  engagement: number;
  engagementChecks: boolean[];
  lastActivity: string | null;
  salud: string;
  plan: string;
  billingExempt: boolean;
  subscriptionStatus: string;
  mpPayerEmail: string | null;
  currentPeriodEnd: string | null;
  lastPaymentAt: string | null;
  customPlanPriceNet: number | null;
  billingCustomPrice: number | null;
  billingSubscriptions: { itemId: string; itemType: string; categoryId: string | null; status: string; priceOverride: number | null }[];
  sessions7d: number;
  totalSessions: number;
  dishes: number;
  categories: number;
  createdAt: string;
  trialDaysLeft: number | null;
  leadId: string | null;
  leadOwner: string | null;
  leadEmail: string | null;
  leadWhatsapp: string | null;
  ownerId: string | null;
  cartaOriginalUrl: string | null;
  cartaType: string | null;
  leadTimeline: { deliveredAt: string | null; emailOpenedAt: string | null; emailClickedAt: string | null; activatedAt: string | null } | null;
}

interface Stats {
  total: number; leads: number; enTrial: number; activos: number;
  dormidos: number; vencidos: number; tasaActivacion: number;
}

interface DetailData {
  recentActivity: { action: string; details?: any; createdAt: string }[];
  emailsSent: { purpose: string; status: string; openedAt: string | null; clickedAt: string | null; createdAt: string }[];
  leadEvents: any[];
}

function timeAgo(iso: string | null): string {
  if (!iso) return "Nunca";
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "Ahora";
  if (mins < 60) return `Hace ${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `Hace ${hrs}h`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `Hace ${days}d`;
  return `Hace ${Math.floor(days / 30)}mes`;
}

function getInitials(name: string) {
  return name.split(" ").map(w => w[0] || "").join("").slice(0, 2).toUpperCase();
}

const SALUD_COLORS: Record<string, string> = { green: "#4ade80", yellow: "#fbbf24", red: "#f87171", gray: "#999" };
const SALUD_LABELS: Record<string, string> = { green: "Activo", yellow: "Tibio", red: "Dormido", gray: "Sin owner" };

const ACTION_LABELS: Record<string, string> = {
  panel_login: "Inicio sesión", panel_visit: "Visitó panel", dish_edit: "Editó plato",
  dish_create: "Creó plato", dish_delete: "Eliminó plato", photo_upload: "Subió foto",
  category_edit: "Editó categoría", category_create: "Creó categoría",
  promo_create: "Creó oferta", promo_edit: "Editó oferta", settings_change: "Cambió config",
  announcement_create: "Creó anuncio", menu_import: "Importó carta",
  plan_modal_opened: "Abrió modal de planes",
  plan_tab_viewed: "Vio plan",
  plan_subscribe_clicked: "Intentó suscribirse",
  plan_page_visited: "Visitó suscripción",
  pedidos_online_visit: "Entró a Pedidos por WhatsApp",
  pedidos_online_activated: "✅ Activó Pedidos por WhatsApp",
  pedidos_online_deactivated: "Desactivó Pedidos por WhatsApp",
};

export default function LifecyclePage() {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("todos");
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [detailCache, setDetailCache] = useState<Record<string, DetailData>>({});
  const [detailLoading, setDetailLoading] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<"name" | "owner" | "stage" | "engagement" | "lastActivity" | "salud" | "createdAt">("lastActivity");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  const [showCreateStore, setShowCreateStore] = useState(false);
  const [cached, setCached] = useState(false);
  const [computedAt, setComputedAt] = useState<string | null>(null);
  const [total, setTotal] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const pageRef = useRef(1);

  const loadData = async () => {
    setLoading(true);
    pageRef.current = 1;
    // 1. Mostrar datos cacheados inmediatamente
    try {
      const res = await fetch(`/api/admin/lifecycle?limit=20`);
      const data = await res.json();
      if (data.entries?.length) {
        setEntries(data.entries);
        setStats(data.stats || null);
        setTotal(data.total || 0);
        setCached(!!data.cached);
        setComputedAt(data.computedAt || null);
        setLoading(false);
        // 2. Recalcular en background y actualizar silenciosamente
        fetch("/api/admin/lifecycle", { method: "POST" }).then(() =>
          fetch(`/api/admin/lifecycle?limit=20`).then(r => r.json()).then(fresh => {
            if (fresh.entries?.length) {
              setEntries(fresh.entries);
              setStats(fresh.stats || null);
              setTotal(fresh.total || 0);
              setComputedAt(fresh.computedAt || null);
            }
          }).catch(() => {})
        ).catch(() => {});
        return;
      }
    } catch {}
    // Sin caché: recalcular y esperar
    try { await fetch("/api/admin/lifecycle", { method: "POST" }); } catch {}
    fetch(`/api/admin/lifecycle?limit=20`).then(r => r.json()).then(data => {
      setEntries(data.entries || []);
      setStats(data.stats || null);
      setTotal(data.total || 0);
      setComputedAt(data.computedAt || null);
    }).catch(() => {}).finally(() => setLoading(false));
  };

  const refreshData = loadData;

  const loadMore = () => {
    const nextPage = pageRef.current + 1;
    setLoadingMore(true);
    fetch(`/api/admin/lifecycle?page=${nextPage}&limit=20`).then(r => r.json()).then(data => {
      setEntries(prev => [...prev, ...(data.entries || [])]);
      pageRef.current = nextPage;
    }).catch(() => {}).finally(() => setLoadingMore(false));
  };

  useEffect(() => { loadData(); }, []);

  // Cuando hay búsqueda activa y no están todos cargados, traer todos para buscar en el total
  const allLoadedRef = useRef(false);
  useEffect(() => {
    if (!search.trim() || allLoadedRef.current || entries.length >= total) return;
    allLoadedRef.current = true;
    fetch(`/api/admin/lifecycle?limit=2000`).then(r => r.json()).then(data => {
      setEntries(data.entries || []);
      setTotal(data.total || 0);
    }).catch(() => {});
  }, [search, entries.length, total]);

  const handleExpand = (id: string) => {
    if (expanded === id) { setExpanded(null); return; }
    setExpanded(id);
    if (detailCache[id]) return; // already loaded
    setDetailLoading(id);
    fetch(`/api/admin/lifecycle/detail?id=${id}`)
      .then(r => r.json())
      .then(data => setDetailCache(prev => ({ ...prev, [id]: data })))
      .catch(() => setDetailCache(prev => ({ ...prev, [id]: { recentActivity: [], emailsSent: [], leadEvents: [] } })))
      .finally(() => setDetailLoading(prev => prev === id ? null : prev));
  };

  const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

  const SALUD_ORDER: Record<string, number> = { green: 0, yellow: 1, red: 2, gray: 3 };

  const filtered = useMemo(() => {
    let list = entries;
    const sf = STAGE_FILTERS.find(f => f.key === filter);
    if (sf && sf.stages.length > 0) list = list.filter(e => sf.stages.includes(e.stage));
    if (search) {
      const q = norm(search);
      list = list.filter(e =>
        norm(e.name).includes(q) ||
        norm(e.owner?.name || "").includes(q) ||
        norm(e.owner?.email || "").includes(q) ||
        norm(e.leadOwner || "").includes(q) ||
        norm(e.leadEmail || "").includes(q)
      );
    }
    const dir = sortDir === "asc" ? 1 : -1;
    list = [...list].sort((a, b) => {
      switch (sortBy) {
        case "name": return dir * a.name.localeCompare(b.name);
        case "owner": return dir * (a.owner?.name || a.leadOwner || "zzz").localeCompare(b.owner?.name || b.leadOwner || "zzz");
        case "stage": return dir * a.stage.localeCompare(b.stage);
        case "engagement": return dir * (a.engagement - b.engagement);
        case "lastActivity": {
          const ta = a.lastActivity ? new Date(a.lastActivity).getTime() : 0;
          const tb = b.lastActivity ? new Date(b.lastActivity).getTime() : 0;
          return dir * (ta - tb);
        }
        case "salud": return dir * ((SALUD_ORDER[a.salud] ?? 9) - (SALUD_ORDER[b.salud] ?? 9));
        case "createdAt": return dir * (new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
        default: return 0;
      }
    });
    return list;
  }, [entries, filter, search, sortBy, sortDir]);

  const displayed = search.trim() ? filtered : filtered;

  const statCards = stats ? [
    { label: "Total", value: stats.total, color: "var(--adm-text)" },
    { label: "Leads", value: stats.leads, color: "#60a5fa" },
    { label: "En Trial", value: stats.enTrial, color: "#a855f7" },
    { label: "Activos", value: stats.activos, color: "#4ade80" },
    { label: "Dormidos", value: stats.dormidos, color: "#f87171" },
    { label: "Tasa Activación", value: `${stats.tasaActivacion}%`, color: GOLD },
  ] : [];

  if (loading) return <div className="qc-loading" />;

  return (
    <div style={{ padding: "0 0 40px" }}>
      <style>{`
        @media (max-width: 640px) {
          .lc-card-top { flex-wrap: wrap; gap: 6px !important; padding: 12px 14px !important; }
          .lc-card-meta { display: none !important; }
          .lc-search { width: 100% !important; }
          .lc-mod-row { display: none !important; }
          .lc-detail-grid { grid-template-columns: 1fr !important; }
        }
      `}</style>
      {/* Header */}
      <div style={{ padding: "20px 0", borderBottom: "1px solid var(--adm-card-border)", marginBottom: 16 }}>
        <h1 style={{ fontFamily: F, fontSize: "1.35rem", fontWeight: 800, color: "var(--adm-text)", margin: 0 }}>Clientes</h1>
      </div>

      {/* Search + Filters */}
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginBottom: 16, padding: "0 0 16px", borderBottom: "1px solid var(--adm-card-border)" }}>
        <input
          placeholder="Buscar local, dueño o email..."
          value={search}
          onChange={e => setSearch(e.target.value)}
          style={{
            flex: 1, minWidth: 200, height: 38, borderRadius: 10, border: "1.5px solid var(--adm-card-border)",
            background: "var(--adm-card)", color: "var(--adm-text)", padding: "0 14px", fontSize: 14,
            fontFamily: F, outline: "none",
          }}
        />
        {STAGE_FILTERS.map(f => {
          const count = f.stages.length === 0 ? entries.length : entries.filter(e => f.stages.includes(e.stage)).length;
          const active = filter === f.key;
          return (
            <button key={f.key} onClick={() => setFilter(f.key)} style={{
              padding: "6px 14px", borderRadius: 20, fontSize: 12, fontWeight: 600, cursor: "pointer",
              background: active ? "var(--adm-text)" : "var(--adm-card)",
              border: `1px solid ${active ? "var(--adm-text)" : "var(--adm-card-border)"}`,
              color: active ? "var(--adm-card)" : "var(--adm-text3)",
            }}>
              {f.label} <span style={{ opacity: 0.6, marginLeft: 2 }}>{count}</span>
            </button>
          );
        })}
        <select value={`${sortBy}-${sortDir}`} onChange={e => { const [k, d] = e.target.value.split("-"); setSortBy(k as any); setSortDir(d as any); }} style={{
          padding: "6px 10px", borderRadius: 8, border: "1px solid var(--adm-card-border)",
          background: "var(--adm-card)", color: "var(--adm-text3)", fontFamily: F, fontSize: 12, cursor: "pointer",
        }}>
          <option value="lastActivity-desc">Actividad ↓</option>
          <option value="lastActivity-asc">Actividad ↑</option>
          <option value="name-asc">Nombre A-Z</option>
          <option value="name-desc">Nombre Z-A</option>
          <option value="createdAt-desc">Recientes</option>
          <option value="engagement-desc">Engagement ↓</option>
        </select>
      </div>

      {/* Card list */}
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {displayed.map(entry => {
          const ownerName = entry.owner?.name || entry.leadOwner || null;
          const ownerEmail = entry.owner?.email || entry.leadEmail || null;
          const ownerWa = entry.owner?.whatsapp || entry.leadWhatsapp || null;
          const meta = STAGE_META[entry.stage] || STAGE_META.DEMO;
          const isOpen = expanded === entry.id;

          return (
          <div key={entry.id} style={{
            background: "var(--adm-card)", border: `1.5px solid ${isOpen ? GOLD + "40" : "var(--adm-card-border)"}`,
            borderRadius: 16, overflow: "hidden", transition: "border-color 0.2s", boxShadow: "var(--adm-card-shadow)",
          }}>
            {/* Card top */}
            <div className="lc-card-top" onClick={() => handleExpand(entry.id)} style={{
              display: "flex", alignItems: "center", gap: 12, padding: "14px 18px", cursor: "pointer",
            }}>
              {entry.logoUrl ? (
                <img src={entry.logoUrl} alt="" style={{ width: 40, height: 40, borderRadius: 12, objectFit: "cover", flexShrink: 0 }} />
              ) : (
                <div style={{ width: 40, height: 40, borderRadius: 12, background: "#f4f5f7", color: "#555", fontSize: 14, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                  {getInitials(entry.name)}
                </div>
              )}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontFamily: F, fontSize: 14, fontWeight: 700, color: "var(--adm-text)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{entry.name}</div>
                <div style={{ fontSize: "0.7rem", color: "var(--adm-text3)", marginTop: 3, display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                  {entry.commune && <span>{entry.commune.replace(/-/g, " ").replace(/\b\w/g, c => c.toUpperCase())}</span>}
                  {entry.billingExempt && <span style={{ fontSize: 10, fontWeight: 700, background: "#f0fdf4", color: "#16a34a", padding: "1px 6px", borderRadius: 4 }}>Bonificado</span>}
                  {(entry.billingSubscriptions || []).length > 0 && <span style={{ fontSize: 10, fontWeight: 600, color: "var(--adm-text3)" }}>{(entry.billingSubscriptions || []).length} módulos</span>}
                  {entry.subscriptionStatus === "ACTIVE" && <span style={{ fontSize: 10, fontWeight: 600, color: "#16a34a" }}>Activo</span>}
                  {entry.subscriptionStatus === "TRIALING" && <span style={{ fontSize: 10, fontWeight: 600, color: "#d97706" }}>Trial{entry.trialDaysLeft != null ? ` ${entry.trialDaysLeft}d` : ""}</span>}
                </div>
              </div>
              {/* Entrar como él */}
              {entry.ownerId ? (
                <button onClick={async (e) => { e.stopPropagation(); const res = await fetch("/api/admin/impersonate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ownerId: entry.ownerId }) }); if (res.ok) { try { localStorage.setItem("panel_selected_restaurant", entry.id); } catch {} window.open("/panel", "_blank"); } }} style={{ background: "none", border: "1px solid var(--adm-card-border)", borderRadius: 8, padding: "5px 10px", fontSize: 11, fontWeight: 600, color: GOLD, cursor: "pointer", flexShrink: 0, transition: "border-color .15s" }}>Entrar ↗</button>
              ) : (
                <button onClick={(e) => { e.stopPropagation(); window.open(`/api/panel/demo-auth?slug=${encodeURIComponent(entry.slug)}`, "_blank"); }} style={{ background: "none", border: "1px solid var(--adm-card-border)", borderRadius: 8, padding: "5px 10px", fontSize: 11, fontWeight: 600, color: "var(--adm-text3)", cursor: "pointer", flexShrink: 0 }}>Demo ↗</button>
              )}
              {/* Chevron */}
              <svg style={{ transition: "transform 0.2s", color: "var(--adm-text3)", flexShrink: 0, transform: isOpen ? "rotate(180deg)" : "none" }} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m6 9 6 6 6-6" /></svg>
            </div>

            {/* Modules row — from real BillingSubscription data (hidden on mobile) */}
            {(() => {
              const subs = entry.billingSubscriptions || [];
              const activeIds = new Set(subs.map(s => s.itemId));
              const MODULE_CATALOG = [
                { id: "carta-qr", icon: "📱", label: "Carta QR" },
                { id: "pedidos-wa", icon: "💬", label: "Pedidos WA" },
                { id: "loyalty", icon: "🎁", label: "Loyalty" },
                { id: "pos-inicial", icon: "💻", label: "POS Inicial" },
                { id: "pos-evolucion", icon: "💻", label: "POS Evolución" },
                { id: "pos-expande", icon: "💻", label: "POS Expande" },
                { id: "tienda-pequeno", icon: "🛒", label: "Tienda Pequeño" },
                { id: "tienda-crecer", icon: "🛒", label: "Tienda Crecer" },
                { id: "tienda-alto", icon: "🛒", label: "Tienda Alto" },
                { id: "mesas", icon: "🍽️", label: "Mesas" },
                { id: "apps-delivery", icon: "🚗", label: "Apps Delivery" },
                { id: "repartidores", icon: "🚴", label: "Repartidores" },
                { id: "recuperacion", icon: "📧", label: "Recuperación" },
                { id: "boletas", icon: "🧾", label: "Boletas" },
              ];
              // Show active items first, then inactive common ones
              const active = MODULE_CATALOG.filter(m => activeIds.has(m.id));
              const inactiveCommon = MODULE_CATALOG.filter(m => !activeIds.has(m.id) && ["carta-qr", "pedidos-wa", "loyalty"].includes(m.id));
              const modules = [...active, ...inactiveCommon];
              if (modules.length === 0) return null;
              return (
                <div className="lc-mod-row" style={{ display: "flex", gap: 5, flexWrap: "wrap", padding: "0 20px 14px", borderBottom: "1px solid var(--adm-card-border)" }}>
                  {modules.map(m => {
                    const on = activeIds.has(m.id);
                    return (
                      <span key={m.id} style={{
                        padding: "4px 10px", borderRadius: 8, fontSize: 11, fontWeight: 700,
                        display: "inline-flex", alignItems: "center", gap: 4,
                        background: on ? "rgba(74,222,128,0.08)" : "rgba(136,136,136,0.04)",
                        color: on ? "#15803d" : "var(--adm-text3)",
                        border: `1px solid ${on ? "rgba(74,222,128,0.2)" : "var(--adm-card-border)"}`,
                      }}>
                        <span style={{ width: 8, height: 8, borderRadius: "50%", background: on ? "#16a34a" : "var(--adm-card-border)", flexShrink: 0 }} />
                        {m.icon} {m.label}
                      </span>
                    );
                  })}
                </div>
              );
            })()}

            {/* Expanded detail — prototipo HTML grid */}
            {isOpen && (
              <div style={{ padding: "16px 20px 20px", borderTop: "1px solid var(--adm-card-border)", background: "var(--adm-select-bg)" }} onClick={e => e.stopPropagation()}>
                <div className="lc-detail-grid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
                  {/* ── Servicios: planes como select + módulos como pills ── */}
                  <div style={{ background: "var(--adm-card)", border: "1px solid var(--adm-card-border)", borderRadius: 12, padding: 14 }}>
                    {(() => {
                      const subs = entry.billingSubscriptions || [];
                      const activeIds = new Set(subs.map(s => s.itemId));
                      const POS_PLANS = [
                        { id: "", label: "Sin POS" },
                        { id: "pos-inicial", label: "Inicial" },
                        { id: "pos-evolucion", label: "Evolución" },
                        { id: "pos-expande", label: "Expande" },
                      ];
                      const STORE_PLANS = [
                        { id: "", label: "Sin Tienda" },
                        { id: "tienda-pequeno", label: "Pequeño" },
                        { id: "tienda-crecer", label: "Crecer" },
                        { id: "tienda-alto", label: "Alto" },
                      ];
                      const MODULES = [
                        { id: "carta-qr", label: "Carta QR" },
                        { id: "pedidos-wa", label: "WhatsApp" },
                        { id: "loyalty", label: "Loyalty" },
                        { id: "apps-delivery", label: "Delivery" },
                        { id: "repartidores", label: "Repartidores" },
                        { id: "mesas", label: "Mesas" },
                        { id: "recuperacion", label: "Recuperación" },
                        { id: "boletas", label: "Boletas" },
                      ];
                      const activePos = POS_PLANS.find(p => p.id && activeIds.has(p.id))?.id || "";
                      const activeStore = STORE_PLANS.find(p => p.id && activeIds.has(p.id))?.id || "";

                      const updateSubs = async (newItems: { itemId: string; itemType: string; categoryId: string | null }[]) => {
                        await fetch("/api/billing/update-subscription", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: entry.id, items: newItems }) });
                        setEntries(prev => prev.map(e => e.id === entry.id ? { ...e, billingSubscriptions: newItems.map(i => ({ ...i, status: "ACTIVE", priceOverride: null })) } : e));
                      };

                      const buildItems = (posId: string, storeId: string, modIds: Set<string>) => {
                        const items: { itemId: string; itemType: string; categoryId: string | null }[] = [];
                        if (posId) items.push({ itemId: posId, itemType: "plan", categoryId: "__plans" });
                        if (storeId) items.push({ itemId: storeId, itemType: "plan", categoryId: "tienda-online" });
                        for (const id of modIds) items.push({ itemId: id, itemType: "addon", categoryId: null });
                        return items;
                      };

                      const activeMods = new Set(MODULES.filter(m => activeIds.has(m.id)).map(m => m.id));

                      const selStyle = (on: boolean): React.CSSProperties => ({
                        padding: "5px 10px", borderRadius: 7, fontSize: 11, fontWeight: 600, cursor: "pointer", border: "none",
                        background: on ? "#111" : "var(--adm-hover,#f4f5f7)", color: on ? "#fff" : "var(--adm-text3)", transition: "all .15s",
                      });

                      const pillStyle = (on: boolean): React.CSSProperties => ({
                        padding: "4px 10px", borderRadius: 20, fontSize: 11, fontWeight: 600, cursor: "pointer",
                        background: on ? "#f0fdf4" : "var(--adm-hover,#f4f5f7)", color: on ? "#16a34a" : "var(--adm-text3)",
                        border: `1px solid ${on ? "#bbf7d0" : "var(--adm-card-border)"}`, transition: "all .15s",
                      });

                      return (<>
                        {/* POS plan selector */}
                        <div style={{ marginBottom: 12 }}>
                          <div style={{ fontSize: 10, fontWeight: 700, color: "var(--adm-text3)", textTransform: "uppercase", letterSpacing: ".5px", marginBottom: 6 }}>POS</div>
                          <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                            {POS_PLANS.map(p => (
                              <button key={p.id} onClick={() => updateSubs(buildItems(p.id, activeStore, activeMods))} style={selStyle(p.id === activePos)}>{p.label}</button>
                            ))}
                          </div>
                        </div>
                        {/* Tienda plan selector */}
                        <div style={{ marginBottom: 12 }}>
                          <div style={{ fontSize: 10, fontWeight: 700, color: "var(--adm-text3)", textTransform: "uppercase", letterSpacing: ".5px", marginBottom: 6 }}>Tienda Online</div>
                          <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                            {STORE_PLANS.map(p => (
                              <button key={p.id} onClick={() => updateSubs(buildItems(activePos, p.id, activeMods))} style={selStyle(p.id === activeStore)}>{p.label}</button>
                            ))}
                          </div>
                        </div>
                        {/* Modules as pills */}
                        <div>
                          <div style={{ fontSize: 10, fontWeight: 700, color: "var(--adm-text3)", textTransform: "uppercase", letterSpacing: ".5px", marginBottom: 6 }}>Módulos</div>
                          <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                            {MODULES.map(m => {
                              const on = activeMods.has(m.id);
                              return (
                                <button key={m.id} onClick={() => {
                                  const next = new Set(activeMods);
                                  if (on) next.delete(m.id); else next.add(m.id);
                                  updateSubs(buildItems(activePos, activeStore, next));
                                }} style={pillStyle(on)}>{m.label}</button>
                              );
                            })}
                          </div>
                        </div>
                      </>);
                    })()}
                  </div>

                  {/* ── Facturación ── */}
                  <div style={{ background: "var(--adm-card)", border: "1px solid var(--adm-card-border)", borderRadius: 12, padding: 14 }}>
                    <h3 style={{ fontSize: 11, fontWeight: 700, color: "var(--adm-text3)", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: 10 }}>Facturación</h3>
                    {(() => {
                      const subs = entry.billingSubscriptions || [];
                      const subtotal = subs.reduce((s, sub) => s + (sub.priceOverride ?? 0), 0);
                      const customPrice = entry.billingCustomPrice;
                      const totalNet = customPrice ?? subtotal;
                      const totalGross = Math.round(totalNet * 1.19);
                      return (<>
                        {subs.length > 0 && <div style={{ display: "flex", justifyContent: "space-between", padding: "5px 0", fontSize: 13 }}>
                          <span style={{ color: "var(--adm-text3)" }}>Subtotal</span>
                          <span style={{ fontWeight: 700, color: "var(--adm-text)" }}>${totalNet.toLocaleString("es-CL")}</span>
                        </div>}
                        {customPrice && customPrice !== subtotal && <div style={{ display: "flex", justifyContent: "space-between", padding: "5px 0", fontSize: 13 }}>
                          <span style={{ color: "var(--adm-text3)" }}>Precio especial</span>
                          <span style={{ fontWeight: 700, color: GOLD }}>${customPrice.toLocaleString("es-CL")}</span>
                        </div>}
                        <div style={{ background: "#fffbeb", border: "1px solid #fde68a", borderRadius: 10, padding: "10px 14px", marginTop: 10, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                          <span style={{ fontSize: 12, fontWeight: 600, color: "#92400e" }}>Total neto + IVA</span>
                          <span style={{ fontFamily: "monospace", fontSize: 18, fontWeight: 900, color: GOLD }}>${totalGross.toLocaleString("es-CL")}</span>
                        </div>
                        <div style={{ display: "flex", justifyContent: "space-between", padding: "5px 0", fontSize: 13, marginTop: 6 }}>
                          <span style={{ color: "var(--adm-text3)" }}>Estado</span>
                          <span style={{ fontWeight: 700, color: entry.subscriptionStatus === "ACTIVE" ? "#16a34a" : entry.subscriptionStatus === "TRIALING" ? GOLD : "#ef4444" }}>
                            {entry.subscriptionStatus === "ACTIVE" ? "Al día" : entry.subscriptionStatus === "TRIALING" ? "Trial" : entry.subscriptionStatus === "NONE" ? "Sin cobro" : entry.subscriptionStatus}
                          </span>
                        </div>
                        <div style={{ display: "flex", justifyContent: "space-between", padding: "5px 0", fontSize: 13 }}>
                          <span style={{ color: "var(--adm-text3)" }}>Último pago</span>
                          <span style={{ fontWeight: 700, color: entry.lastPaymentAt ? "var(--adm-text)" : "var(--adm-text3)" }}>
                            {entry.lastPaymentAt ? new Date(entry.lastPaymentAt).toLocaleDateString("es-CL", { day: "numeric", month: "short" }) : "Nunca"}
                          </span>
                        </div>
                      </>);
                    })()}
                  </div>

                  {/* ── Dueño ── */}
                  <div style={{ background: "var(--adm-card)", border: "1px solid var(--adm-card-border)", borderRadius: 12, padding: 14 }}>
                    <h3 style={{ fontSize: 11, fontWeight: 700, color: "var(--adm-text3)", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: 10 }}>Dueño</h3>
                    {ownerName && <div style={{ display: "flex", justifyContent: "space-between", padding: "5px 0", fontSize: 13 }}>
                      <span style={{ color: "var(--adm-text3)" }}>Nombre</span>
                      <span style={{ fontWeight: 700, color: "var(--adm-text)" }}>{ownerName}</span>
                    </div>}
                    {ownerEmail && <div style={{ display: "flex", justifyContent: "space-between", padding: "5px 0", fontSize: 13 }}>
                      <span style={{ color: "var(--adm-text3)" }}>Email</span>
                      <span style={{ fontWeight: 700, color: "var(--adm-text)", fontSize: 12 }}>{ownerEmail}</span>
                    </div>}
                    <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                      <a href={`/qr/${entry.slug}`} target="_blank" rel="noreferrer" style={{ fontSize: 12, color: GOLD, fontWeight: 700, textDecoration: "none" }}>Carta QR ↗</a>
                      {entry.ownerId && <a href={`/${entry.slug}`} target="_blank" rel="noreferrer" style={{ fontSize: 12, color: GOLD, fontWeight: 700, textDecoration: "none" }}>Tienda ↗</a>}
                    </div>
                  </div>

                </div>
              </div>
            )}
          </div>
          );
        })}

        {filtered.length === 0 && (
          <div style={{ padding: 40, textAlign: "center", color: "var(--adm-text3)", fontSize: 14 }}>Sin resultados</div>
        )}
        {entries.length < total && (
          <div style={{ padding: "14px 0", textAlign: "center" }}>
            <button
              onClick={loadMore}
              disabled={loadingMore}
              style={{ padding: "8px 20px", background: "var(--adm-card)", border: "1px solid var(--adm-card-border)", borderRadius: 8, color: "var(--adm-text3)", fontFamily: F, fontSize: "0.8rem", cursor: loadingMore ? "default" : "pointer", opacity: loadingMore ? 0.6 : 1 }}
            >
              {loadingMore ? "Cargando..." : `Ver más — ${total - entries.length} restantes`}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function fmtDate(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  return d.toLocaleDateString("es-CL", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

const DOT_COLORS: Record<string, string> = { gold: GOLD, green: "#4ade80", blue: "#60a5fa", purple: "#a855f7", red: "#f87171" };

function TimelineSection({ entry, detail }: { entry: Entry; detail?: DetailData }) {
  const items: { time: string; text: string; dot: string }[] = [];

  // Lead events (from lazy-loaded detail)
  const leadEvents = detail?.leadEvents || [];
  if (leadEvents.length > 0) {
    for (const ev of leadEvents) {
      const action = ev.action || "";
      const ts = ev.ts || "";
      let text = action;
      if (action === "paso1_completed") text = `Subio carta via ${ev.mode || "link"}`;
      else if (action === "paso2_loaded") text = "Cargo formulario paso 2";
      else if (action === "paso2_completed") text = "Completo datos (email, nombre)";
      else if (action === "confirmacion_loaded") text = "Vio confirmacion";
      else if (action === "carta_ready") text = "Carta lista";
      else if (action === "onboard_start") text = "Inicio onboarding";
      else if (action === "onboard_done") text = "Completo onboarding (6/6)";
      else if (action.startsWith("onboard_step")) text = `Onboarding paso ${ev.stepName || ""}`;
      else if (action === "panel_visit") text = `Visito panel: ${ev.section || ""}`;
      else if (action === "email_failure_sent") text = `Email de ayuda enviado`;
      else if (action === "wa_fail_template_sent") text = "WhatsApp de fallo enviado";
      items.push({ time: ts, text, dot: action.includes("done") || action.includes("ready") ? "green" : action.includes("fail") ? "red" : "blue" });
    }
  }

  // Lead timeline milestones
  if (entry.leadTimeline) {
    const lt = entry.leadTimeline;
    if (lt.deliveredAt) items.push({ time: lt.deliveredAt, text: "Email carta lista enviado", dot: "gold" });
    if (lt.emailOpenedAt) items.push({ time: lt.emailOpenedAt, text: "Email abierto", dot: "green" });
    if (lt.emailClickedAt) items.push({ time: lt.emailClickedAt, text: "Click en email", dot: "green" });
    if (lt.activatedAt) items.push({ time: lt.activatedAt, text: "Activo plan", dot: "gold" });
  }

  // Panel activity (from lazy-loaded detail)
  const recentActivity = detail?.recentActivity || [];
  for (const a of recentActivity) {
    const label = ACTION_LABELS[a.action] || a.action;
    const d = a.details && typeof a.details === "object" ? a.details : {};
    let extra = d.dishName || d.name || d.section || "";
    if (a.action === "pedidos_online_visit") {
      extra = d.orderingEnabled ? "ya activado" : "no activado aún";
    }
    const dot = a.action === "pedidos_online_activated" ? "green" : a.action === "pedidos_online_deactivated" ? "red" : "";
    items.push({ time: a.createdAt, text: `${label}${extra ? `: ${extra}` : ""}`, dot });
  }

  // Emails (from lazy-loaded detail)
  const emailsSent = detail?.emailsSent || [];
  for (const e of emailsSent) {
    const purposeLabels: Record<string, string> = {
      activation_welcome: "Email bienvenida", funnel_carta_lista: "Email carta lista",
      trial_reminder: "Email trial reminder", trial_expired: "Email trial vencido",
      weekly_summary: "Informe semanal", lead_failure_help: "Email ayuda carta fallo",
      reactivation: "Email reactivacion",
    };
    items.push({ time: e.createdAt, text: `${purposeLabels[e.purpose] || e.purpose} · ${e.status === "sent" ? "entregado" : "fallo"}`, dot: e.status === "sent" ? "gold" : "red" });
    if (e.openedAt) items.push({ time: e.openedAt, text: "Email abierto", dot: "green" });
    if (e.clickedAt) items.push({ time: e.clickedAt, text: "Click en email", dot: "green" });
  }

  // Registration
  items.push({ time: entry.createdAt, text: `Registro · Plan ${entry.plan}`, dot: "purple" });

  items.sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime());

  return (
    <div style={{ position: "relative", paddingLeft: 24, maxHeight: 400, overflowY: "auto" }}>
      <div style={{ position: "absolute", left: 7, top: 4, bottom: 4, width: 1, background: "#2a2a2a" }} />
      {items.map((item, i) => (
        <div key={i} style={{ position: "relative", paddingBottom: 14 }}>
          <div style={{
            position: "absolute", left: -20, top: 3, width: 10, height: 10, borderRadius: "50%",
            border: `2px solid ${DOT_COLORS[item.dot] || "#2a2a2a"}`,
            background: item.dot ? DOT_COLORS[item.dot] : "#1a1a1a",
          }} />
          <div style={{ fontSize: 10, color: "#999", marginBottom: 2 }}>{fmtDate(item.time)}</div>
          <div style={{ fontSize: 13, color: "#bbb" }}>{item.text}</div>
        </div>
      ))}
      {items.length === 0 && <div style={{ color: "#999", fontSize: 13, padding: "10px 0" }}>Sin actividad registrada.</div>}
    </div>
  );
}

function ActivityModal({ restaurantId, name, onClose }: { restaurantId: string; name: string; onClose: () => void }) {
  const [activities, setActivities] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [cursor, setCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);

  useEffect(() => {
    setLoading(true);
    fetch(`/api/admin/actividad/${restaurantId}?limit=50`)
      .then(r => r.json())
      .then(data => {
        setActivities(data.activities || []);
        setCursor(data.nextCursor || null);
        setHasMore(!!data.nextCursor);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [restaurantId]);

  const loadMore = async () => {
    if (!cursor) return;
    const res = await fetch(`/api/admin/actividad/${restaurantId}?limit=50&cursor=${cursor}`);
    const data = await res.json();
    setActivities(prev => [...prev, ...(data.activities || [])]);
    setCursor(data.nextCursor || null);
    setHasMore(!!data.nextCursor);
  };

  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 9999, background: "rgba(0,0,0,.7)", backdropFilter: "blur(4px)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }} onClick={onClose}>
      <div style={{ background: "#1a1a1a", border: "1px solid #2a2a2a", borderRadius: 20, width: "100%", maxWidth: 560, maxHeight: "85vh", display: "flex", flexDirection: "column" }} onClick={e => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "16px 20px", borderBottom: "1px solid #2a2a2a", flexShrink: 0 }}>
          <div>
            <h3 style={{ fontSize: 16, fontWeight: 700, color: "#fff", margin: 0 }}>Actividad del panel</h3>
            <p style={{ fontSize: 12, color: "#888", margin: "2px 0 0" }}>{name}</p>
          </div>
          <button onClick={onClose} style={{ background: "none", border: "none", color: "#999", cursor: "pointer", fontSize: 20 }}>✕</button>
        </div>
        <div style={{ flex: 1, overflowY: "auto", padding: "12px 20px 20px" }}>
          {loading ? (
            <div style={{ color: "#999", fontSize: 13, padding: "20px 0", textAlign: "center" }}>Cargando...</div>
          ) : activities.length === 0 ? (
            <div style={{ color: "#999", fontSize: 13, padding: "20px 0", textAlign: "center" }}>Sin acciones registradas.</div>
          ) : (
            activities.map((a: any, i: number) => {
              const label = ACTION_LABELS[a.action] || a.action;
              const d = a.details && typeof a.details === "object" ? a.details : {};
              const parts: string[] = [];
              if (d.dishName) parts.push(d.dishName);
              if (d.categoryName || d.name) parts.push(d.categoryName || d.name);
              if (d.section) parts.push(`seccion: ${d.section}`);
              if (d.email) parts.push(d.email);
              if (d.price) parts.push(`$${Number(d.price).toLocaleString("es-CL")}`);
              if (d.fields && Array.isArray(d.fields)) parts.push(`campos: ${d.fields.join(", ")}`);
              if (d.fields && typeof d.fields === "object" && !Array.isArray(d.fields)) parts.push(`campos: ${Object.keys(d.fields).join(", ")}`);
              if (d.promoPrice) parts.push(`oferta: $${Number(d.promoPrice).toLocaleString("es-CL")}`);
              if (d.status) parts.push(`estado: ${d.status}`);
              if (d.defaultView) parts.push(`vista: ${d.defaultView}`);
              if (d.cartaColorMode) parts.push(`modo: ${d.cartaColorMode}`);
              if (d.cartaAccentColor) parts.push(`color: ${d.cartaAccentColor}`);
              if (d.waiterPanelActive !== undefined) parts.push(`garzon: ${d.waiterPanelActive ? "on" : "off"}`);
              if (d.showCategoryLobby !== undefined) parts.push(`lobby: ${d.showCategoryLobby ? "on" : "off"}`);
              if (d.panelTheme) parts.push(`tema panel: ${d.panelTheme}`);
              if (d.fileName) parts.push(d.fileName);
              if (d.text) parts.push(`"${String(d.text).slice(0, 50)}"`);
              const detail = parts.join(" · ");
              const deviceType = d.deviceType as "mobile" | "desktop" | undefined;
              const deviceIcon = deviceType === "mobile" ? "📱" : deviceType === "desktop" ? "🖥" : null;
              return (
                <div key={a.id || i} style={{ display: "flex", gap: 10, padding: "8px 0", borderBottom: "1px solid #222" }}>
                  <div style={{ fontSize: 11, color: "#999", minWidth: 110, flexShrink: 0 }}>{fmtDate(a.createdAt)}</div>
                  <div style={{ fontSize: 13, color: "#bbb", flex: 1 }}>
                    <strong style={{ color: "#ddd" }}>{label}</strong>
                    {detail && <span style={{ marginLeft: 6, color: "#777", fontSize: 12 }}>{detail}</span>}
                  </div>
                  {deviceIcon && <span style={{ fontSize: 13, flexShrink: 0, opacity: 0.7 }} title={deviceType}>{deviceIcon}</span>}
                </div>
              );
            })
          )}
          {hasMore && (
            <button onClick={loadMore} style={{
              padding: "8px 16px", marginTop: 10, borderRadius: 8, border: "1px solid #2a2a2a",
              background: "transparent", color: "#888", fontSize: 12, cursor: "pointer",
            }}>
              Ver más
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function ActivityBtn({ restaurantId, name }: { restaurantId: string; name: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={(e) => { e.stopPropagation(); setOpen(true); }} style={{
        padding: "4px 10px", borderRadius: 6, border: "1px solid #2a2a2a", background: "transparent",
        color: "#888", fontSize: 11, fontWeight: 600, cursor: "pointer",
      }}>
        Ver toda la actividad
      </button>
      {open && <ActivityModal restaurantId={restaurantId} name={name} onClose={() => setOpen(false)} />}
    </>
  );
}

const PLAN_OPTIONS = ["FREE", "SILVER", "GOLD", "PREMIUM"] as const;
const PLAN_COLORS: Record<string, string> = { FREE: "#22c55e", SILVER: "#94a3b8", GOLD: "#F4A623", PREMIUM: "#7c3aed" };
const PLAN_NET: Record<string, number> = { SILVER: 14900, GOLD: 29900, PREMIUM: 44900 };

function PlanActions({ entry, onUpdate }: { entry: Entry; onUpdate: (u: Partial<Entry>) => void }) {
  const [saving, setSaving] = useState(false);
  const [showPlanSelect, setShowPlanSelect] = useState(false);
  const [showManualPayment, setShowManualPayment] = useState(false);
  const [mpPlan, setMpPlan] = useState<string>(entry.plan === "FREE" ? "GOLD" : entry.plan);
  const [mpMethod, setMpMethod] = useState<string>("transfer");
  const [mpAmount, setMpAmount] = useState<string>("");
  const [showCustomPrice, setShowCustomPrice] = useState(false);
  const [customPriceInput, setCustomPriceInput] = useState<string>("");
  const [mpNote, setMpNote] = useState("");
  const [showMpEmail, setShowMpEmail] = useState(false);
  const [mpEmailDraft, setMpEmailDraft] = useState(entry.mpPayerEmail || "");

  const updateRestaurant = async (fields: Record<string, any>) => {
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/locales/${entry.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(fields),
      });
      if (res.ok) {
        onUpdate(fields as any);
      } else {
        const data = await res.json().catch(() => ({}));
        alert(data.error || "Error al actualizar");
      }
    } catch { alert("Error de conexión"); }
    setSaving(false);
  };

  const registerManualPayment = async () => {
    if (!confirm(`Registrar pago manual de ${entry.name} — plan ${mpPlan} por ${mpMethod === "transfer" ? "transferencia" : mpMethod}?`)) return;
    setSaving(true);
    try {
      const res = await fetch("/api/admin/manual-payment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restaurantId: entry.id, plan: mpPlan, method: mpMethod, amountNet: mpAmount ? Number(mpAmount) : undefined, note: mpNote || undefined }),
      });
      const data = await res.json();
      if (res.ok) {
        onUpdate({ plan: mpPlan, subscriptionStatus: "ACTIVE", billingExempt: false, currentPeriodEnd: data.currentPeriodEnd, lastPaymentAt: new Date().toISOString() } as any);
        setShowManualPayment(false);
        setMpNote("");
      } else {
        alert(data.error || "Error al registrar pago");
      }
    } catch { alert("Error de conexión"); }
    setSaving(false);
  };

  const saveMpEmail = () => {
    const email = mpEmailDraft.trim() || null;
    updateRestaurant({ mpPayerEmail: email });
    onUpdate({ mpPayerEmail: email } as any);
    setShowMpEmail(false);
  };

  const periodLabel = entry.currentPeriodEnd
    ? new Date(entry.currentPeriodEnd).toLocaleDateString("es-CL", { day: "numeric", month: "short" })
    : null;

  return (
    <div style={{ marginBottom: 16 }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: "#999", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 8 }}>
        Plan y facturación
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        {/* Current plan badge */}
        <span style={{
          padding: "4px 12px", borderRadius: 99, fontSize: 12, fontWeight: 700,
          background: `${PLAN_COLORS[entry.plan] || "#888"}18`,
          color: PLAN_COLORS[entry.plan] || "#888",
          border: `1px solid ${PLAN_COLORS[entry.plan] || "#888"}30`,
        }}>
          {entry.plan}
        </span>

        {/* Period end */}
        {periodLabel && (
          <span style={{ fontSize: 11, color: "#888" }}>
            hasta {periodLabel}
          </span>
        )}

        {/* Change plan */}
        {!showPlanSelect ? (
          <button onClick={(e) => { e.stopPropagation(); setShowPlanSelect(true); }} disabled={saving} style={{
            padding: "4px 10px", borderRadius: 6, border: "1px solid #2a2a2a", background: "transparent",
            color: "#888", fontSize: 11, fontWeight: 600, cursor: "pointer",
          }}>
            Cambiar plan
          </button>
        ) : (
          <div style={{ display: "flex", gap: 4, alignItems: "center" }} onClick={e => e.stopPropagation()}>
            {PLAN_OPTIONS.map(p => (
              <button key={p} onClick={() => {
                updateRestaurant({ plan: p });
                setShowPlanSelect(false);
              }} disabled={saving || p === entry.plan} style={{
                padding: "4px 10px", borderRadius: 6, fontSize: 11, fontWeight: 600, cursor: p === entry.plan ? "default" : "pointer",
                background: p === entry.plan ? `${PLAN_COLORS[p]}20` : "transparent",
                border: `1px solid ${p === entry.plan ? PLAN_COLORS[p] : "#2a2a2a"}`,
                color: PLAN_COLORS[p],
                opacity: p === entry.plan ? 0.5 : 1,
              }}>
                {p}
              </button>
            ))}
            <button onClick={() => setShowPlanSelect(false)} style={{
              padding: "4px 8px", borderRadius: 6, border: "none", background: "transparent",
              color: "#999", fontSize: 11, cursor: "pointer",
            }}>✕</button>
          </div>
        )}

        {/* Bonificado toggle */}
        <button onClick={(e) => {
          e.stopPropagation();
          const next = !entry.billingExempt;
          if (next && !confirm(`Marcar ${entry.name} como bonificado? No se le cobrará.`)) return;
          const updates: Record<string, any> = { billingExempt: next };
          if (next) {
            updates.plan = entry.plan === "FREE" ? "GOLD" : entry.plan;
            updates.subscriptionStatus = "ACTIVE";
            updates.currentPeriodEnd = "2099-12-31T00:00:00.000Z";
            updates.loyaltyStatus = "ACTIVE";
            updates.loyaltyPeriodEnd = "2099-12-31T00:00:00.000Z";
          } else {
            updates.plan = "FREE";
            updates.subscriptionStatus = "NONE";
            updates.loyaltyStatus = "NONE";
            updates.loyaltyPeriodEnd = null;
          }
          updateRestaurant(updates);
        }} disabled={saving} style={{
          padding: "4px 10px", borderRadius: 6, fontSize: 11, fontWeight: 600, cursor: "pointer",
          background: entry.billingExempt ? "rgba(74,222,128,.1)" : "transparent",
          border: entry.billingExempt ? "1px solid rgba(74,222,128,.3)" : "1px solid #2a2a2a",
          color: entry.billingExempt ? "#4ade80" : "#888",
        }}>
          {entry.billingExempt ? "Bonificado" : "Bonificar"}
        </button>

        {/* Registrar pago manual */}
        <button onClick={(e) => { e.stopPropagation(); setShowManualPayment(!showManualPayment); }} disabled={saving} style={{
          padding: "4px 10px", borderRadius: 6, fontSize: 11, fontWeight: 600, cursor: "pointer",
          background: "rgba(96,165,250,.08)", border: "1px solid rgba(96,165,250,.25)", color: "#60a5fa",
        }}>
          Registrar pago
        </button>

        {/* Precio especial */}
        <button onClick={(e) => { e.stopPropagation(); setShowCustomPrice(!showCustomPrice); }} disabled={saving} style={{
          padding: "4px 10px", borderRadius: 6, fontSize: 11, fontWeight: 600, cursor: "pointer",
          background: "rgba(167,139,250,.08)", border: "1px solid rgba(167,139,250,.25)", color: "#a78bfa",
        }}>
          Precio especial
        </button>

      </div>

      {/* Manual payment form */}
      {showManualPayment && (() => {
        // Monto efectivo: override manual > precio especial del local > precio estándar del plan seleccionado
        const defaultNet = entry.customPlanPriceNet ?? PLAN_NET[mpPlan] ?? 0;
        const effectiveNet = mpAmount ? Number(mpAmount) : defaultNet;
        const effectiveGross = Math.round(effectiveNet * 1.19);
        const isOverride = !!mpAmount;
        return (
          <div onClick={e => e.stopPropagation()} style={{
            marginTop: 10, padding: 14, background: "#141414", border: "1px solid rgba(96,165,250,.2)",
            borderRadius: 10, display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-start",
          }}>
            <select value={mpPlan} onChange={e => setMpPlan(e.target.value)} style={{
              height: 30, borderRadius: 6, border: "1px solid #2a2a2a", background: "#1a1a1a",
              color: "#fff", padding: "0 8px", fontSize: 12, alignSelf: "flex-start",
            }}>
              <option value="SILVER">Silver</option>
              <option value="GOLD">Gold</option>
              <option value="PREMIUM">Premium</option>
            </select>
            <select value={mpMethod} onChange={e => setMpMethod(e.target.value)} style={{
              height: 30, borderRadius: 6, border: "1px solid #2a2a2a", background: "#1a1a1a",
              color: "#fff", padding: "0 8px", fontSize: 12, alignSelf: "flex-start",
            }}>
              <option value="transfer">Transferencia</option>
              <option value="cash">Efectivo</option>
              <option value="other">Otro</option>
            </select>

            {/* Resumen de monto con IVA */}
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <div style={{ background: "#1e1e1e", border: "1px solid #333", borderRadius: 8, padding: "6px 12px" }}>
                  <span style={{ fontSize: 11, color: "#888" }}>Neto: </span>
                  <span style={{ fontSize: 13, color: "#ddd", fontWeight: 600 }}>${effectiveNet.toLocaleString("es-CL")}</span>
                  <span style={{ fontSize: 11, color: "#888" }}> + IVA = </span>
                  <span style={{ fontSize: 14, color: "#60a5fa", fontWeight: 800 }}>${effectiveGross.toLocaleString("es-CL")}</span>
                </div>
                {entry.customPlanPriceNet && !isOverride && (
                  <span style={{ fontSize: 10, color: "#a78bfa" }}>precio especial</span>
                )}
              </div>
              <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                <input
                  placeholder="Override neto (opcional)"
                  value={mpAmount}
                  onChange={e => setMpAmount(e.target.value.replace(/\D/g, ""))}
                  style={{
                    height: 28, borderRadius: 6, border: "1px solid #2a2a2a", background: "#111",
                    color: "#bbb", padding: "0 8px", fontSize: 11, width: 140,
                  }}
                />
                {isOverride && (
                  <button onClick={() => setMpAmount("")} style={{ fontSize: 10, color: "#999", background: "none", border: "none", cursor: "pointer" }}>
                    reset
                  </button>
                )}
              </div>
            </div>

            <input
              placeholder="Nota (opcional)"
              value={mpNote}
              onChange={e => setMpNote(e.target.value)}
              style={{
                height: 30, borderRadius: 6, border: "1px solid #2a2a2a", background: "#1a1a1a",
                color: "#fff", padding: "0 8px", fontSize: 12, width: 150, alignSelf: "flex-start",
              }}
            />
            <button onClick={registerManualPayment} disabled={saving} style={{
              height: 30, padding: "0 14px", borderRadius: 6, border: "none",
              background: "#60a5fa", color: "#000", fontSize: 12, fontWeight: 700, cursor: "pointer", alignSelf: "flex-start",
            }}>
              {saving ? "..." : `Confirmar $${effectiveGross.toLocaleString("es-CL")}`}
            </button>
            <button onClick={() => setShowManualPayment(false)} style={{
              height: 30, padding: "0 8px", borderRadius: 6, border: "none",
              background: "transparent", color: "#999", fontSize: 11, cursor: "pointer", alignSelf: "flex-start",
            }}>✕</button>
          </div>
        );
      })()}

      {/* Precio especial form */}
      {showCustomPrice && (
        <div onClick={e => e.stopPropagation()} style={{
          marginTop: 10, padding: 14, background: "#141414", border: "1px solid rgba(167,139,250,.2)",
          borderRadius: 10, display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-start",
        }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
            <span style={{ fontSize: 10, color: "#a78bfa", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em" }}>
              Precio neto mensual (sin IVA)
            </span>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <input
                placeholder="Ej: 42017"
                value={customPriceInput}
                onChange={e => setCustomPriceInput(e.target.value.replace(/\D/g, ""))}
                style={{
                  height: 30, borderRadius: 6, border: "1px solid #333", background: "#1a1a1a",
                  color: "#fff", padding: "0 8px", fontSize: 12, width: 120,
                }}
              />
              {customPriceInput && (
                <span style={{ fontSize: 11, color: "#888" }}>
                  Total c/IVA: ${Math.round(Number(customPriceInput) * 1.19).toLocaleString("es-CL")}
                </span>
              )}
            </div>
            <span style={{ fontSize: 10, color: "#999" }}>
              Para 50.000 IVA inc ingresa 42017 · Para 59.500 IVA inc ingresa 50000
            </span>
          </div>
          <button onClick={async () => {
            const net = Number(customPriceInput);
            if (!net || net < 1000) { alert("Monto inválido"); return; }
            const gross = Math.round(net * 1.19);
            if (!confirm(`Precio especial para ${entry.name}:\nNeto: $${net.toLocaleString("es-CL")}\nTotal c/IVA: $${gross.toLocaleString("es-CL")}\n\n¿Confirmar?`)) return;
            setSaving(true);
            try {
              const res = await fetch(`/api/admin/locales/${entry.id}`, {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ customPlanPriceNet: net }),
              });
              if (res.ok) {
                alert(`Precio especial guardado: $${net.toLocaleString("es-CL")} neto / $${gross.toLocaleString("es-CL")} c/IVA`);
                setShowCustomPrice(false);
                setCustomPriceInput("");
              } else {
                const d = await res.json().catch(() => ({}));
                alert(d.error || "Error al guardar");
              }
            } catch { alert("Error de conexión"); }
            setSaving(false);
          }} disabled={saving || !customPriceInput} style={{
            height: 30, padding: "0 14px", borderRadius: 6, border: "none",
            background: "#a78bfa", color: "#000", fontSize: 12, fontWeight: 700, cursor: "pointer", alignSelf: "flex-end",
          }}>
            {saving ? "..." : "Guardar"}
          </button>
          <button onClick={() => setShowCustomPrice(false)} style={{
            height: 30, padding: "0 8px", borderRadius: 6, border: "none",
            background: "transparent", color: "#999", fontSize: 11, cursor: "pointer", alignSelf: "flex-end",
          }}>✕</button>
        </div>
      )}

    </div>
  );
}

function MiniCard({ label, value, highlight }: { label: string; value: string; highlight?: boolean }) {
  return (
    <div style={{ background: "var(--adm-card)", border: "1px solid var(--adm-card-border)", borderRadius: 10, padding: "8px 14px", minWidth: 80 }}>
      <div style={{ fontSize: 10, color: "var(--adm-text3)", textTransform: "uppercase", letterSpacing: "0.04em" }}>{label}</div>
      <div style={{ fontSize: 14, fontWeight: 600, color: highlight ? "#4ade80" : "var(--adm-text2)", marginTop: 2 }}>{value}</div>
    </div>
  );
}

function ActionBtn({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button onClick={(e) => { e.stopPropagation(); onClick(); }} style={{
      padding: "6px 14px", borderRadius: 8, border: "1px solid var(--adm-card-border)", background: "transparent",
      color: "var(--adm-text3)", fontSize: 12, fontWeight: 500, cursor: "pointer",
    }}>
      {label}
    </button>
  );
}

function CommBadge({ icon, label, date, color, extra }: { icon: string; label: string; date: string; color: string; extra?: string }) {
  return (
    <span style={{ padding: "3px 10px", borderRadius: 99, fontSize: 11, fontWeight: 500, background: `${color}12`, color, border: `1px solid ${color}30`, display: "inline-flex", alignItems: "center", gap: 4 }}>
      {icon} {label} · {new Date(date).toLocaleDateString("es-CL", { day: "numeric", month: "short" })}
      {extra && <span style={{ opacity: 0.7 }}>· {extra}</span>}
    </span>
  );
}

function CreateStoreModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [storeName, setStoreName] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [email, setEmail] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [password, setPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ slug: string; password: string } | null>(null);

  const submit = async () => {
    if (!storeName.trim() || !ownerName.trim() || !email.trim()) {
      setError("Nombre de tienda, dueño y email son obligatorios");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const r = await fetch("/api/admin/stores/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ storeName, ownerName, email, whatsapp, password }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Error");
      setResult({ slug: d.slug, password: d.password });
      onCreated();
    } catch (e: any) {
      setError(e.message);
    }
    setSaving(false);
  };

  const inp: React.CSSProperties = { width: "100%", background: "#1a1a1a", border: "1px solid #333", borderRadius: 8, padding: "9px 12px", color: "#fff", fontFamily: F, fontSize: "0.85rem", outline: "none", boxSizing: "border-box" };
  const lbl: React.CSSProperties = { display: "block", fontSize: 11, color: "#888", marginBottom: 5, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.06em" };

  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.7)", zIndex: 100, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <div onClick={e => e.stopPropagation()} style={{ background: "#111", border: "1px solid #2a2a2a", borderRadius: 16, padding: "28px 24px", width: "100%", maxWidth: 420, fontFamily: F }}>
        {!result ? (
          <>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
              <h2 style={{ margin: 0, fontSize: "1.1rem", color: "#fff" }}>Nueva Tienda</h2>
              <button onClick={onClose} style={{ background: "none", border: "none", color: "#999", cursor: "pointer", fontSize: 20 }}>✕</button>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div><label style={lbl}>Nombre de la tienda *</label><input value={storeName} onChange={e => setStoreName(e.target.value)} placeholder="Ej: Treino" style={inp} /></div>
              <div><label style={lbl}>Nombre del dueño *</label><input value={ownerName} onChange={e => setOwnerName(e.target.value)} placeholder="Ej: Juan Pérez" style={inp} /></div>
              <div><label style={lbl}>Email *</label><input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="juan@tienda.cl" style={inp} /></div>
              <div><label style={lbl}>WhatsApp</label><input value={whatsapp} onChange={e => setWhatsapp(e.target.value)} placeholder="+56912345678" style={inp} /></div>
              <div><label style={lbl}>Contraseña (opcional — se auto-genera)</label><input value={password} onChange={e => setPassword(e.target.value)} placeholder="Dejar vacío para auto-generar" style={inp} /></div>
              {error && <p style={{ color: "#ef4444", fontSize: 13, margin: 0 }}>{error}</p>}
              <button onClick={submit} disabled={saving} style={{ marginTop: 4, padding: "12px", background: "#F4A623", border: "none", borderRadius: 10, color: "#000", fontFamily: F, fontSize: "0.95rem", fontWeight: 800, cursor: saving ? "default" : "pointer", opacity: saving ? 0.6 : 1 }}>
                {saving ? "Creando..." : "Crear Tienda"}
              </button>
            </div>
          </>
        ) : (
          <div style={{ textAlign: "center" }}>
            <div style={{ fontSize: 36, marginBottom: 12 }}>✅</div>
            <h2 style={{ margin: "0 0 8px", color: "#fff", fontSize: "1.1rem" }}>Tienda creada</h2>
            <p style={{ color: "#888", fontSize: 13, marginBottom: 20 }}>quierocomer.com/{result.slug}</p>
            <div style={{ background: "#1a1a1a", border: "1px solid #333", borderRadius: 10, padding: "14px 16px", marginBottom: 20, textAlign: "left" }}>
              <div style={{ fontSize: 11, color: "#888", marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.06em" }}>Acceso</div>
              <div style={{ fontSize: 13, color: "#fff", marginBottom: 4 }}>URL: <span style={{ color: "#F4A623" }}>quierocomer.com/fidelidad/{result.slug}</span></div>
              <div style={{ fontSize: 13, color: "#fff" }}>Contraseña: <span style={{ color: "#F4A623", fontFamily: "monospace" }}>{result.password}</span></div>
            </div>
            <button onClick={onClose} style={{ padding: "10px 24px", background: "#222", border: "1px solid #333", borderRadius: 8, color: "#fff", fontFamily: F, fontSize: "0.85rem", cursor: "pointer" }}>
              Cerrar
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

const EMAIL_TEMPLATES = [
  { key: "bienvenida", label: "Bienvenida + credenciales", desc: "Email con datos de acceso y link al panel" },
  { key: "carta_lista", label: "Tu carta esta lista", desc: "Notificacion de que su carta QR fue creada" },
  { key: "trial_por_vencer", label: "Trial por vencer", desc: "Aviso de que quedan pocos dias de prueba" },
  { key: "trial_vencido", label: "Trial vencido", desc: "Su prueba Premium termino, opciones de plan" },
  { key: "reset_password", label: "Recuperar contraseña", desc: "Link para resetear contraseña" },
  { key: "confirmar_whatsapp", label: "Confirmar WhatsApp", desc: "Pide que actualice su numero de WhatsApp en el perfil" },
];
const WA_TEMPLATES = [
  { key: "carta_lista", label: "Tu carta esta lista", desc: "Template aprobado: carta lista con link" },
  { key: "carta_fallo", label: "No pudimos procesar tu carta", desc: "Template aprobado: pedir que reintente" },
  { key: "camila_carta_no_revisada", label: "Camila: carta no revisada", desc: "Soy Camila, tu carta esta lista pero no la revisaste" },
  { key: "camila_no_volvio", label: "Camila: no volviste", desc: "Soy Camila, activaste pero no volviste" },
  { key: "camila_trial_usado", label: "Camila: trial terminó", desc: "Soy Camila, tu trial terminó" },
];

function SendMessageBtn({ restaurantId, ownerName, ownerEmail, ownerWa }: { restaurantId: string; ownerName: string; ownerEmail: string | null; ownerWa: string | null }) {
  const [open, setOpen] = useState(false);
  const [channel, setChannel] = useState<"email" | "whatsapp">(ownerWa ? "whatsapp" : "email");
  const [sending, setSending] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);

  const templates = channel === "email" ? EMAIL_TEMPLATES : WA_TEMPLATES;

  const handleSend = async (templateKey: string) => {
    setSending(templateKey);
    try {
      const res = await fetch("/api/admin/send-message", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channel, template: templateKey, restaurantId }),
      });
      const data = await res.json();
      if (res.ok) {
        setSent(templateKey);
        setTimeout(() => { setSent(null); setOpen(false); }, 2000);
      } else alert(data.error || "Error al enviar");
    } catch { alert("Error de conexion"); }
    setSending(null);
  };

  return (
    <>
      <ActionBtn label="📨 Enviar mensaje" onClick={() => setOpen(true)} />
      {open && (
        <div style={{ position: "fixed", inset: 0, zIndex: 9999, background: "rgba(0,0,0,.6)", backdropFilter: "blur(4px)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }} onClick={() => { if (!sending) setOpen(false); }}>
          <div style={{ background: "#1a1a1a", border: "1px solid #2a2a2a", borderRadius: 20, width: "100%", maxWidth: 400, padding: "24px 20px" }} onClick={e => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <h3 style={{ fontSize: 16, fontWeight: 700, color: "#fff", margin: 0 }}>Enviar mensaje</h3>
              <button onClick={() => setOpen(false)} style={{ background: "none", border: "none", color: "#999", cursor: "pointer", fontSize: 18 }}>✕</button>
            </div>
            <p style={{ fontSize: 12, color: "#888", margin: "0 0 4px" }}>Para: <strong style={{ color: "#ccc" }}>{ownerName}</strong></p>
            <p style={{ fontSize: 11, color: "#999", margin: "0 0 14px" }}>{channel === "email" ? ownerEmail : ownerWa}</p>

            {/* Channel toggle */}
            <div style={{ display: "flex", gap: 6, marginBottom: 14 }}>
              {ownerEmail && (
                <button onClick={() => setChannel("email")} style={{
                  padding: "5px 12px", borderRadius: 8, fontSize: 12, fontWeight: 600, cursor: "pointer",
                  background: channel === "email" ? "rgba(244,166,35,.15)" : "transparent",
                  border: `1px solid ${channel === "email" ? GOLD : "#2a2a2a"}`,
                  color: channel === "email" ? GOLD : "#888",
                }}>📧 Email</button>
              )}
              {ownerWa && (
                <button onClick={() => setChannel("whatsapp")} style={{
                  padding: "5px 12px", borderRadius: 8, fontSize: 12, fontWeight: 600, cursor: "pointer",
                  background: channel === "whatsapp" ? "rgba(34,211,238,.15)" : "transparent",
                  border: `1px solid ${channel === "whatsapp" ? "#22d3ee" : "#2a2a2a"}`,
                  color: channel === "whatsapp" ? "#22d3ee" : "#888",
                }}>💬 WhatsApp</button>
              )}
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {templates.map(t => (
                <button key={t.key} onClick={() => handleSend(t.key)} disabled={!!sending} style={{
                  display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12,
                  padding: "10px 12px", background: sent === t.key ? "rgba(74,222,128,.08)" : "#111",
                  border: `1px solid ${sent === t.key ? "#4ade80" : "#2a2a2a"}`,
                  borderRadius: 10, cursor: sending ? "wait" : "pointer", textAlign: "left", width: "100%",
                }}>
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600, color: sent === t.key ? "#4ade80" : "#ddd", marginBottom: 2 }}>
                      {sent === t.key ? "✓ Enviado" : t.label}
                    </div>
                    <div style={{ fontSize: 11, color: "#999" }}>{t.desc}</div>
                  </div>
                  {sending === t.key && <span style={{ fontSize: 11, color: "#999" }}>...</span>}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
