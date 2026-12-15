"use client";
// Historial de pedidos de la tienda online (pestaña ?ver=historial), con el estilo del
// historial del POS: filtros en una línea, total y cantidad del rango, tarjetas por día y
// anulados bien distintos. Usa los mismos pedidos que ya carga la página (sin APIs nuevas).
// Filtros en la URL: desde, hasta, estado, tipo, pago, q.
import { useEffect, useRef, useState } from "react";
import { Calendar, ChevronDown, MapPin, Search, Store, X, Printer } from "lucide-react";
import { Empty, fmt } from "@/components/v2/ui";
import { type Order, STATUS_LABEL, STATUS_COLOR, PAY_LABEL, isAttempt, isManual, payInfo, num, hora, ymdChile } from "./comun";

const addDays = (ymd: string, n: number) => { const d = new Date(`${ymd}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const startOfWeek = (ymd: string) => { const d = new Date(`${ymd}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); };
function presets(today: string) {
  const sem = startOfWeek(today);
  return [
    { id: "hoy", label: "Hoy", from: today, to: today },
    { id: "ayer", label: "Ayer", from: addDays(today, -1), to: addDays(today, -1) },
    { id: "semana", label: "Esta semana", from: sem, to: today },
    { id: "sem_past", label: "Semana pasada", from: startOfWeek(addDays(sem, -1)), to: addDays(sem, -1) },
    { id: "mes", label: "Este mes", from: `${today.slice(0, 7)}-01`, to: today },
  ];
}
const fmtDay = (ymd: string, today: string) => new Intl.DateTimeFormat("es-CL", { day: "numeric", month: "short", ...(ymd.slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" as const }), timeZone: "UTC" }).format(new Date(`${ymd}T12:00:00Z`)).replace(".", "");
const dayTitle = (ymd: string, today: string) => {
  if (ymd === today) return "Hoy";
  if (ymd === addDays(today, -1)) return "Ayer";
  const t = new Intl.DateTimeFormat("es-CL", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${ymd}T12:00:00Z`));
  return t.charAt(0).toUpperCase() + t.slice(1);
};

const ESTADOS = [{ id: "entregados", label: "Entregados" }, { id: "anulados", label: "Anulados" }, { id: "encurso", label: "En curso" }, { id: "intentos", label: "Intentos de pago" }];
const TIPOS = [{ id: "retiro", label: "Retiro" }, { id: "delivery", label: "Delivery" }];
const PAGOS = [{ id: "pagados", label: "Pagados" }, { id: "porpagar", label: "Por pagar" }, { id: "fallidos", label: "Pago fallido" }];

function estadoDe(o: Order): string {
  if (o.status === "CANCELLED") return "anulados";
  if (isAttempt(o)) return "intentos";
  if (o.status === "DONE") return "entregados";
  return "encurso";
}
function pagoDe(o: Order): string {
  if (o.paymentStatus === "paid") return "pagados";
  if (o.paymentStatus === "failed") return "fallidos";
  return "porpagar";
}

function Dropdown({ label, value, options, allLabel, onChange, icon }: { label: string; value: string; options: { id: string; label: string }[]; allLabel: string; onChange: (v: string) => void; icon?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", h); return () => document.removeEventListener("mousedown", h);
  }, [open]);
  const cur = options.find((o) => o.id === value);
  return (
    <div ref={ref} className="pd-dd">
      <button className={`pd-chip${cur ? " on" : ""}`} onClick={() => setOpen((v) => !v)} aria-haspopup="menu" aria-expanded={open}>{icon}{cur ? cur.label : label}<ChevronDown /></button>
      {open && (
        <div className="pd-dd-m" role="menu">
          {[{ id: "", label: allLabel }, ...options].map((o) => <button key={o.id || "all"} role="menuitem" className={o.id === value ? "on" : ""} onClick={() => { onChange(o.id); setOpen(false); }}>{o.label}</button>)}
        </div>
      )}
    </div>
  );
}

export default function Historial({ orders, loading, hideManual, sp, ir, onOpen, onPrint, extra }: {
  orders: Order[]; loading: boolean; hideManual: boolean;
  sp: URLSearchParams; ir: (p: Record<string, string | null>, push?: boolean) => void;
  onOpen: (id: string) => void; onPrint: (o: Order) => void; extra?: React.ReactNode;
}) {
  const today = ymdChile(new Date());
  const from = sp.get("desde") || today;
  const to = sp.get("hasta") || from;
  const estado = sp.get("estado") || "";
  const tipo = sp.get("tipo") || "";
  const pago = sp.get("pago") || "";
  const [query, setQuery] = useState(sp.get("q") || "");
  // La búsqueda se escribe en la URL sin ensuciar el historial del navegador.
  useEffect(() => { const t = setTimeout(() => ir({ q: query.trim() || null }, false), 300); return () => clearTimeout(t); }, [query, ir]);
  const set = (p: Record<string, string | null>) => ir(p, false);
  const pre = presets(today);
  const activePre = pre.find((p) => p.from === from && p.to === to);
  const [preOpen, setPreOpen] = useState(false);
  const preRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!preOpen) return;
    const h = (e: MouseEvent) => { if (preRef.current && !preRef.current.contains(e.target as Node)) setPreOpen(false); };
    document.addEventListener("mousedown", h); return () => document.removeEventListener("mousedown", h);
  }, [preOpen]);

  const q = query.trim().toLowerCase();
  const qDigits = q.replace(/\D/g, "");
  const filtered = orders.filter((o) => {
    if (hideManual && isManual(o)) return false;
    const d = ymdChile(o.createdAt);
    if (d < from || d > to) return false;
    if (estado && estadoDe(o) !== estado) return false;
    if (tipo && (o.orderType === "DELIVERY" ? "delivery" : "retiro") !== tipo) return false;
    if (pago && pagoDe(o) !== pago) return false;
    if (q) {
      const hay = [o.customerName, o.customerEmail, o.deliveryAddress, o.orderNumber != null ? `#${o.orderNumber} ${o.orderNumber}` : ""].filter(Boolean).join(" ").toLowerCase();
      const phone = (o.customerPhone || "").replace(/\D/g, "");
      if (!hay.includes(q) && !(qDigits.length >= 3 && phone.includes(qDigits))) return false;
    }
    return true;
  });

  // Venta del rango: sin anulados ni intentos de pago no completados.
  const vale = (o: Order) => o.status !== "CANCELLED" && !isAttempt(o);
  const total = filtered.reduce((s, o) => s + (vale(o) ? o.total : 0), 0);
  const nValidos = filtered.filter(vale).length;
  const nAnul = filtered.filter((o) => o.status === "CANCELLED").length;
  const porDiaMap = new Map<string, Order[]>();
  for (const o of filtered) { const k = ymdChile(o.createdAt); (porDiaMap.get(k) ?? porDiaMap.set(k, []).get(k)!).push(o); }
  const porDia = [...porDiaMap.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1));
  const hayFiltro = !!(estado || tipo || pago || q);
  const limpiar = () => { setQuery(""); set({ estado: null, tipo: null, pago: null, q: null }); };

  return (
    <div>
      <div className="pd-fil">
        <div className="pd-search">
          <Search />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Cliente, teléfono o número…" inputMode="search" aria-label="Buscar pedido" />
          {query && <button onClick={() => setQuery("")} aria-label="Limpiar búsqueda"><X /></button>}
        </div>
        <div className="pd-dates">
          <label className="pd-date"><Calendar /><span>{fmtDay(from, today)}</span><input type="date" value={from} max={to} onChange={(e) => { const v = e.target.value || today; set({ desde: v, hasta: v > to ? v : to }); }} aria-label="Desde" /></label>
          <span style={{ color: "var(--mute)" }}>→</span>
          <label className="pd-date"><Calendar /><span>{fmtDay(to, today)}</span><input type="date" value={to} min={from} onChange={(e) => { const v = e.target.value || today; set({ hasta: v, desde: v < from ? v : from }); }} aria-label="Hasta" /></label>
        </div>
        <div ref={preRef} className="pd-dd">
          <button className="pd-chip on" onClick={() => setPreOpen((v) => !v)} aria-haspopup="menu">{activePre?.label ?? "Rango"}<ChevronDown /></button>
          {preOpen && <div className="pd-dd-m" role="menu">{pre.map((p) => <button key={p.id} role="menuitem" className={activePre?.id === p.id ? "on" : ""} onClick={() => { set({ desde: p.from === today && p.to === today ? null : p.from, hasta: p.to }); setPreOpen(false); }}>{p.label}</button>)}</div>}
        </div>
        <Dropdown label="Estado" allLabel="Todo estado" value={estado} options={ESTADOS} onChange={(v) => set({ estado: v || null })} />
        <Dropdown label="Tipo" allLabel="Retiro y delivery" value={tipo} options={TIPOS} onChange={(v) => set({ tipo: v || null })} />
        <Dropdown label="Pago" allLabel="Todo pago" value={pago} options={PAGOS} onChange={(v) => set({ pago: v || null })} />
      </div>

      <div className="pd-sum">
        <b>{fmt(total)}</b>
        <span>{nValidos} pedido{nValidos !== 1 ? "s" : ""}{nAnul > 0 ? ` · ${nAnul} anulado${nAnul !== 1 ? "s" : ""}` : ""}</span>
        <span className="clr" style={{ display: "inline-flex", alignItems: "center", gap: 12 }}>
          {hayFiltro && <button className="q-btn q-link" onClick={limpiar}>Limpiar filtros</button>}
          {extra}
        </span>
      </div>

      {loading && orders.length === 0 ? null : filtered.length === 0 ? (
        <Empty title={q ? `Ningún pedido coincide con «${query.trim()}»` : "Sin pedidos en este rango"} text={activePre?.id === "hoy" ? "Prueba con «Esta semana» o «Este mes»." : undefined} />
      ) : porDia.map(([dia, lista]) => {
        const tDia = lista.reduce((s, o) => s + (vale(o) ? o.total : 0), 0);
        return (
          <section key={dia} className="pd-day">
            <div className="pd-day-h"><b>{dayTitle(dia, today)}</b><span>{lista.length} · {fmt(tDia)}</span></div>
            <div className="pd-hrows">
              {lista.map((o) => <HistRow key={o.id} o={o} onOpen={() => onOpen(o.id)} onPrint={() => onPrint(o)} />)}
            </div>
          </section>
        );
      })}
      <p className="q-note" style={{ marginTop: 8 }}>Se muestran los últimos 500 pedidos de la tienda.</p>
    </div>
  );
}

/** Fila compacta del historial: en computador todo en una línea; en celular se acomoda en dos. */
function HistRow({ o, onOpen, onPrint }: { o: Order; onOpen: () => void; onPrint: () => void }) {
  const anul = o.status === "CANCELLED";
  const intento = !anul && isAttempt(o);
  const pay = payInfo(o);
  const items = Array.isArray(o.items) ? o.items : [];
  const resumen = items.map((it) => `${it.quantity}× ${it.dishName || it.name || ""}`).join(" · ");
  const deliv = o.orderType === "DELIVERY";
  // Un intento de pago online nunca se concretó: no mostrar "Nuevo" (parece pedido vivo).
  // Tampoco "Sin pagar", que se confunde con un postpago legítimo (efectivo/transferencia):
  // decimos "No procesado" para dejar claro que el pago online falló/no se completó. En gris.
  const color = intento ? "#78716C" : STATUS_COLOR[o.status];
  const stLabel = intento ? "No procesado" : STATUS_LABEL[o.status];
  return (
    <div className={`pd-hr${anul ? " anul" : ""}${intento ? " intento" : ""}`} role="button" tabIndex={0} style={{ ["--hr-c" as string]: color } as React.CSSProperties} onClick={onOpen} onKeyDown={(e) => { if (e.key === "Enter" && e.target === e.currentTarget) onOpen(); }}>
      <i className="bar" style={{ background: color }} />
      <b className="n">{num(o)}</b>
      <div className="who">
        <div className="c"><b>{o.customerName || "Cliente"}</b>{intento && <span className="pd-tag dn">Intento de pago</span>}</div>
        <small>{hora(o.createdAt)}{resumen ? ` · ${resumen}` : ""}</small>
        {anul && o.cancellationReason && <small className="mot">Motivo: {o.cancellationReason}</small>}
      </div>
      <div className="tags">
        <span className={`pd-tag${deliv ? " deliv" : ""}`}>{deliv ? <MapPin /> : <Store />}{deliv ? "Delivery" : "Retiro"}</span>
        {o.fromApp && <span className="pd-tag app">APP</span>}
        {o.scheduledFor && <span className="pd-tag sched">Programado</span>}
        {!anul && <span className={`pd-tag ${pay.tone}`} title={PAY_LABEL[o.paymentMethod] || o.paymentMethod}>{pay.label}</span>}
      </div>
      <b className="t">{fmt(o.total)}</b>
      {anul ? <span className="pd-icb-sp" /> : <button className="pd-icb" onClick={(e) => { e.stopPropagation(); onPrint(); }} title="Reimprimir comanda" aria-label="Reimprimir comanda"><Printer /></button>}
      <span className="st" style={{ background: `${color}14`, color }}>{stLabel}</span>
    </div>
  );
}
