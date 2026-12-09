// Estados del repartidor unificados para Uber Direct y PedidosYa, usando LAS MISMAS
// etiquetas y colores que Delifast (más lógicas/legibles que un genérico "en camino"):
//   Buscando repartidor · Asignado · Camino al local · Repartidor en local ·
//   Llegando al cliente · Llegó al cliente · Entregado · Cancelado.
// Portado de statusLabel/statusColor de DelifastTracking (mismos regex/colores).

export function courierStatusLabel(kw?: string | null): string {
  const e = (kw || '').toLowerCase().trim()
  if (!e) return 'Reparto'
  if (/entregad|delivered/.test(e)) return 'Entregado'
  if (/cancel|anul|returned|expired/.test(e)) return 'Cancelado'
  if (/at_pickup|arriving_pickup|en.?local|lleg[oó].*local|pickup/.test(e)) return 'Repartidor en local'
  if (/camino.*local|retir|en.?ruta.*pick|going.?pick/.test(e)) return 'Camino al local'
  if (/at_dropoff|arriving_dropoff|lleg[oó].*cas|en.?cas|lleg[oó].*cliente/.test(e)) return 'Llegó al cliente'
  if (/dropoff|transit|camino|ruta/.test(e)) return 'Llegando al cliente'
  if (/assigned|asignad/.test(e)) return 'Asignado'
  if (/accept|confirmad/.test(e)) return 'Confirmado'
  if (/buscando|searching|pending/.test(e)) return 'Buscando repartidor'
  return 'Reparto'
}

export function courierStatusColor(kw?: string | null): string {
  // Mismo orden/colores que statusColor de Delifast.
  const e = (kw || '').toLowerCase()
  if (/entregad|delivered/.test(e)) return '#16a34a'
  if (/cancel|anul|returned|expired/.test(e)) return '#dc2626'
  if (/camino|reparto|ruta|dropoff|transit|at_dropoff|arriving_dropoff/.test(e)) return '#3b82f6'
  if (/local|pickup|retir/.test(e)) return '#8b5cf6'
  if (/asignad|assigned|confirmad|buscando|accept|pending/.test(e)) return '#f59e0b'
  return '#64748b'
}

// Status crudo de Uber Direct → keyword canónico.
function uberKeyword(status: string): string {
  const s = status.toLowerCase()
  if (/returned|cancel/.test(s)) return 'canceled'
  if (/delivered/.test(s)) return 'delivered'
  if (/dropoff.*(imminent|arriv)|arriving.?dropoff/.test(s)) return 'at_dropoff'
  if (/dropoff|pickup_complete/.test(s)) return 'dropoff'       // retiró, va al cliente
  if (/pickup.*(imminent|arriv)|arriving.?pickup/.test(s)) return 'at_pickup'
  if (/pickup/.test(s)) return 'camino al local'                 // en ruta al local
  if (/pending/.test(s)) return 'pending'
  return s
}

// Status crudo de PedidosYa → keyword canónico.
function pyaKeyword(status: string): string {
  const s = status.toUpperCase()
  if (s === 'CANCELLED' || s === 'CANCELED' || s === 'EXPIRED') return 'canceled'
  if (s === 'COMPLETED' || s === 'DELIVERED') return 'delivered'
  if (s === 'NEAR_DROPOFF') return 'at_dropoff'
  if (s === 'PICKED_UP') return 'dropoff'
  if (s === 'NEAR_PICKUP') return 'at_pickup'
  if (s === 'IN_PROGRESS') return 'camino al local'  // repartidor asignado, yendo a retirar
  if (s === 'CONFIRMED') return 'buscando'
  return ''
}

/** ETA del repartidor como DURACIÓN relativa ("~12 min"), no una hora. Acepta
 *  minutos ("12"), timestamp ISO, o "HH:MM". null si no aplica o ya pasó. */
export function courierEta(eta?: string | null): string | null {
  if (!eta) return null
  const s = String(eta).trim()
  if (!s) return null
  if (/^\d+$/.test(s)) { const m = Number(s); return m > 0 && m < 600 ? `~${m} min` : null }
  let t = Date.parse(s.includes('T') || /[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : s.replace(' ', 'T'))
  if (!Number.isFinite(t)) {
    const hm = s.match(/^(\d{1,2}):(\d{2})$/)
    if (hm) { const d = new Date(); d.setHours(Number(hm[1]), Number(hm[2]), 0, 0); t = d.getTime() }
  }
  if (!Number.isFinite(t)) return null
  const mins = Math.round((t - Date.now()) / 60000)
  if (mins >= 1 && mins < 600) return `~${mins} min`
  if (mins <= 0 && mins > -10) return 'llegando'
  return null
}

/** Minutos (entero) hasta la ETA, o null. Para "Entrega en X min". */
export function courierEtaMin(eta?: string | null): number | null {
  if (!eta) return null
  const s = String(eta).trim()
  if (!s) return null
  if (/^\d+$/.test(s)) { const m = Number(s); return m > 0 && m < 600 ? m : null }
  let t = Date.parse(s.includes('T') || /[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : s.replace(' ', 'T'))
  if (!Number.isFinite(t)) {
    const hm = s.match(/^(\d{1,2}):(\d{2})$/)
    if (hm) { const d = new Date(); d.setHours(Number(hm[1]), Number(hm[2]), 0, 0); t = d.getTime() }
  }
  if (!Number.isFinite(t)) return null
  const mins = Math.round((t - Date.now()) / 60000)
  return mins >= 1 && mins < 600 ? mins : null
}

/** Vista unificada del estado del courier externo (misma lógica/colores que Delifast). */
export function courierStatusView(provider: 'uber' | 'pedidosya', status: string | null | undefined, opsStage?: string | null): { label: string; color: string; delivered: boolean } {
  let kw = provider === 'uber' ? uberKeyword(String(status || '')) : pyaKeyword(String(status || ''))
  // Respaldo por retraso del webhook: si el POS ya está out_for_delivery/delivered.
  if (opsStage === 'delivered') kw = 'delivered'
  else if (opsStage === 'out_for_delivery' && !/delivered|dropoff|at_dropoff|canceled/.test(kw)) kw = 'dropoff'
  return { label: courierStatusLabel(kw), color: courierStatusColor(kw), delivered: /delivered|entregad/.test(kw) }
}
