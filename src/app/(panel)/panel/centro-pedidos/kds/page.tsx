"use client";
import { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import { useSessionContext } from "@/lib/admin/SessionContext";
import { supabase } from "@/lib/supabase";

// Pantalla KDS de cocina — basada en el KDS actual de deliveryhandroll (tema claro,
// pills por tipo, cronómetro coloreado por antigüedad, KPI y agrupar por hora).
// Datos del Centro de pedidos (PosOrder) + Supabase Realtime.

type Stage = "preparing" | "ready" | "out_for_delivery" | "delivered";

interface PosOrder {
  id: string;
  opsStage: Stage;
  posStatus: string;
  saleType: string;
  isDelivery: boolean;
  tableLabel: string | null;
  deliveryFee: number;
  customerName: string;
  items: any;
  vendorName: string | null;
  orderReference: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  opsReadyForDeliveryAt?: string | null;
  opsDispatchedAt?: string | null;
  opsDeliveredAt?: string | null;
  dailyNumber?: number | null;
}

function chileTodayLocal(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}
function addDaysYmd(ymd: string, days: number): string {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
const DIAS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
function weekdayLabel(ymd: string): string {
  const d = new Date(`${ymd}T12:00:00Z`);
  return DIAS[d.getUTCDay()];
}

function isDeliveryOrder(o: PosOrder): boolean {
  return o.isDelivery && (o.deliveryFee ?? 0) > 0;
}
// "T-2"→"Mesa T-2", "10"→"Mesa 10", "Mesa 10"→"Mesa 10".
const mesaLabel = (t: string | null) => (!t ? "Mesa" : /^mesa\b/i.test(t) ? t : `Mesa ${t}`);
const isDineInOrder = (o: PosOrder) => o.saleType === "dine-in" || o.saleType === "dinein" || !!o.tableLabel;

// { cls, text } para la pill de tipo (Delivery / Mesa N / Retiro).
function tipo(o: PosOrder): { cls: string; text: string } {
  if (isDeliveryOrder(o)) return { cls: "t-delivery", text: "Delivery" };
  if (o.tableLabel || o.saleType === "dine-in") return { cls: "t-mesa", text: mesaLabel(o.tableLabel) };
  return { cls: "t-retiro", text: "Retiro" };
}

const BAN = ["delivery", "envío", "envio", "costo", "fee", "cargo", "tarifa", "propina", "tip", "vuelto", "cambio", "descuento", "discount", "cupón", "cupon", "servicio", "service", "impuesto", "tax", "total"];
const nameOf = (it: any): string => String(it?.productName ?? it?.name ?? it?.dishName ?? it?.description ?? it?.title ?? "").trim();
// Nombre de un modificador que puede venir como string suelto (espejo de ecommerce
// guarda `options` como array de strings) o como objeto ({optionName,name,...}).
const modName = (m: any): string =>
  typeof m === "string" ? m.trim() : String(m?.optionName ?? m?.name ?? m?.title ?? m?.label ?? m?.value ?? "").trim();
// Comentario/nota por producto. Las fuentes varían: `note` (espejo de ecommerce),
// `comment` (POS nativo / Toteat), y variantes en español.
const commentOf = (it: any): string => {
  for (const k of ["note", "comment", "notes", "observation", "observations", "comentario", "nota", "specialInstructions", "instructions"]) {
    const v = it?.[k];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return "";
};
function kitchenLines(items: any): { qty: number; name: string; mods: string; comment: string }[] {
  const arr = Array.isArray(items) ? items : [];
  // Extras de Toteat: líneas con isExtra=true que referencian el lineNumber del
  // producto padre (los modificadores NO vienen anidados, vienen como líneas aparte).
  const extrasByRef = new Map<number, string[]>();
  for (const it of arr) {
    if (it && typeof it === "object" && it.isExtra) {
      const ref = Number(it.referenceLine);
      const nm = nameOf(it);
      if (!Number.isNaN(ref) && nm) {
        if (!extrasByRef.has(ref)) extrasByRef.set(ref, []);
        extrasByRef.get(ref)!.push(nm);
      }
    }
  }
  const out: { qty: number; name: string; mods: string; comment: string }[] = [];
  for (const it of arr) {
    if (!it || typeof it !== "object") continue;
    if (it.isExtra) continue; // los extras se adjuntan a su producto padre
    const name = nameOf(it);
    if (!name) continue;
    if (BAN.some((w) => name.toLowerCase().includes(w))) continue;
    const qtyRaw = Number(it.quantity ?? it.qty ?? it.count ?? 1) || 1;
    const qty = qtyRaw <= 0 ? 1 : qtyRaw;
    const mods: string[] = [];
    // Extras de Toteat por referenceLine
    const ln = Number(it.lineNumber);
    if (!Number.isNaN(ln) && extrasByRef.has(ln)) mods.push(...extrasByRef.get(ln)!);
    // Modificadores anidados (pedidos manuales / otras fuentes). Las entradas pueden
    // ser strings (espejo de ecommerce) u objetos.
    for (const k of ["modifiers", "selectedOptions", "extras", "options", "additions"]) {
      if (Array.isArray(it[k])) for (const m of it[k]) {
        const mn = modName(m);
        if (mn) mods.push(mn);
      }
    }
    out.push({ qty, name, mods: mods.length ? ` (${mods.join(", ")})` : "", comment: commentOf(it) });
  }
  // Agrupa productos idénticos (mismo nombre + modificadores + comentario) sumando
  // cantidades: 6 líneas "1 × Jengibre" → "6 × Jengibre". Conserva el orden. El
  // comentario entra en la clave para no fusionar dos iguales con notas distintas.
  const grouped = new Map<string, { qty: number; name: string; mods: string; comment: string }>();
  const order: string[] = [];
  for (const li of out) {
    const key = li.name + "||" + li.mods + "||" + li.comment;
    const g = grouped.get(key);
    if (g) g.qty += li.qty;
    else { grouped.set(key, { ...li }); order.push(key); }
  }
  return order.map((k) => grouped.get(k)!);
}

const SEC = (iso?: string | null) => (iso ? Math.floor(new Date(iso).getTime() / 1000) : 0);
function fmtHMS(sec: number): string {
  if (sec < 0) sec = 0;
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  const p = (n: number) => (n < 10 ? "0" : "") + n;
  return `${p(h)}:${p(m)}:${p(s)}`;
}
function ageClass(sec: number, completed: boolean): string {
  if (completed) {
    if (sec < 600) return "card-age-green";
    if (sec < 1200) return "card-age-yellow";
    if (sec < 2400) return "card-age-red";
    return "card-age-red-strong";
  }
  if (sec < 600) return "card-age-gray";
  if (sec < 1200) return "card-age-yellow";
  if (sec < 2400) return "card-age-red";
  return "card-age-red-strong";
}
// Fija la pantalla del KDS arriba (al completar o regresar un pedido, en vez de
// que la lista salte al reordenarse).
function kdsScrollTop(): void {
  requestAnimationFrame(() => { const el = document.querySelector(".kds-root") as HTMLElement | null; if (el) el.scrollTop = 0; });
}
// Momento en que el pedido dejó preparación (para congelar el tiempo del completado).
function doneSec(o: PosOrder): number {
  return SEC(o.opsReadyForDeliveryAt || o.opsDispatchedAt || o.opsDeliveredAt || o.completedAt || o.updatedAt);
}
// Color (y color de texto) según la antigüedad del pedido — para pintar el overlay.
const AGE_HEX: Record<string, string> = { "card-age-gray": "#64748b", "card-age-yellow": "#f59e0b", "card-age-red": "#f97316", "card-age-red-strong": "#ef4444", "card-age-green": "#22c55e" };
function ageColor(o: PosOrder): { bg: string; fg: string } {
  const completed = o.opsStage !== "preparing";
  const created = SEC(o.createdAt);
  const stop = completed ? doneSec(o) : 0;
  const sec = stop > 0 ? Math.max(0, stop - created) : Math.max(0, Math.floor(Date.now() / 1000) - created);
  // Para el overlay usamos la escala de "buen tiempo" (verde < 10 min) tanto en
  // pendientes como en completados (en las tarjetas, el pendiente fresco es gris).
  const cls = ageClass(sec, true);
  const bg = AGE_HEX[cls] || "#64748b";
  const fg = cls === "card-age-red-strong" || cls === "card-age-gray" ? "#ffffff" : "#0d1526";
  return { bg, fg };
}

function Card({ o, now, canComplete, selected, onReady }: { o: PosOrder; now: number; canComplete: boolean; selected: boolean; onReady: (id: string) => void }) {
  const completed = o.opsStage !== "preparing";
  const created = SEC(o.createdAt);
  const stop = completed ? doneSec(o) : 0;
  const sec = stop > 0 ? Math.max(0, stop - created) : Math.max(0, now - created);
  const cls = ageClass(sec, completed);
  const t = tipo(o);
  const lines = kitchenLines(o.items);
  const doneHM = completed && stop > 0 ? new Date(stop * 1000).toLocaleTimeString("es-CL", { timeZone: "America/Santiago", hour: "2-digit", minute: "2-digit" }) : "";
  const createdHM = new Date(created * 1000).toLocaleTimeString("es-CL", { timeZone: "America/Santiago", hour: "2-digit", minute: "2-digit" });

  return (
    <div id={`kds-card-${o.id}`} className={`kds-card ${cls}${completed ? " is-completed" : ""}${selected ? " is-selected" : ""}`}>
      {/* Cabecera de color (antigüedad): número + tipo */}
      <div className="kds-band">
        {o.dailyNumber != null && <div className="kds-num">{o.dailyNumber}</div>}
        <div className={`kds-type ${t.cls}`}>{t.text}</div>
      </div>
      <div className="kds-body">
        <div className="kds-timer">{fmtHMS(sec)}</div>
        <div className="kds-customer">{isDineInOrder(o) ? mesaLabel(o.tableLabel) : (o.customerName || (o.orderReference ? `#${o.orderReference}` : "—"))}</div>
        <div className="kds-created">🕐 {createdHM}</div>
        {completed && doneHM && <div className="kds-donetime">Completado {doneHM}</div>}
        {lines.length > 0 && (
          <ul className="kds-items">
            {lines.map((li, i) => (
              <li key={i}>
                <strong>{li.qty} × {li.name}</strong>{li.mods}
                {li.comment && <span className="kds-note">📝 {li.comment}</span>}
              </li>
            ))}
          </ul>
        )}
        {!completed && canComplete && (
          <button type="button" className="kds-ready" onClick={() => onReady(o.id)}>✓ Marcar listo</button>
        )}
      </div>
    </div>
  );
}

export default function KdsPage({
  restaurantId: propRestaurantId,
  backHref = "/panel/centro-pedidos",
  embedded = false,
  restaurantName,
  restaurantCommune,
}: { restaurantId?: string; backHref?: string; embedded?: boolean; restaurantName?: string; restaurantCommune?: string } = {}) {
  const session = useSessionContext();
  // En el POS se pasa el restaurantId por prop (no hay sesión de panel ahí).
  const restaurantId = propRestaurantId ?? session?.selectedRestaurantId;
  const [orders, setOrders] = useState<PosOrder[]>([]);
  const [date, setDate] = useState<string>(() => chileTodayLocal());
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  const [groupHour, setGroupHour] = useState(false);
  const [completeMode, setCompleteMode] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [pairCode, setPairCode] = useState<string | null>(null);
  const [pairBusy, setPairBusy] = useState(false);
  const rightRef = useRef<HTMLDivElement>(null);
  // Control por teclado: escribir N° → Enter selecciona → "P" marca Listo.
  const [keyBuf, setKeyBuf] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [picked, setPicked] = useState<{ text: string; sub: string; bg: string; fg: string } | null>(null);
  const bufRef = useRef("");
  const selRef = useRef<string | null>(null);
  const ordersRef = useRef<PosOrder[]>([]);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pickTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const genPair = useCallback(async () => {
    if (!restaurantId) return;
    setMenuOpen(false); setPairBusy(true); setPairCode("…");
    try {
      const r = await fetch("/api/panel/ecommerce/kds-pair", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId }) });
      const d = await r.json();
      setPairCode(r.ok && d.code ? d.code : null);
    } catch { setPairCode(null); }
    setPairBusy(false);
  }, [restaurantId]);

  useEffect(() => {
    if (!menuOpen) return;
    const onDoc = (e: MouseEvent) => { if (rightRef.current && !rightRef.current.contains(e.target as Node)) setMenuOpen(false); };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [menuOpen]);

  useEffect(() => {
    try {
      setGroupHour(localStorage.getItem("kdsGroupHour") === "1");
      setCompleteMode(localStorage.getItem("kdsComplete") === "1");
    } catch { /* noop */ }
  }, []);

  const fetchOrders = useCallback(async () => {
    if (!restaurantId) return;
    try {
      const r = await fetch(`/api/panel/ecommerce/pos-orders?restaurantId=${restaurantId}&scope=kds&from=${date}&to=${date}`);
      const d = await r.json();
      if (r.ok && d.orders) setOrders(d.orders);
    } catch { /* noop */ }
  }, [restaurantId, date]);

  useEffect(() => { fetchOrders(); }, [fetchOrders]);
  useEffect(() => { const t = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000); return () => clearInterval(t); }, []);

  // Marca un pedido como "Listo" desde el KDS (mismo PATCH que el Centro de pedidos).
  // Optimista: lo mueve a Completados al instante; el cambio se refleja en Centro de
  // pedidos por Supabase Realtime.
  const markReady = useCallback(async (id: string) => {
    if (!restaurantId) return;
    // Fija opsReadyForDeliveryAt = ahora en la actualización optimista: sin esto,
    // doneSec() cae a updatedAt (≈ creación) → el tiempo se ve ~0 y la tarjeta
    // parpadea en verde antes de tomar su color real al volver del servidor.
    const nowIso = new Date().toISOString();
    setOrders((prev) => prev.map((x) => (x.id === id ? { ...x, opsStage: "ready" as Stage, opsReadyForDeliveryAt: nowIso } : x)));
    kdsScrollTop();
    try {
      const r = await fetch("/api/panel/ecommerce/pos-orders", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId, id, opsStage: "ready" }) });
      if (!r.ok) { fetchOrders(); return; }
      const d = await r.json().catch(() => ({}));
      const finalStage = d?.order?.opsStage as Stage | undefined;
      if (finalStage) setOrders((prev) => prev.map((x) => (x.id === id ? { ...x, opsStage: finalStage } : x)));
    } catch { fetchOrders(); }
  }, [restaurantId, fetchOrders]);

  // Regresa un pedido a "Pendientes" (cualquier etapa → preparing) desde el KDS.
  const markPreparing = useCallback(async (id: string) => {
    if (!restaurantId) return;
    setOrders((prev) => prev.map((x) => (x.id === id ? { ...x, opsStage: "preparing" as Stage, opsReadyForDeliveryAt: null } : x)));
    kdsScrollTop();
    try {
      const r = await fetch("/api/panel/ecommerce/pos-orders", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId, id, opsStage: "preparing" }) });
      if (!r.ok) { fetchOrders(); return; }
      const d = await r.json().catch(() => ({}));
      const finalStage = d?.order?.opsStage as Stage | undefined;
      if (finalStage) setOrders((prev) => prev.map((x) => (x.id === id ? { ...x, opsStage: finalStage } : x)));
    } catch { fetchOrders(); }
  }, [restaurantId, fetchOrders]);

  useEffect(() => {
    if (!restaurantId) return;
    // (Sin Supabase configurado —solo en desarrollo— queda con el respaldo de polling.)
    const channel = !supabase ? null : supabase
      .channel(`kds-pos-orders-${restaurantId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "PosOrder", filter: `restaurantId=eq.${restaurantId}` }, () => { fetchOrders(); })
      .subscribe();
    const onVis = () => { if (document.visibilityState === "visible") fetchOrders(); };
    document.addEventListener("visibilitychange", onVis);
    // Respaldo de polling: una pantalla de cocina debe mostrar un pedido nuevo rápido.
    // Si Realtime tiene algún hipo, 60s era demasiado → se baja a 8s.
    const backup = setInterval(fetchOrders, 8000);
    return () => { if (channel) supabase.removeChannel(channel); document.removeEventListener("visibilitychange", onVis); clearInterval(backup); };
  }, [restaurantId, fetchOrders]);

  // ── Control por teclado ──────────────────────────────────────────────
  // Flujo: el cocinero escribe el N° del pedido, pulsa Enter (lo selecciona y
  // resalta) y luego la tecla "P" lo marca como Listo. Funciona siempre, sin
  // depender del toggle del botón en pantalla.
  useEffect(() => { ordersRef.current = orders; }, [orders]);
  const setBuf = useCallback((v: string) => { bufRef.current = v; setKeyBuf(v); }, []);
  const select = useCallback((id: string | null) => { selRef.current = id; setSelectedId(id); }, []);
  const showFlash = useCallback((msg: string) => {
    setFlash(msg);
    if (flashTimer.current) clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => setFlash(null), 2000);
  }, []);
  // Overlay a pantalla completa con el número gigante (confirmación coloreada).
  const showPicked = useCallback((p: { text: string; sub: string; bg: string; fg: string }) => {
    setPicked(p);
    if (pickTimer.current) clearTimeout(pickTimer.current);
    pickTimer.current = setTimeout(() => setPicked(null), 1800);
  }, []);
  const hidePicked = useCallback(() => { if (pickTimer.current) clearTimeout(pickTimer.current); setPicked(null); }, []);

  useEffect(() => {
    // Marca el pedido seleccionado como Listo (Completados).
    const doComplete = () => {
      hidePicked();
      const id = selRef.current;
      if (!id) { showFlash("Escribe el N° del pedido y pulsa Enter primero"); return; }
      const o = ordersRef.current.find((x) => x.id === id);
      if (o && o.opsStage === "preparing") { markReady(id); showFlash(`Pedido #${o.dailyNumber ?? ""} marcado Listo ✓`); }
      else { showFlash("Ese pedido ya estaba listo"); }
      select(null);
    };
    // Regresa el pedido seleccionado a Pendientes.
    const doPending = () => {
      hidePicked();
      const id = selRef.current;
      if (!id) { showFlash("Escribe el N° del pedido y pulsa Enter primero"); return; }
      const o = ordersRef.current.find((x) => x.id === id);
      if (o && o.opsStage !== "preparing") { markPreparing(id); showFlash(`Pedido #${o.dailyNumber ?? ""} regresado a Pendientes ↩`); }
      else { showFlash("Ese pedido ya está en Pendientes"); }
      select(null);
    };
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key >= "0" && e.key <= "9") {
        hidePicked();
        setBuf((bufRef.current + e.key).slice(0, 6));
        e.preventDefault();
        return;
      }
      if (e.key === "Backspace") {
        if (bufRef.current) { setBuf(bufRef.current.slice(0, -1)); e.preventDefault(); }
        return;
      }
      if (e.key === "Escape") { setBuf(""); select(null); setFlash(null); hidePicked(); return; }
      if (e.key === "Enter") {
        const raw = bufRef.current;
        e.preventDefault();
        if (raw) {
          const n = parseInt(raw, 10);
          setBuf("");
          const found = ordersRef.current.find((o) => o.dailyNumber === n && o.posStatus !== "canceled");
          if (found) {
            select(found.id);
            const c = ageColor(found);
            showPicked({ text: `#${n}`, sub: found.customerName || "", bg: c.bg, fg: c.fg });
            requestAnimationFrame(() => { document.getElementById(`kds-card-${found.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" }); });
          } else {
            select(null);
            showPicked({ text: `#${n}`, sub: "no está en pantalla", bg: "#0d1526", fg: "#ffffff" });
          }
        } else if (selRef.current) {
          // Enter de nuevo (sin número pendiente) = marcar Listo el seleccionado.
          doComplete();
        }
        return;
      }
      // Completar: C o la tecla "−" (del pad numérico o del teclado principal).
      if (e.key === "c" || e.key === "C" || e.key === "-") { doComplete(); e.preventDefault(); return; }
      // Devolver a Pendientes: P o la tecla "/" (del pad numérico o del teclado principal).
      if (e.key === "p" || e.key === "P" || e.key === "/") { doPending(); e.preventDefault(); return; }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [markReady, markPreparing, setBuf, select, showFlash, showPicked, hidePicked]);

  const active = orders.filter((o) => o.posStatus !== "canceled");
  const pend = active.filter((o) => o.opsStage === "preparing").sort((a, b) => SEC(a.createdAt) - SEC(b.createdAt));
  const comp = active.filter((o) => o.opsStage !== "preparing").sort((a, b) => doneSec(b) - doneSec(a));

  // KPI: completados en buen tiempo (< 10 min).
  const greenCount = comp.filter((o) => Math.max(0, doneSec(o) - SEC(o.createdAt)) < 600).length;

  const today = chileTodayLocal();
  const toggleGroup = () => setGroupHour((g) => { const n = !g; try { localStorage.setItem("kdsGroupHour", n ? "1" : "0"); } catch { /* noop */ } return n; });
  const toggleComplete = () => setCompleteMode((v) => { const n = !v; try { localStorage.setItem("kdsComplete", n ? "1" : "0"); } catch { /* noop */ } return n; });

  // Agrupa completados por bloque horario (hora de completado).
  const compGroups: { hk: string; label: string; rate: string; items: PosOrder[] }[] = [];
  if (groupHour) {
    const by = new Map<string, PosOrder[]>();
    for (const o of comp) {
      const d = new Date(doneSec(o) * 1000);
      const hk = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}`;
      if (!by.has(hk)) by.set(hk, []);
      by.get(hk)!.push(o);
    }
    for (const [hk, items] of by) {
      const hh = hk.slice(-2);
      // Cadencia del bloque: 1 pedido cada (60/N) minutos.
      const cada = Math.round(60 / items.length);
      const rate = items.length >= 1 ? `1 pedido cada ${cada} ${cada === 1 ? "minuto" : "minutos"}` : "";
      compGroups.push({ hk, label: `${hh}:00 – ${hh}:59`, rate, items });
    }
  }

  return (
    <div className={`kds-root${embedded ? " embedded" : ""}`}>
      <style>{KDS_CSS}</style>

      <div className="topbar">
        <div className="topbar-left">
          <Link href={backHref} className="kds-back" aria-label="Volver">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6"/></svg>
          </Link>
          <h1>
            <div className="kds-local-info">
              <span className="kds-local-name">{restaurantName ?? "KDS Cocina"}</span>
              {restaurantCommune && <span className="kds-commune">{restaurantCommune}</span>}
            </div>
          </h1>
          <button type="button" className="nav-toggle" aria-label="Menú" aria-expanded={menuOpen} onClick={(e) => { e.stopPropagation(); setMenuOpen((v) => !v); }}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M3 6h18M3 12h18M3 18h18"/></svg>
          </button>
        </div>
        <div className="right" ref={rightRef}>
          <span className="kpi" title="Completados en menos de 10 minutos">Pedidos preparados en buen tiempo: <b>{greenCount}</b></span>
          <div className={`nav-links${menuOpen ? " open" : ""}`}>
            <button type="button" className={`ghost ${completeMode ? "on on-green" : ""}`} aria-pressed={completeMode} onClick={toggleComplete} title="Activa un botón verde 'Marcar listo' en cada pedido pendiente">{completeMode ? "✓ Botón Listo: ON" : "Botón Listo: OFF"}</button>
            <button type="button" className={`ghost ${groupHour ? "on" : ""}`} aria-pressed={groupHour} onClick={toggleGroup}>🕐 Completados por hora</button>
            <button type="button" className="ghost" onClick={genPair}>📺 Vincular tablet</button>
            <button type="button" className="ghost" onClick={() => { fetchOrders(); setMenuOpen(false); }}>🔄 Refrescar</button>
          </div>
        </div>
      </div>

      <div className="toolbar">
        <button type="button" className="nav-day" onClick={() => setDate((d) => addDaysYmd(d, -1))} aria-label="Día anterior">‹</button>
        <span className="day">{date.split("-").reverse().join("-")}</span>
        <button type="button" className="nav-day" onClick={() => setDate((d) => addDaysYmd(d, 1))} disabled={date >= today} aria-label="Día siguiente">›</button>
        {date !== today && <button type="button" className="hoy" onClick={() => setDate(today)}>Hoy</button>}
        <span className="khelp">⌨️ N° + <b>Enter</b> · Listo: <b>C Enter −</b> · Pendientes: <b>P /</b></span>
        <span className="meta">{weekdayLabel(date)}</span>
      </div>

      <div className="wrap">
        <section className="section pending">
          <h2 className="section-title">📌 Pendientes <span className="count">{pend.length}</span></h2>
          {pend.length === 0 ? (
            <div className="empty">No hay pedidos en preparación.</div>
          ) : (
            <div className="kds-grid">{pend.map((o) => <Card key={o.id} o={o} now={now} canComplete={completeMode} selected={o.id === selectedId} onReady={markReady} />)}</div>
          )}
        </section>

        <div className="hard-sep" />

        <section className="section completed-block">
          <h2 className="section-title">✅ Completados <span className="count">{comp.length}</span></h2>
          {comp.length === 0 ? (
            <div className="empty">No hay pedidos completados.</div>
          ) : groupHour ? (
            <div className="kds-grid">
              {compGroups.map((g) => (
                <div key={g.hk} style={{ display: "contents" }}>
                  <div className="hour-group"><span>{g.label}</span><span className="hg-count">{g.items.length}</span><span className="hg-line" /><span className="hg-rate">{g.rate}</span></div>
                  {g.items.map((o) => <Card key={o.id} o={o} now={now} canComplete={completeMode} selected={o.id === selectedId} onReady={markReady} />)}
                </div>
              ))}
            </div>
          ) : (
            <div className="kds-grid">{comp.map((o) => <Card key={o.id} o={o} now={now} canComplete={completeMode} selected={o.id === selectedId} onReady={markReady} />)}</div>
          )}
        </section>
      </div>

      {(keyBuf || picked) && (
        <div className="kds-numpad" style={picked ? { background: picked.bg, color: picked.fg } : undefined}>
          <div className="np-num">{picked ? picked.text.replace(/^#/, "") : keyBuf}</div>
          {picked
            ? (picked.sub ? <div className="np-sub">{picked.sub}</div> : null)
            : <div className="np-hint">Pulsa Enter para seleccionar</div>}
        </div>
      )}

      {flash && !picked && !keyBuf && (
        <div className="kds-keyhint"><span>{flash}</span></div>
      )}

      {pairCode !== null && (
        <div onClick={() => setPairCode(null)} style={{ position: "fixed", inset: 0, zIndex: 60, background: "rgba(0,0,0,0.55)", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
          <div onClick={(e) => e.stopPropagation()} style={{ background: "#fff", color: "#000", borderRadius: 16, padding: "26px 24px", maxWidth: 400, width: "100%", textAlign: "center", boxShadow: "0 20px 60px rgba(0,0,0,0.35)" }}>
            <div style={{ fontSize: "1.1rem", fontWeight: 800, marginBottom: 6 }}>📺 Vincular una tablet</div>
            <p style={{ fontSize: "0.88rem", color: "#334155", margin: "0 0 14px", lineHeight: 1.5 }}>
              En la tablet/TV de cocina <b>escanea este QR</b>, o abre <b>quierocomer.com/kds</b> y escribe el código. Válido 15 min.
            </p>
            {!pairBusy && pairCode && (
              <div style={{ display: "inline-block", padding: 12, background: "#fff", border: "2px solid #8a97ad", borderRadius: 12, marginBottom: 14 }}>
                <QRCodeSVG value={`${typeof window !== "undefined" ? window.location.origin : "https://quierocomer.com"}/kds?c=${pairCode}`} size={168} level="M" />
              </div>
            )}
            <div style={{ fontSize: "0.72rem", color: "#64748b", margin: "0 0 6px", letterSpacing: "0.04em" }}>O ESCRIBE EL CÓDIGO</div>
            <div style={{ fontSize: "1.9rem", fontWeight: 900, letterSpacing: "6px", fontFamily: "monospace", background: "#f1f5f9", border: "2px solid #8a97ad", borderRadius: 12, padding: "12px 10px", userSelect: "all" }}>
              {pairBusy ? "…" : pairCode}
            </div>
            <p style={{ fontSize: "0.78rem", color: "#64748b", margin: "12px 0 16px", lineHeight: 1.5 }}>
              Solo se vincula una vez. La versión liviana sirve para pantallas antiguas (Android 4/5). Si la tablet no puede escanear, usa el código.
            </p>
            <div style={{ display: "flex", gap: 8 }}>
              <button onClick={genPair} disabled={pairBusy} style={{ flex: 1, padding: "11px", borderRadius: 10, border: "1px solid #8a97ad", background: "#eceff5", color: "#000", fontWeight: 700, cursor: "pointer" }}>Generar otro</button>
              <button onClick={() => setPairCode(null)} style={{ flex: 1, padding: "11px", borderRadius: 10, border: "none", background: "#16a34a", color: "#fff", fontWeight: 800, cursor: "pointer" }}>Listo</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const KDS_CSS = `
  @media (min-width:768px){ .owl-sidebar{ display:none !important } .owl-main{ margin-left:0 !important } }
  .owl-main{ padding:0 !important; zoom:1 !important; }
  .kds-root.embedded{ position:relative; inset:auto; z-index:auto; height:auto; min-height:0; }
  .kds-root{
    position:fixed; inset:0; z-index:40; overflow-y:auto;
    background:#fff; color:#0d1526;
    font-family:'Inter',system-ui,-apple-system,Segoe UI,Roboto,Arial; -webkit-font-smoothing:antialiased;
    --bg-soft:#eceff5; --line:#8a97ad; --text:#000000; --muted:#1b2534;
    --del-bg:#bfdbfe; --del-fg:#0b2a6b; --mesa-bg:#ddd6fe; --mesa-fg:#4c1d95; --ret-bg:#a7f3d0; --ret-fg:#064e3b;
    --accent-pend:#d97706; --accent-comp:#059669;
  }
  .kds-root .topbar{ display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;
    padding:12px 16px; background:rgba(255,255,255,.92); backdrop-filter:blur(8px); border-bottom:1px solid var(--line); position:sticky; top:0; z-index:20; }
  .kds-root .topbar .topbar-left{ display:flex; align-items:center; gap:8px; }
  .kds-root .topbar .kds-back{ display:inline-flex; align-items:center; justify-content:center; width:36px; height:36px; border-radius:10px; border:1px solid var(--line); background:var(--bg-soft); color:var(--text); text-decoration:none; flex-shrink:0; }
  .kds-root .topbar .kds-back:hover{ background:#e2e8f2; }
  .kds-root .topbar h1{ margin:0; font-size:17px; font-weight:700; letter-spacing:.02em; display:flex; align-items:center; gap:9px; }
  .kds-root .topbar h1::before{ content:""; width:24px; height:24px; background:url('/logo.png') center/contain no-repeat; display:inline-block; flex-shrink:0; }
  .kds-root .topbar .kds-local-info{ display:flex; flex-direction:column; gap:1px; }
  .kds-root .topbar .kds-local-name{ font-size:16px; font-weight:700; line-height:1.2; }
  .kds-root .topbar .kds-commune{ font-size:11px; font-weight:500; color:var(--muted); line-height:1.2; letter-spacing:.01em; }
  .kds-root .topbar .nav-toggle{ display:none; width:40px; height:38px; padding:0; border-radius:10px; cursor:pointer; background:var(--bg-soft); color:var(--text); border:1px solid var(--line); font-size:20px; line-height:1; align-items:center; justify-content:center; font-family:inherit; }
  .kds-root .topbar .nav-toggle:hover{ background:#e2e8f2; }
  .kds-root .topbar .right{ display:flex; gap:8px; flex-wrap:wrap; justify-content:flex-end; align-items:center; position:relative; }
  .kds-root .topbar .right .nav-links{ display:flex; flex-direction:row; flex-wrap:wrap; gap:8px; align-items:center; justify-content:flex-end; }
  .kds-root .topbar .right .ghost{ text-decoration:none; color:var(--text); background:var(--bg-soft); padding:8px 14px; border-radius:10px; border:1px solid var(--line); font-weight:600; font-size:13px; cursor:pointer; font-family:inherit; }
  .kds-root .topbar .right .ghost:hover{ background:#e2e8f2; }
  .kds-root .topbar .right .ghost.on{ background:#2563eb; color:#fff; border-color:#2563eb; }
  .kds-root .topbar .right .ghost.on-green{ background:#16a34a; color:#fff; border-color:#16a34a; }
  .kds-root .kds-ready{ margin-top:4px; width:100%; padding:10px; border:none; border-radius:10px; background:#16a34a; color:#fff; font-weight:800; font-size:14px; cursor:pointer; font-family:inherit; display:inline-flex; align-items:center; justify-content:center; gap:6px; }
  .kds-root .kds-ready:hover{ background:#15803d; }
  .kds-root .kds-ready:active{ transform:translateY(1px); }
  .kds-root .topbar .right .kpi{ display:inline-flex; align-items:center; gap:6px; padding:8px 14px; border-radius:10px; background:rgba(5,150,105,.16); border:1px solid rgba(5,150,105,.55); color:#064e3b; font-weight:700; font-size:13px; white-space:nowrap; }
  .kds-root .topbar .right .kpi b{ font-weight:800; font-size:15px; font-variant-numeric:tabular-nums; }

  .kds-root .toolbar{ display:flex; gap:10px; align-items:center; flex-wrap:wrap; padding:10px 16px; background:var(--bg-soft); border-bottom:1px solid var(--line); color:var(--muted); position:sticky; top:53px; z-index:19; }
  .kds-root .toolbar .nav-day{ background:#fff; color:var(--text); border:1px solid var(--line); font-size:18px; font-weight:700; line-height:1; width:36px; height:36px; border-radius:9px; cursor:pointer; display:inline-flex; align-items:center; justify-content:center; }
  .kds-root .toolbar .nav-day:disabled{ opacity:.4; cursor:default; }
  .kds-root .toolbar .day{ font-size:14px; font-weight:800; color:var(--text); min-width:92px; text-align:center; font-variant-numeric:tabular-nums; }
  .kds-root .toolbar .hoy{ padding:8px 14px; border-radius:9px; border:1px solid #2563eb; background:#2563eb; color:#fff; font-weight:600; cursor:pointer; font-size:13px; }
  .kds-root .toolbar .meta{ margin-left:auto; opacity:.9; font-size:18px; font-weight:700; color:var(--text); }

  .kds-root .wrap{ padding:16px; display:flex; flex-direction:column; gap:20px; }
  .kds-root .section-title{ margin:0 0 14px; font-weight:600; color:var(--text); display:flex; align-items:center; gap:10px; font-size:14px; text-transform:uppercase; letter-spacing:.08em; }
  .kds-root .section-title::before{ content:""; width:10px; height:10px; border-radius:50%; }
  .kds-root .section.pending .section-title::before{ background:var(--accent-pend); box-shadow:0 0 10px var(--accent-pend); }
  .kds-root .section.completed-block .section-title::before{ background:var(--accent-comp); box-shadow:0 0 10px var(--accent-comp); }
  .kds-root .section-title .count{ font-variant-numeric:tabular-nums; background:var(--bg-soft); border:1px solid var(--line); color:var(--text); padding:2px 10px; border-radius:999px; font-weight:700; font-size:12px; }
  .kds-root .hard-sep{ height:1px; background:linear-gradient(90deg,transparent,var(--line) 15%,var(--line) 85%,transparent); margin:4px 0; }
  .kds-root .section.completed-block{ opacity:.96; }
  .kds-root .empty{ color:var(--muted); font-size:13px; padding:8px 2px; }

  .kds-root .kds-grid{ display:grid; gap:14px; grid-template-columns:repeat(auto-fill, minmax(300px, 1fr)); align-items:start; }
  @media screen and (max-aspect-ratio: 1/1){ .kds-root .kds-grid{ grid-template-columns:repeat(4, 1fr); gap:10px; } }
  @media (max-width:1100px){ .kds-root .kds-grid{ grid-template-columns:repeat(3, 1fr); gap:12px; } }
  @media (max-width:700px){ .kds-root .kds-grid{ grid-template-columns:repeat(2, 1fr); gap:10px; } }
  @media (max-width:480px){ .kds-root .kds-grid{ grid-template-columns:1fr; } }

  .kds-root .hour-group{ grid-column:1 / -1; display:flex; align-items:center; gap:10px; margin:6px 0 2px; padding:6px 2px; font-size:13px; font-weight:700; color:var(--text); text-transform:uppercase; letter-spacing:.04em; }
  .kds-root .hour-group::before{ content:""; width:9px; height:9px; border-radius:50%; background:var(--accent-comp); }
  .kds-root .hour-group .hg-line{ flex:1 1 auto; height:1px; background:var(--line); }
  .kds-root .hour-group .hg-count{ font-variant-numeric:tabular-nums; font-weight:700; font-size:12px; background:var(--bg-soft); border:1px solid var(--line); color:var(--muted); padding:1px 9px; border-radius:999px; }
  .kds-root .hour-group .hg-rate{ flex:0 0 auto; text-transform:none; letter-spacing:0; font-size:12px; font-weight:600; color:var(--muted); font-variant-numeric:tabular-nums; }

  .kds-root .kds-card{ --age:#64748b; --age-soft:rgba(100,116,139,.14); position:relative; overflow:hidden; background:#fff; border:1px solid var(--line); border-left:7px solid var(--age); border-radius:16px; box-shadow:0 2px 10px rgba(13,21,38,.14); display:flex; flex-direction:column; }
  .kds-root .kds-band{ display:flex; align-items:center; justify-content:space-between; gap:8px; background:var(--age); padding:9px 12px; min-height:52px; }
  .kds-root .kds-body{ padding:14px 16px; display:flex; flex-direction:column; gap:8px; }
  .kds-root .card-age-gray{ --age:#64748b; --age-soft:rgba(100,116,139,.12); }
  .kds-root .card-age-yellow{ --age:#f59e0b; --age-soft:rgba(245,158,11,.16); }
  .kds-root .card-age-red{ --age:#f97316; --age-soft:rgba(249,115,22,.18); }
  .kds-root .card-age-red-strong{ --age:#ef4444; --age-soft:rgba(239,68,68,.22); }
  .kds-root .card-age-green{ --age:#22c55e; --age-soft:rgba(34,197,94,.14); }
  .kds-root .kds-card.card-age-red-strong:not(.is-completed) .kds-band{ animation:kdsPulse 1.3s ease-in-out infinite; }
  @keyframes kdsPulse{ 0%,100%{opacity:1} 50%{opacity:.45} }

  .kds-root .kds-type{ display:inline-flex; align-items:center; gap:7px; font-size:18px; font-weight:900; -webkit-text-stroke:0.7px #fff; text-transform:uppercase; letter-spacing:.04em; white-space:nowrap; color:#fff; text-shadow:0 1px 2px rgba(0,0,0,.3); }
  .kds-root .kds-type::before{ content:""; width:20px; height:20px; flex:0 0 auto; background:currentColor; -webkit-mask:center/contain no-repeat var(--ic); mask:center/contain no-repeat var(--ic); }
  .kds-root .kds-type.t-delivery{ --ic:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23000' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Ccircle cx='6' cy='17' r='2.5'/%3E%3Ccircle cx='17' cy='17' r='2.5'/%3E%3Cpath d='M8.5 17H14l2-7h3'/%3E%3Cpath d='M14 10l-1.5-4H9'/%3E%3C/svg%3E"); }
  .kds-root .kds-type.t-mesa{ --ic:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23000' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M7 2v20'/%3E%3Cpath d='M5 2v6a2 2 0 0 0 4 0V2'/%3E%3Cpath d='M17 2c-1.5 0-3 1.5-3 5s1.5 4 3 4v11'/%3E%3C/svg%3E"); }
  .kds-root .kds-type.t-retiro{ --ic:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23000' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M6 7h12l-1 13H7L6 7Z'/%3E%3Cpath d='M9 7a3 3 0 0 1 6 0'/%3E%3C/svg%3E"); }
  .kds-root .kds-timer{ align-self:center; font-size:33px; font-weight:900; -webkit-text-stroke:0.8px #000; font-variant-numeric:tabular-nums; letter-spacing:.02em; background:var(--bg-soft); color:#000; border-radius:12px; padding:7px 22px; box-shadow:inset 0 0 0 1px rgba(13,21,38,.06); margin-bottom:2px; }

  .kds-root .kds-customer{ font-size:23px; font-weight:900; -webkit-text-stroke:0.6px var(--text); line-height:1.15; margin:0; color:var(--text); word-break:break-word; }
  .kds-root .kds-created{ font-size:13px; font-weight:600; color:var(--muted); font-variant-numeric:tabular-nums; display:flex; align-items:center; gap:5px; }
  .kds-root .kds-donetime{ font-size:12px; font-weight:600; color:var(--muted); font-variant-numeric:tabular-nums; margin-top:-2px; }

  .kds-root .kds-items{ margin:4px 0 0; padding:10px 0 0; list-style:none; border-top:1px dashed var(--line); display:flex; flex-direction:column; gap:5px; }
  .kds-root .kds-items li{ position:relative; padding-left:20px; color:#000; line-height:1.3; font-size:14px; font-weight:600; word-break:break-word; }
  .kds-root .kds-items li::before{ content:""; position:absolute; left:2px; top:.42em; width:7px; height:7px; border-radius:2px; background:var(--age); box-shadow:0 0 0 2px var(--age-soft); }
  .kds-root .kds-items li strong{ font-weight:800; color:var(--text); }
  .kds-root .kds-items li .kds-note{ display:block; margin-top:3px; font-size:13px; font-weight:800; color:#9a3412; background:#fff7ed; border-left:3px solid #f97316; border-radius:6px; padding:3px 8px; line-height:1.3; word-break:break-word; }

  .kds-root .kds-card.is-completed .kds-body{ background:var(--bg-soft); }
  .kds-root .kds-card.is-completed .kds-band{ animation:none; }

  /* N° de pedido corto (reinicia cada día) — caja negra tipo deliveryhandroll */
  .kds-root .kds-num{ display:inline-flex; align-items:center; justify-content:center; min-width:42px; height:42px; padding:0 9px; font-size:24px; font-weight:900; -webkit-text-stroke:0.7px #fff; font-variant-numeric:tabular-nums; background:#0d1526; color:#fff; border-radius:11px; }
  /* Pedido seleccionado por teclado */
  .kds-root .kds-card.is-selected{ outline:4px solid #2563eb; outline-offset:2px; box-shadow:0 0 0 4px rgba(37,99,235,.28), 0 6px 18px rgba(13,21,38,.22); }
  .kds-root .kds-card.is-selected .kds-num{ background:#2563eb; }
  /* Ayuda en la barra de herramientas */
  .kds-root .toolbar .khelp{ font-size:12px; font-weight:600; color:var(--muted); background:#fff; border:1px solid var(--line); border-radius:8px; padding:5px 10px; }
  .kds-root .toolbar .khelp b{ font-weight:800; color:var(--text); }
  @media (max-width:700px){ .kds-root .toolbar .khelp{ display:none; } }
  /* Indicador flotante del teclado (N° escribiéndose / confirmaciones) */
  .kds-root .kds-keyhint{ position:fixed; left:50%; bottom:24px; transform:translateX(-50%); z-index:70; background:#0d1526; color:#fff; font-size:18px; font-weight:800; padding:12px 22px; border-radius:14px; box-shadow:0 12px 34px rgba(0,0,0,.4); max-width:92vw; text-align:center; }
  .kds-root .kds-keyhint .kb{ font-variant-numeric:tabular-nums; letter-spacing:.04em; }
  .kds-root .kds-keyhint .kb b{ font-size:24px; font-weight:900; }
  .kds-root .kds-keyhint .kb i{ font-style:normal; animation:kdsCaret 1s step-end infinite; margin-left:1px; }
  @keyframes kdsCaret{ 0%,100%{opacity:1} 50%{opacity:0} }

  /* Overlay a pantalla completa mientras se escribe / al seleccionar por teclado */
  .kds-root .kds-numpad{ position:fixed; inset:0; z-index:100; background:#fff; color:#0d1526; display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center; padding:24px; transition:background-color .2s ease, color .2s ease; }
  .kds-root .kds-numpad .np-num{ font-size:clamp(130px, 40vmin, 560px); font-weight:900; line-height:.92; letter-spacing:.01em; font-variant-numeric:tabular-nums; }
  .kds-root .kds-numpad .np-sub{ font-size:clamp(22px, 6vmin, 76px); font-weight:800; margin-top:2.2vh; max-width:92vw; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  .kds-root .kds-numpad .np-hint{ position:absolute; bottom:5vh; font-size:clamp(14px, 3vmin, 30px); font-weight:700; opacity:.5; letter-spacing:.02em; }

  @media (max-width:820px){
    .kds-root .topbar .nav-toggle{ display:inline-flex; }
    .kds-root .topbar .right .nav-links{ display:none; position:absolute; top:calc(100% + 8px); right:0; z-index:30; flex-direction:column; align-items:stretch; gap:6px; background:#fff; border:1px solid var(--line); border-radius:12px; padding:8px; min-width:220px; box-shadow:0 12px 30px rgba(13,21,38,.16); }
    .kds-root .topbar .right .nav-links.open{ display:flex; }
    .kds-root .topbar .right .nav-links .ghost{ width:100%; text-align:left; justify-content:flex-start; }
    .kds-root .topbar .right .kpi{ padding:7px 11px; font-size:12px; }
  }
  @media (max-width:480px){ .kds-root .topbar .right .kpi{ flex:1 1 auto; justify-content:center; font-size:11px; padding:6px 9px; } }
  @media (max-width:480px){ .kds-root .kds-customer{ font-size:20px; } .kds-root .kds-timer{ font-size:26px; padding:6px 18px; } .kds-root .kds-num{ min-width:38px; height:38px; font-size:21px; } }
`;
