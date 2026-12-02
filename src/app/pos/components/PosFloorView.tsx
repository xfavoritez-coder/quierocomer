'use client'

import { useEffect, useMemo, useRef, useState } from 'react'

// ── Types ──────────────────────────────────────────────────
interface FloorConfig {
  canvasW: number
  canvasH: number
  tables: Record<string, { shape: 'round' | 'square' | 'rect'; w: number; h: number; rotation: number }>
}

interface PosTable {
  id: string
  restaurant_id: string
  number: number
  label?: string
  sector_id?: string
  x: number
  y: number
  active: boolean
  splittable?: boolean
  split_from?: string
  split_label?: string
}

interface Props {
  tables: PosTable[]
  config: FloorConfig | null
  mesaOrderByLabel: Map<string, any>
  sectors: { id: string; name: string; position: number }[]
  onMesaClick: (table: PosTable) => void
  selectedKey?: string | null
  activeSector?: string | null
  onSectorChange?: (sectorId: string | null) => void
}

const F = "var(--sans, 'Inter', system-ui, sans-serif)"
const DEFAULT_SIZE = 64
// Mismos colores que la grilla de mesas: libre blanca, ocupada naranja, pidió la cuenta azul.
const OCC = '#F59E0B'
const BILL = '#3B82F6'

function getTableStyle(cfg: FloorConfig | null, tableId: string) {
  return cfg?.tables?.[tableId] || { shape: 'round' as const, w: DEFAULT_SIZE, h: DEFAULT_SIZE, rotation: 0 }
}

/** "6 min", "1 h 12", "2 d" — se refresca cada 30 s. */
function LiveTime({ since }: { since: string }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const iv = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(iv)
  }, [])
  const mins = Math.max(0, Math.floor((now - new Date(since).getTime()) / 60000))
  if (mins < 60) return <>{mins} min</>
  if (mins < 1440) return <>{Math.floor(mins / 60)} h {String(mins % 60).padStart(2, '0')}</>
  return <>{Math.floor(mins / 1440)} d</>
}

const ClockIcon = ({ s }: { s: number }) => (
  <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" style={{ flexShrink: 0 }}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
)
const PersonIcon = ({ s }: { s: number }) => (
  <svg width={s} height={s} viewBox="0 0 24 24" fill="currentColor" style={{ flexShrink: 0 }}><circle cx="12" cy="8" r="4" /><path d="M20 20c0-4.418-3.582-8-8-8s-8 3.582-8 8h16z" /></svg>
)

export default function PosFloorView({ tables, config, mesaOrderByLabel, sectors, onMesaClick, selectedKey, activeSector, onSectorChange }: Props) {
  const canvasW = config?.canvasW || 800
  const canvasH = config?.canvasH || 500
  const containerRef = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(1)

  // Filter by sector
  const visibleTables = useMemo(() => {
    if (!activeSector) return tables
    return tables.filter(t => t.sector_id === activeSector)
  }, [tables, activeSector])

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const recompute = () => {
      const width = el.clientWidth || el.getBoundingClientRect().width
      if (!width) return
      // No se achica de 0.72: en el celular el plano se desliza de lado y cada mesa sigue
      // mostrando su número, monto, tiempo y personas legibles.
      setScale(Math.max(0.72, Math.min(width / canvasW, 1.8)))
    }
    recompute()
    const obs = new ResizeObserver(recompute)
    obs.observe(el)
    window.addEventListener('resize', recompute)
    return () => { obs.disconnect(); window.removeEventListener('resize', recompute) }
  }, [canvasW])

  const hasFloorPlan = tables.some(t => t.x > 0 || t.y > 0)
  if (!hasFloorPlan) return null

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, width: '100%' }}>
      {/* Salones */}
      {sectors.length > 0 && (
        <div style={{ display: 'flex', gap: 7, padding: '0 4px', flexWrap: 'wrap', justifyContent: 'center' }}>
          {sectors.map(s => {
            const on = activeSector === s.id
            return (
              <button
                key={s.id}
                onClick={() => onSectorChange?.(s.id)}
                style={{
                  padding: '8px 16px', borderRadius: 99, cursor: 'pointer', border: 'none',
                  fontFamily: F, fontSize: 13.5, fontWeight: 700,
                  background: on ? 'var(--ink, #111)' : 'var(--surface, #fff)',
                  color: on ? '#fff' : 'var(--ink-2, #666)',
                  boxShadow: on ? 'none' : '0 0 0 1px var(--line, #e5e5e5)',
                  transition: 'all .15s',
                }}
              >{s.name}</button>
            )
          })}
        </div>
      )}

      {/* Plano */}
      <div ref={containerRef} style={{ width: '100%', overflowX: 'auto', overflowY: 'hidden', WebkitOverflowScrolling: 'touch', paddingBottom: 6 }}>
        {/* Caja con el tamaño ya escalado (para que el scroll lateral mida bien); el plano va dentro */}
        <div style={{ position: 'relative', width: canvasW * scale, height: canvasH * scale, margin: '0 auto' }}>
        <div style={{
          position: 'absolute',
          left: 0, top: 0,
          width: canvasW,
          height: canvasH,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
          background: 'var(--sunk)',
          borderRadius: 16,
          border: '1px solid var(--line)',
        }}>
          {visibleTables.map(table => {
            const style = getTableStyle(config, table.id)
            const key = table.label || String(table.number)
            const shown = key.replace(/^mesa\s+/i, '') || key
            const order = mesaOrderByLabel.get(key)
            const occupied = !!order
            const isSelected = selectedKey === key
            const meta = (order?.rawPayload && typeof order.rawPayload === 'object' && !Array.isArray(order.rawPayload) ? order.rawPayload.mesa : null) as { covers?: number; billRequestedAt?: string | null } | null
            const bg = !occupied ? '#fff' : meta?.billRequestedAt ? BILL : OCC
            // Tamaños proporcionales a la mesa (en el plano cada mesa tiene su tamaño). El plano se
            // achica en el celular (scale), así que cada texto se ajusta al ANCHO de la mesa y solo
            // se muestra si queda legible en pantalla; si no cabe, la mesa muestra solo el número.
            const base = Math.min(style.w, style.h)
            const inner = (style.shape === 'round' ? base * 0.78 : style.w) - 10
            const fit = (want: number, chars: number) => Math.min(want, inner / (chars * 0.62))
            const totalTxt = occupied ? `$${Math.round(order.totalAmount || 0).toLocaleString('es-CL')}` : ''
            const fN = Math.max(base * (occupied ? 0.27 : 0.32), Math.min(15 / scale, base * 0.42))
            const fT = fit(Math.max(base * 0.155, 11 / scale), totalTxt.length)
            const fM = fit(Math.max(base * 0.125, 9 / scale), 11)
            const showTotal = occupied && fT * scale >= 8.5 && fN + fT + 6 <= base - 6
            const showMeta = showTotal && fM * scale >= 7.5 && fN + fT + fM + 12 <= base - 4

            return (
              <button
                key={table.id}
                onClick={(e) => { e.stopPropagation(); onMesaClick(table) }}
                aria-label={occupied ? `Mesa ${key}, $${Math.round(order.totalAmount || 0)}` : `Mesa ${key}, libre`}
                style={{
                  position: 'absolute',
                  left: table.x,
                  top: table.y,
                  width: style.w,
                  height: style.h,
                  borderRadius: style.shape === 'round' ? '50%' : 10,
                  background: bg,
                  color: occupied ? '#fff' : 'var(--ink)',
                  border: 'none',
                  boxShadow: [
                    occupied ? `0 8px 16px -10px ${bg}` : '0 0 0 1px var(--line), 0 4px 10px -8px rgba(0,0,0,.3)',
                    isSelected ? '0 0 0 3px #fff, 0 0 0 5.5px var(--ink, #111)' : null,
                  ].filter(Boolean).join(', '),
                  display: 'flex', flexDirection: 'column',
                  alignItems: 'center', justifyContent: 'center',
                  cursor: 'pointer',
                  padding: 4,
                  transform: style.rotation ? `rotate(${style.rotation}deg)` : undefined,
                  transition: 'box-shadow .15s, transform .12s',
                  zIndex: isSelected ? 20 : occupied ? 10 : 1,
                  fontFamily: F,
                  overflow: 'hidden',
                  textAlign: 'center',
                }}
              >
                <span style={{ fontSize: fN, fontWeight: 800, lineHeight: 1, letterSpacing: '-.02em', maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {shown}
                </span>
                {showTotal && (
                  <span style={{ fontSize: fT, fontWeight: 800, lineHeight: 1, marginTop: Math.round(base * 0.05), fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                    ${Math.round(order.totalAmount || 0).toLocaleString('es-CL')}
                  </span>
                )}
                {showMeta && (
                  <span style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: Math.round(base * 0.05), fontSize: fM, fontWeight: 700, lineHeight: 1, color: 'rgba(255,255,255,.9)', whiteSpace: 'nowrap' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}><ClockIcon s={fM} /><LiveTime since={order.createdAt} /></span>
                    {meta?.covers ? <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}><PersonIcon s={fM} />{meta.covers}</span> : null}
                  </span>
                )}
              </button>
            )
          })}
        </div>
        </div>
      </div>
    </div>
  )
}
