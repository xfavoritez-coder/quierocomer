'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { LiveMinutes } from './OrderClock'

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
  // Misma cuenta que la grilla: hora del servidor y corrección de zona horaria (ver OrderClock)
  return <LiveMinutes since={since} />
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

  // Mesas divididas (8 → 8A y 8B): las mitades no tienen forma propia en el plano (salían redondas, de
  // otro tamaño y una encima de la otra). Se dibujan con la forma de la mesa original, partida en dos lado
  // a lado dentro de su mismo espacio. La original está oculta: su lugar sale de las mitades (el servidor
  // las crea a ±30 de ella). Solo cambia el dibujo; los datos y Dividir/Unir quedan iguales.
  const lugar = useMemo(() => {
    const m = new Map<string, { x: number; y: number; style: ReturnType<typeof getTableStyle> }>()
    for (const t of tables) {
      if (!t.split_from) continue
      const ps = config?.tables?.[t.split_from]
      if (!ps) continue // sin forma de la original: como antes
      const hermanas = tables.filter(o => o.split_from === t.split_from)
      const esB = t.split_label === 'B' || /B$/.test(t.label || '')
      const px = hermanas.length === 2 ? Math.round((hermanas[0].x + hermanas[1].x) / 2) : t.x + (esB ? -30 : 30)
      // Cada mesa se dibuja «grow» más grande (ver abajo): se descuenta para que entre las dos mitades
      // ocupen lo mismo que la original, con 6 px de separación.
      const hw = Math.max(24, ps.w / 2 - 7 / scale - 3)
      m.set(t.id, { x: esB ? px + ps.w - hw : px, y: t.y, style: { ...ps, w: hw, rotation: 0 } })
    }
    return m
  }, [tables, config, scale])
  const styleOf = (t: PosTable) => lugar.get(t.id)?.style || getTableStyle(config, t.id)
  const xOf = (t: PosTable) => lugar.get(t.id)?.x ?? t.x
  const yOf = (t: PosTable) => lugar.get(t.id)?.y ?? t.y

  // Lienzo recortado a donde hay mesas (de TODOS los salones, para que todos midan lo mismo),
  // con margen. Así no queda un espacio vacío enorme ni se agranda el plano de más.
  const PAD = 36
  const box = useMemo(() => {
    const placed = tables.filter(t => t.x > 0 || t.y > 0)
    if (!placed.length) return { x: 0, y: 0, w: config?.canvasW || 800, h: config?.canvasH || 500 }
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity
    for (const t of placed) {
      const s = styleOf(t), tx = xOf(t), ty = yOf(t)
      x1 = Math.min(x1, tx); y1 = Math.min(y1, ty)
      x2 = Math.max(x2, tx + s.w); y2 = Math.max(y2, ty + s.h)
    }
    return { x: x1 - PAD, y: y1 - PAD, w: x2 - x1 + PAD * 2, h: y2 - y1 + PAD * 2 }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tables, config, lugar])
  const canvasW = box.w
  const canvasH = box.h

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const recompute = () => {
      const width = el.clientWidth || el.getBoundingClientRect().width
      if (!width) return
      if (window.innerWidth < 768) {
        // Celular: no se achica de 0.9; se desliza de lado y todo se lee.
        setScale(Math.max(0.9, Math.min(width / canvasW, 1.2)))
        return
      }
      // Escritorio: el plano completo cabe en la pantalla (ancho y alto), sin zoom exagerado.
      const top = el.getBoundingClientRect().top + window.scrollY
      const availH = Math.max(380, window.innerHeight - Math.min(top, 260) - 40)
      setScale(Math.max(0.5, Math.min(width / canvasW, availH / canvasH, 1.15)))
    }
    recompute()
    const obs = new ResizeObserver(recompute)
    obs.observe(el)
    window.addEventListener('resize', recompute)
    return () => { obs.disconnect(); window.removeEventListener('resize', recompute) }
  }, [canvasW, canvasH])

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
            const style = styleOf(table)
            const key = table.label || String(table.number)
            const shown = key.replace(/^mesa\s+/i, '') || key
            const order = mesaOrderByLabel.get(key)
            const occupied = !!order
            const isSelected = selectedKey === key
            const canSplit = !!table.splittable && !table.split_from
            const canMerge = !!table.split_from
            const meta = (order?.rawPayload && typeof order.rawPayload === 'object' && !Array.isArray(order.rawPayload) ? order.rawPayload.mesa : null) as { covers?: number; billRequestedAt?: string | null } | null
            const bg = !occupied ? '#fff' : meta?.billRequestedAt ? BILL : OCC
            const edge = !occupied
              ? { b: '#E3DED5', i: '#EEEAE3', c: '#DDD7CC', s: '0 6px 12px -10px rgba(60,40,10,.3)' }
              : meta?.billRequestedAt
                ? { b: '#3477E6', i: '#3479EC', c: '#2C6AD6', s: '0 8px 14px -10px rgba(47,111,216,.55)' }
                : { b: '#E38F05', i: '#EA9406', c: '#D08404', s: '0 8px 14px -10px rgba(217,138,6,.55)' }
            // Tamaños proporcionales a la mesa (en el plano cada mesa tiene su tamaño). El plano se
            // achica en el celular (scale), así que cada texto se ajusta al ANCHO de la mesa y solo
            // se muestra si queda legible en pantalla; si no cabe, la mesa muestra solo el número.
            const base = Math.min(style.w, style.h)
            // La mesa se dibuja un poco más grande que en el editor (crece desde su centro):
            // más aire alrededor del número; los textos siguen calculados con el tamaño original.
            const grow = 14 / scale
            const W = style.w + grow, H = style.h + grow
            const X = xOf(table) - box.x - grow / 2, Y = yOf(table) - box.y - grow / 2
            const isRound = style.shape === 'round'
            // Espacio útil dentro de la mesa YA dibujada (W×H), un poco menos en la redonda
            const drawn = Math.min(W, H)
            // Margen interior generoso: el contenido respira (≈9% por lado en la cuadrada, más en la redonda)
            const innerW = isRound ? drawn * 0.72 : W * 0.82
            const innerH = isRound ? drawn * 0.72 : H * 0.82
            const lines = occupied && meta?.covers ? 2 : 1
            // Tamaños deseados EN PANTALLA (legibles), pasados a unidades del plano (÷ scale)
            let fN = Math.min(Math.max(26 / scale, drawn * 0.29), drawn * 0.39, innerW / (Math.max(1, shown.length) * 0.62))
            let fM = Math.min(Math.max(12 / scale, drawn * 0.125), drawn * 0.155, innerW / (7 * 0.6))
            // Ocupada: personas y tiempo SIEMPRE visibles. Si no caben, se achica todo el contenido
            // en la misma proporción (antes se escondían en mesas chicas, ej. salón Anubis de Kojo).
            if (occupied) {
              const need = fN + 6 + lines * (fM * 1.45 + 3)
              const k = Math.min(1, innerH / need)
              fN *= k; fM *= k
            }
            const showMeta = occupied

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
                  // Relieve sutil: borde del mismo tono y un canto inferior más oscuro (como una ficha).
                  border: `1px solid ${edge.b}`,
                  boxShadow: [
                    `inset 0 -2px 0 ${edge.i}`, `0 1.5px 0 ${edge.c}`, edge.s,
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
                {/* Número grande y debajo tiempo + personas (sin monto) */}
                <span style={{ fontSize: fN, fontWeight: 900, lineHeight: 1, letterSpacing: '-.03em', maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {shown}
                </span>
                {showMeta && (
                  // Debajo del número: personas y luego tiempo, centrados
                  <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, marginTop: Math.round(base * 0.05), fontSize: fM, fontWeight: 700, lineHeight: 1, opacity: 0.92, whiteSpace: 'nowrap' }}>
                    {meta?.covers ? <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2, background: '#fff', color: meta?.billRequestedAt ? '#1D4FB8' : '#C46A00', borderRadius: 99, padding: `${fM * 0.18}px ${fM * 0.6}px ${fM * 0.18}px ${fM * 0.45}px`, fontWeight: 800, marginBottom: 2, boxShadow: '0 2px 6px -2px rgba(0,0,0,.18)' }}><PersonIcon s={fM} />{meta.covers}</span> : null}
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}><ClockIcon s={fM} /><LiveTime since={order.createdAt} /></span>
                  </span>
                )}
              </button>
              {/* Dividir / unir (solo mesa libre): círculo chico en la esquina de la mesa, sin tapar a las vecinas */}
              {!occupied && (canSplit || canMerge) && (() => {
                const d = 26
                // SIEMPRE abajo a la derecha, un poco hacia adentro de la mesa (así no se corta en el borde del
                // plano ni queda entre dos mesas). En la cuadrada se toma la esquina que, ya girada la mesa, queda
                // más abajo a la derecha; en la redonda, el punto del borde a 45°.
                const ccx = X + W / 2, ccy = Y + H / 2
                let cx: number, cy: number
                if (style.shape === 'round') {
                  const r = Math.min(W, H) / 2
                  cx = ccx + r * 0.62; cy = ccy + r * 0.62
                } else {
                  const a = ((style.rotation || 0) * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a)
                  const esq = [[-W / 2, -H / 2], [W / 2, -H / 2], [W / 2, H / 2], [-W / 2, H / 2]].map(([dx, dy]) => [ccx + dx * cos - dy * sin, ccy + dx * sin + dy * cos])
                  const [ex, ey] = esq.reduce((m, p) => (p[0] + p[1] > m[0] + m[1] ? p : m))
                  const kk = Math.min(0.45, (d * 0.75) / Math.max(1, Math.hypot(ex - ccx, ey - ccy)))
                  cx = ex + (ccx - ex) * kk; cy = ey + (ccy - ey) * kk
                }
                return (
                  <button
                    onClick={(e) => { e.stopPropagation(); if (canSplit) onSplit?.(table.id); else onMerge?.(table.id) }}
                    title={canSplit ? 'Dividir mesa' : 'Unir mesa'}
                    aria-label={canSplit ? `Dividir mesa ${key}` : `Unir mesa ${key}`}
                    style={{
                      position: 'absolute', left: cx - d / 2, top: cy - d / 2, width: d, height: d, zIndex: 15,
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
