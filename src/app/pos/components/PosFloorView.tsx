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
  // Mesas divisibles: partir en A/B y volver a unir (solo con la mesa libre)
  onSplit?: (tableId: string) => void
  onMerge?: (tableId: string) => void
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

export default function PosFloorView({ tables, config, mesaOrderByLabel, sectors, onMesaClick, selectedKey, activeSector, onSectorChange, onSplit, onMerge }: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(1)

  // Filter by sector
  const visibleTables = useMemo(() => {
    if (!activeSector) return tables
    return tables.filter(t => t.sector_id === activeSector)
  }, [tables, activeSector])

  // Lienzo recortado a donde hay mesas (de TODOS los salones, para que todos midan lo mismo),
  // con margen. Así no queda un espacio vacío enorme ni se agranda el plano de más.
  const PAD = 36
  const box = useMemo(() => {
    const placed = tables.filter(t => t.x > 0 || t.y > 0)
    if (!placed.length) return { x: 0, y: 0, w: config?.canvasW || 800, h: config?.canvasH || 500 }
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity
    for (const t of placed) {
      const s = getTableStyle(config, t.id)
      x1 = Math.min(x1, t.x); y1 = Math.min(y1, t.y)
      x2 = Math.max(x2, t.x + s.w); y2 = Math.max(y2, t.y + s.h)
    }
    return { x: x1 - PAD, y: y1 - PAD, w: x2 - x1 + PAD * 2, h: y2 - y1 + PAD * 2 }
  }, [tables, config])
  const canvasW = box.w
  const canvasH = box.h

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const recompute = () => {
      const width = el.clientWidth || el.getBoundingClientRect().width
      if (!width) return
      // En escritorio crece hasta 1.6× (el lienzo ya está recortado a las mesas, así que no
      // queda vacío). No se achica de 0.9: en el celular se desliza de lado y todo se lee.
      setScale(Math.max(0.9, Math.min(width / canvasW, 1.6)))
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
            const canSplit = !!table.splittable && !table.split_from
            const canMerge = !!table.split_from
            const meta = (order?.rawPayload && typeof order.rawPayload === 'object' && !Array.isArray(order.rawPayload) ? order.rawPayload.mesa : null) as { covers?: number; billRequestedAt?: string | null } | null
            const bg = !occupied ? '#fff' : meta?.billRequestedAt ? BILL : OCC
            // Tamaños proporcionales a la mesa (en el plano cada mesa tiene su tamaño). El plano se
            // achica en el celular (scale), así que cada texto se ajusta al ANCHO de la mesa y solo
            // se muestra si queda legible en pantalla; si no cabe, la mesa muestra solo el número.
            const base = Math.min(style.w, style.h)
            // La mesa se dibuja un poco más grande que en el editor (crece desde su centro):
            // más aire alrededor del número; los textos siguen calculados con el tamaño original.
            const grow = 14 / scale
            const W = style.w + grow, H = style.h + grow
            const X = table.x - box.x - grow / 2, Y = table.y - box.y - grow / 2
            const inner = (style.shape === 'round' ? base * 0.8 : style.w) - 10
            const fit = (want: number, chars: number) => Math.min(want, inner / (chars * 0.6))
            const totalTxt = occupied ? `$${Math.round(order.totalAmount || 0).toLocaleString('es-CL')}` : ''
            // Tamaños pensados EN PANTALLA (legibles), pasados a unidades del plano (÷ scale)
            const fN = Math.min(Math.max(26 / scale, base * 0.32), base * 0.42)
            const fT = fit(Math.max(15 / scale, base * 0.17), totalTxt.length + (meta?.covers && style.shape !== 'round' ? 3 : 0))
            const fM = Math.min(Math.max(12 / scale, base * 0.12), base * 0.17)
            // Cuadrada con espacio suficiente en pantalla: diseño en esquinas. Si no, centrado.
            const corner = occupied && style.shape !== 'round' && base * scale >= 92
            const showTotal = occupied && fT * scale >= 10 && fN + fT + 6 <= base - 4
            const showMeta = showTotal && fN + fT + fM + 10 <= base - 2

            return (
              <div key={table.id} style={{ display: 'contents' }}>
              <button
                key={table.id}
                onClick={(e) => { e.stopPropagation(); onMesaClick(table) }}
                aria-label={occupied ? `Mesa ${key}, $${Math.round(order.totalAmount || 0)}` : `Mesa ${key}, libre`}
                style={{
                  position: 'absolute',
                  left: X,
                  top: Y,
                  width: W,
                  height: H,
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
                {corner ? (
                  // Cuadrada grande: número arriba a la izquierda + tiempo en etiqueta; abajo monto y personas
                  <span style={{ position: 'absolute', inset: 0, padding: Math.round(base * 0.1), display: 'flex', flexDirection: 'column', justifyContent: 'space-between', textAlign: 'left' }}>
                    <span style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 3 }}>
                      <span style={{ fontSize: fN * 1.1, fontWeight: 900, lineHeight: 0.95, letterSpacing: '-.04em' }}>{shown}</span>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2, padding: `${fM * 0.3}px ${fM * 0.55}px`, borderRadius: 99, background: 'rgba(255,255,255,.24)', fontSize: fM, fontWeight: 800, lineHeight: 1, whiteSpace: 'nowrap' }}>
                        <ClockIcon s={fM} /><LiveTime since={order.createdAt} />
                      </span>
                    </span>
                    <span style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 3 }}>
                      <span style={{ fontSize: fT, fontWeight: 800, lineHeight: 1, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{totalTxt}</span>
                      {meta?.covers ? <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2, fontSize: fM, fontWeight: 700, opacity: 0.8 }}><PersonIcon s={fM} />{meta.covers}</span> : null}
                    </span>
                  </span>
                ) : (
                  <>
                    <span style={{ fontSize: fN, fontWeight: 900, lineHeight: 1, letterSpacing: '-.03em', maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {shown}
                    </span>
                    {showTotal && (
                      <span style={{ fontSize: fT, fontWeight: 800, lineHeight: 1, marginTop: Math.round(base * 0.06), fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                        {totalTxt}
                      </span>
                    )}
                    {showMeta && (
                      <span style={{ display: 'flex', alignItems: 'center', gap: 2, marginTop: Math.round(base * 0.05), fontSize: fM, fontWeight: 700, lineHeight: 1, opacity: 0.8, whiteSpace: 'nowrap' }}>
                        <ClockIcon s={fM} /><LiveTime since={order.createdAt} />
                      </span>
                    )}
                  </>
                )}
              </button>
              {/* Dividir / unir (solo mesa libre): círculo chico en la esquina de la mesa, sin tapar a las vecinas */}
              {!occupied && (canSplit || canMerge) && (() => {
                const d = 26
                // Esquina superior derecha; en la redonda, sobre el borde a 45°
                const cx = X + (style.shape === 'round' ? W * 0.854 : W)
                const cy = Y + (style.shape === 'round' ? H * 0.146 : 0)
                return (
                  <button
                    onClick={(e) => { e.stopPropagation(); if (canSplit) onSplit?.(table.id); else onMerge?.(table.id) }}
                    title={canSplit ? 'Dividir mesa' : 'Unir mesa'}
                    aria-label={canSplit ? `Dividir mesa ${key}` : `Unir mesa ${key}`}
                    style={{
                      position: 'absolute', left: cx - d / 2 - 2, top: cy - d / 2 + 2, width: d, height: d, zIndex: 15,
                      display: 'grid', placeItems: 'center', borderRadius: 99, cursor: 'pointer', padding: 0,
                      border: canSplit ? '1px solid var(--line)' : '1px solid #22c55e66',
                      background: canSplit ? 'var(--surface)' : '#ecfdf3', color: canSplit ? 'var(--ink-2)' : '#16a34a',
                      boxShadow: '0 3px 8px -3px rgba(0,0,0,.25)',
                    }}
                  >
                    {canSplit
                      ? <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4 8.12 15.88M14.47 14.48 20 20M8.12 8.12 12 12"/></svg>
                      : <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><path d="M12 5v14M5 12h14"/></svg>}
                  </button>
                )
              })()}
              </div>
            )
          })}
        </div>
        </div>
      </div>
    </div>
  )
}
