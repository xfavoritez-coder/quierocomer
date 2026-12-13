'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import dynamic from 'next/dynamic'
import DelifastTracking from '../DelifastTracking'
import RecuperacionSection from './RecuperacionSection'
import SectionErrorBoundary from '../SectionErrorBoundary'
import StoreEventsPanel from '@/components/ecommerce/StoreEventsPanel'
import PastOrderDetail from '../PastOrderDetail'
import type { PastOrder } from '../PastOrderDetail'
import { propinaRestable } from '@/lib/ventas/propina'

const DeliveryHeatmap = dynamic(() => import('../DeliveryHeatmap'), { ssr: false, loading: () => <div style={{ height: 340, borderRadius: 14, background: 'var(--sunk)', border: '1px solid var(--line)' }} /> })

// ── Helpers ─────────────────────────────────────────────────────────
const clp = (n: number) => '$' + Math.round(n || 0).toLocaleString('es-CL')
function clpShort(n: number): string {
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1)}M`
  if (n >= 1000) return `$${Math.round(n / 1000)}k`
  return `$${Math.round(n)}`
}
function fmtDateLabel(from: string, to: string): string {
  const fmt = (d: string) => {
    const [y, m, dd] = d.split('-')
    const months = ['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic']
    return `${parseInt(dd)} ${months[parseInt(m) - 1]} ${y}`
  }
  return from === to ? fmt(from) : `${fmt(from)} — ${fmt(to)}`
}
function chileTodayLocal(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
}
function chileHourNow(): number {
  const h = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Santiago', hour: '2-digit', hour12: false }).format(new Date())
  const n = parseInt(h, 10)
  return n === 24 ? 0 : n
}
function addDaysYmd(ymd: string, days: number): string {
  const d = new Date(`${ymd}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}
function startOfWeekYmd(ymd: string): string {
  const d = new Date(`${ymd}T12:00:00Z`)
  const day = d.getUTCDay() // 0=Dom,1=Lun…6=Sáb
  d.setUTCDate(d.getUTCDate() + (day === 0 ? -6 : 1 - day))
  return d.toISOString().slice(0, 10)
}
function startOfMonthYmd(ymd: string): string { return ymd.slice(0, 8) + '01' }
const DATE_PRESETS = (today: string) => {
  const ayer = addDaysYmd(today, -1)
  const semStart = startOfWeekYmd(today)
  const semPasadaFin = addDaysYmd(semStart, -1)
  const semPasadaIni = startOfWeekYmd(semPasadaFin)
  const mesIni = startOfMonthYmd(today)
  return [
    { id: 'hoy',          label: 'Hoy',          from: today,         to: today },
    { id: 'ayer',         label: 'Ayer',          from: ayer,          to: ayer },
    { id: 'semana',       label: 'Esta semana',   from: semStart,      to: today },
    { id: 'sem_pasada',   label: 'Sem. pasada',   from: semPasadaIni,  to: semPasadaFin },
    { id: 'mes',          label: 'Este mes',      from: mesIni,        to: today },
  ]
}
function weekdayShort(month: string, day: number): string {
  try {
    const d = new Date(`${month}-${String(day).padStart(2, '0')}T12:00:00`)
    const w = new Intl.DateTimeFormat('es-CL', { weekday: 'short' }).format(d).replace('.', '')
    return w.charAt(0).toUpperCase() + w.slice(1)
  } catch { return '' }
}

// ── Comparación período anterior ───────────────────────────────────
function prevPeriod(from: string, to: string): { prevFrom: string; prevTo: string } {
  const days = Math.round((new Date(`${to}T12:00:00Z`).getTime() - new Date(`${from}T12:00:00Z`).getTime()) / 86400000) + 1
  // Un solo día → comparar vs mismo día de semana anterior
  if (days === 1) return { prevFrom: addDaysYmd(from, -7), prevTo: addDaysYmd(to, -7) }
  // Rango que empieza el día 1 del mes → comparar con mismo rango del mes anterior
  // Ej: 1-10 nov → 1-10 oct
  if (from.endsWith('-01')) {
    const [y, m] = from.split('-').map(Number)
    const pm = m === 1 ? 12 : m - 1
    const py = m === 1 ? y - 1 : y
    const prevFrom = `${py}-${String(pm).padStart(2, '0')}-01`
    // Mismo día del mes para el to, o último día del mes anterior si ese día no existe
    const toDay = parseInt(to.slice(8, 10), 10)
    const lastDayPrevMonth = new Date(py, pm, 0).getDate()
    const prevToDay = Math.min(toDay, lastDayPrevMonth)
    const prevTo = `${py}-${String(pm).padStart(2, '0')}-${String(prevToDay).padStart(2, '0')}`
    return { prevFrom, prevTo }
  }
  // Semana u otro rango → desplazar la misma cantidad de días
  return { prevFrom: addDaysYmd(from, -days), prevTo: addDaysYmd(to, -days) }
}
function deltaLabel(from: string, to: string): string {
  const days = Math.round((new Date(`${to}T12:00:00Z`).getTime() - new Date(`${from}T12:00:00Z`).getTime()) / 86400000) + 1
  if (days === 1) return 'sem. ant.'
  if (days === 7) return 'sem. ant.'
  if (from.endsWith('-01')) return 'mes ant.'
  return 'período ant.'
}
const DELTA_NO_BASE = 9999 // sentinel: current > 0 pero prev = 0 (sin referencia en ese período)
function computeDelta(current: number, prev: number): number | null {
  if (prev === 0) return current > 0 ? DELTA_NO_BASE : null
  return Math.round(((current - prev) / prev) * 100)
}

const F = 'var(--sans)'
const GREEN = '#16a34a'
const BLUE = '#3b82f6'
const PURPLE = '#7c3aed'

interface HourBucket  { hour: number; sales: number; orders: number }
interface Channel     { name: string; sales: number; orders: number }
interface ProductRank { name: string; qty: number; revenue: number }
interface TypeBucket  { type: string; label: string; sales: number; orders: number }
interface MonthlyDay  { day: number; sales: number; orders: number }
interface DeliveryTimeRow {
  orderId: string; ref: string; name: string; phone: string; addressLine: string;
  totalAmount: number; paidAmount: number; deliveryFee: number; tipAmount: number; vendorName: string;
  createdAt: string; readyAt: string | null; dispatchedAt: string | null; deliveredAt: string | null;
  prepMin: number | null; transitMin: number | null; totalMin: number | null;
  items: unknown; delifastVentaId: string | null;
}
function rowToPastOrder(row: DeliveryTimeRow): PastOrder {
  return {
    id: row.orderId,
    orderReference: row.ref,
    customerName: row.name,
    customerPhone: row.phone,
    addressLine: row.addressLine,
    saleType: 'delivery',
    isDelivery: true,
    vendorName: row.vendorName,
    posStatus: 'done',
    totalAmount: row.totalAmount,
    paidAmount: row.paidAmount,
    deliveryFee: row.deliveryFee,
    tipAmount: row.tipAmount,
    items: row.items,
    createdAt: row.createdAt,
    opsReadyForDeliveryAt: row.readyAt,
    opsDispatchedAt: row.dispatchedAt,
    opsDeliveredAt: row.deliveredAt,
    prepMin: row.prepMin,
    transitMin: row.transitMin,
    totalMin: row.totalMin,
  }
}

interface DeliveryTimes {
  count: number
  avgTotal: number | null; avgPrep: number | null; avgTransit: number | null
  pctUnder30: number | null; pctUnder45: number | null; pctUnder60: number | null
  orders: DeliveryTimeRow[]
}
interface PaymentMethod { method: string; label: string; count: number; amount: number }
interface CancellationData { count: number; rate: number; reasons: { reason: string; count: number }[] }
interface TipsStats { total: number; avgPerOrder: number; pctWithTip: number }
interface Report {
  ordersCount: number
  productSales: number
  deliveryTotal: number
  tipsTotal: number
  discountTotal: number
  grossTotal: number
  hourly: HourBucket[]
  dowStats?: DowStat[]
  channels: Channel[]
  products: ProductRank[]
  byType: TypeBucket[]
  monthly: { month: string; days: MonthlyDay[] }
  byDay?: { ymd: string; sales: number; orders: number }[]
  byMonth?: { ym: string; sales: number; orders: number }[]
  byYear?: { yr: string; sales: number; orders: number }[]
  deliveryTimes?: DeliveryTimes
  dineInStats?: {
    totalOrders: number
    totalSales: number
    avgTicket: number
    tables: { table: string; orders: number; sales: number }[]
    hourly: { hour: number; orders: number; sales: number }[]
    bySector?: { sector: string; orders: number; sales: number; pct: number }[]
    history?: any[]
  }
  paymentMethods?: PaymentMethod[]
  cancellations?: CancellationData
  tipsStats?: TipsStats
}

// ── Design primitives ─────────────────────────────────────────────
function Card({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) {
  return (
    <div style={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 16, padding: '18px 16px', ...style }}>
      {children}
    </div>
  )
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ fontFamily: F, fontSize: '0.7rem', fontWeight: 800, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '.08em', marginBottom: 10, marginTop: 24 }}>
      {children}
    </div>
  )
}

function Stat({ label, value, hint, color, big, span, full, delta, deltaHint, badge, prevValue }: { label: string; value: string; hint?: string; color: string; big?: boolean; span?: number; full?: boolean; delta?: number | null; deltaHint?: string; badge?: string; prevValue?: string }) {
  const hasCompare = delta != null
  const noBase = delta === DELTA_NO_BASE          // current > 0 pero prev = 0
  const isPos = !noBase && delta! > 0
  const isNeg = !noBase && delta! < 0
  const pillColor = (isPos || noBase) ? '#16a34a' : isNeg ? '#dc2626' : 'var(--ink-3)'
  return (
    <div style={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 14, padding: '14px 16px', borderTop: `3px solid ${color}`, overflow: 'hidden', minWidth: 0, gridColumn: full ? '1 / -1' : span ? `span ${span}` : undefined }}>
      <div style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--ink-3)', fontFamily: F, textTransform: 'uppercase', letterSpacing: '.05em', marginBottom: 5 }}>{label}</div>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, minWidth: 0 }}>
        <div style={{ fontFamily: F, fontSize: big ? '1.35rem' : '1.2rem', fontWeight: 900, color: 'var(--ink)', lineHeight: 1.1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>{value}</div>
        {badge && <span style={{ fontFamily: F, fontSize: '0.6rem', fontWeight: 500, color: 'var(--ink-4)', background: 'var(--sunk)', border: '1px solid var(--line)', borderRadius: 4, padding: '1px 5px', whiteSpace: 'nowrap', flexShrink: 0 }}>{badge}</span>}
      </div>
      {hint && <div style={{ fontFamily: F, fontSize: '0.68rem', color: 'var(--ink-3)', marginTop: 3 }}>{hint}</div>}
      {hasCompare && (
        <div style={{ marginTop: 9 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2, background: `${pillColor}18`, color: pillColor, borderRadius: 20, padding: '2px 8px', fontFamily: F, fontSize: '0.72rem', fontWeight: 700, flexShrink: 0 }}>
              {noBase ? '↑ nuevo' : isPos ? `↑ ${Math.abs(delta!)}%` : isNeg ? `↓ ${Math.abs(delta!)}%` : '= igual'}
            </span>
            <span style={{ fontFamily: F, fontSize: '0.7rem', color: 'var(--ink-4)', lineHeight: 1.3, minWidth: 0 }}>
              {deltaHint ?? 'anterior'}
            </span>
          </div>
          {prevValue && <div style={{ fontFamily: F, fontSize: '0.72rem', fontWeight: 700, color: 'var(--ink-3)', marginTop: 3 }}>{prevValue}</div>}
        </div>
      )}
    </div>
  )
}

// Tarjeta "Ingresos del día" a todo el ancho: total a la izquierda + desglose
// (Venta vs Delivery) con barra de proporción y % a la derecha.
function IngresosCard({ title, total, productSales, deliveryFee, delta, deltaHint, prevTotal }: {
  title: string; total: number; productSales: number; deliveryFee: number;
  delta?: number | null; deltaHint?: string; prevTotal?: number;
}) {
  const ventaPct = total > 0 ? Math.round((productSales / total) * 100) : 0
  const deliveryPct = total > 0 ? 100 - ventaPct : 0
  const noBase = delta === DELTA_NO_BASE
  const isPos = !noBase && (delta ?? 0) > 0
  const isNeg = !noBase && (delta ?? 0) < 0
  const pillColor = (isPos || noBase) ? '#16a34a' : isNeg ? '#dc2626' : 'var(--ink-3)'
  const labelSt: React.CSSProperties = { fontSize: '0.68rem', fontWeight: 700, color: 'var(--ink-3)', fontFamily: F, textTransform: 'uppercase', letterSpacing: '.05em' }
  const BreakItem = ({ color, label, value, pct }: { color: string; label: string; value: string; pct: number }) => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <span style={{ width: 9, height: 9, borderRadius: 3, background: color, flexShrink: 0 }} />
        <span style={{ ...labelSt, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{label}</span>
      </div>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 7 }}>
        <span style={{ fontFamily: F, fontSize: '1.1rem', fontWeight: 800, color: 'var(--ink)', whiteSpace: 'nowrap' }}>{value}</span>
        <span style={{ fontFamily: F, fontSize: '0.74rem', fontWeight: 700, color: 'var(--ink-4)' }}>{pct}%</span>
      </div>
    </div>
  )
  return (
    <div style={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 14, borderTop: `3px solid ${PURPLE}`, padding: '16px 18px' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 24, justifyContent: 'space-between' }}>
        {/* Izquierda: total + comparación */}
        <div style={{ minWidth: 190 }}>
          <div style={{ ...labelSt, marginBottom: 5 }}>{title}</div>
          <div style={{ fontFamily: F, fontSize: '1.7rem', fontWeight: 900, color: 'var(--ink)', lineHeight: 1.05 }}>{clp(total)}</div>
          {delta != null && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 9, flexWrap: 'wrap' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2, background: `${pillColor}18`, color: pillColor, borderRadius: 20, padding: '2px 8px', fontFamily: F, fontSize: '0.72rem', fontWeight: 700 }}>
                {noBase ? '↑ nuevo' : isPos ? `↑ ${Math.abs(delta)}%` : isNeg ? `↓ ${Math.abs(delta)}%` : '= igual'}
              </span>
              <span style={{ fontFamily: F, fontSize: '0.7rem', color: 'var(--ink-4)' }}>
                {deltaHint ?? 'anterior'}{prevTotal && prevTotal > 0 ? ` · ${clp(prevTotal)}` : ''}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function MonthlyChart({ monthly }: { monthly: { month: string; days: MonthlyDay[] } }) {
  const days = monthly?.days ?? []
  const hasData = days.some(d => d.sales > 0)
  const max = Math.max(1, ...days.map(d => d.sales))
  const totalSales = days.reduce((s, d) => s + d.sales, 0)
  const totalOrders = days.reduce((s, d) => s + d.orders, 0)
  const avgTicket = totalOrders > 0 ? totalSales / totalOrders : 0
  const monthName = (() => {
    try { return new Intl.DateTimeFormat('es-CL', { month: 'long', year: 'numeric', timeZone: 'America/Santiago' }).format(new Date(`${monthly?.month}-15T12:00:00Z`)) }
    catch { return monthly?.month ?? '' }
  })()

  return (
    <Card style={{ marginBottom: 10 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 4, gap: 8, flexWrap: 'wrap' }}>
        <span style={{ fontFamily: F, fontSize: '0.88rem', fontWeight: 800, color: 'var(--ink)', textTransform: 'capitalize' }}>Mes · {monthName}</span>
        <span style={{ fontFamily: F, fontSize: '0.68rem', color: 'var(--ink-3)' }}>con IVA</span>
      </div>
      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginBottom: 14 }}>
        <span style={{ fontFamily: F, fontSize: '0.76rem', color: 'var(--ink-2)' }}>Total: <strong>{clp(totalSales)}</strong></span>
        <span style={{ fontFamily: F, fontSize: '0.76rem', color: 'var(--ink-2)' }}>Pedidos: <strong>{totalOrders.toLocaleString('es-CL')}</strong></span>
        <span style={{ fontFamily: F, fontSize: '0.76rem', color: 'var(--ink-2)' }}>Ticket prom.: <strong>{clp(avgTicket)}</strong></span>
      </div>
      {!hasData ? (
        <p style={{ fontFamily: F, color: 'var(--ink-3)', textAlign: 'center', padding: '24px 0', fontSize: '0.82rem' }}>Aún no hay ventas este mes.</p>
      ) : (
        <div style={{ position: 'relative' }}>
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, overflowX: 'auto', overflowY: 'hidden', paddingTop: 20, paddingBottom: 4 }}>
          {days.map(d => {
            const pct = d.sales > 0 ? Math.max(4, Math.round((d.sales / max) * 100)) : 0
            const ticket = d.orders > 0 ? d.sales / d.orders : 0
            return (
              <div key={d.day} style={{ flex: '1 0 40px', minWidth: 40, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                <div style={{ width: '100%', height: 140, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
                  <div style={{ position: 'relative', width: '68%', maxWidth: 26, height: `${pct}%`, background: `linear-gradient(180deg,${GREEN},${GREEN}bb)`, borderRadius: '4px 4px 0 0', minHeight: d.sales > 0 ? 3 : 0, transition: 'height .3s' }}>
                    {d.sales > 0 && (
                      <span style={{ position: 'absolute', bottom: '100%', marginBottom: 2, left: '50%', transform: 'translateX(-50%)', fontFamily: F, fontSize: '0.56rem', fontWeight: 800, color: 'var(--ink)', whiteSpace: 'nowrap' }}>{clpShort(d.sales)}</span>
                    )}
                  </div>
                </div>
                <span style={{ fontFamily: F, fontSize: '0.6rem', fontWeight: 700, color: 'var(--ink-2)', marginTop: 4, whiteSpace: 'nowrap' }}>{weekdayShort(monthly.month, d.day)} {d.day}</span>
                {d.sales > 0 ? (
                  <>
                    <span style={{ fontFamily: F, fontSize: '0.56rem', color: 'var(--ink-3)', whiteSpace: 'nowrap' }}>{d.orders}p</span>
                    <span style={{ fontFamily: F, fontSize: '0.56rem', color: 'var(--ink-3)', whiteSpace: 'nowrap' }}>⌀{clpShort(ticket)}</span>
                  </>
                ) : (
                  <span style={{ fontFamily: F, fontSize: '0.56rem', color: 'var(--ink-3)' }}>—</span>
                )}
              </div>
            )
          })}
        </div>
        <div style={{ position: 'absolute', top: 0, right: 0, bottom: 0, width: 32, background: 'linear-gradient(to right, transparent, var(--surface))', pointerEvents: 'none', borderRadius: '0 12px 12px 0' }} />
        </div>
      )}
    </Card>
  )
}

function HourlyChart({ hourly }: { hourly: HourBucket[] }) {
  const active = hourly.filter(h => h.sales > 0 || h.orders > 0)
  const hasData = active.length > 0
  const minH = hasData ? Math.max(0, Math.min(...active.map(h => h.hour)) - 1) : 0
  const maxH = hasData ? Math.min(23, Math.max(...active.map(h => h.hour)) + 1) : 23
  const range = hourly.slice(minH, maxH + 1)
  const max = Math.max(1, ...range.map(h => h.sales))

  return (
    <Card>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 12 }}>
        <span style={{ fontFamily: F, fontSize: '0.88rem', fontWeight: 800, color: 'var(--ink)' }}>Por hora</span>
        <span style={{ fontFamily: F, fontSize: '0.68rem', color: 'var(--ink-3)' }}>con IVA</span>
      </div>
      {!hasData ? (
        <p style={{ fontFamily: F, color: 'var(--ink-3)', textAlign: 'center', padding: '24px 0', fontSize: '0.82rem' }}>Sin ventas en el período.</p>
      ) : (
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6, height: 180, overflowX: 'auto', overflowY: 'hidden', paddingTop: 20 }}>
          {range.map(h => {
            const pct = h.sales > 0 ? Math.max(3, Math.round((h.sales / max) * 100)) : 0
            return (
              <div key={h.hour} style={{ flex: '1 0 32px', minWidth: 32, display: 'flex', flexDirection: 'column', alignItems: 'center', height: '100%' }} title={`${h.hour.toString().padStart(2,'0')}h · ${clp(h.sales)} · ${h.orders} pedidos`}>
                <div style={{ flex: 1, width: '100%', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
                  <div style={{ position: 'relative', width: '75%', maxWidth: 32, height: `${pct}%`, background: `linear-gradient(180deg,var(--amber),var(--amber-press))`, borderRadius: '4px 4px 0 0', minHeight: h.sales > 0 ? 4 : 0, transition: 'height .3s' }}>
                    {h.sales > 0 && (
                      <span style={{ position: 'absolute', bottom: '100%', marginBottom: 2, left: '50%', transform: 'translateX(-50%)', fontFamily: F, fontSize: '0.58rem', fontWeight: 700, color: 'var(--ink-2)', whiteSpace: 'nowrap' }}>{clpShort(h.sales)}</span>
                    )}
                  </div>
                </div>
                <span style={{ fontFamily: F, fontSize: '0.6rem', color: 'var(--ink-3)', marginTop: 4 }}>{h.hour.toString().padStart(2,'0')}h</span>
              </div>
            )
          })}
        </div>
      )}
    </Card>
  )
}

function ChannelBreakdown({ channels, total, tipsTotal, tipsStats }: { channels: Channel[]; total: number; tipsTotal?: number; tipsStats?: { pctWithTip: number; avgPerOrder: number } | null }) {
  const palette = ['var(--amber)', GREEN, BLUE, PURPLE, '#ef4444', '#0ea5e9', '#ec4899']
  return (
    <Card style={{ flex: '2 1 240px', minWidth: 0 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 14 }}>
        <span style={{ fontFamily: F, fontSize: '0.88rem', fontWeight: 800, color: 'var(--ink)' }}>Por origen</span>
        <span style={{ fontFamily: F, fontSize: '0.68rem', color: 'var(--ink-3)' }}>con IVA</span>
      </div>
      {channels.length === 0 ? (
        <p style={{ fontFamily: F, color: 'var(--ink-3)', textAlign: 'center', padding: '20px 0', fontSize: '0.82rem' }}>Sin ventas.</p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {channels.map((c, i) => {
            const pct = total > 0 ? Math.round((c.sales / total) * 100) : 0
            const color = palette[i % palette.length]
            return (
              <div key={c.name}>
                <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, marginBottom: 4 }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0, fontFamily: F, fontSize: '0.82rem', fontWeight: 600, color: 'var(--ink)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    <span style={{ width: 8, height: 8, borderRadius: 2, background: color, flexShrink: 0 }} />
                    {c.name}
                    <span style={{ fontFamily: F, fontSize: '0.68rem', color: 'var(--ink-3)', fontWeight: 500 }}>· {c.orders} {c.name === 'Mesa' ? (c.orders === 1 ? 'mesa' : 'mesas') : 'ped.'}</span>
                  </span>
                  <span style={{ flexShrink: 0, fontFamily: F, fontSize: '0.84rem', fontWeight: 800, color: 'var(--ink)' }}>{clp(c.sales)} <span style={{ fontFamily: F, fontSize: '0.68rem', fontWeight: 500, color: 'var(--ink-3)' }}>({pct}%)</span></span>
                </div>
                <div style={{ height: 6, borderRadius: 999, background: 'var(--line)', overflow: 'hidden' }}>
                  <div style={{ width: `${pct}%`, height: '100%', background: color, borderRadius: 999, transition: 'width .3s' }} />
                </div>
              </div>
            )
          })}
          {/* Propinas */}
          {tipsTotal != null && tipsTotal > 0 && (
            <div style={{ borderTop: '1px solid var(--line)', paddingTop: 10, marginTop: 2 }}>
              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontFamily: F, fontSize: '0.82rem', fontWeight: 600, color: '#16a34a' }}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#16a34a" strokeWidth="2" style={{ flexShrink: 0 }}><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
                  Propinas
                  {tipsStats && <span style={{ fontFamily: F, fontSize: '0.65rem', color: 'var(--ink-3)', fontWeight: 500 }}>· {tipsStats.pctWithTip}% de pedidos</span>}
                </span>
                <span style={{ fontFamily: F, fontSize: '0.84rem', fontWeight: 800, color: '#16a34a', flexShrink: 0 }}>{clp(tipsTotal)}</span>
              </div>
            </div>
          )}
        </div>
      )}
    </Card>
  )
}

function OrderTypePie({ byType }: { byType: TypeBucket[] }) {
  const slices = (byType ?? []).filter(t => t.sales > 0)
  const total = slices.reduce((s, t) => s + t.sales, 0)
  const colors: Record<string, string> = { delivery: BLUE, pickup: GREEN, 'dine-in': PURPLE }
  const r = 42, cx = 50, cy = 50, C = 2 * Math.PI * r
  let acc = 0
  return (
    <Card style={{ flex: '1 1 180px', minWidth: 0 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 14 }}>
        <span style={{ fontFamily: F, fontSize: '0.88rem', fontWeight: 800, color: 'var(--ink)' }}>Por tipo</span>
        <span style={{ fontFamily: F, fontSize: '0.68rem', color: 'var(--ink-3)' }}>con IVA</span>
      </div>
      {total === 0 ? (
        <p style={{ fontFamily: F, color: 'var(--ink-3)', textAlign: 'center', padding: '20px 0', fontSize: '0.82rem' }}>Sin ventas.</p>
      ) : (
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
          <svg viewBox="0 0 100 100" width={90} height={90} style={{ flexShrink: 0, transform: 'rotate(-90deg)' }}>
            <circle cx={cx} cy={cy} r={r} fill="none" stroke="var(--line)" strokeWidth={16} />
            {slices.map(t => {
              const frac = t.sales / total
              const dash = frac * C
              const el = <circle key={t.type} cx={cx} cy={cy} r={r} fill="none" stroke={colors[t.type] || 'var(--amber)'} strokeWidth={16} strokeLinecap="butt" strokeDasharray={`${dash} ${C - dash}`} strokeDashoffset={-acc * C} />
              acc += frac
              return el
            })}
          </svg>
          <div style={{ flex: 1, minWidth: 100, display: 'flex', flexDirection: 'column', gap: 10 }}>
            {slices.map(t => {
              const pct = Math.round((t.sales / total) * 100)
              return (
                <div key={t.type} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontFamily: F, fontSize: '0.8rem', fontWeight: 600, color: 'var(--ink)', minWidth: 0 }}>
                    <span style={{ width: 8, height: 8, borderRadius: 2, background: colors[t.type] || 'var(--amber)', flexShrink: 0 }} />
                    {t.label}
                  </span>
                  <span style={{ fontFamily: F, fontSize: '0.8rem', fontWeight: 800, color: 'var(--ink)', flexShrink: 0 }}>{pct}%</span>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </Card>
  )
}

type ProductSortKey = 'qty' | 'revenue' | 'name'
function ProductRanking({ products }: { products: ProductRank[] }) {
  const [sortKey, setSortKey] = useState<ProductSortKey>('qty')
  const [sortAsc, setSortAsc] = useState(false)

  const sorted = [...products].sort((a, b) => {
    let diff = 0
    if (sortKey === 'qty') diff = a.qty - b.qty
    else if (sortKey === 'revenue') diff = a.revenue - b.revenue
    else diff = a.name.localeCompare(b.name, 'es')
    return sortAsc ? diff : -diff
  })

  const toggleSort = (key: ProductSortKey) => {
    if (sortKey === key) setSortAsc(a => !a)
    else { setSortKey(key); setSortAsc(false) }
  }

  const SortArrow = ({ col }: { col: ProductSortKey }) => {
    const active = sortKey === col
    return (
      <svg width="10" height="10" viewBox="0 0 10 10" style={{ marginLeft: 3, opacity: active ? 1 : 0.3 }}>
        {sortAsc && active
          ? <path d="M5 2L9 8H1z" fill="currentColor"/>
          : <path d="M5 8L1 2H9z" fill="currentColor"/>}
      </svg>
    )
  }

  const thSt = (col: ProductSortKey): React.CSSProperties => ({
    fontFamily: F, fontSize: '0.64rem', fontWeight: 700, color: sortKey === col ? 'var(--ink)' : 'var(--ink-3)',
    textTransform: 'uppercase', cursor: 'pointer', userSelect: 'none', whiteSpace: 'nowrap',
  })

  return (
    <Card>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 14 }}>
        <span style={{ fontFamily: F, fontSize: '0.88rem', fontWeight: 800, color: 'var(--ink)' }}>Productos más vendidos</span>
        <span style={{ fontFamily: F, fontSize: '0.68rem', color: 'var(--ink-3)' }}>{products.length} productos</span>
      </div>
      {products.length === 0 ? (
        <p style={{ fontFamily: F, color: 'var(--ink-3)', textAlign: 'center', padding: '20px 0', fontSize: '0.82rem' }}>Sin ventas en el período.</p>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontFamily: F }}>
            <thead>
              <tr>
                <th style={{ textAlign: 'left', padding: '0 8px 8px 0' }} onClick={() => toggleSort('name')}>
                  <span style={{ ...thSt('name'), display: 'inline-flex', alignItems: 'center' }}>Producto <SortArrow col="name" /></span>
                </th>
                <th style={{ textAlign: 'right', padding: '0 0 8px 8px', width: 60 }} onClick={() => toggleSort('qty')}>
                  <span style={{ ...thSt('qty'), display: 'inline-flex', alignItems: 'center', justifyContent: 'flex-end', width: '100%' }}>Cant. <SortArrow col="qty" /></span>
                </th>
                <th style={{ textAlign: 'right', padding: '0 0 8px 16px', width: 90 }} onClick={() => toggleSort('revenue')}>
                  <span style={{ ...thSt('revenue'), display: 'inline-flex', alignItems: 'center', justifyContent: 'flex-end', width: '100%' }}>Venta <SortArrow col="revenue" /></span>
                </th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((p, i) => (
                <tr key={p.name} style={{ background: i % 2 === 0 ? 'transparent' : 'var(--sunk)' }}>
                  <td style={{ padding: '7px 8px 7px 0', fontSize: '0.84rem', fontWeight: 600, color: 'var(--ink)', maxWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <span style={{ flexShrink: 0, width: 20, height: 20, borderRadius: 6, background: i < 3 ? 'var(--amber-tint)' : 'var(--sunk)', color: i < 3 ? 'var(--amber)' : 'var(--ink-3)', fontSize: '0.65rem', fontWeight: 800, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>{i + 1}</span>
                      {p.name}
                    </span>
                  </td>
                  <td style={{ padding: '7px 0 7px 8px', fontSize: '0.84rem', fontWeight: 800, color: 'var(--ink)', textAlign: 'right', whiteSpace: 'nowrap' }}>{p.qty} u.</td>
                  <td style={{ padding: '7px 0 7px 16px', fontSize: '0.84rem', fontWeight: 800, color: p.revenue > 0 ? 'var(--ink)' : 'var(--ink-4)', textAlign: 'right', whiteSpace: 'nowrap' }}>
                    {p.revenue > 0 ? clp(p.revenue) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  )
}

function minLabel(m: number | null): string {
  if (m == null) return '—'
  if (m < 60) return `${m} min`
  return `${Math.floor(m / 60)}h ${m % 60}min`
}

function timeColor(m: number): string {
  if (m <= 30) return GREEN
  if (m <= 45) return BLUE
  if (m <= 60) return 'var(--amber)'
  return '#ef4444'
}

// ── Helpers de formato ───────────────────────────────────────────
function fmtTime(iso: string | null): string {
  if (!iso) return '—'
  return new Intl.DateTimeFormat('es-CL', { timeZone: 'America/Santiago', hour: '2-digit', minute: '2-digit' }).format(new Date(iso))
}
function fmtDateTime(iso: string | null): string {
  if (!iso) return '—'
  return new Intl.DateTimeFormat('es-CL', { timeZone: 'America/Santiago', hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' }).format(new Date(iso))
}
function diffMin(a: string | null, b: string | null): string {
  if (!a || !b) return '—'
  const d = Math.round((new Date(b).getTime() - new Date(a).getTime()) / 60000)
  if (d < 0) return '—'
  return d < 60 ? `${d} min` : `${Math.floor(d / 60)}h ${d % 60}min`
}

// ── Modal detalle de pedido delivery ─────────────────────────────
function DeliveryOrderModal({ order, restaurantId, onClose }: { order: DeliveryTimeRow; restaurantId: string; onClose: () => void }) {
  const clpF = (n: number) => '$' + Math.round(n || 0).toLocaleString('es-CL')
  const items = Array.isArray(order.items) ? order.items as Record<string, any>[] : []
  const lines = items.filter(it => it && typeof it === 'object' && !it.isExtra && it.referenceLine == null)

  const timelineSteps = [
    { label: 'Pedido recibido', ts: order.createdAt, color: '#64748b' },
    { label: 'Listo para despacho', ts: order.readyAt, color: '#16a34a' },
    { label: 'En reparto', ts: order.dispatchedAt, color: '#3b82f6' },
    { label: 'Entregado', ts: order.deliveredAt, color: '#7c3aed' },
  ]

  return (
    <div
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.55)', zIndex: 2000, display: 'flex', alignItems: 'flex-end', justifyContent: 'center', padding: '0 0 0 0' }}
      className="delivery-modal-backdrop"
      onClick={onClose}
    >
      <style>{`
        @media (min-width: 600px) {
          .delivery-modal-backdrop { align-items: center !important; padding: 24px !important; }
          .delivery-modal-sheet { border-radius: 20px !important; max-height: 88dvh !important; }
        }
      `}</style>
      <div
        onClick={e => e.stopPropagation()}
        className="delivery-modal-sheet"
        style={{
          width: '100%', maxWidth: 520, maxHeight: '92dvh', overflowY: 'auto',
          background: 'var(--surface)', borderRadius: '20px 20px 0 0',
          padding: '20px 20px 32px', boxSizing: 'border-box',
          display: 'flex', flexDirection: 'column', gap: 20,
        }}
      >
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
          <div>
            <div style={{ fontFamily: F, fontWeight: 800, fontSize: 18, color: 'var(--ink)' }}>
              {order.ref ? `#${order.ref}` : 'Pedido'} · {order.name || 'Cliente'}
            </div>
            <div style={{ fontFamily: F, fontSize: 13, color: 'var(--ink-3)', marginTop: 3 }}>
              {fmtDateTime(order.createdAt)}{order.vendorName ? ` · ${order.vendorName}` : ''}
            </div>
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--ink-3)', padding: 4, lineHeight: 0, flexShrink: 0 }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M18 6L6 18M6 6l12 12"/></svg>
          </button>
        </div>

        {/* Info cliente */}
        <div style={{ background: 'var(--sunk)', borderRadius: 12, padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 6 }}>
          {order.addressLine && (
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" style={{ color: 'var(--ink-3)', flexShrink: 0, marginTop: 1 }}><path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5S10.62 6.5 12 6.5s2.5 1.12 2.5 2.5S13.38 11.5 12 11.5z"/></svg>
              <span style={{ fontFamily: F, fontSize: 13.5, color: 'var(--ink-2)' }}>{order.addressLine}</span>
            </div>
          )}
          {order.phone && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" style={{ color: 'var(--ink-3)', flexShrink: 0 }}><path d="M6.6 10.8a15 15 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11 11 0 0 0 3.5.56 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.3a1 1 0 0 1 1 1 11 11 0 0 0 .56 3.5 1 1 0 0 1-.25 1z"/></svg>
              <a href={`tel:${order.phone}`} style={{ fontFamily: F, fontSize: 13.5, color: 'var(--ink-2)', textDecoration: 'none' }}>{order.phone}</a>
            </div>
          )}
        </div>

        {/* Montos */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
          {[
            { label: 'Total', value: clpF(order.totalAmount) },
            { label: 'Delivery', value: clpF(order.deliveryFee) },
            { label: 'Propina', value: clpF(order.tipAmount) },
          ].map(s => (
            <div key={s.label} style={{ background: 'var(--sunk)', borderRadius: 10, padding: '10px 12px' }}>
              <div style={{ fontFamily: F, fontSize: 11, fontWeight: 700, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '.05em', marginBottom: 3 }}>{s.label}</div>
              <div style={{ fontFamily: F, fontSize: 15, fontWeight: 800, color: 'var(--ink)' }}>{s.value}</div>
            </div>
          ))}
        </div>

        {/* Ítems */}
        {lines.length > 0 && (
          <div>
            <div style={{ fontFamily: F, fontSize: 11, fontWeight: 700, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 8 }}>Productos</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              {lines.map((it, i) => {
                const name = String(it.productName ?? it.name ?? it.dishName ?? it.title ?? '').trim()
                const qty = Number(it.quantity ?? it.qty ?? 1)
                const price = Number(it.amountAfterTax ?? it.unitPriceAfterTax ?? it.unitPrice ?? it.price ?? 0)
                return (
                  <div key={i} style={{ display: 'flex', alignItems: 'baseline', gap: 8, padding: '5px 0', borderBottom: '1px solid var(--line)' }}>
                    <span style={{ fontFamily: F, fontWeight: 700, fontSize: 13, color: 'var(--ink-3)', minWidth: 20 }}>{qty}×</span>
                    <span style={{ fontFamily: F, fontSize: 13.5, color: 'var(--ink)', flex: 1 }}>{name || '—'}</span>
                    {price > 0 && <span style={{ fontFamily: F, fontSize: 13, color: 'var(--ink-2)', flexShrink: 0 }}>{clpF(price)}</span>}
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {/* Timeline de etapas */}
        <div>
          <div style={{ fontFamily: F, fontSize: 11, fontWeight: 700, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 10 }}>Timeline</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
            {timelineSteps.map((step, i) => {
              const done = !!step.ts
              const isLast = i === timelineSteps.length - 1
              const nextTs = timelineSteps[i + 1]?.ts ?? null
              const dur = done && nextTs ? diffMin(step.ts, nextTs) : null
              return (
                <div key={i} style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
                  {/* dot + line */}
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: 20, flexShrink: 0 }}>
                    <div style={{ width: 10, height: 10, borderRadius: '50%', background: done ? step.color : 'var(--line-strong)', flexShrink: 0, marginTop: 4 }} />
                    {!isLast && <div style={{ width: 2, flex: 1, minHeight: 24, background: done && nextTs ? step.color + '40' : 'var(--line)', marginTop: 2 }} />}
                  </div>
                  <div style={{ flex: 1, paddingBottom: isLast ? 0 : 16, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <span style={{ fontFamily: F, fontSize: 13.5, fontWeight: done ? 700 : 400, color: done ? 'var(--ink)' : 'var(--ink-4)' }}>{step.label}</span>
                      <span style={{ fontFamily: 'var(--mono)', fontSize: 13, color: done ? 'var(--ink-2)' : 'var(--ink-4)', flexShrink: 0 }}>{fmtTime(step.ts)}</span>
                    </div>
                    {dur && <div style={{ fontFamily: F, fontSize: 12, color: 'var(--ink-3)', marginTop: 2 }}>↓ {dur} hasta siguiente etapa</div>}
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        {/* Tiempos resumen */}
        {(order.prepMin != null || order.transitMin != null || order.totalMin != null) && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
            {[
              { label: 'Preparación', value: order.prepMin != null ? minLabel(order.prepMin) : '—', color: BLUE },
              { label: 'Tránsito', value: order.transitMin != null ? minLabel(order.transitMin) : '—', color: PURPLE },
              { label: 'Total', value: order.totalMin != null ? minLabel(order.totalMin) : '—', color: order.totalMin != null ? timeColor(order.totalMin) : 'var(--ink-3)' },
            ].map(s => (
              <div key={s.label} style={{ background: 'var(--sunk)', borderRadius: 10, padding: '10px 12px', borderLeft: `3px solid ${s.color}` }}>
                <div style={{ fontFamily: F, fontSize: 11, fontWeight: 700, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '.05em', marginBottom: 3 }}>{s.label}</div>
                <div style={{ fontFamily: F, fontSize: 15, fontWeight: 800, color: 'var(--ink)' }}>{s.value}</div>
              </div>
            ))}
          </div>
        )}

        {/* Delifast tracking (historial, sin live poll) */}
        {order.delifastVentaId && (
          <div>
            <div style={{ fontFamily: F, fontSize: 11, fontWeight: 700, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 8 }}>Delifast</div>
            <DelifastTracking restaurantId={restaurantId} posOrderId={order.orderId} live={false} />
          </div>
        )}
      </div>
    </div>
  )
}

// ── Gráfico de costo delivery por día ──────────────────────────────
function DeliveryCostChart({ orders, selectedDate, onDateClick }: {
  orders: DeliveryTimeRow[]; selectedDate: string | null; onDateClick: (date: string) => void
}) {
  const toChileDate = (iso: string) =>
    new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date(iso))
  const byDay = new Map<string, number>()
  for (const o of orders) {
    if (!o.createdAt || !o.deliveryFee) continue
    const day = toChileDate(o.createdAt)
    byDay.set(day, (byDay.get(day) ?? 0) + o.deliveryFee)
  }
  const days = Array.from(byDay.entries()).sort((a, b) => a[0].localeCompare(b[0]))
  if (days.length < 1) return null
  const maxFee = Math.max(1, ...days.map(d => d[1]))
  const totalDelivery = orders.reduce((s, o) => s + (o.deliveryFee || 0), 0)

  return (
    <Card>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 10 }}>
        <span style={{ fontFamily: F, fontSize: '0.88rem', fontWeight: 800, color: 'var(--ink)' }}>Costo delivery por día</span>
        {totalDelivery > 0 && <span style={{ fontFamily: F, fontSize: '0.76rem', fontWeight: 800, color: 'var(--ink-2)' }}>{clp(totalDelivery)} total</span>}
      </div>
      {selectedDate && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 10 }}>
          <span style={{ fontFamily: F, fontSize: '0.74rem', fontWeight: 700, color: BLUE }}>
            Filtrando: {new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'long', timeZone: 'America/Santiago' }).format(new Date(selectedDate + 'T12:00:00'))}
          </span>
          <button onClick={() => onDateClick('')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--ink-3)', padding: 0, lineHeight: 0, fontSize: 14 }}>✕</button>
        </div>
      )}
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6, height: 145, overflowX: 'auto', overflowY: 'hidden', paddingTop: 22 }}>
        {days.map(([date, fee]) => {
          const pct = Math.max(4, Math.round((fee / maxFee) * 100))
          const d = new Date(date + 'T12:00:00')
          const dayLabel = new Intl.DateTimeFormat('es-CL', { weekday: 'short', timeZone: 'America/Santiago' }).format(d)
          const dateLabel = new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'short', timeZone: 'America/Santiago' }).format(d)
          const isActive = selectedDate === date
          return (
            <div key={date} onClick={() => onDateClick(isActive ? '' : date)}
              style={{ flex: '1 0 44px', minWidth: 44, display: 'flex', flexDirection: 'column', alignItems: 'center', height: '100%', cursor: 'pointer' }}
              title={`${dayLabel} ${dateLabel} · ${clp(fee)}`}>
              <div style={{ flex: 1, width: '100%', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
                <div style={{
                  position: 'relative', width: '70%', maxWidth: 32, height: `${pct}%`, minHeight: 4,
                  background: isActive ? `linear-gradient(180deg,${BLUE},${BLUE}cc)` : `linear-gradient(180deg,${BLUE}99,${BLUE}66)`,
                  borderRadius: '4px 4px 0 0',
                  outline: isActive ? `2px solid ${BLUE}` : 'none', outlineOffset: 2,
                  transition: 'background .15s',
                }}>
                  <span style={{ position: 'absolute', bottom: '100%', marginBottom: 3, left: '50%', transform: 'translateX(-50%)', fontFamily: F, fontSize: '0.65rem', fontWeight: 700, color: isActive ? BLUE : 'var(--ink-2)', whiteSpace: 'nowrap' }}>{clpShort(fee)}</span>
                </div>
              </div>
              <span style={{ fontFamily: F, fontSize: '0.72rem', color: isActive ? BLUE : 'var(--ink)', marginTop: 3, whiteSpace: 'nowrap', fontWeight: 700, textTransform: 'capitalize' }}>{dayLabel}</span>
              <span style={{ fontFamily: F, fontSize: '0.64rem', color: isActive ? BLUE : 'var(--ink-3)', whiteSpace: 'nowrap', fontWeight: isActive ? 700 : 400 }}>{dateLabel}</span>
            </div>
          )
        })}
      </div>
    </Card>
  )
}

// ── Gráfico de tiempos de entrega ───────────────────────────────────
function DeliveryTimesChart({ orders }: { orders: DeliveryTimeRow[] }) {
  const completed = orders.filter(o => o.totalMin != null && o.totalMin > 0 && o.totalMin < 240)
  if (completed.length === 0) return null

  const avgTotal = Math.round(completed.reduce((s, o) => s + o.totalMin!, 0) / completed.length)

  function dotColor(min: number) {
    if (min <= 30) return '#16a34a'
    if (min <= 45) return BLUE
    if (min <= 60) return '#f59e0b'
    return '#ef4444'
  }

  // ── Distribución ─────────────────────────────────────────────────
  const BUCKETS = [
    { label: '≤ 30m', max: 30, color: '#16a34a' },
    { label: '31–45m', max: 45, color: BLUE },
    { label: '46–60m', max: 60, color: '#f59e0b' },
    { label: '61–90m', max: 90, color: '#f97316' },
    { label: '> 90m',  max: Infinity, color: '#ef4444' },
  ]
  const bucketCounts = BUCKETS.map((b, i) => {
    const prev = i === 0 ? 0 : BUCKETS[i - 1].max
    return { ...b, count: completed.filter(o => o.totalMin! > prev && o.totalMin! <= b.max).length }
  })
  const maxCount = Math.max(1, ...bucketCounts.map(b => b.count))
  const distH = 110

  return (
    <Card style={{ padding: '14px 14px 12px' }}>
      {/* Distribución */}
      <div>
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8, height: distH, padding: '0 4px' }}>
          {bucketCounts.map(b => {
            const pct = b.count > 0 ? Math.max(8, Math.round((b.count / maxCount) * (distH - 24))) : 0
            const pctOfTotal = completed.length > 0 ? Math.round((b.count / completed.length) * 100) : 0
            return (
              <div key={b.label} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', height: '100%', justifyContent: 'flex-end', gap: 4 }}>
                {b.count > 0 && <span style={{ fontFamily: F, fontSize: 10, fontWeight: 700, color: b.color }}>{pctOfTotal}%</span>}
                {b.count === 0 && <span style={{ fontFamily: F, fontSize: 9, color: 'var(--ink-4)' }}>0</span>}
                <div style={{ width: '70%', height: b.count > 0 ? pct : 3, background: b.count > 0 ? b.color : 'var(--line)', borderRadius: '4px 4px 0 0', opacity: b.count > 0 ? .85 : 1 }} />
              </div>
            )
          })}
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 6, padding: '0 4px' }}>
          {bucketCounts.map(b => (
            <div key={b.label} style={{ flex: 1, textAlign: 'center' }}>
              <div style={{ fontFamily: F, fontSize: 9.5, fontWeight: 700, color: b.color, whiteSpace: 'nowrap' }}>{b.label}</div>
              <div style={{ fontFamily: F, fontSize: 10, color: 'var(--ink-3)', fontWeight: 600 }}>{b.count} ped.</div>
            </div>
          ))}
        </div>
      </div>
    </Card>
  )
}

// ── Tabla de tiempos de entrega ─────────────────────────────────────
const PAGE_SIZE = 10
type SortCol = 'ref' | 'prep' | 'transit' | 'total' | 'delivery'

function DeliveryTimesSection({ dt, restaurantId, selectedDate, onDateClick }: {
  dt: DeliveryTimes; restaurantId: string; selectedDate: string | null; onDateClick: (date: string) => void
}) {
  const [selected, setSelected] = useState<DeliveryTimeRow | null>(null)
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const [sortCol, setSortCol] = useState<SortCol | null>(null)
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc')

  // Reset page whenever filter/sort changes
  useEffect(() => { setPage(0) }, [search, selectedDate, sortCol, sortDir])

  if (dt.count === 0) return (
    <Card>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 8 }}>
        <span style={{ fontFamily: F, fontSize: '0.88rem', fontWeight: 800, color: 'var(--ink)' }}>Detalle deliverys</span>
        <span style={{ fontFamily: F, fontSize: '0.68rem', color: 'var(--ink-3)' }}>Delivery</span>
      </div>
      <p style={{ fontFamily: F, color: 'var(--ink-3)', textAlign: 'center', padding: '20px 0', fontSize: '0.82rem' }}>Sin entregas completadas en el período.</p>
    </Card>
  )

  // Filter + sort
  const q = search.trim().toLowerCase()
  const filtered = (() => {
    let rows = dt.orders
    if (selectedDate) rows = rows.filter(o => o.createdAt?.startsWith(selectedDate))
    if (q) rows = rows.filter(o =>
      (o.name || '').toLowerCase().includes(q) ||
      (o.ref || '').toLowerCase().includes(q)
    )
    if (!sortCol) return rows
    return [...rows].sort((a, b) => {
      let va: number | string | null = null
      let vb: number | string | null = null
      if (sortCol === 'ref') { va = a.ref || ''; vb = b.ref || '' }
      else if (sortCol === 'prep') { va = a.prepMin ?? 999999; vb = b.prepMin ?? 999999 }
      else if (sortCol === 'transit') { va = a.transitMin ?? 999999; vb = b.transitMin ?? 999999 }
      else if (sortCol === 'total') { va = a.totalMin ?? 999999; vb = b.totalMin ?? 999999 }
      else if (sortCol === 'delivery') { va = a.deliveryFee ?? 0; vb = b.deliveryFee ?? 0 }
      if (typeof va === 'string') return sortDir === 'asc' ? va.localeCompare(vb as string) : (vb as string).localeCompare(va)
      return sortDir === 'asc' ? (va as number) - (vb as number) : (vb as number) - (va as number)
    })
  })()

  const totalPages = Math.ceil(filtered.length / PAGE_SIZE)
  const pageRows = filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE)

  const toggleSort = (col: SortCol) => {
    if (sortCol === col) setSortDir(d => d === 'asc' ? 'desc' : 'asc')
    else { setSortCol(col); setSortDir('asc') }
  }

  const SortIcon = ({ col }: { col: SortCol }) => (
    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"
      style={{ opacity: sortCol === col ? 1 : 0.3, flexShrink: 0 }}>
      {sortCol === col && sortDir === 'asc'
        ? <path d="M12 5l-7 7h14zM12 19V11" />
        : sortCol === col && sortDir === 'desc'
        ? <path d="M12 19l7-7H5zM12 5v8" />
        : <path d="M12 5l-4 4h8zM12 19l-4-4h8z" />}
    </svg>
  )

  // KPIs computed from filtered rows when a date filter is active
  const avg = (arr: number[]) => arr.length > 0 ? Math.round(arr.reduce((s, v) => s + v, 0) / arr.length) : null
  const filteredCompleted = filtered.filter(o => o.totalMin != null)
  const kpiAvgTotal = selectedDate ? avg(filteredCompleted.map(o => o.totalMin!)) : dt.avgTotal
  const kpiAvgPrep  = selectedDate ? avg(filtered.filter(o => o.prepMin != null).map(o => o.prepMin!)) : dt.avgPrep
  const kpiAvgTransit = selectedDate ? avg(filtered.filter(o => o.transitMin != null).map(o => o.transitMin!)) : dt.avgTransit
  const kpiCostoTotal = filtered.reduce((s, o) => s + (o.deliveryFee || 0), 0)

  return (
    <Card>
      <div style={{ marginBottom: 12 }} />

      {/* KPI summary pills */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, marginBottom: 14 }}>
        {[
          { label: 'Costo total', value: kpiCostoTotal > 0 ? clp(kpiCostoTotal) : '—', color: '#10b981' },
          { label: 'Promedio total', value: minLabel(kpiAvgTotal), color: kpiAvgTotal != null ? timeColor(kpiAvgTotal) : 'var(--ink-3)' },
          { label: 'Preparación', value: minLabel(kpiAvgPrep), color: BLUE },
          { label: 'En tránsito', value: minLabel(kpiAvgTransit), color: PURPLE },
        ].map(s => (
          <div key={s.label} style={{ background: 'var(--sunk)', borderRadius: 10, padding: '10px 8px', borderLeft: `3px solid ${s.color}` }}>
            <div style={{ fontFamily: F, fontSize: '0.6rem', fontWeight: 700, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '.05em', marginBottom: 4 }}>{s.label}</div>
            <div style={{ fontFamily: F, fontSize: '1rem', fontWeight: 900, color: 'var(--ink)' }}>{s.value}</div>
          </div>
        ))}
      </div>

      {/* Buscador */}
      <div style={{ position: 'relative', marginBottom: 12 }}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
          style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--ink-3)', pointerEvents: 'none' }}>
          <circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/>
        </svg>
        <input
          value={search} onChange={e => setSearch(e.target.value)}
          placeholder="Buscar por nombre o nro. de pedido…"
          style={{ width: '100%', boxSizing: 'border-box', padding: '7px 10px 7px 30px', borderRadius: 8, border: '1px solid var(--line)', background: 'var(--sunk)', color: 'var(--ink)', fontFamily: F, fontSize: '0.8rem', outline: 'none' }}
        />
        {search && (
          <button onClick={() => setSearch('')} style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--ink-3)', padding: 0, lineHeight: 0, fontSize: 14 }}>✕</button>
        )}
      </div>

      {/* Filtro activo de fecha */}
      {selectedDate && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 10 }}>
          <span style={{ fontFamily: F, fontSize: '0.74rem', fontWeight: 700, color: BLUE, background: `${BLUE}18`, border: `1px solid ${BLUE}40`, borderRadius: 999, padding: '3px 10px' }}>
            {new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'long', timeZone: 'America/Santiago' }).format(new Date(selectedDate + 'T12:00:00'))}
          </span>
          <button onClick={() => onDateClick('')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--ink-3)', padding: 0, lineHeight: 0, fontSize: 14 }}>✕</button>
        </div>
      )}

      {/* Tabla */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
        {/* header sortable */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 52px 60px 52px 60px', gap: 8, padding: '4px 6px', marginBottom: 2 }}>
          {([['ref', 'Pedido', 'left'], ['prep', 'Prep.', 'right'], ['transit', 'Tránsito', 'right'], ['total', 'Total', 'right'], ['delivery', 'Delivery', 'right']] as [SortCol, string, string][]).map(([col, label, align]) => (
            <button key={col} onClick={() => toggleSort(col)} style={{ display: 'flex', alignItems: 'center', gap: 3, justifyContent: align === 'right' ? 'flex-end' : 'flex-start', background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}>
              <span style={{ fontFamily: F, fontSize: '0.64rem', fontWeight: 700, color: sortCol === col ? 'var(--ink)' : 'var(--ink-3)', textTransform: 'uppercase' }}>{label}</span>
              <SortIcon col={col} />
            </button>
          ))}
        </div>

        {pageRows.length === 0 ? (
          <div style={{ fontFamily: F, fontSize: '0.8rem', color: 'var(--ink-3)', textAlign: 'center', padding: '20px 0' }}>Sin resultados</div>
        ) : pageRows.map((o, i) => (
          <div key={o.orderId || i} onClick={() => setSelected(o)}
            style={{ display: 'grid', gridTemplateColumns: '1fr 52px 60px 52px 60px', gap: 8, padding: '8px 6px', borderRadius: 8, background: i % 2 === 0 ? 'transparent' : 'var(--sunk)', cursor: 'pointer' }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                <span style={{ fontFamily: F, fontSize: '0.76rem', fontWeight: 700, color: 'var(--ink-3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {o.ref ? `#${o.ref}` : '—'}
                </span>
                {o.createdAt && (
                  <span style={{ fontFamily: F, fontSize: '0.68rem', color: 'var(--ink-4)', whiteSpace: 'nowrap', flexShrink: 0 }}>
                    {new Date(o.createdAt).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Santiago' })}
                  </span>
                )}
              </div>
              {o.name && <span style={{ fontFamily: F, fontSize: '0.88rem', fontWeight: 800, color: 'var(--ink)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', display: 'block', marginTop: 1 }}>{o.name}</span>}
            </div>
            <span style={{ fontFamily: F, fontSize: '0.8rem', fontWeight: 600, color: 'var(--ink-2)', textAlign: 'right', alignSelf: 'center' }}>{o.prepMin != null ? `${o.prepMin}m` : '—'}</span>
            <span style={{ fontFamily: F, fontSize: '0.8rem', fontWeight: 600, color: 'var(--ink-2)', textAlign: 'right', alignSelf: 'center' }}>{o.transitMin != null ? `${o.transitMin}m` : '—'}</span>
            <span style={{ fontFamily: F, fontSize: '0.8rem', fontWeight: 800, color: o.totalMin != null ? timeColor(o.totalMin) : 'var(--ink-3)', textAlign: 'right', alignSelf: 'center' }}>{o.totalMin != null ? `${o.totalMin}m` : '—'}</span>
            <span style={{ fontFamily: F, fontSize: '0.8rem', fontWeight: 600, color: 'var(--ink-2)', textAlign: 'right', alignSelf: 'center' }}>{o.deliveryFee > 0 ? clp(o.deliveryFee) : '—'}</span>
          </div>
        ))}

        {/* Fila total */}
        {kpiCostoTotal > 0 && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 52px 60px 52px 60px', gap: 8, padding: '8px 6px', borderTop: '1px solid var(--line)', marginTop: 4 }}>
            <span style={{ fontFamily: F, fontSize: '0.76rem', fontWeight: 700, color: 'var(--ink)' }}>
              {selectedDate || q ? `Total filtrado (${filtered.length})` : `Total (${filtered.length})`}
            </span>
            <span /><span /><span />
            <span style={{ fontFamily: F, fontSize: '0.82rem', fontWeight: 900, color: 'var(--ink)', textAlign: 'right' }}>{clp(kpiCostoTotal)}</span>
          </div>
        )}
      </div>

      {/* Paginador */}
      {totalPages > 1 && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 14 }}>
          <button onClick={() => setPage(p => Math.max(0, p - 1))} disabled={page === 0}
            style={{ background: 'none', border: '1px solid var(--line)', borderRadius: 8, padding: '5px 10px', cursor: page === 0 ? 'default' : 'pointer', color: page === 0 ? 'var(--ink-4)' : 'var(--ink)', fontFamily: F, fontSize: '0.8rem' }}>‹ Anterior</button>
          <span style={{ fontFamily: F, fontSize: '0.76rem', color: 'var(--ink-3)' }}>
            {page + 1} / {totalPages} · {filtered.length} resultados
          </span>
          <button onClick={() => setPage(p => Math.min(totalPages - 1, p + 1))} disabled={page >= totalPages - 1}
            style={{ background: 'none', border: '1px solid var(--line)', borderRadius: 8, padding: '5px 10px', cursor: page >= totalPages - 1 ? 'default' : 'pointer', color: page >= totalPages - 1 ? 'var(--ink-4)' : 'var(--ink)', fontFamily: F, fontSize: '0.8rem' }}>Siguiente ›</button>
        </div>
      )}

      {selected && (
        <div
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.55)', zIndex: 2000, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}
          className="delivery-modal-backdrop"
          onClick={() => setSelected(null)}
        >
          <style>{`
            @media (min-width: 600px) {
              .delivery-modal-backdrop { align-items: center !important; padding: 24px !important; }
              .delivery-modal-sheet { border-radius: 20px !important; max-height: 88dvh !important; }
            }
          `}</style>
          <div
            onClick={e => e.stopPropagation()}
            className="delivery-modal-sheet"
            style={{ width: '100%', maxWidth: 520, maxHeight: '92dvh', background: 'var(--surface)', borderRadius: '20px 20px 0 0', display: 'flex', flexDirection: 'column', overflow: 'hidden', boxShadow: '0 -4px 32px rgba(0,0,0,.18)' }}
          >
            <PastOrderDetail order={rowToPastOrder(selected)} restaurantId={restaurantId} onClose={() => setSelected(null)} />
          </div>
        </div>
      )}
    </Card>
  )
}

// ── Métodos de pago ───────────────────────────────────────────────
function PaymentMethodsSection({ methods, total }: { methods: PaymentMethod[]; total: number }) {
  if (!methods || methods.length === 0) return null
  const palette = ['var(--amber)', GREEN, BLUE, PURPLE, '#ef4444', '#0ea5e9']
  return (
    <Card>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 14 }}>
        <span style={{ fontFamily: F, fontSize: '0.88rem', fontWeight: 800, color: 'var(--ink)' }}>Métodos de pago</span>
        <span style={{ fontFamily: F, fontSize: '0.68rem', color: 'var(--ink-3)' }}>{methods.reduce((s, m) => s + m.count, 0)} pedidos</span>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {methods.map((m, i) => {
          const pct = total > 0 ? Math.round((m.count / methods.reduce((s, x) => s + x.count, 0)) * 100) : 0
          const color = palette[i % palette.length]
          return (
            <div key={m.method}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 4 }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontFamily: F, fontSize: '0.84rem', fontWeight: 600, color: 'var(--ink)' }}>
                  <span style={{ width: 8, height: 8, borderRadius: 2, background: color, flexShrink: 0 }} />
                  {m.label}
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'baseline', gap: 6, flexShrink: 0 }}>
                  <span style={{ fontFamily: 'var(--mono)', fontSize: '0.84rem', fontWeight: 800, color: 'var(--ink)' }}>{clp(m.amount)}</span>
                  <span style={{ fontFamily: F, fontSize: '0.68rem', fontWeight: 500, color: 'var(--ink-3)' }}>{m.count} ped. ({pct}%)</span>
                </span>
              </div>
              <div style={{ height: 6, borderRadius: 999, background: 'var(--line)', overflow: 'hidden' }}>
                <div style={{ width: `${pct}%`, height: '100%', background: color, borderRadius: 999, transition: 'width .3s' }} />
              </div>
            </div>
          )
        })}
      </div>
    </Card>
  )
}

// ── Cancelaciones ─────────────────────────────────────────────────
function CancellationsSection({ data }: { data: CancellationData }) {
  if (data.count === 0) return null
  const rateColor = data.rate <= 5 ? GREEN : data.rate <= 15 ? 'var(--amber)' : '#ef4444'
  return (
    <Card>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 12 }}>
        <span style={{ fontFamily: F, fontSize: '0.88rem', fontWeight: 800, color: 'var(--ink)' }}>Cancelaciones</span>
        <span style={{ fontFamily: F, fontSize: '0.68rem', fontWeight: 700, color: rateColor, background: rateColor + '18', padding: '2px 8px', borderRadius: 999 }}>{data.rate}% tasa</span>
      </div>
      <div style={{ display: 'flex', gap: 8, marginBottom: data.reasons.length > 0 ? 14 : 0 }}>
        <div style={{ flex: 1, background: 'var(--sunk)', borderRadius: 10, padding: '10px 14px', borderLeft: `3px solid ${rateColor}` }}>
          <div style={{ fontFamily: F, fontSize: '0.64rem', fontWeight: 700, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '.05em', marginBottom: 4 }}>Cancelados</div>
          <div style={{ fontFamily: F, fontSize: '1.2rem', fontWeight: 900, color: 'var(--ink)' }}>{data.count}</div>
        </div>
      </div>
      {data.reasons.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ fontFamily: F, fontSize: '0.64rem', fontWeight: 700, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 2 }}>Motivos</div>
          {data.reasons.map((r, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '6px 10px', background: 'var(--sunk)', borderRadius: 8 }}>
              <span style={{ fontFamily: F, fontSize: '0.8rem', color: 'var(--ink-2)' }}>{r.reason}</span>
              <span style={{ fontFamily: F, fontSize: '0.8rem', fontWeight: 700, color: 'var(--ink)' }}>{r.count}</span>
            </div>
          ))}
        </div>
      )}
    </Card>
  )
}

// ── Satisfacción / NPS ────────────────────────────────────────────
interface SurveyAvg { id: string; text: string; avg: number; count: number }
interface SurveyResp {
  id: string
  orderId?: string | null
  orderNumber?: string | null
  orderTotal?: number | null
  orderType?: string | null
  orderItems?: string[]
  orderCreatedAt?: string | null
  customerName: string | null
  customerPhone?: string | null
  comment: string | null
  createdAt: string
  answers: { id: string; text: string; v: number }[]
}

function StarBar({ avg }: { avg: number }) {
  const stars = [1, 2, 3, 4, 5]
  return (
    <div style={{ display: 'inline-flex', gap: 2 }}>
      {stars.map(s => (
        <svg key={s} width="12" height="12" viewBox="0 0 24 24" fill={s <= Math.round(avg) ? 'var(--amber)' : 'none'} stroke="var(--amber)" strokeWidth="2">
          <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
        </svg>
      ))}
    </div>
  )
}

function SatisfaccionSection({ restaurantId, allBranches, onViewAll }: { restaurantId: string; allBranches?: BranchInfo[]; onViewAll?: () => void }) {
  const [averages, setAverages] = useState<SurveyAvg[]>([])
  const [responses, setResponses] = useState<SurveyResp[]>([])
  const [loaded, setLoaded] = useState(false)
  const [detailOrder, setDetailOrder] = useState<PastOrder | null>(null)
  const [loadingOrder, setLoadingOrder] = useState(false)

  useEffect(() => {
    const branchIds = allBranches?.map(b => b.id).join(',') ?? ''
    const params = new URLSearchParams({ restaurantId })
    if (branchIds) params.set('branchIds', branchIds)
    fetch(`/api/panel/ecommerce/survey/responses?${params}`)
      .then(r => r.ok ? r.json() : null)
      .then(d => { if (d && d.total > 0) { setAverages(d.averages); setResponses(d.responses) } })
      .finally(() => setLoaded(true))
  }, [restaurantId, allBranches])

  if (!loaded || averages.length === 0 || averages.every(a => a.count === 0)) return null

  const withData = averages.filter(a => a.count > 0)
  const overall = withData.reduce((s, a) => s + a.avg, 0) / (withData.length || 1)
  const lastComments = responses.filter(r => r.comment).slice(0, 5)

  function handleCommentClick(resp: SurveyResp) {
    if (!resp.orderId || !resp.customerPhone) return
    setLoadingOrder(true)
    fetch(`/api/panel/ecommerce/pos-orders/customer?restaurantId=${restaurantId}&phone=${encodeURIComponent(resp.customerPhone)}`, { cache: 'no-store' })
      .then(r => r.ok ? r.json() : null)
      .then(d => {
        if (d?.orders) {
          const found = d.orders.find((o: any) => o.id === resp.orderId)
          if (found) setDetailOrder(found as PastOrder)
        }
      })
      .catch(() => {})
      .finally(() => setLoadingOrder(false))
  }

  const branchName = allBranches && allBranches.length > 1
    ? (allBranches.find(b => b.id === restaurantId)?.branchName ?? null)
    : null

  return (
    <>
      <Card>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
          <div>
            <span style={{ fontFamily: F, fontSize: '0.88rem', fontWeight: 800, color: 'var(--ink)' }}>Satisfacción</span>
            {branchName && <span style={{ fontFamily: F, fontSize: '0.72rem', color: 'var(--ink-3)', marginLeft: 8 }}>{branchName}</span>}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <StarBar avg={overall} />
            <span style={{ fontFamily: F, fontSize: '0.84rem', fontWeight: 800, color: 'var(--ink)' }}>{overall.toFixed(1)}</span>
            <span style={{ fontFamily: F, fontSize: '0.68rem', color: 'var(--ink-3)' }}>{withData[0]?.count ?? 0} resp.</span>
            {onViewAll && (
              <button onClick={onViewAll} style={{ display: 'inline-flex', alignItems: 'center', gap: 3, padding: '4px 10px', borderRadius: 8, border: '1px solid var(--line)', background: 'var(--sunk)', cursor: 'pointer', fontFamily: F, fontSize: '0.68rem', fontWeight: 700, color: 'var(--ink-2)', flexShrink: 0 }}>
                Ver todo
                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M9 18l6-6-6-6"/></svg>
              </button>
            )}
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: lastComments.length > 0 ? 14 : 0 }}>
          {withData.map(a => (
            <div key={a.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <span style={{ fontFamily: F, fontSize: '0.78rem', color: 'var(--ink-2)', flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.text}</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                <StarBar avg={a.avg} />
                <span style={{ fontFamily: F, fontSize: '0.78rem', fontWeight: 700, color: 'var(--ink)', minWidth: 24, textAlign: 'right' }}>{a.avg.toFixed(1)}</span>
              </div>
            </div>
          ))}
        </div>
        {lastComments.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ fontFamily: F, fontSize: '0.64rem', fontWeight: 700, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 2 }}>Últimos comentarios</div>
            {lastComments.map(r => {
              const avgR = r.answers.length > 0 ? r.answers.reduce((s, a) => s + a.v, 0) / r.answers.length : null
              return (
                <div
                  key={r.id}
                  style={{ background: 'var(--sunk)', borderRadius: 10, padding: '8px 12px' }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: avgR !== null ? 4 : 0 }}>
                    {avgR !== null && <StarBar avg={avgR} />}
                    {(r.orderCreatedAt || r.createdAt) && (
                      <span style={{ fontFamily: F, fontSize: '0.62rem', color: 'var(--ink-3)', flexShrink: 0, marginLeft: 'auto' }}>
                        {new Date(r.orderCreatedAt || r.createdAt).toLocaleString('es-CL', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                      </span>
                    )}
                  </div>
                  <div style={{ fontFamily: F, fontSize: '0.76rem', color: 'var(--ink)', fontStyle: 'italic', marginBottom: 6 }}>"{r.comment}"</div>
                  {r.orderItems && r.orderItems.length > 0 && (
                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 5 }}>
                      {r.orderItems.map((item, idx) => (
                        <span key={idx} style={{ fontFamily: F, fontSize: '0.6rem', fontWeight: 600, padding: '2px 7px', borderRadius: 999, background: 'var(--surface)', border: '1px solid var(--line)', color: 'var(--ink-2)' }}>{item}</span>
                      ))}
                    </div>
                  )}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                      {r.customerName && <div style={{ fontFamily: F, fontSize: '0.64rem', color: 'var(--ink-3)' }}>— {r.customerName}</div>}
                      {(r as any).branchName && <span style={{ fontFamily: F, fontSize: '0.58rem', fontWeight: 700, padding: '1px 6px', borderRadius: 999, background: 'var(--surface)', border: '1px solid var(--line)', color: 'var(--ink-3)' }}>{(r as any).branchName}</span>}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </Card>

      {/* Detalle de pedido desde comentario de encuesta */}
      {(detailOrder || loadingOrder) && (
        <div
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.55)', zIndex: 2000, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}
          className="delivery-modal-backdrop"
          onClick={() => { setDetailOrder(null) }}
        >
          <div
            onClick={e => e.stopPropagation()}
            className="delivery-modal-sheet"
            style={{ width: '100%', maxWidth: 520, maxHeight: '92dvh', background: 'var(--surface)', borderRadius: '20px 20px 0 0', display: 'flex', flexDirection: 'column', overflow: 'hidden', boxShadow: '0 -4px 32px rgba(0,0,0,.18)' }}
          >
            {loadingOrder && !detailOrder ? (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 60, color: 'var(--ink-3)', gap: 10 }}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ animation: 'spin 1s linear infinite' }}><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>
                Cargando…
              </div>
            ) : detailOrder ? (
              <PastOrderDetail order={detailOrder} restaurantId={restaurantId} onClose={() => setDetailOrder(null)} />
            ) : null}
          </div>
        </div>
      )}
    </>
  )
}

// ── Platos: vistas vs vendidos ────────────────────────────────────
interface DishView { name: string; views: number; cartAdds: number; avgDwellMs: number | null }

type PlatosSortKey = 'sold' | 'revenue' | 'views' | 'convRate'

function PlatosSection({ restaurantId, fromDate, toDate, products, loading: reportLoading }: {
  restaurantId: string; fromDate: string; toDate: string
  products: ProductRank[]; loading: boolean
}) {
  const [dishViews, setDishViews] = useState<DishView[]>([])
  const [viewsLoading, setViewsLoading] = useState(true)
  const [sortKey, setSortKey] = useState<PlatosSortKey>('sold')
  const [sortAsc, setSortAsc] = useState(false)
  const [page, setPage] = useState(0)
  const PAGE_SIZE = 10

  useEffect(() => { setPage(0) }, [fromDate, toDate, sortKey, sortAsc, products])

  useEffect(() => {
    setViewsLoading(true)
    fetch(`/api/panel/ecommerce/pos-orders/dish-insights?restaurantId=${restaurantId}&from=${fromDate}&to=${toDate}`)
      .then(r => r.ok ? r.json() : { dishes: [] })
      .then(d => setDishViews(d.dishes || []))
      .finally(() => setViewsLoading(false))
  }, [restaurantId, fromDate, toDate])

  const loading = reportLoading || viewsLoading

  const viewMap = new Map(dishViews.map(d => [d.name.toLowerCase(), d]))

  const rows = products.map(p => {
    const v = viewMap.get(p.name.toLowerCase())
    const views = v?.views ?? 0
    return {
      name: p.name,
      sold: p.qty,
      revenue: p.revenue,
      views,
      cartAdds: v?.cartAdds ?? 0,
      convRate: views > 0 && p.qty > 0 ? Math.min(100, Math.round((p.qty / views) * 100)) : null,
    }
  })

  const soldNames = new Set(products.map(p => p.name.toLowerCase()))
  const viewOnly = dishViews.filter(d => !soldNames.has(d.name.toLowerCase())).map(d => ({
    name: d.name, sold: 0, revenue: 0, views: d.views, cartAdds: d.cartAdds, convRate: null,
  }))

  const unsorted = [...rows, ...viewOnly]
  const all = unsorted.slice().sort((a, b) => {
    const av = a[sortKey] ?? -1
    const bv = b[sortKey] ?? -1
    return sortAsc ? av - bv : bv - av
  })

  const toggleSort = (key: PlatosSortKey) => {
    if (sortKey === key) setSortAsc(x => !x)
    else { setSortKey(key); setSortAsc(false) }
  }

  if (loading) return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 60, color: 'var(--ink-3)', fontFamily: F, fontSize: '0.84rem', gap: 8 }}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ animation: 'spin 1s linear infinite' }}><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>
      Cargando…
    </div>
  )

  if (all.length === 0) return (
    <Card><p style={{ fontFamily: F, color: 'var(--ink-3)', textAlign: 'center', padding: '32px 0', fontSize: '0.84rem' }}>Sin datos en el período.</p></Card>
  )

  const hasViews = all.some(r => r.views > 0)
  const totalPages = Math.max(1, Math.ceil(all.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages - 1)
  const pageStart = safePage * PAGE_SIZE
  const pageRows = all.slice(pageStart, pageStart + PAGE_SIZE)
  const pagerBtn = (disabled: boolean): React.CSSProperties => ({
    fontFamily: F, fontSize: '0.76rem', fontWeight: 700, padding: '6px 12px', borderRadius: 8,
    border: '1px solid var(--line)', background: 'var(--surface)', color: disabled ? 'var(--ink-4)' : 'var(--ink)',
    cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.5 : 1,
  })

  const thSt = (col: PlatosSortKey): React.CSSProperties => ({
    textAlign: 'right', padding: '0 0 8px 8px', fontFamily: F, fontSize: '0.62rem', fontWeight: 700,
    color: sortKey === col ? 'var(--ink)' : 'var(--ink-3)', textTransform: 'uppercase',
    whiteSpace: 'nowrap', cursor: 'pointer', userSelect: 'none',
  })

  const SortArrow = ({ col }: { col: PlatosSortKey }) => (
    <svg width="9" height="9" viewBox="0 0 10 10" style={{ marginLeft: 2, opacity: sortKey === col ? 1 : 0.3 }}>
      {sortAsc && sortKey === col
        ? <path d="M5 2L9 8H1z" fill="currentColor"/>
        : <path d="M5 8L1 2H9z" fill="currentColor"/>}
    </svg>
  )

  return (
    <Card>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 4 }}>
        <span style={{ fontFamily: F, fontSize: '0.88rem', fontWeight: 800, color: 'var(--ink)' }}>Platos</span>
        <span style={{ fontFamily: F, fontSize: '0.68rem', color: 'var(--ink-3)' }}>{all.length} productos</span>
      </div>
      {!hasViews && (
        <p style={{ fontFamily: F, fontSize: '0.72rem', color: 'var(--ink-3)', marginBottom: 12 }}>Las vistas provienen del menú e-commerce. Si el local no usa tienda online, solo se muestran ventas POS.</p>
      )}
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontFamily: F }}>
          <thead>
            <tr>
              <th style={{ textAlign: 'left', padding: '0 8px 8px 0', fontFamily: F, fontSize: '0.62rem', fontWeight: 700, color: 'var(--ink-3)', textTransform: 'uppercase' }}>Plato</th>
              <th style={thSt('sold')} onClick={() => toggleSort('sold')}>
                <span style={{ display: 'inline-flex', alignItems: 'center' }}>Vendidos<SortArrow col="sold"/></span>
              </th>
              <th style={thSt('revenue')} onClick={() => toggleSort('revenue')}>
                <span style={{ display: 'inline-flex', alignItems: 'center' }}>Venta<SortArrow col="revenue"/></span>
              </th>
              {hasViews && <>
                <th style={thSt('views')} onClick={() => toggleSort('views')}>
                  <span style={{ display: 'inline-flex', alignItems: 'center' }}>Vistas<SortArrow col="views"/></span>
                </th>
                <th style={thSt('convRate')} onClick={() => toggleSort('convRate')}>
                  <span style={{ display: 'inline-flex', alignItems: 'center' }}>Conv.<SortArrow col="convRate"/></span>
                </th>
              </>}
            </tr>
          </thead>
          <tbody>
            {pageRows.map((r, idx) => {
              const i = pageStart + idx
              const convColor = r.convRate === null ? 'var(--ink-3)' : r.convRate >= 20 ? GREEN : r.convRate >= 10 ? 'var(--amber)' : '#ef4444'
              return (
                <tr key={r.name} style={{ background: idx % 2 === 0 ? 'transparent' : 'var(--sunk)' }}>
                  <td style={{ padding: '7px 8px 7px 0', fontSize: '0.82rem', fontWeight: 600, color: r.sold === 0 ? 'var(--ink-3)' : 'var(--ink)', width: '50%' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'flex-start', gap: 5 }}>
                      <span style={{ flexShrink: 0, marginTop: 1, width: 18, height: 18, borderRadius: 5, background: i < 3 ? 'var(--amber-tint)' : 'var(--sunk)', color: i < 3 ? 'var(--amber)' : 'var(--ink-3)', fontSize: '0.6rem', fontWeight: 800, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>{i + 1}</span>
                      {r.name}
                    </span>
                  </td>
                  <td style={{ padding: '7px 0 7px 8px', fontSize: '0.82rem', fontWeight: 800, color: r.sold > 0 ? 'var(--ink)' : 'var(--ink-4)', textAlign: 'right', whiteSpace: 'nowrap' }}>{r.sold > 0 ? `${r.sold} u.` : '—'}</td>
                  <td style={{ padding: '7px 0 7px 8px', fontSize: '0.82rem', color: r.revenue > 0 ? 'var(--ink)' : 'var(--ink-4)', textAlign: 'right', whiteSpace: 'nowrap' }}>{r.revenue > 0 ? clp(r.revenue) : '—'}</td>
                  {hasViews && <>
                    <td style={{ padding: '7px 0 7px 8px', fontSize: '0.82rem', color: r.views > 0 ? 'var(--ink-2)' : 'var(--ink-4)', textAlign: 'right', whiteSpace: 'nowrap' }}>{r.views > 0 ? r.views : '—'}</td>
                    <td style={{ padding: '7px 0 7px 8px', fontSize: '0.8rem', fontWeight: 700, color: convColor, textAlign: 'right', whiteSpace: 'nowrap' }}>
                      {r.convRate !== null ? `${r.convRate}%` : '—'}
                    </td>
                  </>}
                </tr>
              )
            })}
          </tbody>
        </table>
        {totalPages > 1 && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 12 }}>
            <button type="button" disabled={safePage === 0} onClick={() => setPage(safePage - 1)} style={pagerBtn(safePage === 0)}>‹ Anterior</button>
            <span style={{ fontFamily: F, fontSize: '0.72rem', color: 'var(--ink-3)', textAlign: 'center' }}>
              {pageStart + 1}–{pageStart + pageRows.length} de {all.length} · Pág. {safePage + 1}/{totalPages}
            </span>
            <button type="button" disabled={safePage >= totalPages - 1} onClick={() => setPage(safePage + 1)} style={pagerBtn(safePage >= totalPages - 1)}>Siguiente ›</button>
          </div>
        )}
      </div>
    </Card>
  )
}

// ── Merge arrays by key, summing numeric fields ───────────────────
function mergeByKey(items: Record<string, any>[], key: string, sumKeys: string[]): any[] {
  const map = new Map<string | number, Record<string, any>>()
  for (const item of items) {
    const k = item[key]
    if (map.has(k)) {
      const ex = map.get(k)!
      for (const sk of sumKeys) ex[sk] = (ex[sk] || 0) + (item[sk] || 0)
    } else { map.set(k, { ...item }) }
  }
  return Array.from(map.values())
}

// ── Date range picker ─────────────────────────────────────────────
function DateRangePicker({ fromDate, toDate, today, onFromChange, onToChange, onRange }: {
  fromDate: string; toDate: string; today: string
  onFromChange: (v: string) => void; onToChange: (v: string) => void
  onReset: () => void; onRefresh?: () => void
  onRange?: (from: string, to: string) => void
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

  const fmtDate = (ymd: string) =>
    new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'America/Santiago' })
      .format(new Date(ymd + 'T12:00:00Z')).replace('.', '')

  return (
    <div style={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 14, padding: '8px 10px', marginBottom: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
      {/* Rango de fechas */}
      <div style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 6 }}>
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

      {/* Preset dropdown — order:-1 en desktop lo mueve a la izquierda, en mobile va debajo centrado */}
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
                <button
                  key={p.id}
                  onClick={() => { onRange ? onRange(p.from, p.to) : (onFromChange(p.from), onToChange(p.to)); setDropOpen(false) }}
                  style={{
                    display: 'block', width: '100%', textAlign: 'left',
                    fontFamily: F, fontSize: '0.82rem', fontWeight: active ? 700 : 400,
                    color: 'var(--ink)',
                    background: active ? 'var(--sunk)' : 'transparent',
                    border: 'none', padding: '8px 14px', cursor: 'pointer',
                  }}
                >{p.label}</button>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}

// ── Histórico anual (VentaDia) ──────────────────────────────────────
interface VentaMonth {
  yearMonth: string; totalBruto: number; totalNeto: number; numOrdenes: number
  ventaMercat: number; ventaUber: number; numDias: number; avgMargen: number | null
}
interface DowStat { dow: number; avg: number; count: number }
interface HistoricoData {
  months: VentaMonth[]
  currentMonthDays: { fecha: string; totalBruto: number; ventaMercat: number; ventaUber: number }[]
  last7Total: number
  totalRows: number
}

const MONTH_LABELS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic']

function ByDayChart({ data }: { data: { ymd: string; sales: number; orders: number }[] }) {
  const [hovered, setHovered] = useState<string | null>(null)
  if (!data || data.length === 0) return (
    <Card><p style={{ fontFamily: F, color: 'var(--ink-3)', textAlign: 'center', padding: '24px 0', fontSize: '0.82rem' }}>Sin datos en el período.</p></Card>
  )
  const maxSales = Math.max(1, ...data.map(d => d.sales))
  const DOW = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb']
  const multiMonth = new Set(data.map(d => d.ymd.slice(0, 7))).size > 1
  // Show label every N bars to avoid overlap
  const labelEvery = data.length <= 15 ? 1 : data.length <= 31 ? 2 : 5
  return (
    <Card>
      <div style={{ fontFamily: F, fontSize: '0.88rem', fontWeight: 800, color: 'var(--ink)', marginBottom: 2 }}>Por día</div>
      <div style={{ fontFamily: F, fontSize: '0.72rem', color: 'var(--ink-3)', marginBottom: 18 }}>
        Venta neta con IVA
      </div>
      <div style={{ position: 'relative', overflowX: 'auto', paddingBottom: 4 }}>
        {/* Barras */}
        <div style={{ display: 'flex', gap: 2 }}>
          {data.map((d, i) => {
            const pct = d.sales > 0 ? Math.max(8, Math.round((d.sales / maxSales) * 100)) : 0
            const barH = Math.round(pct * 1.2)
            const isHovered = hovered === d.ymd
            return (
              <div key={d.ymd}
                style={{ flex: '1 0 18px', minWidth: 18, maxWidth: 40, height: 140, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end', cursor: d.sales > 0 ? 'pointer' : 'default' }}
                onMouseEnter={() => d.sales > 0 && setHovered(d.ymd)}
                onMouseLeave={() => setHovered(null)}
              >
                <div style={{
                  width: '80%', maxWidth: 28,
                  height: barH, minHeight: d.sales > 0 ? 4 : 0,
                  background: isHovered
                    ? `linear-gradient(180deg,${BLUE},${BLUE}cc)`
                    : `linear-gradient(180deg,${BLUE}bb,${BLUE}77)`,
                  borderRadius: '4px 4px 0 0',
                  transform: isHovered ? 'scaleX(1.15)' : 'scaleX(1)',
                  transformOrigin: 'bottom',
                  transition: 'transform .15s ease, background .15s ease',
                  boxShadow: isHovered ? `0 0 0 2px ${BLUE}55` : 'none',
                }} />
              </div>
            )
          })}
        </div>
        {/* Etiquetas de fecha — fila separada para que las barras queden alineadas */}
        <div style={{ display: 'flex', gap: 2 }}>
          {data.map((d, i) => {
            const dt = new Date(d.ymd + 'T12:00:00')
            const dayNum = dt.getDate()
            const monthLabel = MONTH_LABELS[dt.getMonth()] ?? ''
            const showLabel = i % labelEvery === 0
            return (
              <div key={d.ymd} style={{ flex: '1 0 18px', minWidth: 18, maxWidth: 40, display: 'flex', justifyContent: 'center' }}>
                {showLabel && (
                  <span style={{ fontFamily: F, fontSize: '0.58rem', fontWeight: 700, color: 'var(--ink-2)', marginTop: 4, whiteSpace: 'nowrap' }}>
                    {dayNum}{multiMonth ? ` ${monthLabel.slice(0, 3)}` : ''}
                  </span>
                )}
              </div>
            )
          })}
        </div>
        {/* Tooltip flotante fuera del overflow */}
        {hovered && (() => {
          const idx = data.findIndex(d => d.ymd === hovered)
          if (idx < 0) return null
          const d = data[idx]
          const dt = new Date(d.ymd + 'T12:00:00')
          const dowLabel = DOW[dt.getDay()] ?? ''
          const dayNum = dt.getDate()
          const monthLabel = MONTH_LABELS[dt.getMonth()] ?? ''
          const leftPct = data.length > 1 ? (idx / (data.length - 1)) * 100 : 50
          return (
            <div style={{
              position: 'absolute', top: 0, zIndex: 10,
              left: leftPct < 20 ? 0 : leftPct > 80 ? 'auto' : `${leftPct}%`,
              right: leftPct > 80 ? 0 : 'auto',
              transform: leftPct >= 20 && leftPct <= 80 ? 'translateX(-50%)' : 'none',
              background: 'var(--ink)', color: 'var(--surface)', borderRadius: 8,
              padding: '5px 9px', whiteSpace: 'nowrap', pointerEvents: 'none',
              boxShadow: '0 4px 12px rgba(0,0,0,.18)',
            }}>
              <div style={{ fontFamily: F, fontSize: '0.72rem', fontWeight: 900 }}>{clp(d.sales)}</div>
              <div style={{ fontFamily: F, fontSize: '0.6rem', color: 'rgba(255,255,255,.65)', marginTop: 1 }}>{dowLabel} {dayNum} {monthLabel} · {d.orders} pedidos</div>
            </div>
          )
        })()}
      </div>
    </Card>
  )
}

function ByMonthChart({ data }: { data: { ym: string; sales: number; orders: number }[] }) {
  const [hovered, setHovered] = useState<string | null>(null)
  if (!data || data.length === 0) return (
    <Card><p style={{ fontFamily: F, color: 'var(--ink-3)', textAlign: 'center', padding: '24px 0', fontSize: '0.82rem' }}>Sin datos en el período.</p></Card>
  )
  const maxSales = Math.max(1, ...data.map(d => d.sales))
  const multiYear = new Set(data.map(d => d.ym.slice(0, 4))).size > 1
  return (
    <Card>
      <div style={{ fontFamily: F, fontSize: '0.88rem', fontWeight: 800, color: 'var(--ink)', marginBottom: 2 }}>Por mes</div>
      <div style={{ fontFamily: F, fontSize: '0.72rem', color: 'var(--ink-3)', marginBottom: 18 }}>
        Venta neta con IVA
      </div>
      <div style={{ position: 'relative', paddingTop: 28 }}>
        {/* Tooltip flotante fuera del overflow de las barras */}
        {hovered && (() => {
          const idx = data.findIndex(d => d.ym === hovered)
          if (idx < 0) return null
          const d = data[idx]
          const monthIdx = parseInt(d.ym.slice(5, 7), 10) - 1
          const monthLabel = MONTH_LABELS[monthIdx] ?? d.ym.slice(5, 7)
          const yearLabel = d.ym.slice(0, 4)
          const leftPct = data.length > 1 ? (idx / (data.length - 1)) * 100 : 50
          return (
            <div style={{
              position: 'absolute', top: 0, zIndex: 50,
              left: leftPct < 15 ? 0 : leftPct > 85 ? 'auto' : `${leftPct}%`,
              right: leftPct > 85 ? 0 : 'auto',
              transform: leftPct >= 15 && leftPct <= 85 ? 'translateX(-50%)' : 'none',
              background: 'var(--ink)', color: 'var(--surface)', borderRadius: 8,
              padding: '5px 10px', whiteSpace: 'nowrap', pointerEvents: 'none',
              boxShadow: '0 4px 12px rgba(0,0,0,.18)',
            }}>
              <div style={{ fontFamily: F, fontSize: '0.78rem', fontWeight: 900 }}>{clp(d.sales)}</div>
              <div style={{ fontFamily: F, fontSize: '0.62rem', color: 'rgba(255,255,255,.65)', marginTop: 1 }}>{monthLabel} {yearLabel} · {d.orders} pedidos</div>
            </div>
          )
        })()}
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, overflowX: 'auto', paddingBottom: 4 }}>
          {data.map(d => {
            const pct = d.sales > 0 ? Math.max(8, Math.round((d.sales / maxSales) * 100)) : 0
            const isHovered = hovered === d.ym
            const monthIdx = parseInt(d.ym.slice(5, 7), 10) - 1
            const monthLabel = MONTH_LABELS[monthIdx] ?? d.ym.slice(5, 7)
            const yearLabel = d.ym.slice(0, 4)
            return (
              <div key={d.ym}
                style={{ flex: '1 0 48px', minWidth: 48, display: 'flex', flexDirection: 'column', alignItems: 'center', cursor: d.sales > 0 ? 'pointer' : 'default' }}
                onMouseEnter={() => d.sales > 0 && setHovered(d.ym)}
                onMouseLeave={() => setHovered(null)}
              >
                {/* Monto siempre visible sobre la barra */}
                <div style={{ fontFamily: F, fontSize: '0.68rem', fontWeight: 800, color: isHovered ? 'var(--ink)' : 'var(--ink-2)', marginBottom: 4, whiteSpace: 'nowrap', textAlign: 'center', minHeight: 16 }}>
                  {d.sales > 0 ? clpShort(d.sales) : ''}
                </div>
                <div style={{ width: '100%', height: 80, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
                  <div style={{
                    width: '70%', maxWidth: 36,
                    height: `${pct}%`, minHeight: d.sales > 0 ? 4 : 0,
                    background: isHovered
                      ? `linear-gradient(180deg,${GREEN},${GREEN}cc)`
                      : `linear-gradient(180deg,${GREEN}bb,${GREEN}77)`,
                    borderRadius: '5px 5px 0 0',
                    transform: isHovered ? 'scaleX(1.12)' : 'scaleX(1)',
                    transformOrigin: 'bottom',
                    transition: 'transform .15s ease, background .15s ease',
                    boxShadow: isHovered ? `0 0 0 2px ${GREEN}55` : 'none',
                  }} />
                </div>
                <span style={{ fontFamily: F, fontSize: '0.68rem', fontWeight: 700, color: 'var(--ink-2)', marginTop: 5, whiteSpace: 'nowrap' }}>{monthLabel}</span>
                {multiYear && <span style={{ fontFamily: F, fontSize: '0.55rem', color: 'var(--ink-4)', whiteSpace: 'nowrap' }}>{yearLabel}</span>}
                {d.orders > 0 && <span style={{ fontFamily: F, fontSize: '0.55rem', color: 'var(--ink-4)' }}>{d.orders}p</span>}
              </div>
            )
          })}
        </div>
      </div>
    </Card>
  )
}

function ByYearChart({ data }: { data: { yr: string; sales: number; orders: number }[] }) {
  const [hovered, setHovered] = useState<string | null>(null)
  if (!data || data.length === 0) return (
    <Card><p style={{ fontFamily: F, color: 'var(--ink-3)', textAlign: 'center', padding: '24px 0', fontSize: '0.82rem' }}>Sin datos en el período.</p></Card>
  )
  const maxSales = Math.max(1, ...data.map(d => d.sales))
  return (
    <Card>
      <div style={{ fontFamily: F, fontSize: '0.88rem', fontWeight: 800, color: 'var(--ink)', marginBottom: 2 }}>Por año</div>
      <div style={{ fontFamily: F, fontSize: '0.72rem', color: 'var(--ink-3)', marginBottom: 18 }}>
        Venta neta con IVA
      </div>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8 }}>
        {data.map(d => {
          const pct = d.sales > 0 ? Math.max(8, Math.round((d.sales / maxSales) * 100)) : 0
          const isHovered = hovered === d.yr
          return (
            <div key={d.yr}
              style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', cursor: d.sales > 0 ? 'pointer' : 'default' }}
              onMouseEnter={() => d.sales > 0 && setHovered(d.yr)}
              onMouseLeave={() => setHovered(null)}
            >
              <div style={{ width: '100%', height: 110, display: 'flex', alignItems: 'flex-end', justifyContent: 'center', position: 'relative' }}>
                {isHovered && d.sales > 0 && (
                  <div style={{
                    position: 'absolute', bottom: `${pct}%`, left: '50%', transform: 'translateX(-50%) translateY(-6px)',
                    background: 'var(--ink)', color: 'var(--surface)', borderRadius: 8,
                    padding: '5px 9px', zIndex: 10, whiteSpace: 'nowrap', pointerEvents: 'none',
                    boxShadow: '0 4px 12px rgba(0,0,0,.18)',
                  }}>
                    <div style={{ fontFamily: F, fontSize: '0.76rem', fontWeight: 900 }}>{clp(d.sales)}</div>
                    <div style={{ fontFamily: F, fontSize: '0.6rem', color: 'rgba(255,255,255,.65)', marginTop: 1 }}>{d.yr} · {d.orders} pedidos</div>
                    <div style={{ position: 'absolute', top: '100%', left: '50%', transform: 'translateX(-50%)', width: 0, height: 0, borderLeft: '5px solid transparent', borderRight: '5px solid transparent', borderTop: '5px solid var(--ink)' }} />
                  </div>
                )}
                {d.sales > 0 && !isHovered && (
                  <span style={{
                    position: 'absolute', bottom: `${pct}%`, left: '50%',
                    transform: 'translateX(-50%) translateY(-4px)',
                    fontFamily: F, fontSize: '0.6rem', fontWeight: 700,
                    color: 'var(--ink-3)', whiteSpace: 'nowrap', pointerEvents: 'none',
                  }}>{clpShort(d.sales)}</span>
                )}
                <div style={{
                  width: '65%', maxWidth: 48,
                  height: `${pct}%`, minHeight: d.sales > 0 ? 4 : 0,
                  background: isHovered
                    ? `linear-gradient(180deg,${BLUE},${BLUE}cc)`
                    : `linear-gradient(180deg,${BLUE}bb,${BLUE}77)`,
                  borderRadius: '6px 6px 0 0',
                  transform: isHovered ? 'scaleX(1.08)' : 'scaleX(1)',
                  transformOrigin: 'bottom',
                  transition: 'transform .15s ease, background .15s ease',
                  boxShadow: isHovered ? `0 0 0 2px ${BLUE}55` : 'none',
                }} />
              </div>
              <span style={{ fontFamily: F, fontSize: '0.76rem', fontWeight: 800, color: 'var(--ink-2)', marginTop: 5 }}>{d.yr}</span>
              {d.orders > 0 && <span style={{ fontFamily: F, fontSize: '0.56rem', color: 'var(--ink-4)' }}>{d.orders}p</span>}
            </div>
          )
        })}
      </div>
    </Card>
  )
}

const DOW_LABEL = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb']

function DowStatsChart({ stats }: { stats: DowStat[] }) {
  const [hovered, setHovered] = useState<number | null>(null)
  // Reordenar lun→dom
  const ds = [...stats].sort((a, b) => {
    const aa = a.dow === 0 ? 7 : a.dow
    const bb = b.dow === 0 ? 7 : b.dow
    return aa - bb
  })
  const active = ds.filter(d => d.count > 0)
  const sorted = [...active].sort((a, b) => b.avg - a.avg)
  const maxAvg = Math.max(1, ...ds.map(x => x.avg))
  const best = active.reduce((a, b) => a.avg > b.avg ? a : b)
  const worst = active.reduce((a, b) => a.avg < b.avg ? a : b)

  return (
    <Card>
      <div style={{ fontFamily: F, fontSize: '0.88rem', fontWeight: 800, color: 'var(--ink)', marginBottom: 2 }}>Por día de semana</div>
      <div style={{ fontFamily: F, fontSize: '0.72rem', color: 'var(--ink-3)', marginBottom: 18 }}>
        Promedio de venta neta · verde = mejor, rojo = peor
      </div>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4 }}>
        {ds.map(d => {
          const pct = d.avg > 0 ? Math.max(8, Math.round((d.avg / maxAvg) * 100)) : 0
          const rank = sorted.findIndex(s => s.dow === d.dow)
          const color = d.avg > 0 ? dowRankColor(rank, sorted.length) : 'var(--line)'
          const isBest = best.dow === d.dow
          const isWorst = worst.dow === d.dow
          const isHovered = hovered === d.dow
          return (
            <div key={d.dow}
              style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', cursor: d.avg > 0 ? 'pointer' : 'default' }}
              onMouseEnter={() => d.avg > 0 && setHovered(d.dow)}
              onMouseLeave={() => setHovered(null)}
            >
              {/* Bar container — valor flota encima de la barra */}
              <div style={{ width: '100%', height: 90, display: 'flex', alignItems: 'flex-end', justifyContent: 'center', position: 'relative' }}>
                {/* Tooltip al hacer hover */}
                {isHovered && d.avg > 0 && (
                  <div style={{
                    position: 'absolute', bottom: `${pct}%`, left: '50%', transform: 'translateX(-50%) translateY(-6px)',
                    background: 'var(--ink)', color: 'var(--surface)', borderRadius: 8,
                    padding: '5px 9px', zIndex: 10, whiteSpace: 'nowrap', pointerEvents: 'none',
                    boxShadow: '0 4px 12px rgba(0,0,0,.18)',
                  }}>
                    <div style={{ fontFamily: F, fontSize: '0.72rem', fontWeight: 900 }}>{clp(d.avg)}</div>
                    <div style={{ fontFamily: F, fontSize: '0.6rem', color: 'rgba(255,255,255,.65)', marginTop: 1 }}>{DOW_LABEL[d.dow]} · {d.count} {d.count === 1 ? 'día' : 'días'}</div>
                    {/* flecha */}
                    <div style={{ position: 'absolute', top: '100%', left: '50%', transform: 'translateX(-50%)', width: 0, height: 0, borderLeft: '5px solid transparent', borderRight: '5px solid transparent', borderTop: '5px solid var(--ink)' }} />
                  </div>
                )}
                {/* Valor encima de la barra (posicionado relativo a la barra) */}
                {d.avg > 0 && !isHovered && (
                  <span style={{
                    position: 'absolute', bottom: `${pct}%`, left: '50%',
                    transform: 'translateX(-50%) translateY(-4px)',
                    fontFamily: F, fontSize: '0.52rem', fontWeight: 700,
                    color: 'var(--ink-3)', whiteSpace: 'nowrap', pointerEvents: 'none',
                  }}>{clpShort(d.avg)}</span>
                )}
                <div style={{
                  width: '72%', maxWidth: 30,
                  height: `${pct}%`,
                  background: isHovered
                    ? `linear-gradient(180deg,${color},${color}cc)`
                    : `linear-gradient(180deg,${color}bb,${color}77)`,
                  borderRadius: '5px 5px 0 0',
                  minHeight: d.avg > 0 ? 4 : 0,
                  transform: isHovered ? 'scaleX(1.15)' : 'scaleX(1)',
                  transformOrigin: 'bottom',
                  transition: 'transform .15s ease, background .15s ease',
                  boxShadow: isHovered ? `0 0 0 2px ${color}66` : 'none',
                }} />
              </div>
              <span style={{ fontFamily: F, fontSize: '0.65rem', fontWeight: 700, color: isBest ? GREEN : isWorst ? '#ef4444' : 'var(--ink-2)', marginTop: 5 }}>
                {DOW_LABEL[d.dow]}
              </span>
              {d.count > 0 && <span style={{ fontFamily: F, fontSize: '0.52rem', color: 'var(--ink-4)' }}>{d.count}d</span>}
            </div>
          )
        })}
      </div>
    </Card>
  )
}

function dowRankColor(rank: number, total: number): string {
  if (total <= 1) return GREEN
  const t = rank / (total - 1)
  let r: number, g: number, b: number
  if (t <= 0.5) {
    r = Math.round(34  + (245 - 34)  * (t * 2))
    g = Math.round(197 + (158 - 197) * (t * 2))
    b = Math.round(94  + (11  - 94)  * (t * 2))
  } else {
    const t2 = (t - 0.5) * 2
    r = Math.round(245 + (239 - 245) * t2)
    g = Math.round(158 + (68  - 158) * t2)
    b = Math.round(11  + (68  - 11)  * t2)
  }
  return `#${r.toString(16).padStart(2,'0')}${g.toString(16).padStart(2,'0')}${b.toString(16).padStart(2,'0')}`
}
const MONTH_SHORT = ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic']

function HistoricoAnualSection({ restaurantId }: { restaurantId: string }) {
  const [data, setData] = useState<HistoricoData | null>(null)
  const [loading, setLoading] = useState(true)
  const [viewMode, setViewMode] = useState<'bruto' | 'mercat' | 'uber'>('bruto')

  useEffect(() => {
    setLoading(true)
    fetch(`/api/panel/ecommerce/venta-historica?restaurantId=${restaurantId}&year=2026`)
      .then(r => r.ok ? r.json() : null)
      .then(d => setData(d))
      .finally(() => setLoading(false))
  }, [restaurantId])

  if (loading) return (
    <Card><div style={{ textAlign: 'center', padding: 32, color: 'var(--ink-3)', fontFamily: F, fontSize: '0.84rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ animation: 'spin 1s linear infinite' }}><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>
      Cargando histórico…
    </div></Card>
  )
  if (!data || data.months.length === 0) return (
    <Card><p style={{ fontFamily: F, color: 'var(--ink-3)', textAlign: 'center', padding: '32px 0', fontSize: '0.82rem' }}>Sin datos históricos importados.</p></Card>
  )

  const months = data.months
  const getVal = (m: VentaMonth) => viewMode === 'mercat' ? m.ventaMercat : viewMode === 'uber' ? m.ventaUber : m.totalBruto
  const maxVal = Math.max(1, ...months.map(getVal))
  const totalYear = months.reduce((s, m) => s + getVal(m), 0)
  const avgMonth = months.length > 0 ? Math.round(totalYear / months.length) : 0

  // Proyección mes actual
  const todayYm = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date()).slice(0, 7)
  const currentMonth = months.find(m => m.yearMonth === todayYm)
  const currentDays = data.currentMonthDays
  const currentTotal = currentDays.reduce((s, d) => s + d.totalBruto, 0)
  const daysElapsed = currentDays.length
  const totalDaysInMonth = new Date(parseInt(todayYm.slice(0, 4)), parseInt(todayYm.slice(5, 7)), 0).getDate()
  const dailyAvgSoFar = daysElapsed > 0 ? currentTotal / daysElapsed : 0
  const projection = Math.round(dailyAvgSoFar * totalDaysInMonth)
  // Find same month last year or same month historical avg
  const prevSameName = months.find(m => m.yearMonth !== todayYm && m.yearMonth.endsWith(todayYm.slice(5)))
  const histRef = prevSameName?.totalBruto ?? null

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* Year bar chart */}
      <Card>
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 4, flexWrap: 'wrap', gap: 8, paddingBottom: 4 }}>
          <span style={{ fontFamily: F, fontSize: '0.88rem', fontWeight: 800, color: 'var(--ink)' }}>Año 2026</span>
          <div style={{ display: 'flex', gap: 4 }}>
            {(['bruto', 'mercat', 'uber'] as const).map(v => (
              <button key={v} onClick={() => setViewMode(v)} style={{
                fontFamily: F, fontSize: '0.66rem', fontWeight: 700, padding: '3px 8px', borderRadius: 6, border: '1px solid var(--line)', cursor: 'pointer',
                background: viewMode === v ? 'var(--amber-tint-2)' : 'var(--sunk)',
                color: viewMode === v ? 'var(--amber-press)' : 'var(--ink-3)',
                borderColor: viewMode === v ? 'var(--amber)' : 'var(--line)',
              }}>{v === 'bruto' ? 'Total' : v === 'mercat' ? 'Online' : 'Uber'}</button>
            ))}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
          <span style={{ fontFamily: F, fontSize: '0.75rem', color: 'var(--ink-2)' }}>Total: <strong>{clp(totalYear)}</strong></span>
          <span style={{ fontFamily: F, fontSize: '0.75rem', color: 'var(--ink-2)' }}>Prom./mes: <strong>{clp(avgMonth)}</strong></span>
        </div>
        <div style={{ position: 'relative' }}>
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6, paddingTop: 20, paddingBottom: 16, overflowX: 'auto', overflowY: 'hidden' }}>
          {months.map(m => {
            const val = getVal(m)
            const pct = val > 0 ? Math.max(4, Math.round((val / maxVal) * 100)) : 0
            const mn = parseInt(m.yearMonth.slice(5)) - 1
            const isToday = m.yearMonth === todayYm
            return (
              <div key={m.yearMonth} style={{ flex: '1 0 44px', minWidth: 44, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                <div style={{ width: '100%', height: 110, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
                  <div style={{
                    position: 'relative', width: '70%', maxWidth: 32,
                    height: `${pct}%`,
                    background: isToday
                      ? `linear-gradient(180deg,var(--amber),var(--amber)bb)`
                      : `linear-gradient(180deg,${GREEN},${GREEN}bb)`,
                    borderRadius: '4px 4px 0 0',
                    minHeight: val > 0 ? 3 : 0,
                  }}>
                    {val > 0 && (
                      <span style={{ position: 'absolute', bottom: '100%', marginBottom: 2, left: '50%', transform: 'translateX(-50%)', fontFamily: F, fontSize: '0.56rem', fontWeight: 800, color: 'var(--ink)', whiteSpace: 'nowrap' }}>{clpShort(val)}</span>
                    )}
                  </div>
                </div>
                <span style={{ fontFamily: F, fontSize: '0.64rem', fontWeight: 700, color: isToday ? 'var(--amber-press)' : 'var(--ink-2)', marginTop: 4 }}>{MONTH_SHORT[mn]}</span>
                <span style={{ fontFamily: F, fontSize: '0.56rem', color: 'var(--ink-3)' }}>{m.numDias}d</span>
              </div>
            )
          })}
        </div>
        {/* scroll hint fade derecho */}
        <div style={{ position: 'absolute', top: 0, right: 0, bottom: 0, width: 32, background: 'linear-gradient(to right, transparent, var(--surface))', pointerEvents: 'none', borderRadius: '0 12px 12px 0' }} />
        </div>
      </Card>

      {/* Proyección mes actual */}
      {daysElapsed > 0 && (
        <Card>
          <div style={{ fontFamily: F, fontSize: '0.88rem', fontWeight: 800, color: 'var(--ink)', marginBottom: 10 }}>
            Proyección · {MONTH_SHORT[(parseInt(todayYm.slice(5)) - 1 + 12) % 12]} {todayYm.slice(0, 4)}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
            <div style={{ background: 'var(--sunk)', borderRadius: 10, padding: '10px 12px' }}>
              <div style={{ fontFamily: F, fontSize: '0.6rem', fontWeight: 700, color: 'var(--ink-3)', textTransform: 'uppercase', marginBottom: 4 }}>Lleva</div>
              <div style={{ fontFamily: F, fontSize: '0.95rem', fontWeight: 900, color: 'var(--ink)' }}>{clpShort(currentTotal)}</div>
              <div style={{ fontFamily: F, fontSize: '0.6rem', color: 'var(--ink-3)', marginTop: 2 }}>{daysElapsed} días</div>
            </div>
            <div style={{ background: 'var(--amber-tint)', borderRadius: 10, padding: '10px 12px', borderLeft: '3px solid var(--amber)' }}>
              <div style={{ fontFamily: F, fontSize: '0.6rem', fontWeight: 700, color: 'var(--amber-ink,var(--amber-press))', textTransform: 'uppercase', marginBottom: 4 }}>Proyecta</div>
              <div style={{ fontFamily: F, fontSize: '0.95rem', fontWeight: 900, color: 'var(--amber-ink,var(--amber-press))' }}>{clpShort(projection)}</div>
              <div style={{ fontFamily: F, fontSize: '0.6rem', color: 'var(--ink-3)', marginTop: 2 }}>al ritmo actual</div>
            </div>
            {histRef != null && (
              <div style={{ background: 'var(--sunk)', borderRadius: 10, padding: '10px 12px' }}>
                <div style={{ fontFamily: F, fontSize: '0.6rem', fontWeight: 700, color: 'var(--ink-3)', textTransform: 'uppercase', marginBottom: 4 }}>Histórico</div>
                <div style={{ fontFamily: F, fontSize: '0.95rem', fontWeight: 900, color: 'var(--ink)' }}>{clpShort(histRef)}</div>
                <div style={{ fontFamily: F, fontSize: '0.6rem', color: 'var(--ink-3)', marginTop: 2 }}>mismo mes</div>
              </div>
            )}
            {currentMonth && currentMonth.numDias > 0 && (
              <div style={{ background: 'var(--sunk)', borderRadius: 10, padding: '10px 12px', gridColumn: histRef != null ? undefined : 'span 2' }}>
                <div style={{ fontFamily: F, fontSize: '0.6rem', fontWeight: 700, color: 'var(--ink-3)', textTransform: 'uppercase', marginBottom: 4 }}>Prom. día</div>
                <div style={{ fontFamily: F, fontSize: '0.95rem', fontWeight: 900, color: 'var(--ink)' }}>{clpShort(Math.round(currentTotal / daysElapsed))}</div>
                <div style={{ fontFamily: F, fontSize: '0.6rem', color: 'var(--ink-3)', marginTop: 2 }}>con venta</div>
              </div>
            )}
          </div>
        </Card>
      )}

    </div>
  )
}

// ── Main panel ────────────────────────────────────────────────────────
interface BranchInfo { id: string; name: string; branchName?: string | null }

interface HeatPt { lat: number; lng: number; net: number }

// ── Tipos para sección Clientes ──────────────────────────────────────
type ClientStatus = 'active' | 'at_risk' | 'churned' | 'new'
interface ClientRow {
  email: string; name: string; phone: string
  orders: number; totalSpent: number; avgTicket: number
  lastOrderAt: string; daysSinceLastOrder: number
  avgFrequencyDays: number | null
  status: ClientStatus; riskScore: number
  topProduct: string | null
  firstOrderAt?: string
  score?: number
}
interface ClientsData {
  total: number
  filtered: number
  byStatus: { active: number; at_risk: number; churned: number; new: number }
  avgTicketGlobal: number
  top5: ClientRow[]
  fieles: ClientRow[]
  aRecuperar: ClientRow[]
  count80: number
  pct80clients: number
  clients: ClientRow[]
}

type ClientSortKey = 'riskScore' | 'totalSpent' | 'orders' | 'lastOrderAt' | 'avgFrequencyDays' | 'avgTicket'

const STATUS_LABEL: Record<ClientStatus, string> = { active: 'Activo', at_risk: 'En riesgo', churned: 'Perdido', new: 'Nuevo' }
const STATUS_COLOR: Record<ClientStatus, string> = { active: 'var(--jade)', at_risk: 'var(--amber)', churned: '#ef4444', new: 'var(--slate)' }
const STATUS_BG: Record<ClientStatus, string>    = { active: 'var(--jade-tint)', at_risk: 'var(--amber-tint)', churned: '#fef2f2', new: 'var(--slate-tint)' }

// ── Detalle de un cliente ─────────────────────────────────────────────
function FichaCliente({ client, restaurantId, allBranches, onClose }: {
  client: ClientRow; restaurantId: string; allBranches?: BranchInfo[]; onClose: () => void
}) {
  interface COrder {
    id: string; orderReference?: string | null; customerName: string; customerPhone: string
    addressLine: string; saleType: string; isDelivery: boolean
    totalAmount: number; paidAmount: number; deliveryFee: number; tipAmount: number
    discountAmount?: number | null
    changeAmount: number; items: unknown; createdAt: string; posStatus: string
    vendorName?: string | null; rawPayload?: unknown; branchName?: string | null
    surveySentAt?: string | null; surveyEmailOpenedAt?: string | null
    surveyAnsweredAt?: string | null; surveyRatings?: unknown; surveyComment?: string | null
    opsReadyForDeliveryAt?: string | null; opsDispatchedAt?: string | null; opsDeliveredAt?: string | null
  }
  const [orders, setOrders] = useState<COrder[]>([])
  const [loadingOrders, setLoadingOrders] = useState(true)
  const [selectedOrder, setSelectedOrder] = useState<PastOrder | null>(null)

  useEffect(() => {
    if (!client.phone && !client.email) { setLoadingOrders(false); return }
    const branchIds = allBranches?.map(b => b.id).join(',') ?? ''
    const params = new URLSearchParams({ restaurantId })
    if (client.phone) params.set('phone', client.phone)
    if (client.email) params.set('email', client.email)
    if (branchIds) params.set('branchIds', branchIds)
    fetch(`/api/panel/ecommerce/pos-orders/customer?${params}`, { cache: 'no-store' })
      .then(r => r.ok ? r.json() : null)
      .then(d => { if (d?.orders) setOrders(d.orders) })
      .catch(() => {})
      .finally(() => setLoadingOrders(false))
  }, [restaurantId, client.phone, client.email, allBranches])

  const h = (client.email + client.phone).split('').reduce((a, ch) => a + ch.charCodeAt(0), 0)
  const avatarColor = ['#3b82f6','#8b5cf6','#ec4899','#06b6d4','#10b981','#f59e0b','#ef4444'][h % 7]
  const initials = (() => {
    const n = client.name || client.email || client.phone || '?'
    return n.split(' ').slice(0, 2).map((w: string) => w[0]?.toUpperCase() ?? '').join('') || '?'
  })()

  function itemQty(items: unknown): number {
    if (!Array.isArray(items)) return 0
    return items.reduce((s, it) => s + (Number((it as any)?.quantity ?? (it as any)?.qty ?? 1) || 1), 0)
  }

  // Fecha primera compra (desde orders cargados o desde firstOrderAt en ClientRow)
  const firstOrderDate: Date | null = (() => {
    if (orders.length > 0) return new Date(orders[orders.length - 1].createdAt)
    if (client.firstOrderAt) return new Date(client.firstOrderAt)
    return null
  })()
  const clientSinceLabel = (() => {
    if (!firstOrderDate) return null
    const days = Math.round((Date.now() - firstOrderDate.getTime()) / 86400000)
    if (days < 30) return `${days} día${days !== 1 ? 's' : ''}`
    const months = Math.floor(days / 30)
    if (months < 12) return `${months} mes${months !== 1 ? 'es' : ''}`
    const years = Math.floor(months / 12)
    const remMonths = months % 12
    return remMonths > 0 ? `${years} año${years !== 1 ? 's' : ''} y ${remMonths} mes${remMonths !== 1 ? 'es' : ''}` : `${years} año${years !== 1 ? 's' : ''}`
  })()

  // Productos favoritos (desde orders)
  const topProducts: [string, number][] = (() => {
    const counts = new Map<string, number>()
    for (const o of orders) {
      if (!Array.isArray(o.items)) continue
      for (const it of o.items as any[]) {
        const name = String(it?.name ?? it?.productName ?? it?.dishName ?? '').trim()
        if (!name) continue
        counts.set(name, (counts.get(name) ?? 0) + 1)
      }
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5)
  })()

  // Dirección habitual (más frecuente en delivery)
  const habitualAddress: string | null = (() => {
    const counts = new Map<string, number>()
    for (const o of orders) {
      const addr = o.addressLine?.trim()
      if (addr && o.isDelivery) counts.set(addr, (counts.get(addr) ?? 0) + 1)
    }
    if (counts.size === 0) return null
    return [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0]
  })()

  // Proyección mensual de gasto
  const projectedMonthly = client.avgFrequencyDays && client.avgFrequencyDays > 0 && client.avgTicket > 0
    ? Math.round((30 / client.avgFrequencyDays) * client.avgTicket)
    : null

  // Mejor mes (mes con más gasto)
  const bestMonth: string | null = (() => {
    const monthMap = new Map<string, number>()
    for (const o of orders) {
      const ym = o.createdAt.slice(0, 7)
      const net = Math.max(0, (o.totalAmount || 0) - (o.deliveryFee || 0) - propinaRestable(o))
      monthMap.set(ym, (monthMap.get(ym) ?? 0) + net)
    }
    if (monthMap.size === 0) return null
    const [ym] = [...monthMap.entries()].sort((a, b) => b[1] - a[1])[0]
    const d = new Date(`${ym}-01T12:00:00Z`)
    return new Intl.DateTimeFormat('es-CL', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(d)
  })()

  // Encuestas respondidas
  const surveyOrders = orders.filter(o => o.surveyAnsweredAt)

  return (
    <div className="pos-modal-overlay" onClick={onClose} style={{ alignItems: 'flex-end', padding: 0 }}>
      <div
        onClick={e => e.stopPropagation()}
        style={{ width: '100%', maxWidth: 520, height: '90dvh', background: 'var(--surface)', borderRadius: '20px 20px 0 0', display: 'flex', flexDirection: 'column', overflow: 'hidden', boxShadow: '0 -4px 32px rgba(0,0,0,.18)' }}
      >
        {selectedOrder ? (
          <PastOrderDetail order={selectedOrder} restaurantId={restaurantId} onClose={() => setSelectedOrder(null)} backLabel="Ficha de cliente" />
        ) : (
          <>
            {/* Header cliente */}
            <div style={{ padding: '20px 20px 16px', borderBottom: '1px solid var(--line)', flexShrink: 0 }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 14 }}>
                <div style={{ width: 54, height: 54, borderRadius: '50%', background: avatarColor, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: F, fontSize: '1.1rem', fontWeight: 900, color: '#fff', flexShrink: 0, boxShadow: '0 2px 8px rgba(0,0,0,.15)' }}>
                  {initials}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontFamily: F, fontWeight: 800, fontSize: 18, color: 'var(--ink)', lineHeight: 1.2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {client.name || client.email || client.phone}
                  </div>
                  {client.phone && <div style={{ fontFamily: F, fontSize: 13, color: 'var(--ink-2)', marginTop: 3 }}>{client.phone}</div>}
                  {client.email && <div style={{ fontFamily: F, fontSize: 12, color: 'var(--ink-3)', marginTop: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{client.email}</div>}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
                    <span style={{ fontFamily: F, fontSize: 10, fontWeight: 700, padding: '2px 8px', borderRadius: 999, background: STATUS_BG[client.status], color: STATUS_COLOR[client.status], textTransform: 'uppercase', letterSpacing: '.04em' }}>
                      {STATUS_LABEL[client.status]}
                    </span>
                    {clientSinceLabel && (
                      <span style={{ fontFamily: F, fontSize: 10, color: 'var(--ink-3)', fontWeight: 500 }}>
                        Cliente desde hace {clientSinceLabel}
                      </span>
                    )}
                  </div>
                </div>
                <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 4, color: 'var(--ink-3)', lineHeight: 0, flexShrink: 0 }}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 6L6 18M6 6l12 12"/></svg>
                </button>
              </div>

              {/* Stats grid */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6, marginTop: 14 }}>
                {[
                  { label: 'Pedidos',    value: String(client.orders) },
                  { label: 'Total',      value: clpShort(client.totalSpent) },
                  { label: 'Ticket',     value: clp(client.avgTicket) },
                  { label: 'Frecuencia', value: client.avgFrequencyDays ? `c/${client.avgFrequencyDays}d` : '—' },
                ].map(s => (
                  <div key={s.label} style={{ background: 'var(--sunk)', borderRadius: 10, padding: '8px 6px', textAlign: 'center' }}>
                    <div style={{ fontFamily: F, fontSize: 9, fontWeight: 700, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '.04em', marginBottom: 3 }}>{s.label}</div>
                    <div style={{ fontFamily: F, fontSize: 13, fontWeight: 900, color: 'var(--ink)' }}>{s.value}</div>
                  </div>
                ))}
              </div>

              {/* Fila extra: proyección + mejor mes */}
              {(projectedMonthly || bestMonth) && (
                <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                  {projectedMonthly && (
                    <div style={{ flex: 1, background: 'var(--sunk)', borderRadius: 10, padding: '8px 10px', display: 'flex', alignItems: 'center', gap: 8 }}>
                      <div>
                        <div style={{ fontFamily: F, fontSize: 9, fontWeight: 700, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '.04em' }}>Proyección mensual</div>
                        <div style={{ fontFamily: F, fontSize: 14, fontWeight: 900, color: 'var(--ink)', marginTop: 2 }}>{clp(projectedMonthly)}</div>
                      </div>
                    </div>
                  )}
                  {bestMonth && (
                    <div style={{ flex: 1, background: 'var(--sunk)', borderRadius: 10, padding: '8px 10px' }}>
                      <div style={{ fontFamily: F, fontSize: 9, fontWeight: 700, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '.04em' }}>Mejor mes</div>
                      <div style={{ fontFamily: F, fontSize: 12, fontWeight: 700, color: 'var(--ink)', marginTop: 2, textTransform: 'capitalize' }}>{bestMonth}</div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Scroll body */}
            <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 0 }}>

              {/* Productos favoritos */}
              {!loadingOrders && topProducts.length > 0 && (
                <div style={{ padding: '14px 16px 0' }}>
                  <div style={{ fontFamily: F, fontSize: '0.64rem', fontWeight: 700, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 8 }}>Productos favoritos</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {topProducts.map(([name, count], idx) => (
                      <span key={name} style={{ fontFamily: F, fontSize: '0.72rem', background: idx === 0 ? '#fef9c3' : 'var(--sunk)', color: idx === 0 ? '#92400e' : 'var(--ink-2)', border: `1px solid ${idx === 0 ? '#fde68a' : 'var(--line)'}`, borderRadius: 20, padding: '3px 9px', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        {idx === 0 && '⭐ '}{name}
                        <span style={{ opacity: 0.6, fontSize: '0.62rem' }}>×{count}</span>
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Dirección habitual */}
              {!loadingOrders && habitualAddress && (
                <div style={{ padding: '14px 16px 0' }}>
                  <div style={{ fontFamily: F, fontSize: '0.64rem', fontWeight: 700, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 6 }}>Dirección habitual</div>
                  <div style={{ fontFamily: F, fontSize: '0.82rem', color: 'var(--ink-2)', display: 'flex', alignItems: 'flex-start', gap: 6 }}>
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" style={{ flexShrink: 0, marginTop: 2, color: 'var(--ink-4)' }}><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
                    {habitualAddress}
                  </div>
                </div>
              )}

              {/* Recuperación */}
              {(client as any).recovery && (() => {
                const r = (client as any).recovery;
                const isCoupon = r.type === 'recovery_incentive';
                const reasonLabels: Record<string, string> = { price: 'Precios altos', quality: 'Calidad bajó', delivery_slow: 'Delivery lento', delivery_expensive: 'Delivery caro', delivery_time: 'Delivery', bad_service: 'Mala atención', competitor: 'Otro local', no_occasion: 'Sin ocasión', other: 'Otro motivo', moved: 'Se mudó' };
                return (
                  <div style={{ padding: '14px 16px 0' }}>
                    <div style={{ fontFamily: F, fontSize: '0.64rem', fontWeight: 700, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 6 }}>Recuperación</div>
                    <div style={{ background: 'var(--sunk)', borderRadius: 10, padding: '10px 12px', display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ fontSize: 16 }}>{isCoupon ? '🎁' : '📧'}</span>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontFamily: F, fontSize: '0.82rem', fontWeight: 700, color: 'var(--ink)' }}>
                          {isCoupon ? 'Cupón de descuento enviado' : 'Encuesta de recuperación enviada'}
                        </div>
                        <div style={{ fontFamily: F, fontSize: '0.72rem', color: 'var(--ink-3)', marginTop: 2 }}>
                          {new Date(r.sentAt).toLocaleDateString('es-CL', { day: 'numeric', month: 'long', year: 'numeric' })}
                          {r.status === 'converted' && ' · Volvió a comprar ✓'}
                          {r.status === 'clicked' && ' · Abrió el email'}
                        </div>
                        {r.surveyReason && (
                          <div style={{ marginTop: 4 }}>
                            <span style={{ fontFamily: F, fontSize: '0.68rem', fontWeight: 700, padding: '2px 7px', borderRadius: 5, background: '#fff7ed', color: '#c2410c', border: '1px solid #fed7aa' }}>
                              Respondió: {reasonLabels[r.surveyReason] || r.surveyReason}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Encuestas */}
              {!loadingOrders && surveyOrders.length > 0 && (
                <div style={{ padding: '14px 16px 0' }}>
                  <div style={{ fontFamily: F, fontSize: '0.64rem', fontWeight: 700, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 8 }}>Encuestas respondidas</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {surveyOrders.slice(0, 3).map(o => {
                      const ratings = o.surveyRatings && typeof o.surveyRatings === 'object' ? Object.entries(o.surveyRatings as Record<string, unknown>) : []
                      return (
                        <div key={o.id} style={{ background: 'var(--sunk)', borderRadius: 10, padding: '10px 12px' }}>
                          <div style={{ fontFamily: F, fontSize: '0.64rem', color: 'var(--ink-3)', marginBottom: 6 }}>
                            {new Date(o.surveyAnsweredAt!).toLocaleDateString('es-CL', { day: 'numeric', month: 'short', year: 'numeric' })}
                          </div>
                          {ratings.length > 0 && (
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginBottom: o.surveyComment ? 6 : 0 }}>
                              {ratings.map(([k, v]) => (
                                <span key={k} style={{ fontFamily: F, fontSize: '0.68rem', background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 6, padding: '2px 7px', color: 'var(--ink-2)', fontWeight: 600 }}>
                                  {k}: {typeof v === 'number' ? '★'.repeat(Math.round(v as number)) || String(v) : String(v)}
                                </span>
                              ))}
                            </div>
                          )}
                          {o.surveyComment && (
                            <div style={{ fontFamily: F, fontSize: '0.78rem', color: 'var(--ink)', fontStyle: 'italic', borderLeft: '2px solid var(--line)', paddingLeft: 8 }}>
                              "{o.surveyComment}"
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Historial de pedidos */}
              <div style={{ padding: '14px 16px 20px', display: 'flex', flexDirection: 'column', gap: 7 }}>
                <div style={{ fontFamily: F, fontSize: '0.64rem', fontWeight: 700, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 2 }}>
                  Pedidos{orders.length > 0 ? ` · ${orders.length}` : ''}
                </div>
                {loadingOrders && (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '32px 0', color: 'var(--ink-3)', gap: 8, fontFamily: F, fontSize: '0.84rem' }}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ animation: 'spin 1s linear infinite' }}><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>
                    Cargando…
                  </div>
                )}
                {!loadingOrders && orders.length === 0 && (
                  <div style={{ padding: '32px 0', textAlign: 'center', color: 'var(--ink-3)', fontFamily: F, fontSize: '0.84rem' }}>Sin pedidos registrados</div>
                )}
                {orders.map(o => {
                  const canceled = o.posStatus === 'canceled'
                  const paid = o.paidAmount >= o.totalAmount && (o.totalAmount > 0 || (o.discountAmount || 0) > 0)
                  const isDelivery = o.isDelivery || o.saleType === 'delivery'
                  const isDineIn = !isDelivery && (o.saleType === 'dine-in' || o.saleType === 'dinein')
                  const qty = itemQty(o.items)
                  const typeLabel = isDelivery ? 'Delivery' : isDineIn ? 'Salón' : 'Retiro'
                  const typeColor = isDelivery ? '#f59e0b' : isDineIn ? '#8b5cf6' : '#64748b'
                  return (
                    <div
                      key={o.id}
                      onClick={() => setSelectedOrder(o as unknown as PastOrder)}
                      style={{ border: '1.5px solid var(--line)', borderRadius: 12, padding: '11px 13px', cursor: 'pointer', background: 'var(--surface)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, opacity: canceled ? 0.7 : 1 }}
                    >
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 3, flexWrap: 'wrap' }}>
                          {o.orderReference && (
                            <span style={{ fontFamily: 'var(--mono)', fontWeight: 800, color: 'var(--ink-3)', fontSize: 12 }}>#{o.orderReference}</span>
                          )}
                          <span style={{ fontFamily: F, fontSize: 12, color: 'var(--ink-3)' }}>
                            {new Date(o.createdAt).toLocaleString('es-CL', { day: '2-digit', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                        <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                          <span style={{ fontFamily: 'var(--mono)', fontSize: 8, fontWeight: 700, letterSpacing: '.04em', textTransform: 'uppercase', padding: '2px 5px', borderRadius: 4, background: typeColor + '20', color: typeColor }}>{typeLabel}</span>
                          {o.branchName && <span style={{ fontFamily: F, fontSize: 11, fontWeight: 600, color: 'var(--ink-3)', padding: '1px 5px', borderRadius: 4, background: 'var(--sunk)' }}>{o.branchName}</span>}
                          {qty > 0 && <span style={{ fontFamily: F, fontSize: 12, color: 'var(--ink-3)' }}>{qty} ítem{qty !== 1 ? 's' : ''}</span>}
                          {o.surveyAnsweredAt && <span style={{ fontFamily: F, fontSize: 11, color: 'var(--jade)' }}>⭐ Encuesta</span>}
                        </div>
                      </div>
                      <div style={{ flexShrink: 0, textAlign: 'right', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 3 }}>
                        <span style={{ fontFamily: 'var(--mono)', fontWeight: 800, fontSize: 15, color: canceled ? 'var(--ink-3)' : 'var(--ink)', textDecoration: canceled ? 'line-through' : 'none' }}>
                          {clp(o.totalAmount)}
                        </span>
                        <span style={{ fontFamily: 'var(--mono)', fontSize: 8, fontWeight: 700, letterSpacing: '.04em', textTransform: 'uppercase', padding: '2px 5px', borderRadius: 4, background: canceled ? '#6b728020' : paid ? '#16a34a20' : '#f59e0b20', color: canceled ? '#6b7280' : paid ? '#16a34a' : '#f59e0b' }}>
                          {canceled ? 'Anulado' : paid ? 'Pagado' : 'Sin cobro'}
                        </span>
                      </div>
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--ink-4)" strokeWidth="2"><path d="M9 18l6-6-6-6"/></svg>
                    </div>
                  )
                })}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

// ── Sección clientes ──────────────────────────────────────────────────
type ChartRange = 'today' | '7d' | '30d' | '90d' | '365d'
interface ChartBucket { date: string; label: string; newClients: number; recurringClients: number; unknownOrders: number }

function ClientsAcquisitionChart({ restaurantId, allBranches }: { restaurantId: string; allBranches?: BranchInfo[] }) {
  const [chartRange, setChartRange] = useState<ChartRange>('30d')
  const [chartData, setChartData] = useState<ChartBucket[] | null>(null)
  const [chartLoading, setChartLoading] = useState(false)

  useEffect(() => {
    setChartLoading(true)
    const branchIds = allBranches?.map(b => b.id).join(',') ?? ''
    const params = new URLSearchParams({ restaurantId, range: chartRange })
    if (branchIds) params.set('branchIds', branchIds)
    fetch(`/api/panel/ecommerce/pos-orders/clients/chart?${params}`, { cache: 'no-store' })
      .then(r => r.ok ? r.json() : null)
      .then(d => { if (d?.buckets) setChartData(d.buckets) })
      .catch(() => {})
      .finally(() => setChartLoading(false))
  }, [restaurantId, chartRange, allBranches])

  const RANGES: { value: ChartRange; label: string }[] = [
    { value: 'today', label: 'Hoy' },
    { value: '7d',    label: 'Semana' },
    { value: '30d',   label: 'Mes' },
    { value: '90d',   label: '90d' },
    { value: '365d',  label: '1 año' },
  ]

  const [tooltipIdx, setTooltipIdx] = useState<number | null>(null)

  const buckets = chartData ?? []
  const maxTotal = Math.max(1, ...buckets.map(b => b.newClients + b.recurringClients))
  const hasData = buckets.some(b => b.newClients + b.recurringClients > 0)
  const count = buckets.length
  const labelEvery = count <= 12 ? 1 : count <= 20 ? 2 : count <= 31 ? 5 : 7
  const showCount = count <= 25

  return (
    <Card style={{ padding: '16px 14px' }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10, gap: 8, flexWrap: 'wrap' }}>
        <span style={{ fontFamily: F, fontSize: '0.82rem', fontWeight: 800, color: 'var(--ink)' }}>Nuevos vs recurrentes</span>
        <div style={{ display: 'flex', gap: 4 }}>
          {RANGES.map(r => (
            <button key={r.value} onClick={() => setChartRange(r.value)}
              style={{
                fontFamily: F, fontSize: '0.65rem', fontWeight: 700,
                padding: '3px 9px', borderRadius: 999, border: 'none', cursor: 'pointer',
                background: chartRange === r.value ? BLUE : 'var(--sunk)',
                color: chartRange === r.value ? '#fff' : 'var(--ink-3)',
                transition: 'background .15s',
              }}>
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {/* Legend */}
      <div style={{ display: 'flex', gap: 14, marginBottom: 10, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <div style={{ width: 8, height: 8, borderRadius: '50%', background: BLUE, flexShrink: 0 }} />
          <span style={{ fontFamily: F, fontSize: '0.65rem', color: 'var(--ink-3)' }}>Nuevos</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#10b981', flexShrink: 0 }} />
          <span style={{ fontFamily: F, fontSize: '0.65rem', color: 'var(--ink-3)' }}>Recurrentes</span>
        </div>
      </div>

      {/* Chart area */}
      {chartLoading ? (
        <div style={{ height: 180, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, color: 'var(--ink-3)', fontFamily: F, fontSize: '0.78rem' }}>
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ animation: 'spin 1s linear infinite' }}><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>
          Cargando…
        </div>
      ) : !hasData ? (
        <div style={{ height: 180, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--ink-3)', fontFamily: F, fontSize: '0.78rem' }}>
          Sin datos para este período
        </div>
      ) : (
        /* Wrapper con position:relative para anclar el tooltip FUERA del chart area */
        <div style={{ position: 'relative' }}>
          {/* Tooltip flotante — sibling del chart area, escapa su overflow:hidden */}
          {tooltipIdx !== null && buckets[tooltipIdx] && (() => {
            const b = buckets[tooltipIdx]
            const leftPct = count > 1 ? (tooltipIdx / (count - 1)) * 100 : 50
            return (
              <div style={{
                position: 'absolute',
                bottom: 'calc(100% - 160px)', // se ancla sobre la barra más alta
                left: leftPct < 20 ? 0 : leftPct > 80 ? 'auto' : `${leftPct}%`,
                right: leftPct > 80 ? 0 : 'auto',
                transform: leftPct >= 20 && leftPct <= 80 ? 'translateX(-50%)' : 'none',
                background: 'var(--ink)', color: '#fff', borderRadius: 8,
                padding: '7px 11px', zIndex: 200, whiteSpace: 'nowrap',
                fontFamily: F, fontSize: 11, lineHeight: 1.6, pointerEvents: 'none',
                boxShadow: '0 4px 16px rgba(0,0,0,.25)',
              }}>
                <div style={{ fontWeight: 700, marginBottom: 3 }}>{b.label} · {b.newClients + b.recurringClients} clientes</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  <span style={{ width: 7, height: 7, borderRadius: '50%', background: BLUE, display: 'inline-block', flexShrink: 0 }} />
                  Nuevos: <strong>{b.newClients}</strong>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#10b981', display: 'inline-block', flexShrink: 0 }} />
                  Recurrentes: <strong>{b.recurringClients}</strong>
                </div>
              </div>
            )
          })()}
          <div style={{ position: 'relative', height: 160, padding: '0 4px' }}>
            {/* Grid de columnas — cada barra se posiciona con bottom:0 absoluto */}
            <div style={{ display: 'flex', gap: 2, height: '100%' }}>
            {buckets.map((b, i) => {
              const total = b.newClients + b.recurringClients
              const barH = total > 0 ? Math.max(2, Math.round((total / maxTotal) * 148)) : 0
              const isHovered = tooltipIdx === i
              const newPct  = total > 0 ? (b.newClients / total) * 100 : 0
              const stops: string[] = []
              if (newPct > 0) stops.push(`${BLUE} 0%`, `${BLUE} ${newPct}%`)
              if (newPct < 100) stops.push(`#10b981 ${newPct}%`, `#10b981 100%`)
              const gradient = stops.length > 0 ? `linear-gradient(to bottom, ${stops.join(', ')})` : BLUE
              return (
                <div
                  key={b.date}
                  style={{ flex: 1, minWidth: 0, position: 'relative', cursor: total > 0 ? 'pointer' : 'default' }}
                  onMouseEnter={() => total > 0 && setTooltipIdx(i)}
                  onMouseLeave={() => setTooltipIdx(null)}
                  onClick={() => total > 0 && setTooltipIdx(isHovered ? null : i)}
                >
                  {/* Número encima de la barra */}
                  {showCount && total > 0 && (
                    <div style={{
                      position: 'absolute', bottom: barH + 3, left: 0, right: 0,
                      textAlign: 'center', fontFamily: F, fontSize: 8, color: 'var(--ink-3)', lineHeight: 1,
                    }}>
                      {total}
                    </div>
                  )}
                  {/* Barra — anclada al fondo con position absolute */}
                  {barH > 0 && (
                    <div style={{
                      position: 'absolute', bottom: 0, left: '10%', right: '10%', maxWidth: 28, margin: '0 auto',
                      height: barH, borderRadius: '3px 3px 0 0',
                      background: gradient,
                      opacity: tooltipIdx !== null && !isHovered ? 0.4 : 1,
                      transition: 'opacity .15s',
                    }} />
                  )}
                </div>
              )
            })}
            </div>
          </div>
          {/* Etiquetas de fecha — fila separada para que las barras toquen el fondo */}
          <div style={{ display: 'flex', gap: 2, padding: '4px 4px 0', overflowX: 'hidden' }}>
            {buckets.map((b, i) => {
              const showLabel = i % labelEvery === 0
              return (
                <div key={b.date} style={{ flex: 1, minWidth: 0, display: 'flex', justifyContent: 'center' }}>
                  <div style={{ fontFamily: F, fontSize: 10, color: 'var(--ink-2)', whiteSpace: 'nowrap', visibility: showLabel ? 'visible' : 'hidden', lineHeight: 1, fontWeight: 500 }}>
                    {b.label}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </Card>
  )
}

function ClientsSection({ restaurantId, allBranches }: { restaurantId: string; allBranches?: BranchInfo[] }) {
  const [cd, setCd] = useState<ClientsData | null>(null)
  const [clLoading, setClLoading] = useState(true)
  const [sortKey, setSortKey] = useState<ClientSortKey>('riskScore')
  const [sortAsc, setSortAsc] = useState(false)
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [page, setPage] = useState(0)
  const [selectedClient, setSelectedClient] = useState<ClientRow | null>(null)
  const PAGE_SIZE = 10

  // Debounce search input
  useEffect(() => {
    const t = setTimeout(() => { setDebouncedSearch(search); setPage(0) }, 350)
    return () => clearTimeout(t)
  }, [search])

  // Fetch when params change
  useEffect(() => {
    setClLoading(true)
    const branchIds = allBranches?.map(b => b.id).join(',') ?? ''
    const params = new URLSearchParams({
      restaurantId, pageSize: String(PAGE_SIZE), page: String(page),
      sortKey, sortAsc: sortAsc ? '1' : '0',
      ...(debouncedSearch ? { search: debouncedSearch } : {}),
      ...(statusFilter ? { status: statusFilter } : {}),
    })
    if (branchIds) params.set('branchIds', branchIds)
    fetch(`/api/panel/ecommerce/pos-orders/clients?${params}`)
      .then(r => r.ok ? r.json() : null)
      .then(d => { if (d) setCd(d) })
      .finally(() => setClLoading(false))
  }, [restaurantId, allBranches, page, debouncedSearch, sortKey, sortAsc, statusFilter])

  const toggleSort = (key: ClientSortKey) => {
    if (sortKey === key) setSortAsc(a => !a)
    else { setSortKey(key); setSortAsc(false) }
  }

  const pageRows = cd?.clients ?? []

  const SortArrow = ({ col }: { col: ClientSortKey }) => (
    <svg width="10" height="10" viewBox="0 0 10 10" style={{ marginLeft: 3, opacity: sortKey === col ? 1 : 0.3 }}>
      {sortAsc && sortKey === col
        ? <path d="M5 2L9 8H1z" fill="currentColor"/>
        : <path d="M5 8L1 2H9z" fill="currentColor"/>}
    </svg>
  )

  const thSt = (col: ClientSortKey): React.CSSProperties => ({
    fontFamily: F, fontSize: '0.62rem', fontWeight: 700, color: sortKey === col ? 'var(--ink)' : 'var(--ink-3)',
    textTransform: 'uppercase', cursor: 'pointer', userSelect: 'none', whiteSpace: 'nowrap', padding: '0 6px 8px 0',
  })

  if (clLoading && !cd) return <Card><div style={{ textAlign: 'center', padding: 40, color: 'var(--ink-3)', fontFamily: F, fontSize: '0.84rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ animation: 'spin 1s linear infinite' }}><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>Cargando clientes…</div></Card>
  if (!cd) return null

  const { top5 } = cd
  const totalPages = Math.ceil(cd.filtered / PAGE_SIZE)

  // Avatar helper
  const initials = (c: ClientRow) => {
    const n = c.name || c.email || c.phone || '?'
    return n.split(' ').slice(0, 2).map((w: string) => w[0]?.toUpperCase() ?? '').join('') || '?'
  }
  const avatarBg = (c: ClientRow) => {
    const h = (c.email + c.phone).split('').reduce((a, ch) => a + ch.charCodeAt(0), 0)
    const colors = ['#3b82f6','#8b5cf6','#ec4899','#06b6d4','#10b981','#f59e0b','#ef4444']
    return colors[h % colors.length]
  }

  const MEDAL = ['🥇','🥈','🥉']
  const MEDAL_BG = ['linear-gradient(135deg,#FEF3C7,#FDE68A)','linear-gradient(135deg,#F1F5F9,#E2E8F0)','linear-gradient(135deg,#FEF0E0,#FDDBB8)']
  const MEDAL_BORDER = ['#F59E0B','#94A3B8','#B45309']

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, opacity: clLoading ? 0.5 : 1, transition: 'opacity 0.15s', pointerEvents: clLoading ? 'none' : 'auto' }}>

      {/* ── KPIs fila ── */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 10 }}>
        {[
          { label: 'Total clientes', value: cd.total.toLocaleString('es-CL'), color: BLUE },
          { label: 'Ticket promedio', value: clp(cd.avgTicketGlobal), color: 'var(--amber-ink,var(--amber))' },
        ].map(k => (
          <div key={k.label} style={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 16, padding: '16px 18px', borderTop: `4px solid ${k.color}` }}>
            <div style={{ fontFamily: F, fontSize: '0.65rem', fontWeight: 700, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 6 }}>{k.label}</div>
            <div style={{ fontFamily: F, fontSize: '1.45rem', fontWeight: 900, color: 'var(--ink)', lineHeight: 1 }}>{k.value}</div>
          </div>
        ))}
      </div>

      {/* ── Gráfico nuevos vs recurrentes ── */}
      <ClientsAcquisitionChart restaurantId={restaurantId} allBranches={allBranches} />

      {/* ── Top 5 VIP ── */}
      {top5.length > 0 && (
        <Card style={{ padding: '16px 14px' }}>
          <div style={{ fontFamily: F, fontSize: '0.7rem', fontWeight: 800, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '.08em', marginBottom: 14 }}>Top 5 clientes</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {top5.map((c, i) => {
              const lastDate = new Date(c.lastOrderAt)
              const lastLabel = lastDate.toLocaleDateString('es-CL', { day: 'numeric', month: 'short' })
              return (
                <div key={c.email || c.phone} onClick={() => setSelectedClient(c)} style={{
                  cursor: 'pointer',
                  display: 'flex', alignItems: 'flex-start', gap: 10,
                  background: i < 3 ? MEDAL_BG[i] : 'var(--sunk)',
                  border: `1px solid ${i < 3 ? MEDAL_BORDER[i] : 'var(--line)'}`,
                  borderRadius: 14, padding: '12px 14px',
                }}>
                  {/* Posición */}
                  <div style={{ fontSize: i < 3 ? 20 : 13, flexShrink: 0, lineHeight: 1, minWidth: 24, textAlign: 'center', paddingTop: i < 3 ? 0 : 2, fontFamily: F, fontWeight: 800, color: 'var(--ink-3)' }}>
                    {i < 3 ? MEDAL[i] : `${i + 1}°`}
                  </div>
                  {/* Avatar */}
                  <div style={{
                    width: 36, height: 36, borderRadius: '50%', flexShrink: 0,
                    background: avatarBg(c), display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontFamily: F, fontSize: '0.78rem', fontWeight: 900, color: '#fff',
                    boxShadow: '0 2px 6px rgba(0,0,0,.1)',
                  }}>{initials(c)}</div>
                  {/* Info */}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontFamily: F, fontSize: '0.88rem', fontWeight: 800, color: 'var(--ink)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {c.name || c.email || c.phone}
                    </div>
                    {c.name && (c.phone || c.email) && (
                      <div style={{ fontFamily: F, fontSize: '0.65rem', color: 'var(--ink-3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', marginBottom: 4 }}>
                        {c.phone || c.email}
                      </div>
                    )}
                    {/* Stats row */}
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                      <span style={{ fontFamily: F, fontSize: '0.68rem', background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 6, padding: '1px 6px', color: 'var(--ink-2)', fontWeight: 600 }}>
                        {c.orders} {c.orders === 1 ? 'pedido' : 'pedidos'}
                      </span>
                      {c.avgFrequencyDays && (
                        <span style={{ fontFamily: F, fontSize: '0.68rem', background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 6, padding: '1px 6px', color: 'var(--ink-2)', fontWeight: 600 }}>
                          cada {c.avgFrequencyDays}d
                        </span>
                      )}
                      <span style={{ fontFamily: F, fontSize: '0.68rem', background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 6, padding: '1px 6px', color: 'var(--ink-2)', fontWeight: 600 }}>
                        ticket {clp(c.avgTicket)}
                      </span>
                      <span style={{ fontFamily: F, fontSize: '0.68rem', background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 6, padding: '1px 6px', color: 'var(--ink-3)', fontWeight: 600 }}>
                        último {lastLabel}
                      </span>
                    </div>
                    {c.topProduct && (
                      <div style={{ fontFamily: F, fontSize: '0.65rem', color: 'var(--ink-3)', marginTop: 5, display: 'flex', alignItems: 'center', gap: 4 }}>
                        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>
                        Favorito: <strong>{c.topProduct}</strong>
                      </div>
                    )}
                    {(c as any).recovery && (
                      <div style={{ marginTop: 5 }}>
                        <span style={{
                          fontFamily: F, fontSize: '0.62rem', fontWeight: 700, padding: '2px 7px', borderRadius: 5,
                          background: (c as any).recovery.type === 'recovery_incentive' ? '#f0fdf4' : '#eff6ff',
                          color: (c as any).recovery.type === 'recovery_incentive' ? '#16a34a' : '#3b82f6',
                          border: `1px solid ${(c as any).recovery.type === 'recovery_incentive' ? '#bbf7d0' : '#bfdbfe'}`,
                        }}>
                          {(c as any).recovery.type === 'recovery_incentive' ? '🎁 Cupón enviado' : '📧 Recuperación enviada'}
                          {' · '}{new Date((c as any).recovery.sentAt).toLocaleDateString('es-CL', { day: '2-digit', month: 'short' })}
                          {(c as any).recovery.status === 'converted' && ' · ✓ Recuperado'}
                        </span>
                      </div>
                    )}
                  </div>
                  {/* Total gastado */}
                  <div style={{ textAlign: 'right', flexShrink: 0 }}>
                    <div style={{ fontFamily: F, fontSize: '1rem', fontWeight: 900, color: 'var(--ink)' }}>{clpShort(c.totalSpent)}</div>
                    <div style={{ fontFamily: F, fontSize: '0.6rem', color: 'var(--ink-3)', marginTop: 1 }}>gastado</div>
                  </div>
                </div>
              )
            })}
          </div>
        </Card>
      )}

    <Card>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
          <span style={{ fontFamily: F, fontSize: '0.88rem', fontWeight: 800, color: 'var(--ink)' }}>Directorio de clientes</span>
          {clLoading && <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="var(--ink-3)" strokeWidth="2.5" style={{ animation: 'spin 0.8s linear infinite', flexShrink: 0 }}><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>}
        </div>
        <span style={{ fontFamily: F, fontSize: '0.68rem', color: 'var(--ink-3)' }}>{debouncedSearch ? `${cd.filtered} de ${cd.total}` : `${cd.total} únicos`}</span>
      </div>

      {/* Filtro por estado */}
      <div style={{ display: 'flex', gap: 4, marginBottom: 10, flexWrap: 'wrap' }}>
        {([['', 'Todos'], ['active', 'Activos'], ['at_risk', 'En riesgo'], ['churned', 'Perdidos'], ['new', 'Nuevos']] as const).map(([val, label]) => (
          <button key={val} onClick={() => { setStatusFilter(val); setPage(0) }} style={{
            padding: '5px 11px', borderRadius: 7, fontFamily: F, fontSize: '0.74rem', fontWeight: 700,
            border: statusFilter === val ? '1.5px solid var(--ink)' : '1px solid var(--line)',
            background: statusFilter === val ? 'var(--ink)' : 'transparent',
            color: statusFilter === val ? '#fff' : 'var(--ink-2)',
            cursor: 'pointer',
          }}>{label}{cd?.byStatus && val ? ` (${(cd.byStatus as Record<string, number>)[val] ?? 0})` : ''}</button>
        ))}
      </div>

      {/* Buscador */}
      <div style={{ position: 'relative', marginBottom: 14 }}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--ink-3)" strokeWidth="2" style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}>
          <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
        </svg>
        <input
          value={search} onChange={e => setSearch(e.target.value)}
          placeholder="Buscar por nombre, email o teléfono…"
          style={{ width: '100%', boxSizing: 'border-box', fontFamily: F, fontSize: '0.82rem', padding: '8px 12px 8px 32px', background: 'var(--sunk)', border: '1px solid var(--line)', borderRadius: 10, color: 'var(--ink)', outline: 'none', '--placeholder-color': 'var(--ink-2)' } as React.CSSProperties}
        />
        <style>{`input[placeholder="Buscar por nombre, email o teléfono…"]::placeholder{color:var(--ink-2);opacity:1}`}</style>
      </div>

      {/* Tabla */}
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontFamily: F }}>
          <thead>
            <tr>
              <th style={thSt('riskScore')} onClick={() => toggleSort('riskScore')}>
                <span style={{ display: 'inline-flex', alignItems: 'center' }}>Riesgo <SortArrow col="riskScore" /></span>
              </th>
              <th style={{ ...thSt('totalSpent'), textAlign: 'left' }} onClick={() => toggleSort('totalSpent')}>
                <span style={{ display: 'inline-flex', alignItems: 'center' }}>Cliente <SortArrow col="totalSpent" /></span>
              </th>
              <th style={thSt('orders')} onClick={() => toggleSort('orders')}>
                <span style={{ display: 'inline-flex', alignItems: 'center' }}>Pedidos <SortArrow col="orders" /></span>
              </th>
              <th style={thSt('totalSpent')} onClick={() => toggleSort('totalSpent')}>
                <span style={{ display: 'inline-flex', alignItems: 'center' }}>Gastado <SortArrow col="totalSpent" /></span>
              </th>
              <th style={thSt('avgTicket')} onClick={() => toggleSort('avgTicket')}>
                <span style={{ display: 'inline-flex', alignItems: 'center' }}>⌀ Ticket <SortArrow col="avgTicket" /></span>
              </th>
              <th style={thSt('avgFrequencyDays')} onClick={() => toggleSort('avgFrequencyDays')}>
                <span style={{ display: 'inline-flex', alignItems: 'center' }}>Frec. <SortArrow col="avgFrequencyDays" /></span>
              </th>
              <th style={thSt('lastOrderAt')} onClick={() => toggleSort('lastOrderAt')}>
                <span style={{ display: 'inline-flex', alignItems: 'center' }}>Último pedido <SortArrow col="lastOrderAt" /></span>
              </th>
            </tr>
          </thead>
          <tbody>
            {pageRows.map((c, i) => (
              <tr key={c.email || c.phone} onClick={() => setSelectedClient(c)} style={{ background: i % 2 === 0 ? 'transparent' : 'var(--sunk)', borderRadius: 8, cursor: 'pointer' }}>
                {/* Riesgo */}
                <td style={{ padding: '8px 6px 8px 0', textAlign: 'center', width: 56 }}>
                  <div style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
                    <span style={{ fontFamily: F, fontSize: '0.72rem', fontWeight: 900, color: STATUS_COLOR[c.status],
                      background: STATUS_BG[c.status], padding: '2px 7px', borderRadius: 999, whiteSpace: 'nowrap' }}>
                      {STATUS_LABEL[c.status]}
                    </span>
                    {c.riskScore > 0 && <span style={{ fontSize: '0.6rem', color: 'var(--ink-3)', fontFamily: F }}>{c.riskScore}%</span>}
                  </div>
                </td>
                {/* Nombre/email/teléfono + recovery badge */}
                <td style={{ padding: '8px 6px 8px 0', maxWidth: 200, overflow: 'hidden' }}>
                  <div style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--ink)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name || '—'}</div>
                  {c.email && <div style={{ fontSize: '0.67rem', color: 'var(--ink-3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.email}</div>}
                  {c.phone && <div style={{ fontSize: '0.67rem', color: 'var(--ink-3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.phone}</div>}
                  {(c as any).recovery && (() => {
                    const r = (c as any).recovery;
                    const reasonLabels: Record<string, string> = { price: 'Precios', quality: 'Calidad', delivery_slow: 'Delivery lento', delivery_expensive: 'Delivery caro', delivery_time: 'Delivery', bad_service: 'Mala atención', competitor: 'Otro local', no_occasion: 'Sin ocasión', other: 'Otro', moved: 'Se mudó' };
                    return (
                      <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap', marginTop: 3 }}>
                        {r.hasSurvey && (
                          <span style={{ fontFamily: F, fontSize: '0.58rem', fontWeight: 700, padding: '1px 5px', borderRadius: 4, background: '#eff6ff', color: '#3b82f6', border: '1px solid #bfdbfe' }}>
                            📧 Encuesta
                          </span>
                        )}
                        {r.hasCoupon && (
                          <span style={{ fontFamily: F, fontSize: '0.58rem', fontWeight: 700, padding: '1px 5px', borderRadius: 4, background: '#f0fdf4', color: '#16a34a', border: '1px solid #bbf7d0' }}>
                            🎁 Cupón
                          </span>
                        )}
                        {r.status === 'converted' && (
                          <span style={{ fontFamily: F, fontSize: '0.58rem', fontWeight: 700, padding: '1px 5px', borderRadius: 4, background: '#f0fdf4', color: '#16a34a', border: '1px solid #bbf7d0' }}>✓ Recuperado</span>
                        )}
                        {r.surveyReason && (
                          <span style={{ fontFamily: F, fontSize: '0.58rem', fontWeight: 600, padding: '1px 5px', borderRadius: 4, background: '#fff7ed', color: '#c2410c', border: '1px solid #fed7aa' }}>
                            {reasonLabels[r.surveyReason] || r.surveyReason}
                          </span>
                        )}
                      </div>
                    );
                  })()}
                </td>
                {/* Pedidos */}
                <td style={{ padding: '8px 6px', fontSize: '0.82rem', fontWeight: 700, color: 'var(--ink)', textAlign: 'right', whiteSpace: 'nowrap' }}>{c.orders}</td>
                {/* Gastado */}
                <td style={{ padding: '8px 6px', fontSize: '0.82rem', fontWeight: 800, color: 'var(--ink)', textAlign: 'right', whiteSpace: 'nowrap' }}>{clp(c.totalSpent)}</td>
                {/* Ticket prom. */}
                <td style={{ padding: '8px 6px', fontSize: '0.78rem', color: 'var(--ink-2)', textAlign: 'right', whiteSpace: 'nowrap' }}>{clp(c.avgTicket)}</td>
                {/* Frecuencia */}
                <td style={{ padding: '8px 6px', fontSize: '0.78rem', color: 'var(--ink-2)', textAlign: 'right', whiteSpace: 'nowrap' }}>
                  {c.avgFrequencyDays !== null ? `c/${c.avgFrequencyDays}d` : '—'}
                </td>
                {/* Último pedido */}
                <td style={{ padding: '8px 0 8px 6px', fontSize: '0.78rem', color: c.daysSinceLastOrder > 90 ? '#ef4444' : 'var(--ink-2)', textAlign: 'right', whiteSpace: 'nowrap' }}>
                  {c.daysSinceLastOrder === 0 ? 'Hoy' : `Hace ${c.daysSinceLastOrder}d`}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {pageRows.length === 0 && (
          <p style={{ fontFamily: F, fontSize: '0.84rem', color: 'var(--ink-3)', textAlign: 'center', padding: '20px 0' }}>Sin clientes para la búsqueda actual.</p>
        )}
      </div>

      {/* Paginación */}
      {totalPages > 1 && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 14 }}>
          <button onClick={() => setPage(p => Math.max(0, p - 1))} disabled={page === 0}
            style={{ fontFamily: F, fontSize: '0.78rem', fontWeight: 700, padding: '6px 14px', borderRadius: 8, border: '1px solid var(--line)', background: 'var(--sunk)', color: page === 0 ? 'var(--ink-3)' : 'var(--ink)', cursor: page === 0 ? 'not-allowed' : 'pointer', opacity: page === 0 ? 0.5 : 1 }}>
            ← Anterior
          </button>
          <span style={{ fontFamily: F, fontSize: '0.72rem', color: 'var(--ink-3)' }}>
            Página {page + 1} de {totalPages}
          </span>
          <button onClick={() => setPage(p => Math.min(totalPages - 1, p + 1))} disabled={page >= totalPages - 1}
            style={{ fontFamily: F, fontSize: '0.78rem', fontWeight: 700, padding: '6px 14px', borderRadius: 8, border: '1px solid var(--line)', background: 'var(--sunk)', color: page >= totalPages - 1 ? 'var(--ink-3)' : 'var(--ink)', cursor: page >= totalPages - 1 ? 'not-allowed' : 'pointer', opacity: page >= totalPages - 1 ? 0.5 : 1 }}>
            Siguiente →
          </button>
        </div>
      )}
    </Card>

    {selectedClient && (
      <FichaCliente client={selectedClient} restaurantId={restaurantId} allBranches={allBranches} onClose={() => setSelectedClient(null)} />
    )}
    </div>
  )
}

// ── Satisfacción — tab completa ───────────────────────────────────
interface SurveyFullResponse {
  id: string; orderId: string | null; orderNumber: number | null
  orderTotal: number | null; orderType: string | null; orderItems: string[]
  customerName: string | null; customerPhone: string | null
  comment: string | null; createdAt: string
  answers: { id: string; text: string; v: number }[]
}
interface SurveyFullData {
  total: number
  averages: { id: string; text: string; avg: number; count: number }[]
  responses: SurveyFullResponse[]
  starDist: Record<string, number>
  weeklyTrend: { label: string; avg: number; count: number }[]
}

function MiniStars({ avg, size = 11 }: { avg: number; size?: number }) {
  return (
    <span style={{ display: 'inline-flex', gap: 1 }}>
      {[1,2,3,4,5].map(s => (
        <svg key={s} width={size} height={size} viewBox="0 0 24 24"
          fill={s <= Math.round(avg) ? 'var(--amber)' : 'none'}
          stroke="var(--amber)" strokeWidth="2">
          <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
        </svg>
      ))}
    </span>
  )
}

function SatisfaccionTabSection({ restaurantId, allBranches }: { restaurantId: string; allBranches?: BranchInfo[] }) {
  const [data, setData] = useState<SurveyFullData | null>(null)
  const [loading, setLoading] = useState(true)
  const [filterStar, setFilterStar] = useState<number | null>(null)
  const [branchAvgs, setBranchAvgs] = useState<{ name: string; avg: number; count: number }[]>([])

  useEffect(() => {
    setLoading(true)
    const branchIds = allBranches?.map(b => b.id).join(',') ?? ''
    const params = new URLSearchParams({ restaurantId })
    if (branchIds) params.set('branchIds', branchIds)
    const mainFetch = fetch(`/api/panel/ecommerce/survey/responses?${params}`).then(r => r.ok ? r.json() : null)

    // Fetch por sucursal para comparación
    const branchFetches = allBranches && allBranches.length > 1
      ? Promise.all(allBranches.map(b =>
          fetch(`/api/panel/ecommerce/survey/responses?restaurantId=${b.id}`)
            .then(r => r.ok ? r.json() : null)
            .then(d => {
              if (!d || !d.averages || d.total === 0) return null
              const avgs = (d.averages as { avg: number; count: number }[]).filter(a => a.count > 0)
              const overall = avgs.length > 0 ? avgs.reduce((s, a) => s + a.avg, 0) / avgs.length : 0
              return { name: (b as any).branchName || b.name, avg: Math.round(overall * 10) / 10, count: d.total }
            }).catch(() => null)
        )).then(results => results.filter(Boolean) as { name: string; avg: number; count: number }[])
      : Promise.resolve([])

    Promise.all([mainFetch, branchFetches]).then(([d, avgs]) => {
      setData(d)
      setBranchAvgs(avgs)
    }).finally(() => setLoading(false))
  }, [restaurantId, allBranches])

  if (loading) return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 80, color: 'var(--ink-3)', fontFamily: F, fontSize: '0.84rem', gap: 8 }}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ animation: 'spin 1s linear infinite' }}><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>
      Cargando…
    </div>
  )

  if (!data || data.total === 0) return (
    <Card><p style={{ fontFamily: F, color: 'var(--ink-3)', textAlign: 'center', padding: '48px 0', fontSize: '0.84rem' }}>Aún no hay encuestas respondidas.</p></Card>
  )

  const withData = data.averages.filter(a => a.count > 0)
  const overall = withData.length > 0 ? withData.reduce((s, a) => s + a.avg, 0) / withData.length : 0
  const withComment = data.responses.filter(r => r.comment).length
  const pctComment = data.total > 0 ? Math.round((withComment / data.total) * 100) : 0

  // Trend: comparar última semana vs anterior
  const trend = data.weeklyTrend
  const lastWeek = trend[trend.length - 1]
  const prevWeek = trend[trend.length - 2]
  const trendDiff = lastWeek && prevWeek && prevWeek.avg > 0 ? Math.round((lastWeek.avg - prevWeek.avg) * 10) / 10 : null

  // Feed filtrado
  const filtered = filterStar !== null
    ? data.responses.filter(r => {
        const vs = r.answers.map(a => a.v).filter(v => v >= 1 && v <= 5)
        if (!vs.length) return false
        return Math.round(vs.reduce((s,v) => s+v,0) / vs.length) === filterStar
      })
    : data.responses

  const trendMax = Math.max(1, ...trend.map(w => w.avg))
  const starKeys = [5, 4, 3, 2, 1]
  const starTotal = Object.values(data.starDist).reduce((s, v) => s + v, 0)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>

      {/* KPIs */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 8 }}>
        <div style={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 14, padding: '14px 16px', borderTop: '3px solid var(--amber)' }}>
          <div style={{ fontSize: '0.65rem', fontWeight: 700, color: 'var(--ink-3)', fontFamily: F, marginBottom: 6, textTransform: 'uppercase', letterSpacing: '.05em' }}>Promedio global</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontFamily: F, fontSize: '1.6rem', fontWeight: 900, color: 'var(--ink)', lineHeight: 1 }}>{overall.toFixed(1)}</span>
            <MiniStars avg={overall} size={13} />
          </div>
        </div>
        <div style={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 14, padding: '14px 16px', borderTop: `3px solid ${BLUE}` }}>
          <div style={{ fontSize: '0.65rem', fontWeight: 700, color: 'var(--ink-3)', fontFamily: F, marginBottom: 6, textTransform: 'uppercase', letterSpacing: '.05em' }}>Respuestas</div>
          <div style={{ fontFamily: F, fontSize: '1.6rem', fontWeight: 900, color: 'var(--ink)', lineHeight: 1 }}>{data.total}</div>
          <div style={{ fontFamily: F, fontSize: '0.68rem', color: 'var(--ink-3)', marginTop: 3 }}>{pctComment}% con comentario</div>
        </div>
        <div style={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 14, padding: '14px 16px', borderTop: `3px solid ${trendDiff !== null && trendDiff >= 0 ? GREEN : '#ef4444'}` }}>
          <div style={{ fontSize: '0.65rem', fontWeight: 700, color: 'var(--ink-3)', fontFamily: F, marginBottom: 6, textTransform: 'uppercase', letterSpacing: '.05em' }}>Esta semana</div>
          <div style={{ fontFamily: F, fontSize: '1.6rem', fontWeight: 900, color: 'var(--ink)', lineHeight: 1 }}>{lastWeek?.avg > 0 ? lastWeek.avg.toFixed(1) : '—'}</div>
          {trendDiff !== null && (
            <div style={{ fontFamily: F, fontSize: '0.68rem', color: trendDiff >= 0 ? GREEN : '#ef4444', marginTop: 3 }}>
              {trendDiff >= 0 ? '+' : ''}{trendDiff} vs semana anterior
            </div>
          )}
        </div>
      </div>

      {/* Promedio por sucursal */}
      {branchAvgs.length > 1 && (
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          {branchAvgs.sort((a, b) => b.avg - a.avg).map(b => (
            <div key={b.name} style={{ flex: '1 1 140px', background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 12, padding: '12px 14px', minWidth: 130 }}>
              <div style={{ fontFamily: F, fontSize: '0.72rem', fontWeight: 700, color: 'var(--ink-3)', marginBottom: 6, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{b.name}</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ fontFamily: F, fontSize: '1.2rem', fontWeight: 900, color: b.avg >= 4 ? GREEN : b.avg >= 3 ? '#f59e0b' : '#ef4444' }}>{b.avg}</span>
                <MiniStars avg={b.avg} size={11} />
              </div>
              <div style={{ fontFamily: F, fontSize: '0.64rem', color: 'var(--ink-3)', marginTop: 2 }}>{b.count} respuestas</div>
            </div>
          ))}
        </div>
      )}

      {/* Tendencia semanal */}
      <Card>
        <div style={{ fontFamily: F, fontSize: '0.82rem', fontWeight: 800, color: 'var(--ink)', marginBottom: 14 }}>Tendencia — últimas 8 semanas</div>
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6, height: 100 }}>
          {trend.map((w, i) => {
            const pct = w.avg > 0 ? Math.max(4, Math.round((w.avg / 5) * 100)) : 0
            const isLast = i === trend.length - 1
            return (
              <div key={i} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', height: '100%' }}>
                <div style={{ flex: 1, width: '100%', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
                  <div style={{ position: 'relative', width: '70%', height: `${pct}%`, background: isLast ? 'var(--amber)' : 'var(--amber-tint)', borderRadius: '4px 4px 0 0', minHeight: w.count > 0 ? 4 : 0 }}>
                    {w.avg > 0 && (
                      <span style={{ position: 'absolute', bottom: '100%', left: '50%', transform: 'translateX(-50%)', marginBottom: 2, fontFamily: F, fontSize: '0.58rem', fontWeight: 800, color: 'var(--ink)', whiteSpace: 'nowrap' }}>{w.avg.toFixed(1)}</span>
                    )}
                  </div>
                </div>
                <span style={{ fontFamily: F, fontSize: '0.56rem', color: 'var(--ink-3)', marginTop: 4, textAlign: 'center', lineHeight: 1.2 }}>{w.label}</span>
                {w.count > 0 && <span style={{ fontFamily: F, fontSize: '0.52rem', color: 'var(--ink-3)' }}>{w.count}r</span>}
              </div>
            )
          })}
        </div>
      </Card>

      {/* Por pregunta + distribución en fila */}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        {withData.length > 0 && (
          <Card style={{ flex: '2 1 240px', minWidth: 0 }}>
            <div style={{ fontFamily: F, fontSize: '0.82rem', fontWeight: 800, color: 'var(--ink)', marginBottom: 14 }}>Por pregunta</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {withData.map(a => (
                <div key={a.id}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 5 }}>
                    <span style={{ fontFamily: F, fontSize: '0.78rem', color: 'var(--ink-2)', flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.text}</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
                      <MiniStars avg={a.avg} size={10} />
                      <span style={{ fontFamily: F, fontSize: '0.78rem', fontWeight: 800, color: 'var(--ink)', minWidth: 24, textAlign: 'right' }}>{a.avg.toFixed(1)}</span>
                    </div>
                  </div>
                  <div style={{ height: 5, borderRadius: 999, background: 'var(--sunk)', overflow: 'hidden' }}>
                    <div style={{ width: `${(a.avg / 5) * 100}%`, height: '100%', background: a.avg >= 4 ? GREEN : a.avg >= 3 ? 'var(--amber)' : '#ef4444', borderRadius: 999, transition: 'width .3s' }} />
                  </div>
                </div>
              ))}
            </div>
          </Card>
        )}

        {/* Distribución ★ */}
        <Card style={{ flex: '1 1 160px', minWidth: 0 }}>
          <div style={{ fontFamily: F, fontSize: '0.82rem', fontWeight: 800, color: 'var(--ink)', marginBottom: 14 }}>Distribución ★</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {starKeys.map(s => {
              const cnt = data.starDist[s] ?? 0
              const pct = starTotal > 0 ? Math.round((cnt / starTotal) * 100) : 0
              const isActive = filterStar === s
              return (
                <button key={s} onClick={() => setFilterStar(isActive ? null : s)}
                  style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', textAlign: 'left' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 3 }}>
                    <span style={{ fontFamily: F, fontSize: '0.72rem', fontWeight: 700, color: isActive ? 'var(--amber)' : 'var(--ink-2)', minWidth: 12 }}>{s}★</span>
                    <div style={{ flex: 1, height: 6, borderRadius: 999, background: 'var(--sunk)', overflow: 'hidden' }}>
                      <div style={{ width: `${pct}%`, height: '100%', background: isActive ? 'var(--amber)' : 'var(--amber-tint)', borderRadius: 999 }} />
                    </div>
                    <span style={{ fontFamily: F, fontSize: '0.68rem', color: 'var(--ink-3)', minWidth: 28, textAlign: 'right' }}>{cnt}</span>
                  </div>
                </button>
              )
            })}
          </div>
          {filterStar !== null && (
            <button onClick={() => setFilterStar(null)} style={{ marginTop: 10, fontFamily: F, fontSize: '0.72rem', fontWeight: 700, color: 'var(--amber-ink,var(--amber))', background: 'var(--amber-tint)', border: 'none', borderRadius: 8, padding: '5px 10px', cursor: 'pointer', width: '100%' }}>
              Ver todas
            </button>
          )}
        </Card>
      </div>

      {/* Feed de respuestas */}
      <div style={{ fontFamily: F, fontSize: '0.7rem', fontWeight: 800, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '.08em', marginTop: 6 }}>
        {filterStar !== null ? `Respuestas ${filterStar}★ — ${filtered.length}` : `Todas las respuestas — ${filtered.length}`}
      </div>

      {filtered.length === 0 && (
        <Card><p style={{ fontFamily: F, color: 'var(--ink-3)', textAlign: 'center', padding: '24px 0', fontSize: '0.84rem' }}>Sin respuestas para este filtro.</p></Card>
      )}

      {filtered.slice(0, 100).map(resp => {
        const validVs = resp.answers.map(a => a.v).filter(v => v >= 1 && v <= 5)
        const avgResp = validVs.length > 0 ? validVs.reduce((s, v) => s + v, 0) / validVs.length : null
        const dateStr = new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'short', year: '2-digit' }).format(new Date(resp.createdAt))
        const initials = (resp.customerName || '?').trim().split(' ').map(w => w[0]).slice(0, 2).join('').toUpperCase()
        const orderTypeLabel = resp.orderType === 'delivery' ? 'Delivery' : resp.orderType === 'pickup' ? 'Retiro' : resp.orderType === 'dine-in' ? 'Mesa' : null

        return (
          <Card key={resp.id} style={{ padding: '14px 16px' }}>
            {/* Header */}
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, marginBottom: 10 }}>
              <div style={{ width: 36, height: 36, borderRadius: '50%', background: avgResp !== null && avgResp >= 4 ? 'var(--jade-tint)' : avgResp !== null && avgResp >= 3 ? 'var(--amber-tint)' : '#fef2f2', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <span style={{ fontFamily: F, fontSize: '0.75rem', fontWeight: 800, color: avgResp !== null && avgResp >= 4 ? 'var(--jade)' : avgResp !== null && avgResp >= 3 ? 'var(--amber)' : '#ef4444' }}>{initials}</span>
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span style={{ fontFamily: F, fontSize: '0.84rem', fontWeight: 700, color: 'var(--ink)' }}>{resp.customerName || 'Sin nombre'}</span>
                  {resp.customerPhone && <span style={{ fontFamily: F, fontSize: '0.72rem', color: 'var(--ink-3)' }}>{resp.customerPhone}</span>}
                  {avgResp !== null && <MiniStars avg={avgResp} size={12} />}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 2, flexWrap: 'wrap' }}>
                  <span style={{ fontFamily: F, fontSize: '0.68rem', color: 'var(--ink-3)' }}>{dateStr}</span>
                  {resp.orderNumber && <span style={{ fontFamily: F, fontSize: '0.68rem', color: 'var(--ink-3)' }}>· Pedido #{resp.orderNumber}</span>}
                  {orderTypeLabel && <span style={{ fontFamily: F, fontSize: '0.65rem', fontWeight: 700, color: BLUE, background: `${BLUE}18`, padding: '1px 7px', borderRadius: 999 }}>{orderTypeLabel}</span>}
                  {(resp as any).branchName && <span style={{ fontFamily: F, fontSize: '0.62rem', fontWeight: 700, color: 'var(--ink-3)', background: 'var(--sunk)', padding: '1px 7px', borderRadius: 999, border: '1px solid var(--line)' }}>{(resp as any).branchName}</span>}
                  {resp.orderTotal && <span style={{ fontFamily: F, fontSize: '0.68rem', fontWeight: 700, color: 'var(--ink-2)' }}>{clp(resp.orderTotal)}</span>}
                </div>
              </div>
            </div>

            {/* Lo que pidió */}
            {resp.orderItems.length > 0 && (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
                {resp.orderItems.map((item, i) => (
                  <span key={i} style={{ fontFamily: F, fontSize: '0.7rem', color: 'var(--ink-2)', background: 'var(--sunk)', borderRadius: 8, padding: '3px 10px' }}>{item}</span>
                ))}
              </div>
            )}

            {/* Ratings por pregunta */}
            {resp.answers.filter(a => a.v >= 1 && a.v <= 5).length > 1 && (
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: resp.comment ? 10 : 0 }}>
                {resp.answers.filter(a => a.v >= 1 && a.v <= 5).map(a => (
                  <div key={a.id} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <span style={{ fontFamily: F, fontSize: '0.6rem', color: 'var(--ink-3)', textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap', maxWidth: 100 }}>{a.text}</span>
                    <MiniStars avg={a.v} size={10} />
                  </div>
                ))}
              </div>
            )}

            {/* Comentario */}
            {resp.comment && (
              <div style={{ background: 'var(--sunk)', borderRadius: 10, padding: '8px 12px', borderLeft: '3px solid var(--amber)' }}>
                <span style={{ fontFamily: F, fontSize: '0.78rem', color: 'var(--ink)', fontStyle: 'italic' }}>"{resp.comment}"</span>
              </div>
            )}
          </Card>
        )
      })}

      {filtered.length > 100 && (
        <p style={{ fontFamily: F, fontSize: '0.74rem', color: 'var(--ink-3)', textAlign: 'center', margin: '4px 0' }}>Mostrando 100 de {filtered.length}</p>
      )}
    </div>
  )
}

type ReportSubSection = 'dashboard' | 'delivery' | 'mesa' | 'platos' | 'clientes' | 'comportamiento' | 'satisfaccion' | 'recuperacion'

const SUB_SECTIONS: { id: ReportSubSection; label: string; icon: React.ReactNode }[] = [
  {
    id: 'dashboard',
    label: 'Resumen',
    icon: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/>
        <rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>
      </svg>
    ),
  },
  {
    id: 'delivery',
    label: 'Delivery',
    icon: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M5 17H3a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v3"/>
        <rect x="9" y="11" width="14" height="10" rx="2"/><circle cx="12" cy="21" r="1"/><circle cx="20" cy="21" r="1"/>
      </svg>
    ),
  },
  {
    id: 'mesa',
    label: 'Mesa',
    icon: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v10"/><path d="M19 8v10"/>
        <path d="M3 18h18"/>
      </svg>
    ),
  },
  {
    id: 'platos',
    label: 'Platos',
    icon: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <circle cx="12" cy="12" r="10"/><path d="M12 2a10 10 0 0 1 0 20"/><path d="M2 12h20"/>
      </svg>
    ),
  },
  {
    id: 'clientes',
    label: 'Clientes',
    icon: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <circle cx="9" cy="7" r="4"/><path d="M3 21v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2"/>
        <path d="M16 3.13a4 4 0 0 1 0 7.75"/><path d="M21 21v-2a4 4 0 0 0-3-3.87"/>
      </svg>
    ),
  },
  {
    id: 'recuperacion',
    label: 'Recuperación',
    icon: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M3 21v-5h5"/>
      </svg>
    ),
  },
  {
    id: 'comportamiento',
    label: 'Comportamiento',
    icon: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>
      </svg>
    ),
  },
  {
    id: 'satisfaccion',
    label: 'Satisfacción',
    icon: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <circle cx="12" cy="12" r="10"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><line x1="9" y1="9" x2="9.01" y2="9"/><line x1="15" y1="9" x2="15.01" y2="9"/>
      </svg>
    ),
  },
]

export default function PosReportesPanel({ restaurantId, title, onBack, allBranches, initialTab, initialFrom, initialTo, initialChart, onStateChange }: { restaurantId: string; title?: string; onDone?: () => void; onBack?: () => void; allBranches?: BranchInfo[]; initialTab?: string; initialFrom?: string; initialTo?: string; initialChart?: string; onStateChange?: (tab: string, from: string, to: string, chart: string, branch: string) => void }) {
  const [subSection, setSubSection] = useState<ReportSubSection>((initialTab as ReportSubSection) ?? 'dashboard')
  const [data, setData] = useState<Report | null>(null)
  const [branchReports, setBranchReports] = useState<{ id: string; name: string; data: Report }[]>([])
  const [prevBranchReports, setPrevBranchReports] = useState<{ id: string; sales: number }[]>([])
  const [loading, setLoading] = useState(true)
  const [prevData, setPrevData] = useState<{ ordersCount: number; productSales: number; deliveryTotal: number; isHourly: boolean } | null>(null)
  const [heatPoints, setHeatPoints] = useState<HeatPt[]>([])
  const [chartView, setChartView] = useState<'hora' | 'día' | 'semana' | 'mes' | 'año'>((initialChart as 'hora' | 'día' | 'semana' | 'mes' | 'año') ?? 'hora')
  const [chartSelectedDate, setChartSelectedDate] = useState<string | null>(null)
  const [recoveryClient, setRecoveryClient] = useState<ClientRow | null>(null)
  const today = chileTodayLocal()
  const [fromDate, setFromDate] = useState(initialFrom ?? today)
  const [toDate, setToDate] = useState(initialTo ?? today)

  // Sincronizar estado con URL cuando se usa como página standalone
  const _stateChangeRef = useRef(false)
  useEffect(() => {
    if (!_stateChangeRef.current) { _stateChangeRef.current = true; return }
    onStateChange?.(subSection, fromDate, toDate, chartView, allBranches && allBranches.length > 1 ? 'todas' : restaurantId)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subSection, fromDate, toDate, chartView])

  const fetchReport = useCallback(async () => {
    if (!restaurantId) return
    setLoading(true); setData(null); setBranchReports([]); setPrevBranchReports([])
    try {
      if (allBranches && allBranches.length > 1) {
        const results = await Promise.all(
          allBranches.map(b =>
            fetch(`/api/panel/ecommerce/pos-orders/report?restaurantId=${b.id}&from=${fromDate}&to=${toDate}`)
              .then(r => r.ok ? r.json() : null).catch(() => null)
          )
        )
        const valid = results.filter(Boolean) as Report[]
        // Per-branch reports for the branch breakdown
        const br: { id: string; name: string; data: Report }[] = []
        for (let i = 0; i < allBranches.length; i++) {
          if (results[i]) br.push({ id: allBranches[i].id, name: allBranches[i].branchName || allBranches[i].name, data: results[i]! })
        }
        setBranchReports(br)
        if (valid.length > 0) {
          setData({
            ordersCount: valid.reduce((s, r) => s + r.ordersCount, 0),
            productSales: valid.reduce((s, r) => s + r.productSales, 0),
            deliveryTotal: valid.reduce((s, r) => s + r.deliveryTotal, 0),
            tipsTotal: valid.reduce((s, r) => s + r.tipsTotal, 0),
            discountTotal: valid.reduce((s, r) => s + (r.discountTotal ?? 0), 0),
            grossTotal: valid.reduce((s, r) => s + r.grossTotal, 0),
            hourly: mergeByKey(valid.flatMap(r => r.hourly), 'hour', ['sales', 'orders']).sort((a, b) => a.hour - b.hour),
            channels: mergeByKey(valid.flatMap(r => r.channels), 'name', ['sales', 'orders']),
            products: mergeByKey(valid.flatMap(r => r.products), 'name', ['qty', 'revenue']).sort((a, b) => b.qty - a.qty),
            byType: mergeByKey(valid.flatMap(r => r.byType), 'type', ['sales', 'orders']).map(x => ({ ...x, label: valid[0].byType.find((t: TypeBucket) => t.type === x.type)?.label ?? x.type })),
            paymentMethods: mergeByKey(valid.flatMap(r => r.paymentMethods ?? []), 'method', ['count', 'amount']).map(x => ({ ...x, label: x.label || valid.flatMap(r => r.paymentMethods ?? []).find((m: any) => m.method === x.method)?.label || x.method })),
            monthly: { month: valid[0].monthly.month, days: mergeByKey(valid.flatMap(r => r.monthly.days), 'day', ['sales', 'orders']).sort((a, b) => a.day - b.day) },
            byDay: mergeByKey(valid.flatMap(r => r.byDay ?? []), 'ymd', ['sales', 'orders']).sort((a: any, b: any) => a.ymd.localeCompare(b.ymd)),
            byMonth: mergeByKey(valid.flatMap(r => r.byMonth ?? []), 'ym', ['sales', 'orders']).sort((a: any, b: any) => a.ym.localeCompare(b.ym)),
            byYear: mergeByKey(valid.flatMap(r => r.byYear ?? []), 'yr', ['sales', 'orders']).sort((a: any, b: any) => a.yr.localeCompare(b.yr)),
            dineInStats: (() => {
              const withDine = valid.filter(r => r.dineInStats && r.dineInStats.totalOrders > 0)
              if (withDine.length === 0) return undefined
              return {
                totalOrders: withDine.reduce((s, r) => s + r.dineInStats!.totalOrders, 0),
                totalSales: withDine.reduce((s, r) => s + r.dineInStats!.totalSales, 0),
                avgTicket: (() => { const o = withDine.reduce((s, r) => s + r.dineInStats!.totalOrders, 0); const v = withDine.reduce((s, r) => s + r.dineInStats!.totalSales, 0); return o > 0 ? Math.round(v / o) : 0 })(),
                tables: mergeByKey(withDine.flatMap(r => r.dineInStats?.tables ?? []), 'table', ['orders', 'sales']).sort((a: any, b: any) => b.orders - a.orders),
                hourly: mergeByKey(withDine.flatMap(r => r.dineInStats?.hourly ?? []), 'hour', ['orders']).sort((a: any, b: any) => a.hour - b.hour),
                bySector: (() => {
                  const merged = mergeByKey(withDine.flatMap(r => r.dineInStats?.bySector ?? []), 'sector', ['orders', 'sales'])
                  const tot = merged.reduce((s: number, x: any) => s + x.sales, 0)
                  return merged.map((x: any) => ({ ...x, pct: tot > 0 ? Math.round((x.sales / tot) * 1000) / 10 : 0 })).sort((a: any, b: any) => b.sales - a.sales)
                })(),
                history: withDine.flatMap(r => r.dineInStats?.history ?? []).sort((a: any, b: any) => new Date(b.openedAt ?? 0).getTime() - new Date(a.openedAt ?? 0).getTime()),
              }
            })(),
            deliveryTimes: (() => {
              const allOrders = valid.flatMap(r => r.deliveryTimes?.orders ?? []).sort((a, b) => {
                if (a.totalMin == null && b.totalMin == null) return 0
                if (a.totalMin == null) return 1
                if (b.totalMin == null) return -1
                return a.totalMin - b.totalMin
              })
              const n = allOrders.length
              if (n === 0) return { count: 0, avgTotal: null, avgPrep: null, avgTransit: null, pctUnder30: null, pctUnder45: null, pctUnder60: null, orders: [] }
              const avg = (arr: number[]) => arr.length > 0 ? Math.round(arr.reduce((s, v) => s + v, 0) / arr.length) : null
              const completed = allOrders.filter(o => o.totalMin != null)
              const c = completed.length
              return {
                count: n,
                avgTotal: avg(completed.map(o => o.totalMin!)),
                avgPrep: avg(allOrders.filter(o => o.prepMin != null).map(o => o.prepMin!)),
                avgTransit: avg(allOrders.filter(o => o.transitMin != null).map(o => o.transitMin!)),
                pctUnder30: c > 0 ? Math.round((completed.filter(o => o.totalMin! <= 30).length / c) * 100) : null,
                pctUnder45: c > 0 ? Math.round((completed.filter(o => o.totalMin! <= 45).length / c) * 100) : null,
                pctUnder60: c > 0 ? Math.round((completed.filter(o => o.totalMin! <= 60).length / c) * 100) : null,
                orders: allOrders,
              }
            })(),
          })
        }
      } else {
        const r = await fetch(`/api/panel/ecommerce/pos-orders/report?restaurantId=${restaurantId}&from=${fromDate}&to=${toDate}`)
        const d = await r.json()
        if (r.ok) setData(d)
      }
      // Coordenadas para el mapa de calor (pedidos delivery con lat/lng)
      const branches = allBranches && allBranches.length > 1 ? allBranches : [{ id: restaurantId }]
      const heatResults = await Promise.all(
        branches.map(b =>
          fetch(`/api/panel/ecommerce/pos-orders/delivery-locations?restaurantId=${b.id}&from=${fromDate}&to=${toDate}`)
            .then(r => r.ok ? r.json() : { points: [] }).catch(() => ({ points: [] }))
        )
      )
      setHeatPoints(heatResults.flatMap((r: { points: HeatPt[] }) => r.points))
    } catch { /* noop */ }
    setLoading(false)
  }, [restaurantId, fromDate, toDate, allBranches])

  useEffect(() => { fetchReport() }, [fetchReport])

  // Fetch del período anterior en paralelo para los deltas del dashboard.
  // Para "Hoy" se recorta por hora (mismo punto en el día) para comparación justa.
  useEffect(() => {
    if (!restaurantId) return
    const { prevFrom, prevTo } = prevPeriod(fromDate, toDate)
    const isToday = fromDate === toDate && fromDate === chileTodayLocal()
    const hourParam = isToday ? `&untilHour=${chileHourNow()}` : ''
    setPrevData(null)
    let cancelled = false
    const run = async () => {
      try {
        if (allBranches && allBranches.length > 1) {
          const results = await Promise.all(
            allBranches.map(b =>
              fetch(`/api/panel/ecommerce/pos-orders/report?restaurantId=${b.id}&from=${prevFrom}&to=${prevTo}${hourParam}`)
                .then(r => r.ok ? r.json() : null).catch(() => null)
            )
          )
          if (cancelled) return
          const valid = results.filter(Boolean) as Report[]
          if (valid.length > 0) setPrevData({
            ordersCount: valid.reduce((s, r) => s + r.ordersCount, 0),
            productSales: valid.reduce((s, r) => s + r.productSales, 0),
            deliveryTotal: valid.reduce((s, r) => s + (r.deliveryTotal ?? 0), 0),
            isHourly: isToday,
          })
          // Per-branch prev sales for delta comparison
          const pbr: { id: string; sales: number }[] = []
          for (let i = 0; i < allBranches.length; i++) {
            pbr.push({ id: allBranches[i].id, sales: results[i]?.productSales ?? 0 })
          }
          setPrevBranchReports(pbr)
        } else {
          const r = await fetch(`/api/panel/ecommerce/pos-orders/report?restaurantId=${restaurantId}&from=${prevFrom}&to=${prevTo}${hourParam}`)
          if (cancelled || !r.ok) return
          const d = await r.json()
          setPrevData({ ordersCount: d.ordersCount, productSales: d.productSales, deliveryTotal: d.deliveryTotal ?? 0, isHourly: isToday })
        }
      } catch { /* noop */ }
    }
    run()
    return () => { cancelled = true }
  }, [restaurantId, fromDate, toDate, allBranches])

  const singleDay = fromDate === toDate
  return (
    <div className="pos-scroll">
      <div style={{ maxWidth: 1100, margin: '0 auto', width: '100%', padding: '20px 16px 48px' }}>

        {/* Title row */}
        {title && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 20 }}>
            {onBack && (
              <button onClick={onBack} style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '5px 10px', border: '1px solid var(--line)', borderRadius: 10, background: 'var(--sunk)', cursor: 'pointer', color: 'var(--ink-2)', fontFamily: F, fontSize: '0.82rem', fontWeight: 600, flexShrink: 0 }}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="M15 18l-6-6 6-6"/></svg>
              </button>
            )}
            <p className="pos-inner-title" style={{ margin: 0, flex: 1 }}>{title}</p>
          </div>
        )}

        {/* Sub-section tabs */}
        <div style={{ position: 'relative', marginBottom: 14 }}>
          <div className="pos-report-tabs" style={{ display: 'flex', gap: 4, background: 'var(--sunk)', borderRadius: 12, padding: 4, overflowX: 'auto', scrollbarWidth: 'none' }}>
            <style>{`.pos-report-tabs::-webkit-scrollbar{display:none}`}</style>
            {SUB_SECTIONS.map(s => (
              <button
                key={s.id}
                onClick={() => setSubSection(s.id)}
                style={{
                  flex: '0 0 auto', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5,
                  padding: '10px 15px', borderRadius: 9, border: 'none', cursor: 'pointer',
                  fontFamily: F, fontSize: '0.82rem', fontWeight: 700, transition: '.15s', whiteSpace: 'nowrap',
                  background: subSection === s.id ? 'var(--surface)' : 'transparent',
                  color: subSection === s.id ? 'var(--ink)' : 'var(--ink-3)',
                  boxShadow: subSection === s.id ? '0 1px 4px rgba(0,0,0,.08)' : 'none',
                }}
              >
                {s.icon}
                {s.label}
              </button>
            ))}
          </div>
          {/* Right-edge fade to hint at horizontal scrollability */}
          <div style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: 48, borderRadius: '0 12px 12px 0', background: 'linear-gradient(to right, transparent, var(--sunk))', pointerEvents: 'none' }} />
        </div>

        {/* Platos sub-section */}
        {subSection === 'platos' && (
          <>
            <DateRangePicker fromDate={fromDate} toDate={toDate} today={today}
              onFromChange={v => { setFromDate(v); if (v > toDate) setToDate(v) }}
              onToChange={v => { setToDate(v); if (v < fromDate) setFromDate(v) }}
              onReset={() => { setFromDate(today); setToDate(today) }}
              onRange={(f, t) => { setFromDate(f); setToDate(t) }}
              onRefresh={fetchReport} />
            <PlatosSection
              restaurantId={restaurantId}
              fromDate={fromDate}
              toDate={toDate}
              products={data?.products ?? []}
              loading={loading}
            />
            {/* Top 10 por sucursal */}
            {branchReports.length > 1 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginTop: 10 }}>
                <div style={{ fontFamily: 'var(--mono)', fontSize: '0.64rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.06em', color: 'var(--ink-3)' }}>Top 10 por sucursal</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))', gap: 10 }}>
                  {branchReports.map(br => {
                    const top = (br.data.products || []).sort((a: any, b: any) => b.qty - a.qty).slice(0, 10)
                    if (!top.length) return null
                    return (
                      <div key={br.id} style={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 12, padding: '12px 14px', overflow: 'hidden' }}>
                        <div style={{ fontFamily: F, fontSize: '0.76rem', fontWeight: 800, color: 'var(--ink)', marginBottom: 10, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{br.name}</div>
                        {top.map((p: any, i: number) => (
                          <div key={p.name} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, padding: '6px 0', borderTop: i > 0 ? '1px solid var(--line)' : 'none' }}>
                            <span style={{ fontFamily: 'var(--mono)', fontSize: '0.68rem', fontWeight: 800, color: 'var(--ink-3)', width: 18, textAlign: 'right', flexShrink: 0 }}>{i + 1}</span>
                            <span style={{ fontFamily: F, fontSize: '0.78rem', color: 'var(--ink)', flex: 1, minWidth: 0, lineHeight: 1.3, overflowWrap: 'anywhere' }}>{p.name}</span>
                            <span style={{ fontFamily: 'var(--mono)', fontSize: '0.72rem', fontWeight: 700, color: 'var(--ink-2)', flexShrink: 0 }}>{p.qty}</span>
                          </div>
                        ))}
                      </div>
                    )
                  })}
                </div>
              </div>
            )}
          </>
        )}

        {/* Clientes sub-section */}
        {subSection === 'clientes' && (
          <ClientsSection restaurantId={restaurantId} allBranches={allBranches} />
        )}

        {/* Satisfacción sub-section */}
        {subSection === 'satisfaccion' && (
          <SatisfaccionTabSection restaurantId={restaurantId} allBranches={allBranches} />
        )}

        {/* Recuperación sub-section */}
        {subSection === 'recuperacion' && (
          <SectionErrorBoundary name="recuperacion">
          <RecuperacionSection
            restaurantId={restaurantId}
            allBranches={allBranches ? allBranches.map(b => ({ id: b.id })) : undefined}
            onSelectClient={async (c) => {
              // Buscar datos reales del cliente por email/phone
              try {
                const params = new URLSearchParams({ restaurantId })
                if (c.email) params.set('email', c.email)
                if (c.phone) params.set('phone', c.phone)
                const res = await fetch(`/api/panel/ecommerce/pos-orders/customer?${params}`)
                if (res.ok) {
                  const d = await res.json()
                  if (d.orders?.length > 0) {
                    const orders = d.orders as { totalAmount: number; deliveryFee: number; tipAmount: number; createdAt: string }[]
                    const totalSpent = orders.reduce((s, o) => s + Math.max(0, (o.totalAmount || 0) - (o.deliveryFee || 0) - propinaRestable(o)), 0)
                    const avgTicket = orders.length > 0 ? Math.round(totalSpent / orders.length) : 0
                    const daysSince = orders[0] ? Math.round((Date.now() - new Date(orders[0].createdAt).getTime()) / 86400000) : 0
                    const freq = orders.length >= 2 ? Math.round((new Date(orders[0].createdAt).getTime() - new Date(orders[orders.length - 1].createdAt).getTime()) / 86400000 / (orders.length - 1)) : null
                    // Calcular status real (misma lógica que client-segmentation.ts)
                    const status = freq === null ? 'new' as const : daysSince > 90 ? 'churned' as const : daysSince > 45 ? (daysSince / freq >= 3 ? 'churned' as const : 'at_risk' as const) : daysSince / freq < 1.5 ? 'active' as const : daysSince / freq < 3 ? 'at_risk' as const : 'churned' as const
                    setRecoveryClient({
                      email: c.email, name: c.name, phone: c.phone || '',
                      orders: orders.length, totalSpent, avgTicket,
                      lastOrderAt: orders[0]?.createdAt || '', firstOrderAt: orders[orders.length - 1]?.createdAt || '',
                      daysSinceLastOrder: daysSince, avgFrequencyDays: freq,
                      status, riskScore: 0, score: 0, topProduct: null,
                    })
                    return
                  }
                }
              } catch { /* fallback */ }
              setRecoveryClient({ email: c.email, name: c.name, phone: c.phone || '', orders: 0, totalSpent: 0, avgTicket: 0, lastOrderAt: '', firstOrderAt: '', daysSinceLastOrder: 0, avgFrequencyDays: null, status: 'new' as const, riskScore: 0, score: 0, topProduct: null })
            }}
          />
          </SectionErrorBoundary>
        )}
        {recoveryClient && (
          <SectionErrorBoundary name="ficha-cliente-recuperacion">
          <FichaCliente client={recoveryClient} restaurantId={restaurantId} allBranches={allBranches} onClose={() => setRecoveryClient(null)} />
          </SectionErrorBoundary>
        )}

        {/* Comportamiento sub-section */}
        {subSection === 'comportamiento' && (
          <>
            <DateRangePicker fromDate={fromDate} toDate={toDate} today={today}
              onFromChange={v => { setFromDate(v); if (v > toDate) setToDate(v) }}
              onToChange={v => { setToDate(v); if (v < fromDate) setFromDate(v) }}
              onReset={() => { setFromDate(today); setToDate(today) }}
              onRange={(f, t) => { setFromDate(f); setToDate(t) }} />
            <StoreEventsPanel restaurantId={restaurantId} fromDate={fromDate} toDate={toDate} />
          </>
        )}

        {/* Delivery sub-section */}
        {subSection === 'delivery' && (
          <>
            <DateRangePicker fromDate={fromDate} toDate={toDate} today={today}
              onFromChange={v => { setFromDate(v); if (v > toDate) setToDate(v) }}
              onToChange={v => { setToDate(v); if (v < fromDate) setFromDate(v) }}
              onReset={() => { setFromDate(today); setToDate(today) }}
              onRange={(f, t) => { setFromDate(f); setToDate(t) }}
              onRefresh={fetchReport} />
            {loading ? (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 60, color: 'var(--ink-3)', fontFamily: F, fontSize: '0.84rem', gap: 8 }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ animation: 'spin 1s linear infinite' }}><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>
                Cargando…
              </div>
            ) : !data ? (
              <div style={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 16, padding: '48px 24px', textAlign: 'center' }}>
                <p style={{ fontFamily: F, color: 'var(--ink-3)', fontSize: '0.84rem' }}>No se pudo cargar el reporte.</p>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {data.deliveryTimes ? (
                  <>
                    <DeliveryTimesChart orders={data.deliveryTimes.orders} />
                    <SectionLabel>Tiempos de entrega</SectionLabel>
                    <DeliveryTimesSection
                      dt={data.deliveryTimes}
                      restaurantId={restaurantId}
                      selectedDate={chartSelectedDate}
                      onDateClick={d => setChartSelectedDate(d || null)}
                    />
                    <DeliveryCostChart
                      orders={data.deliveryTimes.orders}
                      selectedDate={chartSelectedDate}
                      onDateClick={d => setChartSelectedDate(d || null)}
                    />
                  </>
                ) : (
                  <div style={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 16, padding: '48px 24px', textAlign: 'center' }}>
                    <p style={{ fontFamily: F, color: 'var(--ink-3)', fontSize: '0.84rem' }}>Sin pedidos delivery en el período.</p>
                  </div>
                )}
                {heatPoints.length > 0 && (
                  <>
                    <SectionLabel>Dónde salen los pedidos</SectionLabel>
                    <div style={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 16, padding: 14 }}>
                      <div style={{ fontSize: 12, color: 'var(--ink-3)', fontFamily: F, marginBottom: 10 }}>
                        {heatPoints.length} pedido{heatPoints.length !== 1 ? 's' : ''} con ubicación
                      </div>
                      <DeliveryHeatmap points={heatPoints} restaurantId={restaurantId} allBranches={allBranches} fromDate={fromDate} toDate={toDate} />
                    </div>
                  </>
                )}
              </div>
            )}
          </>
        )}

        {/* Mesa sub-section */}
        {subSection === 'mesa' && (
          <>
            <DateRangePicker fromDate={fromDate} toDate={toDate} today={today}
              onFromChange={v => { setFromDate(v); if (v > toDate) setToDate(v) }}
              onToChange={v => { setToDate(v); if (v < fromDate) setFromDate(v) }}
              onReset={() => { setFromDate(today); setToDate(today) }}
              onRange={(f, t) => { setFromDate(f); setToDate(t) }}
              onRefresh={fetchReport} />
            {loading ? (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 60, color: 'var(--ink-3)', fontFamily: F, fontSize: '0.84rem', gap: 8 }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ animation: 'spin 1s linear infinite' }}><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>
                Cargando…
              </div>
            ) : !data?.dineInStats || data.dineInStats.totalOrders === 0 ? (
              <div style={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 16, padding: '48px 24px', textAlign: 'center' }}>
                <p style={{ fontFamily: F, color: 'var(--ink-3)', fontSize: '0.84rem' }}>Sin pedidos de mesa en el período.</p>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {/* KPIs de mesa */}
                <SectionLabel>Resumen de mesa</SectionLabel>
                {(() => {
                  const totalItems = (data.dineInStats.history || []).reduce((s: number, m: any) => s + (m.items?.length || 0), 0)
                  const totalCovers = (data.dineInStats.history || []).reduce((s: number, m: any) => s + (m.covers || 0), 0)
                  const totalTips = (data.dineInStats.history || []).reduce((s: number, m: any) => s + (m.tip || 0), 0)
                  return (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 8 }}>
                      <Stat label="Venta en mesa" value={clp(data.dineInStats.totalSales)} color={PURPLE} big span={2} />
                      <Stat label="Mesas atendidas" value={data.dineInStats.totalOrders.toLocaleString('es-CL')} color={'var(--amber)'} />
                      <Stat label="Ticket promedio" value={clp(data.dineInStats.avgTicket)} color={BLUE} />
                      <Stat label="Items vendidos" value={totalItems.toLocaleString('es-CL')} color={GREEN} />
                      {totalCovers > 0 && <Stat label="Comensales" value={totalCovers.toLocaleString('es-CL')} color={PURPLE} />}
                      {totalTips > 0 && <Stat label="Propinas" value={clp(totalTips)} color={'#16a34a'} />}
                    </div>
                  )
                })()}

                {/* Venta por sector */}
                {(() => {
                  const bySector: any[] = data.dineInStats?.bySector ?? []
                  // Solo tiene sentido si hay sectores configurados (más de "Sin sector").
                  const meaningful = bySector.length > 1 || (bySector.length === 1 && bySector[0].sector !== 'Sin sector')
                  if (!meaningful) return null
                  const palette = ['var(--amber)', GREEN, BLUE, PURPLE, '#ef4444', '#0ea5e9', '#ec4899', '#14b8a6']
                  const colorOf = (s: any, i: number) => s.sector === 'Sin sector' ? 'var(--ink-4)' : palette[i % palette.length]
                  const total = bySector.reduce((sum: number, s: any) => sum + s.sales, 0)
                  return (
                    <>
                      <SectionLabel>Venta por sector</SectionLabel>
                      <Card style={{ padding: '14px 16px' }}>
                        {/* Barra apilada con la proporción de cada sector */}
                        <div style={{ display: 'flex', width: '100%', height: 14, borderRadius: 7, overflow: 'hidden', background: 'var(--sunk)', marginBottom: 14 }}>
                          {bySector.map((s: any, i: number) => s.sales > 0 ? (
                            <div key={s.sector} title={`${s.sector}: ${clp(s.sales)} (${s.pct}%)`}
                              style={{ width: `${total > 0 ? (s.sales / total) * 100 : 0}%`, background: colorOf(s, i) }} />
                          ) : null)}
                        </div>
                        {/* Detalle por sector: monto, porcentaje y nº de mesas */}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                          {bySector.map((s: any, i: number) => (
                            <div key={s.sector} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                              <span style={{ width: 10, height: 10, borderRadius: 3, background: colorOf(s, i), flexShrink: 0 }} />
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
                                  <span style={{ fontFamily: F, fontSize: '0.84rem', fontWeight: 700, color: 'var(--ink)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.sector}</span>
                                  <span style={{ fontFamily: 'var(--mono)', fontSize: '0.86rem', fontWeight: 800, color: 'var(--ink)', flexShrink: 0 }}>{clp(s.sales)}</span>
                                </div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 3 }}>
                                  <div style={{ flex: 1, height: 6, borderRadius: 3, background: 'var(--sunk)', overflow: 'hidden' }}>
                                    <div style={{ width: `${s.pct}%`, height: '100%', background: colorOf(s, i), borderRadius: 3 }} />
                                  </div>
                                  <span style={{ fontFamily: F, fontSize: '0.72rem', fontWeight: 700, color: colorOf(s, i), flexShrink: 0, minWidth: 40, textAlign: 'right' }}>{s.pct}%</span>
                                  <span style={{ fontFamily: F, fontSize: '0.68rem', color: 'var(--ink-3)', flexShrink: 0, whiteSpace: 'nowrap' }}>· {s.orders} {s.orders === 1 ? 'mesa' : 'mesas'}</span>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </Card>
                    </>
                  )
                })()}

                {/* Horas pico de mesa */}
                <SectionLabel>Horarios de mesa</SectionLabel>
                <Card style={{ padding: '14px 16px' }}>
                  <div style={{ display: 'flex', alignItems: 'flex-end', gap: 2, height: 120 }}>
                    {(data.dineInStats?.hourly ?? []).filter((h: any) => h.hour >= 8 && h.hour <= 23).map((h: any) => {
                      const maxOrders = Math.max(1, ...(data.dineInStats?.hourly ?? []).map((x: any) => x.orders));
                      const barH = h.orders > 0 ? Math.max(4, Math.round((h.orders / maxOrders) * 100)) : 0;
                      return (
                        <div key={h.hour} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>
                          {h.orders > 0 && <span style={{ fontFamily: F, fontSize: 8, color: 'var(--ink-3)' }}>{h.orders}</span>}
                          <div style={{ width: '80%', maxWidth: 24, height: barH, background: h.orders > 0 ? PURPLE : 'var(--line)', borderRadius: '3px 3px 0 0', transition: 'height .2s' }} />
                          <span style={{ fontFamily: F, fontSize: 9, color: 'var(--ink-3)' }}>{h.hour}</span>
                        </div>
                      );
                    })}
                  </div>
                </Card>

                {/* Historial de mesas */}
                {data.dineInStats.history && data.dineInStats.history.length > 0 && (
                  <>
                    <SectionLabel>Historial de mesas</SectionLabel>
                    {data.dineInStats.history.map((m: any) => {
                      const duration = m.closedAt ? Math.round((new Date(m.closedAt).getTime() - new Date(m.openedAt).getTime()) / 60000) : null
                      const durationStr = duration ? (duration < 60 ? `${duration} min` : `${Math.floor(duration / 60)}h ${duration % 60}m`) : null
                      const openTime = new Date(m.openedAt).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Santiago' })
                      const closeTime = m.closedAt ? new Date(m.closedAt).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Santiago' }) : null
                      // Calcular tiempo entre rondas
                      const itemTimes = (m.items || []).filter((it: any) => it.addedAt).map((it: any) => new Date(it.addedAt).getTime()).sort((a: number, b: number) => a - b)
                      const rounds: number[] = []
                      for (let i = 1; i < itemTimes.length; i++) {
                        const diff = Math.round((itemTimes[i] - itemTimes[i - 1]) / 60000)
                        if (diff > 2) rounds.push(diff) // solo gaps > 2 min como rondas separadas
                      }
                      const avgRound = rounds.length > 0 ? Math.round(rounds.reduce((s: number, r: number) => s + r, 0) / rounds.length) : null

                      return (
                        <Card key={m.id} style={{ padding: '14px 16px' }}>
                          {/* Header */}
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              <div style={{ width: 36, height: 36, borderRadius: 10, background: m.paid ? '#dcfce7' : `${PURPLE}14`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={m.paid ? '#16a34a' : PURPLE} strokeWidth="2"><rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v10"/><path d="M19 8v10"/><path d="M3 18h18"/></svg>
                              </div>
                              <div>
                                <div style={{ fontFamily: F, fontSize: '0.88rem', fontWeight: 800, color: 'var(--ink)' }}>Mesa {m.table}</div>
                                <div style={{ fontFamily: F, fontSize: '0.7rem', color: 'var(--ink-3)' }}>
                                  {openTime}{closeTime ? ` → ${closeTime}` : ' · Abierta'}
                                  {durationStr && <span style={{ color: 'var(--ink-4)', marginLeft: 6 }}>({durationStr})</span>}
                                </div>
                              </div>
                            </div>
                            <div style={{ textAlign: 'right' }}>
                              <div style={{ fontFamily: 'var(--mono)', fontSize: '0.92rem', fontWeight: 800, color: 'var(--ink)' }}>{clp(m.total)}</div>
                              {m.tip > 0 && <div style={{ fontFamily: 'var(--mono)', fontSize: '0.68rem', color: '#16a34a' }}>+{clp(m.tip)} propina</div>}
                            </div>
                          </div>

                          {/* Info pills */}
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
                            {m.covers && (
                              <span style={{ fontFamily: F, fontSize: '0.68rem', fontWeight: 700, padding: '3px 8px', borderRadius: 6, background: 'var(--sunk)', color: 'var(--ink-2)' }}>
                                {m.covers} {m.covers === 1 ? 'comensal' : 'comensales'}
                              </span>
                            )}
                            {m.garzon && (
                              <span style={{ fontFamily: F, fontSize: '0.68rem', fontWeight: 700, padding: '3px 8px', borderRadius: 6, background: 'var(--sunk)', color: 'var(--ink-2)' }}>
                                {m.garzon}
                              </span>
                            )}
                            {m.paymentMethod && (
                              <span style={{ fontFamily: F, fontSize: '0.68rem', fontWeight: 700, padding: '3px 8px', borderRadius: 6, background: m.paid ? '#dcfce7' : '#fef3c7', color: m.paid ? '#16a34a' : '#d97706' }}>
                                {m.paymentMethod.charAt(0).toUpperCase() + m.paymentMethod.slice(1)}
                              </span>
                            )}
                            {!m.paid && (
                              <span style={{ fontFamily: F, fontSize: '0.68rem', fontWeight: 700, padding: '3px 8px', borderRadius: 6, background: '#fef3c7', color: '#d97706' }}>Sin cobrar</span>
                            )}
                            {avgRound && (
                              <span style={{ fontFamily: F, fontSize: '0.68rem', fontWeight: 700, padding: '3px 8px', borderRadius: 6, background: `${PURPLE}14`, color: PURPLE }}>
                                ~{avgRound} min entre rondas
                              </span>
                            )}
                          </div>

                          {/* Items */}
                          {m.items.length > 0 && (
                            <div style={{ borderTop: '1px solid var(--line)', paddingTop: 8 }}>
                              {m.items.map((it: any, idx: number) => (
                                <div key={idx} style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, padding: '3px 0', fontSize: '0.78rem' }}>
                                  <span style={{ color: 'var(--ink)' }}>
                                    <span style={{ fontFamily: 'var(--mono)', fontWeight: 800, color: 'var(--amber-ink,var(--amber))', marginRight: 4 }}>{it.qty}×</span>
                                    {it.name}
                                    {it.addedAt && <span style={{ fontSize: '0.65rem', color: 'var(--ink-4)', marginLeft: 6 }}>{new Date(it.addedAt).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Santiago' })}</span>}
                                  </span>
                                  <span style={{ fontFamily: 'var(--mono)', fontSize: '0.74rem', color: 'var(--ink-2)', flexShrink: 0 }}>{clp(it.price * it.qty)}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </Card>
                      )
                    })}
                  </>
                )}
              </div>
            )}
          </>
        )}

        {/* Dashboard sub-section */}
        {subSection === 'dashboard' && <>

        <DateRangePicker fromDate={fromDate} toDate={toDate} today={today}
          onFromChange={v => { setFromDate(v); if (v > toDate) setToDate(v) }}
          onToChange={v => { setToDate(v); if (v < fromDate) setFromDate(v) }}
          onReset={() => { setFromDate(today); setToDate(today) }}
          onRange={(f, t) => { setFromDate(f); setToDate(t) }}
          onRefresh={fetchReport} />


        {loading ? (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 60, color: 'var(--ink-3)', fontFamily: F, fontSize: '0.84rem', gap: 8 }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ animation: 'spin 1s linear infinite' }}><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>
            Cargando reporte…
          </div>
        ) : !data ? (
          <div style={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 16, padding: '48px 24px', textAlign: 'center' }}>
            <p style={{ fontFamily: F, color: 'var(--ink-3)', fontSize: '0.84rem' }}>No se pudo cargar el reporte.</p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>

            {/* KPIs */}
            <SectionLabel>{singleDay ? 'Resumen del día' : 'Resumen del período'}</SectionLabel>
            {(() => {
              const dHint = prevData?.isHourly ? 'a esta hora sem. ant.' : deltaLabel(fromDate, toDate)
              const deliveryBucket = data.byType?.find(t => t.type === 'delivery')
              const deliveryFeeTotal = data.deliveryTotal ?? 0
              const ingresosTotal = data.productSales + deliveryFeeTotal
              const prevIngresos = prevData ? prevData.productSales + prevData.deliveryTotal : 0
              return (<>
                {/* Ingresos del día: tarjeta a todo el ancho (FUERA del grid, para no
                    forzar el auto-fit a materializar columnas de más). */}
                <IngresosCard title={singleDay ? 'Ingresos del día' : 'Ingresos del período'}
                  total={ingresosTotal} productSales={data.productSales} deliveryFee={deliveryFeeTotal}
                  delta={prevData ? computeDelta(ingresosTotal, prevIngresos) : null}
                  deltaHint={dHint} prevTotal={prevIngresos} />
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 8, marginBottom: 4 }}>
                  <Stat label={singleDay ? 'Venta del día' : 'Venta del período'} value={clp(data.productSales)} badge="IVA inc." color={GREEN} big
                    delta={prevData ? computeDelta(data.productSales, prevData.productSales) : null}
                    deltaHint={dHint}
                    prevValue={prevData && prevData.productSales > 0 ? clp(prevData.productSales) : undefined} />
                  <Stat label="Delivery" value={clp(deliveryFeeTotal)} hint={deliveryBucket && deliveryBucket.orders > 0 ? `Fee · ${deliveryBucket.orders} pedidos` : 'Fee de reparto'} color={BLUE} big
                    delta={prevData ? computeDelta(deliveryFeeTotal, prevData.deliveryTotal) : null}
                    deltaHint={dHint}
                    prevValue={prevData && prevData.deliveryTotal > 0 ? clp(prevData.deliveryTotal) : undefined} />
                  <Stat label="Pedidos" value={data.ordersCount.toLocaleString('es-CL')} color={'var(--amber)'}
                    delta={prevData ? computeDelta(data.ordersCount, prevData.ordersCount) : null}
                    deltaHint={dHint}
                    prevValue={prevData && prevData.ordersCount > 0 ? prevData.ordersCount.toLocaleString('es-CL') : undefined} />
                  <Stat label="Ticket promedio" value={clp(data.ordersCount > 0 ? data.productSales / data.ordersCount : 0)} hint="Por pedido" color={BLUE}
                    delta={prevData && prevData.ordersCount > 0 ? computeDelta(data.ordersCount > 0 ? data.productSales / data.ordersCount : 0, prevData.productSales / prevData.ordersCount) : null}
                    deltaHint={dHint}
                    prevValue={prevData && prevData.ordersCount > 0 ? clp(prevData.productSales / prevData.ordersCount) : undefined} />
                  {data.cancellations && data.cancellations.count > 0 && (
                    <Stat label="Cancelados" value={data.cancellations.count.toString()} hint={`${data.cancellations.rate}% de tasa`} color="#ef4444" />
                  )}
                  {(data.discountTotal ?? 0) > 0 && (
                    <Stat label="Descuentos" value={clp(data.discountTotal)} hint="Cupones y dctos aplicados" color="#f59e0b" />
                  )}
                </div>
              </>)
            })()}

            {/* Desglose por sucursal (solo multisucursal + "Todas") */}
            {branchReports.length > 1 && (
              <>
                <SectionLabel>Por sucursal</SectionLabel>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 4 }}>
                  {branchReports.sort((a, b) => b.data.productSales - a.data.productSales).map(br => {
                    const prevBr = prevBranchReports.find(p => p.id === br.id)
                    const delta = prevBr && prevBr.sales > 0 ? computeDelta(br.data.productSales, prevBr.sales) : null
                    const pct = data.productSales > 0 ? Math.round((br.data.productSales / data.productSales) * 100) : 0
                    return (
                      <Card key={br.id} style={{ padding: '12px 14px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              <span style={{ fontFamily: F, fontSize: '0.88rem', fontWeight: 700, color: 'var(--ink)' }}>{br.name}</span>
                              <span style={{ fontFamily: 'var(--mono)', fontSize: '0.68rem', fontWeight: 600, color: 'var(--ink-3)' }}>{br.data.ordersCount} pedidos</span>
                            </div>
                            {/* Barra de proporción */}
                            <div style={{ marginTop: 6, height: 4, borderRadius: 2, background: 'var(--line)', overflow: 'hidden' }}>
                              <div style={{ height: '100%', borderRadius: 2, background: GREEN, width: `${pct}%`, transition: 'width .3s' }} />
                            </div>
                          </div>
                          <div style={{ textAlign: 'right', flexShrink: 0 }}>
                            <div style={{ fontFamily: 'var(--mono)', fontSize: '1rem', fontWeight: 800, color: 'var(--ink)' }}>{clp(br.data.productSales)}</div>
                            {prevBr && prevBr.sales > 0 && (
                              <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 1 }}>
                                <span style={{ fontFamily: 'var(--mono)', fontSize: '0.66rem', fontWeight: 500, color: 'var(--ink-4)', opacity: 0.7 }}>sem. ant. {clp(prevBr.sales)}</span>
                                {delta !== null && (
                                  <span style={{ fontFamily: 'var(--mono)', fontSize: '0.66rem', fontWeight: 700, color: delta >= 0 ? GREEN : '#ef4444' }}>
                                    {delta >= 0 ? '▲' : '▼'} {Math.abs(delta)}%
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      </Card>
                    )
                  })}
                </div>
              </>
            )}

            {/* Canal + Tipo */}
            <SectionLabel>Desglose</SectionLabel>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'stretch' }}>
              <ChannelBreakdown channels={data.channels} total={data.productSales} tipsTotal={data.tipsTotal} tipsStats={data.tipsStats} />
            </div>

            {/* Ventas por origen por día */}
            {(data as any).byOriginDay && (data as any).byOriginDay.length > 0 && (
              <>
                <SectionLabel>Ventas por origen</SectionLabel>
                <Card style={{ padding: '14px 16px' }}>
                  {(() => {
                    const raw = (data as any).byOriginDay as { ymd: string; origin: string; sales: number; orders: number }[]
                    const ORIGIN_COLORS: Record<string, string> = { 'Venta rapida': 'var(--amber)', 'Delivery': BLUE, 'Retiro': GREEN, 'Mesa': PURPLE }
                    const origins = [...new Set(raw.map(r => r.origin))]
                    const days = [...new Set(raw.map(r => r.ymd))].sort()
                    const dayData = days.map(ymd => {
                      const entries: Record<string, number> = {}
                      for (const o of origins) entries[o] = 0
                      for (const r of raw) { if (r.ymd === ymd) entries[r.origin] = r.sales }
                      return { ymd, ...entries, total: Object.values(entries).reduce((s, v) => s + v, 0) }
                    })
                    const maxTotal = Math.max(1, ...dayData.map(d => d.total))
                    const fmtDay = (ymd: string) => { try { const d = new Date(`${ymd}T12:00:00Z`); return `${d.getUTCDate()} ${new Intl.DateTimeFormat('es-CL', { month: 'short', timeZone: 'UTC' }).format(d).replace('.', '')}` } catch { return ymd } }
                    return (
                      <>
                        {/* Legend */}
                        <div style={{ display: 'flex', gap: 12, marginBottom: 12, flexWrap: 'wrap' }}>
                          {origins.map(o => (
                            <div key={o} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                              <div style={{ width: 8, height: 8, borderRadius: 2, background: ORIGIN_COLORS[o] || 'var(--ink-3)', flexShrink: 0 }} />
                              <span style={{ fontFamily: F, fontSize: '0.65rem', color: 'var(--ink-3)' }}>{o}</span>
                            </div>
                          ))}
                        </div>
                        {/* Bars */}
                        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 3, height: 140 }}>
                          {dayData.map((d, i) => {
                            const barH = d.total > 0 ? Math.max(4, Math.round((d.total / maxTotal) * 120)) : 0
                            const stops: string[] = []
                            let pct = 0
                            for (const o of origins) {
                              const v = (d as any)[o] || 0
                              if (v <= 0) continue
                              const p = (v / d.total) * 100
                              stops.push(`${ORIGIN_COLORS[o] || '#999'} ${pct}%`, `${ORIGIN_COLORS[o] || '#999'} ${pct + p}%`)
                              pct += p
                            }
                            const grad = stops.length > 0 ? `linear-gradient(to bottom, ${stops.join(', ')})` : 'var(--line)'
                            const showLabel = days.length <= 14 || i % Math.ceil(days.length / 10) === 0
                            return (
                              <div key={d.ymd} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', minWidth: 0 }}>
                                <div style={{ width: '80%', maxWidth: 28, height: barH, background: grad, borderRadius: '3px 3px 0 0' }} />
                                {showLabel && <span style={{ fontFamily: F, fontSize: 9, color: 'var(--ink-3)', marginTop: 3, whiteSpace: 'nowrap' }}>{fmtDay(d.ymd)}</span>}
                              </div>
                            )
                          })}
                        </div>
                      </>
                    )
                  })()}
                </Card>
              </>
            )}

            {/* Métodos de pago */}
            {data.paymentMethods && data.paymentMethods.length > 0 && (
              <>
                <SectionLabel>Métodos de pago</SectionLabel>
                <PaymentMethodsSection methods={data.paymentMethods} total={data.productSales} />
              </>
            )}

            {/* Gráficos por período — pills selector */}
            <div style={{ marginTop: 8 }}>
              <div style={{ display: 'flex', gap: 6, marginBottom: 10, flexWrap: 'wrap' }}>
                {(['hora', 'día', 'semana', 'mes', 'año'] as const).map(v => (
                  <button key={v} onClick={() => {
                    // Auto-expand date range when switching to multi-period views
                    if (v === 'mes' && fromDate === toDate) {
                      const yr = fromDate.slice(0, 4)
                      setFromDate(`${yr}-01-01`)
                      setToDate(yr === today.slice(0, 4) ? today : `${yr}-12-31`)
                    } else if (v === 'año' && fromDate === toDate) {
                      const yr = fromDate.slice(0, 4)
                      setFromDate(`${yr}-01-01`)
                      setToDate(yr === today.slice(0, 4) ? today : `${yr}-12-31`)
                    }
                    setChartView(v)
                  }} style={{
                    fontFamily: F, fontSize: '0.78rem', fontWeight: 700,
                    padding: '6px 14px', borderRadius: 20, border: '1px solid var(--line)',
                    cursor: 'pointer', transition: '.12s',
                    background: chartView === v ? 'var(--ink)' : 'var(--surface)',
                    color: chartView === v ? 'var(--surface)' : 'var(--ink-2)',
                  }}>
                    {v === 'hora' ? 'Por hora' : v === 'día' ? 'Por día' : v === 'semana' ? 'Por semana' : v === 'mes' ? 'Por mes' : 'Por año'}
                  </button>
                ))}
              </div>

              <div style={{ fontFamily: F, fontSize: '0.72rem', color: 'var(--ink-3)', marginBottom: 8 }}>
                {fmtDateLabel(fromDate, toDate)}
              </div>

              {chartView === 'hora' && <HourlyChart hourly={data.hourly} />}

              {chartView === 'día' && <ByDayChart data={data.byDay ?? []} />}

              {chartView === 'semana' && (
                data.dowStats && data.dowStats.some((d: DowStat) => d.count > 0)
                  ? <DowStatsChart stats={data.dowStats as DowStat[]} />
                  : <Card><p style={{ fontFamily: F, color: 'var(--ink-3)', textAlign: 'center', padding: '24px 0', fontSize: '0.82rem' }}>Sin datos suficientes por día de semana.</p></Card>
              )}

              {chartView === 'mes' && <ByMonthChart data={data.byMonth ?? []} />}

              {chartView === 'año' && <ByYearChart data={data.byYear ?? []} />}
            </div>

            {/* Ranking */}
            <SectionLabel>Productos</SectionLabel>
            <ProductRanking products={data.products} />

            {/* Cancelaciones */}
            {data.cancellations && data.cancellations.count > 0 && (
              <>
                <SectionLabel>Cancelaciones</SectionLabel>
                <CancellationsSection data={data.cancellations} />
              </>
            )}

            {/* Satisfacción */}
            <SectionLabel>Satisfacción</SectionLabel>
            <SatisfaccionSection restaurantId={restaurantId} allBranches={allBranches} onViewAll={() => setSubSection('satisfaccion')} />

          </div>
        )}

        </>}{/* /dashboard */}

      </div>
    </div>
  )
}
