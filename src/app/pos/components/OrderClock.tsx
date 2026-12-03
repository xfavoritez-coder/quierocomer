'use client'

import { useEffect, useState } from 'react'

// Formatea una duración en ms como cronómetro: "M:SS" y "H:MM:SS" pasada 1 hora.
export function fmtElapsed(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) ms = 0
  const total = Math.floor(ms / 1000)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const p = (n: number) => String(n).padStart(2, '0')
  return h > 0 ? `${h}:${p(m)}:${p(s)}` : `${m}:${p(s)}`
}

const ClockIcon = ({ color }: { color: string }) => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" style={{ flexShrink: 0 }}>
    <circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" />
  </svg>
)

/** Cronómetro en vivo: cuenta desde `since` hasta ahora, refrescando cada segundo. */
export function LiveClock({ since, icon = true, style }: {
  since: string | number | Date
  icon?: boolean
  style?: React.CSSProperties
}) {
  const start = new Date(since).getTime()
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])

  const ms = Number.isFinite(start) ? now - start : 0

  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontFamily: 'var(--mono)', fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: 'var(--ink-3)', ...style }}>
      {icon && <ClockIcon color="var(--ink-3)" />}
      {fmtElapsed(ms)}
    </span>
  )
}

/** Tiempo congelado (ya finalizado): muestra la duración total entre `from` y `to`. */
export function FrozenClock({ from, to, icon = true, style }: {
  from: string | number | Date
  to: string | number | Date
  icon?: boolean
  style?: React.CSSProperties
}) {
  const ms = new Date(to).getTime() - new Date(from).getTime()
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontFamily: 'var(--mono)', fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: 'var(--ink-3)', ...style }}>
      {icon && <ClockIcon color="var(--ink-3)" />}
      {fmtElapsed(ms)}
    </span>
  )
}

// ── Reloj del servidor ──
// El tiempo de cada mesa se calcula contra la hora del SERVIDOR, no la del equipo: si el reloj
// de la tablet/celular está atrasado, la mesa parecía abierta "en el futuro" y el tiempo quedaba
// pegado en 0 min. El POS actualiza este desfase con la cabecera Date de sus respuestas.
let serverOffsetMs = 0
export function syncServerClock(dateHeader: string | null | undefined) {
  const t = dateHeader ? Date.parse(dateHeader) : NaN
  if (Number.isFinite(t)) serverOffsetMs = t - Date.now()
}
export const serverNow = () => Date.now() + serverOffsetMs

/** Minutos transcurridos desde `since` (con la hora del servidor). Si el pedido llegó con la hora
 *  corrida en horas enteras por zona horaria (queda "en el futuro"), se corrige. */
export function elapsedMinutes(since: string | number | Date, now = serverNow()): number {
  const start = new Date(since).getTime()
  if (!Number.isFinite(start)) return 0
  let mins = (now - start) / 60000
  if (mins < -5) mins += Math.ceil(-mins / 60) * 60 // hora local guardada como UTC → futuro
  return Math.max(0, Math.floor(mins))
}

export function fmtMinutes(mins: number): string {
  return mins < 60 ? `${mins} min` : mins < 1440 ? `${Math.floor(mins / 60)} h ${String(mins % 60).padStart(2, '0')}` : `${Math.floor(mins / 1440)} d`
}

/** Tiempo en minutos, legible ("6 min", "1 h 12"). Se refresca cada 20 s. Para el plano de mesas. */
export function LiveMinutes({ since, style }: { since: string | number | Date; style?: React.CSSProperties }) {
  const [now, setNow] = useState(() => serverNow())
  useEffect(() => {
    const id = setInterval(() => setNow(serverNow()), 20000)
    return () => clearInterval(id)
  }, [])
  return <span style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', ...style }}>{fmtMinutes(elapsedMinutes(since, now))}</span>
}
