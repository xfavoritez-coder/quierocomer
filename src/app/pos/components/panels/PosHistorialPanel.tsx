'use client'

import { useEffect, useState, useRef, useMemo, useCallback } from 'react'
import { useIsDesktop } from '../../lib/useIsDesktop'
import { fmtElapsed } from '../OrderClock'
import { deliveryPlatformLabel } from '@/lib/pos'
import { paymentSummaryFromRaw, paymentMethodLabel } from '@/lib/ecommerce/config'
import PastOrderDetail from '../PastOrderDetail'
import type { PastOrder } from '../PastOrderDetail'

const F = 'var(--sans)'

function addDaysYmd(ymd: string, n: number): string {
  const d = new Date(`${ymd}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
function startOfWeekYmd(ymd: string): string {
  const d = new Date(`${ymd}T12:00:00Z`); const dow = d.getUTCDay(); d.setUTCDate(d.getUTCDate() - ((dow + 6) % 7)); return d.toISOString().slice(0, 10)
}
function startOfMonthYmd(ymd: string): string { return `${ymd.slice(0, 7)}-01` }

const DATE_PRESETS = (today: string) => {
  const ayer = addDaysYmd(today, -1)
  const semStart = startOfWeekYmd(today)
  const semPasadaFin = addDaysYmd(semStart, -1)
  const semPasadaIni = startOfWeekYmd(semPasadaFin)
  const mesIni = startOfMonthYmd(today)
  return [
    { id: 'hoy',       label: 'Hoy',         from: today,        to: today },
    { id: 'ayer',      label: 'Ayer',         from: ayer,         to: ayer },
    { id: 'semana',    label: 'Esta semana',  from: semStart,     to: today },
    { id: 'sem_past',  label: 'Sem. pasada',  from: semPasadaIni, to: semPasadaFin },
    { id: 'mes',       label: 'Este mes',     from: mesIni,       to: today },
  ]
}

function DateRangePicker({ fromDate, toDate, today, onFromChange, onToChange, onRange, children }: {
  fromDate: string; toDate: string; today: string
  onFromChange: (v: string) => void; onToChange: (v: string) => void
  onRange: (from: string, to: string) => void
  children?: React.ReactNode
}) {
  const [dropOpen, setDropOpen] = useState(false)
  const dropRef = useRef<HTMLDivElement>(null)
  const presets = DATE_PRESETS(today)
  const activePreset = presets.find(p => p.from === fromDate && p.to === toDate) ?? null

  useEffect(() => {
    if (!dropOpen) return
    function handleClick(e: MouseEvent) {
      if (dropRef.current && !dropRef.current.contains(e.target as Node)) setDropOpen(false)
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [dropOpen])

  // Sin el año cuando es el año en curso: así la fila de filtros cabe en una sola línea.
  const fmtDate = (ymd: string) =>
    new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'short', ...(ymd.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' as const }), timeZone: 'America/Santiago' })
      .format(new Date(ymd + 'T12:00:00Z')).replace('.', '')

  return (
    <div className="pos-hist-fil" style={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 14, padding: '8px 10px', marginBottom: 18, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
      {/* Computador: todo en una sola línea (fechas compactas, filtros con nombre corto). */}
      <style>{`@media (min-width: 1024px){.pos-hist-fil{flex-wrap:nowrap!important;gap:6px!important}.pos-hist-fil>.pos-hist-fechas{flex:0 1 auto!important}.pos-hist-fil .pos-fil-ico,.pos-hist-fil .pos-date-box>svg{display:none}}`}</style>
      <div className="pos-hist-fechas" style={{ flex: '1 1 240px', minWidth: 0, display: 'flex', alignItems: 'center', gap: 6 }}>
        <div className="pos-date-box" style={{ position: 'relative', flex: '1 1 0' }}>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="var(--ink-3)" strokeWidth="2" style={{ flexShrink: 0 }}><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
          <span style={{ fontFamily: F, fontSize: '0.82rem', color: 'var(--ink)', whiteSpace: 'nowrap' }}>{fmtDate(fromDate)}</span>
          <input type="date" value={fromDate} max={toDate} onChange={e => onFromChange(e.target.value || today)} style={{ position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer', width: '100%', height: '100%' }} tabIndex={-1} />
        </div>
        <span style={{ fontFamily: F, fontSize: '0.75rem', color: 'var(--ink-4)', flexShrink: 0 }}>→</span>
        <div className="pos-date-box" style={{ position: 'relative', flex: '1 1 0' }}>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="var(--ink-3)" strokeWidth="2" style={{ flexShrink: 0 }}><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
          <span style={{ fontFamily: F, fontSize: '0.82rem', color: 'var(--ink)', whiteSpace: 'nowrap' }}>{fmtDate(toDate)}</span>
          <input type="date" value={toDate} min={fromDate} onChange={e => onToChange(e.target.value || today)} style={{ position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer', width: '100%', height: '100%' }} />
        </div>
      </div>
      <div ref={dropRef} className="pos-date-preset" style={{ position: 'relative' }}>
        <button
          onClick={() => setDropOpen(o => !o)}
          style={{
            display: 'flex', alignItems: 'center', gap: 6,
            fontFamily: F, fontSize: '0.82rem', fontWeight: 600,
            color: 'var(--ink-2)',
            background: 'rgba(222,124,0,.06)',
            border: '1px solid rgba(222,124,0,.22)',
            borderRadius: 20, padding: '5px 10px 5px 8px', cursor: 'pointer',
          }}
        >
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
          {activePreset?.label ?? 'Rango'}
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><polyline points="6 9 12 15 18 9"/></svg>
        </button>
        {dropOpen && (
          <div style={{
            position: 'absolute', top: 'calc(100% + 6px)', left: 0, zIndex: 50,
            background: 'var(--surface)', border: '1px solid var(--line)',
            borderRadius: 12, boxShadow: '0 4px 16px rgba(0,0,0,.10)',
            minWidth: 148, padding: '4px 0', overflow: 'hidden',
          }}>
            {presets.map(p => {
              const active = activePreset?.id === p.id
              return (
                <button key={p.id} onClick={() => { onRange(p.from, p.to); setDropOpen(false) }} style={{
                  display: 'block', width: '100%', textAlign: 'left',
                  fontFamily: F, fontSize: '0.82rem', fontWeight: active ? 700 : 400,
                  color: 'var(--ink)',
                  background: active ? 'var(--sunk)' : 'transparent',
                  border: 'none', padding: '8px 14px', cursor: 'pointer',
                }}>{p.label}</button>
              )
            })}
          </div>
        )}
      </div>
      {children}
    </div>
  )
}

// «Todo tipo» → «Tipo»: el botón sin filtro muestra solo el nombre del filtro (cabe en una línea);
// dentro del menú la primera opción sigue diciendo «Todo tipo».
const corto = (s: string) => { const x = s.replace(/^Tod[oa]s?\s+/i, ''); return x.charAt(0).toUpperCase() + x.slice(1) }

// Dropdown-píldora reutilizable para los filtros (tipo de venta / método de pago).
// Mismo lenguaje visual que el selector de rango: pastilla + menú flotante.
function FilterPill({ icon, value, options, onChange, allLabel }: {
  icon: React.ReactNode
  value: string
  options: { id: string; label: string }[]
  onChange: (id: string) => void
  allLabel: string
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    function handle(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', handle)
    return () => document.removeEventListener('mousedown', handle)
  }, [open])

  const active = value !== 'all'
  const current = options.find(o => o.id === value)
  const menu = [{ id: 'all', label: allLabel }, ...options]

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button
        onClick={() => setOpen(o => !o)}
        style={{
          display: 'flex', alignItems: 'center', gap: 6,
          fontFamily: F, fontSize: '0.82rem', fontWeight: 600,
          color: active ? 'var(--amber)' : 'var(--ink-2)',
          background: active ? 'rgba(222,124,0,.10)' : 'var(--surface)',
          border: `1px solid ${active ? 'rgba(222,124,0,.38)' : 'var(--line)'}`,
          borderRadius: 20, padding: '6px 10px', cursor: 'pointer', whiteSpace: 'nowrap',
        }}
      >
        <span className="pos-fil-ico" style={{ lineHeight: 0 }}>{icon}</span>
        {active ? (current?.label ?? allLabel) : corto(allLabel)}
        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><polyline points="6 9 12 15 18 9"/></svg>
      </button>
      {open && (
        <div style={{
          position: 'absolute', top: 'calc(100% + 6px)', left: 0, zIndex: 50,
          background: 'var(--surface)', border: '1px solid var(--line)',
          borderRadius: 12, boxShadow: '0 4px 16px rgba(0,0,0,.10)',
          minWidth: 160, padding: '4px 0', overflow: 'hidden auto', maxHeight: 320,
        }}>
          {menu.map(o => {
            const act = o.id === value
            return (
              <button key={o.id} onClick={() => { onChange(o.id); setOpen(false) }} style={{
                display: 'block', width: '100%', textAlign: 'left',
                fontFamily: F, fontSize: '0.82rem', fontWeight: act ? 700 : 400,
                color: 'var(--ink)', background: act ? 'var(--sunk)' : 'transparent',
                border: 'none', padding: '8px 14px', cursor: 'pointer', whiteSpace: 'nowrap',
              }}>{o.label}</button>
            )
          })}
        </div>
      )}
    </div>
  )
}

// Origen del pedido (por dónde entró): plataforma de delivery, Uber Eats directo,
// Toteat, tienda ecommerce o tomado a mano en el POS.
function sourceTag(o: { provider?: string | null; vendorName?: string | null }): { label: string; color: string } {
  const vn = o.vendorName || ''
  const plat = deliveryPlatformLabel(vn) // Uber Eats, PedidosYa, Rappi, Didi, Justo
  if (plat) return { label: plat, color: plat === 'Uber Eats' ? '#0f0f0f' : plat === 'PedidosYa' ? '#e11d48' : plat === 'Rappi' ? '#ff4f00' : '#6366f1' }
  if (o.provider === 'ubereats') return { label: 'Uber Eats', color: '#0f0f0f' }
  if (o.provider === 'toteat') return { label: 'Toteat', color: '#ea580c' }
  // Espejo del ecommerce: "-Web" = tienda pública; sin sufijo = tomado en el POS.
  if (/-whatsapp$/i.test(vn)) return { label: 'WhatsApp', color: '#16a34a' }
  if (/-web$/i.test(vn)) return { label: 'Ecommerce', color: '#0d9488' }
  return { label: 'Manual', color: '#2563eb' }
}

interface HistorialOrder {
  id: string
  dailyNumber?: number | null
  orderReference?: string | null
  customerName: string
  customerPhone: string
  customerEmail?: string | null
  addressLine: string
  saleType: string
  isDelivery: boolean
  provider?: string | null
  vendorName?: string | null
  opsStage: string
  posStatus: string
  totalAmount: number
  paidAmount: number
  deliveryFee: number
  discountAmount?: number | null
  tipAmount?: number | null
  tipManual?: number | null
  items: unknown
  createdAt: string
  opsReadyForDeliveryAt?: string | null
  opsDispatchedAt?: string | null
  opsDeliveredAt?: string | null
  completedAt?: string | null
  updatedAt?: string | null
  rawPayload?: unknown
  tableLabel?: string | null
  _branchId?: string
  _branchName?: string
}

// Sector del plano (Salón, Terraza…) de una mesa: se cruza la etiqueta del pedido («Mesa 9», «9», «T1»)
// con las mesas del POS. Clave por sucursal para que «Mesa 1» de dos locales no se mezcle.
const claveMesa = (s: string) => s.trim().toLowerCase().replace(/^mesa\s+/, '')
const SIN_SECTOR = '__sin_sector__'
function sectorDeOrden(o: HistorialOrder, mapa: Map<string, string>): string | null {
  if (orderTypeKey(o) !== 'dinein') return null
  if (!o.tableLabel || !o.tableLabel.trim()) return null
  return mapa.get(`${o._branchId ?? ''}|${claveMesa(o.tableLabel)}`) ?? null
}

// Tipo de venta (cómo se despacha): delivery / salón / retiro. Mismo criterio que
// el chip de la tarjeta.
function orderTypeKey(o: HistorialOrder): 'delivery' | 'dinein' | 'retiro' {
  if (o.isDelivery || o.saleType === 'delivery') return 'delivery'
  if (o.saleType === 'dine-in' || o.saleType === 'dinein') return 'dinein'
  return 'retiro'
}
const TYPE_OPTIONS = [
  { id: 'delivery', label: 'Delivery' },
  { id: 'dinein', label: 'Mesa' },
  { id: 'retiro', label: 'Retiro' },
]

// ¿El pedido quedó cobrado? (mismo criterio que la tarjeta).
function orderPaid(o: HistorialOrder): boolean {
  return o.paidAmount >= o.totalAmount && (o.totalAmount > 0 || (o.discountAmount || 0) > 0)
}
// Métodos de pago individuales del pedido (un cobro mixto "Webpay + Efectivo"
// se separa en ambos, para que cada filtro lo encuentre).
function orderPayMethods(o: HistorialOrder): string[] {
  const s = paymentSummaryFromRaw(o.rawPayload)
  if (!s) return []
  return s.split('+').map(x => x.trim()).filter(Boolean)
}
const SIN_COBRO = '__sincobro__'
const ESTADO_OPTIONS = [{ id: 'entregado', label: 'Entregados' }, { id: 'anulado', label: 'Anulados' }]

// Tiempo total (congelado) que tomó el pedido. En retiro el tiempo se detiene
// cuando queda "listo" (el cliente lo pasa a buscar cuando quiere); en el resto,
// cuando se entrega/finaliza. null si no hay un cierre válido.
function frozenElapsedMs(o: HistorialOrder): number | null {
  const isDelivery = o.isDelivery || o.saleType === 'delivery'
  const isDineIn = !isDelivery && (o.saleType === 'dine-in' || o.saleType === 'dinein')
  const isRetiro = !isDelivery && !isDineIn
  const end = isRetiro
    ? (o.opsReadyForDeliveryAt || o.opsDeliveredAt || o.completedAt || o.updatedAt)
    : (o.opsDeliveredAt || o.completedAt || o.updatedAt)
  if (!end) return null
  const ms = new Date(end).getTime() - new Date(o.createdAt).getTime()
  return ms >= 0 ? ms : null
}

const clp = (n: number) => '$' + (Math.round(n) || 0).toLocaleString('es-CL')
const toName = (s: string) => s.trim().replace(/\S+/g, w => w[0].toUpperCase() + w.slice(1).toLowerCase())
const displayName = (s: string) => {
  const m = s.trim().match(/^(Venta\s+)?[Rr][aá]pida\s+#(\d+)$/i)
  if (m) return `Venta rápida #${m[2]}`
  return toName(s)
}

function cleanAddr(addr: string): string {
  return addr.replace(/,?\s*chile\b/gi, '').replace(/\s{2,}/g, ' ').replace(/,\s*$/g, '').trim()
}

// Normaliza para búsqueda: minúsculas y sin acentos.
function normTxt(s: string | null | undefined): string {
  return (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
}
// ¿El pedido coincide con la búsqueda? Busca por nombre, dirección, teléfono
// (y de paso email y número de pedido). Cada palabra debe aparecer (AND), así
// "juan providencia" encuentra a Juan en Providencia. El teléfono matchea por
// dígitos (ignora +, espacios y guiones).
function orderMatchesQuery(o: HistorialOrder, q: string): boolean {
  const nq = normTxt(q).trim()
  if (!nq) return true
  const digits = nq.replace(/\D/g, '')
  if (digits.length >= 3) {
    const phoneDigits = (o.customerPhone || '').replace(/\D/g, '')
    if (phoneDigits.includes(digits)) return true
  }
  const hay = [o.customerName, o.customerPhone, o.addressLine, o.customerEmail,
    o.orderReference, o.dailyNumber != null ? String(o.dailyNumber) : '']
    .map(normTxt).join('  •  ')
  return nq.split(/\s+/).every(w => hay.includes(w))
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
    else if (Number(o.precio) > 0) price = Number(o.precio)
    else if (Number(o.amountAfterTax) > 0) price = Math.round(Number(o.amountAfterTax) / qty)
    else if (Number(o.netPrice) > 0) price = Math.round(Number(o.netPrice) / qty)
    else if (Number(o.unitTotal) > 0) price = Number(o.unitTotal)
    else if (Number(o.amount) > 0) price = Math.round(Number(o.amount) / qty)
    else if (Number(o.total) > 0) price = Math.round(Number(o.total) / qty)
    return {
      name: String(o.name ?? o.productName ?? o.title ?? o.description ?? 'Ítem'),
      qty, price,
    }
  })
}

function fmt(d: string): string {
  return new Date(d).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' })
}
function diffMin(a: string, b: string): number {
  return Math.round((new Date(b).getTime() - new Date(a).getTime()) / 60000)
}

function OrderTimeline({ order }: { order: HistorialOrder }) {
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
            {/* Línea vertical + dot */}
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: 16, flexShrink: 0 }}>
              <div style={{ width: 10, height: 10, borderRadius: '50%', background: step.color, flexShrink: 0, marginTop: 4 }} />
              {!isLast && <div style={{ width: 2, flex: 1, background: 'var(--line)', minHeight: 20, margin: '3px 0' }} />}
            </div>
            {/* Contenido */}
            <div style={{ paddingBottom: isLast ? 0 : 14, minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--ink)' }}>{step.label}</span>
                <span style={{ fontFamily: 'var(--mono)', fontSize: 12, color: 'var(--ink-3)' }}>{fmt(step.ts!)}</span>
                {delta !== null && delta >= 0 && (
                  <span style={{ fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--ink-4)', marginLeft: 2 }}>+{delta} min</span>
                )}
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}

function todayYmd(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// Marca/sucursal real del pedido. En un POS multimarca (cocina compartida) los pedidos de otra
// marca se guardan en ESTE local con rawPayload.brandOrigin (p. ej. Kojo Recoleta en la caja de
// Horus Vegan): esa manda. Si no, la sucursal desde la que se cargó el pedido.
function marcaOrigen(o: HistorialOrder): string | null {
  const raw = o.rawPayload && typeof o.rawPayload === 'object' && !Array.isArray(o.rawPayload) ? o.rawPayload as { brandOrigin?: { name?: string } } : null
  return raw?.brandOrigin?.name || null
}

// ── Order card ────────────────────────────────────────────────────────
function HistorialCard({ order, isSelected, onSelect, showBranch, sector }: { order: HistorialOrder; isSelected: boolean; onSelect: () => void; showBranch?: boolean; sector?: string | null }) {
  const canceled = order.posStatus === 'canceled'
  const paid = order.paidAmount >= order.totalAmount && (order.totalAmount > 0 || (order.discountAmount || 0) > 0)
  const payMethod = paymentSummaryFromRaw(order.rawPayload)
  const lines = itemLines(order.items)
  const qty = lines.reduce((s, l) => s + l.qty, 0)
  const isDelivery = order.isDelivery || order.saleType === 'delivery'
  const isDineIn = !isDelivery && (order.saleType === 'dine-in' || order.saleType === 'dinein')
  const typeLabel = isDelivery ? 'Delivery' : isDineIn ? 'Mesa' : 'Retiro'
  const typeColor = isDelivery ? '#f59e0b' : isDineIn ? '#8b5cf6' : '#64748b'
  // Marca del pedido: con varias sucursales, o si el pedido viene de otra marca (cocina compartida).
  const marca = marcaOrigen(order) || (showBranch ? order._branchName || null : null)
  const statusLabel = canceled ? 'Anulado' : 'Entregado'
  const frozenMs = frozenElapsedMs(order)

  return (
    <div
      style={{
        border: canceled ? '1.5px dashed #FCA5A5' : `1.5px solid var(--line)`,
        borderRadius: 14, cursor: 'pointer', overflow: 'hidden',
        boxShadow: isSelected ? '0 6px 20px rgba(0,0,0,.13), 0 2px 6px rgba(0,0,0,.07)' : 'var(--sh-1)',
        transform: isSelected ? 'translateY(-2px)' : 'none',
        fontFamily: 'var(--sans)',
        transition: 'box-shadow .15s, transform .15s',
      }}
      onClick={onSelect}
    >
      {/* Body: nombre y monto arriba; marca, hora y lugar; etiquetas abajo a lo ancho */}
      <div style={{ padding: '14px 16px 13px', background: canceled ? '#FEF2F2' : 'var(--surface)', display: 'flex', flexDirection: 'column', gap: 5 }}>
        {canceled && (
          <span style={{ alignSelf: 'flex-start', display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11.5, fontWeight: 800, letterSpacing: '.06em', textTransform: 'uppercase', color: '#B91C1C', background: '#FEE2E2', border: '1px solid #FCA5A5', borderRadius: 20, padding: '3px 9px', marginBottom: 2 }}>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6"><circle cx="12" cy="12" r="9"/><path d="M5.6 5.6l12.8 12.8"/></svg>
            Anulado
          </span>
        )}
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10 }}>
          <div style={{ minWidth: 0, flex: 1, fontWeight: 700, fontSize: 16, color: canceled ? '#991B1B' : 'var(--ink)', lineHeight: 1.3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textDecoration: canceled ? 'line-through' : 'none', textDecorationColor: '#DC2626' }}>
            {(order.orderReference || order.dailyNumber != null) && <span style={{ fontFamily: 'var(--mono)', fontWeight: 800, color: 'var(--ink-3)', marginRight: 7 }}>#{order.orderReference ?? order.dailyNumber}</span>}
            {displayName(order.customerName || 'Cliente')}
            {qty > 0 && <span style={{ fontWeight: 400, fontSize: 13, color: 'var(--ink-3)', marginLeft: 7 }}>{qty} ítem{qty !== 1 ? 's' : ''}</span>}
          </div>
          <span style={{ flexShrink: 0, fontFamily: 'var(--mono)', fontWeight: 800, fontSize: 18, color: canceled ? '#B91C1C' : 'var(--ink)', textDecoration: canceled ? 'line-through' : 'none', textDecorationThickness: canceled ? 2 : undefined }}>
            {clp(order.totalAmount)}
          </span>
        </div>
        {marca && <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--ink-2, #4C4A44)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{marca}</div>}
        <div style={{ fontSize: 14, color: 'var(--ink-3)', display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
          <span style={{ flexShrink: 0 }}>{new Date(order.createdAt).toLocaleString('es-CL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).replace(',', ' ·')}</span>
          <span style={{ color: 'var(--ink-4)' }}>·</span>
          {(isDelivery && order.addressLine) ? (
            <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" style={{ display: 'inline', verticalAlign: 'middle', marginRight: 3, color: 'var(--ink-3)', position: 'relative', top: -1 }}><path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5S10.62 6.5 12 6.5s2.5 1.12 2.5 2.5S13.38 11.5 12 11.5z"/></svg>{cleanAddr(order.addressLine)}
            </span>
          ) : <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{isDineIn ? [order.tableLabel?.trim() ? (/^mesa\s/i.test(order.tableLabel.trim()) ? order.tableLabel.trim() : `Mesa ${order.tableLabel.trim()}`) : 'Salón', sector].filter(Boolean).join(' · ') : 'Retiro en local'}</span>}
        </div>
        <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginTop: 3 }}>
          {(() => { const s = sourceTag(order); return <span style={chip(s.color)}>{s.label}</span> })()}
          <span style={chip(typeColor)}>{typeLabel}</span>
          {!canceled && <span style={chip(paid ? '#16a34a' : '#f59e0b')}>{paid ? (payMethod ? `Pagado · ${payMethod}` : 'Pagado') : 'Sin cobro'}</span>}
        </div>
      </div>

      {/* Footer neutral */}
      <div style={{
        padding: '11px 18px',
        background: canceled ? '#FEE2E2' : 'var(--sunk)',
        borderTop: canceled ? '1px solid #FCA5A5' : '1px solid var(--line)',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8,
      }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <span style={{ width: 7, height: 7, borderRadius: '50%', background: canceled ? '#DC2626' : 'var(--ink-3)', flexShrink: 0 }} />
          <span style={{ fontWeight: canceled ? 800 : 600, fontSize: 13, color: canceled ? '#B91C1C' : 'var(--ink-3)' }}>{statusLabel}</span>
        </span>
        {frozenMs != null && (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontFamily: 'var(--mono)', fontWeight: 700, fontSize: 12.5, color: 'var(--ink-3)' }} title="Tiempo total del pedido">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
            {fmtElapsed(frozenMs)}
          </span>
        )}
      </div>
    </div>
  )
}

interface BranchInfo { id: string; name: string; branchName?: string | null }

// ── Main component ────────────────────────────────────────────────────
export default function PosHistorialPanel({ restaurantId, title, allBranches, onBack, cajaOpen, cajaId, chargesEnabled, paymentFromToteat, onCorregirCobro }: { restaurantId: string; title?: string; onDone?: () => void; onBack?: () => void; allBranches?: BranchInfo[]; cajaOpen?: boolean; cajaId?: string | null; chargesEnabled?: boolean; paymentFromToteat?: boolean; onCorregirCobro?: (order: PastOrder) => void }) {
  const isDesktop = useIsDesktop()
  const today = todayYmd()
  const [from, setFrom] = useState(today)
  const [to, setTo] = useState(today)
  const [orders, setOrders] = useState<HistorialOrder[]>([])
  const [loading, setLoading] = useState(false)
  const [selected, setSelected] = useState<HistorialOrder | null>(null)
  const [typeFilter, setTypeFilter] = useState('all')
  const [payFilter, setPayFilter] = useState('all')
  const [query, setQuery] = useState('')
  const [sectorFilter, setSectorFilter] = useState('all')
  const [estadoFilter, setEstadoFilter] = useState('all')
  const [mapaSectores, setMapaSectores] = useState<Map<string, string>>(new Map())

  // Opciones de método de pago presentes en el rango actual (+ "Sin cobro" si aplica).
  const payOptions = useMemo(() => {
    const set = new Set<string>()
    let anyUnpaid = false
    for (const o of orders) {
      const methods = orderPayMethods(o)
      if (orderPaid(o) && methods.length) methods.forEach(m => set.add(m))
      else anyUnpaid = true
    }
    const opts = [...set].sort((a, b) => a.localeCompare(b, 'es')).map(m => ({ id: m, label: m }))
    if (anyUnpaid) opts.push({ id: SIN_COBRO, label: 'Sin cobro' })
    return opts
  }, [orders])

  // Si el método de pago elegido ya no existe en el nuevo rango, se limpia.
  useEffect(() => {
    if (payFilter !== 'all' && !payOptions.some(o => o.id === payFilter)) setPayFilter('all')
  }, [payOptions, payFilter])

  // Sectores presentes en las ventas en mesa del rango (para el filtro y el resumen).
  const porSector = useMemo(() => {
    const m = new Map<string, { nombre: string; venta: number; cuentas: number }>()
    for (const o of orders) {
      if (orderTypeKey(o) !== 'dinein' || o.posStatus === 'canceled') continue
      const nombre = sectorDeOrden(o, mapaSectores)
      const k = nombre ?? SIN_SECTOR
      const x = m.get(k) || { nombre: nombre ?? 'Sin sector', venta: 0, cuentas: 0 }
      x.venta += o.totalAmount; x.cuentas++
      m.set(k, x)
    }
    return [...m.entries()].map(([id, x]) => ({ id, ...x })).sort((a, b) => b.venta - a.venta)
  }, [orders, mapaSectores])
  const haySectores = porSector.some(x => x.id !== SIN_SECTOR)
  const sectorOptions = useMemo(() => porSector.map(x => ({ id: x.id, label: x.nombre })), [porSector])
  useEffect(() => {
    if (sectorFilter !== 'all' && !sectorOptions.some(o => o.id === sectorFilter)) setSectorFilter('all')
  }, [sectorOptions, sectorFilter])

  const filteredOrders = useMemo(() => orders.filter(o => {
    if (!orderMatchesQuery(o, query)) return false
    if (estadoFilter !== 'all' && (o.posStatus === 'canceled' ? 'anulado' : 'entregado') !== estadoFilter) return false
    if (sectorFilter !== 'all') {
      if (orderTypeKey(o) !== 'dinein') return false
      if ((sectorDeOrden(o, mapaSectores) ?? SIN_SECTOR) !== sectorFilter) return false
    }
    if (typeFilter !== 'all' && orderTypeKey(o) !== typeFilter) return false
    if (payFilter !== 'all') {
      const paid = orderPaid(o)
      const methods = orderPayMethods(o)
      if (payFilter === SIN_COBRO) { if (paid && methods.length) return false }
      else if (!(paid && methods.includes(payFilter))) return false
    }
    return true
  }), [orders, typeFilter, payFilter, query, sectorFilter, estadoFilter, mapaSectores])

  const filtersActive = typeFilter !== 'all' || payFilter !== 'all' || sectorFilter !== 'all' || estadoFilter !== 'all' || query.trim() !== ''
  const clearFilters = () => { setTypeFilter('all'); setPayFilter('all'); setSectorFilter('all'); setEstadoFilter('all'); setQuery(''); setSelected(null) }

  // Exporta a Excel (CSV) los pedidos que están a la vista (respeta TODOS los filtros:
  // rango de fechas, tipo, método de pago, estado, sector y búsqueda). Una fila por pedido;
  // cada método de pago es su propia columna (un cobro mixto reparte el monto en cada medio),
  // más "Total pagado" que suma todos. Fila TOTAL al final para cuadrar de un vistazo.
  const exportar = useCallback(async () => {
    const rows = [...filteredOrders].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
    if (!rows.length) return
    const rpOf = (o: HistorialOrder) => (o.rawPayload && typeof o.rawPayload === 'object' && !Array.isArray(o.rawPayload)) ? o.rawPayload as Record<string, any> : {}
    const tipOf = (o: HistorialOrder) => {
      if (typeof o.tipManual === 'number') return o.tipManual
      if (typeof o.tipAmount === 'number' && o.tipAmount > 0) return o.tipAmount
      const t = rpOf(o).posPayment?.tip
      return typeof t === 'number' ? t : 0
    }
    const garzonOf = (o: HistorialOrder) => {
      const g = rpOf(o).mesa?.garzon
      return typeof g === 'string' ? g : (g?.name || '')
    }
    // Desglose del cobro por método (desde posPayment.parts). Sin partes: un solo medio con lo pagado.
    const partsOf = (o: HistorialOrder): { metodo: string; monto: number }[] => {
      const pp = rpOf(o).posPayment
      const parts = Array.isArray(pp?.parts) ? pp.parts : []
      const map = new Map<string, number>()
      for (const p of parts) { const amt = Math.round(Number(p?.amount) || 0); if (amt <= 0) continue; const lbl = paymentMethodLabel(String(p?.method || '')); map.set(lbl, (map.get(lbl) || 0) + amt) }
      if (map.size) return [...map.entries()].map(([metodo, monto]) => ({ metodo, monto }))
      const paid = Math.round(o.paidAmount || 0)
      if (paid > 0) return [{ metodo: pp?.method ? paymentMethodLabel(String(pp.method)) : (orderPayMethods(o)[0] || 'Otro'), monto: paid }]
      return []
    }
    const montoDe = (o: HistorialOrder, m: string) => partsOf(o).filter(p => p.metodo === m).reduce((s, p) => s + p.monto, 0)
    const totalPagoOf = (o: HistorialOrder) => partsOf(o).reduce((s, p) => s + p.monto, 0)
    // Columnas dinámicas: un método de pago por columna, en orden de aparición.
    const metodos: string[] = []
    for (const o of rows) for (const p of partsOf(o)) if (!metodos.includes(p.metodo)) metodos.push(p.metodo)
    const TLB: Record<string, string> = { delivery: 'Delivery', dinein: 'Mesa', retiro: 'Retiro' }
    const mesaLabel = (o: HistorialOrder) => {
      if (orderTypeKey(o) !== 'dinein') return ''
      const t = o.tableLabel?.trim()
      const base = t ? (/^mesa\s/i.test(t) ? t : `Mesa ${t}`) : 'Salón'
      return [base, sectorDeOrden(o, mapaSectores)].filter(Boolean).join(' · ')
    }
    const fmtDT = (s: string) => new Date(s).toLocaleString('es-CL', { timeZone: 'America/Santiago', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    const head = ['N°', 'Fecha y hora', 'Tipo', 'Mesa / sector', 'Garzón', 'Cliente', 'Total', 'Propina', 'Descuento', ...metodos, 'Total pagado', 'Estado']
    const filas: (string | number)[][] = [head]
    for (const o of rows) filas.push([
      o.dailyNumber ?? '', fmtDT(o.createdAt), TLB[orderTypeKey(o)], mesaLabel(o), garzonOf(o), displayName(o.customerName || ''),
      Math.round(o.totalAmount || 0), tipOf(o), Math.round(o.discountAmount || 0),
      ...metodos.map(m => { const v = montoDe(o, m); return v > 0 ? v : '' }),
      totalPagoOf(o), o.posStatus === 'canceled' ? 'Anulado' : 'Entregado',
    ])
    const sum = (f: (o: HistorialOrder) => number) => rows.reduce((n, o) => n + (Number(f(o)) || 0), 0)
    filas.push(['TOTAL', '', '', '', '', `${rows.length} pedidos`, sum(o => o.totalAmount || 0), sum(tipOf), sum(o => o.discountAmount || 0),
      ...metodos.map(m => sum(o => montoDe(o, m))), sum(totalPagoOf), ''])
    // Archivo .xlsx real (no CSV): Excel lo abre en columnas y respeta los acentos (UTF-8 nativo),
    // sin los problemas de separador/encoding del CSV. Import dinámico para no cargar xlsx en el
    // bundle del POS hasta que se exporta.
    const XLSX = await import('xlsx')
    const ws = XLSX.utils.aoa_to_sheet(filas)
    // Anchos de columna aproximados para que se lea cómodo.
    ws['!cols'] = head.map((h, i) => ({ wch: i === 1 ? 16 : i === 5 ? 22 : Math.max(10, String(h).length + 2) }))
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Pedidos')
    XLSX.writeFile(wb, `historial-${from}-a-${to}.xlsx`)
  }, [filteredOrders, mapaSectores, from, to])

  // Branches to fetch: all branches when multi-mode, otherwise just the single restaurantId
  const branches: BranchInfo[] = allBranches && allBranches.length > 1
    ? allBranches
    : [{ id: restaurantId, name: '', branchName: null }]
  const isMultiBranch = branches.length > 1

  // Recarga el historial. keepSelected = tras una acción (p.ej. anular) refresca sin
  // cerrar el detalle y re-sincroniza el pedido seleccionado con su estado nuevo.
  const reload = useCallback(async (keepSelected = false) => {
    if (!restaurantId) return
    const bs: BranchInfo[] = allBranches && allBranches.length > 1 ? allBranches : [{ id: restaurantId, name: '', branchName: null }]
    setLoading(true)
    if (!keepSelected) setSelected(null)
    try {
      const results = await Promise.all(
        bs.map(b =>
          fetch(`/api/panel/ecommerce/pos-orders?restaurantId=${b.id}&scope=historial&from=${from}&to=${to}`, { cache: 'no-store' })
            .then(r => r.ok ? r.json() : { orders: [] })
            .then(d => (Array.isArray(d.orders) ? d.orders : []).map((o: HistorialOrder) => ({ ...o, _branchId: b.id, _branchName: b.branchName ? (b.name ? `${b.name} · ${b.branchName}` : b.branchName) : b.name })))
            .catch(() => [] as HistorialOrder[])
        )
      )
      const combined = results.flat().sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      setOrders(combined)
      if (keepSelected) setSelected(prev => prev ? (combined.find(o => o.id === prev.id) ?? prev) : prev)
    } finally { setLoading(false) }
  }, [restaurantId, from, to, allBranches])

  useEffect(() => { reload() }, [reload])

  // Mesas y sectores del plano de cada sucursal (para saber en qué sector estaba cada mesa).
  const branchIds = branches.map(b => b.id).join(',')
  useEffect(() => {
    let vivo = true
    Promise.all(branchIds.split(',').filter(Boolean).map(id =>
      fetch(`/api/pos/config?restaurantId=${id}`, { cache: 'no-store' })
        .then(r => r.ok ? r.json() : null)
        .then((d: { tables?: { number: number; label?: string; sector_id?: string }[]; sectors?: { id: string; name: string }[] } | null) => {
          const out: [string, string][] = []
          const nombre = new Map((d?.sectors ?? []).map(x => [x.id, x.name]))
          for (const t of d?.tables ?? []) {
            const n = t.sector_id ? nombre.get(t.sector_id) : null
            if (n) out.push([`${id}|${claveMesa(t.label || String(t.number))}`, n])
          }
          return out
        })
        .catch(() => [] as [string, string][])
    )).then(listas => { if (vivo) setMapaSectores(new Map(listas.flat())) })
    return () => { vivo = false }
  }, [branchIds])

  const listSection = (
    <div className="pos-scroll">
      <div className="pos-pad">
        {title && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
            {onBack && <button onClick={onBack} style={{ display: 'flex', padding: '5px 10px', border: '1px solid var(--line)', borderRadius: 10, background: 'var(--sunk)', cursor: 'pointer', color: 'var(--ink-2)', flexShrink: 0 }}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="M15 18l-6-6 6-6"/></svg></button>}
            <p className="pos-inner-title" style={{ margin: 0 }}>{title}</p>
          </div>
        )}

        {/* Búsqueda por cliente: nombre, dirección o teléfono (dentro del rango). */}
        <div style={{ position: 'relative', marginBottom: 10 }}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--ink-3)" strokeWidth="2" strokeLinecap="round"
            style={{ position: 'absolute', left: 13, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}>
            <circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
          </svg>
          <input
            value={query}
            onChange={e => { setQuery(e.target.value); setSelected(null) }}
            placeholder="Buscar cliente por nombre, dirección o teléfono"
            inputMode="search"
            style={{
              width: '100%', boxSizing: 'border-box', fontFamily: F, fontSize: '0.9rem',
              color: 'var(--ink)', background: 'var(--surface)', border: '1px solid var(--line)',
              borderRadius: 12, padding: '11px 38px 11px 40px', outline: 'none',
            }}
          />
          {query && (
            <button onClick={() => { setQuery(''); setSelected(null) }} aria-label="Limpiar búsqueda"
              style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', display: 'flex',
                padding: 5, border: 'none', background: 'var(--sunk)', borderRadius: 8, cursor: 'pointer', color: 'var(--ink-3)' }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          )}
        </div>

        <DateRangePicker
          fromDate={from} toDate={to} today={today}
          onFromChange={v => { setFrom(v); if (v > to) setTo(v) }}
          onToChange={v => { setTo(v); if (v < from) setFrom(v) }}
          onRange={(f, t) => { setFrom(f); setTo(t) }}
        >
          {/* Filtros en la misma caja que la fecha: tipo de venta y método de pago. */}
          <FilterPill
            icon={<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>}
            value={typeFilter} options={TYPE_OPTIONS}
            onChange={v => { setTypeFilter(v); setSelected(null) }} allLabel="Todo tipo"
          />
          <FilterPill
            icon={<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg>}
            value={payFilter} options={payOptions}
            onChange={v => { setPayFilter(v); setSelected(null) }} allLabel="Todo pago"
          />
          <FilterPill
            icon={<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="9"/><path d="M8 12l3 3 5-6"/></svg>}
            value={estadoFilter} options={ESTADO_OPTIONS}
            onChange={v => { setEstadoFilter(v); setSelected(null) }} allLabel="Todo estado"
          />
          {haySectores && (
            <FilterPill
              icon={<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>}
              value={sectorFilter} options={sectorOptions}
              onChange={v => { setSectorFilter(v); setSelected(null) }} allLabel="Todo sector"
            />
          )}
        </DateRangePicker>

        {/* Exportar a Excel: baja los pedidos a la vista (respeta todos los filtros). */}
        {!loading && filteredOrders.length > 0 && (
          <div style={{ display: 'flex', justifyContent: 'flex-end', margin: '0 2px 14px' }}>
            <button onClick={exportar} style={{
              fontFamily: F, fontSize: '0.82rem', fontWeight: 600, color: 'var(--amber-ink,var(--amber))',
              background: 'rgba(222,124,0,.10)', border: '1px solid rgba(222,124,0,.38)',
              borderRadius: 20, padding: '7px 14px', cursor: 'pointer',
              display: 'inline-flex', alignItems: 'center', gap: 6,
            }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
              Exportar a Excel ({filteredOrders.length})
            </button>
          </div>
        )}

        {/* Limpiar + contador: línea fina, solo cuando hay un filtro activo. */}
        {filtersActive && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '-10px 2px 16px' }}>
            <button onClick={clearFilters} style={{
              fontFamily: F, fontSize: '0.8rem', fontWeight: 600, color: 'var(--ink-3)',
              background: 'transparent', border: 'none', cursor: 'pointer', padding: '2px 2px',
              display: 'inline-flex', alignItems: 'center', gap: 4,
            }}>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
              Limpiar filtros
            </button>
            <span style={{ fontFamily: 'var(--mono)', fontSize: '0.78rem', color: 'var(--ink-3)', marginLeft: 'auto' }}>
              {filteredOrders.length} de {orders.length}
            </span>
          </div>
        )}

        {loading ? (
          <div className="pos-empty" style={{ minHeight: 200 }}>
            <div className="w-8 h-8 rounded-full animate-spin" style={{ border: '3px solid var(--line)', borderTopColor: 'var(--amber)' }} />
          </div>
        ) : orders.length === 0 ? (
          <div className="pos-empty" style={{ minHeight: 200 }}>
            <p>Sin pedidos en este rango.</p>
          </div>
        ) : filteredOrders.length === 0 ? (
          <div className="pos-empty" style={{ minHeight: 200, gap: 10 }}>
            <p>{query.trim() ? `Ningún pedido coincide con “${query.trim()}”.` : 'Ningún pedido coincide con los filtros.'}</p>
            <button onClick={clearFilters} style={{
              fontFamily: F, fontSize: '0.82rem', fontWeight: 600, color: 'var(--amber-ink,var(--amber))',
              background: 'rgba(222,124,0,.10)', border: '1px solid rgba(222,124,0,.38)',
              borderRadius: 20, padding: '6px 14px', cursor: 'pointer',
            }}>Limpiar filtros</button>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {filteredOrders.map(o => (
              <HistorialCard
                key={o.id}
                order={o}
                isSelected={selected?.id === o.id}
                onSelect={() => setSelected(prev => prev?.id === o.id && isDesktop ? null : o)}
                showBranch={isMultiBranch}
                sector={sectorDeOrden(o, mapaSectores)}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  )

  const detailSection = selected ? (
    <PastOrderDetail key={(selected as any).id} order={selected as unknown as PastOrder} onClose={() => setSelected(null)} restaurantId={restaurantId} onRefresh={() => reload(true)} cajaOpen={cajaOpen} cajaId={cajaId} chargesEnabled={chargesEnabled} paymentFromToteat={paymentFromToteat} onCorregirCobro={onCorregirCobro} />
  ) : (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, color: 'var(--ink-3)', height: '100%', padding: 24, textAlign: 'center' }}>
      <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.3">
        <path d="M12 8v4l3 3"/><circle cx="12" cy="12" r="9"/>
      </svg>
      <span style={{ fontSize: 13, fontWeight: 500 }}>Selecciona un pedido</span>
    </div>
  )

  // Desktop: split layout
  if (isDesktop) {
    return (
      <div style={{ flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: '1fr 420px', overflow: 'hidden' }}>
        {listSection}
        <div className={`pos-split-right${selected ? '' : ' empty'}`}>
          {detailSection}
        </div>
      </div>
    )
  }

  // Mobile: list + bottom sheet
  return (
    <>
      {listSection}
      {selected && (
        <div className="pos-modal-overlay" onClick={() => setSelected(null)}>
          <div
            onClick={e => e.stopPropagation()}
            style={{ position: 'fixed', bottom: 0, left: 0, right: 0, background: 'var(--surface)', borderRadius: '18px 18px 0 0', maxHeight: '90dvh', display: 'flex', flexDirection: 'column', overflow: 'hidden', boxShadow: '0 -4px 32px rgba(0,0,0,.18)' }}
          >
            <div style={{ width: 36, height: 4, borderRadius: 2, background: 'var(--line)', margin: '10px auto 0', flexShrink: 0 }} />
            <PastOrderDetail order={selected as unknown as PastOrder} onClose={() => setSelected(null)} restaurantId={restaurantId} mobileClose onRefresh={() => reload(true)} cajaOpen={cajaOpen} cajaId={cajaId} chargesEnabled={chargesEnabled} paymentFromToteat={paymentFromToteat} onCorregirCobro={onCorregirCobro} />
          </div>
        </div>
      )}
    </>
  )
}
