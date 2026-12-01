'use client'

// Enlaces de seguimiento del detalle del pedido: el del CLIENTE (la página que le
// enviamos, /pedido/<id> o /track/<token>) y el de la app EXTERNA del courier
// (Uber Direct / PedidosYa), cuando aplica. Se muestran ambos.

/** URL de seguimiento del cliente (la misma que ve el cliente). */
export function customerTrackingHref(order: { externalId?: string | null; trackingToken?: string | null }): string | null {
  const onlineId = order.externalId?.startsWith('oo-') ? order.externalId.slice(3) : null
  if (onlineId) return `/pedido/${onlineId}`
  if (order.trackingToken) return `/track/${order.trackingToken}`
  return null
}

const linkStyle: React.CSSProperties = {
  display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 700,
  textDecoration: 'none', padding: '7px 11px', borderRadius: 8, border: '1px solid var(--line)',
  color: 'var(--ink-2)', background: 'var(--surface)', whiteSpace: 'nowrap',
}

export function TrackingLinks({ customerHref, externalHref, externalLabel }: {
  customerHref: string | null
  externalHref: string | null
  externalLabel: string
}) {
  if (!customerHref && !externalHref) return null
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
      {customerHref && (
        <a href={customerHref} target="_blank" rel="noopener noreferrer" style={linkStyle}>
          👤 Seguimiento del cliente ↗
        </a>
      )}
      {externalHref && (
        <a href={externalHref} target="_blank" rel="noopener noreferrer" style={{ ...linkStyle, color: '#3b82f6', borderColor: '#3b82f680' }}>
          🛵 {externalLabel} ↗
        </a>
      )}
    </div>
  )
}
