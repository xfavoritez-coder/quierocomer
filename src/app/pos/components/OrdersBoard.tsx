'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { SALDO_DELIVERY_VISIBLE } from "@/lib/saldoDelivery";
import CouponDiscountRow from './CouponDiscountRow'
import { setRestaurantId, setUserId } from '@/lib/pos'
import { usePosCash } from '@/lib/pos/cashApi'
import type { PaymentMethod } from '@/lib/pos'
import { getBridgeStatus, printKitchenComanda, printBoletaForOrder, printPrecuenta, buildPrecuentaEscpos, printPrecuentaMulti, buildPrecuentaEscposMulti, printComprobante, buildComprobanteEscpos, type ComprobantePayload } from '@/lib/pos/bridge'
import { usePosNav } from '../lib/usePosNav'
import { usePosFeatures } from '../lib/usePosFeatures'
import { usePosRestaurant } from '../lib/usePosRestaurant'
import { useIsDesktop } from '../lib/useIsDesktop'
import { LiveClock, FrozenClock } from './OrderClock'
import DelifastTracking, { DelifastStatusPill } from './DelifastTracking'
import UberTracking from './UberTracking'
import UberDirectTracking, { isUberDirectCourier, UberDirectStatusPill } from './UberDirectTracking'
import PedidosYaTracking, { PedidosYaStatusPill } from './PedidosYaTracking'
import { playDelifastWarning } from '../lib/orderSound'
import { supabase } from '@/lib/supabase'
import { CustomerOrdersContent } from './CustomerOrdersDrawer'
import { fetchCompartido } from '@/lib/pos/fetchCompartido'

type OrderType = 'retiro' | 'delivery' | 'todos'

// Paleta de cobro: ámbar = pendiente (estado normal), rojo = advertencia al
// intentar avanzar sin cobrar. El rojo es transitorio y descartable.
const AMBER = '#f59e0b'
const RED = '#dc2626'

const TEST_USER_ID = 'pos-garzon'

interface BranchInfo { id: string; name: string; branchName?: string | null }

const METHODS: { id: PaymentMethod; label: string }[] = [
  { id: 'efectivo', label: 'Efectivo' },
  { id: 'debito', label: 'Débito' },
  { id: 'credito', label: 'Crédito' },
  { id: 'transferencia', label: 'Transferencia' },
  { id: 'webpay', label: 'Webpay' },
]

interface PosOrderLite {
  id: string
  dailyNumber?: number | null
  orderReference?: string | null
  externalId?: string | null
  customerName: string
  customerEmail?: string | null
  customerPhone: string
  addressLine: string
  tableLabel?: string | null
  saleType: string
  isDelivery: boolean
  opsStage: string
  opsReadyForDeliveryAt?: string | null
  totalAmount: number
  paidAmount: number
  tipAmount: number
  changeAmount: number
  deliveryFee: number
  discountAmount?: number | null
  couponCode?: string | null  // cupón usado (enriquecido desde el pedido online)
  customerNote?: string | null  // nota libre del cliente ("Notas" del checkout) → comanda de cocina
  vendorName?: string | null
  items: unknown
  createdAt: string
  rawPayload?: unknown
  delifastVentaId?: string | null
  delifastTracking?: unknown  // tracking Delifast ya persistido (para pintar el pill al instante)
  posStatus?: string | null
  uberDeliveryId?: string | null
  pyaShippingId?: string | null
  courier?: unknown
  trackingToken?: string | null  // token de la página pública /track/<token> (vista del cliente)
  assignedTo?: string | null       // nombre del repartidor PROPIO (app QuieroComer Delivery)
  assignedDriverId?: string | null // id del repartidor propio asignado
  opsDeliveredAt?: string | null
  cashSessionId?: string | null   // caja del cobro (la API devuelve la fila completa)
  boletaDteId?: string | null     // boleta electrónica emitida al cobrar
  boletaFolio?: number | null
  _branchId?: string  // set internally in multi-branch mode
}

const clp = (n: number) => '$' + (Math.round(n) || 0).toLocaleString('es-CL')
const toName = (s: string) => s.trim().replace(/\S+/g, w => w[0].toUpperCase() + w.slice(1).toLowerCase())
// Venta rápida: nombre almacenado puede ser "Rápida #N" (formato viejo) o
// "Venta rápida #N" (nuevo). Siempre mostramos "Venta rápida #N" sin pasar por
// toName (que capitalizaría "rápida" a "Rápida").
const displayName = (s: string) => {
  const m = s.trim().match(/^(Venta\s+)?[Rr][aá]pida\s+#(\d+)$/i)
  if (m) return `Venta rápida #${m[2]}`
  return toName(s)
}

function cleanAddr(addr: string): string {
  return addr
    .replace(/,?\s*chile\b/gi, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/,\s*$/g, '')
    .trim()
}

function fmtTimeAmPm(d: string) {
  return new Intl.DateTimeFormat('es-CL', {
    timeZone: 'America/Santiago',
    hour: '2-digit', minute: '2-digit', hour12: true,
  }).format(new Date(d))
    .toLowerCase()
    .replace(/\s*p\.\s*m\.?/i, ' p.m.')
    .replace(/\s*a\.\s*m\.?/i, ' a.m.')
}

const STAGE_LABEL: Record<string, string> = {
  preparing: 'En preparación',
  ready: 'Listo',
  out_for_delivery: 'En reparto',
  delivered: 'Entregado',
}

const STAGE_COLOR: Record<string, string> = {
  preparing: '#f59e0b',
  ready: '#16a34a',
  out_for_delivery: '#3b82f6',
  delivered: '#4b5563',
}

// ¿Es un pedido de mesa (consumo en el local)?
function isDineInOrder(o: { isDelivery?: boolean; saleType?: string | null }): boolean {
  const deliv = !!o.isDelivery || o.saleType === 'delivery'
  return !deliv && (o.saleType === 'dine-in' || o.saleType === 'dinein')
}

// Grupos de la vista "agrupada por estado" (en orden de aparición). 'accepted' =
// cualquier etapa previa a preparación (new/confirmed/accepted/pending/…).
const BOARD_GROUPS: { key: string; label: string; color: string; match: (stage: string) => boolean }[] = [
  { key: 'accepted', label: 'Aceptado', color: '#8b5cf6', match: s => !['preparing', 'ready', 'out_for_delivery', 'delivered'].includes(s) },
  { key: 'preparing', label: 'En preparación', color: STAGE_COLOR.preparing, match: s => s === 'preparing' },
  { key: 'ready', label: 'Listo', color: STAGE_COLOR.ready, match: s => s === 'ready' },
  { key: 'out_for_delivery', label: 'En reparto', color: STAGE_COLOR.out_for_delivery, match: s => s === 'out_for_delivery' },
  { key: 'delivered', label: 'Entregado', color: STAGE_COLOR.delivered, match: s => s === 'delivered' },
]

// Cabecera de cada grupo en la vista agrupada: punto de color + etiqueta + conteo.
function GroupHeader({ color, label, count }: { color: string; label: string; count: number }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '2px 2px 10px' }}>
      <span style={{ width: 9, height: 9, borderRadius: 3, background: color, flexShrink: 0 }} />
      <span style={{ fontFamily: 'var(--sans)', fontWeight: 800, fontSize: 13, color: 'var(--ink)', textTransform: 'uppercase', letterSpacing: '.04em' }}>{label}</span>
      <span style={{ fontFamily: 'var(--mono)', fontSize: 12, fontWeight: 700, color: 'var(--ink-3)', background: 'var(--sunk)', border: '1px solid var(--line)', borderRadius: 999, padding: '1px 8px' }}>{count}</span>
    </div>
  )
}

function nextAction(stage: string, isDelivery: boolean, delifastVentaId?: string | null, isDineIn?: boolean, mesaReadyButton?: boolean, hasExternalCourier?: boolean): { label: string; stage: string } | null {
  // Mesas (dine-in): se cierran al cobrar, sin flujo de estados. Solo muestran el
  // botón "Listo" (señal a cocina, no cambia el estado visible) si el local lo activa
  // en Config → Pedidos (mesaReadyButton); y solo mientras está en preparación.
  if (isDineIn) return mesaReadyButton && stage === 'preparing' ? { label: 'Listo', stage: 'ready' } : null
  if (stage === 'preparing') return { label: 'Listo', stage: 'ready' }
  // Delivery con repartidor asignado (Delifast / Uber Direct / PedidosYa): el
  // repartidor marca "en reparto" y "entregado" → no mostramos botón de avance.
  const courierHandles = isDelivery && (!!delifastVentaId || !!hasExternalCourier)
  if (stage === 'ready' && courierHandles) return null
  if (stage === 'ready' && isDelivery) return { label: 'Enviado a reparto', stage: 'out_for_delivery' }
  if (stage === 'ready' && !isDelivery) return { label: 'Entregado', stage: 'delivered' }
  if (stage === 'out_for_delivery' && courierHandles) return null
  if (stage === 'out_for_delivery') return { label: 'Entregado', stage: 'delivered' }
  return null
}

function prevAction(stage: string): { label: string; stage: string } | null {
  if (stage === 'ready') return { label: 'Volver a preparación', stage: 'preparing' }
  if (stage === 'out_for_delivery') return { label: 'Volver a listo', stage: 'ready' }
  return null
}

// Pagado si lo abonado cubre el total. El guard evita tratar una mesa vacía
// (total 0, sin descuento) como pagada; un pedido con cortesía / 100% de descuento
// tiene total 0 pero discountAmount > 0, así que cuenta como pagado.
const isPaid = (o: PosOrderLite) => o.paidAmount >= o.totalAmount && (o.totalAmount > 0 || (o.discountAmount || 0) > 0)

// Extrae los nombres de las opciones/modificadores elegidos de un ítem, soportando
// las dos formas en que se guardan (array de strings del espejo, o de objetos
// {value}/{optionName}/{name} del OnlineOrder).
function itemOptions(o: Record<string, unknown>): string[] {
  const raw = (o.options ?? o.selectedOptions ?? o.modifiers) as unknown
  if (!Array.isArray(raw)) return []
  return raw
    .map((x) => (typeof x === 'string' ? x : String((x as Record<string, unknown>)?.value ?? (x as Record<string, unknown>)?.optionName ?? (x as Record<string, unknown>)?.name ?? '')))
    .map((s) => s.trim())
    .filter(Boolean)
}

type ItemLine = { name: string; qty: number; price: number; options: string[]; note: string; courtesy: boolean; courtesyReason: string; idx: number; seat: number | null }
function itemLines(items: unknown): ItemLine[] {
  if (!Array.isArray(items)) return []
  return items.map((it, idx) => {
    const o = (it || {}) as Record<string, unknown>
    const name = String(o.name ?? o.productName ?? o.title ?? o.description ?? 'Ítem')
    const qty = Number(o.quantity ?? o.qty ?? o.cantidad ?? 1) || 1
    // Intentar extraer precio unitario de los distintos formatos (Toteat, QC, legacy)
    let price = 0
    if (Number(o.unitPriceAfterTax) > 0) price = Number(o.unitPriceAfterTax)
    else if (Number(o.unitPrice) > 0) price = Number(o.unitPrice)
    else if (Number(o.unit_price) > 0) price = Number(o.unit_price)
    else if (Number(o.price) > 0) price = Number(o.price)
    else if (Number(o.precio) > 0) price = Number(o.precio)
    // amountAfterTax y netPrice son totales de línea → dividir por qty
    else if (Number(o.amountAfterTax) > 0) price = Math.round(Number(o.amountAfterTax) / qty)
    else if (Number(o.netPrice) > 0) price = Math.round(Number(o.netPrice) / qty)
    else if (Number(o.unitTotal) > 0) price = Number(o.unitTotal)
    else if (Number(o.amount) > 0) price = Math.round(Number(o.amount) / qty)
    else if (Number(o.total) > 0) price = Math.round(Number(o.total) / qty)
    const note = String(o.note ?? o.comment ?? '').trim()
    const courtesy = o.courtesy === true
    const courtesyReason = String(o.courtesyReason ?? '').trim()
    // Cuentas por cliente (mesa): nº de comensal del ítem (null = compartido).
    const seat = Number(o.seat) > 0 ? Math.round(Number(o.seat)) : null
    return { name, qty, price, options: itemOptions(o), note, courtesy, courtesyReason, idx, seat }
  })
}

// ── Comprobante de pago (NO fiscal) ─────────────────────────────────
// Se imprime al cobrar si el local lo activó (Configuración del POS › Impresión ›
// «Comprobante de pago al cobrar») y a pedido desde el detalle de un pedido pagado.
// Va por el agente local de ESTE equipo; si no tiene, se reenvía por el servidor
// a la impresora de caja (misma vía que la precuenta).
const PAY_LABELS: Record<string, string> = { efectivo: 'Efectivo', debito: 'Débito', credito: 'Crédito', transferencia: 'Transferencia', webpay: 'Webpay', tarjeta: 'Tarjeta', mercadopago: 'Mercado Pago', flow: 'Flow' }
const payLabelOf = (k: string, labels?: { key: string; label: string }[]) =>
  labels?.find(x => x.key === k)?.label ?? PAY_LABELS[k] ?? (k ? k.charAt(0).toUpperCase() + k.slice(1) : 'Pago')
type PagoComprobante = {
  preDiscTotal: number                 // cuenta antes del descuento de caja (sin propina)
  discount: number                     // descuento aplicado al cobrar
  discountLabel?: string               // "Descuento 10%"
  tip: number
  parts: { method: string; amount: number; received?: number }[]
  change: number                       // vuelto
  at?: string                          // ISO del cobro (reimpresión); sin él, ahora
}
// Datos del cobro guardado en el pedido (rawPayload.posPayment). null si no se cobró en caja.
function pagoGuardado(order: PosOrderLite): PagoComprobante | null {
  const rp = (order.rawPayload && typeof order.rawPayload === 'object' && !Array.isArray(order.rawPayload)) ? (order.rawPayload as Record<string, unknown>) : {}
  const pp = rp.posPayment as { method?: string; parts?: { method?: string; amount?: number; received?: number }[]; received?: number; tip?: number; discount?: number; change?: number; at?: string } | undefined
  if (!pp || typeof pp !== 'object') return null
  const discount = Math.max(0, Math.round(Number(pp.discount) || 0))
  const tip = Math.max(0, Math.round(Number(pp.tip ?? order.tipAmount) || 0))
  const parts = Array.isArray(pp.parts) && pp.parts.length
    ? pp.parts.map(p => ({ method: String(p.method || ''), amount: Math.round(Number(p.amount) || 0), received: Math.round(Number(p.received) || 0) }))
    : pp.method && pp.method !== 'descuento' ? [{ method: String(pp.method), amount: Math.round(order.paidAmount || 0) + tip, received: Math.round(Number(pp.received) || 0) }] : []
  return { preDiscTotal: Math.round(order.totalAmount || 0) + discount, discount, tip, parts, change: Math.max(0, Math.round(Number(pp.change ?? order.changeAmount) || 0)), at: pp.at }
}
async function imprimirComprobantePago(order: PosOrderLite, rid: string, pago: PagoComprobante, labels?: { key: string; label: string }[]): Promise<{ ok: boolean; error?: string }> {
  try {
    const info = await fetch(`/api/pos/restaurant?id=${rid}`, { cache: 'no-store' }).then(r => r.ok ? r.json() : null).catch(() => null)
    const rp = (order.rawPayload && typeof order.rawPayload === 'object' && !Array.isArray(order.rawPayload)) ? (order.rawPayload as Record<string, any>) : {}
    const isDineIn = order.saleType === 'dine-in' || order.saleType === 'dinein' || !!order.tableLabel
    const isDelivery = order.isDelivery || order.saleType === 'delivery'
    const lines = itemLines(order.items)
    const fee = isDelivery ? Math.max(0, Math.round(order.deliveryFee || 0)) : 0
    const gross = lines.filter(l => !l.courtesy).reduce((s, l) => s + (l.price || 0) * l.qty, 0) + fee
    const other = gross > pago.preDiscTotal ? gross - pago.preDiscTotal : 0 // cupón u otro descuento que ya traía el pedido
    const t = order.tableLabel || ''
    const fecha = pago.at ? new Date(pago.at).toLocaleString('es-CL', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).replace(',', '') : undefined
    const payload: ComprobantePayload = {
      jobId: `${order.id}-comprobante-${Date.now()}`,
      localName: info?.name || undefined,
      localAddress: [info?.address, info?.commune].filter(Boolean).join(', ') || undefined,
      orderRef: order.orderReference ?? (order.dailyNumber != null ? String(order.dailyNumber) : order.id.slice(-6)),
      orderKind: isDineIn ? (t ? (/^\d+$/.test(t) ? `Mesa ${t}` : t) : 'Mesa') : isDelivery ? 'Delivery' : 'Retiro',
      customer: !isDineIn && order.customerName ? displayName(order.customerName) : undefined,
      garzon: isDineIn ? (rp.mesa?.garzon as string | undefined) || undefined : undefined,
      fecha,
      items: lines.map(l => ({ quantity: l.qty, name: l.name, total: (l.price || 0) * l.qty, courtesy: l.courtesy })),
      deliveryFee: fee,
      subtotal: other > 0 ? gross : pago.preDiscTotal,
      otherDiscount: other,
      discount: pago.discount,
      discountLabel: pago.discountLabel,
      tip: pago.tip,
      total: Math.max(0, pago.preDiscTotal - pago.discount) + pago.tip,
      payments: pago.parts.filter(p => p.amount > 0).map(p => ({ label: payLabelOf(p.method, labels), amount: p.method === 'efectivo' && (p.received || 0) > p.amount ? (p.received || 0) : p.amount })),
      change: pago.change,
    }
    const status = await getBridgeStatus()
    if (status.ok) return await printComprobante(payload)
    const onlineId = order.externalId?.startsWith('oo-') ? order.externalId.slice(3) : null
    if (!onlineId) return { ok: false, error: 'Este equipo no tiene el agente de impresión' }
    const res = await fetch('/api/panel/ecommerce/print-reenqueue', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ restaurantId: rid, id: onlineId, comprobanteEscpos: buildComprobanteEscpos(payload) }),
    })
    const d = await res.json().catch(() => ({}))
    return res.ok ? { ok: true } : { ok: false, error: d.error || `HTTP ${res.status}` }
  } catch {
    return { ok: false, error: 'No se pudo imprimir el comprobante' }
  }
}

// Guarda compartida: antes de marcar "Entregado" un pedido de delivery, verifica
// con Delifast que realmente se entregó. SOLO corre en locales con Delifast
// integrado (delifastEnabled); los demás marcan entregado sin fricción. Si
// Delifast aún no lo reporta entregado, pide confirmación. Fail-open ante errores.
async function confirmDeliveredIfNeeded(restaurantId: string, order: PosOrderLite, delifastEnabled: boolean): Promise<boolean> {
  if (!delifastEnabled) return true
  const isDelivery = order.isDelivery || order.saleType === 'delivery'
  if (!isDelivery) return true
  try {
    const res = await fetch(`/api/pos/delivery-tracking?restaurantId=${restaurantId}&posOrderId=${order.id}`, { cache: 'no-store' })
    const d = await res.json()
    const tr = d?.tracking
    if (d?.configured && tr && !tr.timeline?.entregado) {
      return window.confirm('El repartidor aún no ha entregado este pedido según Delifast. ¿Marcar entregado de todas formas?')
    }
  } catch { /* sin verificación → se permite */ }
  return true
}

function OrderTimer({ order, isRetiro: _isRetiro, icon = true, style }: { order: PosOrderLite; isRetiro: boolean; icon?: boolean; style?: React.CSSProperties }) {
  return <LiveClock since={order.createdAt} icon={icon} style={style} />
}

// ── Order card ──────────────────────────────────────────────────────

// ── Solicitar repartidor externo (Uber Direct / PedidosYa) desde una tarjeta del POS ──
// Reutiliza los endpoints /api/panel/ecommerce/pos-orders/{uber,pedidosya} (cotiza,
// solicita y cobra del saldo para delivery). Se muestra solo en pedidos DELIVERY
// en preparación/listo sin repartidor asignado, si el local tiene el courier activo.
function PosCourierActions({ order, restaurantId, uberEnabled, pedidosyaEnabled, onChanged }: {
  order: PosOrderLite; restaurantId: string; uberEnabled: boolean; pedidosyaEnabled: boolean; onChanged: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [quoting, setQuoting] = useState(false)
  type Quote = { fee: number | null; surcharge: number; total: number; durationMin: number | null; quoteId: string | null; balance: number; sufficient: boolean; exempt: boolean }
  const [quote, setQuote] = useState<Quote | null>(null)
  const isDelivery = order.isDelivery || order.saleType === 'delivery'
  const hasUber = !!order.uberDeliveryId
  const hasPya = !!order.pyaShippingId
  const hasCourier = hasUber || hasPya
  const stageOk = order.opsStage === 'preparing' || order.opsStage === 'ready'
  const canceled = order.posStatus === 'canceled'

  async function reqUber() {
    setQuoting(true)
    try {
      const q = await fetch(`/api/panel/ecommerce/pos-orders/uber?restaurantId=${restaurantId}&id=${order.id}`).then(r => r.json()).catch(() => null)
      if (!q || q.error) { window.alert(q?.error || 'No se pudo cotizar el despacho Uber'); return }
      setQuote({ fee: q.fee ?? null, surcharge: q.surcharge ?? 0, total: q.total ?? (q.fee ?? 0), durationMin: q.durationMin ?? null, quoteId: q.quoteId ?? null, balance: q.balance ?? 0, sufficient: q.sufficient !== false, exempt: q.exempt === true })
    } catch { window.alert('Error de conexión al cotizar') } finally { setQuoting(false) }
  }
  async function confirmUber() {
    if (!quote) return
    setBusy(true)
    try {
      const r = await fetch('/api/panel/ecommerce/pos-orders/uber', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ restaurantId, id: order.id, quoteId: quote.quoteId, fee: quote.fee }) })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) { window.alert(d.error || 'No se pudo solicitar Uber'); return }
      setQuote(null); onChanged()
    } catch { window.alert('Error de conexión') } finally { setBusy(false) }
  }
  async function reqPya() {
    if (!window.confirm('¿Solicitar un repartidor de PedidosYa para este pedido?')) return
    setBusy(true)
    try {
      const r = await fetch('/api/panel/ecommerce/pos-orders/pedidosya', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ restaurantId, id: order.id }) })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) { window.alert(d.error || 'No se pudo solicitar PedidosYa'); return }
      onChanged()
    } catch { window.alert('Error de conexión') } finally { setBusy(false) }
  }
  async function cancel() {
    if (!window.confirm('¿Cancelar el repartidor de este pedido?')) return
    setBusy(true)
    try {
      const path = hasUber ? 'uber' : 'pedidosya'
      const r = await fetch(`/api/panel/ecommerce/pos-orders/${path}?restaurantId=${restaurantId}&id=${order.id}`, { method: 'DELETE' })
      if (!r.ok) { const d = await r.json().catch(() => ({})); window.alert(d.error || 'No se pudo cancelar'); return }
      onChanged()
    } catch { window.alert('Error de conexión') } finally { setBusy(false) }
  }

  if (!isDelivery || canceled) return null

  if (hasCourier) {
    // El estado ya lo muestra el pill dedicado (UberDirect/PedidosYaStatusPill).
    // Aquí solo el botón Cancelar, y se OCULTA una vez que el pedido está en
    // reparto (el repartidor ya retiró → no se puede/ debe cancelar).
    const cStatus = (order.courier && typeof order.courier === 'object' && !Array.isArray(order.courier)) ? String((order.courier as Record<string, unknown>).status || '') : ''
    const enReparto = order.opsStage === 'out_for_delivery' || order.opsStage === 'delivered' || /picked_up|near_dropoff|dropoff|pickup_complete|completed|delivered/i.test(cStatus)
    if (enReparto) return null
    return (
      <button onClick={cancel} disabled={busy} style={{ marginLeft: 'auto', flexShrink: 0, fontSize: 12, fontWeight: 700, padding: '5px 10px', borderRadius: 8, border: '1px solid var(--line)', background: 'transparent', color: 'var(--ink-3)', cursor: busy ? 'default' : 'pointer' }}>Cancelar</button>
    )
  }

  if (!stageOk || !(uberEnabled || pedidosyaEnabled)) return null
  const bus = busy || quoting
  // Botón cuadrado de courier: logo de la marca a sangre completa, esquinas
  // redondeadas al MISMO radio que la tarjeta de pedido (14).
  const sq: React.CSSProperties = { width: 40, height: 40, padding: 0, borderRadius: 14, border: '1px solid var(--line)', cursor: bus ? 'default' : 'pointer', opacity: bus ? 0.55 : 1, overflow: 'hidden', flexShrink: 0, position: 'relative', background: 'var(--surface)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', WebkitTapHighlightColor: 'transparent' }
  const logo: React.CSSProperties = { width: '100%', height: '100%', objectFit: 'cover', display: 'block' }
  return (
    <>
      <div style={{ display: 'inline-flex', gap: 8, marginLeft: 'auto', flexShrink: 0, justifyContent: 'flex-end' }}>
        {uberEnabled && (
          <button onClick={reqUber} disabled={bus} title="Solicitar repartidor de Uber" aria-label="Solicitar repartidor de Uber" style={sq}>
            <img src="/couriers/uber-direct.png" alt="Uber" style={logo} />
            {quoting && <span className="animate-spin" style={{ position: 'absolute', width: 16, height: 16, border: '2px solid rgba(255,255,255,0.4)', borderTopColor: '#fff', borderRadius: '50%' }} />}
          </button>
        )}
        {pedidosyaEnabled && (
          <button onClick={reqPya} disabled={bus} title="Solicitar repartidor de PedidosYa" aria-label="Solicitar repartidor de PedidosYa" style={sq}>
            <img src="/couriers/pedidosya.png" alt="PedidosYa" style={logo} />
          </button>
        )}
      </div>
      {quote && <UberQuoteModal order={order} quote={quote} busy={busy} onConfirm={confirmUber} onClose={() => setQuote(null)} />}
    </>
  )
}

// Modal de cotización de Uber Direct (estilo POS QuieroComer).
function UberQuoteModal({ order, quote, busy, onConfirm, onClose }: {
  order: PosOrderLite
  quote: { fee: number | null; surcharge: number; total: number; durationMin: number | null; balance: number; sufficient: boolean; exempt?: boolean }
  busy: boolean
  onConfirm: () => void
  onClose: () => void
}) {
  const ref = order.orderReference || (order.dailyNumber != null ? `#${order.dailyNumber}` : order.customerName)
  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 16 }}>
      <div onClick={e => e.stopPropagation()} style={{ width: '100%', maxWidth: 360, background: 'var(--surface)', borderRadius: 16, padding: 22, boxShadow: '0 20px 60px rgba(0,0,0,0.3)', fontFamily: 'var(--sans)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
          <span style={{ width: 30, height: 30, borderRadius: 7, background: '#000', color: '#fff', fontSize: 15, fontWeight: 900, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>U</span>
          <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--ink)' }}>Repartidor de Uber</div>
        </div>
        <div style={{ background: 'var(--sunk)', borderRadius: 12, padding: 16, textAlign: 'center', marginBottom: 6 }}>
          <div style={{ fontSize: 12, color: 'var(--ink-3)', marginBottom: 4 }}>{quote.surcharge > 0 ? 'Total a descontar' : 'Costo del despacho'}</div>
          <div style={{ fontSize: 30, fontWeight: 900, color: 'var(--ink)', fontFamily: 'var(--mono)' }}>{quote.fee != null ? clp(quote.total) : '—'}</div>
          {quote.surcharge > 0 && quote.fee != null && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2, marginTop: 8, fontSize: 12, color: 'var(--ink-3)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Despacho (courier)</span><span>{clp(quote.fee)}</span></div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Recargo plataforma</span><span>{clp(quote.surcharge)}</span></div>
            </div>
          )}
          {quote.durationMin != null && <div style={{ fontSize: 13, color: 'var(--ink-3)', marginTop: 8 }}>🛵 Llega al local en ~{quote.durationMin} min</div>}
        </div>
        <div style={{ fontSize: 12, color: 'var(--ink-4)', textAlign: 'center', marginBottom: 12 }}>Pedido {ref}</div>
        {/* Saldo para delivery escondido por ahora (src/lib/saldoDelivery.ts). */}
        {!SALDO_DELIVERY_VISIBLE ? (
          !quote.sufficient && !quote.exempt && <div style={{ fontSize: 13, color: '#dc2626', textAlign: 'center', marginBottom: 12, fontWeight: 600 }}>Este despacho no está disponible por ahora.</div>
        ) : quote.exempt ? (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '9px 12px', borderRadius: 10, background: 'rgba(74,222,128,0.1)', marginBottom: 14 }}>
            <span style={{ fontSize: 13, color: 'var(--ink-3)' }}>Saldo para delivery</span>
            <span style={{ fontSize: 13, fontWeight: 800, color: '#16a34a' }}>No requiere saldo</span>
          </div>
        ) : (
          <>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '9px 12px', borderRadius: 10, background: quote.sufficient ? 'var(--sunk)' : 'rgba(239,68,68,0.1)', marginBottom: 14 }}>
              <span style={{ fontSize: 13, color: 'var(--ink-3)' }}>Saldo para delivery</span>
              <span style={{ fontSize: 15, fontWeight: 800, fontFamily: 'var(--mono)', color: quote.sufficient ? 'var(--ink)' : '#dc2626' }}>{clp(quote.balance)}</span>
            </div>
            {!quote.sufficient && (
              <div style={{ fontSize: 13, color: '#dc2626', textAlign: 'center', marginBottom: 12, fontWeight: 600 }}>
                Saldo insuficiente para este despacho. Recarga tu saldo para delivery.
              </div>
            )}
          </>
        )}
        <div style={{ display: 'flex', gap: 10 }}>
          <button onClick={onClose} disabled={busy} style={{ flex: 1, padding: '11px', borderRadius: 10, border: '1px solid var(--line)', background: 'transparent', color: 'var(--ink-2)', fontSize: 14, fontWeight: 700, cursor: 'pointer' }}>Cancelar</button>
          <button onClick={onConfirm} disabled={busy || !quote.sufficient} style={{ flex: 2, padding: '11px', borderRadius: 10, border: 'none', background: quote.sufficient ? '#000' : '#6b7280', color: '#fff', fontSize: 14, fontWeight: 800, cursor: busy || !quote.sufficient ? 'default' : 'pointer', opacity: busy ? 0.7 : 1 }}>
            {busy ? 'Solicitando…' : 'Solicitar repartidor'}
          </button>
        </div>
      </div>
    </div>
  )
}

function OrderCard({
  order, restaurantId, isSelected, showTypeChip, stageBusy, blocked, branchLabel, brandPills, cols = 3,
  waitTimeDriver,
  onSelect, onStageChange, onCobro, onBlock, onDismissBlock, onDelifastNoTracking,
  uberEnabled = false, pedidosyaEnabled = false, onCourierChanged, delifastPaused = false,
  delifastStuck = false, chargesEnabled = true, paymentFromToteat = false, delifastEnabled = false, mesaReadyButton = false, grouped = false,
}: {
  order: PosOrderLite
  restaurantId: string
  isSelected: boolean
  showTypeChip: boolean
  stageBusy: string | null
  blocked: boolean
  branchLabel?: string
  brandPills?: { id?: string; name: string; logoUrl?: string | null }[] | null
  cols?: 1 | 2 | 3 | 4
  waitTimeDriver: number
  onSelect: () => void
  onStageChange: (o: PosOrderLite, stage: string) => void
  onCobro: (o: PosOrderLite) => void
  onBlock: (o: PosOrderLite) => void
  onDismissBlock: () => void
  onDelifastNoTracking?: (orderId: string, noTracking: boolean) => void
  uberEnabled?: boolean
  pedidosyaEnabled?: boolean
  onCourierChanged?: () => void
  delifastPaused?: boolean
  delifastStuck?: boolean
  chargesEnabled?: boolean
  paymentFromToteat?: boolean
  delifastEnabled?: boolean
  mesaReadyButton?: boolean
  grouped?: boolean
}) {
  const isDesktop = useIsDesktop()
  // `paid` = SOLO para el flujo (avanzar/bloquear): con cobros off no se bloquea.
  const paid = isPaid(order) || !chargesEnabled
  const lines = itemLines(order.items)
  const qty = lines.reduce((s, l) => s + l.qty, 0)
  const isDelivery = order.isDelivery || order.saleType === 'delivery'
  const isDineIn = !isDelivery && (order.saleType === 'dine-in' || order.saleType === 'dinein')
  // Badge de pago: se MUESTRA solo si hay fuente de verdad de pago → cobros ON o
  // envío a Toteat ON (Toteat reporta el pago de vuelta). Si ambos OFF, no se
  // muestra nada. Cuando se muestra, refleja el estado REAL (isPaid), nunca forzado.
  const showPayment = chargesEnabled || paymentFromToteat
  const paidReal = isPaid(order)
  const isRetiro = !isDelivery && !isDineIn
  const typeLabel = isDelivery ? 'Delivery' : isDineIn ? 'Salón' : 'Retiro'
  const typeColor = isDelivery ? '#64748b' : isDineIn ? '#8b5cf6' : '#64748b'
  // Pedido de Uber Eats (puede ser delivery o retiro): pill verde adicional, sin
  // reemplazar el de tipo (delivery/retiro).
  const isUberEats = (order.vendorName || '').toLowerCase().includes('uber eats')
  // Pedido despachado por Uber Direct: lo detectamos por el courier que deja el webhook
  // (no Uber Eats, no deliveryhandroll, no PedidosYa). Muestra su propio pill y NO el de
  // Delifast (que dispararía falsa alerta de "sin motorista").
  const isUberDirectDelivery = isUberDirectCourier(order.courier)
  // Pedido de Uber Eats "por aceptar" (cuando el auto-aceptar está apagado): el POS
  // muestra Aceptar/Rechazar y oculta el avance normal hasta aceptarlo.
  const uberPendingAccept = isUberEats && !!(order.rawPayload && typeof order.rawPayload === 'object' && !Array.isArray(order.rawPayload) && (order.rawPayload as Record<string, unknown>).uberPendingAccept)
  const [uberBusy, setUberBusy] = useState(false)
  // Pedido por WhatsApp (espejo «QC-<local>-WhatsApp»): pastilla verde y, si llegó nuevo,
  // «Por confirmar» con Aceptar (rechazar se hace en el detalle, como en la tienda online).
  const isWhatsApp = /-whatsapp$/i.test((order.vendorName || '').trim())
  const waPending = isWhatsApp && !!(order.rawPayload && typeof order.rawPayload === 'object' && !Array.isArray(order.rawPayload) && (order.rawPayload as Record<string, unknown>).waPendingAccept)
  const waLink = (() => {
    let d = (order.customerPhone || '').replace(/\D/g, '')
    if (!d) return null
    if (d.length === 9 && d.startsWith('9')) d = '56' + d
    return `https://wa.me/${d}`
  })()
  const waAccept = async () => {
    setUberBusy(true)
    try {
      const r = await fetch('/api/panel/ecommerce/pos-orders', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ restaurantId: order._branchId ?? restaurantId, id: order.id, action: 'waAccept' }) })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) { window.alert(d.error || 'No se pudo aceptar'); return }
      onCourierChanged?.()
    } catch { window.alert('Error de conexión') }
    finally { setUberBusy(false) }
  }
  const uberAct = async (action: 'uberAccept' | 'reject') => {
    if (action === 'reject' && !window.confirm('¿Rechazar este pedido de Uber Eats? Se avisará a Uber y el pedido se anula.')) return
    setUberBusy(true)
    try {
      const body = action === 'uberAccept'
        ? { restaurantId, id: order.id, action: 'uberAccept' }
        : { restaurantId, id: order.id, action: 'cancel', reason: 'Rechazado en el POS', denyReason: 'KITCHEN_BUSY' }
      const r = await fetch('/api/panel/ecommerce/pos-orders', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) { window.alert(d.error || 'No se pudo procesar'); return }
      if (action === 'reject' && d.uberNotified === false) window.alert('El pedido se rechazó en el POS, pero Uber Eats no confirmó el rechazo. Revísalo en el Manager de Uber.')
      onCourierChanged?.()
    } catch { window.alert('Error de conexión') }
    finally { setUberBusy(false) }
  }
  const next = nextAction(order.opsStage, isDelivery, order.delifastVentaId, isDineIn, mesaReadyButton, !!order.uberDeliveryId || !!order.pyaShippingId)
  const busy = stageBusy === order.id
  // Cuando Delifast cancela el reparto el footer pasa a rojo aunque opsStage=ready.
  const [delifastCancelled, setDelifastCancelled] = useState(false)
  // Cuando Delifast no tiene tracking real (status vacío = "Reparto"): permitir entrega manual.
  const [delifastNoTracking, setDelifastNoTracking] = useState(false)

  // Notify board when noTracking changes & manage stuck timer
  const stuckTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => {
    if (!order.delifastVentaId) return
    onDelifastNoTracking?.(order.id, delifastNoTracking)
    if (delifastNoTracking && waitTimeDriver > 0) {
      // Check if order has ALREADY been waiting longer than waitTimeDriver
      const elapsed = (Date.now() - new Date(order.createdAt).getTime()) / 60000
      const remaining = Math.max(0, waitTimeDriver - elapsed) * 60000
      stuckTimerRef.current = setTimeout(() => {
        onDelifastNoTracking?.(order.id, true) // re-signal (board uses it for stuck set)
      }, remaining)
    }
    return () => { if (stuckTimerRef.current) clearTimeout(stuckTimerRef.current) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [delifastNoTracking, order.id, order.delifastVentaId, waitTimeDriver])

  // Realce de la tarjeta: rojo si está bloqueada (intento de avanzar sin cobrar),
  // ámbar si está impaga, normal si está pagada.
  const shell: React.CSSProperties = blocked
    ? { border: `1.5px solid ${RED}`, boxShadow: `0 0 0 1px ${RED}, 0 8px 22px rgba(220,38,38,.22)` }
    : delifastStuck
      ? { border: `2px solid ${RED}`, boxShadow: `0 0 0 1px ${RED}40, 0 4px 14px rgba(220,38,38,.15)` }
      : { border: '1.5px solid var(--line)', boxShadow: isSelected ? '0 6px 20px rgba(0,0,0,.13), 0 2px 6px rgba(0,0,0,.07)' : 'var(--sh-1)' }

  // Texto secundario (dirección / mesa / retiro) uniforme para todas las tarjetas.
  // Mesa: el número ya va en el título ("Mesa 2"); abajo se muestra cuántas personas hay.
  const dineInCovers = isDineIn && order.rawPayload && typeof order.rawPayload === 'object' && !Array.isArray(order.rawPayload)
    ? ((order.rawPayload as Record<string, any>).mesa?.covers as number | undefined)
    : undefined
  const secondary = (isDelivery && order.addressLine)
    ? cleanAddr(order.addressLine)
    : isDineIn
      ? (dineInCovers ? (
          <span title={`${dineInCovers} ${dineInCovers === 1 ? 'persona' : 'personas'}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, verticalAlign: 'middle', fontWeight: 700, color: 'var(--ink-2)' }}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="9" cy="7" r="4"/><path d="M3 21v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/><path d="M21 21v-2a4 4 0 0 0-3-3.87"/></svg>
            {dineInCovers}
          </span>
        ) : null)
      : (!isDelivery && !isDineIn)
        ? 'Retiro en local'
        : ''

  // Swipe horizontal en mobile para avanzar/retroceder etapa
  const swipeStartX = useRef(0)
  const swipeStartY = useRef(0)
  const [swipeOffset, setSwipeOffset] = useState(0)
  const swiping = useRef(false)
  const handleSwipeStart = (e: React.TouchEvent) => {
    swipeStartX.current = e.touches[0].clientX
    swipeStartY.current = e.touches[0].clientY
    swiping.current = false
  }
  const handleSwipeMove = (e: React.TouchEvent) => {
    const dx = e.touches[0].clientX - swipeStartX.current
    const dy = e.touches[0].clientY - swipeStartY.current
    if (!swiping.current && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) swiping.current = true
    if (swiping.current) { e.preventDefault(); setSwipeOffset(dx) }
  }
  const handleSwipeEnd = () => {
    if (swiping.current && next && swipeOffset < -60 && paid) {
      onStageChange(order, next.stage)
    } else if (swiping.current && swipeOffset < -60 && !paid && next) {
      onBlock(order)
    }
    setSwipeOffset(0)
    swiping.current = false
  }

  return (
    <div
      onTouchStart={handleSwipeStart}
      onTouchMove={handleSwipeMove}
      onTouchEnd={handleSwipeEnd}
      style={{
        borderRadius: 14, cursor: 'pointer', overflow: 'hidden',
        ...shell,
        transform: isSelected ? 'translateY(-2px)' : swipeOffset !== 0 ? `translateX(${swipeOffset * 0.4}px)` : 'none',
        fontFamily: 'var(--sans)',
        transition: swipeOffset !== 0 ? 'none' : 'box-shadow .2s ease, border-color .2s ease, transform .15s ease',
        display: 'flex', flexDirection: 'column', height: '100%',
      }}
      onClick={onSelect}
    >
      {/* Pill superior de marca(s) (POS multimarca): favicon + nombre. Si el pedido mezcla
          cartas, se muestra una marca por cada carta presente. */}
      {brandPills && brandPills.length > 0 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '6px 12px', background: 'var(--sunk)', borderBottom: '1px solid var(--line)' }}>
          {brandPills.map((bp, bi) => (
            <span key={bp.id ?? bi} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
              {bp.logoUrl
                ? <img src={bp.logoUrl} alt="" style={{ width: 18, height: 18, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }} />
                : <span style={{ width: 18, height: 18, borderRadius: '50%', background: '#e8960a', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, fontWeight: 800, color: '#fff', flexShrink: 0 }}>{(bp.name || '?').charAt(0).toUpperCase()}</span>}
              <span style={{ fontSize: 11.5, fontWeight: 800, color: 'var(--ink-2)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', letterSpacing: '.01em' }}>{bp.name}</span>
            </span>
          ))}
        </div>
      )}
      {/* Body: nombre + info secundaria. flex:1 para empujar el footer abajo y
          que todas las tarjetas de una fila queden a la misma altura. */}
      <div style={{
        padding: '14px 16px',
        background: 'var(--surface)',
        display: 'flex', flexDirection: 'column', gap: 8,
        flex: 1, minWidth: 0,
      }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
          <div style={{ minWidth: 0, flex: 1, display: 'flex', alignItems: 'center', gap: 6, overflow: 'hidden' }}>
            <div style={{
              fontWeight: 700, fontSize: 15.5, color: 'var(--ink)', lineHeight: 1.3,
              whiteSpace: 'nowrap',
              // Mesa: nombre corto (S-1, T-2…) → NO se encoge para que no salga "T...".
              // Delivery/retiro: el nombre del cliente puede ser largo → se trunca con "…".
              ...(isDineIn ? { flexShrink: 0 } : { overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 }),
            }}>
              {isDineIn ? (
                // Mesa (dine-in): el título es el nombre de la mesa (ej. "S-1" o "Mesa 10"),
                // no el #correlativo ni "Cliente". Antes salía "#..." porque la mesa no tiene
                // correlativo y el nombre quedaba vacío.
                <span>{order.tableLabel ? (/^\d+$/.test(order.tableLabel) ? `Mesa ${order.tableLabel}` : order.tableLabel) : 'Mesa'}</span>
              ) : (
                <>
                  {(order.orderReference || order.dailyNumber != null) && <span style={{ fontFamily: 'var(--mono)', fontWeight: 800, color: 'var(--ink-3)', marginRight: 7 }}>#{order.orderReference ?? order.dailyNumber}</span>}
                  {displayName(order.customerName || 'Cliente')}
                </>
              )}
            </div>
            {cols === 2 && showTypeChip && <span style={{ ...chip(typeColor), flexShrink: 0 }}>{typeLabel}</span>}
            {cols === 2 && showTypeChip && isUberEats && <span style={{ ...chip('#16a34a'), flexShrink: 0 }}>UberEats</span>}
            {cols === 2 && isWhatsApp && <span style={{ ...chip('#16a34a'), display: 'inline-flex', alignItems: 'center', gap: 4, textTransform: 'none', letterSpacing: 0, fontFamily: 'var(--sans)', fontSize: 11, flexShrink: 0 }}><svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2c-1.5 0-3-.4-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1-.2-.1-1-.4-2-1.2-.7-.6-1.2-1.4-1.3-1.7-.1-.2 0-.4.1-.5l.4-.5.3-.4v-.5l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.5.1-.7.3-.2.3-.9.9-.9 2.2s.9 2.5 1 2.7c.1.2 1.8 2.8 4.4 3.9 1.6.7 2.3.7 3.1.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3z"/></svg>WhatsApp</span>}
            {cols === 2 && branchLabel && <span style={{ display: 'inline-flex', padding: '2px 7px', borderRadius: 6, background: 'var(--sunk)', border: '1px solid var(--line)', fontSize: 11, fontWeight: 600, color: 'var(--ink-3)', flexShrink: 0 }}>{branchLabel}</span>}
          </div>
          <span style={{ fontFamily: 'var(--mono)', fontWeight: 800, fontSize: 15.5, color: 'var(--ink)', flexShrink: 0 }}>
            {clp(order.totalAmount)}
          </span>
        </div>
        {/* Fila 2: chips inline + dirección (el texto fluye y envuelve debajo) */}
        {(secondary || (cols !== 2 && (showTypeChip || branchLabel || isWhatsApp))) && (
          <div style={{ fontSize: 14, color: 'var(--ink-2)', lineHeight: 1.6, wordBreak: 'break-word' }}>
            {cols !== 2 && showTypeChip && <span style={{ ...chip(typeColor), display: 'inline-flex', marginRight: 5, verticalAlign: 'middle', position: 'relative', top: -1 }}>{typeLabel}</span>}
            {cols !== 2 && showTypeChip && isUberEats && <span style={{ ...chip('#16a34a'), display: 'inline-flex', marginRight: 5, verticalAlign: 'middle', position: 'relative', top: -1 }}>UberEats</span>}
            {cols !== 2 && isWhatsApp && <span style={{ ...chip('#16a34a'), display: 'inline-flex', alignItems: 'center', gap: 4, textTransform: 'none', letterSpacing: 0, fontFamily: 'var(--sans)', fontSize: 11, marginRight: 5, verticalAlign: 'middle', position: 'relative', top: -1 }}><svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2c-1.5 0-3-.4-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1-.2-.1-1-.4-2-1.2-.7-.6-1.2-1.4-1.3-1.7-.1-.2 0-.4.1-.5l.4-.5.3-.4v-.5l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.5.1-.7.3-.2.3-.9.9-.9 2.2s.9 2.5 1 2.7c.1.2 1.8 2.8 4.4 3.9 1.6.7 2.3.7 3.1.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3z"/></svg>WhatsApp</span>}
            {cols !== 2 && branchLabel && <span style={{ display: 'inline-flex', padding: '2px 7px', borderRadius: 6, background: 'var(--sunk)', border: '1px solid var(--line)', fontSize: 11, fontWeight: 600, color: 'var(--ink-3)', marginRight: 5, verticalAlign: 'middle', position: 'relative', top: -1 }}>{branchLabel}</span>}
            {isDelivery && order.addressLine && <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ display: 'inline', verticalAlign: 'middle', marginRight: 3, color: 'var(--ink-4)', position: 'relative', top: -1 }}><path d="M12 21C12 21 5 13.5 5 9a7 7 0 0 1 14 0c0 4.5-7 12-7 12z"/><circle cx="12" cy="9" r="2.5"/></svg>}
            {secondary}
          </div>
        )}

        {/* Fila 3: hora · N ítems · 🏍 delivery fee  |  chip pago derecha */}
        <div style={{ fontSize: 13.5, color: 'var(--ink-3)', display: 'flex', alignItems: 'center', gap: 5 }}>
          <span>{new Date(order.createdAt).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' })}</span>
          {qty > 0 && <><span style={{ color: 'var(--ink-4)' }}>·</span><span>{qty} ítem{qty !== 1 ? 's' : ''}</span></>}
          {showPayment && (
          <span style={{ fontSize: 10, padding: '2px 8px', borderRadius: 20, fontWeight: 700, letterSpacing: '.05em', textTransform: 'uppercase', flexShrink: 0,
            background: paidReal ? '#dcfce7' : 'transparent',
            color: paidReal ? '#15803d' : AMBER,
            border: paidReal ? 'none' : `1px solid ${AMBER}55`,
          }}>
            {paidReal ? 'Pagado' : 'Por pagar'}
          </span>
          )}
          {/* WhatsApp: escribirle al cliente directo (link sutil, no botón sólido). */}
          {isWhatsApp && waLink && (
            <a href={waLink} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} title="Escribir al cliente por WhatsApp"
              style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12, fontWeight: 700, color: '#15803d', textDecoration: 'none', padding: '3px 8px', borderRadius: 6, border: '1px solid #16a34a40', background: '#16a34a0d', whiteSpace: 'nowrap', flexShrink: 0 }}>
              Escribir
            </a>
          )}
        </div>
      </div>

      {/* Footer para MESA: estado + tiempo + garzon */}
      {isDineIn && (() => {
        const mins = Math.round((Date.now() - new Date(order.createdAt).getTime()) / 60000)
        const timeStr = mins < 60 ? `${mins} min` : `${Math.floor(mins / 60)}h ${mins % 60}m`
        const mesaMeta = (order.rawPayload && typeof order.rawPayload === 'object' && !Array.isArray(order.rawPayload) ? (order.rawPayload as Record<string, any>).mesa : null) as { covers?: number; garzon?: string } | null
        const garzon = mesaMeta?.garzon
        // Estado de la mesa: ANTES de marcar "Listo" = "Ordenando" (el cliente pide /
        // cocina prepara); DESPUÉS de "Listo" (la comida salió) = "Comiendo", y si lleva
        // mucho rato = "Esperando cuenta". Lo determina si se marcó Listo (mesaMarkedReady),
        // no posStatus (que en Toteat puede venir distinto).
        const mesaMarkedReady = order.opsStage === 'ready' || order.posStatus === 'ready'
        // «Pidió la cuenta» (marcado por el garzón) manda sobre lo demás, igual que el azul del plano.
        const pidioCuenta = !!(mesaMeta as { billRequestedAt?: string | null } | null)?.billRequestedAt
        const mesaStatus = pidioCuenta ? 'Pidió la cuenta' : !mesaMarkedReady ? 'Ordenando' : mins > 60 ? 'Esperando cuenta' : 'Comiendo'
        const statusColor = pidioCuenta ? '#3b6fe0' : !mesaMarkedReady ? '#f59e0b' : mins > 60 ? '#ef4444' : '#8b5cf6'
        return (
          <div
            style={{
              padding: '8px 12px', minHeight: 44, boxSizing: 'border-box',
              background: `${statusColor}10`, borderTop: `1px solid ${statusColor}20`,
              display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6,
            }}
            onClick={e => e.stopPropagation()}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0, overflow: 'hidden' }}>
              <span style={{ width: 7, height: 7, borderRadius: '50%', background: statusColor, flexShrink: 0 }} />
              <span style={{ fontWeight: 700, fontSize: 12, color: statusColor, whiteSpace: 'nowrap' }}>{mesaStatus}</span>
              <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--ink-3)', whiteSpace: 'nowrap' }}>{timeStr}</span>
              {garzon && <span style={{ fontSize: 11, color: 'var(--ink-4)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>· {garzon}</span>}
            </span>
            {/* Botón Listo: la cocina marca que la comida de la mesa ya salió (señal para
                el KDS). Se oculta una vez marcada; el texto de estado no cambia por esto. */}
            {!mesaMarkedReady && (
              <button
                onClick={(e) => { e.stopPropagation(); onStageChange(order, 'ready') }}
                disabled={busy}
                style={{
                  fontSize: 12.5, fontWeight: 700, padding: '7px 14px', borderRadius: 8, border: 'none',
                  background: STAGE_COLOR.ready ?? '#3b82f6', color: '#fff', cursor: busy ? 'default' : 'pointer',
                  opacity: busy ? 0.6 : 1, fontFamily: 'var(--sans)', flexShrink: 0, whiteSpace: 'nowrap',
                  display: 'inline-flex', alignItems: 'center', gap: 5,
                }}
              >Listo →</button>
            )}
          </div>
        )
      })()}

      {/* Footer coloreado: estado + (si está pagado) botón de avance (solo delivery/retiro) */}
      {!isDineIn && (() => {
        const footerColor = delifastCancelled ? RED : waPending ? '#8b5cf6' : (STAGE_COLOR[order.opsStage] ?? '#aaa')
        const stageLabel = delifastCancelled
          ? 'Reparto cancelado'
          : waPending ? 'Por confirmar'
          : (STAGE_LABEL[order.opsStage] ?? order.opsStage)
        // Pastilla del repartidor PROPIO (app QuieroComer Delivery).
        const conPillRepartidor = order.isDelivery && !!order.assignedDriverId && !order.uberDeliveryId && !order.pyaShippingId && !order.delifastVentaId && !isUberEats && !isUberDirectDelivery && (order.opsStage === 'out_for_delivery' || order.opsStage === 'delivered')
        return (
          <div
            style={{
              padding: '8px 12px',
              minHeight: 48,
              boxSizing: 'border-box',
              background: footerColor + '14',
              borderTop: `1px solid ${footerColor}28`,
              display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6,
              // Si no caben (celular, pedido con repartidor), las acciones bajan de línea en vez de
              // ensanchar la tarjeta más que la pantalla.
              flexWrap: 'wrap', minWidth: 0,
            }}
            onClick={e => e.stopPropagation()}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0, overflow: 'hidden' }}>
              {/* En vista AGRUPADA el estado ya lo dice el encabezado del grupo →
                  ocultamos la leyenda por tarjeta (dejamos solo el punto + el tiempo). */}
              {/* Con la pastilla del repartidor el estado ya se lee ahí: aquí solo el punto + el tiempo. */}
              {grouped || conPillRepartidor ? (
                <span style={{ width: 7, height: 7, borderRadius: '50%', background: footerColor, flexShrink: 0 }} />
              ) : (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontWeight: 700, fontSize: 12.5, color: footerColor, whiteSpace: 'nowrap' }}>
                  <span style={{ width: 7, height: 7, borderRadius: '50%', background: footerColor, flexShrink: 0 }} />
                  {stageLabel}
                </span>
              )}
              <OrderTimer order={order} isRetiro={isRetiro} style={{ fontSize: 12, fontWeight: 800, color: 'var(--ink-2)', whiteSpace: 'nowrap' }} />
            </span>
            {/* Grupo de acciones: SIEMPRE alineado a la derecha (Listo, Uber/PedidosYa,
                Entregado, Cobrar, pills, etc.), sin importar cuántos haya. */}
            <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'flex-end', gap: 6, marginLeft: 'auto', flexShrink: 1, minWidth: 0, maxWidth: '100%', flexWrap: 'wrap' }}>
            {/* Pedido de Uber Eats por aceptar: Aceptar / Rechazar (reemplaza el avance). */}
            {uberPendingAccept && (
              <span style={{ display: 'inline-flex', gap: 6, marginLeft: 'auto', flexShrink: 0 }}>
                <button onClick={() => uberAct('reject')} disabled={uberBusy}
                  style={{ fontSize: 12.5, fontWeight: 700, padding: '7px 12px', borderRadius: 8, border: `1px solid ${RED}`, background: 'transparent', color: RED, cursor: uberBusy ? 'default' : 'pointer', opacity: uberBusy ? 0.6 : 1, fontFamily: 'var(--sans)', whiteSpace: 'nowrap' }}>
                  Rechazar
                </button>
                <button onClick={() => uberAct('uberAccept')} disabled={uberBusy}
                  style={{ fontSize: 12.5, fontWeight: 700, padding: '7px 14px', borderRadius: 8, border: 'none', background: '#16a34a', color: '#fff', cursor: uberBusy ? 'default' : 'pointer', opacity: uberBusy ? 0.6 : 1, fontFamily: 'var(--sans)', whiteSpace: 'nowrap' }}>
                  {uberBusy ? '…' : 'Aceptar'}
                </button>
              </span>
            )}
            {/* Botón de avance de etapa — mismo para pagado e impago */}
            {/* Pedido de WhatsApp por confirmar: solo Aceptar (rechazar se hace en el detalle). */}
            {waPending && (
              <button onClick={waAccept} disabled={uberBusy}
                style={{ fontSize: 12.5, fontWeight: 700, padding: '7px 14px', borderRadius: 8, border: 'none', background: '#16a34a', color: '#fff', cursor: uberBusy ? 'default' : 'pointer', opacity: uberBusy ? 0.6 : 1, fontFamily: 'var(--sans)', whiteSpace: 'nowrap', flexShrink: 0, marginLeft: 'auto' }}>
                {uberBusy ? '…' : 'Aceptar'}
              </button>
            )}
            {!uberPendingAccept && !waPending && next && (
              <button
                onClick={() => paid ? onStageChange(order, next.stage) : onBlock(order)}
                disabled={busy}
                style={{
                  fontSize: isDesktop ? 13 : 12.5, fontWeight: 700, padding: isDesktop ? '7px 14px' : '7px 13px', borderRadius: 8, border: 'none',
                  background: STAGE_COLOR[next.stage] ?? 'var(--amber)', color: '#fff',
                  cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.6 : 1,
                  fontFamily: 'var(--sans)', flexShrink: 0, marginLeft: 'auto',
                  display: 'inline-flex', alignItems: 'center', gap: 5, whiteSpace: 'nowrap',
                }}
              >
                {busy && <span className="animate-spin" style={{ width: 14, height: 14, border: '2px solid rgba(255,255,255,0.3)', borderTopColor: '#fff', borderRadius: '50%', flexShrink: 0 }} />}
                {busy ? 'Procesando…' : next.label + ' →'}
              </button>
            )}
            {/* Botón Cobrar — pedido entregado pero no pagado */}
            {!paid && order.opsStage === 'delivered' && (
              <button
                onClick={() => onCobro(order)}
                style={{
                  fontSize: 12, fontWeight: 700, padding: '6px 12px', borderRadius: 8, border: 'none',
                  background: AMBER, color: '#fff',
                  cursor: 'pointer', fontFamily: 'var(--sans)', flexShrink: 0, marginLeft: 'auto',
                  display: 'inline-flex', alignItems: 'center', gap: 5, whiteSpace: 'nowrap',
                }}
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/></svg>
                Cobrar
              </button>
            )}
            {/* Pill de estado Delifast — visible en ready y out_for_delivery. NO para
                pedidos de Uber Eats: su reparto lo gestiona Uber (no Delifast), así que
                el seguimiento de Delifast no aplica y disparaba una alerta falsa de
                "sin motorista" + borde rojo. */}
            {delifastEnabled && !order.assignedDriverId && !order.uberDeliveryId && !order.pyaShippingId && paid && order.isDelivery && !isUberEats && !isUberDirectDelivery && !delifastCancelled && !delifastNoTracking && order.opsStage !== 'preparing' && order.opsStage !== 'delivered' && (
              <DelifastStatusPill
                restaurantId={order._branchId ?? restaurantId}
                posOrderId={order.id}
                initialTracking={order.delifastTracking}
                onCancelDetected={() => setDelifastCancelled(true)}
                onNoTracking={() => setDelifastNoTracking(true)}
              />
            )}
            {/* Pill de estado Uber Direct — estado REAL del envío (lee order.courier);
                visible desde que se solicita hasta que entrega. */}
            {order.isDelivery && isUberDirectDelivery && order.opsStage !== 'delivered' && (
              <UberDirectStatusPill order={order} />
            )}
            {/* Pill de estado PedidosYa — estado REAL del envío (buscando / camino al
                local / en reparto / entregado). Se muestra desde que se solicita (puede
                seguir en preparación mientras busca repartidor). */}
            {order.isDelivery && !!order.pyaShippingId && order.opsStage !== 'delivered' && (
              <PedidosYaStatusPill order={order} />
            )}
            {/* Pill del repartidor PROPIO (app QuieroComer Delivery): muestra quién lleva el pedido
                y su estado (en reparto / entregado). Se muestra también cuando ya fue entregado,
                para que el local vea que el repartidor cerró la entrega (aunque falte cobrar). */}
            {conPillRepartidor && (() => {
              const delivered = order.opsStage === 'delivered'
              // Nombre (de pila) del repartidor propio delante del estado: "Mark en reparto".
              const firstName = (order.assignedTo || '').trim().split(/\s+/)[0] || 'Repartidor'
              const estado = delivered ? 'entregado' : 'en reparto'
              const pill = (
                <span title={`${order.assignedTo || 'Repartidor'} · ${delivered ? 'Entregado' : 'En reparto'}`} style={{
                  display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11, fontWeight: 700,
                  padding: '4px 9px', borderRadius: 20, whiteSpace: 'nowrap',
                  maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0,
                  background: delivered ? '#f1f5f9' : '#dbeafe',
                  color: delivered ? '#475569' : '#1d4ed8',
                  border: `1px solid ${delivered ? '#cbd5e1' : '#93c5fd'}`,
                }}>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}><circle cx="6" cy="18" r="2"/><circle cx="18" cy="18" r="2"/><path d="M8 18h8M4 6h4l2.5 8M15 10h3l2 4"/></svg>
                  {/* Nombre del repartidor + estado (ej. "Mark en reparto"). */}
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{firstName} {estado}</span>
                </span>
              )
              // "Ver en vivo" del repartidor propio → la MISMA página que ve el cliente
              // (/pedido/<id del OnlineOrder>). Fallback a /track/<token> si el pedido no
              // nació en QuieroComer (manual sin OnlineOrder).
              const onlineId = order.externalId?.startsWith('oo-') ? order.externalId.slice(3) : null
              const liveHref = onlineId ? `/pedido/${onlineId}` : (order.trackingToken ? `/track/${order.trackingToken}` : null)
              return liveHref
                ? <a href={liveHref} target="_blank" rel="noreferrer" style={{ textDecoration: 'none' }} onClick={(e) => e.stopPropagation()}>{pill}</a>
                : pill
            })()}
            {/* Solicitar repartidor externo (Uber Direct / PedidosYa) — delivery en prep/listo.
                NO para pedidos de Uber Eats: Uber ya hace el reparto, no se pide otro courier. */}
            {!isUberEats && !waPending && <PosCourierActions order={order} restaurantId={order._branchId ?? restaurantId} uberEnabled={uberEnabled} pedidosyaEnabled={pedidosyaEnabled} onChanged={() => onCourierChanged?.()} />}
            {/* Botón "Entregado" — cuando Delifast no tiene tracking, canceló, o en out_for_delivery sin tracking activo.
                `!next`: si el botón de avance normal ya ofrece "Entregado" (pedido sin delifastVentaId),
                no duplicarlo aquí. */}
            {paid && !next && !order.uberDeliveryId && !order.pyaShippingId && (delifastNoTracking || delifastCancelled || !order.isDelivery || !order.delifastVentaId || delifastPaused) && (order.opsStage === 'out_for_delivery' || (order.opsStage === 'ready' && isDelivery && order.delifastVentaId && (delifastNoTracking || delifastCancelled))) && (
              <button
                onClick={() => {
                  if (!window.confirm('¿Estás seguro que deseas marcar este pedido como entregado?')) return
                  onStageChange(order, 'delivered')
                }}
                disabled={busy}
                style={{
                  fontSize: 13, fontWeight: 700, padding: '7px 16px', borderRadius: 8,
                  background: '#fff', color: '#374151', border: '1.5px solid #d1d5db',
                  cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.6 : 1,
                  fontFamily: 'var(--sans)', flexShrink: 0, marginLeft: 'auto',
                  display: 'inline-flex', alignItems: 'center', gap: 6,
                }}
              >
                {busy && <span className="animate-spin" style={{ width: 14, height: 14, border: '2px solid rgba(255,255,255,0.3)', borderTopColor: '#fff', borderRadius: '50%', flexShrink: 0 }} />}
                {busy ? 'Procesando…' : 'Entregado →'}
              </button>
            )}
            </div>
          </div>
        )
      })()}

      {/* Franja de cobro bloqueada — solo si se intentó avanzar sin cobrar */}
      {!paid && blocked && (
        <CobroStrip
          order={order} next={next} blocked={blocked} busy={busy}
          onCobro={onCobro} onBlock={onBlock} onStageChange={onStageChange} onDismissBlock={onDismissBlock}
        />
      )}
    </div>
  )
}

// Franja de cobro reutilizable (tarjeta y panel). Ámbar = pago pendiente; al
// intentar avanzar se pone roja con la advertencia, sin modal y descartable.
function CobroStrip({
  order, next, blocked, busy, onCobro, onBlock, onStageChange, onDismissBlock,
}: {
  order: PosOrderLite
  next: { label: string; stage: string } | null
  blocked: boolean
  busy: boolean
  onCobro: (o: PosOrderLite) => void
  onBlock: (o: PosOrderLite) => void
  onStageChange: (o: PosOrderLite, stage: string) => void
  onDismissBlock: () => void
}) {
  const balance = Math.max(0, (order.totalAmount || 0) - (order.paidAmount || 0))
  return (
    <div
      onClick={e => e.stopPropagation()}
      style={{
        padding: '12px 18px 14px',
        background: blocked ? 'rgba(220,38,38,.08)' : 'rgba(245,158,11,.10)',
        borderTop: `1px solid ${blocked ? RED : AMBER}2e`,
        display: 'flex', flexDirection: 'column', gap: 10,
        transition: 'background .2s ease',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke={blocked ? RED : AMBER} strokeWidth="2.2" style={{ flexShrink: 0, marginTop: 1 }}>
          {blocked
            ? <><circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/></>
            : <><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/></>}
        </svg>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 700, fontSize: 13.5, color: blocked ? RED : 'var(--amber-press)', lineHeight: 1.35 }}>
            {blocked ? 'Debes cobrar el pedido antes de cambiar su estado' : 'Pago pendiente'}
          </div>
        </div>
        {blocked && (
          <button onClick={onDismissBlock} title="Descartar" style={{ background: 'none', border: 'none', cursor: 'pointer', color: RED, padding: 2, lineHeight: 0, flexShrink: 0 }}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M18 6L6 18M6 6l12 12"/></svg>
          </button>
        )}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <button
          onClick={() => onCobro(order)}
          style={{
            flex: 1, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 7,
            padding: '11px 14px', borderRadius: 10, border: 'none',
            background: 'var(--amber)', color: '#fff', fontWeight: 800, fontSize: 15,
            cursor: 'pointer', fontFamily: 'var(--sans)',
          }}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/></svg>
          Cobrar {clp(balance || order.totalAmount)}
        </button>
        {next && (
          blocked ? (
            <button
              onClick={() => onStageChange(order, next.stage)}
              disabled={busy}
              style={{
                flexShrink: 0, padding: '11px 12px', borderRadius: 10,
                border: '1px solid var(--line)', background: 'var(--surface)', color: 'var(--ink-3)',
                fontWeight: 600, fontSize: 12.5, cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.6 : 1, fontFamily: 'var(--sans)',
              }}
              title="Avanzar el estado sin cobrar (quedará en Por cobrar)"
            >
              {busy ? '…' : 'Avanzar sin cobrar'}
            </button>
          ) : (
            <button
              onClick={() => onBlock(order)}
              style={{
                flexShrink: 0, display: 'inline-flex', alignItems: 'center', gap: 5,
                padding: '11px 14px', borderRadius: 10,
                border: '1px solid var(--line)', background: 'var(--surface)', color: 'var(--ink-2)',
                fontWeight: 700, fontSize: 13, cursor: 'pointer', fontFamily: 'var(--sans)',
              }}
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
              {next.label}
            </button>
          )
        )}
      </div>
    </div>
  )
}

// ── Order detail panel ──────────────────────────────────────────────

// Exportado para reutilizarlo en el panel derecho de Mesas (mismo componente que
// el detalle de Todos/Retiro/Delivery → los cajeros ven lo mismo en todas partes).
export function OrderDetailPanel({
  order, restaurantId, cajaOpen, cajaId, stageBusy, delifastEnabled, blocked, onStageChange, onCobro, onBlock, onDismissBlock, onClose, onPaid, onRefresh, navigate, inlineHistory, chargesEnabled = true, paymentFromToteat = false, mesaReadyButton = false, hideHeader = false, hideCharge = false,
}: {
  order: PosOrderLite
  restaurantId: string
  cajaOpen: boolean
  /** Id de la caja abierta ahora (para «Corregir cobro»: solo cobros de esta caja). */
  cajaId?: string | null
  stageBusy: string | null
  delifastEnabled: boolean
  mesaReadyButton?: boolean
  blocked: boolean
  onStageChange: (o: PosOrderLite, stage: string) => void
  onCobro: (o: PosOrderLite) => void
  onBlock: (o: PosOrderLite) => void
  onDismissBlock: () => void
  onClose: () => void
  onPaid: () => void
  onRefresh?: () => void
  navigate: (path: string) => void
  inlineHistory?: boolean
  chargesEnabled?: boolean
  paymentFromToteat?: boolean
  hideHeader?: boolean   // en la pantalla unificada el top-bar propio lleva título/cerrar
  hideCharge?: boolean   // en la pantalla unificada el cobro va en el panel derecho
}) {
  const perClient = usePosFeatures(restaurantId).perClient // Cuentas por cliente (default OFF, se activa por local)
  // Cortesía de un ítem de mesa: marca/desmarca "invita la casa" con motivo; el monto
  // sale del total (el backend recalcula). Refresca sin cerrar el detalle.
  const [courtesyBusy, setCourtesyBusy] = useState<number | null>(null)
  const markCourtesy = async (idx: number, courtesy: boolean, reason: string) => {
    setCourtesyBusy(idx)
    try {
      const r = await fetch('/api/panel/ecommerce/pos-orders', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ restaurantId, id: order.id, action: 'itemCourtesy', index: idx, courtesy, reason }),
      })
      if (!r.ok) { const d = await r.json().catch(() => ({})); window.alert(d.error || 'No se pudo marcar la cortesía'); return }
      onRefresh?.()
    } catch { window.alert('Error de conexión') }
    finally { setCourtesyBusy(null) }
  }
  // Eliminar un producto del pedido (mesa o venta rápida). El backend recalcula el
  // total y, si la cocina ya recibió la comanda, reencola una comanda de ANULACIÓN
  // con el producto eliminado. Refresca sin cerrar el detalle.
  const [removeBusy, setRemoveBusy] = useState<number | null>(null)
  const removeItemLine = async (idx: number) => {
    setRemoveBusy(idx)
    try {
      const r = await fetch('/api/panel/ecommerce/pos-orders', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ restaurantId, id: order.id, action: 'removeItem', index: idx }),
      })
      if (!r.ok) { const d = await r.json().catch(() => ({})); window.alert(d.error || 'No se pudo eliminar el producto'); return }
      onRefresh?.()
    } catch { window.alert('Error de conexión') }
    finally { setRemoveBusy(null) }
  }
  // `paid` = SOLO para el flujo (avanzar/bloquear/cobrar): con cobros off no bloquea.
  const paid = isPaid(order) || !chargesEnabled
  const isDelivery = order.isDelivery || order.saleType === 'delivery'
  const isDineIn = !isDelivery && (order.saleType === 'dine-in' || order.saleType === 'dinein')
  // «Todas las sucursales»: una mesa de OTRA sucursal se ve y se cobra, pero no se le agregan
  // productos desde aquí (el tomador usa la carta de la sucursal del POS).
  const { restaurantId: posRid } = usePosRestaurant()
  const otraSucursal = !!posRid && restaurantId !== posRid
  // Badge de pago: solo si hay fuente de verdad (cobros ON o envío a Toteat ON);
  // si ambos OFF no se muestra. Cuando se muestra, refleja el estado REAL (isPaid).
  const showPayment = chargesEnabled || paymentFromToteat
  const paidReal = isPaid(order)
  const isRetiro = !isDelivery && !isDineIn
  const next = nextAction(order.opsStage, isDelivery, order.delifastVentaId, isDineIn, mesaReadyButton, !!order.uberDeliveryId || !!order.pyaShippingId)
  const lines = itemLines(order.items)
  const busy = stageBusy === order.id
  const [confirmCancel, setConfirmCancel] = useState(false)
  const [cancelReason, setCancelReason] = useState('')
  const [canceling, setCanceling] = useState(false)
  const [finalizing, setFinalizing] = useState(false)
  const [printOpen, setPrintOpen] = useState(false)
  const [printing, setPrinting] = useState<'ticket' | 'kitchen' | 'precuenta' | 'comprobante' | null>(null)
  const [printMsg, setPrintMsg] = useState<string | null>(null)
  // Cobro hecho en caja (rawPayload.posPayment): habilita «Comprobante de pago» y «Corregir cobro».
  const pagoCaja = paidReal ? pagoGuardado(order) : null
  const handlePrintComprobante = async () => {
    if (!pagoCaja) return
    setPrintOpen(false); setPrinting('comprobante'); setPrintMsg(null)
    const r = await imprimirComprobantePago(order, order._branchId || restaurantId, pagoCaja)
    setPrintMsg(r.ok ? '✓ Comprobante enviado' : '✗ ' + (r.error || 'Error'))
    setPrinting(null)
    setTimeout(() => setPrintMsg(null), 3000)
  }
  // Corregir cobro (dueño, dic 2026): para arreglar un cobro mal hecho (medio, monto, descuento o propina).
  // Deshace el cobro hecho en caja (el pedido NO se anula ni se devuelve plata) y abre al tiro la pantalla de
  // cobro para cobrarlo bien; si se cierra sin cobrar, queda «Por pagar». Solo con la caja abierta, y el
  // servidor rechaza si la caja de ese cobro ya se cerró. La boleta ya emitida no se anula: se avisa.
  const medioCobro = pagoCaja ? (pagoCaja.parts.filter(p => p.amount > 0).map(p => payLabelOf(p.method)).join(' + ') || null) : null
  // Solo si el cobro quedó en la caja abierta ahora: deshacer uno de una caja ya cerrada descuadraría ese cierre.
  const puedeCorregir = !!pagoCaja && chargesEnabled && !paymentFromToteat && cajaOpen && order.posStatus !== 'canceled'
    && (!order.cashSessionId || (!!cajaId && order.cashSessionId === cajaId))
  const [unpaying, setUnpaying] = useState(false)
  const handleUnpay = async () => {
    if (!pagoCaja) return
    const monto = pagoCaja.parts.reduce((n, p) => n + p.amount, 0)
    const boleta = order.boletaDteId
      ? `\n\nLa boleta${order.boletaFolio ? ` N° ${order.boletaFolio}` : ''} ya emitida no se anula. Si el monto cambia, haz una nota de crédito.`
      : ''
    if (!window.confirm(`¿Corregir el cobro de este pedido?\n\nSe deshace el cobro${medioCobro ? ` (${medioCobro}${monto > 0 ? `, ${clp(monto)}` : ''})` : ''} y se abre la pantalla de cobro para cobrarlo bien. Si la cierras sin cobrar, el pedido queda «Por pagar».${boleta}`)) return
    setUnpaying(true)
    try {
      const r = await fetch('/api/panel/ecommerce/pos-orders', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ restaurantId: order._branchId || restaurantId, id: order.id, action: 'unpay' }),
      })
      const d = await r.json().catch(() => ({}))
      if (r.ok) {
        // El pedido ya sin cobro (monto y descuento restaurados), para abrir el cobro sin esperar la recarga.
        const u = (d && typeof d.order === 'object' && d.order) ? d.order as Partial<PosOrderLite> : {}
        const fresh: PosOrderLite = {
          ...order, paidAmount: 0, tipAmount: 0, changeAmount: 0, cashSessionId: null,
          totalAmount: typeof u.totalAmount === 'number' ? u.totalAmount : order.totalAmount,
          discountAmount: u.discountAmount !== undefined ? u.discountAmount : order.discountAmount,
          rawPayload: u.rawPayload !== undefined ? u.rawPayload : order.rawPayload,
        }
        setUnpaying(false)
        onRefresh?.()
        onCobro(fresh)
        return
      }
      window.alert(d.error || 'No se pudo corregir el cobro')
    } catch { window.alert('Error de conexión') }
    setUnpaying(false)
  }
  // Cuentas separadas por productos (selección manual): modal + ítems marcados (por idx).
  const [splitOpen, setSplitOpen] = useState(false)
  const [splitSel, setSplitSel] = useState<Set<number>>(new Set())
  // Precuenta por cliente: modal para elegir qué comensales imprimir (seat; 0 = Compartido).
  const [clientOpen, setClientOpen] = useState(false)
  const [clientSel, setClientSel] = useState<Set<number>>(new Set())
  const [customerCount, setCustomerCount] = useState<number | null>(null)
  const [showCustomerHistory, setShowCustomerHistory] = useState(false)
  const [editCustomer, setEditCustomer] = useState(false)
  const [editName, setEditName] = useState(order.customerName || '')
  const [editPhone, setEditPhone] = useState(order.customerPhone || '')
  const [editEmail, setEditEmail] = useState(order.customerEmail || '')
  const [savingCustomer, setSavingCustomer] = useState(false)

  // Cargar solo el conteo de pedidos del cliente (countOnly=1 → solo count(), muy rápido)
  useEffect(() => {
    if (!order.customerPhone) return
    setCustomerCount(null)
    fetch(`/api/panel/ecommerce/pos-orders/customer?restaurantId=${restaurantId}&phone=${encodeURIComponent(order.customerPhone)}&countOnly=1`, { cache: 'no-store' })
      .then(r => r.ok ? r.json() : null)
      .then(d => { if (typeof d?.count === 'number') setCustomerCount(d.count) })
      .catch(() => {})
  }, [order.id, order.customerPhone, restaurantId])

  const bridgeType = (): 'mesa' | 'mostrador' | 'retiro' | 'delivery' =>
    isDelivery ? 'delivery' : isDineIn ? 'mesa' : 'retiro'

  const orderLabel = order.orderReference ?? (order.dailyNumber != null ? String(order.dailyNumber) : order.id.slice(-6))

  // Mesa: "pidió la cuenta" (la pinta azul en el plano). Se marca al imprimir la precuenta de la mesa.
  const billRequestedAt = isDineIn && order.rawPayload && typeof order.rawPayload === 'object' && !Array.isArray(order.rawPayload)
    ? ((order.rawPayload as Record<string, any>).mesa?.billRequestedAt as string | null | undefined) : null
  const [billReq, setBillReq] = useState<{ id: string; on: boolean } | null>(null)
  const billOn = billReq?.id === order.id ? billReq.on : !!billRequestedAt
  const setBillRequested = async (on: boolean) => {
    setBillReq({ id: order.id, on })
    try {
      const res = await fetch('/api/panel/ecommerce/pos-orders', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ restaurantId: order._branchId || restaurantId, id: order.id, action: 'billRequest', requested: on }) })
      if (!res.ok) throw new Error()
      onRefresh?.()
    } catch { setBillReq({ id: order.id, on: !on }) }
  }

  // Cuentas por cliente / por selección: imprime una precuenta por GRUPO de ítems.
  // Cada grupo lleva un sufijo (nombre del cliente o "Cuenta") que va al encabezado
  // "Consumo (<mesa> · <sufijo>)". Todas salen en UN job (tickets con corte entre sí).
  const sendPrecuentas = async (groups: { lines: ItemLine[]; suffix: string }[], jobId: string) => {
    setPrintOpen(false); setSplitOpen(false); setClientOpen(false); setPrinting('precuenta'); setPrintMsg(null)
    const rid = order._branchId || restaurantId
    if (isDineIn && !billOn) void setBillRequested(true)
    try {
      const info = await fetch(`/api/pos/restaurant?id=${rid}`, { cache: 'no-store' }).then(res => res.ok ? res.json() : null).catch(() => null)
      const mesaMeta = (order.rawPayload && typeof order.rawPayload === 'object' && !Array.isArray(order.rawPayload) ? (order.rawPayload as Record<string, any>).mesa : null) as { covers?: number; garzon?: string } | null
      const localName = info?.name || undefined
      const localAddress = [info?.address, info?.commune].filter(Boolean).join(', ') || undefined
      const payloads = groups.filter(g => g.lines.length).map((g, gi) => ({
        jobId: `${jobId}-${gi}`,
        localName, localAddress,
        tableLabel: [order.tableLabel, g.suffix].filter(Boolean).join(' · ') || undefined,
        orderRef: orderLabel,
        covers: mesaMeta?.covers,
        garzon: mesaMeta?.garzon,
        items: g.lines.map(l => ({ quantity: l.qty, name: l.name, total: (l.price || 0) * l.qty, modifiers: l.options.map(o => ({ name: o })) })),
        subtotal: g.lines.reduce((s, l) => s + (l.price || 0) * l.qty, 0),
        tipPct: 10,
      }))
      if (!payloads.length) { setPrintMsg('✗ Nada para imprimir'); setPrinting(null); setTimeout(() => setPrintMsg(null), 3000); return }
      const multi = payloads.length > 1
      const status = await getBridgeStatus()
      if (status.ok) {
        const r = multi ? await printPrecuentaMulti(payloads, jobId) : await printPrecuenta(payloads[0])
        setPrintMsg(r.ok ? `✓ ${multi ? payloads.length + ' precuentas enviadas' : 'Precuenta enviada'}` : '✗ ' + (r.error || 'Error'))
      } else {
        const onlineId = order.externalId?.startsWith('oo-') ? order.externalId.slice(3) : null
        if (!onlineId) { setPrintMsg('✗ Este pedido no se puede reenviar a la caja'); setPrinting(null); setTimeout(() => setPrintMsg(null), 3000); return }
        const escpos = multi ? buildPrecuentaEscposMulti(payloads) : buildPrecuentaEscpos(payloads[0])
        const res = await fetch('/api/panel/ecommerce/print-reenqueue', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ restaurantId: rid, id: onlineId, precuentaEscpos: escpos }),
        })
        const d = await res.json().catch(() => ({}))
        setPrintMsg(res.ok ? `✓ ${multi ? 'Precuentas' : 'Precuenta'} a la impresora de caja` : '✗ ' + (d.error || `HTTP ${res.status}`))
      }
    } catch { setPrintMsg('✗ Error al imprimir la precuenta') }
    setPrinting(null)
    setTimeout(() => setPrintMsg(null), 3000)
  }

  // Comensales de la mesa: un grupo por seat (0 = Compartido, al final), con su etiqueta.
  const seatGroups = (): { seat: number; suffix: string; lines: ItemLine[] }[] => {
    const lines = itemLines(order.items).filter(l => !l.courtesy)
    const bySeat = new Map<number, ItemLine[]>()
    for (const l of lines) { const k = l.seat ?? 0; if (!bySeat.has(k)) bySeat.set(k, []); bySeat.get(k)!.push(l) }
    const seats = [...bySeat.keys()].sort((a, b) => (a === 0 ? 1e9 : a) - (b === 0 ? 1e9 : b))
    const gn = (order.rawPayload && typeof order.rawPayload === 'object' && !Array.isArray(order.rawPayload) ? ((order.rawPayload as Record<string, any>).mesa?.guestNames) : null) as Record<string, string> | null
    return seats.map(s => ({ seat: s, suffix: s === 0 ? 'Compartido' : (gn?.[String(s)]?.trim() || `Cliente ${s}`), lines: bySeat.get(s)! }))
  }

  // Precuenta por cliente: una por comensal. Sin `only` imprime todos; con `only`
  // solo los seats marcados en el modal de selección.
  const handlePrintPorCliente = async (only?: Set<number>) => {
    const groups = seatGroups()
      .filter(g => !only || only.has(g.seat))
      .map(g => ({ lines: g.lines, suffix: g.suffix }))
    if (!groups.length) return
    await sendPrecuentas(groups, order.id + '-precuenta-cli')
  }

  // Precuenta por productos (selección manual): imprime los ítems marcados como una cuenta.
  const handlePrintSeleccion = async () => {
    const lines = itemLines(order.items).filter(l => !l.courtesy && splitSel.has(l.idx))
    if (!lines.length) return
    await sendPrecuentas([{ lines, suffix: 'Cuenta' }], order.id + '-precuenta-sel-' + Date.now())
    setSplitSel(new Set())
  }

  const handlePrint = async (kind: 'ticket' | 'kitchen' | 'precuenta') => {
    setPrintOpen(false); setPrinting(kind); setPrintMsg(null)
    const rid = order._branchId || restaurantId
    let r: { ok: boolean; error?: string }
    if (kind === 'precuenta' && isDineIn && !billOn) void setBillRequested(true)
    if (kind === 'precuenta') {
      // Precuenta combinada (toda la mesa en un ticket). Las variantes separadas
      // (por cliente / por selección de productos) usan sendPrecuentas con grupos.
      await sendPrecuentas([{ lines: itemLines(order.items).filter(l => !l.courtesy), suffix: '' }], order.id + '-precuenta')
      return
    }
    if (kind === 'ticket') {
      // "Ticket de caja" = reimprime el MISMO ticket que se imprime solo al llegar
      // el pedido (el que trae los valores/total), re-encolándolo para el agente de
      // impresión (print-reenqueue). NO es la comanda simple de mostrador.
      const onlineId = order.externalId?.startsWith('oo-') ? order.externalId.slice(3) : null
      if (!onlineId) { setPrintMsg('✗ Sin ticket de caja para este pedido'); setPrinting(null); setTimeout(() => setPrintMsg(null), 3000); return }
      try {
        const res = await fetch('/api/panel/ecommerce/print-reenqueue', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ restaurantId: rid, id: onlineId, ticketOnly: true }),
        })
        const d = await res.json().catch(() => ({}))
        r = res.ok ? { ok: true } : { ok: false, error: d.error || `HTTP ${res.status}` }
      } catch { r = { ok: false, error: 'Error de conexión' } }
      setPrintMsg(r.ok ? '✓ Enviado a impresora' : '✗ ' + (r.error || 'Error'))
      setPrinting(null)
      setTimeout(() => setPrintMsg(null), 3000)
      return
    }
    // "Comanda cocina" = comanda de cocina en letra grande. Si ESTA máquina tiene
    // agente local (ej. el PC de la cocina), imprime directo; si no (ej. el Mac que
    // solo toma pedidos), la REENVÍA por el servidor para que el agente de la cocina
    // la imprima en su impresora. Así funciona desde cualquier equipo.
    const status = await getBridgeStatus()
    if (!status.ok) {
      const onlineId = order.externalId?.startsWith('oo-') ? order.externalId.slice(3) : null
      if (!onlineId) { setPrintMsg('✗ Sin agente local en este equipo'); setPrinting(null); setTimeout(() => setPrintMsg(null), 3000); return }
      try {
        const res = await fetch('/api/panel/ecommerce/print-reenqueue', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ restaurantId: rid, id: onlineId, kitchenOnly: true }),
        })
        const d = await res.json().catch(() => ({}))
        setPrintMsg(res.ok ? '✓ Enviado a la impresora de cocina' : '✗ ' + (d.error || `HTTP ${res.status}`))
      } catch { setPrintMsg('✗ Error de conexión') }
      setPrinting(null); setTimeout(() => setPrintMsg(null), 3000)
      return
    }
    const items = itemLines(order.items).map(l => ({ quantity: l.qty, dish_name: l.name, modifiers: l.options.map(o => ({ name: o, price_adjustment: 0 })), note: l.note }))
    // POS multimarca: antepone la marca de origen al nombre en la comanda de cocina.
    const brandOrigin = (order.rawPayload && typeof order.rawPayload === 'object' && !Array.isArray(order.rawPayload))
      ? (order.rawPayload as { brandOrigin?: { name?: string } }).brandOrigin : null
    const kitchenName = brandOrigin?.name ? `${brandOrigin.name} · ${order.customerName || 'Cliente'}` : order.customerName
    r = await printKitchenComanda({
      jobId: order.id + '-kitchen',
      type: bridgeType(),
      orderLabel,
      tableNumber: order.tableLabel || undefined,
      customerName: kitchenName,
      customerPhone: order.customerPhone,
      customerAddress: order.addressLine,
      customerNote: order.customerNote || undefined,
      sentBy: 'cocina',
      items,
    })
    setPrintMsg(r.ok ? '✓ Impreso' : '✗ ' + (r.error || 'Error'))
    setPrinting(null)
    setTimeout(() => setPrintMsg(null), 3000)
  }

  const handleCancel = async () => {
    setCanceling(true)
    try {
      const r = await fetch('/api/panel/ecommerce/pos-orders', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ restaurantId, id: order.id, action: 'cancel', reason: cancelReason.trim() }),
      })
      if (r.ok) onPaid()
    } catch { }
    setCanceling(false)
  }

  const handleFinalize = async () => {
    if (!(await confirmDeliveredIfNeeded(restaurantId, order, delifastEnabled))) return
    setFinalizing(true)
    try {
      const r = await fetch('/api/panel/ecommerce/pos-orders', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ restaurantId, id: order.id, opsStage: 'delivered' }),
      })
      if (r.ok) onPaid()
    } catch { }
    setFinalizing(false)
  }

  const [closingUnpaid, setClosingUnpaid] = useState(false)
  const handleCloseUnpaid = async () => {
    // Con cobro obligatorio apagado, cerrar sin pago es el flujo normal de la mesa;
    // con cobro activo es la excepción (crédito/cortesía) y se advierte más fuerte.
    const msg = chargesEnabled
      ? '¿Cerrar esta mesa SIN cobrar? Saldrá del tablero y quedará registrada como venta a crédito (impaga). Úsalo solo para cortesías o fiados.'
      : '¿Cerrar esta mesa? Saldrá del tablero y quedará registrada como entregada.'
    if (typeof window !== 'undefined' && !window.confirm(msg)) return
    setClosingUnpaid(true)
    try {
      const r = await fetch('/api/panel/ecommerce/pos-orders', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ restaurantId, id: order.id, action: 'closeUnpaid' }),
      })
      if (r.ok) onPaid()
    } catch { }
    setClosingUnpaid(false)
  }

  const handleSaveCustomer = async () => {
    if (!editName.trim() && !editPhone.trim() && !editEmail.trim()) return
    setSavingCustomer(true)
    try {
      const r = await fetch('/api/panel/ecommerce/pos-orders', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ restaurantId, id: order.id, action: 'editCustomer', customerName: editName.trim(), customerPhone: editPhone.trim(), customerEmail: editEmail.trim() }),
      })
      if (r.ok) { setEditCustomer(false); onPaid() }
    } catch { }
    setSavingCustomer(false)
  }

  // Historial del cliente: se muestra DENTRO del mismo panel/hoja (capa que
  // tapa el detalle, con «Volver»), nunca como un modal encima de otro.
  // En la hoja de celular (sin inlineHistory) el panel mide lo que mide su
  // contenido, por eso mientras el historial está abierto se le da un alto
  // mínimo y position:relative para que la capa lo llene completo.
  const historyOpen = showCustomerHistory && !!order.customerPhone
  return (
    <div style={{
      display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden',
      ...(!inlineHistory ? { position: 'relative' as const } : {}),
      ...(!inlineHistory && historyOpen ? { minHeight: 'min(78dvh, 640px)' } : {}),
    }}>
      {historyOpen && (
        <div style={{ position: 'absolute', inset: 0, zIndex: 5, background: 'var(--surface)', display: 'flex', flexDirection: 'column', overflow: 'hidden', borderRadius: inlineHistory ? 20 : 0 }}>
          <CustomerOrdersContent
            restaurantId={restaurantId}
            customerName={order.customerName}
            customerPhone={order.customerPhone!}
            onClose={() => setShowCustomerHistory(false)}
            onCloseAll={hideHeader ? undefined : onClose}
          />
        </div>
      )}
      {editCustomer && (
        <div className="pos-modal-overlay" onClick={() => setEditCustomer(false)}>
          <div className="pos-modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 360, width: '100%' }}>
            <div className="pos-modal-title">Editar cliente</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 18 }}>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-3)', display: 'block', marginBottom: 5 }}>Nombre</label>
                <input value={editName} onChange={e => setEditName(e.target.value)} placeholder="Nombre del cliente" style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1.5px solid var(--line)', fontFamily: 'var(--sans)', fontSize: 14, color: 'var(--ink)', background: 'var(--surface)', outline: 'none', boxSizing: 'border-box' }} />
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-3)', display: 'block', marginBottom: 5 }}>Teléfono</label>
                <input value={editPhone} onChange={e => setEditPhone(e.target.value)} placeholder="+56 9 1234 5678" type="tel" style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1.5px solid var(--line)', fontFamily: 'var(--sans)', fontSize: 14, color: 'var(--ink)', background: 'var(--surface)', outline: 'none', boxSizing: 'border-box' }} />
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-3)', display: 'block', marginBottom: 5 }}>Email</label>
                <input value={editEmail} onChange={e => setEditEmail(e.target.value)} placeholder="correo@ejemplo.com" type="email" style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1.5px solid var(--line)', fontFamily: 'var(--sans)', fontSize: 14, color: 'var(--ink)', background: 'var(--surface)', outline: 'none', boxSizing: 'border-box' }} />
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="pos-modal-cancel" style={{ flex: 1 }} onClick={() => setEditCustomer(false)}>Cancelar</button>
              <button className="pos-modal-ok" style={{ flex: 1, opacity: savingCustomer ? 0.6 : 1 }} disabled={savingCustomer} onClick={handleSaveCustomer}>{savingCustomer ? 'Guardando…' : 'Guardar'}</button>
            </div>
          </div>
        </div>
      )}
      {/* Header */}
      {isDineIn ? (
        <MesaDetailHeader order={order} onClose={onClose} />
      ) : (
      <div style={{ flexShrink: 0, borderBottom: '1px solid var(--line)' }}>
        {/* Fila superior: nro pedido */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 22px 0px' }}>
          <span style={{ fontFamily: 'var(--mono)', fontSize: 15, fontWeight: 600, color: 'var(--ink-3)', letterSpacing: '.04em', textTransform: 'uppercase', whiteSpace: 'nowrap' }}>
            {isDineIn ? (
              <>{order.tableLabel ? (/^\d+$/.test(order.tableLabel) ? `Mesa ${order.tableLabel}` : order.tableLabel) : 'Mesa'}</>
            ) : (
              <>Pedido #{order.orderReference ?? order.id.slice(-6)}</>
            )}
          </span>
          <span style={{ flex: 1 }} />
          {/* Cerrar el detalle (útil sobre todo en móvil, donde ocupa la pantalla).
              En la pantalla unificada el top-bar propio lleva "← Pedidos", así que se oculta. */}
          {!hideHeader && (
          <button
            onClick={onClose}
            aria-label="Cerrar"
            title="Cerrar"
            style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, width: 32, height: 32, borderRadius: 8, background: 'var(--sunk)', border: '1px solid var(--line)', cursor: 'pointer', color: 'var(--ink-2)' }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>
          </button>
          )}
        </div>

        {/* Fila inferior: nombre cliente + pill historial */}
        <div style={{ display: 'flex', flexDirection: 'column', padding: '3px 22px 10px', minWidth: 0, gap: 1 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            <div style={{ fontWeight: 800, fontSize: 20, color: 'var(--ink)', lineHeight: 1.2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: '0 1 auto', minWidth: 0, marginTop: -2 }}>
              {displayName(order.customerName || 'Cliente')}
            </div>
            <button
              onClick={() => { setEditName(order.customerName || ''); setEditPhone(order.customerPhone || ''); setEditCustomer(true) }}
              title="Editar cliente"
              style={{ display: 'inline-flex', alignItems: 'center', flexShrink: 0, background: 'none', border: 'none', cursor: 'pointer', padding: 4, color: 'var(--ink-3)', lineHeight: 0 }}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
            </button>
            {order.customerPhone && customerCount !== null && (
              <button
                onClick={() => setShowCustomerHistory(true)}
                title="Ver historial del cliente"
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 4, flexShrink: 0,
                  fontFamily: 'var(--mono)', fontSize: 13, fontWeight: 700,
                  padding: '3px 10px', borderRadius: 20,
                  background: customerCount > 1 ? 'var(--amber-tint)' : 'var(--sunk)',
                  color: customerCount > 1 ? 'var(--amber-press)' : 'var(--ink-3)',
                  border: `1px solid ${customerCount > 1 ? 'var(--amber)' : 'var(--line)'}`,
                  cursor: 'pointer', transition: 'opacity .12s',
                }}
              >
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>
                {customerCount} pedido{customerCount !== 1 ? 's' : ''}
              </button>
            )}
          </div>
          {isDineIn && (() => {
            const m = (order.rawPayload && typeof order.rawPayload === 'object' && !Array.isArray(order.rawPayload) ? (order.rawPayload as Record<string, unknown>).mesa : null) as { covers?: number; garzon?: string } | null
            const nCovers = m?.covers, garzon = m?.garzon
            if (!nCovers && !garzon) return null
            return (
              <div style={{ display: 'flex', alignItems: 'center', gap: 16, fontSize: 14, color: 'var(--ink-2)', marginTop: 6, flexWrap: 'wrap' }}>
                {nCovers ? (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="8" r="4"/><path d="M20 20c0-4.418-3.582-8-8-8s-8 3.582-8 8z"/></svg>
                    {nCovers} {nCovers === 1 ? 'comensal' : 'comensales'}
                  </span>
                ) : null}
                {garzon ? (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
                    {garzon}
                  </span>
                ) : null}
              </div>
            )
          })()}
          {order.customerPhone && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 14, color: 'var(--ink-2)', marginTop: 6 }}>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07A19.5 19.5 0 0 1 4.69 12 19.79 19.79 0 0 1 1.61 3.42 2 2 0 0 1 3.6 1.26h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L7.91 8.85a16 16 0 0 0 6.16 6.16l.96-.96a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z"/></svg>
              {order.customerPhone}
            </div>
          )}
          {(() => {
            const email = order.customerEmail ||
              (order.rawPayload && typeof order.rawPayload === 'object'
                ? (order.rawPayload as Record<string, unknown>)?.customerEmail as string | null
                : null)
            return email ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 14, color: 'var(--ink-2)', marginTop: 2 }}>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/></svg>
                {email}
              </div>
            ) : null
          })()}
        </div>
      </div>
      )}

      {/* Scrollable body */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '16px 22px', display: 'flex', flexDirection: 'column', gap: 16 }}>

        {/* Seguimiento del reparto — cinta full-width, pegada al header. Uber Eats y
            Uber Direct usan su propio seguimiento (order.courier); el resto, Delifast. */}
        {isDelivery && (
          <div style={{ margin: '-16px -22px 0', borderTop: '1px solid var(--line)', borderBottom: '1px solid var(--line)', background: 'var(--sunk)' }}>
            {(order.vendorName || '').toLowerCase().includes('uber eats')
              ? <UberTracking key={order.id} order={order} ribbon />
              : isUberDirectCourier(order.courier)
              ? <UberDirectTracking key={order.id} order={order} ribbon />
              : !!order.pyaShippingId
              // PedidosYa: seguimiento propio (repartidor + ETA + PIN, por polling).
              ? <PedidosYaTracking key={order.id} order={order} restaurantId={order._branchId || restaurantId} ribbon />
              : (!!order.assignedDriverId && !order.delifastVentaId && !order.uberDeliveryId && !order.pyaShippingId)
              // Repartidor PROPIO (app QuieroComer Delivery): ribbon propio (no Delifast).
              ? (() => {
                  const delivered = order.opsStage === 'delivered'
                  // "Ver en vivo" → la MISMA página que ve el cliente (/pedido/<OnlineOrder id>);
                  // fallback a /track/<token> si el pedido no nació en QuieroComer.
                  const onlineId = order.externalId?.startsWith('oo-') ? order.externalId.slice(3) : null
                  const liveHref = onlineId ? `/pedido/${onlineId}` : (order.trackingToken ? `/track/${order.trackingToken}` : null)
                  return (
                    <div style={{ padding: '12px 22px', display: 'flex', alignItems: 'center', gap: 12 }}>
                      <div style={{ width: 36, height: 36, borderRadius: 10, display: 'grid', placeItems: 'center', background: delivered ? '#f1f5f9' : '#dbeafe', color: delivered ? '#475569' : '#1d4ed8', flexShrink: 0 }}>
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="6" cy="18" r="2"/><circle cx="18" cy="18" r="2"/><path d="M8 18h8M4 6h4l2.5 8M15 10h3l2 4"/></svg>
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--ink)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{order.assignedTo || 'Repartidor'}</div>
                        <div style={{ fontSize: 12.5, color: delivered ? 'var(--ink-3)' : '#1d4ed8', fontWeight: 600 }}>{delivered ? 'Entregado' : 'En reparto'} · QuieroComer Delivery</div>
                      </div>
                      {liveHref && (
                        <a href={liveHref} target="_blank" rel="noreferrer" style={{ fontSize: 12.5, fontWeight: 700, color: '#1d4ed8', textDecoration: 'none', padding: '6px 12px', borderRadius: 8, border: '1px solid #93c5fd', whiteSpace: 'nowrap' }}>Ver en vivo ↗</a>
                      )}
                    </div>
                  )
                })()
              : <DelifastTracking key={order.id} restaurantId={restaurantId} posOrderId={order.id} ribbon trackingToken={order.trackingToken} />}
          </div>
        )}
        {/* Dirección + hora (en mesa ya van en el encabezado) */}
        {!isDineIn && (order.createdAt || (isDelivery && order.addressLine)) && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {isDelivery && order.addressLine ? (
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, fontSize: 15, color: 'var(--ink-2)' }}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ marginTop: 2, flexShrink: 0 }}><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
                {cleanAddr(order.addressLine)}
              </div>
            ) : !isDelivery && !isDineIn ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 15, color: 'var(--ink-2)' }}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ flexShrink: 0 }}><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>
                Retiro en local
              </div>
            ) : null}
            {order.createdAt && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, color: 'var(--ink-3)' }}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ flexShrink: 0 }}><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
                {isDineIn ? 'Abierta a las' : 'Realizado a las'} {fmtTimeAmPm(order.createdAt)}
              </div>
            )}
            {isDineIn && (() => {
              const meta = (order.rawPayload && typeof order.rawPayload === 'object' && !Array.isArray(order.rawPayload) ? (order.rawPayload as Record<string, any>).mesa : null) as { garzon?: string; covers?: number } | null
              return (meta?.covers || meta?.garzon) ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, color: 'var(--ink-3)' }}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ flexShrink: 0 }}><circle cx="12" cy="8" r="4"/><path d="M20 20c0-4.418-3.582-8-8-8s-8 3.582-8 8"/></svg>
                  {meta.covers && <span>{meta.covers} {meta.covers === 1 ? 'comensal' : 'comensales'}</span>}
                  {meta.garzon && <span>· {meta.garzon}</span>}
                </div>
              ) : null
            })()}
          </div>
        )}

        {/* Notas del pedido */}
        {(() => {
          const orderNotes = (order.rawPayload && typeof order.rawPayload === 'object')
            ? (order.rawPayload as Record<string, unknown>).orderNotes as string | undefined
            : undefined
          return orderNotes ? (
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 9, padding: '10px 13px', borderRadius: 9, background: 'var(--amber-tint)', border: '1px solid var(--amber)' }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--amber-press)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, marginTop: 1 }}><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
              <span style={{ fontSize: 14, color: 'var(--ink)', fontStyle: 'italic', lineHeight: 1.45 }}>{orderNotes}</span>
            </div>
          ) : null
        })()}

        {/* Items — mismo CRUD (cortesía + eliminar) en mesa y venta rápida */}
        <OrderItems
          lines={lines}
          onCourtesy={!paidReal ? markCourtesy : undefined}
          courtesyBusy={courtesyBusy}
          onRemove={!paidReal && lines.length > 1 ? removeItemLine : undefined}
          removeBusy={removeBusy}
        />

        {/* Totals */}
        <div style={{ borderTop: '1px dashed var(--line)', paddingTop: 14, display: 'flex', flexDirection: 'column', gap: 11 }}>
          {order.deliveryFee > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 15, color: 'var(--ink-2)' }}>
              <span>Despacho</span>
              <span style={{ fontFamily: 'var(--mono)' }}>{clp(order.deliveryFee)}</span>
            </div>
          )}
          <CouponDiscountRow discountAmount={order.discountAmount} couponCode={order.couponCode} totalAmount={order.totalAmount} fontSize={15} />
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: isDineIn ? 24 : 20, fontWeight: 800, color: 'var(--ink)', letterSpacing: isDineIn ? '-.02em' : undefined }}>
            {isDineIn
              ? <span style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--ink-3)', letterSpacing: 0 }}>Total · {lines.reduce((n, l) => n + l.qty, 0)} {lines.reduce((n, l) => n + l.qty, 0) === 1 ? 'producto' : 'productos'}</span>
              : <span>Total</span>}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {showPayment && (paidReal ? (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, fontWeight: 700, letterSpacing: '.05em', textTransform: 'uppercase', borderRadius: 6, padding: '3px 9px', background: '#f0fdf4', color: '#16a34a' }}>
                  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M20 6L9 17l-5-5"/></svg>
                  Pagado
                </span>
              ) : (
                <span style={{ display: 'inline-flex', alignItems: 'center', fontSize: 11, fontWeight: 700, letterSpacing: '.05em', textTransform: 'uppercase', borderRadius: 6, padding: '3px 9px', background: 'transparent', color: AMBER, border: `1px solid ${AMBER}55` }}>
                  Por pagar
                </span>
              ))}
              <span style={{ fontFamily: isDineIn ? 'var(--sans)' : 'var(--mono)', fontVariantNumeric: 'tabular-nums' }}>{clp(order.totalAmount)}</span>
            </div>
          </div>
          {paid && order.tipAmount > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: '#16a34a' }}>
              <span>Propina</span>
              <span style={{ fontFamily: 'var(--mono)' }}>{clp(order.tipAmount)}</span>
            </div>
          )}
          {/* Cobro hecho en caja: con qué se cobró y «Corregir cobro» (abre el cobro de nuevo). */}
          {pagoCaja && medioCobro && (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, fontSize: 14, color: 'var(--ink-3)', marginTop: 2 }}>
              <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>Cobrado con {medioCobro}</span>
              {puedeCorregir && (
                <button
                  onClick={handleUnpay}
                  disabled={unpaying}
                  style={{
                    flexShrink: 0, padding: 0, border: 'none', background: 'none', whiteSpace: 'nowrap',
                    color: '#A86E00', cursor: unpaying ? 'wait' : 'pointer', opacity: unpaying ? 0.6 : 1,
                    fontFamily: 'var(--sans)', fontSize: 14, fontWeight: 700,
                    textDecoration: 'underline', textUnderlineOffset: 3,
                  }}
                >
                  {unpaying ? 'Deshaciendo…' : 'Corregir cobro'}
                </button>
              )}
            </div>
          )}
        </div>


        {/* Cobro — solo si está bloqueado (intentó avanzar sin cobrar).
            En la pantalla unificada el cobro vive en el panel derecho, así que se oculta. */}
        {!paid && blocked && !hideCharge && (
          <div style={{ borderRadius: 12, overflow: 'hidden', border: `1.5px solid ${RED}` }}>
            <CobroStrip
              order={order} next={next} blocked={blocked} busy={busy}
              onCobro={onCobro} onBlock={onBlock} onStageChange={onStageChange} onDismissBlock={onDismissBlock}
            />
          </div>
        )}

        {/* Mesa (dine-in): agregar ítems a la cuenta corriente (nueva ronda).
            Abre el tomador de pedidos NUEVO (PosQuickOrder, modo mesa) vía evento que
            escucha page.tsx → openNewOrder({label, orderId}). Antes navegaba a la página
            /pos/mesa/[label] (el tomador antiguo). */}
        {isDineIn && !paidReal && !otraSucursal && (
          <button
            onClick={() => {
              if (typeof window !== 'undefined') {
                window.dispatchEvent(new CustomEvent('pos:add-to-mesa', { detail: { label: order.tableLabel || '', orderId: order.id } }))
              }
              onClose?.()
            }}
            style={{
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, width: '100%',
              padding: '15px 14px', borderRadius: 16, border: '1.5px dashed #e3b06a',
              background: '#fffaf3', color: '#c06d00',
              cursor: 'pointer', fontFamily: 'var(--sans)', fontSize: 15, fontWeight: 700,
            }}
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><path d="M12 5v14M5 12h14"/></svg>
            Agregar productos
          </button>
        )}


        {/* Acciones: Cobrar + Imprimir + Anular */}
        <div style={{ borderTop: '1px solid var(--line)', paddingTop: 12, marginTop: 4, display: 'flex', flexDirection: 'column', gap: 8 }}>
          {/* Cobrar — oculto en la pantalla unificada (el cobro está en el panel derecho). */}
          {!paid && !hideCharge && (
            <button
              onClick={() => onCobro(order)}
              style={{
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, width: '100%',
                padding: '10px 14px', borderRadius: 10, border: '1.5px solid var(--amber)',
                background: 'none', color: 'var(--amber-ink,var(--amber))',
                cursor: 'pointer', fontFamily: 'var(--sans)', fontSize: 13, fontWeight: 700,
              }}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/></svg>
              Cobrar {clp(Math.max(0, (order.totalAmount || 0) - (order.paidAmount || 0)) || order.totalAmount)}
            </button>
          )}
          {/* Cerrar mesa — cuando el cobro obligatorio está apagado no hay flujo de
              cobro, así que cerrar la mesa (marcarla entregada sin pago) es la acción
              normal. Con cobro activo esto NO se muestra: ahí se cierra al Cobrar y la
              excepción de crédito es el enlace discreto "Cerrar sin cobrar" de abajo. */}
          {isDineIn && !paidReal && !otraSucursal && !chargesEnabled && (
            <button
              onClick={handleCloseUnpaid}
              disabled={closingUnpaid}
              style={{
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, width: '100%',
                padding: '10px 14px', borderRadius: 10, border: '1px solid var(--jade)',
                background: 'none', color: 'var(--jade)', cursor: closingUnpaid ? 'wait' : 'pointer',
                fontFamily: 'var(--sans)', fontSize: 13, fontWeight: 700, opacity: closingUnpaid ? 0.6 : 1,
              }}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}><path d="M20 6L9 17l-5-5"/></svg>
              {closingUnpaid ? 'Cerrando…' : 'Cerrar mesa'}
            </button>
          )}
          {/* Marcar entregado — solo delivery/retiro (mesa se cierra al cobrar) */}
          {order.opsStage !== 'delivered' && !isDineIn && (
            <button
              onClick={handleFinalize}
              disabled={finalizing}
              style={{
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, width: '100%',
                padding: '10px 14px', borderRadius: 10, border: '1px solid var(--jade)',
                background: 'none', color: 'var(--jade)', cursor: finalizing ? 'wait' : 'pointer',
                fontFamily: 'var(--sans)', fontSize: 13, fontWeight: 700,
                opacity: finalizing ? 0.6 : 1, transition: 'background .12s',
              }}
            >
              {finalizing ? (
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" style={{ animation: 'spin 1s linear infinite', flexShrink: 0 }}><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>
              ) : (
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}><path d="M20 6L9 17l-5-5"/></svg>
              )}
              {finalizing ? 'Marcando…' : 'Marcar entregado'}
            </button>
          )}
          {/* Imprimir ticket */}
          <div style={{ position: 'relative' }}>
            <button
              onClick={() => setPrintOpen(o => !o)}
              disabled={!!printing}
              style={{
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, width: '100%',
                padding: '10px 14px', borderRadius: 10,
                border: `1px solid ${printOpen ? 'var(--ink-3)' : 'var(--line)'}`,
                background: printOpen ? 'var(--sunk)' : 'none',
                color: 'var(--ink)', cursor: 'pointer', fontFamily: 'var(--sans)', fontSize: 13, fontWeight: 600,
                opacity: printing ? 0.6 : 1, transition: 'background .12s, border-color .12s',
              }}
            >
              {printing ? (
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" style={{ animation: 'spin 1s linear infinite', flexShrink: 0 }}><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>
              ) : (
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
                  <path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>
                </svg>
              )}
              Imprimir ticket
            </button>
            {printOpen && (
              <>
                <div onClick={() => setPrintOpen(false)} style={{ position: 'fixed', inset: 0, zIndex: 9 }} />
                <div style={{ position: 'absolute', bottom: 'calc(100% + 6px)', left: 0, zIndex: 100, background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 12, overflow: 'hidden', minWidth: 200, boxShadow: '0 8px 24px rgba(0,0,0,.12)' }}>
                  <button onClick={() => handlePrint('ticket')} style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', padding: '12px 14px', border: 'none', background: 'transparent', cursor: 'pointer', fontSize: 14, color: 'var(--ink)', fontFamily: 'var(--sans)', fontWeight: 500, textAlign: 'left' }}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>
                    Ticket de caja
                  </button>
                  <div style={{ height: 1, background: 'var(--line)' }} />
                  <button onClick={() => handlePrint('precuenta')} style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', padding: '12px 14px', border: 'none', background: 'transparent', cursor: 'pointer', fontSize: 14, color: 'var(--ink)', fontFamily: 'var(--sans)', fontWeight: 500, textAlign: 'left' }}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/></svg>
                    Precuenta garzones
                  </button>
                  {pagoCaja && (<>
                    <div style={{ height: 1, background: 'var(--line)' }} />
                    <button onClick={handlePrintComprobante} style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', padding: '12px 14px', border: 'none', background: 'transparent', cursor: 'pointer', fontSize: 14, color: 'var(--ink)', fontFamily: 'var(--sans)', fontWeight: 500, textAlign: 'left' }}>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 2v20l3-2 3 2 3-2 3 2 3-2 1 .7V2l-1 .7-3-2-3 2-3-2-3 2-3-2z"/><line x1="8" y1="8" x2="16" y2="8"/><line x1="8" y1="12" x2="16" y2="12"/></svg>
                      Comprobante de pago
                    </button>
                  </>)}
                  {/* Mesa: precuentas separadas (cuentas por cliente / por productos). */}
                  {isDineIn && perClient && (<>
                    <button onClick={() => { setPrintOpen(false); setClientSel(new Set(seatGroups().map(g => g.seat))); setClientOpen(true) }} style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', padding: '12px 14px', border: 'none', background: 'transparent', cursor: 'pointer', fontSize: 14, color: 'var(--ink)', fontFamily: 'var(--sans)', fontWeight: 500, textAlign: 'left' }}>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
                      Precuenta por cliente…
                    </button>
                    <button onClick={() => { setPrintOpen(false); setSplitSel(new Set()); setSplitOpen(true) }} style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', padding: '12px 14px', border: 'none', background: 'transparent', cursor: 'pointer', fontSize: 14, color: 'var(--ink)', fontFamily: 'var(--sans)', fontWeight: 500, textAlign: 'left' }}>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>
                      Cuentas por productos…
                    </button>
                  </>)}
                  <div style={{ height: 1, background: 'var(--line)' }} />
                  <button onClick={() => handlePrint('kitchen')} style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', padding: '12px 14px', border: 'none', background: 'transparent', cursor: 'pointer', fontSize: 14, color: 'var(--ink)', fontFamily: 'var(--sans)', fontWeight: 500, textAlign: 'left' }}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M18 8h1a4 4 0 0 1 0 8h-1"/><path d="M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8z"/><line x1="6" y1="1" x2="6" y2="4"/><line x1="10" y1="1" x2="10" y2="4"/><line x1="14" y1="1" x2="14" y2="4"/></svg>
                    Comanda cocina
                  </button>
                </div>
              </>
            )}
            {printMsg && (
              <div style={{ position: 'absolute', bottom: 'calc(100% + 6px)', left: 0, fontSize: 12, fontWeight: 600, color: printMsg.startsWith('✓') ? 'var(--jade)' : '#e05252', background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 8, padding: '5px 11px', whiteSpace: 'nowrap', zIndex: 10 }}>
                {printMsg}
              </div>
            )}
          </div>

          {/* Anular pedido */}
          <AnularPedido confirm={confirmCancel} setConfirm={setConfirmCancel} reason={cancelReason} setReason={setCancelReason} canceling={canceling} onConfirm={handleCancel} noBorder />

          {/* Mesa: cerrar sin cobrar (crédito/cortesía). Enlace pequeño y discreto.
              Solo con cobro activo; sin cobro se usa el botón "Cerrar mesa" de arriba. */}
          {isDineIn && !paidReal && !otraSucursal && chargesEnabled && (
            <button
              onClick={handleCloseUnpaid}
              disabled={closingUnpaid}
              title="Sacar la mesa del tablero sin registrar pago (venta a crédito / cortesía)"
              style={{
                alignSelf: 'center', marginTop: 2, padding: '4px 8px', border: 'none', background: 'none',
                color: 'var(--ink-3)', cursor: closingUnpaid ? 'wait' : 'pointer',
                fontFamily: 'var(--sans)', fontSize: 11, fontWeight: 500, opacity: closingUnpaid ? 0.6 : 0.7,
                textDecoration: 'underline', textUnderlineOffset: 2,
              }}
            >
              {closingUnpaid ? 'Cerrando…' : 'Cerrar sin cobrar'}
            </button>
          )}
        </div>
      </div>

      {/* Precuenta por cliente: elige qué comensales imprimir (todos o por separado).
          Cada seleccionado sale como una precuenta aparte, en un solo job. */}
      {clientOpen && (() => {
        const groups = seatGroups()
        const allSeats = groups.map(g => g.seat)
        const allOn = allSeats.length > 0 && allSeats.every(s => clientSel.has(s))
        const toggle = (s: number) => setClientSel(prev => { const n = new Set(prev); if (n.has(s)) n.delete(s); else n.add(s); return n })
        const toggleAll = () => setClientSel(allOn ? new Set() : new Set(allSeats))
        const selGroups = groups.filter(g => clientSel.has(g.seat))
        const selTotal = selGroups.reduce((s, g) => s + g.lines.reduce((t, l) => t + (l.price || 0) * l.qty, 0), 0)
        return (
          <div onClick={() => setClientOpen(false)} style={{ position: 'fixed', inset: 0, zIndex: 120, background: 'rgba(27,26,23,.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
            <div onClick={e => e.stopPropagation()} style={{ width: '100%', maxWidth: 440, maxHeight: '86vh', display: 'flex', flexDirection: 'column', background: 'var(--surface)', borderRadius: 16, border: '1px solid var(--line)', overflow: 'hidden' }}>
              <div style={{ padding: '16px 18px', borderBottom: '1px solid var(--line)' }}>
                <div style={{ fontSize: 17, fontWeight: 800, color: 'var(--ink)' }}>Precuenta por cliente</div>
                <div style={{ fontSize: 12.5, color: 'var(--ink-3)', marginTop: 2 }}>Elige qué comensales imprimir. Cada uno sale en una precuenta aparte.</div>
              </div>
              {groups.length === 0 ? (
                <div style={{ padding: 24, textAlign: 'center', color: 'var(--ink-3)', fontSize: 14 }}>Sin productos</div>
              ) : (<>
                <button onClick={toggleAll} style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', padding: '11px 18px', border: 'none', borderBottom: '1px solid var(--line)', background: 'transparent', cursor: 'pointer', textAlign: 'left' }}>
                  <span style={{ width: 20, height: 20, borderRadius: 6, flexShrink: 0, border: `2px solid ${allOn ? 'var(--amber)' : 'var(--ink-3)'}`, background: allOn ? 'var(--amber)' : 'transparent', display: 'grid', placeItems: 'center' }}>
                    {allOn && <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3.5"><polyline points="20 6 9 17 4 12"/></svg>}
                  </span>
                  <span style={{ flex: 1, fontSize: 14, fontWeight: 700, color: 'var(--ink)' }}>Seleccionar todos</span>
                </button>
                <div style={{ flex: 1, overflowY: 'auto', padding: '6px 0' }}>
                  {groups.map(g => {
                    const on = clientSel.has(g.seat)
                    const subtotal = g.lines.reduce((t, l) => t + (l.price || 0) * l.qty, 0)
                    const nItems = g.lines.reduce((t, l) => t + l.qty, 0)
                    return (
                      <button key={g.seat} onClick={() => toggle(g.seat)} style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', padding: '11px 18px', border: 'none', borderBottom: '1px solid var(--line)', background: on ? 'var(--amber-tint)' : 'transparent', cursor: 'pointer', textAlign: 'left' }}>
                        <span style={{ width: 20, height: 20, borderRadius: 6, flexShrink: 0, border: `2px solid ${on ? 'var(--amber)' : 'var(--ink-3)'}`, background: on ? 'var(--amber)' : 'transparent', display: 'grid', placeItems: 'center' }}>
                          {on && <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3.5"><polyline points="20 6 9 17 4 12"/></svg>}
                        </span>
                        <span style={{ flex: 1, minWidth: 0 }}>
                          <span style={{ display: 'block', fontSize: 14, fontWeight: 700, color: 'var(--ink)' }}>{g.suffix}</span>
                          <span style={{ fontSize: 11.5, color: 'var(--ink-3)' }}>{nItems} {nItems === 1 ? 'producto' : 'productos'}</span>
                        </span>
                        <span style={{ fontFamily: 'var(--mono)', fontSize: 13, color: 'var(--ink-2)', fontVariantNumeric: 'tabular-nums' }}>{clp(subtotal)}</span>
                      </button>
                    )
                  })}
                </div>
              </>)}
              <div style={{ padding: '12px 18px', borderTop: '1px solid var(--line)', display: 'flex', alignItems: 'center', gap: 10 }}>
                <button onClick={() => setClientOpen(false)} style={{ padding: '11px 16px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--surface)', color: 'var(--ink-2)', fontWeight: 600, fontSize: 14, cursor: 'pointer', fontFamily: 'var(--sans)' }}>Cancelar</button>
                <button onClick={() => void handlePrintPorCliente(new Set(clientSel))} disabled={clientSel.size === 0 || printing === 'precuenta'} style={{ flex: 1, padding: '11px 16px', borderRadius: 10, border: 'none', background: clientSel.size === 0 ? 'var(--line)' : 'var(--amber)', color: clientSel.size === 0 ? 'var(--ink-3)' : '#fff', fontWeight: 700, fontSize: 14, cursor: clientSel.size === 0 ? 'not-allowed' : 'pointer', fontFamily: 'var(--sans)' }}>
                  {printing === 'precuenta' ? 'Imprimiendo…' : `Imprimir ${clientSel.size} ${clientSel.size === 1 ? 'precuenta' : 'precuentas'} · ${clp(selTotal)}`}
                </button>
              </div>
              {printMsg && <div style={{ padding: '0 18px 12px', fontSize: 12.5, fontWeight: 600, color: printMsg.startsWith('✓') ? 'var(--jade)' : '#e05252' }}>{printMsg}</div>}
            </div>
          </div>
        )
      })()}

      {/* Cuentas por productos (selección manual): marca qué ítems van en esta
          precuenta e imprímela; repite para armar las demás cuentas. */}
      {splitOpen && (() => {
        const lines = itemLines(order.items).filter(l => !l.courtesy)
        const gn = (order.rawPayload && typeof order.rawPayload === 'object' && !Array.isArray(order.rawPayload) ? ((order.rawPayload as Record<string, any>).mesa?.guestNames) : null) as Record<string, string> | null
        const seatLbl = (s: number | null) => !s ? '' : (gn?.[String(s)]?.trim() || `Cliente ${s}`)
        const selTotal = lines.filter(l => splitSel.has(l.idx)).reduce((s, l) => s + (l.price || 0) * l.qty, 0)
        const toggle = (idx: number) => setSplitSel(prev => { const n = new Set(prev); if (n.has(idx)) n.delete(idx); else n.add(idx); return n })
        return (
          <div onClick={() => setSplitOpen(false)} style={{ position: 'fixed', inset: 0, zIndex: 120, background: 'rgba(27,26,23,.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
            <div onClick={e => e.stopPropagation()} style={{ width: '100%', maxWidth: 440, maxHeight: '86vh', display: 'flex', flexDirection: 'column', background: 'var(--surface)', borderRadius: 16, border: '1px solid var(--line)', overflow: 'hidden' }}>
              <div style={{ padding: '16px 18px', borderBottom: '1px solid var(--line)' }}>
                <div style={{ fontSize: 17, fontWeight: 800, color: 'var(--ink)' }}>Cuenta por productos</div>
                <div style={{ fontSize: 12.5, color: 'var(--ink-3)', marginTop: 2 }}>Marca los productos de esta cuenta e imprime. Repite para las demás.</div>
              </div>
              <div style={{ flex: 1, overflowY: 'auto', padding: '6px 0' }}>
                {lines.length === 0 ? (
                  <div style={{ padding: 24, textAlign: 'center', color: 'var(--ink-3)', fontSize: 14 }}>Sin productos</div>
                ) : lines.map(l => {
                  const on = splitSel.has(l.idx)
                  return (
                    <button key={l.idx} onClick={() => toggle(l.idx)} style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', padding: '11px 18px', border: 'none', borderBottom: '1px solid var(--line)', background: on ? 'var(--amber-tint)' : 'transparent', cursor: 'pointer', textAlign: 'left' }}>
                      <span style={{ width: 20, height: 20, borderRadius: 6, flexShrink: 0, border: `2px solid ${on ? 'var(--amber)' : 'var(--ink-3)'}`, background: on ? 'var(--amber)' : 'transparent', display: 'grid', placeItems: 'center' }}>
                        {on && <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3.5"><polyline points="20 6 9 17 4 12"/></svg>}
                      </span>
                      <span style={{ flex: 1, minWidth: 0 }}>
                        <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--ink)' }}>{l.qty}× {l.name}</span>
                        {l.seat ? <span style={{ marginLeft: 8, fontSize: 11, fontWeight: 700, color: 'var(--amber-ink,var(--amber-press))' }}>{seatLbl(l.seat)}</span> : null}
                      </span>
                      <span style={{ fontFamily: 'var(--mono)', fontSize: 13, color: 'var(--ink-2)', fontVariantNumeric: 'tabular-nums' }}>{clp((l.price || 0) * l.qty)}</span>
                    </button>
                  )
                })}
              </div>
              <div style={{ padding: '12px 18px', borderTop: '1px solid var(--line)', display: 'flex', alignItems: 'center', gap: 10 }}>
                <button onClick={() => setSplitOpen(false)} style={{ padding: '11px 16px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--surface)', color: 'var(--ink-2)', fontWeight: 600, fontSize: 14, cursor: 'pointer', fontFamily: 'var(--sans)' }}>Listo</button>
                <button onClick={handlePrintSeleccion} disabled={splitSel.size === 0 || printing === 'precuenta'} style={{ flex: 1, padding: '11px 16px', borderRadius: 10, border: 'none', background: splitSel.size === 0 ? 'var(--line)' : 'var(--amber)', color: splitSel.size === 0 ? 'var(--ink-3)' : '#fff', fontWeight: 700, fontSize: 14, cursor: splitSel.size === 0 ? 'not-allowed' : 'pointer', fontFamily: 'var(--sans)' }}>
                  {printing === 'precuenta' ? 'Imprimiendo…' : `Imprimir cuenta (${splitSel.size}) · ${clp(selTotal)}`}
                </button>
              </div>
              {printMsg && <div style={{ padding: '0 18px 12px', fontSize: 12.5, fontWeight: 600, color: printMsg.startsWith('✓') ? 'var(--jade)' : '#e05252' }}>{printMsg}</div>}
            </div>
          </div>
        )
      })()}
    </div>
  )
}

// ── Mesa ocupada: encabezado e ítems con el diseño del tomador de pedidos ──
function MesaDetailHeader({ order, onClose }: { order: PosOrderLite; onClose: () => void }) {
  const raw = order.tableLabel || ''
  const label = raw.replace(/^mesa\s+/i, '') || raw || '—'
  const m = (order.rawPayload && typeof order.rawPayload === 'object' && !Array.isArray(order.rawPayload) ? (order.rawPayload as Record<string, unknown>).mesa : null) as { covers?: number; garzon?: string } | null
  const bits = [
    m?.covers ? `${m.covers} ${m.covers === 1 ? 'persona' : 'personas'}` : null,
    m?.garzon ? `Garzón: ${m.garzon}` : null,
    order.createdAt ? `Abierta ${fmtTimeAmPm(order.createdAt)}` : null,
  ].filter(Boolean) as string[]
  return (
    <div style={{ flexShrink: 0, display: 'flex', alignItems: 'center', gap: 12, padding: '14px 18px', background: 'var(--surface)', borderBottom: '1px solid var(--line)' }}>
      <div style={{ width: 46, height: 46, borderRadius: 14, background: '#fdf1e1', color: '#d97706', display: 'grid', placeItems: 'center', flexShrink: 0, fontWeight: 800, fontSize: label.length > 2 ? 15 : 19 }}>
        {label.length <= 3 ? label : <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v10"/><path d="M19 8v10"/><path d="M3 18h18"/></svg>}
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 19, fontWeight: 800, color: 'var(--ink)', letterSpacing: '-.02em' }}>{/^\d+$/.test(label) ? `Mesa ${label}` : raw || 'Mesa'}</div>
        {bits.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '2px 6px', fontSize: 12.5, color: 'var(--ink-3)', marginTop: 2 }}>
            {bits.map((b, i) => (
              <span key={b} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap' }}>
                {i > 0 && <span aria-hidden style={{ width: 3, height: 3, borderRadius: 9, background: 'var(--line-strong)' }} />}
                {b}
              </span>
            ))}
          </div>
        )}
      </div>
      <button onClick={onClose} aria-label="Cerrar" title="Cerrar"
        style={{ width: 38, height: 38, borderRadius: 12, border: 'none', background: '#f1f0ec', color: 'var(--ink-2)', display: 'grid', placeItems: 'center', cursor: 'pointer', flexShrink: 0 }}>
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>
      </button>
    </div>
  )
}

// Lista de productos del detalle (mesa + venta rápida): tarjetas compactas con
// cortesía ("invita la casa") y eliminar. Al eliminar, el backend reencola una
// comanda de ANULACIÓN a cocina. Más chica que las tarjetas grandes de antes.
function OrderItems({ lines, onCourtesy, courtesyBusy, onRemove, removeBusy }: {
  lines: ItemLine[]
  onCourtesy?: (idx: number, courtesy: boolean, reason: string) => void
  courtesyBusy?: number | null
  onRemove?: (idx: number) => void
  removeBusy?: number | null
}) {
  const count = lines.reduce((n, l) => n + l.qty, 0)
  const [editing, setEditing] = useState<number | null>(null)
  const [reason, setReason] = useState('')
  const [confirmDel, setConfirmDel] = useState<number | null>(null)
  const field: React.CSSProperties = { width: '100%', padding: '8px 10px', borderRadius: 9, border: '1px solid var(--line)', background: 'var(--sunk)', fontSize: 13.5, color: 'var(--ink)', outline: 'none', boxSizing: 'border-box', fontFamily: 'var(--sans)' }
  return (
    <div>
      <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '.07em', margin: '0 2px 8px' }}>Productos · {count}</div>
      {lines.length === 0 ? (
        <div style={{ fontSize: 14, color: 'var(--ink-3)' }}>Sin detalle de productos</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {lines.map((l) => {
            const i = l.idx
            const isCourtesyBusy = courtesyBusy === i
            const isRemoveBusy = removeBusy === i
            return (
            <div key={i} style={{ padding: '9px 11px', borderRadius: 12, background: 'var(--surface)', boxShadow: `0 0 0 1px ${l.courtesy ? '#16a34a66' : 'var(--line)'}` }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 9 }}>
                <span style={{ minWidth: 24, height: 24, padding: '0 5px', borderRadius: 8, background: '#f4f3ef', display: 'grid', placeItems: 'center', fontSize: 12.5, fontWeight: 800, color: 'var(--ink)', fontVariantNumeric: 'tabular-nums', flexShrink: 0, boxSizing: 'border-box' }}>{l.qty}</span>
                <div style={{ flex: 1, minWidth: 0, paddingTop: 2 }}>
                  <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--ink)', lineHeight: 1.3 }}>{l.name}</div>
                  {l.options.length > 0 && <div style={{ fontSize: 12, color: 'var(--ink-3)', marginTop: 2 }}>{l.options.join(' · ')}</div>}
                  {l.courtesy && (
                    <div style={{ marginTop: 4, display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11.5, fontWeight: 700, color: '#16a34a' }}>
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="M20 12v10H4V12M2 7h20v5H2zM12 22V7M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7zM12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z"/></svg>
                      Cortesía{l.courtesyReason ? ` · ${l.courtesyReason}` : ''}
                    </div>
                  )}
                </div>
                {l.price > 0 && (
                  <div style={{ textAlign: 'right', flexShrink: 0, paddingTop: 2 }}>
                    <div style={{ fontSize: 14, fontWeight: 800, color: l.courtesy ? 'var(--ink-3)' : 'var(--ink)', textDecoration: l.courtesy ? 'line-through' : 'none', fontVariantNumeric: 'tabular-nums' }}>{clp(l.price * l.qty)}</div>
                    {l.courtesy ? <div style={{ fontSize: 12, fontWeight: 800, color: '#16a34a', fontVariantNumeric: 'tabular-nums' }}>$0</div>
                      : l.qty > 1 && <div style={{ fontSize: 11, color: 'var(--ink-3)', marginTop: 1, fontVariantNumeric: 'tabular-nums' }}>{l.qty} × {clp(l.price)}</div>}
                  </div>
                )}
                {/* Acciones: cortesía (invita la casa) + eliminar producto */}
                {(onCourtesy || onRemove) && (
                  <div style={{ display: 'flex', gap: 5, flexShrink: 0, paddingTop: 1 }}>
                    {onCourtesy && (
                      <button type="button" disabled={isCourtesyBusy} title={l.courtesy ? 'Quitar cortesía' : 'Marcar como cortesía'}
                        onClick={() => { setConfirmDel(null); if (l.courtesy) onCourtesy(i, false, ''); else { setReason(''); setEditing(editing === i ? null : i) } }}
                        style={{ width: 28, height: 28, borderRadius: 8, border: `1px solid ${l.courtesy ? '#16a34a55' : 'var(--line)'}`, background: l.courtesy || editing === i ? '#16a34a14' : 'transparent', color: l.courtesy ? '#16a34a' : 'var(--ink-3)', display: 'grid', placeItems: 'center', cursor: 'pointer', opacity: isCourtesyBusy ? 0.5 : 1 }}>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1"><path d="M20 12v10H4V12M2 7h20v5H2zM12 22V7M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7zM12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z"/></svg>
                      </button>
                    )}
                    {onRemove && !l.courtesy && (
                      <button type="button" disabled={isRemoveBusy} title="Eliminar producto"
                        onClick={() => { setEditing(null); setConfirmDel(confirmDel === i ? null : i) }}
                        style={{ width: 28, height: 28, borderRadius: 8, border: `1px solid ${confirmDel === i ? '#dc262655' : 'var(--line)'}`, background: confirmDel === i ? '#dc262614' : 'transparent', color: confirmDel === i ? '#dc2626' : 'var(--ink-3)', display: 'grid', placeItems: 'center', cursor: 'pointer', opacity: isRemoveBusy ? 0.5 : 1 }}>
                        {isRemoveBusy
                          ? <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" style={{ animation: 'spin 1s linear infinite' }}><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>
                          : <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m2 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/></svg>}
                      </button>
                    )}
                  </div>
                )}
              </div>
              {l.note && (
                <div style={{ marginTop: 9, padding: '7px 10px', borderRadius: 9, background: '#fdf6ec', color: '#9a5a00', fontSize: 12.5, fontWeight: 600, display: 'flex', gap: 6, alignItems: 'flex-start' }}>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" style={{ flexShrink: 0, marginTop: 2 }}><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>
                  <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{l.note}</span>
                </div>
              )}
              {/* Motivo de la cortesía: se despliega solo al tocar el ícono (marcar) */}
              {onCourtesy && editing === i && !l.courtesy && (
                <div style={{ marginTop: 9, display: 'flex', flexDirection: 'column', gap: 7 }}>
                  <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Motivo de la cortesía (opcional)" autoFocus style={field}
                    onKeyDown={(e) => { if (e.key === 'Enter') { onCourtesy(i, true, reason); setEditing(null) } }} />
                  <div style={{ display: 'flex', gap: 7 }}>
                    <button onClick={() => setEditing(null)} style={{ flex: 1, padding: '8px', borderRadius: 9, border: '1px solid var(--line)', background: 'var(--surface)', color: 'var(--ink-2)', fontWeight: 600, fontSize: 13, cursor: 'pointer', fontFamily: 'var(--sans)' }}>Cancelar</button>
                    <button disabled={isCourtesyBusy} onClick={() => { onCourtesy(i, true, reason); setEditing(null) }} style={{ flex: 1, padding: '8px', borderRadius: 9, border: 'none', background: '#16a34a', color: '#fff', fontWeight: 700, fontSize: 13, cursor: 'pointer', opacity: isCourtesyBusy ? 0.6 : 1, fontFamily: 'var(--sans)' }}>{isCourtesyBusy ? '…' : 'Aplicar cortesía'}</button>
                  </div>
                </div>
              )}
              {/* Confirmación de eliminar: al borrar, cocina recibe una comanda de anulación */}
              {onRemove && confirmDel === i && (
                <div style={{ marginTop: 9, display: 'flex', flexDirection: 'column', gap: 7 }}>
                  <div style={{ fontSize: 12.5, color: '#b91c1c', fontWeight: 600, lineHeight: 1.35 }}>
                    Se quita «{l.name}» del pedido. Cocina recibirá una comanda de anulación.
                  </div>
                  <div style={{ display: 'flex', gap: 7 }}>
                    <button onClick={() => setConfirmDel(null)} style={{ flex: 1, padding: '8px', borderRadius: 9, border: '1px solid var(--line)', background: 'var(--surface)', color: 'var(--ink-2)', fontWeight: 600, fontSize: 13, cursor: 'pointer', fontFamily: 'var(--sans)' }}>Cancelar</button>
                    <button disabled={isRemoveBusy} onClick={() => { onRemove(i); setConfirmDel(null) }} style={{ flex: 1, padding: '8px', borderRadius: 9, border: 'none', background: '#dc2626', color: '#fff', fontWeight: 700, fontSize: 13, cursor: 'pointer', opacity: isRemoveBusy ? 0.6 : 1, fontFamily: 'var(--sans)' }}>{isRemoveBusy ? '…' : 'Eliminar'}</button>
                  </div>
                </div>
              )}
            </div>
          )})}
        </div>
      )}
    </div>
  )
}

// Ícono del botón de vista: refleja el modo actual (filas / 2 col / 3 col / 4 col).
function ViewIcon({ cols }: { cols: 1 | 2 | 3 | 4 }) {
  if (cols === 1) {
    return (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <rect x="3" y="5" width="18" height="4" rx="1" /><rect x="3" y="14" width="18" height="4" rx="1" />
      </svg>
    )
  }
  if (cols === 2) {
    return (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <rect x="3" y="4" width="7.5" height="16" rx="1" /><rect x="13.5" y="4" width="7.5" height="16" rx="1" />
      </svg>
    )
  }
  if (cols === 3) {
    return (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <rect x="3" y="4" width="4.5" height="16" rx="1" /><rect x="9.75" y="4" width="4.5" height="16" rx="1" /><rect x="16.5" y="4" width="4.5" height="16" rx="1" />
      </svg>
    )
  }
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <rect x="3" y="4" width="3.3" height="16" rx="1" /><rect x="8.23" y="4" width="3.3" height="16" rx="1" /><rect x="13.46" y="4" width="3.3" height="16" rx="1" /><rect x="18.7" y="4" width="3.3" height="16" rx="1" />
    </svg>
  )
}

// Ícono del botón de orden: barras + flecha que apunta según la dirección.
function SortIcon({ dir }: { dir: 'asc' | 'desc' }) {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 7h8M4 12h5M4 17h3" />
      {dir === 'desc'
        ? <path d="M17 7v10M14.5 14.5 17 17l2.5-2.5" />
        : <path d="M17 17V7M14.5 9.5 17 7l2.5 2.5" />}
    </svg>
  )
}

// ── Mobile bottom sheet with swipe-down-to-dismiss ──────────────────
function MobileDetailSheet({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  const [translateY, setTranslateY] = useState(0)
  const startY = useRef(0)
  const dragging = useRef(false)

  const onTouchStart = (e: React.TouchEvent) => {
    startY.current = e.touches[0].clientY
    dragging.current = true
  }
  const onTouchMove = (e: React.TouchEvent) => {
    if (!dragging.current) return
    const delta = Math.max(0, e.touches[0].clientY - startY.current)
    setTranslateY(delta)
  }
  const onTouchEnd = () => {
    dragging.current = false
    if (translateY > 100) { onClose() } else { setTranslateY(0) }
  }

  return (
    <div className="pos-modal-overlay" onClick={onClose}>
      <div
        onClick={e => e.stopPropagation()}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        style={{
          position: 'fixed', bottom: 0, left: 0, right: 0,
          background: 'var(--surface)', borderRadius: '18px 18px 0 0',
          maxHeight: '90dvh', display: 'flex', flexDirection: 'column',
          overflow: 'hidden', boxShadow: '0 -4px 32px rgba(0,0,0,.18)',
          transform: `translateY(${translateY}px)`,
          transition: translateY === 0 ? 'transform .25s ease' : 'none',
        }}
      >
        <div style={{ width: 36, height: 4, borderRadius: 2, background: 'var(--line)', margin: '10px auto 0', flexShrink: 0 }} />
        {children}
      </div>
    </div>
  )
}

// ── Pantalla completa unificada (detalle + cobro) ────────────────────
// Para locales con POS operativo completo (register/cobros ON). Reemplaza al
// modal de detalle + modal de cobro: izquierda = detalle (OrderDetailPanel),
// derecha = cobro (CobroModal embebido). Overlay fixed sobre el tablero.
export function PosChargeScreen(props: {
  order: PosOrderLite; restaurantId: string; type: OrderType; cajaOpen: boolean; stageBusy: string | null;
  delifastEnabled: boolean; mesaReadyButton: boolean; blocked: boolean; chargesEnabled: boolean; paymentFromToteat: boolean;
  onStageChange: (o: PosOrderLite, stage: string) => void; onBlock: (o: PosOrderLite) => void; onDismissBlock: () => void;
  onClose: () => void; onPaid: () => void; onRefresh: () => void; navigate: (path: string) => void;
}) {
  const { order, restaurantId, type, onClose, onPaid } = props
  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [onClose])

  const isDineIn = order.saleType === 'dine-in' || order.saleType === 'dinein' || !!order.tableLabel
  const title = isDineIn
    ? (order.tableLabel ? (/^\d+$/.test(order.tableLabel) ? `Mesa ${order.tableLabel}` : order.tableLabel) : 'Mesa')
    : (displayName(order.customerName || 'Cliente'))
  const sub = `Pedido #${order.orderReference ?? order.id.slice(-6)}`
  const paid = isPaid(order)

  return (
    <div style={{ position: 'absolute', inset: 0, zIndex: 30, background: 'var(--bg,#f6f5f2)', display: 'flex', flexDirection: 'column' }}>
      {/* Top-bar */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 18px', borderBottom: '1px solid var(--line)', background: 'var(--surface)', flexShrink: 0 }}>
        <button onClick={onClose} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '7px 13px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--sunk)', color: 'var(--ink-2)', cursor: 'pointer', fontFamily: 'var(--sans)', fontSize: 13, fontWeight: 700 }}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6"/></svg>
          Pedidos
        </button>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontFamily: 'var(--sans)', fontWeight: 800, fontSize: 17, color: 'var(--ink)', lineHeight: 1.1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{title}</div>
          <div style={{ fontFamily: 'var(--mono)', fontSize: 12, color: 'var(--ink-3)', letterSpacing: '.03em' }}>{sub}</div>
        </div>
        <span style={{ flex: 1 }} />
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '5px 12px', borderRadius: 20, fontFamily: 'var(--sans)', fontSize: 12.5, fontWeight: 700, border: `1px solid ${paid ? '#86efac' : 'var(--amber)'}`, background: paid ? '#f0fdf4' : 'var(--amber-tint)', color: paid ? '#15803d' : 'var(--amber-press)' }}>
          {paid
            ? <><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6"><path d="M20 6L9 17l-5-5"/></svg>Pagado</>
            : 'Por pagar'}
        </span>
      </div>
      {/* Dos paneles */}
      <div style={{ flex: 1, minHeight: 0, display: 'flex' }}>
        <div style={{ flex: '1 1 0', minWidth: 0, overflow: 'auto', borderRight: '1px solid var(--line)', background: 'var(--surface)' }}>
          <OrderDetailPanel
            order={order}
            restaurantId={restaurantId}
            cajaOpen={props.cajaOpen}
            stageBusy={props.stageBusy}
            delifastEnabled={props.delifastEnabled}
            mesaReadyButton={props.mesaReadyButton}
            blocked={props.blocked}
            onStageChange={props.onStageChange}
            onCobro={() => {}}
            onBlock={props.onBlock}
            chargesEnabled={props.chargesEnabled}
            paymentFromToteat={props.paymentFromToteat}
            onDismissBlock={props.onDismissBlock}
            onClose={onClose}
            onPaid={onPaid}
            onRefresh={props.onRefresh}
            navigate={props.navigate}
            inlineHistory
            hideHeader
            hideCharge
          />
        </div>
        <div style={{ flex: '1 1 0', minWidth: 0, overflow: 'auto', background: 'var(--surface)' }}>
          <CobroModal order={order} restaurantId={restaurantId} type={type} delifastEnabled={props.delifastEnabled} embedded onClose={onClose} onPaid={onPaid} />
        </div>
      </div>
    </div>
  )
}

// ── Desktop detail modal ─────────────────────────────────────────────
export function DesktopDetailModal({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [onClose])

  return (
    <div className="pos-detail-overlay" onClick={onClose}>
      <div
        onClick={e => e.stopPropagation()}
        style={{
          width: '100%', maxWidth: 440, maxHeight: '88dvh',
          background: 'var(--surface)', borderRadius: 20,
          display: 'flex', flexDirection: 'column', overflow: 'hidden',
          boxShadow: '0 20px 60px rgba(0,0,0,.25)',
          position: 'relative',
        }}
      >
        {children}
      </div>
    </div>
  )
}

// Cobro DENTRO del mismo modal del detalle (sin modal encima): encabezado con
// «Volver» (regresa al detalle), título y subtítulo, y el cobro embebido.
export function CobroEnModal({ order, restaurantId, type, delifastEnabled, subtitle, onBack, onClose, onPaid }: {
  order: PosOrderLite; restaurantId: string; type: OrderType; delifastEnabled: boolean; subtitle?: string;
  onBack: () => void; onClose: () => void; onPaid: () => void;
}) {
  const sub = subtitle ?? `Pedido #${order.orderReference ?? (order.dailyNumber != null ? String(order.dailyNumber) : order.id.slice(-6))}${order.customerName ? ' · ' + displayName(order.customerName) : ''}`
  return (
    <>
      <style>{`.qc-cobro-en .pos-charge-cobro > .pos-modal-title{display:none}`}</style>
      <div style={{ padding: '14px 20px', borderBottom: '1px solid var(--line)', display: 'flex', alignItems: 'center', gap: 12, flexShrink: 0 }}>
        <button onClick={onBack} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '6px 10px 6px 4px', color: 'var(--ink-2)', display: 'flex', alignItems: 'center', gap: 6, fontSize: 14, fontFamily: 'var(--sans)', fontWeight: 600, flexShrink: 0 }}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="M19 12H5M12 5l-7 7 7 7"/></svg>
          Volver
        </button>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 700, fontSize: 18, color: 'var(--ink)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>Cobrar pedido</div>
          <div style={{ fontSize: 13, color: 'var(--ink-3)', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{sub}</div>
        </div>
        <button onClick={onClose} aria-label="Cerrar" style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, width: 32, height: 32, borderRadius: 8, background: 'var(--sunk)', border: '1px solid var(--line)', cursor: 'pointer', color: 'var(--ink-2)' }}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>
        </button>
      </div>
      <div className="qc-cobro-en" style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
        <CobroModal order={order} restaurantId={restaurantId} type={type} delifastEnabled={delifastEnabled} embedded onClose={onBack} onPaid={onPaid} />
      </div>
    </>
  )
}

// ── Main component ──────────────────────────────────────────────────

export default function OrdersBoard({ restaurantId, type, allBranches, onOrdersUpdate, refreshRef, onNewOrder, chargesEnabled = true, cashEnabled = true, paymentFromToteat = false, restaurantName, restaurantLogo, multiBrandPos = false, brandDirectory, barraNueva = false }: { barraNueva?: boolean; restaurantId: string; type: OrderType; allBranches?: BranchInfo[]; onOrdersUpdate?: (orders: PosOrderLite[]) => void; refreshRef?: React.MutableRefObject<() => void>; onNewOrder?: () => void; chargesEnabled?: boolean; cashEnabled?: boolean; paymentFromToteat?: boolean; restaurantName?: string; restaurantLogo?: string | null; multiBrandPos?: boolean; brandDirectory?: { id: string; name: string; branchName?: string | null; logoUrl?: string | null; faviconUrl?: string | null }[] }) {
  const isDesktop = useIsDesktop()
  const [orders, setOrders] = useState<PosOrderLite[]>([])
  // Pedidos programados pendientes (aún no liberados a cocina/POS). Se muestran en una
  // franja compacta arriba del board; el cron los suelta a su hora y pasan a las columnas.
  type ScheduledLite = { id: string; customerName: string; customerPhone?: string | null; orderType: string; deliveryAddress?: string | null; total: number; scheduledFor: string; channel?: string | null; itemCount: number; _branchId?: string }
  const [scheduledOrders, setScheduledOrders] = useState<ScheduledLite[]>([])
  const [schedExpanded, setSchedExpanded] = useState(false)
  const [releasingId, setReleasingId] = useState<string | null>(null)
  const [delifastEnabled, setDelifastEnabled] = useState(false)
  const [delifastAuthError, setDelifastAuthError] = useState(false)
  const [authAlertDismissed, setAuthAlertDismissed] = useState(false)
  const [delifastPaused, setDelifastPaused] = useState(false)
  // «Todas las sucursales»: sucursales con Delifast activo (y no pausado). Solo se usa para
  // mostrar la pastilla «llega en…» en la tarjeta de cada pedido según SU sucursal.
  const [delifastBranchIds, setDelifastBranchIds] = useState<Set<string>>(() => new Set())
  const [uberEnabled, setUberEnabled] = useState(false)
  const [pedidosyaEnabled, setPedidosyaEnabled] = useState(false)
  // Vista del tablero (config del local): 'list' = pedidos corridos; 'grouped' =
  // agrupados por estado con las mesas activas arriba.
  const [boardView, setBoardView] = useState<'list' | 'grouped'>('list')
  // Botón "Listo" en las tarjetas de mesa (config del local). Default off.
  const [mesaReadyButton, setMesaReadyButton] = useState(false)
  const [waitTimeDriver, setWaitTimeDriver] = useState(20) // minutes, default 20
  // Delifast "stuck" alert: orders without tracking & orders stuck past waitTimeDriver
  const [noTrackingOrderIds, setNoTrackingOrderIds] = useState<Set<string>>(new Set())
  const [stuckOrderIds, setStuckOrderIds] = useState<Set<string>>(new Set())
  const [delifastAlertDismissedUntil, setDelifastAlertDismissedUntil] = useState(0)
  const delifastAlertSoundFiredRef = useRef(false)
  const stuckTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map())
  const [loading, setLoading] = useState(true)
  const [selected, setSelected] = useState<PosOrderLite | null>(null)
  const [cobro, setCobro] = useState<PosOrderLite | null>(null)
  // Escritorio: id del pedido cuyo modal de detalle está mostrando el cobro (mismo modal, con «Volver»).
  const [cobroEnId, setCobroEnId] = useState<string | null>(null)
  useEffect(() => { if (!selected) setCobroEnId(null) }, [selected])
  const [stageBusy, setStageBusy] = useState<string | null>(null)
  const [blockedId, setBlockedId] = useState<string | null>(null)
  // Vista del tablero: 1 = filas, 2/3 = columnas. Se recuerda POR DISPOSITIVO
  // en localStorage. Arranca en 1 para no romper la hidratación y se carga el
  // valor guardado tras montar.
  const [viewCols, setViewCols] = useState<1 | 2 | 3 | 4>(1)
  useEffect(() => {
    try {
      // v2: nuevo default = 2 columnas en desktop. Clave distinta para ignorar
      // la preferencia anterior (que arrancaba en 1).
      const v = parseInt(localStorage.getItem('pos:boardCols:v2') || '', 10)
      if (v === 1 || v === 2 || v === 3 || v === 4) setViewCols(v)
      else setViewCols(window.innerWidth >= 1100 ? 4 : window.innerWidth >= 900 ? 3 : window.innerWidth >= 600 ? 2 : 1)
    } catch { }
  }, [])
  // Máximo de columnas que caben bien según el ancho del dispositivo: teléfono
  // = 1 (en móvil 2/3 columnas se ven apretadas y cortan el texto), tablet = 2,
  // desktop = 3, pantalla ancha = 4. Arranca en 1 para que el SSR no choque con
  // la hidratación.
  const [maxCols, setMaxCols] = useState<1 | 2 | 3 | 4>(1)
  useEffect(() => {
    const compute = () => {
      const w = window.innerWidth
      setMaxCols(w >= 1100 ? 4 : w >= 900 ? 3 : w >= 600 ? 2 : 1)
    }
    compute()
    window.addEventListener('resize', compute)
    return () => window.removeEventListener('resize', compute)
  }, [])
  const cycleView = useCallback(() => {
    setViewCols(prev => {
      const next = (prev >= maxCols ? 1 : prev + 1) as 1 | 2 | 3 | 4
      try { localStorage.setItem('pos:boardCols:v2', String(next)) } catch { }
      userChoseColsRef.current = true
      return next
    })
  }, [maxCols])
  // Auto-escalar a 4 columnas cuando hay muchos pedidos y cabe en pantalla,
  // solo si el usuario no fijó manualmente un valor en localStorage.
  const userChoseColsRef = useRef(false)
  useEffect(() => {
    try { userChoseColsRef.current = !!localStorage.getItem('pos:boardCols:v2') } catch {}
  }, [])
  // Columnas efectivas: la preferencia guardada, acotada a lo que cabe.
  const cols = Math.min(viewCols, maxCols) as 1 | 2 | 3 | 4
  // Orden de los pedidos: 'desc' = más nuevo primero, 'asc' = más antiguo
  // Ordenamiento: campo + dirección. Se recuerda en localStorage.
  type SortField = 'hora' | 'total' | 'estado'
  const [sortField, setSortField] = useState<SortField>('hora')
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc')
  const [sortOpen, setSortOpen] = useState(false)
  const [search, setSearch] = useState('')
  useEffect(() => {
    try {
      const f = localStorage.getItem('pos:boardSortField')
      if (f === 'hora' || f === 'total' || f === 'estado') setSortField(f)
      const v = localStorage.getItem('pos:boardSort')
      if (v === 'asc' || v === 'desc') setSortDir(v)
    } catch { }
  }, [])
  const setSort = useCallback((field: SortField, dir: 'asc' | 'desc') => {
    setSortField(field); setSortDir(dir); setSortOpen(false)
    try { localStorage.setItem('pos:boardSortField', field); localStorage.setItem('pos:boardSort', dir) } catch { }
  }, [])
  // orden de stage: más atrasado primero
  const STAGE_ORDER: Record<string, number> = { new: 0, confirmed: 1, preparing: 2, ready: 3, out_for_delivery: 4, delivered: 5 }
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const navigate = usePosNav()
  const { caja } = usePosCash(restaurantId)
  // Si el arqueo de caja está apagado, se trata como "siempre abierta" (no exige caja).
  const cajaOpen = !cashEnabled || !!caja

  // Cobrar: si la caja está cerrada se redirige a abrirla; si no, abre el modal.
  // Si los cobros están apagados, no hay paso de cobro.
  const handleCobro = useCallback((o: PosOrderLite) => {
    if (!chargesEnabled) return
    setBlockedId(null)
    if (!cajaOpen) { navigate('/pos/caja'); return }
    // Escritorio: el cobro se muestra DENTRO del mismo modal del detalle (con «Volver»),
    // sin abrir otro modal encima. En móvil: modal de cobro.
    if (isDesktop) { setSelected(o); setCobroEnId(o.id); return }
    setCobro(o)
    setSelected(null)
  }, [cajaOpen, isDesktop, navigate, chargesEnabled])

  // Intento de avanzar un pedido impago → se intercepta y la tarjeta se pone roja.
  const blockAdvance = useCallback((o: PosOrderLite) => setBlockedId(o.id), [])
  const dismissBlock = useCallback(() => setBlockedId(null), [])

  // Delifast no-tracking callback: each OrderCard reports its noTracking status.
  // Board manages noTrackingOrderIds + stuckOrderIds centrally.
  const handleDelifastNoTracking = useCallback((orderId: string, noTracking: boolean) => {
    setNoTrackingOrderIds(prev => {
      const next = new Set(prev)
      if (noTracking) next.add(orderId); else next.delete(orderId)
      return next
    })
    // Check if this order has been waiting longer than waitTimeDriver
    if (noTracking) {
      const order = orders.find(o => o.id === orderId)
      if (order) {
        const elapsed = (Date.now() - new Date(order.createdAt).getTime()) / 60000
        if (elapsed >= waitTimeDriver) {
          setStuckOrderIds(prev => { const n = new Set(prev); n.add(orderId); return n })
        } else {
          // Start a timer for the remaining time
          const remaining = (waitTimeDriver - elapsed) * 60000
          const prevTimer = stuckTimersRef.current.get(orderId)
          if (prevTimer) clearTimeout(prevTimer)
          const t = setTimeout(() => {
            setStuckOrderIds(prev => { const n = new Set(prev); n.add(orderId); return n })
          }, remaining)
          stuckTimersRef.current.set(orderId, t)
        }
      }
    } else {
      // Order got tracking — remove from stuck
      setStuckOrderIds(prev => { const n = new Set(prev); n.delete(orderId); return n })
      const t = stuckTimersRef.current.get(orderId)
      if (t) { clearTimeout(t); stuckTimersRef.current.delete(orderId) }
    }
  }, [orders, waitTimeDriver])

  // Check ALL delivery orders for stuck status:
  // 1. Orders WITH delifastVentaId: check tracking API
  // 2. Orders WITHOUT delifastVentaId in ready/out_for_delivery: Delifast couldn't even create the request
  useEffect(() => {
    // Sin Delifast integrado (o sincronización pausada) NO hay "falta de motorista Delifast"
    // que evaluar → limpiar cualquier alerta/borde rojo. Antes, un local SIN Delifast, o un
    // pedido con repartidor PROPIO / Uber / PedidosYa, disparaba borde rojo + banner falsos.
    if (!delifastEnabled || delifastPaused) {
      setNoTrackingOrderIds(new Set())
      setStuckOrderIds(new Set())
      return
    }
    // Solo pedidos que DEPENDEN de Delifast: no entregados, no Uber Eats, y SIN repartidor
    // propio / Uber Direct / PedidosYa (esos tienen su propio reparto, no esperan a Delifast).
    const deliveryOrders = orders.filter(o =>
      (o.isDelivery || o.saleType === 'delivery') &&
      o.opsStage !== 'delivered' &&
      !(o.vendorName || '').toLowerCase().includes('uber eats') &&
      !o.assignedDriverId && !o.uberDeliveryId && !o.pyaShippingId && !isUberDirectCourier(o.courier)
    )
    // Poda: quita de las alertas los pedidos que ya no dependen de Delifast (p.ej. se les
    // asignó repartidor propio), para que no quede un borde rojo pegado.
    const eligible = new Set(deliveryOrders.map(o => o.id))
    setNoTrackingOrderIds(prev => { const n = new Set([...prev].filter(id => eligible.has(id))); return n.size === prev.size ? prev : n })
    setStuckOrderIds(prev => { const n = new Set([...prev].filter(id => eligible.has(id))); return n.size === prev.size ? prev : n })
    if (deliveryOrders.length === 0) return

    let cancelled = false
    const check = async () => {
      for (const o of deliveryOrders) {
        if (cancelled) return
        const elapsed = (Date.now() - new Date(o.createdAt).getTime()) / 60000

        if (o.delifastVentaId) {
          // Has Delifast — check tracking API
          try {
            const branchId = o._branchId ?? restaurantId
            const res = await fetch(`/api/pos/delivery-tracking?restaurantId=${branchId}&posOrderId=${o.id}`, { cache: 'no-store' })
            const d = await res.json()
            if (cancelled) return
            const hasActiveTracking = d.tracking?.status && !/cancel|anul/i.test(d.tracking.status)
            if (!hasActiveTracking) {
              setNoTrackingOrderIds(prev => { const n = new Set(prev); n.add(o.id); return n })
              if (elapsed >= waitTimeDriver) {
                setStuckOrderIds(prev => { const n = new Set(prev); n.add(o.id); return n })
              }
            } else {
              setNoTrackingOrderIds(prev => { const n = new Set(prev); n.delete(o.id); return n })
              setStuckOrderIds(prev => { const n = new Set(prev); n.delete(o.id); return n })
            }
          } catch {
            // Fetch failed — count as no tracking
            setNoTrackingOrderIds(prev => { const n = new Set(prev); n.add(o.id); return n })
            if (elapsed >= waitTimeDriver) {
              setStuckOrderIds(prev => { const n = new Set(prev); n.add(o.id); return n })
            }
          }
        } else if (o.opsStage === 'ready' || o.opsStage === 'out_for_delivery') {
          // No delifastVentaId — Delifast couldn't create request. Stuck if past waitTimeDriver.
          if (elapsed >= waitTimeDriver) {
            setNoTrackingOrderIds(prev => { const n = new Set(prev); n.add(o.id); return n })
            setStuckOrderIds(prev => { const n = new Set(prev); n.add(o.id); return n })
          }
        }
      }
    }
    check()
    const interval = setInterval(check, 30000)
    return () => { cancelled = true; clearInterval(interval) }
  }, [orders, restaurantId, waitTimeDriver, delifastPaused, delifastEnabled])

  // Clean up stuck timers for orders no longer in the list
  useEffect(() => {
    const ids = new Set(orders.map(o => o.id))
    setNoTrackingOrderIds(prev => {
      const next = new Set<string>()
      prev.forEach(id => { if (ids.has(id)) next.add(id) })
      return next.size !== prev.size ? next : prev
    })
    setStuckOrderIds(prev => {
      const next = new Set<string>()
      prev.forEach(id => { if (ids.has(id)) next.add(id) })
      return next.size !== prev.size ? next : prev
    })
    stuckTimersRef.current.forEach((t, id) => {
      if (!ids.has(id)) { clearTimeout(t); stuckTimersRef.current.delete(id) }
    })
  }, [orders])

  // Alert condition: 1 stuck OR 2+ noTracking
  const delifastAlertActive = stuckOrderIds.size >= 1 || noTrackingOrderIds.size >= 2
  const delifastAlertVisible = delifastAlertActive && Date.now() > delifastAlertDismissedUntil

  // Track alert state (sin sonido — la alerta visual y el borde rojo son suficientes)
  useEffect(() => {
    if (delifastAlertActive && !delifastAlertSoundFiredRef.current) {
      delifastAlertSoundFiredRef.current = true
    }
    if (!delifastAlertActive) {
      delifastAlertSoundFiredRef.current = false
    }
  }, [delifastAlertActive])

  // Re-check dismissed alert after 10 min: force re-render so banner re-appears
  useEffect(() => {
    if (!delifastAlertActive || delifastAlertDismissedUntil === 0) return
    const remaining = delifastAlertDismissedUntil - Date.now()
    if (remaining <= 0) return
    const t = setTimeout(() => setDelifastAlertDismissedUntil(0), remaining)
    return () => clearTimeout(t)
  }, [delifastAlertActive, delifastAlertDismissedUntil])

  useEffect(() => {
    if (restaurantId) { setRestaurantId(restaurantId); setUserId(TEST_USER_ID) }
  }, [restaurantId])

  const fetchOrders = useCallback(async () => {
    const isMulti = allBranches && allBranches.length > 1
    if (!isMulti && !restaurantId) return
    try {
      if (isMulti) {
        const results = await Promise.all(
          allBranches!.map(b =>
            fetchCompartido(`/api/panel/ecommerce/pos-orders?restaurantId=${b.id}&scope=activos`)
              .then(r => r.ok ? r.json() : null)
              .then(d => ({
                orders: Array.isArray(d?.orders) ? (d.orders as PosOrderLite[]).map(o => ({ ...o, _branchId: b.id })) : [],
                delifast: !!d?.delifastEnabled && !d?.delifastTrackingPaused,
              }))
              .catch(() => ({ orders: [] as PosOrderLite[], delifast: false }))
          )
        )
        const merged = results.flatMap(x => x.orders)
        const conDelifast = allBranches!.filter((_, i) => results[i].delifast).map(b => b.id)
        setDelifastBranchIds(prev => (prev.size === conDelifast.length && conDelifast.every(id => prev.has(id))) ? prev : new Set(conDelifast))
        setOrders(merged)
        onOrdersUpdate?.(merged)
        setDelifastEnabled(false)
        setDelifastAuthError(false)
        setDelifastPaused(false)
        setUberEnabled(false); setPedidosyaEnabled(false)
        setSelected(prev => prev ? (merged.find(o => o.id === prev.id) ?? null) : null)
      } else {
        const r = await fetchCompartido(`/api/panel/ecommerce/pos-orders?restaurantId=${restaurantId}&scope=activos`)
        const d = await r.json()
        if (r.ok && Array.isArray(d.orders)) {
          setOrders(d.orders)
          onOrdersUpdate?.(d.orders)
          setDelifastEnabled(!!d.delifastEnabled)
          setDelifastBranchIds(prev => prev.size ? new Set() : prev)
          setDelifastAuthError(!!d.delifastAuthError)
          setDelifastPaused(!!d.delifastTrackingPaused)
          setUberEnabled(!!d.uberEnabled); setPedidosyaEnabled(!!d.pedidosyaEnabled)
          setBoardView(d.boardView === 'grouped' ? 'grouped' : 'list')
          setMesaReadyButton(!!d.mesaReadyButton)
          if (d.driverTime) setWaitTimeDriver(parseInt(d.driverTime, 10) || 20)
          setSelected(prev => prev ? (d.orders.find((o: PosOrderLite) => o.id === prev.id) ?? null) : null)
        }
      }
    } catch { }
    setLoading(false)
  }, [restaurantId, allBranches])

  // Programados pendientes: se consultan aparte (viven como OnlineOrder, aún sin PosOrder).
  const fetchScheduled = useCallback(async () => {
    const branches = (allBranches && allBranches.length > 1) ? allBranches.map(b => b.id) : (restaurantId ? [restaurantId] : [])
    if (!branches.length) return
    try {
      const results = await Promise.all(branches.map(bid =>
        fetch(`/api/panel/ecommerce/scheduled?restaurantId=${bid}`, { cache: 'no-store' })
          .then(r => r.ok ? r.json() : null)
          .then(d => Array.isArray(d?.orders) ? (d.orders as ScheduledLite[]).map(o => ({ ...o, _branchId: bid })) : [])
          .catch(() => [] as ScheduledLite[])
      ))
      setScheduledOrders(results.flat().sort((a, b) => new Date(a.scheduledFor).getTime() - new Date(b.scheduledFor).getTime()))
    } catch { /* noop */ }
  }, [restaurantId, allBranches])

  // Soltar un programado AHORA (deja de esperar y entra a cocina/POS). Reusa el endpoint
  // existente; luego refresca ambas listas.
  const releaseScheduledNow = useCallback(async (o: ScheduledLite) => {
    if (releasingId) return
    setReleasingId(o.id)
    try {
      await fetch('/api/panel/ecommerce/release-scheduled', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ restaurantId: o._branchId || restaurantId, id: o.id }),
      })
      await Promise.all([fetchScheduled(), fetchOrders()])
    } catch { /* noop */ } finally { setReleasingId(null) }
  }, [releasingId, restaurantId, fetchScheduled, fetchOrders])

  // Exponer fetchOrders al padre para que PrepAlertWatcher/DelifastCancelWatcher
  // puedan forzar un re-fetch inmediato.
  useEffect(() => {
    if (refreshRef) refreshRef.current = () => { fetchOrders(); fetchScheduled() }
  }, [refreshRef, fetchOrders, fetchScheduled])

  useEffect(() => {
    setLoading(true)
    fetchOrders()
    fetchScheduled()
    timerRef.current = setInterval(() => { fetchOrders(); fetchScheduled() }, 15_000)

    // Realtime: re-fetch inmediato cuando cambia cualquier PosOrder del restaurante.
    const ids = allBranches && allBranches.length > 1 ? allBranches.map(b => b.id) : (restaurantId ? [restaurantId] : [])
    // (Sin Supabase configurado —solo en desarrollo— queda con el refresco cada 15 s.)
    const channels = !supabase ? [] : ids.map(id =>
      supabase
        .channel(`orders-board-${id}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'PosOrder', filter: `restaurantId=eq.${id}` }, fetchOrders)
        .subscribe()
    )

    // Volver al tab después de tenerlo en background también recarga.
    const onVis = () => { if (document.visibilityState === 'visible') fetchOrders() }
    document.addEventListener('visibilitychange', onVis)

    return () => {
      if (timerRef.current) clearInterval(timerRef.current)
      channels.forEach(ch => supabase.removeChannel(ch))
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [fetchOrders, fetchScheduled, restaurantId, allBranches])

  const list = useMemo(() => {
    const q = search.trim().toLowerCase()
    const filtered = orders.filter((o) => {
      if (type !== 'todos') {
        const deliv = o.isDelivery || o.saleType === 'delivery'
        const dineIn = !deliv && (o.saleType === 'dine-in' || o.saleType === 'dinein')
        // "Online" = pedidos de la tienda web (delivery + retiro online), sin mesas ni venta rapida POS
        if (type === 'delivery') {
          if (dineIn) return false
          const vendor = (o.vendorName || '').toLowerCase()
          const isOnline = deliv || vendor.includes('web') || vendor.includes('qc') || vendor.includes('quierocomer')
          if (!isOnline) return false
        }
        if (type === 'retiro' && (deliv || dineIn)) return false
      }
      if (!q) return true
      const ref = (o.orderReference ?? (o.dailyNumber != null ? String(o.dailyNumber) : '')).toLowerCase()
      const name = (o.customerName || '').toLowerCase()
      const phone = (o.customerPhone || '').toLowerCase()
      const address = (o.addressLine || '').toLowerCase()
      return ref.includes(q) || name.includes(q) || phone.includes(q) || address.includes(q)
    })
    return filtered.sort((a, b) => {
      let diff = 0
      if (sortField === 'hora') {
        diff = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
      } else if (sortField === 'total') {
        diff = (a.totalAmount ?? 0) - (b.totalAmount ?? 0)
      } else {
        diff = (STAGE_ORDER[a.opsStage ?? ''] ?? 0) - (STAGE_ORDER[b.opsStage ?? ''] ?? 0)
      }
      return sortDir === 'asc' ? diff : -diff
    })
  }, [orders, type, sortDir, sortField, search])

  // Auto-escalar columnas según cantidad de pedidos (solo si el usuario no eligió manualmente)
  useEffect(() => {
    if (userChoseColsRef.current) return
    if (list.length > 5 && maxCols >= 4) setViewCols(4)
    else if (list.length > 2 && maxCols >= 3) setViewCols(3)
  }, [list.length, maxCols])

  const changeStage = async (order: PosOrderLite, stage: string) => {
    const rid = order._branchId || restaurantId
    if (stage === 'delivered' && !(await confirmDeliveredIfNeeded(rid, order, delifastEnabled))) return
    setStageBusy(order.id)
    setBlockedId(null)
    try {
      const r = await fetch('/api/panel/ecommerce/pos-orders', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ restaurantId: rid, id: order.id, opsStage: stage }),
      })
      if (r.ok) {
        if (stage === 'delivered') setSelected(null)
        fetchOrders()
      }
    } catch { }
    setStageBusy(null)
  }

  const newOrderLabel = 'Nuevo pedido'

  // POS multimarca: marcas presentes en un pedido.
  //  - Ecommerce ruteado desde otra marca → rawPayload.brandOrigin (una marca).
  //  - Pedido con cartas MEZCLADAS (tomado acá) → una marca por cada menuRestaurantId
  //    distinto en los ítems (null = carta de este local); se resuelve el favicon+nombre
  //    de cada local en brandDirectory.
  const selfBrand = { id: '__self__', name: restaurantName || 'Este local', logoUrl: restaurantLogo ?? null }
  // Marca "propia" de un pedido: la de SU sucursal (o._branchId), no la del local con el
  // que se abrió el board. En un board multi-sucursal, un pedido de carta propia de Kojo
  // La Florida debe mostrar "Kojo · La Florida", no la marca del board (p. ej. Horus).
  const selfBrandFor = (o: PosOrderLite): { id: string; name: string; logoUrl?: string | null } => {
    const bid = o._branchId
    if (bid) {
      const r = brandDirectory?.find(x => x.id === bid)
      if (r) return { id: bid, name: r.branchName ? `${r.name} · ${r.branchName}` : r.name, logoUrl: r.faviconUrl || r.logoUrl || null }
      const b = allBranches?.find(x => x.id === bid)
      if (b) return { id: bid, name: b.branchName ? `${b.name ? `${b.name} · ` : ''}${b.branchName}` : (b.name || selfBrand.name), logoUrl: selfBrand.id === '__self__' && bid === restaurantId ? selfBrand.logoUrl : null }
    }
    return selfBrand
  }
  const brandsOf = (o: PosOrderLite): { id: string; name: string; logoUrl?: string | null }[] => {
    const bo = (o.rawPayload && typeof o.rawPayload === 'object' && !Array.isArray(o.rawPayload))
      ? (o.rawPayload as { brandOrigin?: { id?: string; name?: string; logoUrl?: string | null } }).brandOrigin : null
    if (bo && bo.name) return [{ id: bo.id || bo.name, name: bo.name, logoUrl: bo.logoUrl ?? null }]
    const items = Array.isArray(o.items) ? (o.items as Record<string, unknown>[]) : []
    const others = new Map<string, { name: string; logoUrl?: string | null }>()
    let hasOwn = false
    for (const it of items) {
      const mid = it && typeof it === 'object' ? (it.menuRestaurantId as string | null | undefined) : null
      if (mid && typeof mid === 'string') {
        if (!others.has(mid)) {
          // Preferir la marca guardada en el ítem (nombre+favicon, sin depender de permisos);
          // si no está, resolver desde la lista de locales; último recurso: "Otra carta".
          const n = typeof it.menuBrandName === 'string' && it.menuBrandName ? it.menuBrandName as string : null
          const l = typeof it.menuBrandLogo === 'string' && it.menuBrandLogo ? it.menuBrandLogo as string : null
          const r = brandDirectory?.find(x => x.id === mid)
          others.set(mid, {
            name: n || (r ? (r.branchName ? `${r.name} · ${r.branchName}` : r.name) : 'Otra carta'),
            logoUrl: l || r?.faviconUrl || r?.logoUrl || null,
          })
        }
      } else hasOwn = true
    }
    const out: { id: string; name: string; logoUrl?: string | null }[] = []
    if (hasOwn || others.size === 0) out.push(selfBrandFor(o))
    for (const [id, b] of others) out.push({ id, name: b.name, logoUrl: b.logoUrl })
    return out
  }
  // Multimarca REAL: el POS es destino de otra marca (multiBrandPos), o hay pedidos de otra
  // marca (ruteados por brandOrigin, o con ítems de otra carta). NO basta con que el board
  // agregue varias sucursales de la misma marca — en ese caso la sucursal ya se ve en su
  // chip y no hace falta un pill de marca. Cuando sí hay multimarca, cada tarjeta lleva
  // su(s) pill(s), y la marca "propia" se resuelve por la sucursal del pedido (selfBrandFor).
  const multiBrand = useMemo(() => {
    if (multiBrandPos) return true
    for (const o of orders) {
      const rp = (o.rawPayload && typeof o.rawPayload === 'object' && !Array.isArray(o.rawPayload)) ? (o.rawPayload as { brandOrigin?: { name?: string } }) : null
      if (rp?.brandOrigin?.name) return true
      const items = Array.isArray(o.items) ? (o.items as Record<string, unknown>[]) : []
      if (items.some(it => it && typeof it === 'object' && typeof it.menuRestaurantId === 'string' && it.menuRestaurantId)) return true
    }
    return false
  }, [orders, multiBrandPos])

  // Tarjeta de pedido, reutilizada por la vista en lista y la agrupada.
  const renderCard = (o: PosOrderLite, cardCols: 1 | 2 | 3 | 4 = cols) => (
    <OrderCard
      key={o.id}
      order={o}
      restaurantId={o._branchId ?? restaurantId}
      isSelected={selected?.id === o.id}
      showTypeChip={type === 'todos'}
      cols={cardCols}
      stageBusy={stageBusy}
      blocked={blockedId === o.id}
      waitTimeDriver={waitTimeDriver}
      brandPills={multiBrand ? brandsOf(o) : null}
      // Con la pill de marca arriba (que ya dice marca · sucursal) el chip de sucursal sobra.
      branchLabel={!multiBrand && allBranches && allBranches.length > 1 && o._branchId
        ? (allBranches.find(b => b.id === o._branchId)?.branchName || allBranches.find(b => b.id === o._branchId)?.name)
        : undefined}
      onSelect={() => {
        if (isDesktop) {
          setSelected(prev => prev?.id === o.id ? null : o)
        } else {
          setSelected(o)
        }
      }}
      onStageChange={changeStage}
      onCobro={handleCobro}
      onBlock={blockAdvance}
      chargesEnabled={chargesEnabled}
      paymentFromToteat={paymentFromToteat}
      onDismissBlock={dismissBlock}
      onDelifastNoTracking={handleDelifastNoTracking}
      uberEnabled={uberEnabled}
      pedidosyaEnabled={pedidosyaEnabled}
      onCourierChanged={fetchOrders}
      delifastPaused={delifastPaused}
      delifastEnabled={delifastEnabled || (!!o._branchId && delifastBranchIds.has(o._branchId))}
      mesaReadyButton={mesaReadyButton}
      grouped={boardView === 'grouped'}
      delifastStuck={delifastAlertVisible && (stuckOrderIds.has(o.id) || noTrackingOrderIds.has(o.id))}
    />
  )

  const listSection = (
    <div className="pos-scroll">
      <div className="pos-pad">
        {/* Header: buscador + botones */}
        {/* barraNueva (solo el POS dentro de la app, diseño nuevo): una línea de 40 px, máx. 640 px, y en
            celular «+ Nuevo» con más color (004 «Barra del POS y tiempos»). Estilos en PosEmbebido. */}
        <div className={barraNueva ? 'pos-ptools' : undefined} style={barraNueva ? undefined : { display: 'flex', alignItems: 'center', gap: 8, maxWidth: isDesktop ? 560 : undefined, margin: isDesktop ? '0 auto 16px' : '0 0 20px' }}>
          {/* Buscador */}
          <div style={{ position: 'relative', flex: 1, minWidth: 0 }}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', color: 'var(--ink-3)', pointerEvents: 'none' }}><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>
            <input
              type="search"
              placeholder="Buscar pedido…"
              value={search}
              onChange={e => setSearch(e.target.value)}
              className={barraNueva ? 'pos-psearch' : undefined}
              style={{ width: '100%', boxSizing: 'border-box', padding: '8px 32px 8px 32px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--surface)', color: 'var(--ink)', fontFamily: 'var(--sans)', fontSize: 14, outline: 'none' }}
            />
            {search && (
              <button onClick={() => setSearch('')} style={{ position: 'absolute', right: 9, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--ink-3)', padding: 2, display: 'flex' }}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
              </button>
            )}
          </div>
          {/* Botón unificado: vista + orden */}
          <div style={{ position: 'relative', flexShrink: 0 }}>
            <button onClick={() => setSortOpen(o => !o)} aria-label="Vista y orden" className={barraNueva ? 'pos-picon' : undefined} style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 4, border: '1px solid var(--line)', background: sortOpen ? 'var(--sunk)' : 'var(--surface)', color: 'var(--ink-2)', borderRadius: 9, padding: '8px 10px', cursor: 'pointer', alignSelf: 'stretch' }}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/>
                <line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/>
              </svg>
            </button>
            {sortOpen && (
              <>
                <div onClick={() => setSortOpen(false)} style={{ position: 'fixed', inset: 0, zIndex: 9 }} />
                <div style={{ position: 'absolute', top: 'calc(100% + 6px)', right: 0, zIndex: 100, background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 14, overflow: 'hidden', minWidth: 210, boxShadow: '0 12px 32px rgba(0,0,0,.14)' }}>

                  {/* Vista */}
                  {maxCols > 1 && (
                    <div style={{ padding: '10px 14px 8px', borderBottom: '1px solid var(--line)' }}>
                      <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--ink-4)', textTransform: 'uppercase', letterSpacing: '.08em', marginBottom: 8 }}>Vista</div>
                      <div style={{ display: 'flex', gap: 6 }}>
                        {([1, 2, 3, 4] as const).filter(c => c <= maxCols).map(c => (
                          <button key={c} onClick={() => { setViewCols(c); userChoseColsRef.current = true; try { localStorage.setItem('pos:boardCols:v2', String(c)) } catch {} }}
                            style={{
                              flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4,
                              padding: '8px 6px', borderRadius: 8, cursor: 'pointer',
                              border: cols === c ? '2px solid var(--amber)' : '1.5px solid var(--line)',
                              background: cols === c ? 'rgba(245,158,11,.08)' : 'var(--surface)',
                              color: cols === c ? 'var(--amber)' : 'var(--ink-3)',
                            }}
                          >
                            <ViewIcon cols={c} />
                            <span style={{ fontSize: 10, fontWeight: 600 }}>{c === 1 ? 'Filas' : `${c} col`}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Orden */}
                  <div style={{ padding: '8px 0' }}>
                    <div style={{ padding: '4px 14px 6px', fontSize: 10, fontWeight: 700, color: 'var(--ink-4)', textTransform: 'uppercase', letterSpacing: '.08em' }}>Ordenar por</div>
                    {(['hora', 'total', 'estado'] as SortField[]).map(f => {
                      const labels: Record<SortField, string> = { hora: 'Hora', total: 'Total', estado: 'Estado' }
                      return (['desc', 'asc'] as const).map(d => {
                        const dirLabel: Record<SortField, [string, string]> = {
                          hora: ['Mas reciente', 'Mas antiguo'],
                          total: ['Mayor monto', 'Menor monto'],
                          estado: ['Mas atrasado', 'Mas avanzado'],
                        }
                        const active = sortField === f && sortDir === d
                        return (
                          <button key={`${f}-${d}`} onClick={() => setSort(f, d)} style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%', padding: '7px 14px', border: 'none', background: active ? 'var(--sunk)' : 'transparent', cursor: 'pointer', fontSize: 13, color: active ? 'var(--ink)' : 'var(--ink-2)', fontFamily: 'var(--sans)', fontWeight: active ? 700 : 400, textAlign: 'left' }}>
                            {active ? <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="var(--amber)" strokeWidth="3" strokeLinecap="round"><path d="M20 6 9 17l-5-5"/></svg> : <span style={{ width: 10 }} />}
                            {labels[f]}: {dirLabel[f][d === 'desc' ? 0 : 1]}
                          </button>
                        )
                      })
                    })}
                  </div>
                </div>
              </>
            )}
          </div>
          {!allBranches && (
            barraNueva ? (
              <button className="pos-pnew" title={newOrderLabel} aria-label={newOrderLabel} onClick={() => { if (!cajaOpen) { navigate('/pos/caja'); return } if (onNewOrder) onNewOrder(); else navigate('/pos/tomar-pedido') }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M12 5v14M5 12h14"/></svg>
                <span className="pnl">{newOrderLabel}</span><span className="lbs">Nuevo</span>
              </button>
            ) : (
            <button onClick={() => { if (!cajaOpen) { navigate('/pos/caja'); return } if (onNewOrder) onNewOrder(); else navigate('/pos/tomar-pedido') }} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, border: '1.5px solid var(--amber)', background: 'var(--amber-tint)', color: 'var(--amber-ink,var(--amber-press))', borderRadius: 9, padding: '7px 14px', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'var(--sans)', flexShrink: 0 }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M12 5v14M5 12h14"/></svg>
              {newOrderLabel}
            </button>
            )
          )}
        </div>

        {/* Delifast: la contraseña del panel dejó de funcionar (el worker no puede
            entrar → los pedidos entregados no se cierran solos). Avisar al local. */}
        {delifastEnabled && delifastAuthError && !authAlertDismissed && (
          <div style={{
            display: 'flex', alignItems: 'center', gap: 10, padding: '12px 16px',
            marginBottom: 14, borderRadius: 12,
            background: 'rgba(220,38,38,.10)', border: '1.5px solid rgba(220,38,38,.45)',
          }}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#dc2626" strokeWidth="2.2" style={{ flexShrink: 0 }}>
              <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/>
              <line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>
            </svg>
            <span style={{ flex: 1, fontSize: 13.5, fontWeight: 700, color: '#991b1b', lineHeight: 1.4 }}>
              No podemos conectarnos a Delifast: la contraseña dejó de funcionar. Actualízala en el panel → Configuración general → Delifast. Mientras tanto, los pedidos entregados no se cierran solos (márcalos a mano).
            </span>
            <button
              onClick={() => setAuthAlertDismissed(true)}
              style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 4, color: '#991b1b', flexShrink: 0, display: 'flex' }}
              aria-label="Descartar alerta"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
            </button>
          </div>
        )}

        {/* Delifast stuck alert banner */}
        {delifastAlertVisible && (
          <div style={{
            display: 'flex', alignItems: 'center', gap: 10, padding: '12px 16px',
            marginBottom: 14, borderRadius: 12,
            background: 'rgba(220,38,38,.10)', border: '1.5px solid rgba(220,38,38,.35)',
          }}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#dc2626" strokeWidth="2.2" style={{ flexShrink: 0 }}>
              <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/>
              <line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>
            </svg>
            <span style={{ flex: 1, fontSize: 13.5, fontWeight: 700, color: '#991b1b', lineHeight: 1.4 }}>
              Delifast no esta asignando motoristas · Los pedidos afectados estan marcados con borde rojo
            </span>
            <button
              onClick={() => setDelifastAlertDismissedUntil(Date.now() + 10 * 60000)}
              style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 4, color: '#991b1b', flexShrink: 0, display: 'flex' }}
              aria-label="Descartar alerta"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
            </button>
          </div>
        )}

        {/* Programados pendientes: franja compacta. Ya están tomados/comandados pero
            entran a cocina/POS a su hora (el cron los suelta). Clic para ver/soltar. */}
        {scheduledOrders.length > 0 && (() => {
          const PURPLE = '#a855f7'
          const fmtWhen = (iso: string) => {
            const d = new Date(iso)
            const hhmm = d.toLocaleTimeString('es-CL', { timeZone: 'America/Santiago', hour: '2-digit', minute: '2-digit' })
            const dYmd = d.toLocaleDateString('en-CA', { timeZone: 'America/Santiago' })
            const todayYmd = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santiago' })
            if (dYmd === todayYmd) return hhmm
            const dia = d.toLocaleDateString('es-CL', { timeZone: 'America/Santiago', weekday: 'short', day: '2-digit', month: '2-digit' }).replace('.', '')
            return `${dia} ${hhmm}`
          }
          const next = scheduledOrders[0]
          return (
            <div style={{ maxWidth: isDesktop ? 560 : undefined, margin: isDesktop ? '0 auto 14px' : '0 0 14px', border: `1.5px solid ${PURPLE}55`, borderRadius: 12, background: `${PURPLE}0d`, overflow: 'hidden' }}>
              <button onClick={() => setSchedExpanded(v => !v)}
                style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 8, padding: '9px 12px', border: 'none', background: 'transparent', cursor: 'pointer', fontFamily: 'var(--sans)', textAlign: 'left' }}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke={PURPLE} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
                <span style={{ fontSize: 13, fontWeight: 700, color: PURPLE }}>Programados · {scheduledOrders.length}</span>
                {!schedExpanded && <span style={{ fontSize: 12, color: 'var(--ink-3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>· próximo {fmtWhen(next.scheduledFor)}</span>}
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--ink-3)" strokeWidth="2.5" style={{ marginLeft: 'auto', flexShrink: 0, transform: schedExpanded ? 'rotate(180deg)' : 'none', transition: 'transform .15s' }}><polyline points="6 9 12 15 18 9"/></svg>
              </button>
              {schedExpanded && (
                <div style={{ padding: '0 8px 8px', display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {scheduledOrders.map(o => {
                    const deliv = o.orderType === 'DELIVERY'
                    return (
                      <div key={o.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', borderRadius: 9, background: 'var(--surface)', border: '1px solid var(--line)' }}>
                        <span style={{ fontFamily: 'var(--mono)', fontSize: 12.5, fontWeight: 800, color: PURPLE, flexShrink: 0, minWidth: 54 }}>{fmtWhen(o.scheduledFor)}</span>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--ink)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{displayName(o.customerName || 'Cliente')}</div>
                          <div style={{ fontSize: 11.5, color: 'var(--ink-3)' }}>{deliv ? '🛵 Delivery' : '🏠 Retiro'} · {o.itemCount} ítem{o.itemCount !== 1 ? 's' : ''} · ${Math.round(o.total).toLocaleString('es-CL')}</div>
                        </div>
                        <button onClick={() => releaseScheduledNow(o)} disabled={releasingId === o.id}
                          title="Enviar a cocina ahora"
                          style={{ flexShrink: 0, display: 'inline-flex', alignItems: 'center', gap: 4, padding: '6px 10px', borderRadius: 8, border: `1.5px solid ${PURPLE}`, background: 'transparent', color: PURPLE, fontFamily: 'var(--sans)', fontSize: 12, fontWeight: 700, cursor: releasingId === o.id ? 'wait' : 'pointer', opacity: releasingId === o.id ? 0.6 : 1 }}>
                          {releasingId === o.id ? '…' : 'Soltar ahora'}
                        </button>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )
        })()}

        {/* List */}
        {loading && orders.length === 0 ? (
          <div className="pos-empty" style={{ minHeight: 200 }}>
            <div className="w-8 h-8 rounded-full animate-spin" style={{ border: '3px solid var(--line)', borderTopColor: 'var(--amber)' }} />
          </div>
        ) : list.length === 0 ? (
          <div className="pos-empty" style={{ minHeight: 200 }}>
            <div className="ring">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.3 4.6A1 1 0 0 0 5.6 19H17"/><circle cx="9" cy="21" r="1"/><circle cx="18" cy="21" r="1"/></svg>
            </div>
            <p>Sin pedidos activos.</p>
          </div>
        ) : boardView === 'grouped' ? (() => {
          // Mesas activas arriba (más compactas); el resto agrupado por estado.
          const isActiveMesa = (o: PosOrderLite) => isDineInOrder(o) && o.opsStage !== 'delivered' && o.posStatus !== 'canceled'
          const mesas = list.filter(isActiveMesa)
          const rest = list.filter(o => !isActiveMesa(o))
          return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
              {mesas.length > 0 && (
                <div>
                  <GroupHeader color="#8b5cf6" label="Mesas activas" count={mesas.length} />
                  <div style={{ display: 'grid', gridTemplateColumns: `repeat(auto-fill, minmax(${isDesktop ? 278 : 225}px, 1fr))`, gap: 10, alignItems: 'stretch' }}>
                    {mesas.map((o) => renderCard(o, 2))}
                  </div>
                </div>
              )}
              {BOARD_GROUPS.map((g) => {
                const gOrders = rest.filter(o => g.match(o.opsStage ?? ''))
                if (!gOrders.length) return null
                return (
                  <div key={g.key}>
                    <GroupHeader color={g.color} label={g.label} count={gOrders.length} />
                    <div style={{ display: 'grid', gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap: 14, alignItems: 'stretch' }}>
                      {gOrders.map((o) => renderCard(o))}
                    </div>
                  </div>
                )
              })}
            </div>
          )
        })() : (
          <div style={{ display: 'grid', gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap: 14, alignItems: 'stretch' }}>
            {list.map((o) => renderCard(o))}
          </div>
        )}
      </div>
    </div>
  )

  const detailSection = selected ? (
    <OrderDetailPanel
      order={selected}
      restaurantId={selected._branchId || restaurantId}
      cajaOpen={cajaOpen}
      cajaId={caja?.id ?? null}
      stageBusy={stageBusy}
      delifastEnabled={delifastEnabled}
      mesaReadyButton={mesaReadyButton}
      blocked={blockedId === selected.id}
      onStageChange={changeStage}
      onCobro={handleCobro}
      onBlock={blockAdvance}
      chargesEnabled={chargesEnabled}
      paymentFromToteat={paymentFromToteat}
      onDismissBlock={dismissBlock}
      onClose={() => setSelected(null)}
      onPaid={() => { setSelected(null); fetchOrders() }}
      onRefresh={() => fetchOrders()}
      navigate={navigate}
    />
  ) : (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, color: 'var(--ink-3)', height: '100%', padding: 24, textAlign: 'center' }}>
      <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.3">
        <path d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.3 4.6A1 1 0 0 0 5.6 19H17"/>
        <circle cx="9" cy="21" r="1"/><circle cx="18" cy="21" r="1"/>
      </svg>
      <span style={{ fontSize: 13, fontWeight: 500 }}>Selecciona un pedido</span>
    </div>
  )

  // Desktop: full-width list + detail modal
  if (isDesktop) {
    return (
      <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden', position: 'relative' }}>
        {listSection}
        {/* Register ON (POS operativo completo): pantalla unificada que cubre SOLO
            el área del tablero (absolute inset-0), dejando visibles el menú lateral
            y la barra superior. Register OFF (ej. Hand Roll): modal de detalle actual. */}
        {/* Detalle en modal. Con cobros activos, «Cobrar» cambia el contenido del MISMO
            modal al cobro (encabezado con «Volver»), sin modal encima ni pantalla aparte.
            (PosChargeScreen, la pantalla completa de detalle + cobro, queda sin uso.) */}
        {selected && chargesEnabled && cobroEnId === selected.id && (
          <DesktopDetailModal onClose={() => { setSelected(null); setCobroEnId(null) }}>
            <CobroEnModal
              order={selected}
              restaurantId={selected._branchId || restaurantId}
              type={type}
              delifastEnabled={delifastEnabled}
              onBack={() => setCobroEnId(null)}
              onClose={() => { setSelected(null); setCobroEnId(null) }}
              onPaid={() => { setCobroEnId(null); setBlockedId(null); fetchOrders() }}
            />
          </DesktopDetailModal>
        )}
        {selected && !(chargesEnabled && cobroEnId === selected.id) && (
          <DesktopDetailModal onClose={() => { setSelected(null); setCobroEnId(null) }}>
            <OrderDetailPanel
              order={selected}
              restaurantId={selected._branchId || restaurantId}
              cajaOpen={cajaOpen}
              cajaId={caja?.id ?? null}
              stageBusy={stageBusy}
              delifastEnabled={delifastEnabled}
              mesaReadyButton={mesaReadyButton}
              blocked={blockedId === selected.id}
              onStageChange={changeStage}
              onCobro={handleCobro}
              onBlock={blockAdvance}
              chargesEnabled={chargesEnabled}
              paymentFromToteat={paymentFromToteat}
              onDismissBlock={dismissBlock}
              onClose={() => setSelected(null)}
              onPaid={() => { setSelected(null); fetchOrders() }}
      onRefresh={() => fetchOrders()}
              navigate={navigate}
              inlineHistory
            />
          </DesktopDetailModal>
        )}
        {cobro && (
          <CobroModal order={cobro} restaurantId={cobro._branchId || restaurantId} type={type} delifastEnabled={delifastEnabled} onClose={() => setCobro(null)} onPaid={() => { setCobro(null); setBlockedId(null); fetchOrders() }} />
        )}
      </div>
    )
  }

  // Mobile: list + bottom sheet with swipe-down-to-dismiss
  return (
    <>
      {listSection}
      {selected && (
        <MobileDetailSheet onClose={() => setSelected(null)}>
          <OrderDetailPanel
            order={selected}
            restaurantId={selected._branchId || restaurantId}
            cajaOpen={cajaOpen}
            cajaId={caja?.id ?? null}
            stageBusy={stageBusy}
            delifastEnabled={delifastEnabled}
            mesaReadyButton={mesaReadyButton}
            blocked={blockedId === selected.id}
            onStageChange={changeStage}
            onCobro={handleCobro}
            onBlock={blockAdvance}
            chargesEnabled={chargesEnabled}
            paymentFromToteat={paymentFromToteat}
            onDismissBlock={dismissBlock}
            onClose={() => setSelected(null)}
            onPaid={() => { setSelected(null); fetchOrders() }}
      onRefresh={() => fetchOrders()}
            navigate={navigate}
          />
        </MobileDetailSheet>
      )}
      {cobro && (
        <CobroModal order={cobro} restaurantId={cobro._branchId || restaurantId} type={type} delifastEnabled={delifastEnabled} onClose={() => setCobro(null)} onPaid={() => { setCobro(null); setBlockedId(null); fetchOrders() }} />
      )}

    </>
  )
}

// ── Modal de cobro ─────────────────────────────────────────────────
// Exportado para reutilizarlo desde la cuenta de mesa (mismo cobro + boleta).
export function CobroModal({ order, restaurantId, type, delifastEnabled, onClose, onPaid, embedded = false }: { order: PosOrderLite; restaurantId: string; type: OrderType; delifastEnabled: boolean; onClose: () => void; onPaid: () => void; embedded?: boolean }) {
  const total = order.totalAmount || 0
  const paid = isPaid(order)
  // Pagos combinados: lista de partes { método, monto aplicado, recibido }. El
  // caso de un solo método es una lista de 1 (o se arma al cobrar desde el form).
  const [parts, setParts] = useState<{ method: string; amount: number; received: number }[]>([])
  const [curMethod, setCurMethod] = useState<string>('efectivo')
  // Métodos de pago configurados por el local (o los 5 por defecto).
  const [payMethods, setPayMethods] = useState<{ key: string; label: string }[]>(METHODS.map(m => ({ key: m.id, label: m.label })))
  const [facturaEnabled, setFacturaEnabled] = useState(false)
  const [comprobanteOn, setComprobanteOn] = useState(false) // imprimir comprobante de pago al cobrar (config del local)
  useEffect(() => {
    if (!restaurantId) return
    fetch(`/api/panel/ecommerce/pos-orders/settings?restaurantId=${restaurantId}`)
      .then(r => r.ok ? r.json() : null)
      .then(d => {
        if (Array.isArray(d?.paymentMethods) && d.paymentMethods.length) {
          const pm = d.paymentMethods.map((m: { key: string; label: string }) => ({ key: m.key, label: m.label }))
          setPayMethods(pm)
          setCurMethod(cur => pm.some((x: { key: string }) => x.key === cur) ? cur : pm[0].key)
        }
        setFacturaEnabled(d?.facturaEnabled === true)
        setComprobanteOn(d?.comprobanteAlCobrar === true)
      }).catch(() => {})
  }, [restaurantId])
  // Factura: el cliente pide factura → datos de receptor (RUT válido obligatorio).
  const [factura, setFactura] = useState({ on: false, rut: '', name: '', giro: '', direccion: '', comuna: '', email: '' })
  const facturaReady = factura.on && factura.rut.trim() && factura.name.trim() && factura.giro.trim() && factura.direccion.trim() && factura.comuna.trim()
  const [curAmount, setCurAmount] = useState<string>('')   // monto de ESTE método (vacío = lo que resta)
  const [tip, setTip] = useState<string>('')
  const [discount, setDiscount] = useState<string>('')          // valor del descuento (según modo)
  const [discMode, setDiscMode] = useState<'clp' | 'pct'>('clp') // $ fijo o % del total
  const [discOnTip, setDiscOnTip] = useState(false)             // aplicar el descuento también a la propina (OFF por defecto)
  const [discOpen, setDiscOpen] = useState(false)              // descuento colapsado por defecto (desplegable)
  const [sending, setSending] = useState(false)
  const [confirmCancel, setConfirmCancel] = useState(false)
  const [cancelReason, setCancelReason] = useState('')
  const [canceling, setCanceling] = useState(false)
  const navigate = usePosNav()

  const handleCancel = async () => {
    setCanceling(true)
    try {
      const r = await fetch('/api/panel/ecommerce/pos-orders', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ restaurantId, id: order.id, action: 'cancel', reason: cancelReason.trim() }),
      })
      if (r.ok) onPaid()
    } catch { }
    setCanceling(false)
  }

  // Eliminar pago: resetea el cobro (vuelve a "Por pagar"). No anula el pedido.
  const [unpaying, setUnpaying] = useState(false)
  const handleUnpay = async () => {
    if (typeof window !== 'undefined' && !window.confirm('¿Eliminar el pago de este pedido? Volverá a quedar "Por pagar" y podrás cobrarlo de nuevo.')) return
    setUnpaying(true)
    try {
      const r = await fetch('/api/panel/ecommerce/pos-orders', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ restaurantId, id: order.id, action: 'unpay' }),
      })
      if (r.ok) onPaid()
    } catch { }
    setUnpaying(false)
  }

  const [finalizing, setFinalizing] = useState(false)
  const handleFinalize = async () => {
    if (!(await confirmDeliveredIfNeeded(restaurantId, order, delifastEnabled))) return
    setFinalizing(true)
    try {
      const r = await fetch('/api/panel/ecommerce/pos-orders', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ restaurantId, id: order.id, opsStage: 'delivered' }),
      })
      if (r.ok) onPaid()
    } catch { }
    setFinalizing(false)
  }

  const tipNum = parseInt(tip, 10) || 0
  const tip10 = Math.round(total * 0.1)   // sugerencia de propina: 10% del total
  // Descuento de caja: $ fijo o % del total. Si "también a la propina" está activo,
  // la propina baja en la MISMA proporción que el descuento (en $ y en %).
  const discInput = Math.max(0, parseFloat(discount.replace(',', '.')) || 0)
  const orderDisc = discMode === 'pct' ? Math.round(total * Math.min(discInput, 100) / 100) : Math.min(Math.round(discInput), total)
  const discProp = total > 0 ? orderDisc / total : 0  // proporción del descuento sobre la cuenta
  const tipDisc = discOnTip ? Math.round(tipNum * discProp) : 0 // la propina baja en la misma proporción
  const effTip = Math.max(0, tipNum - tipDisc)        // propina a cobrar (reducida si aplica el descuento)
  const grandTotal = (total - orderDisc) + effTip     // total a cobrar = cuenta − descuento + propina
  const mLabel = (m: string) => payMethods.find(x => x.key === m)?.label ?? m

  const partsTotal = parts.reduce((s, p) => s + p.amount, 0)
  const remaining = Math.max(0, grandTotal - partsTotal)
  const committedChange = parts.reduce((s, p) => s + (p.method === 'efectivo' ? Math.max(0, p.received - p.amount) : 0), 0)

  // Entrada "en curso" del formulario (lo que todavía no se agrega como parte).
  const curAmountNum = parseInt(curAmount, 10) || 0
  const pendingApplied = remaining > 0 ? (curAmountNum > 0 ? Math.min(curAmountNum, remaining) : remaining) : 0
  // Efectivo: el campo "Monto" ES lo que entrega el cliente. Lo aplicado a la cuenta se
  // topa en lo que resta (pendingApplied) y el excedente es el vuelto → se calcula solo si
  // el monto supera el total. Ya no hay un campo aparte "con cuánto paga".
  const pendingReceived = curMethod === 'efectivo' ? (curAmountNum > 0 ? curAmountNum : pendingApplied) : pendingApplied
  const pendingChange = curMethod === 'efectivo' ? Math.max(0, pendingReceived - pendingApplied) : 0
  const totalChange = committedChange + pendingChange
  // Se puede cobrar si las partes ya agregadas + la pendiente cubren el total.
  // Además se exige que el MONTO del método en curso esté ingresado (salvo que
  // las partes ya cubran todo y no quede nada por cobrar en el formulario).
  // Se puede cobrar si lo cubierto alcanza el total. Caso cortesía / 100% de
  // descuento: grandTotal es 0 → no hay nada que cobrar, se permite cerrar en $0.
  const canPay = grandTotal === 0 || (grandTotal > 0 && partsTotal + pendingApplied >= grandTotal && (remaining <= 0 || curAmountNum > 0))
  // Mostrar "Agregar pago parcial" solo cuando el monto de este método es parcial.
  const canSplit = remaining > 0 && curAmountNum > 0 && curAmountNum < remaining

  const addPart = () => {
    if (pendingApplied <= 0) return
    setParts(prev => [...prev, { method: curMethod, amount: pendingApplied, received: curMethod === 'efectivo' ? pendingReceived : pendingApplied }])
    setCurAmount('')
  }
  const removePart = (i: number) => setParts(prev => prev.filter((_, idx) => idx !== i))

  const handlePay = async () => {
    // Al cobrar, se incluye la entrada pendiente del formulario (si cubre el resto).
    const finalParts = remaining > 0 && pendingApplied > 0
      ? [...parts, { method: curMethod, amount: pendingApplied, received: curMethod === 'efectivo' ? pendingReceived : pendingApplied }]
      : parts
    // Cortesía / 100% de descuento: grandTotal 0, se cobra sin partes (el server lo acepta).
    if (grandTotal > 0 && !finalParts.length) return
    setSending(true)
    try {
      const r = await fetch('/api/panel/ecommerce/pos-orders', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          restaurantId, id: order.id, action: 'pay', tip: effTip, discount: orderDisc,
          payments: finalParts.map(p => ({ method: p.method, amount: p.amount, received: p.received })),
          ...(facturaReady ? { factura: { rut: factura.rut.trim(), name: factura.name.trim(), giro: factura.giro.trim(), direccion: factura.direccion.trim(), comuna: factura.comuna.trim(), email: factura.email.trim() || undefined } } : {}),
        }),
      })
      if (r.ok) {
        // Comprobante de pago (no fiscal) si el local lo activó. No bloquea el cobro.
        if (comprobanteOn) {
          const change = finalParts.reduce((acc, p) => acc + (p.method === 'efectivo' ? Math.max(0, (p.received || 0) - p.amount) : 0), 0)
          void imprimirComprobantePago(order, restaurantId, {
            preDiscTotal: total, discount: orderDisc,
            discountLabel: orderDisc > 0 && discMode === 'pct' ? `Descuento ${Math.min(discInput, 100)}%` : undefined,
            tip: effTip, parts: finalParts, change,
          }, payMethods)
        }
        onPaid()
        // Imprime la boleta en la caja cuando SharkPOS la emita (async). No bloquea
        // el cobro; en locales sin boleta no hace nada.
        printBoletaForOrder(order.id, { retries: 8, intervalMs: 2000 }).catch(() => {})
      } else {
        // 409 cajaClosed u otro error: mostrar el motivo (p.ej. "Abre la caja para cobrar").
        const d = await r.json().catch(() => ({}))
        window.alert(d.error || 'No se pudo cobrar')
      }
    } catch { window.alert('Error de conexión al cobrar') }
    setSending(false)
  }

  const row: React.CSSProperties = { display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '6px 0' }
  const num: React.CSSProperties = { fontFamily: 'var(--mono)', fontVariantNumeric: 'tabular-nums' }

  if (paid) {
    const rp = (order.rawPayload && typeof order.rawPayload === 'object' && !Array.isArray(order.rawPayload)) ? (order.rawPayload as Record<string, unknown>) : {}
    const pp = (rp.posPayment as { method?: string; parts?: { method?: PaymentMethod; amount?: number }[] } | undefined) || undefined
    const wp = (rp.webPayment as { method?: string } | undefined) || undefined
    const ppParts = Array.isArray(pp?.parts) ? pp!.parts!.filter(p => (Number(p.amount) || 0) > 0) : []
    const payLabel = ppParts.length > 1
      ? ppParts.map(p => `${payMethods.find(x => x.key === p.method)?.label ?? p.method} ${clp(Number(p.amount) || 0)}`).join(' + ')
      : (pp?.method || wp?.method || '')
    const paidInner = (
      <>
          {!embedded && (
          <button onClick={onClose} aria-label="Cerrar" style={closeXStyle}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M18 6L6 18M6 6l12 12"/></svg>
          </button>
          )}
          <div className="pos-modal-title" style={{ marginBottom: 14, paddingRight: embedded ? 0 : 32 }}>{embedded ? 'Cobro' : displayName(order.customerName || 'Cliente')}</div>
          <div style={{ ...row, borderBottom: '1px dashed var(--line-strong)', paddingBottom: 10, marginBottom: 10 }}>
            <span style={{ color: 'var(--ink-2)', fontSize: 14 }}>Total</span>
            <span style={{ ...num, fontWeight: 800, fontSize: 22, color: 'var(--ink)' }}>{clp(total)}</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#16a34a', fontWeight: 700, fontSize: 15, marginBottom: 4 }}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M20 6L9 17l-5-5"/></svg>
            Pagado{payLabel ? ` · ${payLabel}` : ''}
          </div>
          {order.tipAmount > 0 && <div style={{ ...row }}><span style={{ color: 'var(--ink-2)', fontSize: 14 }}>Propina</span><span style={num}>{clp(order.tipAmount)}</span></div>}
          <p style={{ fontSize: 12.5, color: 'var(--ink-3)', marginTop: 10, lineHeight: 1.5 }}>Este pedido ya está pagado. Al cerrarlo se marca como entregado y sale de los activos.</p>
          <div className="pos-modal-actions" style={{ marginTop: 14 }}>
            <button className="pos-modal-cancel" onClick={onClose}>Volver</button>
            <button className="pos-modal-ok" disabled={finalizing} style={{ opacity: finalizing ? 0.6 : 1 }} onClick={handleFinalize}>
              {finalizing ? 'Cerrando…' : 'Cerrar pedido'}
            </button>
          </div>
          {embedded ? (
            <div style={{ marginTop: 'auto', paddingTop: 16 }}>
              <button
                onClick={handleUnpay}
                disabled={unpaying}
                style={{ width: '100%', padding: '12px', borderRadius: 10, border: '1px solid #C53030', background: 'none', color: '#C53030', fontWeight: 700, fontSize: 14, cursor: unpaying ? 'wait' : 'pointer', opacity: unpaying ? 0.6 : 1, fontFamily: 'var(--sans)' }}
              >
                {unpaying ? 'Eliminando pago…' : 'Eliminar pago'}
              </button>
            </div>
          ) : (
            <AnularPedido confirm={confirmCancel} setConfirm={setConfirmCancel} reason={cancelReason} setReason={setCancelReason} canceling={canceling} onConfirm={handleCancel} />
          )}
      </>
    )
    if (embedded) return <div className="pos-charge-cobro" style={{ height: '100%', overflow: 'auto', padding: '20px 22px', display: 'flex', flexDirection: 'column' }}>{paidInner}</div>
    return (
      <div className="pos-modal-overlay" onClick={onClose}>
        <div className="pos-modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 400, width: '100%', position: 'relative' }}>
          {paidInner}
        </div>
      </div>
    )
  }

  const fieldStyle: React.CSSProperties = { width: '100%', padding: '11px 12px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--sunk)', fontSize: 15, fontFamily: 'var(--mono)', color: 'var(--ink)', outline: 'none', boxSizing: 'border-box' }
  // Cobro con más aire (dueño, dic 2026): cada sección separada y su etiqueta con espacio propio.
  const secLabel: React.CSSProperties = { marginTop: 0, marginBottom: 8 }

  // Propina: va justo después de los métodos de pago. Suma al grandTotal (total
  // de arriba + monto a cobrar). Botón de 10% además del monto manual.
  const propinaBlock = (
    <div style={{ marginBottom: 22 }}>
      <label className="pos-modal-label" style={secLabel}>Propina (opcional)</label>
      <div style={{ display: 'flex', gap: 8 }}>
        <input type="number" inputMode="numeric" value={tip} onChange={(e) => setTip(e.target.value)} placeholder="0" style={{ ...fieldStyle, flex: 1 }} />
        {tip10 > 0 && (
          <button type="button" onClick={() => setTip(tipNum === tip10 ? '' : String(tip10))}
            style={{ flexShrink: 0, padding: '0 14px', borderRadius: 10, border: `1px solid ${tipNum === tip10 ? 'var(--amber)' : 'var(--line)'}`, background: tipNum === tip10 ? 'var(--amber-tint)' : 'transparent', color: tipNum === tip10 ? 'var(--amber-press)' : 'var(--ink-2)', fontWeight: 700, fontSize: 13, cursor: 'pointer', fontFamily: 'var(--sans)', whiteSpace: 'nowrap' }}>
            10% · {clp(tip10)}
          </button>
        )}
      </div>
    </div>
  )

  // Descuento (opcional): $ fijo o % del total. En modo % un botón decide si el
  // descuento también se aplica a la propina. Resta al grandTotal.
  // Descuento (dueño, dic 2026): va junto al Total (primero se define cuánto se cobra y después
  // cómo pagan). Cerrado es un botón «Agregar descuento»; abierto, un recuadro con $ / % y «Quitar».
  const descuentoBlock = !discOpen && orderDisc <= 0 ? (
    <button type="button" onClick={() => setDiscOpen(true)}
      style={{ marginTop: 10, display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--surface)', color: 'var(--ink-2)', fontFamily: 'var(--sans)', fontSize: 13, fontWeight: 600, cursor: 'pointer', whiteSpace: 'nowrap' }}>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
      Agregar descuento
    </button>
  ) : (
    <div style={{ marginTop: 12, padding: 12, borderRadius: 12, border: '1px solid var(--line)', background: 'var(--sunk)' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
        <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--ink-2)' }}>Descuento</span>
        <button type="button" onClick={() => { setDiscount(''); setDiscOnTip(false); setDiscOpen(false) }}
          style={{ border: 'none', background: 'none', padding: '2px 0', color: 'var(--ink-3)', fontFamily: 'var(--sans)', fontSize: 12.5, fontWeight: 600, cursor: 'pointer', textDecoration: 'underline', textUnderlineOffset: 2 }}>Quitar</button>
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <input type="number" inputMode="decimal" value={discount} onChange={(e) => setDiscount(e.target.value)} placeholder="0" autoFocus style={{ ...fieldStyle, flex: 1, background: 'var(--surface)' }} />
        <div style={{ display: 'flex', flexShrink: 0, borderRadius: 10, overflow: 'hidden', border: '1px solid var(--line)', background: 'var(--surface)' }}>
          {(['clp', 'pct'] as const).map((m) => (
            <button key={m} type="button" onClick={() => setDiscMode(m)}
              style={{ padding: '0 16px', border: 'none', cursor: 'pointer', fontWeight: 800, fontSize: 15, fontFamily: 'var(--sans)', background: discMode === m ? 'var(--amber-tint)' : 'transparent', color: discMode === m ? 'var(--amber-press)' : 'var(--ink-3)' }}>
              {m === 'clp' ? '$' : '%'}
            </button>
          ))}
        </div>
      </div>
      {tipNum > 0 && (
        <button type="button" onClick={() => setDiscOnTip((v) => !v)}
          style={{ marginTop: 8, display: 'flex', alignItems: 'center', gap: 8, width: '100%', padding: '8px 10px', borderRadius: 9, cursor: 'pointer', fontFamily: 'var(--sans)', fontSize: 12.5, fontWeight: 600, textAlign: 'left', border: `1px solid ${discOnTip ? 'var(--amber)' : 'var(--line)'}`, background: discOnTip ? 'var(--amber-tint)' : 'var(--surface)', color: discOnTip ? 'var(--amber-press)' : 'var(--ink-2)' }}>
          <span style={{ width: 16, height: 16, borderRadius: 4, border: `1.5px solid ${discOnTip ? 'var(--amber-press)' : 'var(--line-strong)'}`, background: discOnTip ? 'var(--amber-press)' : 'transparent', display: 'grid', placeItems: 'center', flexShrink: 0 }}>
            {discOnTip && <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3.5"><path d="M20 6L9 17l-5-5" /></svg>}
          </span>
          Aplicar el descuento también a la propina
        </button>
      )}
    </div>
  )

  const inner = (
    <>
        {/* Placeholders del cobro mucho más tenues, para que no parezcan valores ya escritos */}
        <style>{`.pos-charge-cobro input::placeholder,.pos-modal input::placeholder{color:#EAE7E1 !important;opacity:1 !important}`}</style>
        {!embedded && (
        <button onClick={onClose} aria-label="Cerrar" style={closeXStyle}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M18 6L6 18M6 6l12 12"/></svg>
        </button>
        )}
        <div className="pos-modal-title" style={{ marginBottom: 12, paddingRight: embedded ? 0 : 32, fontSize: embedded ? 22 : undefined }}>{embedded ? 'Cobrar pedido' : `Cobrar · ${displayName(order.customerName || 'Cliente')}`}</div>

        <div style={{ borderBottom: '1px dashed var(--line-strong)', paddingBottom: 18, marginBottom: 20 }}>
          {/* Desglose: con descuento o propina se ve Subtotal / Descuento / Propina y el Total abajo */}
          {(effTip > 0 || orderDisc > 0) && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2, paddingBottom: 10, marginBottom: 6, borderBottom: '1px solid var(--line)' }}>
              <div style={{ ...row, padding: '3px 0' }}>
                <span style={{ color: 'var(--ink-3)', fontSize: 14 }}>Subtotal</span>
                <span style={{ ...num, fontSize: 14, color: 'var(--ink-2)' }}>{clp(total)}</span>
              </div>
              {orderDisc > 0 && (
                <div style={{ ...row, padding: '3px 0' }}>
                  <span style={{ color: 'var(--jade)', fontSize: 14, fontWeight: 600 }}>Descuento{discMode === 'pct' ? ` ${Math.min(discInput, 100)}%` : ''}</span>
                  <span style={{ ...num, fontSize: 14, fontWeight: 700, color: 'var(--jade)' }}>−{clp(orderDisc)}</span>
                </div>
              )}
              {effTip > 0 && (
                <div style={{ ...row, padding: '3px 0' }}>
                  <span style={{ color: 'var(--ink-3)', fontSize: 14 }}>Propina{tipDisc > 0 ? ' (con descuento)' : ''}</span>
                  <span style={{ ...num, fontSize: 14, color: 'var(--ink-2)' }}>+{clp(effTip)}</span>
                </div>
              )}
            </div>
          )}
          <div style={row}>
            <span style={{ color: 'var(--ink)', fontSize: 15, fontWeight: 700 }}>{(effTip > 0 || orderDisc > 0) ? 'Total a cobrar' : 'Total'}</span>
            <span style={{ ...num, fontWeight: 800, fontSize: 22, color: 'var(--ink)' }}>{clp(grandTotal)}</span>
          </div>
          {remaining > 0 && descuentoBlock}
        </div>

        {/* Partes ya agregadas (pago combinado) */}
        {parts.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 8 }}>
            {parts.map((p, i) => (
              <div key={i} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, background: 'var(--sunk)', border: '1px solid var(--line)', borderRadius: 9, padding: '7px 10px' }}>
                <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink-2)' }}>
                  {mLabel(p.method)}{p.method === 'efectivo' && p.received > p.amount ? <span style={{ color: 'var(--ink-3)', fontWeight: 400 }}> · paga {clp(p.received)}</span> : null}
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ ...num, fontWeight: 700, fontSize: 14 }}>{clp(p.amount)}</span>
                  <button onClick={() => removePart(i)} aria-label="Quitar" style={{ border: 'none', background: 'none', color: 'var(--ink-3)', cursor: 'pointer', padding: 2, display: 'grid', placeItems: 'center' }}>
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M18 6L6 18M6 6l12 12"/></svg>
                  </button>
                </span>
              </div>
            ))}
            <div style={{ ...row, padding: '2px 2px 0' }}>
              <span style={{ fontSize: 13, fontWeight: 700, color: remaining > 0 ? 'var(--amber-press)' : '#16a34a' }}>{remaining > 0 ? 'Restante' : 'Cubierto ✓'}</span>
              {remaining > 0 && <span style={{ ...num, fontWeight: 800, fontSize: 15, color: 'var(--amber-ink,var(--amber-press))' }}>{clp(remaining)}</span>}
            </div>
          </div>
        )}

        {/* Formulario para agregar un método (mientras falte por cubrir) */}
        {remaining > 0 && (
          <>
            <label className="pos-modal-label" style={secLabel}>{parts.length > 0 ? 'Agregar método' : 'Método de pago'}</label>
            {/* 2 o 4 métodos: grilla pareja de 2 columnas; si no, 3 (o 2 en pantallas angostas). */}
            <div style={{ display: 'grid', gridTemplateColumns: payMethods.length === 2 || payMethods.length === 4 ? '1fr 1fr' : 'repeat(3, minmax(0, 1fr))', gap: 8, marginBottom: 22 }}>
              {payMethods.map((m) => (
                <button key={m.key} onClick={() => setCurMethod(m.key)} style={{
                  padding: '11px 4px', borderRadius: 10, cursor: 'pointer', fontFamily: 'var(--sans)', fontWeight: 600, fontSize: 13, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                  border: curMethod === m.key ? '2px solid var(--amber)' : '1px solid var(--line)',
                  background: curMethod === m.key ? 'var(--amber-tint)' : 'var(--sunk)',
                  color: curMethod === m.key ? 'var(--amber-press)' : 'var(--ink-2)',
                }}>{m.label}</button>
              ))}
            </div>

            {/* Propina — justo después de los métodos de pago (suma al total/cobro) */}
            {propinaBlock}

            <div style={{ marginBottom: 18 }}>
              <label className="pos-modal-label" style={secLabel}>{curMethod === 'efectivo' ? 'Monto recibido' : 'Monto'}</label>
              <input autoFocus type="number" inputMode="numeric" value={curAmount} onChange={(e) => setCurAmount(e.target.value)} onDoubleClick={() => setCurAmount(String(remaining))} placeholder={clp(remaining)} title={curMethod === 'efectivo' ? 'Si recibes más que el total, el vuelto se calcula solo' : 'Doble clic: rellenar con lo que resta'} style={fieldStyle} />
            </div>

            {canSplit && (
              <button onClick={addPart} style={{ width: '100%', padding: '10px', borderRadius: 10, border: '1px dashed var(--amber)', background: 'var(--amber-tint)', color: 'var(--amber-ink,var(--amber-press))', fontWeight: 700, fontSize: 13, cursor: 'pointer', fontFamily: 'var(--sans)', marginBottom: 18 }}>
                + Agregar pago parcial ({clp(curAmountNum)}) · falta {clp(remaining - pendingApplied)}
              </button>
            )}
          </>
        )}

        {totalChange > 0 && (
          <div style={{ ...row, marginTop: -6, marginBottom: 14 }}>
            <span style={{ color: 'var(--ink-2)', fontSize: 14 }}>Vuelto</span>
            <span style={{ ...num, fontWeight: 700, fontSize: 18, color: 'var(--amber-ink,var(--amber-press))' }}>{clp(totalChange)}</span>
          </div>
        )}

        {/* Factura: solo si el local la tiene habilitada. Si no, se emite boleta. */}
        {facturaEnabled && (
          <div style={{ marginBottom: 22, padding: '12px 14px', borderRadius: 12, border: `1px solid ${factura.on ? 'var(--amber)' : 'var(--line)'}`, background: factura.on ? 'var(--amber-tint)' : 'transparent' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 700, fontSize: 14, color: 'var(--ink)' }}>
              <input type="checkbox" checked={factura.on} onChange={e => setFactura(f => ({ ...f, on: e.target.checked }))} />
              El cliente quiere factura
            </label>
            {factura.on && (
              <div style={{ display: 'grid', gap: 8, marginTop: 12 }}>
                <input value={factura.rut} onChange={e => setFactura(f => ({ ...f, rut: e.target.value }))} placeholder="RUT (ej. 76.543.210-K)" style={fieldStyle} />
                <input value={factura.name} onChange={e => setFactura(f => ({ ...f, name: e.target.value }))} placeholder="Razón social" style={fieldStyle} />
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                  <input value={factura.giro} onChange={e => setFactura(f => ({ ...f, giro: e.target.value }))} placeholder="Giro" style={fieldStyle} />
                  <input value={factura.comuna} onChange={e => setFactura(f => ({ ...f, comuna: e.target.value }))} placeholder="Comuna" style={fieldStyle} />
                </div>
                <input value={factura.direccion} onChange={e => setFactura(f => ({ ...f, direccion: e.target.value }))} placeholder="Dirección" style={fieldStyle} />
                <input value={factura.email} onChange={e => setFactura(f => ({ ...f, email: e.target.value }))} placeholder="Correo (opcional, le llega el PDF)" style={fieldStyle} />
                {!facturaReady && <span style={{ fontSize: 11, color: 'var(--ink-3)' }}>Completa RUT, razón social, giro, dirección y comuna.</span>}
              </div>
            )}
          </div>
        )}

        <div className="pos-modal-actions" style={{ marginTop: 0 }}>
          {!embedded && <button className="pos-modal-cancel" onClick={onClose}>Cancelar</button>}
          <button className="pos-modal-ok" disabled={!canPay || sending || (factura.on && !facturaReady)} onClick={handlePay} style={{ opacity: !canPay || sending || (factura.on && !facturaReady) ? 0.6 : 1, width: embedded ? '100%' : undefined }}>
            {sending ? 'Cobrando…' : factura.on ? 'Confirmar y facturar' : 'Confirmar cobro'}
          </button>
        </div>
    </>
  )
  if (embedded) return <div className="pos-charge-cobro" style={{ height: '100%', overflow: 'auto', padding: '20px 22px' }}>{inner}</div>
  return (
    <div className="pos-modal-overlay" onClick={onClose}>
      <div className="pos-modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 400, width: '100%', padding: 20, position: 'relative' }}>
        {inner}
      </div>
    </div>
  )
}

// ── Anular pedido ───────────────────────────────────────────────────
function AnularPedido({ confirm, setConfirm, reason, setReason, canceling, onConfirm, noBorder }: {
  confirm: boolean; setConfirm: (v: boolean) => void; reason: string; setReason: (v: string) => void; canceling: boolean; onConfirm: () => void; noBorder?: boolean;
}) {
  const wrapStyle = noBorder ? {} : { borderTop: '1px solid var(--line)', paddingTop: 12, marginTop: 4 }
  if (!confirm) {
    return (
      <div style={wrapStyle}>
        <button
          onClick={() => setConfirm(true)}
          style={{ background: 'none', border: '1px solid #C53030', borderRadius: 10, padding: '10px 14px', width: '100%', color: '#C53030', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'var(--sans)' }}
        >
          Anular pedido
        </button>
      </div>
    )
  }
  return (
    <div style={{ ...wrapStyle, paddingTop: noBorder ? 0 : 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--ink)' }}>¿Anular este pedido?</div>
      <input
        value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Motivo (opcional)"
        style={{ width: '100%', padding: '11px 12px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--sunk)', fontSize: 14, color: 'var(--ink)', outline: 'none', boxSizing: 'border-box' }}
      />
      <div style={{ display: 'flex', gap: 8 }}>
        <button onClick={() => setConfirm(false)} style={{ flex: 1, padding: '11px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--surface)', color: 'var(--ink-2)', fontWeight: 600, fontSize: 14, cursor: 'pointer', fontFamily: 'var(--sans)' }}>Cancelar</button>
        <button onClick={onConfirm} disabled={canceling} style={{ flex: 1, padding: '11px', borderRadius: 10, border: 'none', background: '#C53030', color: '#fff', fontWeight: 700, fontSize: 14, cursor: 'pointer', opacity: canceling ? 0.6 : 1, fontFamily: 'var(--sans)' }}>
          {canceling ? 'Anulando…' : 'Confirmar'}
        </button>
      </div>
    </div>
  )
}

// ── Helpers ─────────────────────────────────────────────────────────

function chip(color: string): React.CSSProperties {
  return {
    fontFamily: 'var(--mono)', fontSize: 10, fontWeight: 700, letterSpacing: '.04em',
    textTransform: 'uppercase', padding: '3px 6px', borderRadius: 5,
    background: color + '20', color,
  }
}

function stagePill(color: string): React.CSSProperties {
  return {
    display: 'inline-flex', alignItems: 'center', gap: 6,
    padding: '5px 10px', borderRadius: 20,
    background: color + '18', border: `1px solid ${color}40`,
    color, fontWeight: 700, fontSize: 13, fontFamily: 'var(--sans)',
  }
}

const closeXStyle: React.CSSProperties = {
  position: 'absolute', top: 14, right: 14, width: 30, height: 30, borderRadius: '50%',
  border: 'none', background: 'var(--sunk)', color: 'var(--ink-2)', cursor: 'pointer',
  display: 'grid', placeItems: 'center', zIndex: 2,
}
