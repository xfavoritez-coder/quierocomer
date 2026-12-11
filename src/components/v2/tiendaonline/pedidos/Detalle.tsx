"use client";
// Detalle de un pedido de la tienda online (panel lateral v2, URL ?pedido=<id>).
// Conserva TODO lo del modal anterior: cliente, productos con opciones, montos, pago y
// motivo de pago fallido, datos Webpay, devolución por Webpay (con confirmación escrita),
// notas, motivo de anulación, estado de Toteat (reenviar), programado (saltar), repartidor
// (Uber / Delivery Handroll), línea de tiempo, «Pruebas · forzar estado» y las acciones.
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Bike, Copy, ExternalLink, Mail, MapPin, Phone, Printer, Store, CalendarClock, X, ArrowRight } from "lucide-react";
import { Btn, Panel, fmt } from "@/components/v2/ui";
import { juntarOpciones } from "@/lib/modificadores/texto";
import {
  type CourierInfo, type Order, type OrderStatus, NEXT_ACTIONS, STATUS_COLOR, STATUS_LABEL, PAY_LABEL, GREEN, RED,
  payInfo, payFailInfo, num, fmtFull, cuandoProgramado, isScheduledWaiting, primaryAction, actionColor,
} from "./comun";

const UBER_STATUS_LABEL: Record<string, string> = {
  pending: "Buscando repartidor…", pickup: "Repartidor yendo al local", pickup_complete: "Pedido retirado",
  dropoff: "En camino al cliente", delivered: "Entregado", canceled: "Cancelado", returned: "Devuelto",
};

function etaText(iso: string | null): string | null {
  if (!iso) return null;
  const mins = Math.round((new Date(iso).getTime() - Date.now()) / 60000);
  if (isNaN(mins)) return null;
  if (mins <= 0) return "llegando";
  return `~${mins} min`;
}

// ¿Hay un repartidor real para mostrar? Para deliveryhandroll solo cuando ya hay
// nombre asignado o ubicación (evita "Repartidor asignado" durante la preparación).
export function hasRealCourier(c: CourierInfo | null | undefined): boolean {
  if (!c) return false;
  if (c.source === "deliveryhandroll") return !!(c.courierName || c.location);
  return true; // Uber Direct: mostrar mientras exista la entrega
}

// Tarjeta de seguimiento del repartidor (Uber Direct / DH). Se actualiza en vivo por Realtime.
function CourierCard({ courier: c, mapsKey, dropoff }: { courier: CourierInfo; mapsKey: string | null; dropoff: { lat: number; lng: number } | null }) {
  const isDh = c.source === "deliveryhandroll";
  const label = isDh ? (c.statusLabel || "Repartidor en camino") : (UBER_STATUS_LABEL[c.status] || c.status);
  const delivered = isDh ? c.status === "completed" : c.status === "delivered";
  const cancelled = isDh ? c.status === "cancelled" : c.status === "canceled" || c.status === "returned";
  const color = cancelled ? RED : GREEN;
  const fallbackName = isDh ? "Repartidor asignado" : "Repartidor Uber";
  const eta = etaText(c.eta);
  let mapUrl: string | null = null;
  if (mapsKey && c.location) {
    const markers = [`markers=color:green%7Clabel:R%7C${c.location.lat},${c.location.lng}`];
    if (dropoff) markers.push(`markers=color:red%7Clabel:D%7C${dropoff.lat},${dropoff.lng}`);
    mapUrl = `https://maps.googleapis.com/maps/api/staticmap?size=560x200&scale=2&maptype=roadmap&${markers.join("&")}&key=${mapsKey}`;
  }
  return (
    <div style={{ borderRadius: 12, border: `1px solid ${color}55`, background: `${color}0e`, overflow: "hidden" }}>
      <div style={{ padding: "10px 12px", display: "flex", alignItems: "center", gap: 10 }}>
        <Bike size={18} color={color} style={{ flexShrink: 0 }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <p style={{ fontSize: 14, fontWeight: 700, margin: 0 }}>{label}{!delivered && eta ? <span style={{ color, fontWeight: 700 }}> · {eta}</span> : null}</p>
          <p style={{ fontSize: 12.5, color: "var(--ink3)", margin: "1px 0 0" }}>{c.courierName ? c.courierName : fallbackName}{c.courierVehicle ? ` · ${c.courierVehicle}` : ""}</p>
        </div>
        {c.courierPhone && <a href={`tel:${c.courierPhone}`} className="q-btn q-ghost" style={{ textDecoration: "none" }}><Phone /> Llamar</a>}
      </div>
      {mapUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={mapUrl} alt="Ubicación del repartidor" style={{ width: "100%", display: "block", borderTop: `1px solid ${color}33` }} />
      )}
      {(c.trackingUrl || c.proofPhotoUrl) && (
        <div style={{ padding: "10px 12px", display: "flex", flexDirection: "column", gap: 8, borderTop: `1px solid ${color}22` }}>
          {c.trackingUrl && <a href={c.trackingUrl} target="_blank" rel="noopener noreferrer" style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13.5, fontWeight: 700, color: "#15803D", textDecoration: "none" }}><ExternalLink size={14} /> Ver seguimiento en vivo</a>}
          {c.proofPhotoUrl && (
            <div>
              <p style={{ fontSize: 12.5, color: "var(--ink3)", margin: "0 0 6px" }}>Foto de entrega</p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={c.proofPhotoUrl} alt="Prueba de entrega" style={{ width: "100%", borderRadius: 8, display: "block" }} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function Detalle({ order, onClose, onStatusChange, onForceStatus, onResendPos, onReleaseScheduled, uberEnabled, mapsKey, onRequestCourier, onPrint, showWebpayToken, startCancel, onCancelOpenChange }: {
  order: Order; onClose: () => void;
  onStatusChange: (id: string, s: OrderStatus, r?: string) => Promise<void>;
  onForceStatus: (id: string, s: OrderStatus) => Promise<void>;
  onResendPos: (id: string) => Promise<void>;
  onReleaseScheduled: (id: string) => Promise<void>;
  uberEnabled: boolean; mapsKey: string | null;
  onRequestCourier: (id: string) => Promise<void>;
  onPrint: () => void; showWebpayToken?: boolean;
  startCancel?: boolean; onCancelOpenChange?: (open: boolean) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [cancelOpen, setCancelOpenState] = useState(!!startCancel);
  const setCancelOpen = (v: boolean) => { setCancelOpenState(v); onCancelOpenChange?.(v); };
  const [reason, setReason] = useState("");
  const [courierBusy, setCourierBusy] = useState(false);
  const [testOpen, setTestOpen] = useState(false);
  const [copied, setCopied] = useState<"token" | "buy" | null>(null);
  const copyText = (text: string, which: "token" | "buy") => { navigator.clipboard?.writeText(text).then(() => { setCopied(which); setTimeout(() => setCopied(null), 1500); }).catch(() => {}); };
  const [refundAmount, setRefundAmount] = useState("");
  const [refundBusy, setRefundBusy] = useState(false);
  const [refundMsg, setRefundMsg] = useState<string | null>(null);
  // Confirmación antes de reembolsar (el reembolso es inmediato e irreversible).
  // null = cerrado; { amount } = parcial; { amount: undefined } = total.
  const [confirmRefund, setConfirmRefund] = useState<{ amount?: number } | null>(null);
  // Seguridad: hay que escribir REEMBOLSO para habilitar el botón de confirmar.
  const [confirmWord, setConfirmWord] = useState("");
  // Transbank solo permite reembolso TOTAL en débito (VD) y prepago (VP); el parcial
  // es solo para crédito. En pedidos viejos sin este dato (null) dejamos ambos.
  const refundDebitOnly = order.webpayPaymentType === "VD" || order.webpayPaymentType === "VP";
  const doRefund = async (amount?: number) => {
    if (!order.restaurantId) return;
    setRefundBusy(true); setRefundMsg(null);
    try {
      const r = await fetch("/api/panel/ecommerce/webpay/refund", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: order.restaurantId, orderId: order.id, amount }) });
      const d = await r.json().catch(() => ({}));
      setRefundMsg(r.ok ? `✓ Reembolso OK (${d.type || "hecho"})` : `⚠️ ${d.error || "No se pudo reembolsar"}`);
    } catch { setRefundMsg("⚠️ Error de conexión"); }
    setRefundBusy(false);
  };
  const [forceBusy, setForceBusy] = useState(false);
  const [posBusy, setPosBusy] = useState(false);
  const [relBusy, setRelBusy] = useState(false);
  const items = Array.isArray(order.items) ? order.items : [];
  const actions = NEXT_ACTIONS[order.status] ?? [];
  const main = primaryAction(order);
  // Transferencia: el local confirma a mano cuando le llega el comprobante.
  const [transfPagada, setTransfPagada] = useState(false);
  const [transfBusy, setTransfBusy] = useState(false);
  const pay = payInfo(transfPagada ? { ...order, paymentStatus: "paid" } : order);
  const porConfirmarTransf = !transfPagada && order.paymentMethod === "transferencia" && !order.paymentGateway && order.paymentStatus !== "paid" && order.paymentStatus !== "refunded" && order.paymentStatus !== "partial_refund" && order.status !== "CANCELLED";
  const confirmarTransf = async () => {
    setTransfBusy(true);
    try {
      const r = await fetch("/api/panel/ecommerce/pago-recibido", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: order.restaurantId, orderId: order.id }) });
      if (r.ok) setTransfPagada(true);
    } catch {}
    setTransfBusy(false);
  };
  const pf = payFailInfo(order);
  const subtotal = items.reduce((s, it) => s + (it.unitTotal ?? it.unit_price ?? 0) * it.quantity, 0);
  const canRequestCourier = uberEnabled && order.orderType === "DELIVERY" && order.status === "PREPARING" && !order.uberDeliveryId;
  const reqCourier = async () => { setCourierBusy(true); await onRequestCourier(order.id); setCourierBusy(false); };
  const act = async (s: OrderStatus) => { if (s === "CANCELLED") { setCancelOpen(true); return; } setBusy(true); await onStatusChange(order.id, s); setBusy(false); };
  const resendPos = !order.toteatOrderId;
  const timeline = Array.isArray(order.statusHistory) ? order.statusHistory.filter((h) => h.status !== "PAYMENT_LOG") : [];

  useEffect(() => { const prev = document.body.style.overflow; document.body.style.overflow = "hidden"; return () => { document.body.style.overflow = prev; }; }, []);

  // Portal al contenedor de tema (padre de .owl-main, que tiene zoom): así el panel fijo
  // no se escala ni se corta, y conserva fuentes y variables.
  if (typeof document === "undefined") return null;
  const target = document.querySelector(".theme-dark, .theme-light") ?? document.body;

  const lead = <span className="pd-st" style={{ color: STATUS_COLOR[order.status], background: `${STATUS_COLOR[order.status]}14`, padding: "5px 10px", borderRadius: 999 }}><i style={{ background: STATUS_COLOR[order.status] }} />{STATUS_LABEL[order.status]}</span>;
  const secondary = actions.filter((a) => a.status !== "CANCELLED" && a.status !== main?.status);
  const canCancel = actions.some((a) => a.status === "CANCELLED");

  const footer = actions.length > 0 ? (
    cancelOpen ? (
      <div className="pd-cancel">
        <p>{order.status === "PENDING" ? "Rechazar" : "Anular"} pedido {num(order)}</p>
        <input autoFocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Motivo (requerido)" className="pd-inp" />
        <div className="row">
          <Btn onClick={() => setCancelOpen(false)}>Volver</Btn>
          <button className="pd-go" style={{ background: RED, opacity: busy || !reason.trim() ? 0.5 : 1 }} onClick={async () => { setBusy(true); await onStatusChange(order.id, "CANCELLED", reason.trim()); setBusy(false); setCancelOpen(false); }} disabled={busy || !reason.trim()}>
            Confirmar {order.status === "PENDING" ? "rechazo" : "anulación"}
          </button>
        </div>
      </div>
    ) : (
      <div className="pd-foot">
        {canCancel && <button className="pd-rej" onClick={() => setCancelOpen(true)} disabled={busy}>{order.status === "PENDING" ? "Rechazar" : "Anular"}</button>}
        <button className="pd-icb" onClick={onPrint} title="Imprimir comanda" aria-label="Imprimir comanda"><Printer /></button>
        {secondary.map((a) => <Btn key={a.status} onClick={() => act(a.status)} disabled={busy} style={{ height: 46 }}>{a.label}</Btn>)}
        {main && <button className="pd-go" style={{ background: actionColor(main.status) }} onClick={() => act(main.status)} disabled={busy}>{busy ? "Guardando…" : main.label}{!busy && <ArrowRight />}</button>}
      </div>
    )
  ) : (
    <div className="pd-foot"><Btn kind="pri" onClick={onPrint} className="pd-wide"><Printer /> Reimprimir comanda</Btn></div>
  );

  return createPortal(
    <div className="q pd pd-det">
      <Panel open onClose={onClose} lead={lead} title={<>Pedido <span className="mono">{num(order)}</span></>} footer={footer}>
        <div className="pd-dsec">
          <p style={{ margin: "0 0 10px", color: "var(--ink3)", fontSize: 13 }}>{fmtFull(order.createdAt)} · {order.fromApp ? "Desde la app" : "Desde la web"}</p>
          {isScheduledWaiting(order) && <div className="pd-alert sched" style={{ marginBottom: 10, display: "flex", alignItems: "center", gap: 8 }}><CalendarClock size={16} /> <span><b>Programado</b> para {cuandoProgramado(order.scheduledFor!)}. Entra a cocina a esa hora.</span></div>}
          {order.scheduledFor && order.scheduledReleasedAt && <div className="pd-alert sched" style={{ marginBottom: 10 }}>Era programado para {cuandoProgramado(order.scheduledFor)} · ya liberado a cocina.</div>}
          <div className="pd-cli">
            <b>{order.customerName || "Cliente"}</b>
            {order.customerPhone && <p><Phone /> <a href={`tel:${order.customerPhone}`}>{order.customerPhone}</a></p>}
            {order.customerEmail && <p style={{ overflow: "hidden" }}><Mail /> <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{order.customerEmail}</span></p>}
            <p>{order.orderType === "DELIVERY" ? <><MapPin /> <span>Delivery{order.deliveryAddress ? ` · ${order.deliveryAddress}` : ""}</span></> : <><Store /> Retiro en tienda</>}</p>
          </div>
        </div>

        <div className="pd-dsec">
          <h4>Productos</h4>
          {items.map((it, i) => (
            <div key={i} className="pd-dit">
              <p><b>{it.quantity}×</b>{it.dishName || it.name}{it.selectedOptions?.length ? <small>{juntarOpciones(it.selectedOptions.map((o) => o.optionName))}</small> : null}{it.comment || it.notes ? <small className="nota">Nota: {it.comment || it.notes}</small> : null}</p>
              <span>{fmt((it.unitTotal ?? it.unit_price ?? 0) * it.quantity)}</span>
            </div>
          ))}
          {items.length === 0 && <p style={{ color: "var(--ink3)", margin: 0 }}>Sin productos.</p>}
          <div className="pd-tot">
            {order.total !== subtotal && <div><span>Subtotal</span><span>{fmt(subtotal)}</span></div>}
            {(order.deliveryFee ?? 0) > 0 && <div><span>Despacho</span><span>{fmt(order.deliveryFee!)}</span></div>}
            {(order.discount ?? 0) > 0 && <div style={{ color: "var(--amber-ink)" }}><span>Descuento{order.couponCode ? ` (${order.couponCode})` : ""}</span><span>−{fmt(order.discount!)}</span></div>}
            <div className="big"><span>Total</span><span>{fmt(order.total)}</span></div>
            <div><span>Pago</span><span className={`pd-tag ${pay.tone}`} style={{ fontFamily: "inherit" }}>{PAY_LABEL[order.paymentMethod] || order.paymentMethod} · {pay.label}</span></div>
            {porConfirmarTransf && <div style={{ justifyContent: "flex-end" }}><button onClick={confirmarTransf} disabled={transfBusy} style={{ background: "#FEAC01", color: "#fff", border: 0, borderRadius: 10, padding: "8px 14px", fontWeight: 700, fontSize: 13, cursor: "pointer", whiteSpace: "nowrap", opacity: transfBusy ? 0.6 : 1 }}>{transfBusy ? "Guardando…" : "Recibí la transferencia"}</button></div>}
            {pf && <div style={{ color: RED, fontSize: 12.5, justifyContent: "flex-end", textAlign: "right" }}><span><b>{pf.title}</b>{pf.detail ? <span style={{ color: "var(--ink3)" }}> · {pf.detail}</span> : null}</span></div>}
          </div>
          {showWebpayToken && (order.webpayToken || order.webpayBuyOrder) && (
            <div style={{ marginTop: 12, paddingTop: 10, borderTop: "1px solid var(--line)" }}>
              <h4 style={{ margin: 0 }}>Transacción Webpay</h4>
              {order.webpayBuyOrder && <div className="pd-kv"><span>Orden de compra</span><span style={{ display: "flex", gap: 6, minWidth: 0 }}><code>{order.webpayBuyOrder}</code><button onClick={() => copyText(order.webpayBuyOrder!, "buy")} title="Copiar" style={{ color: copied === "buy" ? GREEN : undefined }}><Copy /></button></span></div>}
              {order.webpayToken && <div className="pd-kv"><span>Token</span><span style={{ display: "flex", gap: 6, minWidth: 0 }}><code>{order.webpayToken}</code><button onClick={() => copyText(order.webpayToken!, "token")} title="Copiar" style={{ color: copied === "token" ? GREEN : undefined }}><Copy /></button></span></div>}
              {copied && <p style={{ fontSize: 12, color: GREEN, margin: "4px 0 0", textAlign: "right" }}>¡Copiado!</p>}
            </div>
          )}
          {/* Devolución de dinero (Webpay): para CUALQUIER pedido Webpay pagado con token. */}
          {order.paymentStatus === "paid" && order.paymentGateway === "webpay" && order.webpayToken && (
            <div style={{ marginTop: 12, paddingTop: 10, borderTop: "1px solid var(--line)" }}>
              <h4 style={{ margin: "0 0 8px" }}>Devolución de dinero (Webpay)</h4>
              <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                <input value={refundAmount} onChange={(e) => setRefundAmount(e.target.value.replace(/\D/g, ""))} inputMode="numeric" disabled={refundDebitOnly} placeholder={refundDebitOnly ? "Solo total (débito)" : `Monto (máx ${order.total})`} className="pd-inp" style={{ flex: "1 1 140px", width: "auto", opacity: refundDebitOnly ? 0.5 : 1 }} />
                <Btn onClick={() => { setConfirmWord(""); setConfirmRefund({ amount: Number(refundAmount) }); }} disabled={refundDebitOnly || refundBusy || !refundAmount || Number(refundAmount) <= 0 || Number(refundAmount) >= order.total} title={refundDebitOnly ? "Débito/prepago: Transbank solo permite devolución total" : undefined}>Parcial</Btn>
                <button className="pd-rej" onClick={() => { setConfirmWord(""); setConfirmRefund({}); }} disabled={refundBusy}>Total</button>
              </div>
              {refundDebitOnly && <p className="q-note">Pago con débito/prepago: Transbank solo permite <b>devolución total</b>.</p>}
              {refundMsg && <p style={{ fontSize: 13, margin: "6px 0 0", color: refundMsg.startsWith("✓") ? GREEN : RED }}>{refundMsg}</p>}
            </div>
          )}
        </div>

        {(order.notes || order.cancellationReason || order.toteatOrderId || order.posError) && (
          <div className="pd-dsec" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {order.notes && <div className="pd-alert note">📝 {order.notes}</div>}
            {order.cancellationReason && <div className="pd-alert dn">Motivo de anulación: {order.cancellationReason}</div>}
            {order.toteatOrderId && <div className="pd-alert ok">Enviado al POS (Toteat #{order.toteatOrderId})</div>}
            {order.posError && <div className="pd-alert dn">⚠️ Error POS: {order.posError}</div>}
          </div>
        )}

        {hasRealCourier(order.courier) && (
          <div className="pd-dsec"><h4>Repartidor</h4><CourierCard courier={order.courier!} mapsKey={mapsKey} dropoff={order.deliveryLat != null && order.deliveryLng != null ? { lat: order.deliveryLat, lng: order.deliveryLng } : null} /></div>
        )}

        <div className="pd-dsec">
          <h4>Herramientas</h4>
          <div className="pd-tools2">
            <a href={`/pedido/${order.id}`} target="_blank" rel="noopener noreferrer" className="q-btn q-ghost"><ExternalLink /> Seguimiento</a>
            <Btn onClick={onPrint}><Printer /> Imprimir comanda</Btn>
            {resendPos && <Btn onClick={async () => { setPosBusy(true); await onResendPos(order.id); setPosBusy(false); }} disabled={posBusy}>{posBusy ? "Enviando…" : "Reenviar a Toteat"}</Btn>}
            {isScheduledWaiting(order) && <Btn onClick={async () => { if (!confirm("¿Saltar la programación y enviar el pedido a cocina ahora? Dejará de ser programado.")) return; setRelBusy(true); await onReleaseScheduled(order.id); setRelBusy(false); }} disabled={relBusy} style={{ color: "var(--purple)" }}><CalendarClock /> {relBusy ? "Liberando…" : "Saltar programado"}</Btn>}
            {canRequestCourier && <Btn onClick={reqCourier} disabled={courierBusy}><Bike /> {courierBusy ? "Solicitando…" : "Repartidor (Uber)"}</Btn>}
          </div>
        </div>

        {timeline.length > 0 && (
          <div className="pd-dsec">
            <h4>Línea de tiempo</h4>
            <div className="pd-tl">
              {timeline.map((h, i) => (
                <div key={i}>
                  <span style={{ color: STATUS_COLOR[h.status as OrderStatus] || "var(--ink2)", fontWeight: 600 }}>{STATUS_LABEL[h.status as OrderStatus] || h.status}</span>
                  <span>{new Date(h.ts).toLocaleString("es-CL", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "America/Santiago" })}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Pruebas: forzar cualquier estado (al final y colapsado) */}
        <div className="pd-dsec">
          <div className="pd-test">
            <button onClick={() => setTestOpen((v) => !v)}>Pruebas · forzar estado {testOpen ? "▲" : "▼"}</button>
            {testOpen && (
              <>
                <p className="q-note">Fija cualquier estado (incluso retroceder) para re-probar notificaciones sin crear pedidos nuevos.</p>
                <div className="st">
                  {(["PENDING", "ACCEPTED", "PREPARING", "READY", "IN_DELIVERY", "DONE", "CANCELLED"] as OrderStatus[]).map((s) => (
                    <button key={s} disabled={forceBusy || s === order.status}
                      onClick={async () => { setForceBusy(true); await onForceStatus(order.id, s); setForceBusy(false); }}
                      style={{ boxShadow: `inset 0 0 0 1px ${STATUS_COLOR[s]}`, background: s === order.status ? STATUS_COLOR[s] : "#fff", color: s === order.status ? "#fff" : STATUS_COLOR[s], opacity: forceBusy ? 0.5 : 1 }}>
                      {STATUS_LABEL[s]}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      </Panel>

      {confirmRefund && (() => {
        const isTotal = confirmRefund.amount === undefined;
        const rawAmount = confirmRefund.amount;
        const amt = isTotal ? order.total : (rawAmount ?? 0);
        const ok = confirmWord.trim().toUpperCase() === "REEMBOLSO";
        return (
          <div className="pd-ov" onMouseDown={(e) => { if (e.target === e.currentTarget && !refundBusy) setConfirmRefund(null); }}>
            <div className="pd-box" role="dialog" aria-modal="true">
              <div className="pd-box-h"><h3>Confirmar devolución {isTotal ? "total" : "parcial"}</h3><button className="q-btn q-ghost q-ico" onClick={() => setConfirmRefund(null)} aria-label="Cerrar"><X /></button></div>
              <p>Se devolverán <b>{fmt(amt)}</b> al cliente por Webpay{isTotal ? " (monto total del pedido)" : ""}.</p>
              <p style={{ color: RED, margin: "0 0 14px" }}>Esta acción es inmediata y no se puede deshacer.</p>
              <label style={{ display: "block", fontSize: 13, color: "var(--ink3)", fontWeight: 600, marginBottom: 6 }}>Para confirmar, escribe <b style={{ color: "var(--ink)" }}>REEMBOLSO</b>:</label>
              <input autoFocus value={confirmWord} onChange={(e) => setConfirmWord(e.target.value)} placeholder="REEMBOLSO" className="pd-inp" style={{ marginBottom: 16, textTransform: "uppercase" }} />
              <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
                <Btn onClick={() => setConfirmRefund(null)} disabled={refundBusy}>Cancelar</Btn>
                <button className="pd-go" onClick={async () => { await doRefund(rawAmount); setConfirmRefund(null); }} disabled={!ok || refundBusy} style={{ background: ok ? RED : "#D6D3CD" }}>{refundBusy ? "Devolviendo…" : `Sí, devolver ${fmt(amt)}`}</button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>,
    target,
  );
}
