'use client'

import { useEffect, useState } from 'react'
import CouponDiscountRow from './CouponDiscountRow'
import DelifastTracking from './DelifastTracking'
import UberDirectTracking, { isUberDirectCourier } from './UberDirectTracking'
import PedidosYaTracking from './PedidosYaTracking'
import { CustomerOrdersContent } from './CustomerOrdersDrawer'
import { deliveryPlatformLabel } from '@/lib/pos'
import { printBoletaForOrder, printComanda, type ComandaItem } from '@/lib/pos/bridge'
import { fmtElapsed } from './OrderClock'

// ── Interfaz pública ───────────────────────────────────────────────────
export interface PastOrder {
  id: string
  orderReference?: string | null
  dailyNumber?: number | null
  customerName: string
  customerPhone?: string | null
  customerEmail?: string | null
  addressLine?: string | null
  saleType: string
  isDelivery: boolean
  provider?: string | null
  vendorName?: string | null
  posStatus: string
  totalAmount: number
  paidAmount: number
  deliveryFee: number
  discountAmount?: number | null
  couponCode?: string | null
  tipAmount?: number | null
  tipManual?: number | null
  assignedTo?: string | null
  items: unknown
  createdAt: string
  opsReadyForDeliveryAt?: string | null
  opsDispatchedAt?: string | null
  opsDeliveredAt?: string | null
  completedAt?: string | null
  updatedAt?: string | null
  rawPayload?: unknown
  surveySentAt?: string | null
  surveyEmailOpenedAt?: string | null
  surveyAnsweredAt?: string | null
  prepMin?: number | null
  transitMin?: number | null
  totalMin?: number | null
  // Documento tributario (SharkPOS)
  boletaDteId?: string | null
  boletaFolio?: number | null
  fiscalDocType?: number | null // 39 boleta | 33 factura
  notaCreditoDteId?: string | null
  notaCreditoFolio?: number | null
  anuladaAt?: string | null
  // Repartidor externo (para la foto de entrega / POD en el historial).
  courier?: unknown
  pyaShippingId?: string | null
  uberDeliveryId?: string | null
  externalId?: string | null
  trackingToken?: string | null
  opsStage?: string
}

// ── Helpers ────────────────────────────────────────────────────────────
const clp = (n: number) => '$' + (Math.round(n) || 0).toLocaleString('es-CL')
const toName = (s: string) => s.trim().replace(/\S+/g, w => w[0].toUpperCase() + w.slice(1).toLowerCase())
const ncInp: React.CSSProperties = { padding: '8px 10px', borderRadius: 8, border: '1px solid var(--line)', background: 'var(--sunk)', color: 'var(--ink)', fontFamily: 'var(--sans)', fontSize: 13, width: '100%', boxSizing: 'border-box' }
function displayName(s: string) {
  const m = s.trim().match(/^(Venta\s+)?[Rr][aá]pida\s+#(\d+)$/i)
  if (m) return `Venta rápida #${m[2]}`
  return toName(s)
}
function cleanAddr(a: string) {
  return a.replace(/,?\s*chile\b/gi, '').replace(/\s{2,}/g, ' ').replace(/,\s*$/g, '').trim()
}
function chip(color: string): React.CSSProperties {
  return {
    fontFamily: 'var(--mono)', fontSize: 9, fontWeight: 700, letterSpacing: '.04em',
    textTransform: 'uppercase', padding: '3px 6px', borderRadius: 5,
    background: color + '20', color,
  }
}
function itemLines(items: unknown): { name: string; qty: number; price: number }[] {
  if (!Array.isArray(items)) return []
  return items.map((it) => {
    const o = (it || {}) as Record<string, unknown>
    const qty = Number(o.quantity ?? o.qty ?? o.cantidad ?? 1) || 1
    let price = 0
    if (Number(o.unitPriceAfterTax) > 0) price = Number(o.unitPriceAfterTax)
    else if (Number(o.unitPrice) > 0) price = Number(o.unitPrice)
    else if (Number(o.unit_price) > 0) price = Number(o.unit_price)
    else if (Number(o.price) > 0) price = Number(o.price)
    else if (Number(o.amountAfterTax) > 0) price = Math.round(Number(o.amountAfterTax) / qty)
    else if (Number(o.netPrice) > 0) price = Math.round(Number(o.netPrice) / qty)
    else if (Number(o.unitTotal) > 0) price = Number(o.unitTotal)
    else if (Number(o.amount) > 0) price = Math.round(Number(o.amount) / qty)
    else if (Number(o.total) > 0) price = Math.round(Number(o.total) / qty)
    return { name: String(o.name ?? o.productName ?? o.dishName ?? o.title ?? 'Ítem'), qty, price }
  })
}
function fmt(d: string) {
  return new Date(d).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' })
}
function fmtTimeAmPm(d: string) {
  return new Intl.DateTimeFormat('es-CL', {
    timeZone: 'America/Santiago', hour: '2-digit', minute: '2-digit', hour12: true,
  }).format(new Date(d))
    .toLowerCase()
    .replace(/\s*p\.\s*m\.?/i, ' p.m.')
    .replace(/\s*a\.\s*m\.?/i, ' a.m.')
}
function fmtDateShort(d: string) {
  return new Date(d).toLocaleString('es-CL', { day: '2-digit', month: 'short', year: 'numeric' })
}
function diffMin(a: string, b: string) {
  return Math.round((new Date(b).getTime() - new Date(a).getTime()) / 60000)
}
function minLabel(m: number): string {
  if (m < 60) return `${m} min`
  return `${Math.floor(m / 60)}h ${m % 60}min`
}
function sourceTag(o: { provider?: string | null; vendorName?: string | null }): { label: string; color: string } {
  const vn = o.vendorName || ''
  const plat = deliveryPlatformLabel(vn)
  if (plat) return {
    label: plat,
    color: plat === 'Uber Eats' ? '#0f0f0f' : plat === 'PedidosYa' ? '#e11d48' : plat === 'Rappi' ? '#ff4f00' : '#6366f1',
  }
  if (o.provider === 'ubereats') return { label: 'Uber Eats', color: '#0f0f0f' }
  if (o.provider === 'toteat') return { label: 'Toteat', color: '#ea580c' }
  if (/-whatsapp$/i.test(vn)) return { label: 'WhatsApp', color: '#16a34a' }
  if (/-web$/i.test(vn)) return { label: 'Ecommerce', color: '#0d9488' }
  return { label: 'Manual', color: '#2563eb' }
}
function frozenElapsedMs(order: PastOrder): number | null {
  const isDelivery = order.isDelivery || order.saleType === 'delivery'
  const isDineIn = !isDelivery && (order.saleType === 'dine-in' || order.saleType === 'dinein')
  const isRetiro = !isDelivery && !isDineIn
  const end = isRetiro
    ? (order.opsReadyForDeliveryAt || order.opsDeliveredAt || order.completedAt || order.updatedAt)
    : (order.opsDeliveredAt || order.completedAt || order.updatedAt)
  if (!end) return null
  const ms = new Date(end).getTime() - new Date(order.createdAt).getTime()
  return ms >= 0 ? ms : null
}

// ── Timeline ──────────────────────────────────────────────────────────
function PastOrderTimeline({ order }: { order: PastOrder }) {
  const isDelivery = order.isDelivery || order.saleType === 'delivery'
  const canceled = order.posStatus === 'canceled'
  type Step = { label: string; ts: string | null | undefined; color: string }
  const steps: Step[] = [
    { label: 'Recibido', ts: order.createdAt, color: 'var(--ink-3)' },
    { label: 'Listo', ts: order.opsReadyForDeliveryAt, color: 'var(--jade)' },
    ...(isDelivery ? [{ label: 'En camino', ts: order.opsDispatchedAt, color: 'var(--amber-ink,var(--amber))' }] : []),
    canceled
      ? { label: 'Anulado', ts: order.updatedAt, color: '#ef4444' }
      : { label: isDelivery ? 'Entregado' : 'Completado', ts: order.opsDeliveredAt ?? order.completedAt, color: 'var(--jade)' },
  ]
  const active = steps.filter(s => s.ts)
  if (active.length < 2) return null
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
      {active.map((step, i) => {
        const prev = i > 0 ? active[i - 1] : null
        const delta = prev ? diffMin(prev.ts!, step.ts!) : null
        const isLast = i === active.length - 1
        return (
          <div key={step.label} style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: 16, flexShrink: 0 }}>
              <div style={{ width: 10, height: 10, borderRadius: '50%', background: step.color, flexShrink: 0, marginTop: 4 }} />
              {!isLast && <div style={{ width: 2, flex: 1, background: 'var(--line)', minHeight: 20, margin: '3px 0' }} />}
            </div>
            <div style={{ paddingBottom: isLast ? 0 : 14, minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--ink)' }}>{step.label}</span>
                <span style={{ fontFamily: 'var(--mono)', fontSize: 12, color: 'var(--ink-3)' }}>{fmt(step.ts!)}</span>
                {delta !== null && delta >= 0 && (
                  <span style={{ fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--ink-4)' }}>+{delta} min</span>
                )}
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}

const BLUE = '#3b82f6'
const PURPLE = '#7c3aed'
const GREEN = '#16a34a'

// ── Componente principal ───────────────────────────────────────────────
// Métodos estándar del POS para corregir la forma de pago (el backend valida contra los
// configurados por el local). Cubre el caso común (débito/crédito/efectivo/transferencia).
const PAY_METHODS: [string, string][] = [['efectivo', 'Efectivo'], ['debito', 'Débito'], ['credito', 'Crédito'], ['transferencia', 'Transferencia']]

export default function PastOrderDetail({
  order, restaurantId, onClose, onRefresh, branchName, backLabel, mobileClose, soloLectura,
  cajaOpen, cajaId, chargesEnabled, paymentFromToteat, onCorregirCobro,
}: {
  order: PastOrder
  restaurantId: string
  onClose: () => void
  onRefresh?: () => void
  branchName?: string | null
  backLabel?: string
  /** Muestra la X sutil arriba a la derecha (para bottom sheets en mobile) */
  mobileClose?: boolean
  /** Solo para mirar (panel › Reportes): sin editar cliente, propina ni forma de pago, sin imprimir ni anular.
   *  Se puede ver y descargar todo. En el POS no se pasa y queda igual que siempre. */
  soloLectura?: boolean
  /** «Corregir cobro» (igual al tablero): deshace el cobro de caja y reabre la pantalla de cobro.
   *  Solo se habilita con la caja abierta y si el cobro es de la caja abierta actual. */
  cajaOpen?: boolean
  cajaId?: string | null
  chargesEnabled?: boolean
  paymentFromToteat?: boolean
  onCorregirCobro?: (order: PastOrder) => void
}) {
  const canceled = order.posStatus === 'canceled'
  const paid = order.paidAmount >= order.totalAmount && (order.totalAmount > 0 || (order.discountAmount || 0) > 0)
  const isDelivery = order.isDelivery || order.saleType === 'delivery'
  const isDineIn = !isDelivery && (order.saleType === 'dine-in' || order.saleType === 'dinein')
  const lines = itemLines(order.items)
  const payMethod = order.rawPayload && typeof order.rawPayload === 'object'
    ? (order.rawPayload as any)?.posPayment?.method : null
  const cancelReason = canceled && order.rawPayload && typeof order.rawPayload === 'object'
    ? (order.rawPayload as any)?.posCancel?.reason : null
  const cancelBy = canceled && order.rawPayload && typeof order.rawPayload === 'object'
    ? (order.rawPayload as any)?.posCancel?.byName : null

  const [customerCount, setCustomerCount] = useState<number | null>(null)
  const [showCustomerHistory, setShowCustomerHistory] = useState(false)
  const [delifastCancelled, setDelifastCancelled] = useState(false)
  const [markingDelivered, setMarkingDelivered] = useState(false)
  const [editCustomer, setEditCustomer] = useState(false)
  const [editName, setEditName] = useState(order.customerName || '')
  const [editPhone, setEditPhone] = useState(order.customerPhone || '')
  const [editEmail, setEditEmail] = useState(order.customerEmail || '')
  const [savingCustomer, setSavingCustomer] = useState(false)
  const [printingBoleta, setPrintingBoleta] = useState(false)
  const [boletaMsg, setBoletaMsg] = useState<string | null>(null)

  const handlePrintBoleta = async () => {
    setPrintingBoleta(true); setBoletaMsg(null)
    const r = await printBoletaForOrder(order.id, { retries: 1 })
    if (r.printed) setBoletaMsg('✓ Boleta enviada a la impresora')
    else if (r.ok) setBoletaMsg('Este pedido no tiene boleta')
    else setBoletaMsg(r.error || 'No se pudo imprimir la boleta')
    setPrintingBoleta(false)
  }

  // Imprime el ticket/comanda normal del pedido (cuando NO hay boleta electrónica).
  const [printingTicket, setPrintingTicket] = useState(false)
  const handlePrintTicket = async () => {
    setPrintingTicket(true); setBoletaMsg(null)
    const items: ComandaItem[] = Array.isArray(order.items)
      ? (order.items as Record<string, unknown>[]).map((raw) => {
          const o = (raw || {}) as Record<string, unknown>
          const opts = Array.isArray(o.options) ? o.options : Array.isArray(o.selectedOptions) ? o.selectedOptions : []
          return {
            quantity: Number(o.quantity ?? o.qty ?? o.cantidad ?? 1) || 1,
            dish_name: String(o.name ?? o.productName ?? o.dishName ?? o.title ?? 'Ítem'),
            modifiers: (opts as unknown[])
              .map((x) => ({ name: String(typeof x === 'string' ? x : ((x as Record<string, unknown>)?.value ?? (x as Record<string, unknown>)?.optionName ?? (x as Record<string, unknown>)?.name ?? '')), price_adjustment: 0 }))
              .filter((m) => m.name),
            note: (o.note ?? o.comment ?? undefined) as string | undefined,
          }
        })
      : []
    try {
      const r = await printComanda({
        jobId: `ticket-${order.id}-${Date.now()}`,
        type: isDineIn ? 'mesa' : 'mostrador',
        customerName: order.customerName || undefined,
        customerPhone: order.customerPhone || undefined,
        accountId: order.id,
        roundNumber: 1,
        sentBy: 'historial',
        items,
      })
      setBoletaMsg(r.ok ? '✓ Ticket enviado a la impresora' : (r.error || 'No se pudo imprimir el ticket'))
    } catch {
      setBoletaMsg('No se pudo imprimir el ticket')
    }
    setPrintingTicket(false)
  }

  const hasBoleta = !!(order.boletaDteId || order.boletaFolio != null)

  // ── Nota de crédito (anular) ─────────────────────────────────────────
  const esFactura = (order.fiscalDocType || 39) === 33
  const [ncOpen, setNcOpen] = useState(false)
  const [ncBusy, setNcBusy] = useState(false)
  const [ncErr, setNcErr] = useState<string | null>(null)
  const [ncFolio, setNcFolio] = useState<number | null>(order.notaCreditoFolio ?? null)
  const [ncMotivo, setNcMotivo] = useState('')
  const [ncR, setNcR] = useState({ rut: '', name: '', giro: '', direccion: '', comuna: '', ciudad: '' })
  const anulada = !!order.notaCreditoDteId || ncFolio != null

  // Reembolso Transbank/Webpay: solo para pedidos web pagados con Webpay. La
  // elegibilidad la resuelve el servidor desde el OnlineOrder (externalId "oo-…").
  const [refundInfo, setRefundInfo] = useState<{ eligible: boolean; refunded: boolean; total: number; allowsPartial: boolean } | null>(null)
  const [refundAmount, setRefundAmount] = useState('')
  const [refundBusy, setRefundBusy] = useState(false)
  const [refundMsg, setRefundMsg] = useState<string | null>(null)
  // Confirmación de seguridad del reembolso: hay que escribir REEMBOLSO antes de ejecutar.
  const [confirmRefund, setConfirmRefund] = useState<null | { amount?: number }>(null)
  const [confirmWord, setConfirmWord] = useState('')
  useEffect(() => {
    if (!paid) { setRefundInfo(null); return }
    let alive = true
    fetch(`/api/pos/webpay-refund?restaurantId=${restaurantId}&posOrderId=${order.id}`, { cache: 'no-store' })
      .then(r => r.ok ? r.json() : null)
      .then(d => { if (alive && d && (d.eligible || d.refunded)) setRefundInfo({ eligible: !!d.eligible, refunded: !!d.refunded, total: d.total || 0, allowsPartial: d.allowsPartial !== false }) })
      .catch(() => {})
    return () => { alive = false }
  }, [order.id, restaurantId, paid])

  // Anular el pedido (sin boleta) antes de poder reembolsar. Para pedidos con boleta
  // la anulación va por la nota de crédito (sección aparte).
  const [canceledLocal, setCanceledLocal] = useState(false)
  const [cancelBusy, setCancelBusy] = useState(false)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [cancelReasonInput, setCancelReasonInput] = useState('')
  async function handleCancelOrder(reason?: string) {
    setCancelBusy(true)
    try {
      const r = await fetch('/api/panel/ecommerce/pos-orders', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ restaurantId, id: order.id, action: 'cancel', reason: (reason && reason.trim()) || 'Anulado en el POS' }) })
      if (!r.ok) { const d = await r.json().catch(() => ({})); window.alert(d.error || 'No se pudo anular el pedido'); return }
      setCanceledLocal(true)
      onRefresh?.()
    } catch { window.alert('Error de conexión al anular') }
    finally { setCancelBusy(false) }
  }

  // Cambiar la forma de pago de un pedido ya cobrado (corregir método mal seleccionado).
  const [methodOpen, setMethodOpen] = useState(false)
  const [methodBusy, setMethodBusy] = useState(false)
  const [methodLocal, setMethodLocal] = useState<string | null>(null)
  async function cambiarMetodo(m: string) {
    if (methodBusy) return
    setMethodBusy(true)
    try {
      const r = await fetch('/api/panel/ecommerce/pos-orders', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ restaurantId, id: order.id, action: 'changePaymentMethod', method: m }) })
      if (!r.ok) { const d = await r.json().catch(() => ({})); window.alert(d.error || 'No se pudo cambiar la forma de pago'); return }
      setMethodLocal(m)
      setMethodOpen(false)
      onRefresh?.()
    } catch { window.alert('Error de conexión') }
    finally { setMethodBusy(false) }
  }

  // Propina a mano (sobre todo la EFECTIVA, que no llega sola desde Toteat). Fija el
  // override durable tipManual; se le acredita al repartidor asignado en sus propinas.
  const [tipOpen, setTipOpen] = useState(false)
  const [tipBusy, setTipBusy] = useState(false)
  const [tipLocal, setTipLocal] = useState<number | null | undefined>(undefined) // undefined=sin cambios locales
  const [tipInput, setTipInput] = useState('')
  async function guardarPropina(clear = false) {
    if (tipBusy) return
    const val = clear ? null : Math.max(0, Math.round(Number(tipInput.replace(/\D/g, '')) || 0))
    setTipBusy(true)
    try {
      const r = await fetch('/api/panel/ecommerce/pos-orders', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ restaurantId, id: order.id, action: 'setTip', tip: val }) })
      if (!r.ok) { const d = await r.json().catch(() => ({})); window.alert(d.error || 'No se pudo guardar la propina'); return }
      setTipLocal(val)
      setTipOpen(false)
      onRefresh?.()
    } catch { window.alert('Error de conexión') }
    finally { setTipBusy(false) }
  }

  // «Corregir cobro» (igual al tablero): deshace el cobro de caja (NO anula ni devuelve plata)
  // y reabre la pantalla de cobro para rehacerlo bien (método, monto, descuento o propina). Solo
  // si el cobro se hizo en caja, con la caja ABIERTA y si ese cobro es de la caja abierta actual
  // (deshacer uno de una caja ya cerrada descuadraría ese cierre). La boleta ya emitida no se anula.
  const payLabel = (k: string) => PAY_METHODS.find(([mk]) => mk === k)?.[1] || k
  const pagoCaja = (() => {
    const rp = (order.rawPayload && typeof order.rawPayload === 'object' && !Array.isArray(order.rawPayload)) ? order.rawPayload as Record<string, any> : {}
    const pp = rp.posPayment
    if (!pp || typeof pp !== 'object') return null
    const parts: { method?: string; amount?: number }[] = Array.isArray(pp.parts) && pp.parts.length
      ? pp.parts : (pp.method && pp.method !== 'descuento' ? [{ method: pp.method, amount: order.paidAmount }] : [])
    const monto = parts.reduce((n, p) => n + (Number(p.amount) || 0), 0)
    const medio = parts.filter(p => (Number(p.amount) || 0) > 0).map(p => payLabel(String(p.method || ''))).join(' + ') || null
    return { medio, monto }
  })()
  const cashSessionId = (order as unknown as { cashSessionId?: string | null }).cashSessionId
  const puedeCorregir = !!onCorregirCobro && !!pagoCaja && !!chargesEnabled && !paymentFromToteat && !!cajaOpen
    && !canceled && (!cashSessionId || (!!cajaId && cashSessionId === cajaId))
  const [unpaying, setUnpaying] = useState(false)
  async function corregirCobro() {
    if (unpaying || !onCorregirCobro) return
    const boleta = order.boletaDteId
      ? `\n\nLa boleta${order.boletaFolio ? ` N° ${order.boletaFolio}` : ''} ya emitida no se anula. Si el monto cambia, haz una nota de crédito.`
      : ''
    if (!window.confirm(`¿Corregir el cobro de este pedido?\n\nSe deshace el cobro${pagoCaja?.medio ? ` (${pagoCaja.medio}${pagoCaja.monto > 0 ? `, ${clp(pagoCaja.monto)}` : ''})` : ''} y se abre la pantalla de cobro para cobrarlo bien. Si la cierras sin cobrar, el pedido queda «Por pagar».${boleta}`)) return
    setUnpaying(true)
    try {
      const r = await fetch('/api/panel/ecommerce/pos-orders', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ restaurantId, id: order.id, action: 'unpay' }) })
      const d = await r.json().catch(() => ({}))
      if (r.ok) {
        const u = (d && typeof d.order === 'object' && d.order) ? d.order as Record<string, any> : {}
        const fresh = {
          ...order, paidAmount: 0, tipAmount: 0, tipManual: null, changeAmount: 0, cashSessionId: null,
          totalAmount: typeof u.totalAmount === 'number' ? u.totalAmount : order.totalAmount,
          discountAmount: u.discountAmount !== undefined ? u.discountAmount : order.discountAmount,
          rawPayload: u.rawPayload !== undefined ? u.rawPayload : order.rawPayload,
        }
        setUnpaying(false)
        onRefresh?.()
        onCorregirCobro(fresh as unknown as PastOrder)
        onClose()
        return
      }
      window.alert(d.error || 'No se pudo corregir el cobro')
    } catch { window.alert('Error de conexión') }
    setUnpaying(false)
  }

  async function doRefund(amount?: number) {
    if (amount != null && (!(amount > 0) || amount > (refundInfo?.total ?? 0))) { setRefundMsg('⚠️ Monto inválido'); return }
    const label = amount == null ? 'el total' : clp(amount)
    if (!window.confirm(`¿Reembolsar ${label} al cliente vía Transbank? Esta acción devuelve el dinero y no se puede deshacer.`)) return
    setRefundBusy(true); setRefundMsg(null)
    try {
      const r = await fetch('/api/pos/webpay-refund', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ restaurantId, posOrderId: order.id, amount }) })
      const d = await r.json().catch(() => ({}))
      if (r.ok && d.ok) {
        setRefundMsg(`✓ Reembolso realizado (${d.full ? 'total' : 'parcial'})`)
        setRefundInfo(prev => prev ? { ...prev, eligible: false, refunded: true } : prev)
        setRefundAmount('')
        onRefresh?.()
      } else setRefundMsg(`⚠️ ${d.error || 'No se pudo reembolsar'}`)
    } catch { setRefundMsg('⚠️ Error de conexión') }
    finally { setRefundBusy(false) }
  }

  function abrirPdfBase64(b64: string, filename: string) {
    try {
      const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0))
      const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }))
      const a = document.createElement('a'); a.href = url; a.download = filename; a.target = '_blank'; a.rel = 'noopener'
      document.body.appendChild(a); a.click(); a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 30000)
    } catch { window.alert('No se pudo abrir el PDF de la nota de crédito') }
  }

  // La descarga abre una pestaña nueva al instante (no hay estado "obteniendo").
  const [descBusy] = useState<string | null>(null)
  // Abre el PDF del documento directamente desde el endpoint (application/pdf) en una
  // pestaña nueva. OJO: debe ser SÍNCRONO dentro del clic — iOS Safari bloquea el popup
  // si se abre tras un await, y NO abre blobs en pestañas nuevas (da "Load failed"), por
  // eso ya no se descarga base64 + blob sino la URL directa (el navegador la renderiza).
  function descargarDoc(kind: 'boleta' | 'factura' | 'nc') {
    window.open(`/api/pos/doc-pdf?posOrderId=${order.id}&kind=${kind}&dl=1`, '_blank', 'noopener')
  }

  const handleAnular = async () => {
    setNcBusy(true); setNcErr(null)
    try {
      const payload: Record<string, unknown> = { posOrderId: order.id, motivo: ncMotivo.trim() || 'Anulación de venta' }
      if (!esFactura) payload.receptor = ncR
      const res = await fetch('/api/pos/nota-credito', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
      const d = await res.json().catch(() => ({}))
      if (!res.ok || !d.ok) { setNcErr(d.error || 'No se pudo emitir la nota de crédito'); return }
      setNcFolio(d.folio ?? 0); setNcOpen(false)
      if (d.pdfBase64) abrirPdfBase64(d.pdfBase64, `nota-credito-${d.folio || order.id}.pdf`)
    } catch { setNcErr('Error de red al emitir la nota de crédito') }
    finally { setNcBusy(false) }
  }

  useEffect(() => {
    if (!order.customerPhone) return
    setCustomerCount(null)
    fetch(`/api/panel/ecommerce/pos-orders/customer?restaurantId=${restaurantId}&phone=${encodeURIComponent(order.customerPhone)}&countOnly=1`, { cache: 'no-store' })
      .then(r => r.ok ? r.json() : null)
      .then(d => { if (typeof d?.count === 'number') setCustomerCount(d.count) })
      .catch(() => {})
  }, [order.id, order.customerPhone, restaurantId])

  const handleMarkDelivered = async () => {
    if (!window.confirm('¿Marcar este pedido como entregado?')) return
    setMarkingDelivered(true)
    try {
      await fetch('/api/panel/ecommerce/pos-orders', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ restaurantId, id: order.id, opsStage: 'delivered' }),
      })
      onRefresh?.()
    } catch { }
    setMarkingDelivered(false)
  }

  const handleSaveCustomer = async () => {
    if (!editName.trim() && !editPhone.trim() && !editEmail.trim()) return
    setSavingCustomer(true)
    try {
      const r = await fetch('/api/panel/ecommerce/pos-orders', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ restaurantId, id: order.id, action: 'editCustomer', customerName: editName.trim(), customerPhone: editPhone.trim(), customerEmail: editEmail.trim() }),
      })
      if (r.ok) { setEditCustomer(false); onRefresh?.() }
    } catch { }
    setSavingCustomer(false)
  }

  const tagStyle: React.CSSProperties = {
    fontSize: 11, fontWeight: 700, letterSpacing: '.05em', textTransform: 'uppercase',
    borderRadius: 6, padding: '3px 9px', display: 'inline-flex', alignItems: 'center',
  }
  const typeLabel = isDelivery ? 'Delivery' : isDineIn ? 'Salón' : 'Retiro'
  const typeColors: Record<string, { bg: string; fg: string }> = {
    Delivery: { bg: '#f1f5f9', fg: '#475569' },
    Retiro:   { bg: '#f0fdf4', fg: '#4b7a5e' },
    Salón:    { bg: '#f5f3ff', fg: '#7c6fa0' },
  }
  const tc = typeColors[typeLabel]
  const src = sourceTag(order)
  const orderLabel = order.orderReference ?? (order.dailyNumber != null ? String(order.dailyNumber) : order.id.slice(-6))
  const elapsedMs = frozenElapsedMs(order)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden', position: 'relative', ...(showCustomerHistory && order.customerPhone ? { minHeight: 'min(78dvh, 640px)' } : {}) }}>
      {mobileClose && (
        <button
          onClick={onClose}
          aria-label="Cerrar"
          style={{
            position: 'absolute', top: 10, right: 12, zIndex: 20,
            background: 'var(--sunk)', border: 'none', cursor: 'pointer',
            padding: 7, borderRadius: 8,
            color: 'var(--ink-3)', lineHeight: 0,
          }}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>
        </button>
      )}
      {/* Historial del cliente dentro del mismo panel (con «Volver»), no un modal encima */}
      {showCustomerHistory && order.customerPhone && (
        <div style={{ position: 'absolute', inset: 0, zIndex: 25, background: 'var(--surface)', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          <CustomerOrdersContent
            restaurantId={restaurantId}
            customerName={order.customerName}
            customerPhone={order.customerPhone}
            onClose={() => setShowCustomerHistory(false)}
            onCloseAll={mobileClose || !backLabel ? onClose : undefined}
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
      <div style={{ padding: backLabel ? '10px 20px 10px' : '14px 20px 10px', borderBottom: '1px solid var(--line)', flexShrink: 0 }}>
        {backLabel && (
          <button
            onClick={onClose}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 5, background: 'none', border: 'none', cursor: 'pointer', color: 'var(--ink-3)', fontSize: 13, fontWeight: 600, fontFamily: 'var(--sans)', padding: '0 0 10px 0', lineHeight: 1 }}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M19 12H5M12 5l-7 7 7 7"/></svg>
            {backLabel}
          </button>
        )}
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
        <div style={{ minWidth: 0, flex: 1 }}>
          {/* Ref + branch + elapsed */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 3, flexWrap: 'wrap' }}>
            <span style={{ fontFamily: 'var(--mono)', fontWeight: 700, fontSize: 14, color: 'var(--ink-3)' }}>
              #{orderLabel}
            </span>
            {branchName && (
              <span style={{ fontFamily: 'var(--sans)', fontWeight: 500, fontSize: 12, color: 'var(--ink-4)' }}>{branchName}</span>
            )}
            {elapsedMs != null && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontFamily: 'var(--mono)', fontWeight: 700, fontSize: 12, color: 'var(--ink-3)' }}>
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
                {fmtElapsed(elapsedMs)}
              </span>
            )}
          </div>
          {/* Customer name + N pedidos */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <div style={{ fontWeight: 800, fontSize: 19, color: 'var(--ink)', lineHeight: 1.2 }}>
              {displayName(order.customerName || 'Cliente')}
            </div>
            {!soloLectura && <button
              onClick={() => { setEditName(order.customerName || ''); setEditPhone(order.customerPhone || ''); setEditCustomer(true) }}
              title="Editar cliente"
              style={{ display: 'inline-flex', alignItems: 'center', flexShrink: 0, background: 'none', border: 'none', cursor: 'pointer', padding: 4, color: 'var(--ink-3)', lineHeight: 0 }}
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
            </button>}
            {order.customerPhone && customerCount !== null && (
              <button
                onClick={() => setShowCustomerHistory(true)}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 4, flexShrink: 0,
                  fontFamily: 'var(--mono)', fontSize: 12, fontWeight: 700,
                  padding: '3px 9px', borderRadius: 20,
                  background: customerCount > 1 ? 'var(--amber-tint)' : 'var(--sunk)',
                  color: customerCount > 1 ? 'var(--amber-press)' : 'var(--ink-3)',
                  border: `1px solid ${customerCount > 1 ? 'var(--amber)' : 'var(--line)'}`,
                  cursor: 'pointer', transition: 'opacity .12s',
                }}
              >
                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>
                {customerCount} pedido{customerCount !== 1 ? 's' : ''}
              </button>
            )}
          </div>
          {/* Phone */}
          {order.customerPhone && (
            <div style={{ fontSize: 14, color: 'var(--ink-2)', marginTop: 3 }}>{order.customerPhone}</div>
          )}
        </div>
        {/* Status chip + close */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0, paddingTop: 2 }}>
          {canceled
            ? <span style={chip('#6b7280')}>Anulado</span>
            : !paid
              ? <span style={chip('#f59e0b')}>Sin cobro</span>
              : null}
          {!backLabel && !mobileClose && (
            <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 4, color: 'var(--ink-3)', lineHeight: 0 }}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 6L6 18M6 6l12 12"/></svg>
            </button>
          )}
        </div>
        </div>
      </div>

      {/* Body */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '14px 20px', display: 'flex', flexDirection: 'column', gap: 14 }}>

        {/* Tags + meta */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <span style={{ ...tagStyle, background: tc.bg, color: tc.fg }}>{typeLabel}</span>
            {paid && !canceled && (
              <span style={{ ...tagStyle, background: '#f0fdf4', color: '#16a34a', gap: 4 }}>
                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M20 6L9 17l-5-5"/></svg>
                Pagado
              </span>
            )}
            <span style={chip(src.color)}>{src.label}</span>
          </div>
          {isDelivery && order.addressLine && (
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 14, color: 'var(--ink-2)' }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ marginTop: 1, flexShrink: 0 }}><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
              {cleanAddr(order.addressLine)}
            </div>
          )}
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 13, color: 'var(--ink-3)' }}>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ flexShrink: 0 }}><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
            Realizado a las {fmtTimeAmPm(order.createdAt)}
          </div>
        </div>

        {/* Seguimiento del repartidor — cinta full-width. Uber Direct y PedidosYa
            muestran al repartidor + la FOTO DE ENTREGA (POD); el resto, Delifast. */}
        {isDelivery && (
          <div style={{ margin: '0 -20px', borderTop: '1px solid var(--line)', borderBottom: '1px solid var(--line)', background: 'var(--sunk)' }}>
            {isUberDirectCourier(order.courier)
              ? <UberDirectTracking order={order} ribbon />
              : order.pyaShippingId
              ? <PedidosYaTracking order={order} restaurantId={restaurantId} ribbon />
              : <DelifastTracking restaurantId={restaurantId} posOrderId={order.id} live={false} ribbon onCancelDetected={() => setDelifastCancelled(true)} />}
          </div>
        )}
        {/* Cuando Delifast cancela y el pedido no está entregado: marcar manualmente */}
        {!soloLectura && isDelivery && delifastCancelled && order.posStatus !== 'canceled' && !order.opsDeliveredAt && (
          <button
            disabled={markingDelivered}
            onClick={handleMarkDelivered}
            style={{
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, width: '100%',
              padding: '11px 14px', borderRadius: 10, border: 'none',
              background: '#dc2626', color: '#fff', cursor: markingDelivered ? 'default' : 'pointer',
              fontFamily: 'var(--sans)', fontSize: 14, fontWeight: 700, opacity: markingDelivered ? 0.6 : 1,
            }}
          >
            {markingDelivered ? '…' : 'Marcar como entregado'}
          </button>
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

        {/* Items */}
        {lines.length > 0 && (
          <div>
            <div style={{ fontFamily: 'var(--mono)', fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.08em', color: 'var(--ink-3)', marginBottom: 7 }}>Ítems</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              {lines.map((l, i) => (
                <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, fontSize: 15, color: 'var(--ink)' }}>
                  <span>
                    <span style={{ fontFamily: 'var(--mono)', fontWeight: 700, color: 'var(--amber-ink,var(--amber-press))', marginRight: 6 }}>{l.qty}×</span>
                    {l.name}
                  </span>
                  {l.price > 0 && <span style={{ fontFamily: 'var(--mono)', fontSize: 14, color: 'var(--ink-2)', flexShrink: 0 }}>{clp(l.price * l.qty)}</span>}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Totales */}
        <div style={{ borderTop: '1px dashed var(--line)', paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
          {order.deliveryFee > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, color: 'var(--ink-2)' }}>
              <span>Despacho</span>
              <span style={{ fontFamily: 'var(--mono)' }}>{clp(order.deliveryFee)}</span>
            </div>
          )}
          <CouponDiscountRow discountAmount={order.discountAmount} couponCode={order.couponCode} totalAmount={order.totalAmount} />
          {(() => {
            // Propina efectiva: la manual (override durable) manda sobre la de Toteat.
            const manualVal = tipLocal !== undefined ? tipLocal : (order.tipManual ?? null)
            const effTip = manualVal ?? (order.tipAmount ?? 0)
            const isManual = manualVal !== null
            const canEdit = isDelivery && !canceled && !soloLectura
            if (!canEdit && effTip <= 0) return null
            const driver = (order.assignedTo || '').trim()
            return (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 14, color: 'var(--ink-2)' }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>Propina{isManual && <span style={{ ...chip('#6b7280'), fontSize: 10 }}>manual</span>}</span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
                    <span style={{ fontFamily: 'var(--mono)' }}>{clp(effTip)}</span>
                    {canEdit && !tipOpen && (
                      <button onClick={() => { setTipInput(effTip ? String(effTip) : ''); setTipOpen(true) }} style={{ padding: 0, border: 'none', background: 'none', color: '#B45309', fontSize: 12.5, fontWeight: 700, cursor: 'pointer', textDecoration: 'underline', textUnderlineOffset: 2, fontFamily: 'var(--sans)' }}>{effTip > 0 ? 'Editar' : 'Agregar'}</button>
                    )}
                  </span>
                </div>
                {canEdit && tipOpen && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', background: 'var(--sunk)', padding: '9px 10px', borderRadius: 9 }}>
                    <span style={{ fontSize: 12, color: 'var(--ink-3)', fontWeight: 600, width: '100%' }}>Propina del repartidor{driver ? <> · <b style={{ color: 'var(--ink-2)' }}>{toName(driver)}</b></> : ''}</span>
                    <span style={{ fontFamily: 'var(--mono)', color: 'var(--ink-2)', fontSize: 14 }}>$</span>
                    <input autoFocus inputMode="numeric" value={tipInput ? Number(tipInput.replace(/\D/g, '')).toLocaleString('es-CL') : ''} onChange={e => setTipInput(e.target.value.replace(/\D/g, ''))} placeholder="0" style={{ ...ncInp, width: 120 }} />
                    <button disabled={tipBusy} onClick={() => guardarPropina(false)} style={{ padding: '8px 14px', borderRadius: 8, border: 'none', background: 'var(--amber)', color: '#1C1917', fontSize: 13, fontWeight: 800, cursor: tipBusy ? 'default' : 'pointer', fontFamily: 'var(--sans)', opacity: tipBusy ? 0.6 : 1 }}>Guardar</button>
                    {isManual && <button disabled={tipBusy} onClick={() => guardarPropina(true)} style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid var(--line)', background: 'var(--surface)', color: 'var(--ink-2)', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'var(--sans)' }}>Quitar</button>}
                    <button disabled={tipBusy} onClick={() => setTipOpen(false)} style={{ padding: '8px 10px', borderRadius: 8, border: 'none', background: 'none', color: 'var(--ink-3)', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'var(--sans)' }}>Cancelar</button>
                    <span style={{ fontSize: 11, color: 'var(--ink-3)', width: '100%', lineHeight: 1.4 }}>Útil para la propina en <b>efectivo</b>, que no llega sola desde Toteat.{driver ? '' : ' Asigna un repartidor al pedido para que se le acredite.'}</span>
                  </div>
                )}
              </div>
            )
          })()}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 18, fontWeight: 800, color: canceled ? 'var(--ink-3)' : 'var(--ink)', textDecoration: canceled ? 'line-through' : 'none' }}>
            <span>Total</span>
            <span style={{ fontFamily: 'var(--mono)' }}>{clp(order.totalAmount)}</span>
          </div>
          {(payMethod || canceled) && (
            <div style={{ paddingTop: 4, borderTop: '1px solid var(--line)' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: 13, color: 'var(--ink-3)', fontWeight: 600 }}>
                  {(() => { const pm = methodLocal ?? payMethod; return pm ? pm.charAt(0).toUpperCase() + pm.slice(1) : 'Pago' })()}
                </span>
                {canceled ? (
                  <span style={{ ...chip('#6b7280'), fontSize: 11 }}>{cancelReason ? `Anulado · ${cancelReason}` : 'Anulado'}</span>
                ) : paid ? (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontFamily: 'var(--mono)', fontSize: 13, fontWeight: 800, color: 'var(--jade)', background: 'var(--jade-tint)', padding: '4px 10px', borderRadius: 8 }}>
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><polyline points="20 6 9 17 4 12"/></svg>
                    {clp(order.paidAmount)}
                  </span>
                ) : null}
              </div>
              {canceled && cancelBy && (
                <div style={{ marginTop: 4, fontSize: 11.5, color: 'var(--ink-3)' }}>Anulado por <b style={{ fontWeight: 700, color: 'var(--ink-2)' }}>{cancelBy}</b></div>
              )}
              {/* Corregir la forma de pago de un pedido ya cobrado (ej. se marcó débito y fue efectivo). */}
              {paid && payMethod && !canceled && !soloLectura && (
                <div style={{ marginTop: 8 }}>
                  {methodOpen ? (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                      <span style={{ fontSize: 12, color: 'var(--ink-3)', fontWeight: 600, width: '100%' }}>Cambiar a:</span>
                      {PAY_METHODS.filter(([k]) => k !== (methodLocal ?? payMethod)).map(([k, l]) => (
                        <button key={k} disabled={methodBusy} onClick={() => cambiarMetodo(k)} style={{ padding: '7px 12px', borderRadius: 8, border: '1px solid var(--line)', background: 'var(--surface)', color: 'var(--ink)', fontSize: 13, fontWeight: 700, cursor: methodBusy ? 'default' : 'pointer', fontFamily: 'var(--sans)', opacity: methodBusy ? 0.6 : 1 }}>{l}</button>
                      ))}
                      <button disabled={methodBusy} onClick={() => setMethodOpen(false)} style={{ padding: '7px 10px', borderRadius: 8, border: 'none', background: 'none', color: 'var(--ink-3)', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'var(--sans)' }}>Cancelar</button>
                    </div>
                  ) : (
                    <button onClick={() => setMethodOpen(true)} style={{ padding: 0, border: 'none', background: 'none', color: '#B45309', fontSize: 12.5, fontWeight: 700, cursor: 'pointer', textDecoration: 'underline', textUnderlineOffset: 2, fontFamily: 'var(--sans)' }}>Cambiar forma de pago</button>
                  )}
                </div>
              )}
              {/* Corregir cobro: deshace el cobro y reabre la pantalla de cobro (igual al tablero).
                  Para arreglar un cobro mal hecho (método, monto, descuento o propina). */}
              {puedeCorregir && (
                <div style={{ marginTop: 8 }}>
                  <button onClick={corregirCobro} disabled={unpaying} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 12px', borderRadius: 8, border: '1px solid var(--line)', background: 'var(--surface)', color: 'var(--ink)', fontSize: 13, fontWeight: 700, cursor: unpaying ? 'default' : 'pointer', fontFamily: 'var(--sans)', opacity: unpaying ? 0.6 : 1 }}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 2v6h6"/><path d="M3 13a9 9 0 1 0 3-7.7L3 8"/></svg>
                    {unpaying ? 'Deshaciendo…' : 'Corregir cobro'}
                  </button>
                  <div style={{ marginTop: 4, fontSize: 11, color: 'var(--ink-3)', lineHeight: 1.4 }}>Deshace el cobro y abre la pantalla de cobro para rehacerlo (método, monto o propina). No anula el pedido ni devuelve plata.</div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Documento: factura (33) → descargar PDF; boleta (39) → imprimir/descargar;
            sin documento tributario → imprimir el ticket (comanda) normal. */}
        {!canceled && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {esFactura ? (
              <button
                disabled={descBusy === 'factura'}
                onClick={() => descargarDoc('factura')}
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, width: '100%', padding: '11px 14px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--surface)', color: 'var(--ink)', cursor: descBusy ? 'default' : 'pointer', fontFamily: 'var(--sans)', fontSize: 14, fontWeight: 700, opacity: descBusy === 'factura' ? 0.6 : 1 }}
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                {descBusy === 'factura' ? 'Obteniendo…' : 'Descargar factura'}
              </button>
            ) : hasBoleta ? (
              <>
                {!soloLectura && <button
                  disabled={printingBoleta}
                  onClick={handlePrintBoleta}
                  style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, width: '100%',
                    padding: '11px 14px', borderRadius: 10, border: '1px solid var(--line)',
                    background: 'var(--surface)', color: 'var(--ink)', cursor: printingBoleta ? 'default' : 'pointer',
                    fontFamily: 'var(--sans)', fontSize: 14, fontWeight: 700, opacity: printingBoleta ? 0.6 : 1,
                  }}
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>
                  {printingBoleta ? 'Imprimiendo…' : 'Imprimir boleta'}
                </button>}
                {(order.boletaFolio != null || order.boletaDteId) && (
                  <button
                    disabled={descBusy === 'boleta'}
                    onClick={() => descargarDoc('boleta')}
                    style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, width: '100%', padding: '11px 14px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--surface)', color: 'var(--ink)', cursor: descBusy === 'boleta' ? 'default' : 'pointer', fontFamily: 'var(--sans)', fontSize: 14, fontWeight: 700, opacity: descBusy === 'boleta' ? 0.6 : 1 }}
                  >
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                    {descBusy === 'boleta' ? 'Obteniendo…' : 'Descargar boleta'}
                  </button>
                )}
              </>
            ) : soloLectura ? null : (
              <button
                disabled={printingTicket}
                onClick={handlePrintTicket}
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, width: '100%', padding: '11px 14px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--surface)', color: 'var(--ink)', cursor: printingTicket ? 'default' : 'pointer', fontFamily: 'var(--sans)', fontSize: 14, fontWeight: 700, opacity: printingTicket ? 0.6 : 1 }}
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>
                {printingTicket ? 'Imprimiendo…' : 'Imprimir ticket'}
              </button>
            )}
            {boletaMsg && (
              <span style={{ fontSize: 12, fontWeight: 600, textAlign: 'center', color: boletaMsg.startsWith('✓') ? 'var(--jade)' : 'var(--ink-3)' }}>{boletaMsg}</span>
            )}
          </div>
        )}

        {/* Anular pedido (genérico): efectivo/delivery/sin boleta y sin reembolso Webpay.
            Los pagados con boleta se anulan por la NC de abajo; los Webpay elegibles por el
            bloque de reembolso. Al anular: posStatus='canceled' → desaparece del repartidor y
            deja de contar en asistenciarestaurante.cl/propinas. */}
        {!soloLectura && !canceled && !canceledLocal && !anulada && !hasBoleta && !(refundInfo && (refundInfo.eligible || refundInfo.refunded)) && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '12px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--surface)' }}>
            {!cancelOpen ? (
              <>
                <button onClick={() => setCancelOpen(true)} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, width: '100%', padding: '11px 14px', borderRadius: 10, border: '1px solid rgba(239,68,68,0.4)', background: 'transparent', color: '#ef4444', cursor: 'pointer', fontFamily: 'var(--sans)', fontSize: 14, fontWeight: 700 }}>
                  Anular pedido
                </button>
                <span style={{ fontSize: 11, color: 'var(--ink-3)', lineHeight: 1.4, textAlign: 'center' }}>
                  Se marca como anulado{isDelivery ? ' y deja de contar para el repartidor y sus propinas' : ''}.
                </span>
              </>
            ) : (
              <>
                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--ink-2)' }}>Motivo de la anulación</span>
                <textarea
                  value={cancelReasonInput}
                  onChange={e => setCancelReasonInput(e.target.value)}
                  placeholder="Ej: cliente canceló, pedido duplicado, error de toma…"
                  rows={2}
                  autoFocus
                  style={{ ...ncInp, resize: 'vertical', minHeight: 54, fontFamily: 'var(--sans)' }}
                />
                <div style={{ display: 'flex', gap: 8 }}>
                  <button onClick={() => { setCancelOpen(false); setCancelReasonInput('') }} disabled={cancelBusy} style={{ flex: 1, padding: '10px', borderRadius: 10, border: '1px solid var(--line)', background: 'transparent', color: 'var(--ink-2)', cursor: 'pointer', fontWeight: 700, fontSize: 13 }}>Cancelar</button>
                  <button onClick={() => handleCancelOrder(cancelReasonInput)} disabled={cancelBusy} style={{ flex: 2, padding: '10px', borderRadius: 10, border: 'none', background: '#ef4444', color: 'white', cursor: cancelBusy ? 'default' : 'pointer', fontWeight: 800, fontSize: 13, opacity: cancelBusy ? 0.6 : 1 }}>
                    {cancelBusy ? 'Anulando…' : 'Confirmar anulación'}
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {/* Anular con nota de crédito (solo pagados con boleta/factura emitida) */}
        {paid && !canceled && (order.boletaFolio != null || order.boletaDteId) && (!soloLectura || anulada) && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '12px', borderRadius: 10, border: `1px solid ${anulada ? 'rgba(239,68,68,0.35)' : 'var(--line)'}`, background: anulada ? 'rgba(239,68,68,0.06)' : 'var(--surface)' }}>
            {anulada ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'center' }}>
                <span style={{ fontSize: 13, fontWeight: 700, color: '#ef4444', textAlign: 'center' }}>
                  ⛔ Anulada · Nota de crédito{ncFolio ? ` N° ${ncFolio}` : ''}
                </span>
                <button onClick={() => descargarDoc('nc')} disabled={descBusy === 'nc'} style={{ padding: '7px 14px', borderRadius: 8, border: '1px solid var(--line)', background: 'var(--surface)', color: 'var(--ink)', cursor: 'pointer', fontWeight: 700, fontSize: 13, opacity: descBusy === 'nc' ? 0.6 : 1 }}>
                  {descBusy === 'nc' ? 'Obteniendo…' : 'Descargar nota de crédito'}
                </button>
              </div>
            ) : !ncOpen ? (
              <button
                onClick={() => setNcOpen(true)}
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, width: '100%', padding: '11px 14px', borderRadius: 10, border: '1px solid rgba(239,68,68,0.4)', background: 'transparent', color: '#ef4444', cursor: 'pointer', fontFamily: 'var(--sans)', fontSize: 14, fontWeight: 700 }}
              >
                Anular ({esFactura ? 'nota de crédito de la factura' : 'nota de crédito'})
              </button>
            ) : (
              <>
                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--ink-2)' }}>
                  {esFactura ? 'Se anulará la factura con una nota de crédito.' : 'Anular boleta: el SII exige el RUT real del cliente (no consumidor final).'}
                </span>
                {!esFactura && (
                  <div style={{ display: 'grid', gap: 6 }}>
                    <input value={ncR.rut} onChange={e => setNcR({ ...ncR, rut: e.target.value })} placeholder="RUT del cliente (ej. 76.543.210-K)" style={ncInp} />
                    <input value={ncR.name} onChange={e => setNcR({ ...ncR, name: e.target.value })} placeholder="Razón social / Nombre" style={ncInp} />
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                      <input value={ncR.giro} onChange={e => setNcR({ ...ncR, giro: e.target.value })} placeholder="Giro" style={ncInp} />
                      <input value={ncR.comuna} onChange={e => setNcR({ ...ncR, comuna: e.target.value })} placeholder="Comuna" style={ncInp} />
                    </div>
                    <input value={ncR.direccion} onChange={e => setNcR({ ...ncR, direccion: e.target.value })} placeholder="Dirección" style={ncInp} />
                  </div>
                )}
                <input value={ncMotivo} onChange={e => setNcMotivo(e.target.value)} placeholder="Motivo (opcional)" style={ncInp} />
                {ncErr && <span style={{ fontSize: 12, fontWeight: 600, color: '#ef4444' }}>{ncErr}</span>}
                <div style={{ display: 'flex', gap: 8 }}>
                  <button onClick={() => { setNcOpen(false); setNcErr(null) }} disabled={ncBusy} style={{ flex: 1, padding: '10px', borderRadius: 10, border: '1px solid var(--line)', background: 'transparent', color: 'var(--ink-2)', cursor: 'pointer', fontWeight: 700, fontSize: 13 }}>Cancelar</button>
                  <button onClick={handleAnular} disabled={ncBusy} style={{ flex: 2, padding: '10px', borderRadius: 10, border: 'none', background: '#ef4444', color: 'white', cursor: ncBusy ? 'default' : 'pointer', fontWeight: 800, fontSize: 13, opacity: ncBusy ? 0.6 : 1 }}>
                    {ncBusy ? 'Emitiendo NC…' : 'Emitir nota de crédito'}
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {/* Reembolso Transbank/Webpay — DETRÁS de anular (2 confirmaciones: 1ª anular,
            2ª reembolsar). Con boleta se anula por la NC de arriba; sin boleta, con el
            botón "Anular pedido" de aquí. El reembolso aparece solo una vez anulado. */}
        {(() => {
          if (!refundInfo || (!refundInfo.eligible && !refundInfo.refunded)) return null
          if (soloLectura && !refundInfo.refunded) return null
          const anulado = anulada || canceled || canceledLocal
          // Pedido con boleta aún no anulado: se anula por la NC → acá no mostramos nada todavía.
          if (!refundInfo.refunded && !anulado && hasBoleta) return null
          return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '12px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--surface)' }}>
              {refundInfo.refunded ? (
                <span style={{ fontSize: 13, fontWeight: 700, color: '#8b5cf6', textAlign: 'center' }}>
                  ↩︎ Dinero reembolsado vía Transbank
                </span>
              ) : !anulado ? (
                // Aún no anulado y SIN boleta → botón de anular (confirmación 1).
                <button onClick={() => { const m = window.prompt('Motivo de la anulación (opcional):', ''); if (m === null) return; handleCancelOrder(m) }} disabled={cancelBusy} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, width: '100%', padding: '11px 14px', borderRadius: 10, border: '1px solid rgba(239,68,68,0.4)', background: 'transparent', color: '#ef4444', cursor: cancelBusy ? 'default' : 'pointer', fontFamily: 'var(--sans)', fontSize: 14, fontWeight: 700, opacity: cancelBusy ? 0.6 : 1 }}>
                  {cancelBusy ? 'Anulando…' : 'Anular pedido'}
                </button>
              ) : (
                // Ya anulado → ofrecer el reembolso (cada botón confirma = confirmación 2).
                <>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: 'var(--ink-2)', flexShrink: 0 }}><path d="M3 7v6h6"/><path d="M3 13a9 9 0 1 0 3-7.7L3 8"/></svg>
                    <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--ink)' }}>Devolución de dinero (Webpay)</span>
                  </div>
                  <span style={{ fontSize: 12, color: 'var(--ink-3)', lineHeight: 1.4 }}>
                    Pedido anulado. Se pagó con Webpay ({clp(refundInfo.total)}). ¿Reembolsar el dinero al cliente por Transbank?
                  </span>
                  <button onClick={() => { setConfirmWord(''); setConfirmRefund({}) }} disabled={refundBusy} style={{ width: '100%', padding: '11px 14px', borderRadius: 10, border: 'none', background: '#8b5cf6', color: 'white', cursor: refundBusy ? 'default' : 'pointer', fontFamily: 'var(--sans)', fontSize: 14, fontWeight: 800, opacity: refundBusy ? 0.6 : 1 }}>
                    {refundBusy ? 'Reembolsando…' : `Reembolso total (${clp(refundInfo.total)})`}
                  </button>
                  {refundInfo.allowsPartial ? (
                    <div style={{ display: 'flex', gap: 6 }}>
                      <input value={refundAmount} onChange={e => setRefundAmount(e.target.value.replace(/[^\d]/g, ''))} inputMode="numeric" placeholder="Monto parcial" style={{ ...ncInp, flex: 1 }} />
                      <button onClick={() => { const a = Math.round(Number(refundAmount) || 0); if (!(a > 0) || a > refundInfo.total) { setRefundMsg('⚠️ Monto inválido'); return } setConfirmWord(''); setConfirmRefund({ amount: a }) }} disabled={refundBusy || !refundAmount} style={{ flexShrink: 0, padding: '8px 14px', borderRadius: 8, border: '1px solid var(--line)', background: 'var(--surface)', color: 'var(--ink)', cursor: (refundBusy || !refundAmount) ? 'default' : 'pointer', fontWeight: 700, fontSize: 13, opacity: (refundBusy || !refundAmount) ? 0.5 : 1 }}>Parcial</button>
                    </div>
                  ) : (
                    <span style={{ fontSize: 11, color: 'var(--ink-3)', lineHeight: 1.4 }}>Pago con débito/prepago: Transbank solo permite devolución total.</span>
                  )}
                </>
              )}
              {refundMsg && (
                <span style={{ fontSize: 12, fontWeight: 600, textAlign: 'center', color: refundMsg.startsWith('✓') ? 'var(--jade)' : '#ef4444' }}>{refundMsg}</span>
              )}
              {confirmRefund && (() => {
                const amt = confirmRefund.amount ?? refundInfo.total
                const ok = confirmWord.trim().toUpperCase() === 'REEMBOLSO'
                return (
                  <div onClick={() => { if (!refundBusy) setConfirmRefund(null) }} style={{ position: 'fixed', inset: 0, zIndex: 1100, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
                    <div onClick={e => e.stopPropagation()} style={{ width: '100%', maxWidth: 400, background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 16, padding: 22, boxShadow: '0 24px 60px rgba(0,0,0,0.28)' }}>
                      <h3 style={{ fontSize: 16, fontWeight: 800, color: 'var(--ink)', margin: '0 0 8px' }}>Confirmar devolución {confirmRefund.amount != null && confirmRefund.amount < refundInfo.total ? 'parcial' : 'total'}</h3>
                      <p style={{ fontSize: 13, color: 'var(--ink-2)', lineHeight: 1.5, margin: '0 0 14px' }}>
                        Se devolverán <b style={{ color: 'var(--ink)' }}>{clp(amt)}</b> al cliente por Transbank (Webpay). Esta acción es <b>inmediata e irreversible</b>.
                      </p>
                      <label style={{ display: 'block', fontSize: 12, color: 'var(--ink-3)', fontWeight: 600, marginBottom: 6 }}>Para confirmar, escribe <b style={{ color: 'var(--ink)' }}>REEMBOLSO</b>:</label>
                      <input autoFocus value={confirmWord} onChange={e => setConfirmWord(e.target.value)} placeholder="REEMBOLSO" style={{ ...ncInp, width: '100%', marginBottom: 14, textTransform: 'uppercase' }} />
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button onClick={() => setConfirmRefund(null)} disabled={refundBusy} style={{ flex: 1, padding: '10px', borderRadius: 10, border: '1px solid var(--line)', background: 'transparent', color: 'var(--ink-2)', cursor: 'pointer', fontWeight: 700, fontSize: 13 }}>Cancelar</button>
                        <button onClick={() => { const a = confirmRefund.amount; setConfirmRefund(null); doRefund(a) }} disabled={!ok || refundBusy} style={{ flex: 2, padding: '10px', borderRadius: 10, border: 'none', background: ok ? '#8b5cf6' : 'var(--line)', color: ok ? 'white' : 'var(--ink-3)', cursor: ok && !refundBusy ? 'pointer' : 'not-allowed', fontWeight: 800, fontSize: 13 }}>
                          {refundBusy ? 'Reembolsando…' : `Reembolsar ${clp(amt)}`}
                        </button>
                      </div>
                    </div>
                  </div>
                )
              })()}
            </div>
          )
        })()}

        {/* Tiempos (delivery report stats) */}
        {(order.prepMin != null || order.transitMin != null || order.totalMin != null) && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
            {[
              { label: 'Preparación', value: order.prepMin != null ? minLabel(order.prepMin) : '—', color: BLUE },
              { label: 'Tránsito',    value: order.transitMin != null ? minLabel(order.transitMin) : '—', color: PURPLE },
              { label: 'Total',       value: order.totalMin != null ? minLabel(order.totalMin) : '—', color: order.totalMin != null ? (order.totalMin <= 30 ? GREEN : order.totalMin <= 45 ? BLUE : order.totalMin <= 60 ? '#f59e0b' : '#ef4444') : 'var(--ink-3)' },
            ].map(s => (
              <div key={s.label} style={{ background: 'var(--sunk)', borderRadius: 10, padding: '10px 12px', borderLeft: `3px solid ${s.color}` }}>
                <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '.05em', marginBottom: 3 }}>{s.label}</div>
                <div style={{ fontFamily: 'var(--mono)', fontSize: 15, fontWeight: 800, color: 'var(--ink)' }}>{s.value}</div>
              </div>
            ))}
          </div>
        )}

        {/* Historial / Timeline */}
        <div>
          <div style={{ fontFamily: 'var(--mono)', fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.08em', color: 'var(--ink-3)', marginBottom: 10 }}>Historial</div>
          <PastOrderTimeline order={order} />
        </div>

        {/* Encuesta */}
        {(order.surveySentAt || order.surveyEmailOpenedAt || order.surveyAnsweredAt) && (
          <div style={{ borderTop: '1px solid var(--line)', paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ fontFamily: 'var(--mono)', fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.08em', color: 'var(--ink-3)', marginBottom: 2 }}>Encuesta</div>
            {([
              { label: 'Email enviado', value: order.surveySentAt ? fmtDateShort(order.surveySentAt) : null, yes: !!order.surveySentAt },
              { label: 'Email abierto', value: order.surveyEmailOpenedAt ? fmtDateShort(order.surveyEmailOpenedAt) : null, yes: !!order.surveyEmailOpenedAt },
              { label: 'Respondió',     value: order.surveyAnsweredAt ? fmtDateShort(order.surveyAnsweredAt) : null, yes: !!order.surveyAnsweredAt },
            ] as { label: string; value: string | null; yes: boolean }[]).map(row => (
              <div key={row.label} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 13 }}>
                <span style={{ color: 'var(--ink-3)', fontWeight: 600 }}>{row.label}</span>
                <span style={{ fontFamily: 'var(--mono)', fontWeight: 700, color: row.yes ? '#16a34a' : 'var(--ink-4)' }}>
                  {row.yes ? (row.value ?? 'Sí') : '—'}
                </span>
              </div>
            ))}
          </div>
        )}

      </div>
    </div>
  )
}
