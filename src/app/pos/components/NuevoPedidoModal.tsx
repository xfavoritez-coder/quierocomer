'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { usePanelGarzones } from '../lib/usePanelGarzones'
import { staffFirst } from '@/lib/pos/staffOrder'
import { usePosRestaurant } from '../lib/usePosRestaurant'
import type { StorefrontData } from '@/lib/ecommerce/storefront-data'
import PosQuickOrder, { prefetchPosOrderConfig } from './PosQuickOrder'

const F = "var(--sans, 'Inter', system-ui, sans-serif)"
const AMBER = '#f59e0b'

interface Props {
  restaurantId: string
  open: boolean
  onClose: () => void
  onMinimize: () => void
  onRestore: () => void
  onOrderCreated: () => void
  tableLabel?: string | null
  existingOrderId?: string | null
  minimizedIndex?: number // posición entre los pedidos minimizados (para apilar los pills)
  currentUserName?: string | null
}

// ── Pre-fetch cache ──
const cache = new Map<string, { data: StorefrontData | null; loading: boolean }>()

// Agotar/reponer desde la carta del POS debe reflejarse en el tomador al instante,
// aunque el tomador esté cerrado o el menú aún esté cargando. Guardamos cada cambio
// en un mapa de overrides y lo aplicamos EN SITIO al menú cacheado (el mismo objeto
// que usa PosQuickOrder) tanto en vivo como cuando llega el menú fresco. El re-render
// lo dispara el propio listener del tomador sobre el mismo evento.
const soldOutOverrides = new Map<string, { kind: 'product' | 'option'; soldOut: boolean }>()
function applySoldOutOverrides(data: StorefrontData | null) {
  if (!data || soldOutOverrides.size === 0) return
  for (const [id, ov] of soldOutOverrides) {
    if (ov.kind === 'product') {
      const p = data.products.find((x) => x.id === id)
      if (p) p.is_sold_out = ov.soldOut
    } else {
      for (const p of data.products) for (const g of (p.option_groups ?? [])) {
        const v = g.values.find((x) => x.id === id)
        if (v) v.is_sold_out = ov.soldOut
      }
    }
  }
}
if (typeof window !== 'undefined') {
  window.addEventListener('pos:menu-soldout', (e: Event) => {
    const d = (e as CustomEvent).detail as { kind: 'product' | 'option'; id: string; soldOut: boolean } | undefined
    if (!d) return
    soldOutOverrides.set(d.id, { kind: d.kind, soldOut: d.soldOut })
    for (const entry of cache.values()) applySoldOutOverrides(entry.data)
  })
}

export function prefetchMenu(restaurantId: string) {
  if (!restaurantId || cache.get(restaurantId)?.data || cache.get(restaurantId)?.loading) return
  const entry = { data: null as StorefrontData | null, loading: true }
  cache.set(restaurantId, entry)
  fetch(`/api/panel/ecommerce/menu?restaurantId=${restaurantId}&forPos=1`, { cache: 'no-store' })
    .then(r => r.ok ? r.json() : null)
    .then(d => { entry.data = d; applySoldOutOverrides(d); entry.loading = false })
    .catch(() => { entry.loading = false })
}

// "7" → "Mesa 7"; si el local ya nombra sus mesas "Mesa 7", no se repite la palabra.
const mesaTitle = (label?: string | null) => { const l = String(label ?? '').trim(); return /^mesa\b/i.test(l) ? l : `Mesa ${l}` }

// ── Mesa Setup Modal ──
// Al abrir una mesa libre: cuántas personas y qué garzón. El garzón del usuario con
// sesión aparece primero y queda elegido.
function MesaSetupModal({ tableLabel, garzones, me, onConfirm, onClose }: { tableLabel: string; garzones: string[]; me: string | null; onConfirm: (covers: number, garzon: string) => void; onClose: () => void }) {
  const [covers, setCovers] = useState(2)
  const [picked, setGarzon] = useState('')
  // Sin elección manual: el del usuario con sesión (o el primero). Se calcula en cada render
  // porque la config de garzones y la sesión pueden llegar después de abrir.
  const garzon = picked && garzones.includes(picked) ? picked : (me || garzones[0] || '')
  const stepBtn: React.CSSProperties = { width: 48, height: 48, borderRadius: 14, border: 'none', background: '#fff', boxShadow: '0 1px 3px rgba(0,0,0,.08)', cursor: 'pointer', display: 'grid', placeItems: 'center', color: '#374151', fontSize: 22, fontWeight: 600, fontFamily: F }
  return (
    <div style={{ position: 'absolute', inset: 0, zIndex: 10, background: 'rgba(15,23,42,.5)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }} onClick={onClose}>
      <div onClick={e => e.stopPropagation()} style={{ width: '100%', maxWidth: 400, maxHeight: '100%', overflowY: 'auto', background: '#fff', borderRadius: 24, padding: '24px 20px 20px', boxShadow: '0 24px 70px rgba(0,0,0,.25)', animation: 'npSlideUp .22s ease-out', boxSizing: 'border-box' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 22 }}>
          <TableBadge label={tableLabel} />
          <div>
            <div style={{ fontFamily: F, fontSize: 20, fontWeight: 800, color: '#111', letterSpacing: '-.02em' }}>Abrir {mesaTitle(tableLabel).replace(/^Mesa/, 'mesa')}</div>
            <div style={{ fontFamily: F, fontSize: 13, color: '#8a8780', marginTop: 2 }}>Después eliges lo que pidieron.</div>
          </div>
        </div>

        <div style={{ fontFamily: F, fontSize: 11.5, fontWeight: 700, letterSpacing: '.07em', textTransform: 'uppercase', color: '#8a8780', marginBottom: 8 }}>Personas</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: 6, borderRadius: 18, background: '#f4f3ef', marginBottom: 22 }}>
          <button onClick={() => setCovers(Math.max(1, covers - 1))} aria-label="Menos personas" style={stepBtn}>−</button>
          <div style={{ flex: 1, textAlign: 'center', fontFamily: F }}>
            <span style={{ fontSize: 26, fontWeight: 800, color: '#111', fontVariantNumeric: 'tabular-nums' }}>{covers}</span>
            <span style={{ fontSize: 14, fontWeight: 600, color: '#8a8780', marginLeft: 6 }}>{covers === 1 ? 'persona' : 'personas'}</span>
          </div>
          <button onClick={() => setCovers(Math.min(50, covers + 1))} aria-label="Más personas" style={stepBtn}>+</button>
        </div>

        {garzones.length > 0 && (
          <>
            <div style={{ fontFamily: F, fontSize: 11.5, fontWeight: 700, letterSpacing: '.07em', textTransform: 'uppercase', color: '#8a8780', marginBottom: 8 }}>Garzón</div>
            {/* Select: sirve igual con 2 o con 10+ garzones. El de la sesión va primero y elegido. */}
            <div style={{ position: 'relative', marginBottom: 22 }}>
              <select value={garzon} onChange={e => setGarzon(e.target.value)} aria-label="Garzón"
                style={{ width: '100%', appearance: 'none', WebkitAppearance: 'none', padding: '14px 44px 14px 16px', borderRadius: 14, border: 'none', background: '#f4f3ef', fontFamily: F, fontSize: 16, fontWeight: 700, color: '#111', outline: 'none', cursor: 'pointer', boxSizing: 'border-box' }}>
                {garzones.map(g => <option key={g} value={g}>{g}</option>)}
              </select>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#6b7280" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" style={{ position: 'absolute', right: 16, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}><path d="m6 9 6 6 6-6"/></svg>
            </div>
          </>
        )}

        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={onClose} style={{ flex: 1, padding: '14px', borderRadius: 14, border: 'none', background: '#f4f3ef', color: '#4b5563', fontFamily: F, fontSize: 15, fontWeight: 700, cursor: 'pointer' }}>Cancelar</button>
          <button onClick={() => onConfirm(covers, garzon)} style={{ flex: 2, padding: '14px', borderRadius: 14, border: 'none', background: AMBER, color: '#fff', fontFamily: F, fontSize: 15, fontWeight: 800, cursor: 'pointer', boxShadow: `0 10px 24px -10px ${AMBER}` }}>Abrir mesa</button>
        </div>
      </div>
    </div>
  )
}

/** Cuadro con el número de la mesa (o un ícono si el nombre es largo, ej. "Terraza"). */
function TableBadge({ label: raw }: { label: string }) {
  const label = raw.trim().replace(/^mesa\s+/i, '') || raw.trim()
  const short = label.length <= 3
  return (
    <div style={{ width: 46, height: 46, borderRadius: 14, background: '#fdf1e1', color: '#d97706', display: 'grid', placeItems: 'center', flexShrink: 0, fontFamily: F, fontWeight: 800, fontSize: label.length > 2 ? 15 : 19 }}>
      {short ? label : <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v10"/><path d="M19 8v10"/><path d="M3 18h18"/></svg>}
    </div>
  )
}

// ── Main ──
export default function NuevoPedidoModal({ restaurantId, open, onClose, onMinimize, onRestore, onOrderCreated, tableLabel, existingOrderId, minimizedIndex = 0, currentUserName }: Props) {
  const isMesa = !!tableLabel
  // Garzones = usuarios del panel marcados con "Es garzón" (no la config del POS).
  const { userName } = usePosRestaurant()
  // El garzón del usuario con sesión va primero y queda elegido al abrir la mesa.
  const { names: garzones, me } = staffFirst(usePanelGarzones(restaurantId), currentUserName ?? userName)
  const defaultGarzon = me || garzones[0] || ''
  const [preloaded, setPreloaded] = useState<StorefrontData | null>(null)
  const [mesaSetup, setMesaSetup] = useState<{ show: boolean; covers: number; garzon: string }>({ show: isMesa && !existingOrderId, covers: 2, garzon: '' })
  // Track client name from PosQuickOrder via ref callback
  const clientNameRef = useRef('')
  const orderLabelRef = useRef(isMesa ? mesaTitle(tableLabel) : 'Nuevo pedido')
  // Nombre del cliente mostrado EN GRANDE en el encabezado (se actualiza en vivo
  // desde PosQuickOrder vía onClientInfo). Solo para pedidos (no mesa).
  const [clientName, setClientName] = useState('')

  useEffect(() => {
    if (isMesa && !existingOrderId) setMesaSetup({ show: true, covers: 2, garzon: defaultGarzon })
    else setMesaSetup(prev => ({ ...prev, show: false }))
  }, [isMesa, existingOrderId])

  useEffect(() => {
    if (!open) return
    prefetchPosOrderConfig(restaurantId) // precarga la config (carta compartida) para que el selector no "salte"
    const cached = cache.get(restaurantId)?.data
    if (cached) { setPreloaded(cached); return }
    prefetchMenu(restaurantId)
    const iv = setInterval(() => { const c = cache.get(restaurantId)?.data; if (c) { setPreloaded(c); clearInterval(iv) } }, 100)
    return () => clearInterval(iv)
  }, [open, restaurantId])

  useEffect(() => {
    if (!open) return
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') { isMesa ? onClose() : onMinimize() } }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [open, onMinimize, onClose, isMesa])

  // El modal se mantiene MONTADO aunque esté minimizado (display:none) para no perder
  // lo escrito en el pedido; al minimizar se muestra un pill flotante, apilado por índice.
  return (
    <>
      {!open && (
      <button onClick={onRestore}
        style={{
          position: 'fixed', bottom: `calc(20px + env(safe-area-inset-bottom, 0px) + ${minimizedIndex * 54}px)`, right: 20, zIndex: 200,
          display: 'flex', alignItems: 'center', gap: 8,
          padding: '12px 18px', borderRadius: 999,
          background: '#1e293b', color: '#fff', border: 'none', cursor: 'pointer',
          boxShadow: '0 8px 32px rgba(0,0,0,.3)', fontFamily: F, fontSize: 13, fontWeight: 700,
          animation: 'npPillIn .3s ease-out', maxWidth: 320,
        }}>
        <style>{`@keyframes npPillIn{from{transform:translateY(80px);opacity:0}to{transform:translateY(0);opacity:1}}@keyframes npFadeIn{from{opacity:0}to{opacity:1}}@keyframes npSlideUp{from{transform:translateY(20px);opacity:0}to{transform:translateY(0);opacity:1}}`}</style>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={AMBER} strokeWidth="2.2"><path d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.3 4.6A1 1 0 0 0 5.6 19H17"/><circle cx="9" cy="21" r="1"/><circle cx="18" cy="21" r="1"/></svg>
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {orderLabelRef.current}
        </span>
        <span style={{ background: AMBER, color: '#000', fontWeight: 900, fontSize: 10, padding: '2px 8px', borderRadius: 999, flexShrink: 0 }}>Abrir</span>
      </button>
      )}
      <div style={{ position: 'fixed', inset: 0, zIndex: 100, background: 'rgba(15,23,42,.6)', backdropFilter: 'blur(6px)', display: open ? 'flex' : 'none', alignItems: 'stretch', justifyContent: 'center' }}
        onClick={isMesa ? onClose : onMinimize}>
      <div onClick={e => e.stopPropagation()}
        style={{ width: '100%', maxWidth: 1200, margin: 16, background: '#f7f7f5', borderRadius: 20, overflow: 'hidden', display: 'flex', flexDirection: 'column', boxShadow: '0 24px 80px rgba(0,0,0,.35)', position: 'relative' }}>
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: isMesa ? '14px 18px' : '12px 18px', background: '#fff', borderBottom: '1px solid #eceae4', flexShrink: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
            {existingOrderId && (
              <button onClick={onClose} style={{ background: '#f4f3ef', border: 'none', cursor: 'pointer', padding: '8px', color: '#4b5563', display: 'flex', borderRadius: 10, flexShrink: 0 }}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="M15 18l-6-6 6-6"/></svg>
              </button>
            )}
            {isMesa && !existingOrderId ? <TableBadge label={tableLabel || ''} /> : isMesa ? null : (
              <div style={{ width: 32, height: 32, borderRadius: 10, background: `${AMBER}18`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={AMBER} strokeWidth="2.2"><path d="M12 5v14M5 12h14"/></svg>
              </div>
            )}
            <div style={{ minWidth: 0 }}>
              {isMesa ? (
                <div style={{ fontFamily: F, fontSize: 19, fontWeight: 800, color: '#111827', letterSpacing: '-.02em' }}>{mesaTitle(tableLabel)}</div>
              ) : (
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, minWidth: 0 }}>
                  <span style={{ fontFamily: F, fontSize: 16, fontWeight: 800, color: '#111827', letterSpacing: '-.02em', whiteSpace: 'nowrap', flexShrink: 0 }}>Nuevo pedido</span>
                  {clientName.trim() && (
                    <span style={{ fontFamily: F, fontSize: 24, fontWeight: 800, color: '#111827', letterSpacing: '-.03em', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>{clientName.trim()}</span>
                  )}
                </div>
              )}
              {isMesa && !mesaSetup.show && (
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '2px 6px', fontFamily: F, fontSize: 12.5, color: '#8a8780', marginTop: 2 }}>
                  {existingOrderId ? <span>Agregar a la cuenta abierta</span> : (
                    <>
                      <span style={{ whiteSpace: 'nowrap' }}>{mesaSetup.covers} {mesaSetup.covers === 1 ? 'persona' : 'personas'}</span>
                      {mesaSetup.garzon && <><span aria-hidden style={{ width: 3, height: 3, borderRadius: 9, background: '#c9c6bf' }} /><span style={{ whiteSpace: 'nowrap' }}>Garzón: {mesaSetup.garzon}</span></>}
                      <span aria-hidden style={{ width: 3, height: 3, borderRadius: 9, background: '#c9c6bf' }} /><span style={{ whiteSpace: 'nowrap' }}>Pedido nuevo</span>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {!isMesa && (
              <button onClick={onMinimize} title="Minimizar" aria-label="Minimizar" style={{ background: '#f3f4f6', border: 'none', cursor: 'pointer', width: 38, height: 38, color: '#4b5563', display: 'grid', placeItems: 'center', borderRadius: 12, flexShrink: 0 }}>
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M5 12h14"/></svg>
              </button>
            )}
            <button onClick={onClose} title="Cerrar" aria-label="Cerrar" style={{ background: '#f1f0ec', border: 'none', cursor: 'pointer', width: 38, height: 38, color: '#4b5563', display: 'grid', placeItems: 'center', borderRadius: 12, flexShrink: 0 }}>
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="M18 6L6 18M6 6l12 12"/></svg>
            </button>
          </div>
        </div>
        {/* Content */}
        {isMesa && mesaSetup.show ? (
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <MesaSetupModal tableLabel={tableLabel || ''} garzones={garzones} me={me} onConfirm={(c, g) => setMesaSetup({ show: false, covers: c, garzon: g })} onClose={onClose} />
          </div>
        ) : (
          <div style={{ flex: 1, overflow: 'hidden', display: 'flex', flexDirection: 'column', minHeight: 0, padding: '12px 14px 8px' }}>
            {!preloaded ? (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 1, gap: 8, color: '#4b5563', fontFamily: F, fontSize: 14 }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ animation: 'spin 1s linear infinite' }}><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>
                <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
                Cargando...
              </div>
            ) : (
              <PosQuickOrder
                restaurantId={restaurantId}
                data={preloaded}
                onDone={onOrderCreated}
                isMesa={isMesa}
                tableLabel={tableLabel || undefined}
                existingOrderId={existingOrderId}
                covers={mesaSetup.covers}
                garzon={mesaSetup.garzon}
                onClientInfo={(name, label) => { clientNameRef.current = name; orderLabelRef.current = label || (isMesa ? mesaTitle(tableLabel) : name || 'Nuevo pedido'); setClientName(name) }}
              />
            )}
          </div>
        )}
      </div>
    </div>
    </>
  )
}
