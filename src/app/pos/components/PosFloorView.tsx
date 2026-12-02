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
const MONO = "var(--mono, 'JetBrains Mono', monospace)"
const DEFAULT_SIZE = 64

// ── Colores QuieroComer ──
const STATUS = {
  libre:      { grad: ['#f5f3ee', '#ebe8e0'], border: '#d9d5cc', text: '#9a9488', side: '#ccc8bf', glow: 'none' },
  comiendo:   { grad: ['#f7b731', '#f4a623'], border: '#e8960a', text: '#fff', side: '#d4870a', glow: '0 0 18px rgba(244,166,35,.3)' },
  preparando: { grad: ['#fcd34d', '#fbbf24'], border: '#f59e0b', text: '#92600a', side: '#e8960a', glow: '0 0 18px rgba(251,191,36,.3)' },
  listo:      { grad: ['#4ade80', '#22c55e'], border: '#16a34a', text: '#fff', side: '#15803d', glow: '0 0 18px rgba(34,197,94,.3)' },
  esperando:  { grad: ['#f87171', '#ef4444'], border: '#dc2626', text: '#fff', side: '#b91c1c', glow: '0 0 18px rgba(239,68,68,.3)' },
} as const

function getTableStyle(cfg: FloorConfig | null, tableId: string) {
  return cfg?.tables?.[tableId] || { shape: 'round' as const, w: DEFAULT_SIZE, h: DEFAULT_SIZE, rotation: 0 }
}

function getStatus(order: any): keyof typeof STATUS {
  if (!order) return 'libre'
  const mins = Math.round((Date.now() - new Date(order.createdAt).getTime()) / 60000)
  // Antes de marcar "Listo" = Ordenando (usa el slot 'preparando'); después = Comiendo / Esperando.
  const ready = order.opsStage === 'ready' || order.posStatus === 'ready'
  if (!ready) return 'preparando'
  if (mins > 60) return 'esperando'
  return 'comiendo'
}

function LiveClock({ since }: { since: string }) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const iv = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(iv)
  }, [])
  const mins = Math.round((now - new Date(since).getTime()) / 60000)
  if (mins < 60) return <>{mins}m</>
  return <>{Math.floor(mins / 60)}h{mins % 60 > 0 ? ` ${mins % 60}m` : ''}</>
}

// ── Floor Table (mismo estilo que el grid CSS pos-mesa) ──
function FloorTable({ table, style: ts, order, isSelected, onClick }: {
  table: PosTable; style: { shape: string; w: number; h: number; rotation: number }
  order: any; isSelected: boolean; onClick: () => void
}) {
  const key = table.label || String(table.number)
  const status = getStatus(order)
  const occupied = status !== 'libre'
  const isRound = ts.shape === 'round'
  const w = ts.w
  const h = ts.h

  // Colores igual que pos.css
  const colors = occupied
    ? { bg: 'linear-gradient(165deg, #fbbf24, #f4a623)', border: '#e8960a', shadow: '#d4870a', text: '#fff', numColor: '#fff', priceColor: 'rgba(255,255,255,.95)', timeColor: 'rgba(255,255,255,.75)' }
    : { bg: 'linear-gradient(165deg, #f5f3ee, #ebe8e0)', border: '#d9d5cc', shadow: '#ccc8bf', text: '#b8b0a6', numColor: '#b8b0a6', priceColor: '#c0b8ae', timeColor: '#c0b8ae' }

  if (status === 'preparando') Object.assign(colors, { bg: 'linear-gradient(165deg, #fcd34d, #fbbf24)', border: '#f59e0b', shadow: '#e8960a' })
  if (status === 'esperando') Object.assign(colors, { bg: 'linear-gradient(165deg, #f87171, #ef4444)', border: '#dc2626', shadow: '#b91c1c' })

  return (
    <button
      onClick={(e) => { e.stopPropagation(); onClick() }}
      style={{
        position: 'absolute',
        left: table.x, top: table.y,
        width: w, height: h,
        borderRadius: isRound ? '50%' : 12,
        background: colors.bg,
        border: `2px solid ${isSelected ? '#8b5cf6' : colors.border}`,
        boxShadow: isSelected
          ? `0 0 0 3px rgba(139,92,246,.35), 0 4px 0 ${colors.shadow}`
          : `0 4px 0 ${colors.shadow}, 0 6px 12px rgba(0,0,0,.08)`,
        display: 'flex', flexDirection: 'column',
        alignItems: 'center', justifyContent: 'center',
        cursor: 'pointer', padding: 0, margin: 0,
        transform: ts.rotation ? `rotate(${ts.rotation}deg)` : undefined,
        transition: 'transform .15s, box-shadow .15s',
        zIndex: isSelected ? 20 : occupied ? 10 : 1,
        fontFamily: F, gap: 1,
        overflow: 'hidden',
      }}
    >
      {/* Glass highlight */}
      <div style={{
        position: 'absolute', top: 0, left: 0, right: 0, height: '45%',
        borderRadius: isRound ? '50%' : '10px 10px 0 0',
        background: occupied ? 'linear-gradient(180deg, rgba(255,255,255,.25), transparent)' : 'linear-gradient(180deg, rgba(255,255,255,.5), transparent)',
        pointerEvents: 'none',
      }} />

      <span style={{ fontSize: w < 55 ? 14 : 18, fontWeight: 900, color: colors.numColor, lineHeight: 1, position: 'relative', zIndex: 1, textShadow: occupied ? '0 1px 2px rgba(0,0,0,.2)' : 'none' }}>
        {key}
      </span>

      {occupied ? (
        <>
          <span style={{ fontFamily: MONO, fontSize: w < 55 ? 10 : 11, fontWeight: 700, color: colors.priceColor, lineHeight: 1, marginTop: 3, position: 'relative', zIndex: 1 }}>
            ${Math.round(order.totalAmount || 0).toLocaleString('es-CL')}
          </span>
          <span style={{ fontSize: 10, fontWeight: 600, color: colors.timeColor, lineHeight: 1, marginTop: 2, fontFamily: MONO, position: 'relative', zIndex: 1 }}>
            <LiveClock since={order.createdAt} />
          </span>
        </>
      ) : (
        <span style={{ fontSize: 10, fontWeight: 600, color: colors.text, lineHeight: 1, marginTop: 2, position: 'relative', zIndex: 1 }}>Libre</span>
      )}
    </button>
  )
}

// ── Main Component ──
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

  const bbox = useMemo(() => {
    const ts = visibleTables.length ? visibleTables : tables
    if (!ts.length) return { x: 0, y: 0, w: canvasW, h: canvasH }
    let minX = Infinity, minY = Infinity, maxX = 0, maxY = 0
    for (const t of ts) {
      const s = getTableStyle(config, t.id)
      minX = Math.min(minX, t.x)
      minY = Math.min(minY, t.y)
      maxX = Math.max(maxX, t.x + s.w)
      maxY = Math.max(maxY, t.y + s.h)
    }
    const pad = 40
    return { x: Math.max(0, minX - pad), y: Math.max(0, minY - pad), w: maxX - minX + pad * 2, h: maxY - minY + pad * 2 + 10 }
  }, [visibleTables, tables, config, canvasW, canvasH])

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const recompute = () => {
      const width = el.clientWidth || el.getBoundingClientRect().width
      if (!width) return
      setScale(Math.max(0.5, Math.min(width / bbox.w, 1.6)))
    }
    recompute()
    const obs = new ResizeObserver(recompute)
    obs.observe(el)
    window.addEventListener('resize', recompute)
    return () => { obs.disconnect(); window.removeEventListener('resize', recompute) }
  }, [bbox])

  const hasFloorPlan = tables.some(t => t.x > 0 || t.y > 0)
  if (!hasFloorPlan) return null

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {/* Sector pills */}
      {sectors.length > 0 && (
        <div style={{ display: 'flex', gap: 6, padding: '0 4px', flexWrap: 'wrap', justifyContent: 'center' }}>
          {sectors.map(s => (
            <button
              key={s.id}
              onClick={() => onSectorChange?.(s.id)}
              style={{
                padding: '5px 14px', borderRadius: 20, cursor: 'pointer',
                fontFamily: F, fontSize: '0.72rem', fontWeight: 700,
                background: activeSector === s.id ? 'var(--ink, #111)' : 'var(--surface, #fff)',
                color: activeSector === s.id ? '#fff' : 'var(--ink-3, #888)',
                border: '1px solid var(--line, #e5e5e5)',
                transition: 'all .15s',
              }}
            >{s.name}</button>
          ))}
        </div>
      )}

      {/* Floor map */}
      <div ref={containerRef} style={{ width: '100%', overflow: 'hidden', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
        <div style={{
          position: 'relative',
          width: bbox.w,
          height: bbox.h,
          transform: `scale(${scale})`,
          transformOrigin: 'top center',
          marginBottom: Math.max(0, bbox.h * scale - bbox.h + 10),
          background: '#f0ede8',
          borderRadius: 20,
          border: '1px solid #d9d5ce',
          boxShadow: 'inset 0 2px 12px rgba(0,0,0,.06)',
          // Grid dots
          backgroundImage: 'radial-gradient(circle, rgba(0,0,0,.06) 1px, transparent 1px)',
          backgroundSize: '24px 24px',
        }}>
          {visibleTables.map(table => {
            const pos = { x: table.x - bbox.x, y: table.y - bbox.y }
            const style = getTableStyle(config, table.id)
            const key = table.label || String(table.number)
            const order = mesaOrderByLabel.get(key)
            const isSelected = selectedKey === key

            return (
              <div key={table.id} style={{ position: 'absolute', left: pos.x, top: pos.y }}>
                <FloorTable
                  table={{ ...table, x: 0, y: 0 }}
                  style={style}
                  order={order}
                  isSelected={isSelected}
                  onClick={() => onMesaClick(table)}
                />
              </div>
            )
          })}
        </div>
      </div>

      {/* Legend */}
      <div style={{ display: 'flex', gap: 14, padding: '4px 4px 0', flexWrap: 'wrap', justifyContent: 'center' }}>
        {([
          { key: 'libre', label: 'Libre' },
          { key: 'preparando', label: 'Ordenando' },
          { key: 'comiendo', label: 'Comiendo' },
          { key: 'esperando', label: 'Esperando cuenta' },
        ] as const).map(s => (
          <div key={s.key} style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <div style={{
              width: 10, height: 10, borderRadius: '50%',
              background: `linear-gradient(135deg, ${STATUS[s.key].grad[0]}, ${STATUS[s.key].grad[1]})`,
              border: `1.5px solid ${STATUS[s.key].border}`,
              flexShrink: 0,
            }} />
            <span style={{ fontFamily: F, fontSize: '0.66rem', color: 'var(--ink-3)', fontWeight: 500 }}>{s.label}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
