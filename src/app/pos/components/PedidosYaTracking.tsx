'use client'

// Seguimiento del repartidor de PEDIDOSYA en el detalle del pedido del POS
// (estilo Uber Direct/Delifast). A diferencia de Uber, PedidosYa NO empuja la
// ubicación/datos del repartidor por webhook → este componente los pide en vivo
// a /api/panel/ecommerce/pos-orders/pedidosya (GET), que pollea la API de
// PedidosYa (tracking + shipping + PIN) y los persiste en order.courier.
import { useCallback, useEffect, useRef, useState } from 'react'
import { Motorbike, Phone } from 'lucide-react'
import { TrackingLinks, customerTrackingHref } from './TrackingLinks'

interface PyaCourier {
  provider?: string
  status?: string | null
  trackingUrl?: string | null
  courierName?: string | null
  courierPhone?: string | null
  courierPhoto?: string | null
  courierVehicle?: string | null
  pickupEta?: string | null
  dropoffEta?: string | null
  pin?: string | null
  proofPhotoUrl?: string | null
  location?: { lat?: number; lng?: number } | null
}

/** ¿El courier del pedido es de PedidosYa? */
export function isPyaCourier(c: unknown, pyaShippingId?: string | null): boolean {
  if (pyaShippingId) return true
  if (!c || typeof c !== 'object' || Array.isArray(c)) return false
  return (c as Record<string, unknown>).provider === 'pya'
}

// Estado PedidosYa → etiqueta + color.
function statusInfo(status?: string | null): { label: string; color: string } {
  const s = (status || '').toUpperCase()
  if (s === 'COMPLETED' || s === 'DELIVERED') return { label: 'Entregado', color: '#16a34a' }
  if (s === 'CANCELLED' || s === 'CANCELED' || s === 'EXPIRED') return { label: 'Cancelado', color: '#dc2626' }
  if (s === 'PICKED_UP' || s === 'NEAR_DROPOFF') return { label: 'En camino', color: '#3b82f6' }
  if (s === 'NEAR_PICKUP') return { label: 'Camino al local', color: '#8b5cf6' }
  if (s === 'IN_PROGRESS' || s === 'CONFIRMED') return { label: 'Buscando repartidor', color: '#f59e0b' }
  return { label: 'Reparto', color: '#64748b' }
}

function etaLabel(eta?: string | null): string | null {
  if (!eta) return null
  const s = String(eta).trim()
  if (!s) return null
  if (/^\d+$/.test(s)) { const m = Number(s); return m > 0 && m < 600 ? `~${m} min` : null }
  const t = Date.parse(s.includes('T') || /[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : s.replace(' ', 'T'))
  if (Number.isFinite(t)) {
    const mins = Math.round((t - Date.now()) / 60000)
    if (mins > 0 && mins < 600) {
      try { return '~' + new Intl.DateTimeFormat('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Santiago' }).format(new Date(t)) } catch { return `~${mins} min` }
    }
    return null
  }
  const hm = s.match(/^(\d{1,2}):(\d{2})$/)
  return hm ? `~${hm[1].padStart(2, '0')}:${hm[2]}` : null
}

function Badge({ label, color }: { label: string; color: string }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap', padding: '3px 9px', borderRadius: 20, background: color + '18', color, border: `1px solid ${color}40` }}>
      {label}
    </span>
  )
}

function PinBox({ label, pin }: { label: string; pin: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <span style={{ fontSize: 12.5, color: 'var(--ink-3)' }}>{label}</span>
      <span style={{ fontFamily: 'var(--mono)', fontWeight: 800, fontSize: 18, letterSpacing: '.08em', color: 'var(--ink)', background: 'var(--sunk)', border: '1px solid var(--line)', borderRadius: 8, padding: '2px 10px' }}>{pin}</span>
    </div>
  )
}

export default function PedidosYaTracking({ order, restaurantId, ribbon = false }: {
  order: { id: string; opsStage?: string; courier?: unknown; pyaShippingId?: string | null; externalId?: string | null; trackingToken?: string | null }
  restaurantId: string
  ribbon?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [c, setC] = useState<PyaCourier>((order.courier && typeof order.courier === 'object' && !Array.isArray(order.courier)) ? (order.courier as PyaCourier) : {})
  const timer = useRef<ReturnType<typeof setInterval> | null>(null)

  const refresh = useCallback(async () => {
    try {
      const r = await fetch(`/api/panel/ecommerce/pos-orders/pedidosya?restaurantId=${restaurantId}&id=${order.id}`, { cache: 'no-store' })
      if (!r.ok) return
      const d = await r.json()
      if (d.courier && typeof d.courier === 'object') setC(d.courier)
    } catch { /* reintenta en el próximo tick */ }
  }, [restaurantId, order.id])

  const delivered = /^(completed|delivered)$/i.test((c.status || '').toString())
  const canceled = /^(cancell?ed|expired)$/i.test((c.status || '').toString())
  // Refresca en vivo mientras el reparto está activo; y tras entregar sigue hasta
  // conseguir la FOTO de entrega (POD) de PedidosYa, que puede tardar un poco.
  const keepPolling = !canceled && (!delivered || !c.proofPhotoUrl)
  useEffect(() => {
    refresh()
    if (!keepPolling) return
    timer.current = setInterval(refresh, 18000)
    return () => { if (timer.current) clearInterval(timer.current) }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order.id, keepPolling])

  const { label: statusLbl, color } = statusInfo(c.status)
  const goingToCustomer = /picked_up|near_dropoff/i.test((c.status || '').toString())
  const eta = etaLabel(goingToCustomer ? c.dropoffEta : c.pickupEta)
  const rightLabel = !delivered && eta ? `${statusLbl} · ${eta}` : statusLbl
  const hasCourier = !!(c.courierName || c.courierPhone || c.courierPhoto)
  const customerHref = customerTrackingHref(order)
  const px = ribbon ? '22px' : '14px'

  return (
    <div style={ribbon ? {} : { borderRadius: 12, border: '1px solid var(--line)', background: 'var(--surface)' }}>
      <button
        onClick={() => setOpen(o => !o)}
        style={{ display: 'flex', alignItems: 'center', gap: 9, width: '100%', padding: `12px ${px}`, background: 'transparent', border: 'none', cursor: 'pointer', borderRadius: ribbon ? 0 : 12 }}
      >
        <Motorbike size={17} style={{ color: '#E4002B', flexShrink: 0 }} />
        <span style={{ fontWeight: 700, fontSize: 13, color: 'var(--ink)', flex: 1, textAlign: 'left' }}>Motorista PedidosYa</span>
        <Badge label={rightLabel} color={color} />
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"
          style={{ color: 'var(--ink-3)', flexShrink: 0, transition: 'transform .15s', transform: open ? 'rotate(180deg)' : 'rotate(0deg)' }}>
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>

      <div style={{ display: open ? 'flex' : 'none', flexDirection: 'column', gap: 12, padding: `12px ${px} 14px`, borderTop: '1px solid var(--line)' }}>
        {hasCourier ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            {c.courierPhoto
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={c.courierPhoto} alt="" width={44} height={44} style={{ width: 44, height: 44, borderRadius: '50%', objectFit: 'cover', border: '2px solid var(--line)' }} />
              : <div style={{ width: 44, height: 44, borderRadius: '50%', background: 'var(--sunk)', display: 'grid', placeItems: 'center', color: 'var(--ink-3)' }}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="8" r="4" /><path d="M20 20c0-4.4-3.6-8-8-8s-8 3.6-8 8z" /></svg>
                </div>}
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 700, fontSize: 14.5, color: 'var(--ink)' }}>{c.courierName || 'Repartidor PedidosYa'}{c.courierVehicle ? <span style={{ fontWeight: 500, color: 'var(--ink-3)' }}> · {c.courierVehicle}</span> : null}</div>
              {c.courierPhone && <div style={{ fontSize: 13, color: 'var(--ink-3)' }}>{c.courierPhone}</div>}
            </div>
            {c.courierPhone && (
              <a href={`tel:${c.courierPhone}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '6px 10px', borderRadius: 8, border: `1px solid ${color}`, color, textDecoration: 'none', fontSize: 12.5, fontWeight: 700, flexShrink: 0 }}>
                <Phone size={13} /> Llamar
              </a>
            )}
          </div>
        ) : (
          <div style={{ fontSize: 13, color: 'var(--ink-3)' }}>
            {delivered ? 'Pedido entregado por PedidosYa.' : canceled ? 'Envío cancelado.' : 'PedidosYa asignará un repartidor; aquí verás su nombre, teléfono, ETA y el PIN cuando lo tenga.'}
          </div>
        )}

        {/* PIN de entrega: el cliente se lo da al repartidor para confirmar la entrega. */}
        {c.pin && !delivered && <PinBox label="PIN de entrega (lo da el cliente)" pin={c.pin} />}

        {/* Foto de prueba de entrega (POD) — evidencia de lo que se entregó. */}
        {delivered && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span style={{ fontSize: 12.5, color: 'var(--ink-3)', fontWeight: 600 }}>📸 Foto de la entrega</span>
            {c.proofPhotoUrl ? (
              <a href={c.proofPhotoUrl} target="_blank" rel="noopener noreferrer" style={{ display: 'block' }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={c.proofPhotoUrl} alt="Foto de la entrega" style={{ width: '100%', maxHeight: 280, objectFit: 'cover', borderRadius: 10, border: '1px solid var(--line)', display: 'block' }} />
              </a>
            ) : (
              <span style={{ fontSize: 12.5, color: 'var(--ink-4)' }}>PedidosYa aún no entrega la foto; aparecerá en unos minutos.</span>
            )}
          </div>
        )}

        {/* Dos enlaces: el seguimiento del CLIENTE (el que le enviamos, /pedido/…) y
            el de la app EXTERNA (PedidosYa), cuando viene. */}
        <TrackingLinks customerHref={customerHref} externalHref={c.trackingUrl || null} externalLabel="Ver seguimiento en PedidosYa" />
      </div>
    </div>
  )
}

/** Pill compacto del estado de PedidosYa para la tarjeta del board. Lee order.courier
 *  (sin fetch; se refresca con el board) → muestra el estado REAL (Buscando repartidor /
 *  Camino al local / En reparto / Entregado), no un genérico "en camino". */
export function PedidosYaStatusPill({ order }: { order: { courier?: unknown; pyaShippingId?: string | null; opsStage?: string } }) {
  if (!order.pyaShippingId) return null
  const c = (order.courier && typeof order.courier === 'object' && !Array.isArray(order.courier)) ? (order.courier as PyaCourier) : null
  let { label, color } = statusInfo(c?.status)
  // Respaldo por si el webhook tarda: si el POS ya marcó out_for_delivery, es "En reparto".
  if (order.opsStage === 'out_for_delivery' && !/picked_up|near_dropoff|completed|delivered/i.test((c?.status || '').toString())) {
    label = 'En reparto'; color = '#3b82f6'
  }
  const delivered = /^(completed|delivered)$/i.test((c?.status || '').toString())
  const goingToCustomer = /picked_up|near_dropoff/i.test((c?.status || '').toString())
  const eta = etaLabel(goingToCustomer ? c?.dropoffEta : c?.pickupEta)
  const text = !delivered && eta ? `${label} · ${eta}` : label
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 5,
      background: color + '18', color, border: `1px solid ${color}40`,
      fontWeight: 700, fontSize: 12, borderRadius: 20, padding: '4px 10px',
      flexShrink: 0, whiteSpace: 'nowrap',
    }}>
      <Motorbike size={13} strokeWidth={2} style={{ flexShrink: 0 }} /> {text}
    </span>
  )
}
