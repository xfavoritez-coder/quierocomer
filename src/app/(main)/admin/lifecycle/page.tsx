"use client";
// Superadmin › Clientes (/admin/lifecycle), diseño nuevo (dic 2026): blanco, ámbar #FEAC01, nada negro.
// Lista de todos los locales y leads con su etapa (de la foto que arma /api/cron/lifecycle-snapshot) y,
// al tocar uno, un panel lateral (pantalla completa en celular) con Resumen, Plan y cobro, y Actividad.
// Cada vista tiene su dirección: ?etapa=&q=&orden= (lista), ?cliente=<id>&pestana=resumen|plan|actividad.
import PlanModulos from "@/components/admin/PlanModulos";
import { aplicarPrecios, calcular, idCatalogo, seleccionDe } from "@/lib/precios/catalogo";
import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { ENGAGEMENT_CRITERIA, type LifecycleStage } from "@/lib/admin/lifecycle";

type Stage = LifecycleStage;

interface Entry {
  id: string; name: string; slug: string; logoUrl: string | null; commune: string | null;
  owner: { name: string; email: string; whatsapp: string | null } | null;
  stage: Stage; engagement: number; engagementChecks: boolean[]; lastActivity: string | null; salud: string;
  plan: string; billingExempt: boolean; subscriptionStatus: string; currentPeriodEnd: string | null; lastPaymentAt: string | null;
  billingCustomPrice: number | null;
  billingSubscriptions: { itemId: string; itemType: string; categoryId: string | null; status: string; priceOverride: number | null }[];
  sessions7d: number; totalSessions: number; dishes: number; categories: number; createdAt: string; trialDaysLeft: number | null;
  leadId: string | null; leadOwner: string | null; leadEmail: string | null; leadWhatsapp: string | null; ownerId: string | null;
  leadTimeline: { deliveredAt: string | null; emailOpenedAt: string | null; emailClickedAt: string | null; activatedAt: string | null } | null;
}
interface Stats { total: number; leads: number; enTrial: number; activos: number; dormidos: number; vencidos: number; tasaActivacion: number }
interface PanelNuevo { nombre: string; rol: string; vioEn: string | null; recorrido: { iniciadoEn?: string; terminadoEn?: string; cerradoEn?: string; pasoCerrado?: number; veces?: number } | null }
const ROL_TM: Record<string, string> = { Dueño: "Dueño", ADMIN: "Administrador", MANAGER: "Encargado", CASHIER: "Cajero", WAITER: "Garzón", KITCHEN: "Cocina", VIEWER: "Equipo" };
function estadoRecorrido(r: PanelNuevo["recorrido"]): { txt: string; tono: Tono } {
  if (r?.terminadoEn) return { txt: `Terminó el recorrido · ${fechaHora(r.terminadoEn)}`, tono: "verde" };
  if (r?.iniciadoEn) return { txt: `Lo empezó ${fechaHora(r.iniciadoEn)}${r.pasoCerrado ? ` · lo cerró en el paso ${r.pasoCerrado}` : " · no lo terminó"}`, tono: "ambar" };
  if (r?.cerradoEn) return { txt: `Lo saltó («Ahora no») · ${fechaHora(r.cerradoEn)}`, tono: "gris" };
  return { txt: "No ha hecho el recorrido", tono: "gris" };
}
function fechaHora(iso: string) { return new Date(iso).toLocaleString("es-CL", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }); }
interface Detail { recentActivity: { action: string; details?: any; createdAt: string }[]; emailsSent: { purpose: string; status: string; openedAt: string | null; clickedAt: string | null; createdAt: string }[]; leadEvents: any[]; panelNuevo?: PanelNuevo[] }
type Item = { id: string; name: string; price: number; categoryId?: string };
interface SubInfo {
  restaurant: { subscriptionStatus: string; currentPeriodEnd: string | null; lastPaymentAt: string | null; trialEndsAt: string | null; billingExempt: boolean; billingCustomPrice: number | null; hasAutoRenewal: boolean; ordersThisMonth: number; escaneosIA?: { usados: number; inicio: string } | null; pedidosCiclo?: { usados: number; limite: number | null; inicio: string } | null };
  subscriptions: { itemId: string; itemType: string; categoryId: string | null; status: string; name: string; price: number }[];
  billing: { totalNet: number; totalGross: number };
  catalog: { plans: Item[]; addons: Item[] };
  payments: { id: string; date: string; method: string; amount: number; plan: string | null }[];
  promo?: { nombre: string; monto: number; pct?: number } | null;
}

// ── Etapas ──────────────────────────────────────────────────────────
type Tono = "azul" | "violeta" | "morado" | "verde" | "rojo" | "gris" | "ambar";
const TONO: Record<Tono, { fg: string; bg: string; dot: string }> = {
  azul: { fg: "#1D5FA8", bg: "#EAF2FC", dot: "#3B82F6" },
  violeta: { fg: "#6B3FB8", bg: "#F2ECFC", dot: "#8B5CF6" },
  morado: { fg: "#86198F", bg: "#FAEBFC", dot: "#C026D3" },
  verde: { fg: "#16794C", bg: "#E8F5EE", dot: "#22A06B" },
  rojo: { fg: "#B42318", bg: "#FEF0EE", dot: "#E5484D" },
  gris: { fg: "#6B665E", bg: "#F1EFEB", dot: "#A8A29E" },
  ambar: { fg: "#9A5B00", bg: "#FFF4DC", dot: "#FEAC01" },
};
const ETAPA: Record<Stage, { label: string; tono: Tono; que: string }> = {
  LEAD_PROCESANDO: { label: "Procesando carta", tono: "azul", que: "Su carta se está armando." },
  LEAD_FALLIDO: { label: "Carta falló", tono: "rojo", que: "No pudimos leer su carta: conviene escribirle." },
  LEAD_NO_VIO: { label: "No vio su carta", tono: "ambar", que: "Le avisamos, pero todavía no la abre." },
  LEAD_VIO_NO_ACTIVO: { label: "Vio, no activó", tono: "ambar", que: "Vio su carta y no activó: buen momento para hablarle." },
  ACTIVADO_SIN_USO: { label: "Activó, sin uso", tono: "rojo", que: "Activó pero nunca entró al panel." },
  TRIAL_USANDO: { label: "Prueba · usándolo", tono: "violeta", que: "En prueba y con visitas reales." },
  TRIAL_ACTIVO: { label: "Prueba · activo", tono: "violeta", que: "En prueba, entra al panel, pocas visitas aún." },
  TRIAL_DORMIDO: { label: "Prueba · dormido", tono: "rojo", que: "En prueba, pero sin entrar hace más de 7 días." },
  TRIAL_VENCIDO: { label: "Prueba vencida", tono: "gris", que: "Terminó su prueba sin pagar." },
  ACTIVO: { label: "Pagando", tono: "verde", que: "Cliente al día." },
  BONIFICADO: { label: "Bonificado", tono: "morado", que: "No se le cobra." },
  DORMIDO: { label: "Dormido", tono: "rojo", que: "Sin entrar al panel hace más de 7 días." },
  DEMO: { label: "Demo", tono: "gris", que: "Local de demostración." },
};
const FILTROS: { key: string; label: string; stages: Stage[]; tono?: Tono }[] = [
  { key: "todos", label: "Todos", stages: [] },
  { key: "leads", label: "Leads", stages: ["LEAD_PROCESANDO", "LEAD_FALLIDO", "LEAD_NO_VIO", "LEAD_VIO_NO_ACTIVO"], tono: "azul" },
  { key: "prueba", label: "En prueba", stages: ["TRIAL_USANDO", "TRIAL_ACTIVO", "TRIAL_DORMIDO"], tono: "violeta" },
  { key: "pagando", label: "Pagando", stages: ["ACTIVO", "BONIFICADO"], tono: "verde" },
  { key: "dormidos", label: "Dormidos", stages: ["DORMIDO", "ACTIVADO_SIN_USO", "TRIAL_DORMIDO"], tono: "rojo" },
  { key: "vencidos", label: "Prueba vencida", stages: ["TRIAL_VENCIDO"], tono: "gris" },
  { key: "demo", label: "Demo", stages: ["DEMO"], tono: "gris" },
];
// Orden de «Etapa» al tocar la columna (dueño, dic 2026): de más avanzado (pagando) a menos (lead), demos al final.
const RANGO_ETAPA: Record<Stage, number> = {
  ACTIVO: 13, BONIFICADO: 12, TRIAL_USANDO: 11, TRIAL_ACTIVO: 10, TRIAL_DORMIDO: 9, DORMIDO: 8, TRIAL_VENCIDO: 7,
  ACTIVADO_SIN_USO: 6, LEAD_VIO_NO_ACTIVO: 5, LEAD_NO_VIO: 4, LEAD_PROCESANDO: 3, LEAD_FALLIDO: 2, DEMO: 1,
};
const ORDENES: [string, string][] = [["actividad", "Actividad reciente"], ["recientes", "Más nuevos"], ["uso", "Más uso"], ["nombre", "Nombre A-Z"], ["etapa", "Etapa"]];
const PESTANAS: [string, string][] = [["resumen", "Resumen"], ["plan", "Plan y cobro"], ["actividad", "Actividad"]];

const ACTION_LABELS: Record<string, string> = {
  panel_login: "Inició sesión", panel_visit: "Visitó el panel", dish_edit: "Editó un plato", dish_create: "Creó un plato",
  dish_delete: "Eliminó un plato", dish_show: "Mostró un plato", dish_hide: "Ocultó un plato", photo_upload: "Subió una foto",
  category_edit: "Editó una categoría", category_create: "Creó una categoría", category_delete: "Eliminó una categoría",
  promo_create: "Creó una oferta", promo_edit: "Editó una oferta", settings_change: "Cambió la configuración",
  announcement_create: "Creó un anuncio", menu_import: "Importó su carta", plan_modal_opened: "Abrió los planes",
  plan_tab_viewed: "Vio un plan", plan_subscribe_clicked: "Intentó suscribirse", plan_page_visited: "Visitó Mi suscripción",
  pedidos_online_visit: "Entró a Pedidos por WhatsApp", pedidos_online_activated: "Activó Pedidos por WhatsApp",
  pedidos_online_deactivated: "Desactivó Pedidos por WhatsApp",
};
const EMAIL_LABELS: Record<string, string> = {
  activation_welcome: "Correo de bienvenida", funnel_carta_lista: "Correo «tu carta está lista»", trial_reminder: "Correo «tu prueba vence»",
  trial_expired: "Correo «tu prueba venció»", weekly_summary: "Informe semanal", lead_failure_help: "Correo de ayuda (carta falló)", reactivation: "Correo de reactivación",
};
const EMAIL_TEMPLATES = [
  { key: "bienvenida", label: "Bienvenida y datos de acceso", desc: "Con sus datos y el link al panel" },
  { key: "carta_lista", label: "Tu carta está lista", desc: "Aviso de que su carta QR quedó creada" },
  { key: "trial_por_vencer", label: "Tu prueba está por vencer", desc: "Quedan pocos días de prueba" },
  { key: "trial_vencido", label: "Tu prueba venció", desc: "Opciones para seguir" },
  { key: "reset_password", label: "Recuperar contraseña", desc: "Link para crear una nueva" },
  { key: "confirmar_whatsapp", label: "Confirmar WhatsApp", desc: "Pide actualizar su número en el perfil" },
];
const WA_TEMPLATES = [
  { key: "carta_lista", label: "Tu carta está lista", desc: "Plantilla aprobada, con el link" },
  { key: "carta_fallo", label: "No pudimos procesar tu carta", desc: "Plantilla aprobada: pedir que reintente" },
  { key: "camila_carta_no_revisada", label: "Camila: carta no revisada", desc: "Su carta está lista y no la ha visto" },
  { key: "camila_no_volvio", label: "Camila: no volviste", desc: "Activó pero no volvió" },
  { key: "camila_trial_usado", label: "Camila: tu prueba terminó", desc: "Para invitarlo a seguir" },
];

// ── Utilidades ──────────────────────────────────────────────────────
const clp = (n: number) => "$" + Math.round(n || 0).toLocaleString("es-CL");
const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const iniciales = (s: string) => s.split(" ").map((w) => w[0] || "").join("").slice(0, 2).toUpperCase();
const comuna = (c: string | null) => (c ? (c.includes("-") || c === c.toLowerCase() ? c.replace(/-/g, " ").replace(/(^| )(\S)/g, (_m, a, b) => a + b.toUpperCase()) : c) : "");
function hace(iso: string | null): string {
  if (!iso) return "Nunca";
  const m = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return "Recién";
  if (m < 60) return `Hace ${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `Hace ${h} h`;
  const d = Math.floor(h / 24);
  if (d === 1) return "Ayer";
  if (d < 30) return `Hace ${d} días`;
  const mes = Math.floor(d / 30);
  return mes === 1 ? "Hace 1 mes" : `Hace ${mes} meses`;
}
const fecha = (iso: string | null, conHora = false) => (iso ? new Date(iso).toLocaleDateString("es-CL", { day: "numeric", month: "short", ...(conHora ? { hour: "2-digit", minute: "2-digit" } : { year: "numeric" }) }) : "—");
const contacto = (e: Entry) => ({ nombre: e.owner?.name || e.leadOwner || null, email: e.owner?.email || e.leadEmail || null, wa: e.owner?.whatsapp || e.leadWhatsapp || null });

function leerUrl() {
  const sp = new URLSearchParams(typeof window === "undefined" ? "" : window.location.search);
  return { etapa: sp.get("etapa") || "todos", q: sp.get("q") || "", orden: sp.get("orden") || "actividad", dir: sp.get("dir") === "asc" ? "asc" : "desc", cliente: sp.get("cliente"), pestana: sp.get("pestana") || "resumen", accion: sp.get("accion") };
}

// Plan vencido (dueño, dic 2026): si el período ya pasó, no dice «Pagando» sino «Vencido» y en qué día de la
// holgura va (5 días, igual que el cron grace-period y Mi suscripción).
const HOLGURA_DIAS = 5;
function vencido(e: { stage: Stage; billingExempt: boolean; subscriptionStatus: string; currentPeriodEnd: string | null }): number | null {
  if (e.billingExempt || e.stage === "BONIFICADO" || !e.currentPeriodEnd || !["ACTIVE", "PAST_DUE"].includes(e.subscriptionStatus)) return null;
  const ms = Date.now() - new Date(e.currentPeriodEnd).getTime();
  return ms > 0 ? Math.max(1, Math.ceil(ms / 86400000)) : null;
}
const holguraTxt = (d: number, st?: string) => (st === "PAST_DUE" ? "no siguió pagando · pedidos pausados" : d <= HOLGURA_DIAS ? `día ${d} de ${HOLGURA_DIAS} de holgura` : `holgura terminada hace ${d - HOLGURA_DIAS} d`);
function BadgeVencido() {
  return <span className="lc-badge" style={{ color: "#B91C1C", background: "#FEF2F2" }}><i style={{ background: "#DC2626" }} />Vencido</span>;
}

function Badge({ stage }: { stage: Stage }) {
  const e = ETAPA[stage] || ETAPA.DEMO; const t = TONO[e.tono];
  return <span className="lc-badge" style={{ color: t.fg, background: t.bg }}><i style={{ background: t.dot }} />{e.label}</span>;
}
function Logo({ e, size = 40 }: { e: Entry; size?: number }) {
  return e.logoUrl ? <img className="lc-logo" src={e.logoUrl} alt="" style={{ width: size, height: size }} /> : <span className="lc-logo lc-ini" style={{ width: size, height: size, fontSize: size * 0.34 }}>{iniciales(e.name)}</span>;
}
function Uso({ v }: { v: number }) {
  const c = v >= 70 ? "#22A06B" : v >= 40 ? "#FEAC01" : "#E5484D";
  return <span className="lc-uso" title={`Uso ${v}/100`}><span><i style={{ width: `${v}%`, background: c }} /></span><b>{v}</b></span>;
}

// ── Página ──────────────────────────────────────────────────────────
export default function ClientesPage() {
  const [entries, setEntries] = useState<Entry[]>([]);
  // Descuentos especiales con nombre, para marcarlos en la lista.
  const [promos, setPromos] = useState<Record<string, { nombre: string; monto: number; pct?: number }>>({});
  useEffect(() => { fetch("/api/admin/promos").then((r) => (r.ok ? r.json() : null)).then((d) => d?.promos && setPromos(d.promos)).catch(() => {}); }, []);
  const [stats, setStats] = useState<Stats | null>(null);
  const [total, setTotal] = useState(0);
  const [computedAt, setComputedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [actualizando, setActualizando] = useState(false);
  const [masCargando, setMasCargando] = useState(false);
  const pageRef = useRef(1);
  const todosRef = useRef(false);

  const [u, setU] = useState(leerUrl);
  useEffect(() => { const h = () => setU(leerUrl()); window.addEventListener("popstate", h); return () => window.removeEventListener("popstate", h); }, []);
  const ir = useCallback((cambios: Partial<ReturnType<typeof leerUrl>>, push = false) => {
    setU((prev) => {
      const n = { ...prev, ...cambios };
      const sp = new URLSearchParams();
      if (n.etapa !== "todos") sp.set("etapa", n.etapa);
      if (n.q.trim()) sp.set("q", n.q);
      if (n.orden !== "actividad") sp.set("orden", n.orden);
      if (n.dir === "asc") sp.set("dir", "asc");
      if (n.cliente) { sp.set("cliente", n.cliente); if (n.pestana !== "resumen") sp.set("pestana", n.pestana); if (n.accion) sp.set("accion", n.accion); }
      const url = window.location.pathname + (sp.toString() ? `?${sp}` : "");
      if (push) window.history.pushState(null, "", url); else window.history.replaceState(null, "", url);
      return n;
    });
  }, []);

  const aplicar = (d: any) => { if (d.entries) setEntries(d.entries); if (d.stats) setStats(d.stats); setTotal(d.total || 0); setComputedAt(d.computedAt || null); };
  const traer = (limit: number) => fetch(`/api/admin/lifecycle?limit=${limit}`).then((r) => r.json());
  const recalcular = useCallback(async (silencioso: boolean) => {
    if (!silencioso) setActualizando(true);
    try { await fetch("/api/admin/lifecycle", { method: "POST" }); const d = await traer(todosRef.current ? 2000 : Math.max(20, pageRef.current * 20)); if (d.entries?.length) aplicar(d); } catch {}
    setActualizando(false);
  }, []);
  useEffect(() => {
    (async () => {
      try {
        const d = await traer(20);
        // Con foto guardada: se muestra tal cual y se recalcula en segundo plano para la próxima visita
        // (sin reemplazar la lista, así no se reordena mientras la miras).
        if (d.entries?.length) { aplicar(d); setLoading(false); fetch("/api/admin/lifecycle", { method: "POST" }).catch(() => {}); return; }
      } catch {}
      await recalcular(true); setLoading(false);
    })();
  }, [recalcular]);

  // Buscar, filtrar o abrir un cliente por su dirección necesita la lista completa.
  const cargarTodos = useCallback(() => {
    if (todosRef.current) return; todosRef.current = true;
    traer(2000).then(aplicar).catch(() => { todosRef.current = false; });
  }, []);
  useEffect(() => { if (loading) return; if ((u.q.trim() || u.etapa !== "todos" || u.orden !== "actividad" || u.dir === "asc" || (u.cliente && !entries.some((e) => e.id === u.cliente))) && entries.length < total) cargarTodos(); }, [u, loading, entries, total, cargarTodos]);
  const verMas = () => {
    setMasCargando(true);
    fetch(`/api/admin/lifecycle?page=${pageRef.current + 1}&limit=20`).then((r) => r.json()).then((d) => { setEntries((p) => [...p, ...(d.entries || [])]); pageRef.current += 1; }).catch(() => {}).finally(() => setMasCargando(false));
  };

  const filtro = FILTROS.find((f) => f.key === u.etapa) || FILTROS[0];
  const lista = useMemo(() => {
    let l = entries;
    if (filtro.stages.length) l = l.filter((e) => filtro.stages.includes(e.stage));
    const q = norm(u.q.trim());
    if (q) l = l.filter((e) => [e.name, e.slug, e.owner?.name, e.owner?.email, e.leadOwner, e.leadEmail].some((x) => x && norm(x).includes(q)));
    const t = (s: string | null) => (s ? new Date(s).getTime() : 0);
    // Cada orden tiene su sentido natural (mayor a menor; el nombre, A-Z); con dir=asc se invierte.
    const rango = (e: Entry) => (vencido(e) != null ? 12.5 : RANGO_ETAPA[e.stage] ?? 0);
    const cmp = (a: Entry, b: Entry) => u.orden === "nombre" ? a.name.localeCompare(b.name, "es") : u.orden === "recientes" ? t(b.createdAt) - t(a.createdAt) : u.orden === "uso" ? b.engagement - a.engagement : u.orden === "etapa" ? rango(b) - rango(a) || t(b.lastActivity) - t(a.lastActivity) : t(b.lastActivity) - t(a.lastActivity);
    return [...l].sort((a, b) => (u.dir === "asc" ? -cmp(a, b) : cmp(a, b)));
  }, [entries, filtro, u.q, u.orden, u.dir]);
  // Títulos de la tabla: tocar ordena por esa columna; tocar de nuevo invierte (↓ mayor a menor, ↑ menor a mayor).
  const colOrden = (k: string, label: string) => {
    const on = u.orden === k;
    const flecha = on ? (u.dir === "asc" ? "↑" : "↓") : "";
    return <button type="button" className={on ? "on" : ""} onClick={() => ir({ orden: k, dir: on && u.dir === "desc" ? "asc" : "desc" })} aria-label={`Ordenar por ${label}`}>{label}{flecha && <i>{flecha}</i>}</button>;
  };
  const cuenta = (f: (typeof FILTROS)[number]) => {
    if (!stats) return f.stages.length ? entries.filter((e) => f.stages.includes(e.stage)).length : entries.length;
    return ({ todos: stats.total, leads: stats.leads, prueba: stats.enTrial, pagando: stats.activos, dormidos: stats.dormidos, vencidos: stats.vencidos } as Record<string, number>)[f.key] ?? entries.filter((e) => f.stages.includes(e.stage)).length;
  };
  const abierto = u.cliente ? entries.find((e) => e.id === u.cliente) || null : null;
  const actualizarEntry = (id: string, cambios: Partial<Entry>) => setEntries((p) => p.map((e) => (e.id === id ? { ...e, ...cambios } : e)));

  if (loading) return <div className="qc-loading" />;
  const tarjetas: { k: string; label: string; v: string | number; tono: Tono; sub?: string }[] = stats ? [
    { k: "leads", label: "Leads", v: stats.leads, tono: "azul", sub: "dejaron su carta" },
    { k: "prueba", label: "En prueba", v: stats.enTrial, tono: "violeta", sub: "probando gratis" },
    { k: "pagando", label: "Pagando", v: stats.activos, tono: "verde", sub: "incluye bonificados" },
    { k: "dormidos", label: "Dormidos", v: stats.dormidos, tono: "rojo", sub: "+7 días sin entrar" },
    { k: "", label: "Activación", v: `${stats.tasaActivacion}%`, tono: "ambar", sub: "de leads que activan" },
  ] : [];

  return (
    <div className="lc">
      <style>{CSS}</style>
      <header className="lc-head">
        <div>
          <h1>Clientes</h1>
          <p>Cómo va cada local, desde que deja su carta hasta que paga.</p>
        </div>
        <button type="button" className="lc-btn" onClick={() => recalcular(false)} disabled={actualizando}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className={actualizando ? "lc-gira" : ""}><path d="M21 12a9 9 0 1 1-2.64-6.36M21 3v6h-6" /></svg>
          {actualizando ? "Actualizando…" : computedAt ? `Actualizado ${hace(computedAt).toLowerCase()}` : "Actualizar"}
        </button>
      </header>

      {tarjetas.length > 0 && (
        <div className="lc-kpis">
          {tarjetas.map((t) => {
            const on = t.k && u.etapa === t.k;
            const Tag = t.k ? "button" : "div";
            return (
              <Tag key={t.label} type={t.k ? "button" : undefined} className={`lc-kpi${on ? " on" : ""}${t.k ? " lc-kpi-b" : ""}`} onClick={t.k ? () => ir({ etapa: on ? "todos" : t.k }) : undefined}>
                <span className="lc-kpi-l"><i style={{ background: TONO[t.tono].dot }} />{t.label}</span>
                <b>{typeof t.v === "number" ? t.v.toLocaleString("es-CL") : t.v}</b>
                {t.sub && <small>{t.sub}</small>}
              </Tag>
            );
          })}
        </div>
      )}

      <div className="lc-bar">
        <label className="lc-q">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <input value={u.q} onChange={(e) => ir({ q: e.target.value })} placeholder="Buscar local, dueño o correo" />
          {u.q && <button type="button" aria-label="Borrar" onClick={() => ir({ q: "" })}>×</button>}
        </label>
        <select className="lc-sel" value={u.orden} onChange={(e) => ir({ orden: e.target.value, dir: "desc" })} aria-label="Ordenar">
          {ORDENES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </div>
      <nav className="lc-chips">
        {FILTROS.map((f) => (
          <button type="button" key={f.key} className={u.etapa === f.key ? "on" : ""} onClick={() => ir({ etapa: f.key })}>
            {f.tono && <i style={{ background: TONO[f.tono].dot }} />}{f.label}<span>{cuenta(f).toLocaleString("es-CL")}</span>
          </button>
        ))}
      </nav>

      <div className="lc-list">
        <div className="lc-th"><span>{colOrden("nombre", "Local")}</span><span>{colOrden("etapa", "Etapa")}</span><span>{colOrden("uso", "Uso")}</span><span>{colOrden("actividad", "Última actividad")}</span></div>
        {lista.map((e) => {
          const c = contacto(e);
          return (
            <div key={e.id} role="button" tabIndex={0} className={`lc-row${u.cliente === e.id ? " on" : ""}`} onClick={() => ir({ cliente: e.id, pestana: "resumen" }, true)} onKeyDown={(ev) => { if (ev.key === "Enter") ir({ cliente: e.id, pestana: "resumen" }, true); }}>
              <span className="lc-who"><Logo e={e} /><span><span className="lc-nmr"><b>{e.name}</b></span><small>{[c.nombre, comuna(e.commune)].filter(Boolean).join(" · ") || e.slug}</small></span></span>
              <span className="lc-st">{vencido(e) != null ? <><BadgeVencido /><small style={{ color: "#B91C1C" }}>{holguraTxt(vencido(e)!, e.subscriptionStatus)}</small></> : <Badge stage={e.stage} />}{vencido(e) == null && e.subscriptionStatus === "TRIALING" && e.trialDaysLeft != null && <small>{e.trialDaysLeft > 0 ? `quedan ${e.trialDaysLeft} días` : "vence hoy"}</small>}</span>
              <span className="lc-c-uso"><Uso v={e.engagement} /></span>
              <span className="lc-ult">{hace(e.lastActivity)}</span>
            </div>
          );
        })}
        {lista.length === 0 && <div className="lc-vacio"><b>No encontramos clientes</b><span>Prueba con otra búsqueda o etapa.</span></div>}
      </div>
      {!u.q && u.etapa === "todos" && u.orden === "actividad" && entries.length < total && (
        <div className="lc-mas"><button type="button" className="lc-btn" onClick={verMas} disabled={masCargando}>{masCargando ? "Cargando…" : `Ver más · quedan ${(total - entries.length).toLocaleString("es-CL")}`}</button></div>
      )}

      {u.cliente && (
        <Panel key={u.cliente} entry={abierto} pestana={u.pestana} onPestana={(p) => ir({ pestana: p })} onClose={() => ir({ cliente: null, pestana: "resumen", accion: null })} onUpdate={actualizarEntry}
          accion={u.accion} onAccion={(a) => ir({ accion: a }, !!a)} onBorrado={(id) => { setEntries((p) => p.filter((e) => e.id !== id)); ir({ cliente: null, pestana: "resumen", accion: null }); }} />
      )}
    </div>
  );
}

// ── Panel de un cliente ─────────────────────────────────────────────
function Panel({ entry, pestana, onPestana, onClose, onUpdate, accion, onAccion, onBorrado }: { entry: Entry | null; pestana: string; onPestana: (p: string) => void; onClose: () => void; onUpdate: (id: string, c: Partial<Entry>) => void;
  accion: string | null; onAccion: (a: string | null) => void; onBorrado: (id: string) => void }) {
  const [msg, setMsg] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape" && !msg && !accion) onClose(); };
    window.addEventListener("keydown", k); document.documentElement.classList.add("lc-sin-scroll");
    return () => { window.removeEventListener("keydown", k); document.documentElement.classList.remove("lc-sin-scroll"); };
  }, [onClose, msg, accion]);
  const avisar = (t: string) => { setAviso(t); setTimeout(() => setAviso(null), 2600); };

  const esLead = !!entry && entry.id.startsWith("lead-");
  const c = entry ? contacto(entry) : null;
  const tab = PESTANAS.some(([k]) => k === pestana) && !(esLead && pestana === "plan") ? pestana : "resumen";

  return (
    <div className="lc-ov" onClick={onClose}>
      <aside className="lc-pn" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={entry?.name || "Cliente"}>
        {!entry ? (
          <div className="lc-pn-load"><div className="qc-loading" /></div>
        ) : (<>
          <div className="lc-pn-top">
            <button type="button" className="lc-x" onClick={onClose} aria-label="Cerrar">×</button>
            <div className="lc-pn-id">
              <Logo e={entry} size={56} />
              <div>
                <h2>{entry.name}</h2>
                <p>{[comuna(entry.commune), `Cliente desde ${fecha(entry.createdAt)}`].filter(Boolean).join(" · ")}</p>
              </div>
            </div>
            <div className="lc-pn-st">
              {vencido(entry) != null ? <><BadgeVencido /><span>Plan vencido · {holguraTxt(vencido(entry)!, entry.subscriptionStatus)}.</span></> : <><Badge stage={entry.stage} />
              <span>{ETAPA[entry.stage]?.que}</span></>}
            </div>
            <div className="lc-acts">
              <Entrar e={entry} />
              {(c?.email || c?.wa) && <button type="button" className="lc-btn" onClick={() => setMsg(true)}>Enviar mensaje</button>}
              {!esLead && <a className="lc-btn" href={`/qr/${entry.slug}`} target="_blank" rel="noreferrer">Carta ↗</a>}
              {!esLead && entry.ownerId && <a className="lc-btn" href={`/${entry.slug}`} target="_blank" rel="noreferrer">Tienda ↗</a>}
              {!esLead && entry.ownerId && <a className="lc-btn" href={`/admin/locales?id=${entry.id}`}>⚙️ Configuración</a>}
              {!esLead && entry.ownerId && <button type="button" className="lc-btn" onClick={() => onAccion("clave")}>Cambiar contraseña</button>}
              <button type="button" className="lc-btn lc-btn-dn" onClick={() => onAccion("borrar")}>Borrar local</button>
            </div>
            <nav className="lc-tabs" role="tablist">
              {PESTANAS.filter(([k]) => !(esLead && k === "plan")).map(([k, l]) => <button type="button" role="tab" aria-selected={tab === k} key={k} className={tab === k ? "on" : ""} onClick={() => onPestana(k)}>{l}</button>)}
            </nav>
          </div>
          <div className="lc-pn-body">
            {tab === "resumen" && <Resumen e={entry} onCopiado={() => avisar("Correo copiado")} />}
            {tab === "plan" && <PlanCobro e={entry} />}
            {tab === "actividad" && <Actividad e={entry} />}
          </div>
        </>)}
        {aviso && <div className="lc-toast" role="status">{aviso}</div>}
      </aside>
      {accion === "clave" && entry?.ownerId && <ClaveModal ownerId={entry.ownerId} nombre={entry.name} onClose={() => onAccion(null)} onListo={() => { onAccion(null); avisar("Contraseña cambiada"); }} />}
        {accion === "borrar" && entry && <BorrarModal e={entry} esLead={esLead} onClose={() => onAccion(null)} onBorrado={() => onBorrado(entry.id)} />}
        {msg && entry && c && <Mensaje restaurantId={entry.id} nombre={c.nombre || entry.name} email={c.email} wa={c.wa} onClose={() => setMsg(false)} onEnviado={() => { setMsg(false); avisar("Mensaje enviado"); }} />}
    </div>
  );
}

// Entrar al panel del dueño (o a la demo si no tiene dueño), con aviso si falla (p. ej. sesión de admin vencida).
function Entrar({ e, chico = false }: { e: Entry; chico?: boolean }) {
  const [cargando, setCargando] = useState(false);
  const ir = async (ev: React.MouseEvent) => {
    ev.stopPropagation();
    if (!e.ownerId) { window.open(`/api/panel/demo-auth?slug=${encodeURIComponent(e.slug)}`, "_blank"); return; }
    setCargando(true);
    try {
      const r = await fetch("/api/admin/impersonate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ownerId: e.ownerId }) });
      if (r.ok) { try { localStorage.setItem("panel_selected_restaurant", e.id); } catch {} window.open("/panel", "_blank"); }
      else { const d = await r.json().catch(() => ({})); alert(d.error || "No se pudo entrar: revisa tu sesión de admin"); }
    } catch { alert("Error de conexión"); }
    setCargando(false);
  };
  const txt = cargando ? "Abriendo…" : e.ownerId ? (chico ? "Entrar ↗" : "Entrar a su panel ↗") : (chico ? "Demo ↗" : "Ver demo ↗");
  return <button type="button" className={chico ? "lc-mini" : "lc-pri"} onClick={ir} onKeyDown={(ev) => ev.stopPropagation()} disabled={cargando}>{txt}</button>;
}

function Resumen({ e, onCopiado }: { e: Entry; onCopiado: () => void }) {
  const c = contacto(e);
  const wa = c.wa ? c.wa.replace(/\D/g, "") : null;
  const hechos = e.engagementChecks?.filter(Boolean).length ?? 0;
  return (<>
    <section className="lc-card">
      <h3>Contacto</h3>
      {c.nombre || c.email || c.wa ? (
        <div className="lc-kv">
          {c.nombre && <div><span>Nombre</span><b>{c.nombre}</b></div>}
          {c.email && <div><span>Correo</span><b className="lc-cp"><a href={`mailto:${c.email}`}>{c.email}</a><button type="button" onClick={() => { navigator.clipboard?.writeText(c.email!).then(onCopiado).catch(() => {}); }}>Copiar</button></b></div>}
          {c.wa && <div><span>WhatsApp</span><b><a href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer">{c.wa} ↗</a></b></div>}
        </div>
      ) : <p className="lc-nota">Sin datos de contacto.</p>}
    </section>

    <section className="lc-card">
      <div className="lc-card-h"><h3>Cómo lo está usando</h3><span className="lc-score">{e.engagement}<small>/100</small></span></div>
      <div className="lc-bar-u"><i style={{ width: `${e.engagement}%` }} /></div>
      <p className="lc-nota">{hechos} de {ENGAGEMENT_CRITERIA.length} pasos cumplidos</p>
      <ul className="lc-checks">
        {ENGAGEMENT_CRITERIA.map((t, i) => {
          const ok = !!e.engagementChecks?.[i];
          return <li key={t} className={ok ? "ok" : ""}><span>{ok ? "✓" : ""}</span>{t}</li>;
        })}
      </ul>
    </section>

    <section className="lc-nums">
      <div><b>{e.sessions7d.toLocaleString("es-CL")}</b><span>Visitas 7 días</span></div>
      <div><b>{e.totalSessions.toLocaleString("es-CL")}</b><span>Visitas en total</span></div>
      <div><b>{e.dishes}</b><span>Platos</span></div>
      <div><b>{hace(e.lastActivity)}</b><span>Última actividad</span></div>
    </section>
  </>);
}

/** Descuento especial con nombre (p. ej. «Cliente inicial»): monto fijo neto al mes. El cliente lo ve en Mi suscripción. */
function Descuento({ id, d, onCambio }: { id: string; d: SubInfo; onCambio: () => void }) {
  const p = d.promo || null;
  const [ed, setEd] = useState(false);
  const [nombre, setNombre] = useState(p?.nombre || "Cliente inicial");
  const [tipo, setTipo] = useState<"pct" | "monto">(p && !p.pct ? "monto" : "pct");
  const [monto, setMonto] = useState(p ? String(p.pct || p.monto) : "10");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const custom = d.restaurant.billingCustomPrice;
  // Lo que pagaría sin el descuento especial: el total de hoy más lo que se le descuenta hoy por él.
  const hoyPromo = p ? (p.pct ? Math.round((d.billing.totalNet * p.pct) / (100 - p.pct)) : p.monto) : 0;
  const sinPromo = d.billing.totalNet + hoyPromo;
  const m = tipo === "pct" ? Math.min(90, Number(monto) || 0) : Math.round(Number(monto) || 0);
  // Misma cuenta que ve el cliente en Mi suscripción (combo, descuento especial y bonificado), para que el aviso
  // calce con lo que paga. El combo se guarda recién cuando el local paga, por eso no sirve el total de hoy.
  const queda = useMemo(() => {
    const simple = tipo === "pct" ? Math.round(sinPromo * (1 - m / 100)) : Math.max(0, sinPromo - m);
    try {
      aplicarPrecios(d.catalog as Parameters<typeof aplicarPrecios>[0]);
      const subs = d.subscriptions as (SubInfo["subscriptions"][number] & { bonificado?: boolean })[];
      const c = calcular(seleccionDe(subs), m > 0 ? (tipo === "pct" ? { nombre, monto: 0, pct: m } : { nombre, monto: m }) : null, subs.filter((x) => x.bonificado).map((x) => idCatalogo(x.itemId)));
      return c.sumP + c.sumE > 0 ? c.mes : simple;
    } catch { return simple; }
  }, [d, tipo, m, nombre, sinPromo]);
  const etiqueta = (x: { monto: number; pct?: number }) => (x.pct ? `−${x.pct}%` : `−${clp(x.monto)}`);
  const pedir = async (method: "PUT" | "DELETE", body?: object) => {
    setBusy(true); setErr(null);
    const r = await fetch(`/api/admin/locales/${id}/promo`, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return setErr(j.error || "No se pudo guardar");
    setEd(false); onCambio();
  };
  const quitarCustom = async () => {
    setBusy(true);
    const r = await fetch(`/api/admin/locales/${id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ billingCustomPrice: null }) });
    setBusy(false); if (r.ok) onCambio(); else setErr("No se pudo quitar el precio especial");
  };
  return (
    <section className="lc-card lc-dsc">
      <div className="lc-card-h"><h3>Descuento especial</h3>{p && !ed && <span className="lc-dsc-tag">{etiqueta(p)} · {p.nombre}</span>}</div>
      {custom != null && <p className="lc-nota">Tiene un <b>precio especial de {clp(custom)} + IVA</b> que manda sobre todo. Quítalo para que pague según su plan (con este descuento). <button type="button" className="lc-lnk" disabled={busy} onClick={quitarCustom}>Quitar precio especial</button></p>}
      {!ed ? (<>
        <p className="lc-nota">{p ? <>Paga <b>{clp(d.billing.totalNet)} + IVA</b> en vez de {clp(sinPromo)}. Lo ve en Mi suscripción como «{p.nombre}».</> : "Un descuento con nombre (en % sobre lo que elija o un monto fijo al mes) que el cliente ve en Mi suscripción."}</p>
        <div className="lc-dsc-b"><button type="button" className="lc-btn" onClick={() => setEd(true)}>{p ? "Cambiar" : "Agregar descuento"}</button>{p && <button type="button" className="lc-btn" disabled={busy} onClick={() => pedir("DELETE")}>Quitar</button>}</div>
      </>) : (<>
        <div className="lc-dsc-f">
          <label><span>Nombre (lo ve el cliente)</span><input value={nombre} onChange={(ev) => setNombre(ev.target.value)} maxLength={60} placeholder="Cliente inicial" /></label>
          <label><span>{tipo === "pct" ? "Porcentaje" : "Monto neto al mes"}</span><input value={monto} onChange={(ev) => setMonto(ev.target.value.replace(tipo === "pct" ? /[^\d.]/g : /\D/g, ""))} inputMode="decimal" placeholder={tipo === "pct" ? "10" : "6220"} /></label>
        </div>
        <div className="lc-dsc-t">{([["pct", "Porcentaje (%)"], ["monto", "Monto fijo ($)"]] as const).map(([k, l]) => <button key={k} type="button" className={tipo === k ? "on" : ""} onClick={() => { setTipo(k); setMonto(""); }}>{l}</button>)}</div>
        {m > 0 && custom == null && <p className="lc-nota">{tipo === "pct" ? <>Se descuenta el {m}% de lo que elija (después del combo). </> : null}Con su plan de hoy quedaría en <b>{clp(queda)} + IVA</b> al mes ({clp(Math.round(queda * 1.19))} con IVA).</p>}
        {err && <p className="lc-nota" style={{ color: "#B42318" }}>{err}</p>}
        <div className="lc-dsc-b"><button type="button" className="lc-btn" onClick={() => { setEd(false); setErr(null); }}>Cancelar</button><button type="button" className="lc-pri" disabled={busy || !nombre.trim() || m <= 0} onClick={() => pedir("PUT", tipo === "pct" ? { nombre, pct: m } : { nombre, monto: m })}>Guardar descuento</button></div>
      </>)}
    </section>
  );
}

/** Plan bonificado: sin cobro. Al quitarlo queda como cliente normal (sin precio especial, día 1 de 5 de holgura). */
// Pasó la holgura sin pagar (dueño, dic 2026): se le quita todo beneficio y queda como cliente con el pago atrasado.
function NoPago({ id, nombre, onCambio }: { id: string; nombre: string; onCambio: () => void }) {
  const [busy, setBusy] = useState(false);
  const ir = async () => {
    if (!confirm(`¿Pasar ${nombre} a «No siguió pagando»? Se le quita el precio especial y cualquier descuento, sus pedidos online quedan pausados y en Mi suscripción ve sus servicios a precio normal para pagar.`)) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/locales/${id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ noSiguioPagando: true }) });
      if (!res.ok) { const j = await res.json().catch(() => ({})); alert(j.error || "No se pudo actualizar"); return; }
      await fetch(`/api/admin/locales/${id}/promo`, { method: "DELETE" }).catch(() => {});
      onCambio();
    } finally { setBusy(false); }
  };
  return (
    <section className="lc-card lc-bon">
      <div className="lc-bon-t">
        <h3>No siguió pagando</h3>
        <p className="lc-nota">Se hace solo al terminar sus {HOLGURA_DIAS} días de holgura. Si no quieres esperar, quítale ahora los beneficios y déjalo con el pago atrasado.</p>
      </div>
      <button type="button" className="lc-btn lc-btn-dn" disabled={busy} onClick={ir}>{busy ? "Guardando…" : "Pasar a no pagó"}</button>
    </section>
  );
}

function Bonificado({ id, nombre, on, sinCobro, onCambio }: { id: string; nombre: string; on: boolean; sinCobro: boolean; onCambio: () => void }) {
  const [busy, setBusy] = useState(false);
  const cambiar = async (forzar?: false) => {
    const val = forzar ?? !on;
    if (val && !confirm(`¿Marcar ${nombre} como plan bonificado? No se le cobrará nada.`)) return;
    if (!val && !confirm(`¿Dejar ${nombre} como cliente normal? Se quita el plan bonificado y cualquier precio especial, y queda en el día 1 de los 5 de holgura para pagar.`)) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/locales/${id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(val ? { billingExempt: true } : { clienteNormal: true }) });
      if (!res.ok) { const j = await res.json().catch(() => ({})); alert(j.error || "No se pudo actualizar"); return; }
      onCambio();
    } finally { setBusy(false); }
  };
  return (
    <section className="lc-card lc-bon">
      <div className="lc-bon-t">
        <h3>Plan bonificado</h3>
        <p className="lc-nota">{on ? "No se le cobra: usa las funciones de su plan sin pagar." : sinCobro ? "Sin plan ni bonificado: hoy no se le cobra nada." : "Cliente normal: paga su plan en línea."}</p>
        {sinCobro && !on && <button type="button" className="lc-bon-n" disabled={busy} onClick={() => cambiar(false)}>Dejar como cliente normal</button>}
      </div>
      <button type="button" role="switch" aria-checked={on} aria-label="Plan bonificado" disabled={busy} className={`lc-sw${on ? " on" : ""}`} onClick={() => cambiar()}><i /></button>
    </section>
  );
}

function PlanCobro({ e }: { e: Entry }) {
  const [d, setD] = useState<SubInfo | null>(null);
  const [err, setErr] = useState(false);
  const cargar = useCallback(() => {
    setErr(false);
    fetch(`/api/billing/subscription-data?restaurantId=${e.id}`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : Promise.reject())).then(setD).catch(() => setErr(true));
  }, [e.id]);
  useEffect(() => { cargar(); }, [cargar]);
  if (err) return <div className="lc-vacio"><b>No pudimos cargar su plan</b><button type="button" className="lc-btn" onClick={cargar}>Reintentar</button></div>;
  if (!d) return <div className="lc-sk" />;

  const r = d.restaurant;
  const estado = r.billingExempt ? ["Bonificado", "morado"] : r.subscriptionStatus === "ACTIVE" ? ["Al día", "verde"] : r.subscriptionStatus === "TRIALING" ? ["En prueba", "violeta"] : r.subscriptionStatus === "PAST_DUE" ? ["Pago atrasado", "rojo"] : ["Sin cobro", "gris"];
  const t = TONO[estado[1] as Tono];

  return (<>
    <section className="lc-total">
      <div>
        <span>Paga al mes</span>
        <b>{clp(r.billingCustomPrice ? Math.round(r.billingCustomPrice * 1.19) : d.billing.totalGross)}</b>
        <small>{clp(r.billingCustomPrice ?? d.billing.totalNet)} + IVA{r.billingCustomPrice ? " · precio especial" : ""}</small>
      </div>
      <span className="lc-badge" style={{ color: t.fg, background: t.bg }}><i style={{ background: t.dot }} />{estado[0]}</span>
    </section>
    <section className="lc-card">
      <div className="lc-kv">
        {r.subscriptionStatus === "TRIALING" && <div><span>Prueba hasta</span><b>{fecha(r.trialEndsAt)}</b></div>}
        <div><span>Próximo cobro</span><b>{r.billingExempt ? "—" : fecha(r.currentPeriodEnd)}</b></div>
        <div><span>Último pago</span><b>{r.lastPaymentAt ? fecha(r.lastPaymentAt) : "Nunca"}</b></div>
        <div><span>Pago automático</span><b>{r.hasAutoRenewal ? "Sí" : "No"}</b></div>
        <div><span>Pedidos tienda online (ciclo)</span><b>{r.ordersThisMonth.toLocaleString("es-CL")}{r.pedidosCiclo?.limite ? ` de ${r.pedidosCiclo.limite.toLocaleString("es-CL")}` : ""}</b></div>
        {r.escaneosIA && <div><span>Facturas leídas con IA (ciclo)</span><b>{r.escaneosIA.usados.toLocaleString("es-CL")}</b></div>}
      </div>
    </section>

    <Bonificado id={e.id} nombre={e.name} on={r.billingExempt} sinCobro={!r.currentPeriodEnd || !["ACTIVE", "PAST_DUE", "TRIALING"].includes(r.subscriptionStatus)} onCambio={cargar} />

    <Descuento id={e.id} d={d} onCambio={cargar} />

    {!r.billingExempt && r.subscriptionStatus !== "PAST_DUE" && vencido(e) != null && <NoPago id={e.id} nombre={e.name} onCambio={cargar} />}

    <PlanModulos restaurantId={e.id} onCambio={() => cargar()} pedidos={r.pedidosCiclo} />

    <section className="lc-card">
      <h3>Pagos</h3>
      {d.payments.length ? (
        <ul className="lc-pagos">{d.payments.slice(0, 6).map((p) => <li key={p.id}><span>{fecha(p.date)}<small>{p.method}</small></span><b>{clp(p.amount)}</b></li>)}</ul>
      ) : <p className="lc-nota">Todavía no registra pagos.</p>}
    </section>
  </>);
}

function Actividad({ e }: { e: Entry }) {
  const [det, setDet] = useState<Detail | null>(null);
  const [panel, setPanel] = useState<{ action: string; details?: any; createdAt: string }[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);
  useEffect(() => {
    fetch(`/api/admin/lifecycle/detail?id=${e.id}`).then((r) => r.json()).then(setDet).catch(() => setDet({ recentActivity: [], emailsSent: [], leadEvents: [] }));
  }, [e.id]);
  const cargarMas = async () => {
    setCargando(true);
    try {
      const r = await fetch(`/api/admin/actividad/${e.id}?limit=50${cursor ? `&cursor=${cursor}` : ""}`).then((x) => x.json());
      setPanel((p) => [...(cursor ? p || [] : []), ...(r.activities || [])]); setCursor(r.nextCursor || null);
      if (!r.nextCursor) setCursor("__fin");
    } catch {}
    setCargando(false);
  };
  if (!det) return <div className="lc-sk" />;

  type It = { t: string; txt: string; tono: Tono; extra?: string };
  const its: It[] = [];
  for (const ev of det.leadEvents || []) {
    const a: string = ev.action || "";
    const txt = a === "paso1_completed" ? `Subió su carta (${ev.mode || "link"})` : a === "paso2_completed" ? "Completó sus datos" : a === "paso2_loaded" ? "Abrió el paso 2" : a === "confirmacion_loaded" ? "Vio la confirmación" : a === "carta_ready" ? "Su carta quedó lista" : a === "onboard_start" ? "Empezó la bienvenida" : a === "onboard_done" ? "Terminó la bienvenida" : a.startsWith("onboard_step") ? `Bienvenida: ${ev.stepName || "paso"}` : a === "panel_visit" ? `Visitó el panel${ev.section ? `: ${ev.section}` : ""}` : a === "email_failure_sent" ? "Le enviamos un correo de ayuda" : a === "wa_fail_template_sent" ? "Le enviamos un WhatsApp (carta falló)" : a;
    if (ev.ts) its.push({ t: ev.ts, txt, tono: a.includes("done") || a.includes("ready") ? "verde" : a.includes("fail") ? "rojo" : "azul" });
  }
  const lt = e.leadTimeline;
  if (lt?.deliveredAt) its.push({ t: lt.deliveredAt, txt: "Le avisamos que su carta estaba lista", tono: "ambar" });
  if (lt?.emailOpenedAt) its.push({ t: lt.emailOpenedAt, txt: "Abrió el correo", tono: "verde" });
  if (lt?.emailClickedAt) its.push({ t: lt.emailClickedAt, txt: "Hizo clic en el correo", tono: "verde" });
  if (lt?.activatedAt) its.push({ t: lt.activatedAt, txt: "Activó su cuenta", tono: "verde" });
  for (const a of panel ?? det.recentActivity) {
    const dd = a.details && typeof a.details === "object" ? a.details : {};
    const extra = a.action === "pedidos_online_visit" ? (dd.orderingEnabled ? "ya activado" : "aún sin activar") : dd.dishName || dd.categoryName || dd.name || dd.section || "";
    its.push({ t: a.createdAt, txt: ACTION_LABELS[a.action] || a.action, extra, tono: a.action === "pedidos_online_activated" ? "verde" : a.action === "pedidos_online_deactivated" ? "rojo" : "gris" });
  }
  for (const m of det.emailsSent || []) {
    its.push({ t: m.createdAt, txt: `${EMAIL_LABELS[m.purpose] || m.purpose}${m.status === "sent" ? "" : " · no se entregó"}`, tono: m.status === "sent" ? "ambar" : "rojo" });
    if (m.openedAt) its.push({ t: m.openedAt, txt: "Abrió el correo", tono: "verde" });
    if (m.clickedAt) its.push({ t: m.clickedAt, txt: "Hizo clic en el correo", tono: "verde" });
  }
  for (const pn of det.panelNuevo || []) {
    const quien = (det.panelNuevo || []).length > 1 ? pn.nombre : undefined;
    if (pn.vioEn) its.push({ t: pn.vioEn, txt: "Vio el panel nuevo", extra: quien, tono: "azul" });
    const r = pn.recorrido;
    if (r?.iniciadoEn) its.push({ t: r.iniciadoEn, txt: "Inició el recorrido", extra: quien, tono: "ambar" });
    if (r?.terminadoEn) its.push({ t: r.terminadoEn, txt: "Terminó el recorrido", extra: quien, tono: "verde" });
    else if (r?.cerradoEn) its.push({ t: r.cerradoEn, txt: r.pasoCerrado ? `Cerró el recorrido en el paso ${r.pasoCerrado}` : "Saltó el recorrido («Ahora no»)", extra: quien, tono: "gris" });
  }
  its.push({ t: e.createdAt, txt: "Se registró", tono: "violeta" });
  its.sort((a, b) => new Date(b.t).getTime() - new Date(a.t).getTime());

  // Agrupado por día.
  const dias: { dia: string; items: It[] }[] = [];
  for (const it of its) {
    const dia = new Date(it.t).toLocaleDateString("es-CL", { weekday: "long", day: "numeric", month: "long", year: new Date(it.t).getFullYear() !== new Date().getFullYear() ? "numeric" : undefined });
    const g = dias[dias.length - 1];
    if (g && g.dia === dia) g.items.push(it); else dias.push({ dia, items: [it] });
  }
  const puedeMas = !e.id.startsWith("lead-") && cursor !== "__fin" && (panel !== null || det.recentActivity.length >= 20);

  return (
    <div className="lc-tl">
      {!!det.panelNuevo?.length && (
        <div className="lc-pnv">
          <h4>Panel nuevo</h4>
          {det.panelNuevo.map((pn, i) => { const er = estadoRecorrido(pn.recorrido); return (
            <div key={i} className="lc-pnv-r">
              <div className="lc-pnv-q"><b>{pn.nombre}</b><small>{ROL_TM[pn.rol] || pn.rol}</small></div>
              <div className="lc-pnv-e">
                <span><i style={{ background: TONO[pn.vioEn ? "azul" : "gris"].dot }} />{pn.vioEn ? `Vio el panel nuevo · ${fechaHora(pn.vioEn)}` : "Aún no ve el panel nuevo"}</span>
                <span><i style={{ background: TONO[er.tono].dot }} />{er.txt}</span>
              </div>
            </div>
          ); })}
        </div>
      )}
      {dias.map((g) => (
        <div key={g.dia} className="lc-tl-d">
          <h4>{g.dia}</h4>
          <ul>{g.items.map((it, i) => (
            <li key={i}><i style={{ background: TONO[it.tono].dot }} /><span><b>{it.txt}</b>{it.extra && <small>{it.extra}</small>}</span><time>{new Date(it.t).toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" })}</time></li>
          ))}</ul>
        </div>
      ))}
      {puedeMas && <div className="lc-mas"><button type="button" className="lc-btn" onClick={cargarMas} disabled={cargando}>{cargando ? "Cargando…" : "Ver actividad más antigua del panel"}</button></div>}
    </div>
  );
}

function Mensaje({ restaurantId, nombre, email, wa, onClose, onEnviado }: { restaurantId: string; nombre: string; email: string | null; wa: string | null; onClose: () => void; onEnviado: () => void }) {
  const [canal, setCanal] = useState<"email" | "whatsapp">(wa ? "whatsapp" : "email");
  const [enviando, setEnviando] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const lista = canal === "email" ? EMAIL_TEMPLATES : WA_TEMPLATES;
  const enviar = async (key: string, label: string) => {
    if (!window.confirm(`¿Enviar «${label}» a ${nombre} por ${canal === "email" ? "correo" : "WhatsApp"}?`)) return;
    setEnviando(key); setError(null);
    try {
      const r = await fetch("/api/admin/send-message", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ channel: canal, template: key, restaurantId }) });
      const d = await r.json().catch(() => ({}));
      if (r.ok) onEnviado(); else setError(d.error || "No se pudo enviar");
    } catch { setError("Error de conexión"); }
    setEnviando(null);
  };
  return (
    <div className="lc-mov" onClick={(e) => { e.stopPropagation(); if (!enviando) onClose(); }}>
      <div className="lc-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Enviar mensaje">
        <div className="lc-modal-h"><h3>Enviar mensaje</h3><button type="button" className="lc-x" onClick={onClose} aria-label="Cerrar">×</button></div>
        <p className="lc-nota">Para <b>{nombre}</b> · {canal === "email" ? email : wa}</p>
        {email && wa && (
          <div className="lc-seg lc-seg2">
            <button type="button" className={canal === "whatsapp" ? "on" : ""} onClick={() => setCanal("whatsapp")}>WhatsApp</button>
            <button type="button" className={canal === "email" ? "on" : ""} onClick={() => setCanal("email")}>Correo</button>
          </div>
        )}
        <div className="lc-tpls">
          {lista.map((t) => <button type="button" key={t.key} disabled={!!enviando} onClick={() => enviar(t.key, t.label)}><b>{t.label}</b><small>{enviando === t.key ? "Enviando…" : t.desc}</small></button>)}
        </div>
        {error && <p className="lc-err">{error}</p>}
      </div>
    </div>
  );
}

// ── Cambiar contraseña (superadmin): /api/admin/owners/[id]/set-password ──
function ClaveModal({ ownerId, nombre, onClose, onListo }: { ownerId: string; nombre: string; onClose: () => void; onListo: () => void }) {
  const [clave, setClave] = useState("");
  const [ver, setVer] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const guardar = async () => {
    if (clave.length < 8) { setError("Mínimo 8 caracteres"); return; }
    setGuardando(true); setError(null);
    try {
      const r = await fetch(`/api/admin/owners/${ownerId}/set-password`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ newPassword: clave }) });
      const d = await r.json().catch(() => ({}));
      if (r.ok) onListo(); else setError(d.error || "No se pudo cambiar");
    } catch { setError("Error de conexión"); }
    setGuardando(false);
  };
  return (
    <div className="lc-mov" onClick={(e) => { e.stopPropagation(); if (!guardando) onClose(); }}>
      <div className="lc-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Cambiar contraseña">
        <div className="lc-modal-h"><h3>Cambiar contraseña</h3><button type="button" className="lc-x" onClick={onClose} aria-label="Cerrar">×</button></div>
        <p className="lc-nota">Nueva contraseña para entrar al panel de <b>{nombre}</b>. Su contraseña anterior deja de funcionar.</p>
        <div className="lc-in"><input type={ver ? "text" : "password"} value={clave} onChange={(e) => setClave(e.target.value)} placeholder="Mínimo 8 caracteres" autoFocus autoComplete="new-password" onKeyDown={(e) => { if (e.key === "Enter") guardar(); }} />
          <button type="button" onClick={() => setVer(!ver)}>{ver ? "Ocultar" : "Ver"}</button></div>
        {error && <p className="lc-err">{error}</p>}
        <div className="lc-modal-f"><button type="button" className="lc-btn" onClick={onClose}>Cancelar</button><button type="button" className="lc-pri" onClick={guardar} disabled={guardando || !clave}>{guardando ? "Guardando…" : "Guardar contraseña"}</button></div>
      </div>
    </div>
  );
}

// ── Borrar local (superadmin): borra solo el local seleccionado, no la cuenta completa ──
function BorrarModal({ e, esLead, onClose, onBorrado }: { e: Entry; esLead: boolean; onClose: () => void; onBorrado: () => void }) {
  const [conf, setConf] = useState("");
  const [borrando, setBorrando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const leadId = esLead ? e.id.replace(/^lead-/, "") : null;
  const clave = (e.slug || e.name || "").trim();
  const ok = !!clave && conf.trim().toLowerCase() === clave.toLowerCase();
  const borrar = async () => {
    if (!ok) return;
    setBorrando(true); setError(null);
    try {
      const r = esLead
        ? await fetch(`/api/admin/lead/${leadId}/nuke`, { method: "DELETE" })
        : await fetch(`/api/admin/locales/${e.id}/borrar`, { method: "DELETE" });
      const d = await r.json().catch(() => ({}));
      if (r.ok) onBorrado(); else setError(d.error || "No se pudo borrar");
    } catch { setError("Error de conexión"); }
    setBorrando(false);
  };
  return (
    <div className="lc-mov" onClick={(ev) => { ev.stopPropagation(); if (!borrando) onClose(); }}>
      <div className="lc-modal" onClick={(ev) => ev.stopPropagation()} role="dialog" aria-modal="true" aria-label="Borrar local">
        <div className="lc-modal-h"><h3>Borrar local</h3><button type="button" className="lc-x" onClick={onClose} aria-label="Cerrar">×</button></div>
        <p className="lc-nota">Se borra <b>para siempre</b> el local <b>{e.name}</b> con su carta, pedidos, clientes y todo lo demás. {e.ownerId ? "La cuenta del dueño y sus otros locales no se tocan." : ""} No se puede deshacer.</p>
        <p className="lc-nota" style={{ marginBottom: 6 }}>Para confirmar escribe <b>{clave}</b></p>
        <div className="lc-in"><input value={conf} onChange={(ev) => setConf(ev.target.value)} placeholder={clave} autoFocus /></div>
        {error && <p className="lc-err">{error}</p>}
        <div className="lc-modal-f"><button type="button" className="lc-btn" onClick={onClose}>Cancelar</button><button type="button" className="lc-btn lc-btn-dnf" onClick={borrar} disabled={!ok || borrando}>{borrando ? "Borrando…" : "Borrar para siempre"}</button></div>
      </div>
    </div>
  );
}

const CSS = `
.lc{--tx:#3F3B36;--tx2:#57534E;--mu:#78716C;--ln:#ECEAE5;--ln2:#E2DFD8;--bg2:#F7F6F3;--am:#FEAC01;--am-ink:#9A5B00;--am-t:#FFF4DC;
  color:var(--tx2);font-family:Inter,system-ui,-apple-system,sans-serif;padding:4px 0 48px;max-width:1180px}
.lc *{box-sizing:border-box}
.lc-head{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;margin:6px 0 18px}
.lc-head h1{font-size:26px;font-weight:800;color:var(--tx);margin:0 0 4px;letter-spacing:-.01em}
.lc-head p{margin:0;color:var(--mu);font-size:14.5px}
.lc-btn{display:inline-flex;align-items:center;justify-content:center;gap:7px;height:38px;padding:0 14px;border-radius:10px;border:1px solid var(--ln2);background:#fff;color:var(--tx2);font:600 13.5px Inter,system-ui,sans-serif;cursor:pointer;text-decoration:none;white-space:nowrap}
.lc-btn:hover{background:var(--bg2)}.lc-btn:disabled{opacity:.6;cursor:default}
.lc-pri{display:inline-flex;align-items:center;justify-content:center;height:38px;padding:0 16px;border-radius:10px;border:0;background:var(--am);color:#fff;font:700 13.5px Inter,system-ui,sans-serif;cursor:pointer;text-decoration:none;white-space:nowrap}
.lc-pri:hover{filter:brightness(.97)}
.lc-gira{animation:lcg 1s linear infinite}@keyframes lcg{to{transform:rotate(360deg)}}
.lc-kpis{display:grid;grid-template-columns:repeat(5,1fr);gap:10px;margin-bottom:18px}
.lc-kpi{display:flex;flex-direction:column;gap:2px;text-align:left;padding:14px 16px;border-radius:14px;border:1px solid var(--ln);background:#fff;font-family:inherit;color:inherit}
.lc-kpi-b{cursor:pointer;transition:border-color .15s,box-shadow .15s}.lc-kpi-b:hover{border-color:var(--ln2);box-shadow:0 2px 8px rgba(87,83,78,.06)}
.lc-kpi.on{border-color:var(--am);box-shadow:0 0 0 3px var(--am-t)}
.lc-kpi-l{display:flex;align-items:center;gap:7px;font-size:13px;font-weight:600;color:var(--mu)}
.lc-kpi-l i,.lc-chips i,.lc-badge i{width:8px;height:8px;border-radius:50%;flex:none;display:inline-block}
.lc-kpi b{font-size:26px;font-weight:800;color:var(--tx);letter-spacing:-.02em;line-height:1.2}
.lc-kpi small{font-size:12px;color:var(--mu)}
.lc-bar{display:flex;gap:10px;margin-bottom:10px}
.lc-q{flex:1;display:flex;align-items:center;gap:8px;height:42px;padding:0 12px;border:1px solid var(--ln2);border-radius:11px;background:#fff;color:var(--mu)}
.lc-q:focus-within{border-color:var(--am);box-shadow:0 0 0 3px var(--am-t)}
.lc-q input{flex:1;min-width:0;border:0;outline:0;background:none;font:500 14.5px Inter,system-ui,sans-serif;color:var(--tx)}
.lc-q button{border:0;background:none;font-size:20px;line-height:1;color:var(--mu);cursor:pointer}
.lc-sel{height:42px;border:1px solid var(--ln2);border-radius:11px;background:#fff;color:var(--tx2);padding:0 12px;font:600 13.5px Inter,system-ui,sans-serif;cursor:pointer}
.lc-chips{display:flex;gap:8px;overflow-x:auto;padding:2px 0 14px;scrollbar-width:none}.lc-chips::-webkit-scrollbar{display:none}
.lc-chips button{flex:none;display:flex;align-items:center;gap:7px;height:34px;padding:0 13px;border-radius:999px;border:1px solid var(--ln2);background:#fff;color:var(--tx2);font:600 13px Inter,system-ui,sans-serif;cursor:pointer;white-space:nowrap}
.lc-chips button span{font:600 12px ui-monospace,monospace;color:var(--mu)}
.lc-chips button.on{background:#57534E;border-color:#57534E;color:#fff}.lc-chips button.on span{color:#E7E5E4}
.lc-list{background:#fff;border:1px solid var(--ln);border-radius:16px;overflow:hidden}
.lc-th,.lc-row{display:grid;grid-template-columns:minmax(0,2.4fr) minmax(0,1.5fr) 120px 130px;gap:14px;align-items:center;padding:0 18px}
.lc-th{height:40px;background:var(--bg2);border-bottom:1px solid var(--ln);font-size:12px;font-weight:600;color:var(--mu);text-transform:uppercase;letter-spacing:.04em}
.lc-th button{border:0;background:none;padding:0;font:inherit;color:inherit;letter-spacing:inherit;text-transform:inherit;cursor:pointer;display:inline-flex;align-items:center;gap:4px;white-space:nowrap}
.lc-th button:hover{color:var(--tx,#1C1917)}.lc-th button.on{color:#A86E00}.lc-th button i{font-style:normal;font-size:13px}
.lc-row{min-height:68px;border-bottom:1px solid var(--ln);cursor:pointer;transition:background .12s}
.lc-row:last-child{border-bottom:0}.lc-row:hover{background:#FBFAF8}.lc-row.on{background:var(--am-t)}
.lc-row:focus-visible{outline:2px solid var(--am);outline-offset:-2px}
.lc-who{display:flex;align-items:center;gap:12px;min-width:0}
.lc-who>span{min-width:0;display:flex;flex-direction:column;gap:2px}
.lc-who b{font-size:14.5px;font-weight:700;color:var(--tx);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.lc-who small{font-size:12.5px;color:var(--mu);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.lc-logo{flex:none;border-radius:11px;object-fit:cover;background:var(--bg2)}
.lc-ini{display:grid;place-items:center;font-weight:800;color:var(--tx2);background:#F1EFEB}
.lc-st{display:flex;flex-direction:column;align-items:flex-start;gap:3px;min-width:0}
.lc-st small{font-size:12px;color:var(--mu)}
.lc-badge{display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;font-size:12.5px;font-weight:700;white-space:nowrap}
.lc-uso{display:flex;align-items:center;gap:8px}
.lc-uso>span{flex:1;height:6px;border-radius:99px;background:#F1EFEB;overflow:hidden}.lc-uso i{display:block;height:100%;border-radius:99px}
.lc-uso b{font:600 12.5px ui-monospace,monospace;color:var(--tx2);width:24px;text-align:right}
.lc-ult{font-size:13px;color:var(--mu)}
.lc-ent{display:flex;justify-content:flex-end}
.lc-mini{height:30px;padding:0 11px;border-radius:8px;border:1px solid #F3DDB0;background:#fff;color:var(--am-ink);font:700 12.5px Inter,system-ui,sans-serif;cursor:pointer;white-space:nowrap}
.lc-mini:hover{background:var(--am-t)}
/* «Entrar ↗» chiquito al lado del nombre (dueño, dic 2026; antes era una columna al final). */
.lc-nmr{display:flex;align-items:center;gap:8px;min-width:0}.lc-nmr b{min-width:0}
.lc-nmr .lc-mini{flex:none;height:22px;padding:0 8px;border-radius:999px;font-size:11px;font-weight:700;background:#FFF8E6;border-color:#FBE3A6;opacity:.85;transition:opacity .15s,background .15s}
.lc-row:hover .lc-nmr .lc-mini{opacity:1}.lc-nmr .lc-mini:hover{background:#FEAC01;border-color:#FEAC01;color:#fff}.lc-mini:disabled{opacity:.6;cursor:wait}
.lc-vacio{display:flex;flex-direction:column;align-items:center;gap:6px;padding:48px 16px;text-align:center;color:var(--mu);font-size:14px}
.lc-vacio b{color:var(--tx);font-size:15.5px}
.lc-mas{display:flex;justify-content:center;padding:16px 0 0}
/* Panel lateral */
html.lc-sin-scroll{overflow:hidden}
.lc-ov{position:fixed;inset:0;z-index:1200;background:rgba(87,83,78,.28);display:flex;justify-content:flex-end;animation:lcf .18s ease}
@keyframes lcf{from{opacity:0}}
.lc-pn{position:relative;width:min(560px,100%);height:100%;background:var(--bg2);box-shadow:-12px 0 40px rgba(87,83,78,.18);display:flex;flex-direction:column;animation:lcs .22s cubic-bezier(.2,.8,.2,1)}
@keyframes lcs{from{transform:translateX(40px);opacity:.4}}
.lc-pn-load{flex:1;display:grid;place-items:center}
.lc-pn-top{background:#fff;border-bottom:1px solid var(--ln);padding:20px 22px 0;position:relative}
.lc-x{position:absolute;top:14px;right:14px;width:36px;height:36px;border-radius:10px;border:0;background:var(--bg2);color:var(--tx2);font-size:22px;line-height:1;cursor:pointer}
.lc-x:hover{background:#EFEDE8}
.lc-pn-id{display:flex;align-items:center;gap:14px;padding-right:44px}
.lc-pn-id h2{margin:0 0 3px;font-size:20px;font-weight:800;color:var(--tx);line-height:1.2}
.lc-pn-id p{margin:0;font-size:13px;color:var(--mu)}
.lc-pn-st{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:14px 0 0;font-size:13px;color:var(--mu)}
.lc-acts{display:flex;gap:8px;flex-wrap:wrap;margin:16px 0 4px}
.lc-tabs{display:flex;gap:4px;margin-top:12px}
.lc-tabs button{border:0;background:none;padding:12px 12px 11px;font:600 14px Inter,system-ui,sans-serif;color:var(--mu);cursor:pointer;border-bottom:2.5px solid transparent}
.lc-tabs button.on{color:var(--tx);border-bottom-color:var(--am)}
.lc-pn-body{flex:1;overflow-y:auto;padding:16px 16px 40px;display:flex;flex-direction:column;gap:12px}
.lc-card{background:#fff;border:1px solid var(--ln);border-radius:14px;padding:16px}
.lc-dsc .lc-card-h{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px}.lc-dsc h3{margin:0}
.lc-dsc-tag{font-size:12px;font-weight:700;color:#8A5300;background:#FFF1D1;border-radius:99px;padding:4px 10px;white-space:nowrap}
.lc-dsc-b{display:flex;gap:8px;justify-content:flex-end}
.lc-dsc-t{display:flex;gap:4px;padding:3px;border-radius:10px;background:rgba(87,83,78,.07);margin:-2px 0 10px}
.lc-dsc-t button{flex:1;border:0;background:none;border-radius:8px;padding:6px 8px;font:600 12.5px Inter,system-ui,sans-serif;color:#57534E;cursor:pointer}
.lc-dsc-t button.on{background:#fff;box-shadow:0 1px 3px rgba(87,83,78,.16),inset 0 -2px 0 #FEAC01}
.lc-dsc-f{display:grid;grid-template-columns:1.4fr 1fr;gap:8px;margin:4px 0 10px}
.lc-dsc-f label{display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:600;color:var(--mu)}
.lc-dsc-f input{height:40px;border:1px solid var(--ln2);border-radius:10px;padding:0 12px;font:500 14px Inter,system-ui,sans-serif;color:var(--tx);min-width:0}
.lc-ptag{font-style:normal;margin-left:7px;font-size:11px;font-weight:700;color:#8A5300;background:#FFF1D1;border-radius:99px;padding:2px 8px;vertical-align:1px;white-space:nowrap}
.lc-lnk{border:0;background:none;padding:0;font:inherit;font-weight:700;color:#A86E00;text-decoration:underline;cursor:pointer}
.lc-card h3{margin:0 0 10px;font-size:14px;font-weight:700;color:var(--tx)}
.lc-card-h{display:flex;justify-content:space-between;align-items:baseline}
.lc-busy{opacity:.6;pointer-events:none}
.lc-nota{margin:0 0 10px;font-size:13px;color:var(--mu)}
.lc-bon{display:flex;align-items:center;justify-content:space-between;gap:14px}.lc-bon h3{margin:0 0 3px}.lc-bon .lc-nota{margin:0}
.lc-bon-n{margin-top:8px;border:1px solid #FEAC01!important;background:#FFF4D6!important;color:#7A5200;font:inherit;font-size:13px;font-weight:700;padding:6px 12px!important;border-radius:999px!important;cursor:pointer;box-shadow:none!important}.lc-bon-n:hover{background:#FFE9A8!important}.lc-bon-n:disabled{opacity:.6;cursor:wait}
.lc-sw{position:relative;width:44px;height:26px;border-radius:999px;border:0;background:#D6D3CE;cursor:pointer;flex:none;transition:background .15s;padding:0}
.lc-sw i{position:absolute;top:3px;left:3px;width:20px;height:20px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(41,37,36,.25);transition:left .15s}
.lc-sw.on{background:#FEAC01}.lc-sw.on i{left:21px}.lc-sw:disabled{opacity:.6;cursor:wait}
.lc-kv{display:flex;flex-direction:column}
.lc-kv>div{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:9px 0;border-bottom:1px solid #F3F1ED;font-size:14px}
.lc-kv>div:last-child{border-bottom:0}
.lc-kv span{color:var(--mu)}.lc-kv b{font-weight:600;color:var(--tx);text-align:right;min-width:0;overflow-wrap:anywhere}
.lc-kv a{color:var(--tx);text-decoration:none}.lc-kv a:hover{text-decoration:underline}
.lc-cp{display:flex;align-items:center;gap:8px;justify-content:flex-end}
.lc-cp button{flex:none;border:1px solid var(--ln2);background:#fff;border-radius:7px;padding:3px 8px;font:600 12px Inter,system-ui,sans-serif;color:var(--tx2);cursor:pointer}
.lc-score{font-size:22px;font-weight:800;color:var(--tx)}.lc-score small{font-size:13px;color:var(--mu);font-weight:600}
.lc-bar-u{height:8px;border-radius:99px;background:#F1EFEB;overflow:hidden;margin:4px 0 8px}.lc-bar-u i{display:block;height:100%;background:var(--am);border-radius:99px}
.lc-checks{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:1fr 1fr;gap:8px 14px}
.lc-checks li{display:flex;align-items:center;gap:9px;font-size:13.5px;color:var(--mu)}
.lc-checks li span{flex:none;width:20px;height:20px;border-radius:50%;border:1.5px solid var(--ln2);display:grid;place-items:center;font-size:11px;font-weight:800;color:#fff}
.lc-checks li.ok{color:var(--tx)}.lc-checks li.ok span{background:#22A06B;border-color:#22A06B}
.lc-nums{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}
.lc-nums div{background:#fff;border:1px solid var(--ln);border-radius:12px;padding:12px;display:flex;flex-direction:column;gap:2px}
.lc-nums b{font-size:17px;font-weight:800;color:var(--tx)}.lc-nums span{font-size:12px;color:var(--mu)}
.lc-total{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;background:#fff;border:1px solid var(--ln);border-radius:14px;padding:18px 16px}
.lc-total>div{display:flex;flex-direction:column;gap:2px}
.lc-total span{font-size:13px;color:var(--mu)}.lc-total b{font-size:28px;font-weight:800;color:var(--tx);letter-spacing:-.02em}.lc-total small{font-size:12.5px;color:var(--mu)}
.lc-grp{margin-top:14px}.lc-grp>span{display:block;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.04em;color:var(--mu);margin-bottom:8px}
.lc-seg{display:flex;flex-wrap:wrap;gap:4px;padding:4px;border-radius:12px;background:rgba(87,83,78,.07)}
.lc-seg button{flex:1 1 auto;display:flex;flex-direction:column;align-items:center;gap:1px;border:0;background:none;border-radius:9px;padding:8px 10px;font:600 13px Inter,system-ui,sans-serif;color:var(--tx2);cursor:pointer}
.lc-seg button small{font:500 11.5px ui-monospace,monospace;color:var(--mu)}
.lc-seg button.on{background:#fff;color:var(--tx);box-shadow:0 1px 3px rgba(87,83,78,.16)}
.lc-seg2{margin-bottom:12px}
.lc-mods{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.lc-mod{display:flex;align-items:center;justify-content:space-between;gap:10px;text-align:left;padding:10px 12px;border-radius:11px;border:1px solid var(--ln2);background:#fff;cursor:pointer;font-family:inherit}
.lc-mod span:first-child{display:flex;flex-direction:column;min-width:0}
.lc-mod b{font-size:13.5px;font-weight:600;color:var(--tx)}.lc-mod small{font:500 11.5px ui-monospace,monospace;color:var(--mu)}
.lc-mod.on{border-color:#BFE3CF;background:#F4FBF7}
.lc-tg{flex:none;width:34px;height:20px;border-radius:99px;background:#D6D3D1;position:relative;transition:background .15s}
.lc-tg i{position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.2);transition:left .15s}
.lc-mod.on .lc-tg{background:#22A06B}.lc-mod.on .lc-tg i{left:16px}
.lc-pagos{list-style:none;margin:0;padding:0}
.lc-pagos li{display:flex;justify-content:space-between;align-items:center;padding:9px 0;border-bottom:1px solid #F3F1ED;font-size:14px}
.lc-pagos li:last-child{border-bottom:0}
.lc-pagos span{display:flex;flex-direction:column;color:var(--tx)}.lc-pagos small{font-size:12px;color:var(--mu)}.lc-pagos b{color:var(--tx)}
.lc-tl{display:flex;flex-direction:column;gap:14px}
.lc-pnv h4{margin:0 0 8px;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.04em;color:var(--mu)}
.lc-pnv-r{background:#fff;border:1px solid var(--ln);border-radius:14px;padding:12px 14px;display:flex;flex-direction:column;gap:8px}.lc-pnv-r+.lc-pnv-r{margin-top:8px}
.lc-pnv-q{display:flex;align-items:baseline;gap:8px}.lc-pnv-q b{font-size:14px;color:var(--tx)}.lc-pnv-q small{font-size:12px;color:var(--mu)}
.lc-pnv-e{display:flex;flex-direction:column;gap:5px}.lc-pnv-e span{display:flex;align-items:center;gap:9px;font-size:13.5px;color:var(--tx2)}.lc-pnv-e i{flex:none;width:9px;height:9px;border-radius:50%}
.lc-tl-d h4{margin:0 0 8px;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.04em;color:var(--mu)}
.lc-tl-d ul{list-style:none;margin:0;padding:4px 14px;background:#fff;border:1px solid var(--ln);border-radius:14px}
.lc-tl-d li{display:flex;align-items:flex-start;gap:12px;padding:10px 0;border-bottom:1px solid #F3F1ED}
.lc-tl-d li:last-child{border-bottom:0}
.lc-tl-d li>i{flex:none;width:9px;height:9px;border-radius:50%;margin-top:5px}
.lc-tl-d li>span{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px}
.lc-tl-d li b{font-size:14px;font-weight:600;color:var(--tx)}.lc-tl-d li small{font-size:12.5px;color:var(--mu);overflow-wrap:anywhere}
.lc-tl-d time{flex:none;font:500 12px ui-monospace,monospace;color:var(--mu);margin-top:2px}
.lc-sk{height:220px;border-radius:14px;background:linear-gradient(90deg,#F1EFEB,#F7F6F3,#F1EFEB);background-size:200% 100%;animation:lcsk 1.2s infinite}
@keyframes lcsk{to{background-position:-200% 0}}
.lc-toast{position:absolute;left:50%;bottom:20px;transform:translateX(-50%);background:#57534E;color:#fff;border-radius:10px;padding:10px 16px;font-size:14px;font-weight:600;box-shadow:0 8px 24px rgba(87,83,78,.3);white-space:nowrap}
.lc-mov{position:fixed;inset:0;z-index:1210;background:rgba(87,83,78,.35);display:grid;place-items:center;padding:16px}
.lc-modal{position:relative;width:min(440px,100%);max-height:88vh;overflow-y:auto;background:#fff;border-radius:18px;padding:20px;box-shadow:0 20px 50px rgba(87,83,78,.25)}
.lc-modal-h{display:flex;justify-content:space-between;align-items:center;margin-bottom:6px}
.lc-modal-h h3{margin:0;font-size:18px;font-weight:800;color:var(--tx)}.lc-modal .lc-x{position:static}
.lc-btn-dn{color:#B42318;border-color:#F3D3CF}.lc-btn-dn:hover{background:#FEF3F2}
.lc-btn-dnf{background:#B42318;border-color:#B42318;color:#fff}.lc-btn-dnf:disabled{opacity:.45;cursor:not-allowed}
.lc-in{display:flex;gap:6px;margin:10px 0 4px}.lc-in input{flex:1;height:40px;border:1px solid var(--ln2);border-radius:10px;padding:0 12px;font:500 14px Inter,system-ui,sans-serif;color:var(--tx)}
.lc-in input:focus{outline:2px solid var(--am);outline-offset:-1px}.lc-in button{border:1px solid var(--ln2);background:#fff;border-radius:10px;padding:0 12px;font:600 13px Inter,system-ui,sans-serif;color:var(--tx2);cursor:pointer}
.lc-modal-f{display:flex;justify-content:flex-end;gap:8px;margin-top:16px}
.lc-tpls{display:flex;flex-direction:column;gap:8px}
.lc-tpls button{display:flex;flex-direction:column;gap:2px;text-align:left;padding:12px 14px;border-radius:12px;border:1px solid var(--ln2);background:#fff;cursor:pointer;font-family:inherit}
.lc-tpls button:hover{border-color:var(--am);background:#FFFBF2}.lc-tpls button:disabled{opacity:.6;cursor:default}
.lc-tpls b{font-size:14px;color:var(--tx)}.lc-tpls small{font-size:12.5px;color:var(--mu)}
.lc-err{color:#B42318;font-size:13px;margin:10px 0 0}
@media(max-width:1000px){.lc-kpis{grid-template-columns:repeat(3,1fr)}.lc-th,.lc-row{grid-template-columns:minmax(0,2fr) minmax(0,1.4fr) 110px}.lc-th span:nth-child(4),.lc-ult{display:none}}
@media(max-width:640px){
  .lc{padding:0 0 32px}
  .lc-head{align-items:center;gap:10px;margin:2px 0 14px}.lc-head h1{font-size:22px;margin:0}.lc-head p{display:none}
  .lc-head .lc-btn{height:34px;padding:0 11px;font-size:12.5px}
  /* Indicadores: una fila deslizable y compacta en vez de 5 tarjetas grandes. */
  .lc-kpis{display:flex;overflow-x:auto;gap:8px;margin:0 -16px 14px;padding:0 16px 2px;scrollbar-width:none}.lc-kpis::-webkit-scrollbar{display:none}
  .lc-kpi{flex:none;min-width:118px;padding:10px 12px;border-radius:12px}
  .lc-kpi b{font-size:20px}.lc-kpi-l{font-size:12px}.lc-kpi small{font-size:11px;white-space:nowrap}
  .lc-bar{gap:8px}.lc-q{height:40px}.lc-q input{font-size:16px}
  .lc-sel{flex:none;width:44px;height:40px;padding:0;color:transparent;background:#fff url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='18' height='18' viewBox='0 0 24 24' fill='none' stroke='%2357534E' stroke-width='2' stroke-linecap='round'%3E%3Cpath d='M3 6h18M6 12h12M10 18h4'/%3E%3C/svg%3E") center/18px no-repeat;-webkit-appearance:none;appearance:none}
  .lc-sel option{color:#3F3B36}
  .lc-chips{margin:0 -16px;padding:2px 16px 12px}
  .lc-th{display:none}
  .lc-list{border-radius:14px}
  /* Estado arriba a la derecha (dueño, dic 2026); el uso debajo, también a la derecha. */
  .lc-row{grid-template-columns:minmax(0,1fr) auto;grid-template-areas:"who st" "who uso";gap:6px 10px;padding:12px 14px;min-height:0}
  .lc-who{grid-area:who;gap:10px;align-self:center}.lc-st{grid-area:st;align-items:flex-end;text-align:right;gap:2px}.lc-st small{font-size:11px}
  .lc-st .lc-badge{padding:3px 9px;font-size:12px}
  .lc-c-uso{grid-area:uso;width:84px;justify-self:end}
  .lc-who b{font-size:14.5px}.lc-who small{font-size:12px}
  .lc-nmr .lc-mini{opacity:1}
  /* Ficha del cliente: pantalla completa, acciones en una fila deslizable, pestañas fijas arriba. */
  .lc-pn{width:100%}.lc-pn-top{padding:14px 16px 0}
  .lc-x{top:10px;right:10px}
  .lc-pn-id{gap:12px;padding-right:40px}.lc-pn-id h2{font-size:18px}.lc-pn-id p{font-size:12.5px}
  .lc-pn-st{margin-top:10px;font-size:12.5px}
  .lc-acts{flex-wrap:nowrap;overflow-x:auto;margin:12px -16px 2px;padding:0 16px 2px;scrollbar-width:none}.lc-acts::-webkit-scrollbar{display:none}
  .lc-acts>*{flex:none;height:36px}
  .lc-tabs{margin:6px -16px 0;padding:0 8px;overflow-x:auto;scrollbar-width:none}.lc-tabs button{flex:1;white-space:nowrap;padding:11px 8px 10px}
  .lc-pn-body{padding:12px 12px calc(32px + env(safe-area-inset-bottom))}
  .lc-card{padding:14px}
  .lc-nums{grid-template-columns:repeat(2,1fr)}
  .lc-checks,.lc-mods{grid-template-columns:1fr}
  .lc-dsc-f{grid-template-columns:1fr}
  .lc-kv>div{font-size:13.5px}.lc-cp{min-width:0}.lc-cp b{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .lc-total b{font-size:24px}
  .lc-tl-d li{gap:10px}.lc-tl-d time{font-size:11.5px}
  .lc-modal{padding:18px 16px;border-radius:16px}
}
`;
