"use client";
// Tienda online › Pedidos (diseño v2): tipos, reglas de estado y estilos compartidos
// entre el tablero, el historial y el detalle. Las reglas (qué acción sigue a cada
// estado, qué es un intento de pago, etc.) son las MISMAS de la página anterior.
import { useCallback, useEffect, useState } from "react";

export type OrderStatus = "PENDING" | "ACCEPTED" | "PREPARING" | "IN_DELIVERY" | "READY" | "DONE" | "CANCELLED";

export interface OrderItem { dishName?: string; name?: string; quantity: number; unitTotal?: number; unit_price?: number; selectedOptions?: { optionName: string }[]; comment?: string; notes?: string }
export interface CourierInfo {
  source?: string | null; // "deliveryhandroll" cuando lo gestiona DH; ausente/otro = Uber Direct
  statusLabel?: string | null; // etiqueta de estado ya traducida (DH)
  deliveryId: string; status: string; trackingUrl: string | null; fee: number | null; eta: string | null;
  courierName: string | null; courierPhone: string | null; courierVehicle: string | null; courierImg: string | null;
  location: { lat: number; lng: number } | null; proofPhotoUrl: string | null; updatedAt: string;
}
export interface Order {
  id: string; restaurantId?: string; orderNumber?: number | null; customerName: string; customerPhone: string; customerEmail?: string | null;
  orderType: "PICKUP" | "DELIVERY"; deliveryAddress: string | null; paymentMethod: string; paymentStatus: string; paymentGateway?: string | null;
  items: OrderItem[]; total: number; deliveryFee?: number; discount?: number; couponCode?: string | null;
  notes: string | null; status: OrderStatus; createdAt: string; updatedAt?: string | null; toteatOrderId?: string | null; posError?: string | null; cancellationReason?: string | null;
  source?: string | null; channel?: string | null; fromApp?: boolean;
  scheduledFor?: string | null; scheduledReleasedAt?: string | null;
  webpayToken?: string | null; webpayBuyOrder?: string | null; webpayPaymentType?: string | null; flowToken?: string | null;
  deliveryLat?: number | null; deliveryLng?: number | null;
  uberDeliveryId?: string | null;
  courier?: CourierInfo | null;
  statusHistory?: { status: string; ts: string; category?: string; reason?: string; responseCode?: number | null; trStatus?: string | null; secondsOnForm?: number | null }[];
}

export const STATUS_LABEL: Record<OrderStatus, string> = { PENDING: "Nuevo", ACCEPTED: "Aceptado", PREPARING: "Preparando", IN_DELIVERY: "En reparto", READY: "Listo", DONE: "Entregado", CANCELLED: "Anulado" };
// Colores del tablero (mismo lenguaje que el POS: cada estado su color, nada negro).
export const STATUS_COLOR: Record<OrderStatus, string> = { PENDING: "#EA580C", ACCEPTED: "#2563EB", PREPARING: "#D97706", IN_DELIVERY: "#0891B2", READY: "#16A34A", DONE: "#57534E", CANCELLED: "#DC2626" };
/** Color del botón que lleva a ese estado («Entregado» en verde, no en gris). */
export const actionColor = (s: OrderStatus) => (s === "DONE" ? "#16A34A" : STATUS_COLOR[s]);
export const PURPLE = "#7C3AED"; // pedidos programados
export const RED = "#DC2626";
export const GREEN = "#16A34A";

// Acciones siguientes por estado (idénticas a la página anterior).
export const NEXT_ACTIONS: Record<OrderStatus, { status: OrderStatus; label: string }[]> = {
  PENDING: [{ status: "ACCEPTED", label: "Aceptar" }, { status: "CANCELLED", label: "Rechazar" }],
  ACCEPTED: [{ status: "PREPARING", label: "Preparando" }, { status: "CANCELLED", label: "Anular pedido" }],
  PREPARING: [{ status: "IN_DELIVERY", label: "En reparto" }, { status: "READY", label: "Listo" }, { status: "CANCELLED", label: "Anular pedido" }],
  IN_DELIVERY: [{ status: "DONE", label: "Entregado" }],
  READY: [{ status: "DONE", label: "Entregado" }],
  DONE: [], CANCELLED: [],
};
/** Acción principal (botón grande) de la tarjeta. En preparación: delivery → En reparto; retiro → Listo. */
export function primaryAction(o: Order): { status: OrderStatus; label: string } | null {
  const acts = (NEXT_ACTIONS[o.status] ?? []).filter((a) => a.status !== "CANCELLED");
  if (o.status === "PREPARING") return acts.find((a) => a.status === (o.orderType === "DELIVERY" ? "IN_DELIVERY" : "READY")) ?? acts[0] ?? null;
  return acts[0] ?? null;
}

export const PAY_LABEL: Record<string, string> = { webpay: "Webpay", flow: "Flow", mercadopago: "MercadoPago", efectivo: "Efectivo", transferencia: "Transferencia", tarjeta: "Tarjeta" };
const ONLINE_METHODS = ["webpay", "flow", "mercadopago"];
export const isOnline = (o: Order) => ONLINE_METHODS.includes(o.paymentMethod) || !!o.paymentGateway;
// Pedido tomado manualmente (tomador de pedidos), marcado explícitamente al crearse.
// NO se infiere por el medio de pago (un local puede ofrecer efectivo/tarjeta en su tienda).
export const isManual = (o: Order) => o.channel === "manual";
// Intento de pago no completado.
export const isAttempt = (o: Order) => isOnline(o) && o.paymentStatus !== "paid" && o.paymentStatus !== "refunded" && o.paymentStatus !== "partial_refund";
/** Programado que todavía espera su hora (no se ha liberado a cocina). */
export const isScheduledWaiting = (o: Order) => !!o.scheduledFor && !o.scheduledReleasedAt;

export function payInfo(o: Order): { label: string; tone: "ok" | "warn" | "dn" | "mute" | "refund" } {
  if (o.paymentStatus === "refunded") return { label: "Reembolsado", tone: "refund" };
  if (o.paymentStatus === "partial_refund") return { label: "Reembolso parcial", tone: "refund" };
  if (o.paymentStatus === "paid") return { label: "Pagado", tone: "ok" };
  if (o.paymentStatus === "failed") return { label: "Pago fallido", tone: "dn" };
  if (isOnline(o)) return { label: "Pago pendiente", tone: "warn" };
  if (o.paymentMethod === "transferencia") return { label: "Por confirmar", tone: "warn" };
  return { label: "Por pagar", tone: "warn" };
}
const PAYFAIL_CAT: Record<string, string> = {
  user_aborted: "El cliente canceló el pago",
  timeout: "Se agotó el tiempo del pago",
  rejected_by_bank: "Rechazado por el banco emisor",
  commit_error: "Error al confirmar con Webpay",
  abandoned: "El cliente no completó el pago",
};
// Motivo del "Pago fallido" tomado del último PAYMENT_LOG (lo registra el retorno de Webpay).
export function payFailInfo(o: Order): { title: string; detail: string } | null {
  if (o.paymentStatus !== "failed") return null;
  const hist = Array.isArray(o.statusHistory) ? o.statusHistory : [];
  const log = [...hist].reverse().find((h) => h.status === "PAYMENT_LOG");
  if (!log) return null;
  const title = (log.category && PAYFAIL_CAT[log.category]) || log.reason || "Pago no completado";
  const parts: string[] = [];
  if (log.reason && log.reason !== title) parts.push(log.reason);
  if (log.responseCode != null) parts.push(`código ${log.responseCode}`);
  if (log.secondsOnForm != null) parts.push(`${log.secondsOnForm}s en el formulario`);
  return { title, detail: parts.join(" · ") };
}

export const num = (o: Order) => `#${o.orderNumber ?? o.id.slice(-5)}`;
export const hora = (iso: string) => new Date(iso).toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "America/Santiago" });
export const fmtFull = (iso: string) => `${new Date(iso).toLocaleDateString("es-CL", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Santiago" })} · ${hora(iso)}`;
/** Fecha local "YYYY-MM-DD" (hora de Chile). */
export const ymdChile = (d: Date | string) => new Date(d).toLocaleDateString("en-CA", { timeZone: "America/Santiago" });
/** Cuándo sale un programado: «hoy 14:30» o «mié 10/12 14:30». */
export function cuandoProgramado(iso: string): string {
  const h = hora(iso);
  if (ymdChile(iso) === ymdChile(new Date())) return `hoy ${h}`;
  const dia = new Date(iso).toLocaleDateString("es-CL", { timeZone: "America/Santiago", weekday: "short", day: "2-digit", month: "2-digit" }).replace(".", "");
  return `${dia} ${h}`;
}
/** Minutos transcurridos → «4 min», «1 h 12 min». */
export function transcurrido(iso: string, now: number): { text: string; mins: number } {
  const mins = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000));
  if (mins < 60) return { text: `${mins} min`, mins };
  const h = Math.floor(mins / 60);
  if (h >= 24) return { text: `${Math.floor(h / 24)} d`, mins };
  return { text: `${h} h ${mins % 60} min`, mins };
}

/** Parámetros de la dirección: cada vista, columna y panel tiene su URL. */
export function useDireccion() {
  const leer = () => (typeof window === "undefined" ? new URLSearchParams() : new URLSearchParams(window.location.search));
  const [sp, setSp] = useState<URLSearchParams>(leer);
  useEffect(() => { const h = () => setSp(leer()); h(); window.addEventListener("popstate", h); return () => window.removeEventListener("popstate", h); }, []);
  const ir = useCallback((params: Record<string, string | null>, push = true) => {
    const u = new URL(window.location.href);
    for (const [k, v] of Object.entries(params)) { if (v) u.searchParams.set(k, v); else u.searchParams.delete(k); }
    if (u.search === window.location.search) return;
    (push ? window.history.pushState : window.history.replaceState).call(window.history, null, "", u.pathname + u.search);
    setSp(new URLSearchParams(u.search));
  }, []);
  return { sp, ir };
}

/** Estilos propios de la página (sobre el kit v2 `.q`). */
export function Estilos() { return <style>{CSS}</style>; }
const CSS = `
.pd{--green:#16A34A;--red:#DC2626;--purple:#7C3AED;max-width:1400px}
.pd .mono{font-family:var(--mono);font-variant-numeric:tabular-nums}
.q.pd,.pd .q,.q .pd{--mono:inherit;font-variant-numeric:tabular-nums}
.pd-back{display:inline-flex;align-items:center;gap:6px;font-size:13px;color:var(--ink3);text-decoration:none;margin-bottom:12px}
.pd-back:hover{color:var(--ink2)}
.pd-back svg{width:15px;height:15px}
.pd-live{display:inline-flex;align-items:center;gap:6px}
.pd-live i{width:8px;height:8px;border-radius:50%;background:#C9C5BD}
.pd-live.on i{background:var(--green);box-shadow:0 0 0 3px #16A34A22}
.pd-hd-a{flex-wrap:wrap;justify-content:flex-end}
.pd-closed{background:#FEF2F2!important;box-shadow:inset 0 0 0 1px #FCA5A5!important;color:#B91C1C!important}
.pd-tabs{display:flex;gap:4px;border-bottom:1px solid var(--line);margin-bottom:14px}
.pd-tabs button{padding:10px 14px;font-weight:600;color:var(--ink3);border-bottom:2px solid transparent!important;margin-bottom:-1px;display:inline-flex;align-items:center;gap:7px}
.pd-tabs button.on{color:var(--ink);border-bottom-color:var(--amber)!important}
.pd-tabs button b{font-size:12px;font-weight:700;background:#FFF4D6;color:#A86E00;border-radius:999px;padding:1px 7px;min-width:20px;text-align:center}
.pd-tabs button b.mute{background:#F3F1EC;color:var(--ink3)}
.pd-tools{display:flex;align-items:center;gap:8px;margin-bottom:14px;flex-wrap:wrap}
.pd-search{position:relative;flex:1 1 260px;min-width:0;max-width:480px}
.pd-search svg{position:absolute;left:12px;top:50%;transform:translateY(-50%);width:16px;height:16px;color:var(--mute);pointer-events:none}
.pd-search input{width:100%;font:inherit;font-size:14px;padding:9px 34px 9px 36px;border:1px solid var(--pline);border-radius:10px;background:#fff;color:var(--ink);outline:none}
.pd-search input:focus{border-color:var(--amber);box-shadow:0 0 0 4px var(--amber-tint2)}
.pd-search button{position:absolute;right:6px;top:50%;transform:translateY(-50%);padding:5px;border-radius:7px;color:var(--ink3);display:flex}
.pd-search button svg{position:static;transform:none;width:14px;height:14px}
.pd-chip{display:inline-flex;align-items:center;gap:6px;padding:8px 12px;border-radius:999px;font-weight:600;font-size:13px;background:#fff;box-shadow:inset 0 0 0 1px var(--pline);color:var(--ink2);white-space:nowrap}
.pd-chip.on{background:var(--amber-tint2);box-shadow:inset 0 0 0 1px #F5C66A;color:var(--amber-ink)}

/* ── Programados ── */
.pd-sched{border:1.5px solid #7C3AED40;background:#7C3AED0A;border-radius:12px;margin-bottom:14px;overflow:hidden}
.pd-sched-h{width:100%;display:flex;align-items:center;gap:8px;padding:10px 14px;text-align:left}
.pd-sched-h svg{width:16px;height:16px;color:var(--purple);flex:none}
.pd-sched-h b{color:var(--purple);font-weight:700}
.pd-sched-h small{color:var(--ink3);font-size:12.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pd-sched-h .chev{margin-left:auto;color:var(--ink3);transition:transform .15s}
.pd-sched-l{display:flex;flex-direction:column;gap:6px;padding:0 8px 8px}
.pd-sched-r{display:flex;align-items:center;gap:10px;padding:9px 12px;border-radius:10px;background:#fff;border:1px solid var(--line);text-align:left;width:100%}
.pd-sched-r .when{font-family:var(--mono);font-weight:800;font-size:13px;color:var(--purple);flex:none;min-width:84px}
.pd-sched-r .who{flex:1;min-width:0;display:flex;flex-direction:column}
.pd-sched-r .who b{font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pd-sched-r .who small{color:var(--ink3);font-size:12.5px}
.pd-sched-r .rel{flex:none;padding:7px 11px;border-radius:9px;box-shadow:inset 0 0 0 1.5px var(--purple);color:var(--purple);font-weight:700;font-size:12.5px}

/* ── Tablero ── */
.pd-colsel{display:none}
.pd-board{display:grid;grid-template-columns:repeat(4,minmax(220px,1fr));gap:12px;align-items:start;overflow-x:auto;padding-bottom:6px}
.pd-col{min-width:0;background:#FAF9F7;border:1px solid var(--line);border-radius:16px;padding:10px;display:flex;flex-direction:column;gap:10px;min-height:180px}
.pd-col-h{display:flex;align-items:center;gap:8px;padding:2px 4px 2px;min-width:0}
.pd-col-h i{width:10px;height:10px;border-radius:3px;flex:none}
.pd-col-h b{font-weight:800;font-size:12.5px;text-transform:uppercase;letter-spacing:.04em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pd-col-h span{font-family:var(--mono);font-size:12px;font-weight:700;color:var(--ink3);background:#fff;border:1px solid var(--line);border-radius:999px;padding:1px 8px;flex:none}
.pd-col-empty{color:var(--mute);font-size:13px;text-align:center;padding:26px 8px;line-height:1.5}

.pd-card{background:#fff;border:1.5px solid var(--line);border-radius:14px;overflow:hidden;display:flex;flex-direction:column;cursor:pointer;transition:box-shadow .15s;box-shadow:0 1px 2px rgba(23,22,15,.04)}
.pd-card:hover{box-shadow:0 6px 18px rgba(23,22,15,.09)}
.pd-card.new{border-color:var(--amber);box-shadow:0 0 0 3px var(--amber-tint);animation:pdnew 1.4s ease-in-out 3}
@keyframes pdnew{50%{box-shadow:0 0 0 7px var(--amber-tint2)}}
.pd-card-b{padding:12px 14px;display:flex;flex-direction:column;gap:8px}
.pd-card-top{display:flex;align-items:center;gap:8px}
.pd-card-top .n{font-family:var(--mono);font-weight:800;font-size:14px;color:var(--ink3)}
.pd-card-top .h{font-family:var(--mono);font-size:12.5px;color:var(--ink3)}
.pd-card-top .pd-time{margin-left:auto}
.pd-card-c{font-weight:700;font-size:16.5px;line-height:1.25;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pd-badges{display:flex;flex-wrap:wrap;gap:5px;align-items:center}
.pd-tag{display:inline-flex;align-items:center;gap:4px;font-size:11.5px;font-weight:700;padding:3px 8px;border-radius:7px;background:#F5F5F4;color:var(--dark);white-space:nowrap}
.pd-tag svg{width:12px;height:12px}
.pd-tag.deliv{background:#FFF1D1;color:#A86E00}
.pd-tag.app{background:var(--amber);color:#fff}
.pd-tag.new{background:var(--amber);color:#fff}
.pd-tag.sched{background:#7C3AED14;color:var(--purple)}
.pd-tag.ok{background:#ECFDF3;color:#15803D}.pd-tag.warn{background:#FFF1D1;color:#B45309}.pd-tag.dn{background:#FEF2F2;color:#B91C1C}.pd-tag.refund{background:#F3E8FF;color:#7E22CE}
.pd-addr{font-size:13px;color:var(--ink2);line-height:1.4;display:flex;gap:5px}
.pd-addr svg{width:13px;height:13px;flex:none;margin-top:2px;color:var(--mute)}
.pd-items{list-style:none;margin:0;padding:8px 0 0;border-top:1px dashed var(--line);display:flex;flex-direction:column;gap:5px}
.pd-items li{font-size:14px;line-height:1.35;color:var(--ink)}
.pd-items li b{font-family:var(--mono);font-weight:800;margin-right:4px}
.pd-items li small{display:block;color:var(--ink3);font-size:12.5px;padding-left:22px}
.pd-items li small.nota,.pd-dit small.nota{color:#A86E00;font-style:italic;font-weight:600}
.pd-items .more{color:var(--ink3);font-size:12.5px}
.pd-note{font-size:12.5px;color:#92400E;background:#FFFBEB;border-radius:8px;padding:6px 9px;line-height:1.4}
.pd-card-tot{display:flex;align-items:center;justify-content:space-between;gap:8px;padding-top:8px;border-top:1px dashed var(--line);flex-wrap:wrap}
.pd-card-tot b{font-family:var(--mono);font-weight:800;font-size:17px;margin-left:auto}
.pd-sched-band{display:flex;align-items:center;gap:6px;font-size:12.5px;font-weight:700;color:var(--purple);background:#7C3AED12;padding:8px 14px;border-bottom:1px solid #7C3AED22}
.pd-sched-band svg{width:15px;height:15px;flex:none}
.pd-card-f{display:flex;align-items:center;gap:6px;padding:9px 10px;border-top:1px solid var(--line)}
.pd-st{display:inline-flex;align-items:center;gap:6px;font-weight:700;font-size:12.5px;white-space:nowrap}
.pd-st i{width:8px;height:8px;border-radius:50%}
.pd-time{display:inline-flex;align-items:center;gap:4px;font-family:var(--mono);font-weight:800;font-size:12px;color:var(--ink2);white-space:nowrap;background:#F5F5F4;border-radius:999px;padding:2px 8px}
.pd-time svg{width:12px;height:12px}
.pd-time.warn{color:#B45309;background:#FFF1D1}.pd-time.late{color:#B91C1C;background:#FEF2F2}
.pd-icb{width:42px;height:42px;border-radius:10px;display:grid;place-items:center;background:#fff!important;box-shadow:inset 0 0 0 1px var(--pline);color:var(--ink2)!important;flex:none}
.pd-icb:hover{background:var(--hover)!important}
.pd-icb svg{width:18px;height:18px}
.pd-go{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:42px;padding:0 14px;border-radius:10px;color:#fff!important;font-weight:700!important;font-size:14.5px;white-space:nowrap}
.pd-card-f .pd-go{flex:1;min-width:0}
.pd-go:disabled{opacity:.6}
.pd-go svg{width:16px;height:16px}
.pd-rej{height:42px;padding:0 11px;border-radius:10px;font-weight:600;font-size:13px;color:#B91C1C!important;box-shadow:inset 0 0 0 1px #FCA5A5;flex:none}
.pd-rej:hover{background:#FEF2F2!important}
.pd-rej2{width:100%;padding:9px;font-size:13px;font-weight:600;color:#B91C1C!important;border-top:1px solid var(--line)!important;background:#fff!important}
.pd-rej2:hover{background:#FEF2F2!important}

/* ── En curso: grupos por estado (como el POS) ── */
.pd-filt{display:flex;align-items:center;gap:6px;overflow-x:auto;margin:0 0 16px;padding:1px 1px 3px;scrollbar-width:none}
.pd-filt::-webkit-scrollbar{display:none}
.pd-filt .pd-chip{flex:none}
.pd-filt .pd-chip span{font-weight:700;opacity:.65}
.pd-filt .pd-chip svg{width:13px;height:13px}
.pd-filt .sep{width:1px;height:22px;background:var(--pline);margin:0 3px;flex:none}
.pd-grupos{display:flex;flex-direction:column;gap:24px}
.pd-gh{display:flex;align-items:center;gap:8px;margin:0 2px 10px}
.pd-gh i{width:10px;height:10px;border-radius:3px;flex:none}
.pd-gh b{font-weight:800;font-size:13px;text-transform:uppercase;letter-spacing:.04em}
.pd-gh span{font-size:12px;font-weight:700;color:var(--ink3);background:#fff;border:1px solid var(--line);border-radius:999px;padding:1px 8px}
.pd-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(290px,1fr));gap:14px;align-items:stretch}
.pd-grid .pd-card-b{flex:1}
.pd-grid .pd-card-tot{margin-top:auto}
.pd-vacio{background:#fff;border:1px dashed var(--pline);border-radius:14px;padding:34px 16px;text-align:center;color:var(--ink3);font-size:14px;line-height:1.5}

/* ── Historial: filas compactas ── */
.pd-hrows{background:#fff;border:1px solid var(--line);border-radius:14px;overflow:hidden}
.pd-hr{display:flex;align-items:center;gap:12px;padding:10px 14px;border-top:1px solid #F3F2EF;cursor:pointer;min-width:0}
.pd-hr:first-child{border-top:0}
.pd-hr:hover{background:#FCFBF9}
.pd-hr .bar{width:4px;height:36px;border-radius:4px;flex:none}
.pd-hr .n{font-weight:800;font-size:15px;color:var(--ink2);width:52px;flex:none}
.pd-hr .who{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px}
.pd-hr .who .c{display:flex;align-items:center;gap:6px;min-width:0}
.pd-hr .who .c b{font-weight:700;font-size:14.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pd-hr .who small{font-size:12.5px;color:var(--ink3);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pd-hr .who small.mot{color:#B91C1C;white-space:normal}
.pd-hr .tags{display:flex;align-items:center;gap:5px;flex:none}
.pd-hr .t{font-weight:800;font-size:15.5px;width:84px;text-align:right;flex:none}
.pd-hr .pd-icb{width:38px;height:38px}
.pd-hr .pd-icb-sp{width:38px;flex:none}
.pd-hr .st{flex:none;min-width:104px;text-align:center;font-weight:700;font-size:13px;padding:8px 10px;border-radius:10px;white-space:nowrap}
.pd-hr.anul{background:#FEF7F7}
.pd-hr.anul .who .c b,.pd-hr.anul .t{color:#991B1B;text-decoration:line-through}
.pd-hr.intento{opacity:.7}
@media(max-width:760px){
 .pd-grid{grid-template-columns:1fr}
 .pd-hrows{background:none;border:0;border-radius:0;overflow:visible;display:flex;flex-direction:column;gap:12px}
 .pd-hr{display:grid;grid-template-columns:auto minmax(0,1fr) 54px auto 36px;grid-template-areas:"n who who t t" "tags tags st st ic";gap:10px;padding:14px;background:#fff;border:1px solid var(--line)!important;border-left:4px solid var(--hr-c,var(--line))!important;border-radius:14px;box-shadow:0 1px 3px rgba(23,22,15,.06)}
 .pd-hr .bar{display:none}
 .pd-hr .n{grid-area:n;width:auto;align-self:start;padding-top:1px}
 .pd-hr .who{grid-area:who}
 .pd-hr .t{grid-area:t;width:auto;align-self:start;justify-self:end;font-size:16px;white-space:nowrap;min-width:36px}
 .pd-hr .tags{grid-area:tags;min-width:0;overflow:hidden;align-self:center}
 .pd-hr .st{grid-area:st;justify-self:end;width:100px;min-width:0;box-sizing:border-box;text-align:center;align-self:center;padding:0 6px;height:36px;line-height:36px;font-size:12.5px;border-radius:10px}
 .pd-hr .pd-icb,.pd-hr .pd-icb-sp{grid-area:ic;width:36px;height:36px;justify-self:end}
 .pd-hr.anul{background:#FEF7F7}
}

/* ── Historial ── */
.pd-fil{display:flex;align-items:center;gap:8px;flex-wrap:wrap;background:#fff;border:1px solid var(--line);border-radius:14px;padding:8px 10px;margin-bottom:12px}
.pd-fil .pd-search{flex:1 1 220px;max-width:none}
.pd-fil .pd-search input{border-color:transparent;background:#FAF9F7}
.pd-dates{display:flex;align-items:center;gap:6px}
.pd-date{position:relative;display:inline-flex;align-items:center;gap:6px;padding:8px 11px;border-radius:10px;box-shadow:inset 0 0 0 1px var(--pline);font-size:13.5px;white-space:nowrap;background:#fff}
.pd-date svg{width:14px;height:14px;color:var(--mute)}
.pd-date input{position:absolute;inset:0;opacity:0;cursor:pointer;width:100%;height:100%}
.pd-dd{position:relative}
.pd-dd-m{position:absolute;top:calc(100% + 6px);left:0;z-index:30;background:#fff;border:1px solid var(--line);border-radius:12px;box-shadow:0 10px 28px rgba(23,22,15,.12);min-width:170px;padding:4px 0}
.pd-dd-m button{display:block;width:100%;text-align:left;padding:9px 14px;font-size:13.5px;color:var(--ink)}
.pd-dd-m button:hover{background:var(--hover)}
.pd-dd-m button.on{font-weight:700;background:var(--amber-tint2)}
.pd-chip svg{width:12px;height:12px}
@media(min-width:1100px){.pd-fil{flex-wrap:nowrap}}
.pd-sum{display:flex;align-items:baseline;gap:14px;flex-wrap:wrap;margin:4px 2px 14px;color:var(--ink3)}
.pd-sum b{font-size:22px;font-weight:800;color:var(--ink);font-family:var(--mono);letter-spacing:-.02em}
.pd-sum span{font-size:13.5px}
.pd-sum .clr{margin-left:auto}
.pd-day{margin-bottom:18px}
.pd-day-h{display:flex;align-items:baseline;gap:10px;margin:0 2px 8px;font-size:13px}
.pd-day-h b{font-weight:800}
.pd-day-h span{color:var(--ink3);font-family:var(--mono);font-size:12.5px;margin-left:auto}
.pd-hlist{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:10px}
.pd-hc{text-align:left;width:100%;background:#fff;border:1.5px solid var(--line);border-radius:14px;overflow:hidden;display:flex;flex-direction:column}
.pd-hc:hover{box-shadow:0 6px 18px rgba(23,22,15,.08)}
.pd-hc-b{padding:12px 14px;display:flex;flex-direction:column;gap:6px}
.pd-hc-t{display:flex;align-items:baseline;gap:8px}
.pd-hc-t .n{font-family:var(--mono);font-weight:800;color:var(--ink3);flex:none}
.pd-hc-t .c{flex:1;min-width:0;font-weight:700;font-size:15px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pd-hc-t .t{font-family:var(--mono);font-weight:800;font-size:16.5px;flex:none}
.pd-hc-s{font-size:13px;color:var(--ink3);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pd-hc-f{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 14px;background:#FAF9F7;border-top:1px solid var(--line);font-size:12.5px;color:var(--ink3);font-weight:600}
.pd-hc.anul{border:1.5px dashed #FCA5A5}
.pd-hc.anul .pd-hc-b{background:#FEF2F2}
.pd-hc.anul .pd-hc-t .c,.pd-hc.anul .pd-hc-t .t{color:#991B1B;text-decoration:line-through;text-decoration-thickness:2px}
.pd-hc.anul .pd-hc-f{background:#FEE2E2;border-top-color:#FCA5A5;color:#B91C1C;font-weight:800}
.pd-anul{align-self:flex-start;display:inline-flex;align-items:center;gap:5px;font-size:11.5px;font-weight:800;letter-spacing:.06em;color:#B91C1C;background:#FEE2E2;border:1px solid #FCA5A5;border-radius:7px;padding:2px 8px}
.pd-anul svg{width:12px;height:12px}
.pd-hc.intento{opacity:.75}

/* ── Detalle ── */
.pd-det .q-pan-b{padding-top:14px}
.pd-dsec{padding:14px 0;border-top:1px solid var(--line)}
.pd-dsec:first-child{border-top:0;padding-top:4px}
.pd-dsec h4{margin:0 0 10px;font:600 11px var(--mono);letter-spacing:.08em;text-transform:uppercase;color:var(--mute)}
.pd-cli b{display:block;font-size:17px;font-weight:700}
.pd-cli p{margin:4px 0 0;color:var(--ink2);font-size:14px;display:flex;align-items:center;gap:7px;line-height:1.4}
.pd-cli p svg{width:15px;height:15px;color:var(--mute);flex:none}
.pd-cli a{color:var(--amber-ink)}
.pd-dit{display:flex;justify-content:space-between;gap:10px;padding:9px 0;border-top:1px solid #F3F1EC}
.pd-dit:first-child{border-top:0}
.pd-dit p{margin:0;font-size:14.5px}
.pd-dit p b{font-family:var(--mono);margin-right:4px}
.pd-dit small{display:block;color:var(--ink3);font-size:12.5px;margin-top:2px}
.pd-dit span{font-family:var(--mono);color:var(--ink2);flex:none}
.pd-tot{display:flex;flex-direction:column;gap:5px;margin-top:8px;padding-top:10px;border-top:1px solid var(--line);font-size:14px}
.pd-tot div{display:flex;justify-content:space-between;color:var(--ink3)}
.pd-tot div span:last-child{font-family:var(--mono)}
.pd-tot .big{color:var(--ink);font-weight:800;font-size:17px;padding-top:4px}
.pd-kv{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;font-size:12.5px;margin-top:6px}
.pd-kv>span:first-child{color:var(--ink3);flex:none}
.pd-kv code{font-family:var(--mono);word-break:break-all;text-align:right;user-select:all}
.pd-kv button{color:var(--ink3);padding:0;flex:none}
.pd-kv button svg{width:14px;height:14px}
.pd-tools2{display:flex;flex-wrap:wrap;gap:8px}
.pd-tools2 .q-btn,.pd-tools2 a.q-btn{flex:1 1 45%;justify-content:center;text-decoration:none}
.pd-alert{border-radius:10px;padding:10px 12px;font-size:13.5px;line-height:1.45}
.pd-alert.dn{background:#FEF2F2;color:#B91C1C}.pd-alert.ok{background:#ECFDF3;color:#15803D}.pd-alert.note{background:#FFFBEB;color:#92400E}.pd-alert.sched{background:#7C3AED10;color:var(--purple)}
.pd-tl{display:flex;flex-direction:column;gap:6px}
.pd-tl div{display:flex;justify-content:space-between;font-size:13px}
.pd-tl div span:last-child{color:var(--ink3);font-family:var(--mono);font-size:12.5px}
.pd-inp{width:100%;font:inherit;font-size:14px;padding:10px 12px;border:1px solid var(--pline);border-radius:10px;background:#fff;color:var(--ink);outline:none}
.pd-inp:focus{border-color:var(--amber);box-shadow:0 0 0 4px var(--amber-tint2)}
.pd-foot{display:flex;gap:8px;flex-wrap:wrap;width:100%}
.pd-foot .pd-go{flex:1;justify-content:center;height:46px;font-size:15px}
.pd-cancel{width:100%;background:#FEF2F2;border-radius:12px;padding:12px}
.pd-cancel p{margin:0 0 8px;font-weight:700;color:#B91C1C;font-size:14px}
.pd-cancel .row{display:flex;gap:8px;margin-top:8px;justify-content:flex-end}
.pd-test{border:1px dashed var(--pline);border-radius:10px;padding:10px 12px}
.pd-test>button{font-size:12.5px;font-weight:700;color:var(--ink3)}
.pd-test .st{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
.pd-test .st button{padding:6px 10px;border-radius:8px;font-size:12px;font-weight:700}

/* ── Modal centrado ── */
.pd-ov{position:fixed;inset:0;z-index:1100;background:rgba(23,22,15,.32);display:flex;align-items:center;justify-content:center;padding:16px}
.pd-box{width:100%;max-width:420px;background:#fff;border-radius:18px;padding:20px;box-shadow:0 24px 60px rgba(23,22,15,.25);max-height:calc(100dvh - 32px);overflow:auto}
.pd-box-h{display:flex;align-items:center;gap:10px;margin-bottom:8px}
.pd-box-h h3{flex:1;margin:0;font-size:18px;font-weight:700}
.pd-box p{color:var(--ink2);font-size:14px;line-height:1.5;margin:6px 0 14px}
.pd-opt{width:100%;display:flex;align-items:center;justify-content:space-between;text-align:left;padding:12px 14px;border-radius:12px;box-shadow:inset 0 0 0 1px var(--pline);margin-bottom:8px}
.pd-opt b{display:block;font-weight:700}.pd-opt small{display:block;color:var(--ink3);font-size:12.5px;margin-top:1px}
.pd-opt i{width:18px;height:18px;border-radius:50%;box-shadow:inset 0 0 0 2px var(--pline);flex:none}
.pd-opt.on{box-shadow:inset 0 0 0 2px var(--amber);background:var(--amber-tint2)}
.pd-opt.on i{box-shadow:inset 0 0 0 5px var(--amber)}
.pd-wide{width:100%;justify-content:center;height:46px;font-size:15px}

/* Tablet: las columnas se desplazan de lado. Celular: columnas como pestañas. */
@media(max-width:1100px) and (min-width:761px){.pd-board{grid-template-columns:repeat(4,minmax(240px,1fr));margin-right:-16px;padding-right:16px}}
@media(max-width:760px){
 .pd-colsel{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin:0 0 12px}
 .pd-colsel button{min-width:0;display:flex;align-items:center;gap:7px;padding:9px 13px;white-space:nowrap;border-radius:999px;font-weight:700;font-size:13.5px;background:#fff;box-shadow:inset 0 0 0 1px var(--pline);color:var(--ink2)}
 .pd-colsel button i{width:8px;height:8px;border-radius:50%}
 .pd-colsel button span{font-family:var(--mono);font-size:12px;color:var(--ink3);margin-left:auto}
 .pd-colsel button em{font-style:normal;overflow:hidden;text-overflow:ellipsis}
 .pd-colsel button.on{background:#FFF4D6!important;color:#A86E00!important;box-shadow:inset 0 0 0 1.5px #F7DD9A}

 .pd-colsel button.on span{color:#A86E00}
 .pd-board{display:block;overflow:visible}
 .pd-col{display:none;background:none;border:0;padding:0}
 .pd-col.on{display:flex}
 .pd-col-h{display:none}
 .pd-hlist{grid-template-columns:1fr}
 .pd-search{max-width:none}
 .pd-dates{flex:1 1 100%}
 .pd-date{flex:1;justify-content:center}
 .pd-sum b{font-size:19px}
}
`;
