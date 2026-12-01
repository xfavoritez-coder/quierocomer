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
  if (order.posStatus === 'preparing') return 'preparando'
  if (order.posStatus === 'ready') return 'listo'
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

// ── Isometric 3D Table ──
function Iso3DTable({ table, style: ts, order, isSelected, onClick, scale }: {
  table: PosTable; style: { shape: string; w: number; h: number; rotation: number }
  order: any; isSelected: boolean; onClick: () => void; scale: number
}) {
  const key = table.label || String(table.number)
  const status = getStatus(order)
  const s = STATUS[status]
  const occupied = status !== 'libre'
  const isRound = ts.shape === 'round'

  // 3D depth
  const depth = 8
  const w = ts.w
  const h = ts.h

  return (
    <button
      onClick={(e) => { e.stopPropagation(); onClick() }}
      style={{
        position: 'absolute',
        left: table.x,
        top: table.y,
        width: w,
        height: h + depth,
        padding: 0, margin: 0,
        background: 'none', border: 'none',
        cursor: 'pointer',
        transform: ts.rotation ? `rotate(${ts.rotation}deg)` : undefined,
        zIndex: isSelected ? 20 : occupied ? 10 : 1,
        filter: isSelected ? 'brightness(1.15)' : undefined,
        transition: 'filter .15s',
      }}
    >
      {/* Shadow */}
      <div style={{
        position: 'absolute',
        left: 4, top: depth + 6,
        width: w - 8, height: h - 4,
        borderRadius: isRound ? '50%' : 10,
        background: 'rgba(0,0,0,.12)',
        filter: 'blur(6px)',
      }} />

      {/* Side (3D depth) */}
      {isRound ? (
        <div style={{
          position: 'absolute',
          left: w * 0.1, top: h - 2,
          width: w * 0.8, height: depth + 2,
          borderRadius: `0 0 ${w * 0.4}px ${w * 0.4}px / 0 0 ${depth + 2}px ${depth + 2}px`,
          background: `linear-gradient(180deg, ${s.side}, ${s.side}cc)`,
          border: `1px solid ${s.border}33`,
          borderTop: 'none',
        }} />
      ) : (
        <div style={{
          position: 'absolute',
          left: 0, top: h - 2,
          width: w, height: depth + 2,
          borderRadius: '0 0 10px 10px',
          background: `linear-gradient(180deg, ${s.side}, ${s.side}cc)`,
          borderLeft: `1px solid ${s.border}33`,
          borderRight: `1px solid ${s.border}33`,
          borderBottom: `1px solid ${s.border}33`,
        }} />
      )}

      {/* Top face */}
      <div style={{
        position: 'absolute',
        left: 0, top: 0,
        width: w, height: h,
        borderRadius: isRound ? '50%' : 10,
        background: `linear-gradient(145deg, ${s.grad[0]}, ${s.grad[1]})`,
        border: `2px solid ${isSelected ? '#a78bfa' : s.border}`,
        boxShadow: isSelected ? '0 0 0 3px rgba(167,139,250,.5), ' + s.glow : s.glow,
        display: 'flex', flexDirection: 'column',
        alignItems: 'center', justifyContent: 'center',
        gap: 1,
        overflow: 'hidden',
      }}>
        {/* Inner highlight (glass effect) */}
        <div style={{
          position: 'absolute', top: 0, left: 0, right: 0, height: '45%',
          borderRadius: isRound ? '50%' : '10px 10px 0 0',
          background: occupied ? 'linear-gradient(180deg, rgba(255,255,255,.18), transparent)' : 'linear-gradient(180deg, rgba(255,255,255,.6), transparent)',
          pointerEvents: 'none',
        }} />

        {/* Label */}
        <span style={{
          fontSize: w < 55 ? '0.82rem' : '0.95rem', fontWeight: 900,
          color: occupied ? s.text : '#9ca3af',
          lineHeight: 1, fontFamily: F,
          textShadow: occupied ? '0 1px 3px rgba(0,0,0,.3)' : 'none',
          position: 'relative', zIndex: 1,
        }}>
          {key}
        </span>

        {occupied ? (
          <>
            <span style={{
              fontFamily: MONO, fontSize: w < 55 ? '0.7rem' : '0.8rem',
              fontWeight: 800, color: 'rgba(255,255,255,.95)', lineHeight: 1, marginTop: 2,
              textShadow: '0 1px 3px rgba(0,0,0,.3)',
              position: 'relative', zIndex: 1,
            }}>
              ${Math.round(order.totalAmount || 0).toLocaleString('es-CL')}
            </span>
            <span style={{
              fontSize: '0.6rem', fontWeight: 700,
              color: 'rgba(255,255,255,.7)', lineHeight: 1, marginTop: 1,
              fontFamily: F, position: 'relative', zIndex: 1,
            }}>
              <LiveClock since={order.createdAt} />
            </span>
          </>
        ) : (
          <span style={{
            fontSize: '0.58rem', fontWeight: 600,
            color: '#6b7280', lineHeight: 1, marginTop: 2,
            fontFamily: F, position: 'relative', zIndex: 1,
          }}>Libre</span>
        )}
      </div>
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
        <div style={{ display: 'flex', gap: 6, padding: '0 4px', flexWrap: 'wrap' }}>
          <button
            onClick={() => onSectorChange?.(null)}
            style={{
              padding: '5px 14px', borderRadius: 20, cursor: 'pointer',
              fontFamily: F, fontSize: '0.72rem', fontWeight: 700,
              background: !activeSector ? 'var(--ink, #111)' : 'var(--surface, #fff)',
              color: !activeSector ? '#fff' : 'var(--ink-3, #888)',
              border: '1px solid var(--line, #e5e5e5)',
              transition: 'all .15s',
            }}
          >Todos</button>
          {sectors.map(s => (
            <button
              key={s.id}
              onClick={() => onSectorChange?.(activeSector === s.id ? null : s.id)}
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
                <Iso3DTable
                  table={{ ...table, x: 0, y: 0 }}
                  style={style}
                  order={order}
                  isSelected={isSelected}
                  onClick={() => onMesaClick(table)}
                  scale={scale}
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
          { key: 'comiendo', label: 'Comiendo' },
          { key: 'preparando', label: 'Preparando' },
          { key: 'listo', label: 'Listo' },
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
