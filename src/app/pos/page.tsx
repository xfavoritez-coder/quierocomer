'use client'

import AgotarProductos from "@/components/v2/pos/AgotarProductos"
import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react'
import {
  usePosSync,
  useTables,
  useSectors,
  usePosConfigLoaded,
  usePendingSyncCount,
  setRestaurantId,
  setUserId,
  backfillPosConfig,
  purgeMirrorAccounts,
} from '@/lib/pos'
import type { PosTable } from '@/lib/pos'
import { toast } from 'sonner'
import { usePosCash, usePosOpenCajas } from '@/lib/pos/cashApi'
import PosHeader from './components/PosHeader'
import PosMenuDrawer from './components/PosMenuDrawer'
import { usePosNav } from './lib/usePosNav'
import { usePosRestaurant, switchPosBranch } from './lib/usePosRestaurant'
import { supabase } from '@/lib/supabase'
import { canSeePosSection } from './lib/usePosGuard'
import { usePosFeatures } from './lib/usePosFeatures'
import type { PosRestaurant } from './lib/usePosRestaurant'
import { useIsDesktop } from './lib/useIsDesktop'
import OrdersBoard, { OrderDetailPanel, CobroModal, CobroEnModal, DesktopDetailModal } from './components/OrdersBoard'
import PrepAlertWatcher from './components/PrepAlertWatcher'
import DelifastCancelWatcher from './components/DelifastCancelWatcher'
import { LiveMinutes, syncServerClock } from './components/OrderClock'
import PosCartaPanel from './components/panels/PosCartaPanel'
import PosCajaPanel from './components/panels/PosCajaPanel'
import PosConfigPanel from './components/panels/PosConfigPanel'
import PosHistorialPanel from './components/panels/PosHistorialPanel'
import PosReportesPanel from './components/panels/PosReportesPanel'
import PosFloorView from './components/PosFloorView'
import NuevoPedidoModal, { prefetchMenu } from './components/NuevoPedidoModal'
import { prefetchPosOrderConfig } from './components/PosQuickOrder'
import dynamic from 'next/dynamic'
import PosTiemposStrip from './components/PosTiemposStrip'
import { usePosEmbed, urlTablero, type PosVista, type PosSub } from './lib/posEmbed'
import { fetchCompartido } from '@/lib/pos/fetchCompartido'
import { precargarGarzones } from './lib/usePanelGarzones'

// Cocina (KDS) dentro de la app (solo POS embebido): se carga recién cuando se abre.
const KdsPage = dynamic(() => import('@/app/(panel)/panel/repartidores/kds/page'), { ssr: false })

// POS embebido (diseño nuevo): parte de la dirección → página interna del POS, y pestaña ↔ ?vista=.
const SUB_INNER: Record<PosSub, string | null> = { tablero: null, tiempos: null, historial: 'historial', configuracion: 'config', cocina: 'kds', agotar: 'agotar' }
const vistaATab = (v: PosVista | null | undefined): Tab => (v === 'mesas' ? 'mesas' : v === 'pedidos' ? 'delivery' : 'todos')
const tabAVista = (t: Tab): PosVista => (t === 'mesas' ? 'mesas' : t === 'delivery' ? 'pedidos' : 'todos')
// Secciones de Configuración del POS dentro de la app (004: sin Toteat ni Usuarios).
const SECCIONES_APP = ['impresion', 'pedidos', 'sonido', 'mesas']

const TEST_USER_ID = 'pos-garzon'

type Tab = 'mesas' | 'retiro' | 'delivery' | 'todos' // retiro kept for backward compat

const INNER_PAGES: Record<string, { title: string; component: React.ComponentType<any> }> = {
  carta: { title: 'Carta', component: PosCartaPanel },
  historial: { title: 'Historial de pedidos', component: PosHistorialPanel },
  caja: { title: 'Caja', component: PosCajaPanel },
  config: { title: 'Configuración', component: PosConfigPanel },
  reportes: { title: 'Reportes', component: PosReportesPanel },
}
const TABS: { id: Tab; label: string }[] = [
  { id: 'todos', label: 'Todos' },
  { id: 'delivery', label: 'Pedidos' },
  { id: 'mesas', label: 'Mesas' },
]

// ── Modals ────────────────────────────────────────────────────────

// ── Branch Dropdown (custom, no native select) ──
// Sucursal para mostrar junto a la marca: el nombre configurado o, si no hay (marca de un solo local, ej. Horus), la comuna.
function sucDe(r: { branchName?: string | null; commune?: string | null } | null | undefined): string | null {
  return (r?.branchName || r?.commune || '').trim() || null
}

function BranchDropdown({ restaurants, value, onChange, counts = {}, isDesktop = false }: { restaurants: { id: string; name: string; branchName?: string | null; brandSlug?: string | null }[]; value: string; onChange: (id: string) => void; counts?: Record<string, number>; isDesktop?: boolean }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const handler = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [open])

  const current = value === 'todas' ? (isDesktop ? 'Todas las sucursales' : 'Todas') : (restaurants.find(r => r.id === value)?.branchName ?? restaurants.find(r => r.id === value)?.name ?? 'Sucursal')
  const storeIcon = (color: string, size = 12) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
      <path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>
    </svg>
  )

  // Agrupar por marca (brandSlug)
  const brands: { slug: string | null; name: string; items: typeof restaurants }[] = []
  const seen = new Set<string>()
  for (const r of restaurants) {
    const key = r.brandSlug || `__solo_${r.id}`
    if (seen.has(key)) {
      brands.find(b => (b.slug || `__solo_${b.items[0]?.id}`) === key)?.items.push(r)
    } else {
      seen.add(key)
      brands.push({ slug: r.brandSlug ?? null, name: r.name, items: [r] })
    }
  }
  const hasMultipleBrands = brands.length > 1

  const totalCount = Object.values(counts).reduce((s, n) => s + n, 0)
  const currentCount = value === 'todas' ? totalCount : (counts[value] || 0)

  const OptionBtn = ({ id, label, count, indent = false }: { id: string; label: string; count: number; indent?: boolean }) => {
    const active = value === id
    return (
      <button
        key={id}
        onClick={() => { onChange(id); setOpen(false) }}
        style={{
          display: 'flex', alignItems: 'center', gap: 8, width: '100%',
          padding: `8px ${indent ? 14 : 10}px`, borderRadius: 8, border: 'none', cursor: 'pointer',
          background: active ? 'var(--sunk)' : 'transparent',
          fontFamily: 'var(--sans)', fontSize: 13, fontWeight: active ? 800 : 600,
          color: 'var(--ink)', textAlign: 'left', transition: 'background .1s',
        }}
        onMouseEnter={e => { if (!active) e.currentTarget.style.background = 'var(--sunk)' }}
        onMouseLeave={e => { if (!active) e.currentTarget.style.background = 'transparent' }}
      >
        {!indent && storeIcon(active ? 'var(--ink)' : 'var(--ink-3)', 13)}
        <span style={{ flex: 1 }}>{label}</span>
        {!active && count > 0 && (
          <span style={{ fontSize: 10, fontWeight: 800, minWidth: 16, textAlign: 'center', padding: '1px 5px', borderRadius: 999, lineHeight: '14px', background: 'var(--ink-3)', color: '#fff' }}>{count}</span>
        )}
      </button>
    )
  }

  return (
    <div ref={ref} style={{ position: 'relative', flexShrink: 0 }}>
      <button
        onClick={() => setOpen(o => !o)}
        style={{
          display: 'inline-flex', alignItems: 'center', gap: 7,
          padding: '6px 11px', borderRadius: 9,
          border: '1px solid var(--line)', background: 'var(--surface)',
          fontFamily: 'var(--sans)', fontSize: 13, fontWeight: 600,
          color: 'var(--ink-2)', cursor: 'pointer', outline: 'none',
        }}
      >
        {storeIcon('var(--ink-3)', 13)}
        {current}
        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="var(--ink-3)" strokeWidth="2.5"
          style={{ transition: 'transform .15s', transform: open ? 'rotate(180deg)' : 'rotate(0deg)' }}>
          <path d="M6 9l6 6 6-6"/>
        </svg>
      </button>

      {open && (
        <div style={{
          position: 'absolute', top: 'calc(100% + 6px)', left: 0, zIndex: 200,
          background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 12,
          boxShadow: '0 10px 32px rgba(0,0,0,.14)', minWidth: 200, overflow: 'hidden',
          padding: '4px',
        }}>
          {!hasMultipleBrands && <OptionBtn id="todas" label="Todas" count={totalCount} />}
          {brands.map((brand, bi) => (
            <div key={brand.slug || brand.items[0]?.id}>
              {hasMultipleBrands && bi > 0 && <div style={{ height: 1, background: 'var(--line)', margin: '4px 8px' }} />}
              {hasMultipleBrands && (
                <div style={{ padding: '6px 10px 2px', fontFamily: 'var(--sans)', fontSize: 10, fontWeight: 700, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                  {brand.name}
                </div>
              )}
              {hasMultipleBrands && brand.items.length > 1 && (
                <OptionBtn id={`todas:${brand.items[0].id}`} label={`Todas ${brand.name}`} count={brand.items.reduce((s, r) => s + (counts[r.id] || 0), 0)} indent />
              )}
              {brand.items.map(r => (
                <OptionBtn key={r.id} id={r.id} label={r.branchName ?? r.name} count={counts[r.id] || 0} indent={hasMultipleBrands} />
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function PendingModal({ count, onClose }: { count: number; onClose: () => void }) {
  return (
    <div className="pos-modal-overlay" onClick={onClose}>
      <div className="pos-modal" onClick={e => e.stopPropagation()}>
        <div className="pos-modal-title">{count} evento{count !== 1 ? 's' : ''} pendiente{count !== 1 ? 's' : ''}</div>
        <p style={{ fontSize: 14, color: 'var(--ink-2)', lineHeight: 1.6, marginBottom: 20 }}>
          Hay acciones registradas localmente que aún no se han sincronizado con el servidor.
          Se sincronizarán automáticamente cuando haya conexión a internet.
        </p>
        <p style={{ fontSize: 13, color: 'var(--ink-3)' }}>
          Los datos están guardados de forma segura en este dispositivo. No se perderá ningún pedido, pago ni anulación.
        </p>
        <div className="pos-modal-actions">
          <button className="pos-modal-ok" style={{ flex: 1 }} onClick={onClose}>Entendido</button>
        </div>
      </div>
    </div>
  )
}

// ── Main page ─────────────────────────────────────────────────────

export default function PosHomePage() {
  const rawNavigate = usePosNav()
  const isDesktop = useIsDesktop()
  const { restaurantId, restaurant, restaurants, loading: posLoading, posEnabled, isOwner, posSections, userName } = usePosRestaurant()
  // Garzones en memoria desde que se entra al POS: al abrir una mesa aparecen al tiro.
  useEffect(() => { precargarGarzones(restaurantId) }, [restaurantId])
  // POS dentro de la app (diseño nuevo, /panel/punto-de-venta). null = POS de siempre (/pos).
  // Embebido: sin hamburguesa, logo ni selector de sucursal (pasan al menú lateral), sin la
  // cinta roja de caja, con la franja de tiempos y cada parte con su dirección.
  const embed = usePosEmbed()
  const embedded = !!embed

  // Auth guard: redirect to login if session resolved but no restaurant found
  // (embebido, la sesión la cuida el panel).
  useEffect(() => {
    if (!embedded && !posLoading && !restaurantId) {
      window.location.href = '/pos/login'
    }
  }, [posLoading, restaurantId, embedded])

  // ── Multi-branch mode ────────────────────────────────────────────
  // branchMode: restaurantId (single branch) | 'todas' | '' (defaults to current)
  const [branchMode, setBranchMode] = useState<string>(() => {
    if (typeof window === 'undefined') return ''
    return localStorage.getItem('pos:branchMode') || ''
  })
  // La sucursal guardada solo vale si pertenece a ESTA sesión. Si se cambió de
  // dueño (admin → "entrar como owner" de otro local) el localStorage queda
  // apuntando a una marca de OTRO dueño; usarla hacía que config/caja leyeran y
  // escribieran al local equivocado → "No autorizado" (assertOwnership falla por
  // dueño distinto). Si no pertenece, se cae a la sucursal primaria.
  const branchIsValid = branchMode === 'todas' || (!!branchMode && restaurants.some(r => r.id === branchMode))
  // Embebido: la sucursal es siempre la elegida en el menú lateral de la app. Si en el menú se eligió
  // «Todas las sucursales» o «Todas · {marca}», el POS usa su modo 'todas' con esas sucursales
  // (embed.todas). En /pos (sin embed) nada de esto aplica.
  const embedTodas = embed?.todas && embed.todas.length > 1 ? embed.todas : null
  const effectiveBranchMode = embedded ? (embedTodas ? 'todas' : restaurantId) : (branchIsValid ? branchMode : restaurantId)
  // Limpia el localStorage si quedó una sucursal de otra sesión/dueño.
  useEffect(() => {
    if (embedded) return
    if (!restaurants.length) return // esperar a que carguen las sucursales
    if (branchMode && branchMode !== 'todas' && !restaurants.some(r => r.id === branchMode)) {
      localStorage.setItem('pos:branchMode', '')
      setBranchMode('')
    }
  }, [restaurants, branchMode, embedded])
  // brandSiblings: restaurantes de la misma marca que el seleccionado (por brandSlug)
  const brandSiblings = useMemo(() => {
    // Embebido en «Todas»: las sucursales de la vista elegida en el menú (pueden ser de varias marcas).
    if (embedTodas) return restaurants.filter(r => embedTodas.includes(r.id))
    const current = restaurants.find(r => r.id === restaurantId)
    if (!current?.brandSlug) return restaurants.filter(r => r.id === restaurantId)
    return restaurants.filter(r => r.brandSlug === current.brandSlug)
  }, [restaurants, restaurantId, embedTodas])
  // allBranches: only populated when "todas" is active and there are 2+ branches of the same brand
  const allBranches = useMemo(
    () => effectiveBranchMode === 'todas' && brandSiblings.length > 1 ? brandSiblings : undefined,
    [effectiveBranchMode, brandSiblings]
  )

  function handleBranchSelect(id: string) {
    if (id === 'todas') {
      localStorage.setItem('pos:branchMode', 'todas')
      setBranchMode('todas')
    } else if (id.startsWith('todas:')) {
      // "Todas [marca]": cambiar a la primera sucursal de esa marca y activar "todas"
      const targetId = id.slice(6)
      if (targetId !== restaurantId) {
        localStorage.setItem('pos:branchMode', 'todas')
        switchPosBranch(targetId)
      } else {
        localStorage.setItem('pos:branchMode', 'todas')
        setBranchMode('todas')
      }
    } else if (id !== restaurantId) {
      // Different branch → preserve inner page and tab across reload
      if (innerPage) localStorage.setItem('pos:restoreInnerPage', innerPage)
      if (tab !== 'todos') localStorage.setItem('pos:restoreTab', tab)
      localStorage.setItem('pos:branchMode', id)
      switchPosBranch(id)
    } else {
      // Same as current → just exit "todas" mode
      localStorage.setItem('pos:branchMode', id)
      setBranchMode(id)
    }
  }

  const { syncing, ready: syncReady } = usePosSync(restaurantId)
  const { caja: cashSession, step: cajaStep, loading: cashLoading } = usePosCash(restaurantId)
  // Features del POS que el local puede tener apagadas (Mesas / Arqueo de caja / Cobros).
  const posFeat = usePosFeatures(restaurantId)
  const mesasOnly = Array.isArray(posSections) && posSections.includes('mesas') && !posSections.includes('todos') && !posSections.includes('pedidos')
  const visibleTabs = useMemo(() => {
    let tabs = TABS.filter(t => t.id !== 'mesas' || posFeat.tables)
    if (mesasOnly) tabs = tabs.filter(t => t.id === 'mesas')
    return tabs
  }, [posFeat.tables, mesasOnly])
  // Sucursales en vista para la cinta de "caja +24h": la seleccionada, o todas en modo "todas".
  const ribbonBranchIds = useMemo(
    () => effectiveBranchMode === 'todas' ? brandSiblings.map(r => r.id) : [effectiveBranchMode].filter(Boolean),
    [effectiveBranchMode, brandSiblings]
  )
  const { openedAt: openCajaOpenedAt } = usePosOpenCajas(ribbonBranchIds)
  const tables = useTables(restaurantId)
  const sectors = useSectors(restaurantId)
  const configLoaded = usePosConfigLoaded(restaurantId)
  const pendingCount = usePendingSyncCount()

  // ── Mesas server-authoritative: la ocupación sale de los PosOrder dine-in
  // ABIERTOS (impagos), no del sistema Dexie. Al cobrar, la mesa se libera.
  const [posFloorConfig, setPosFloorConfig] = useState<any>(null)
  // ── Nuevo pedido modal (soporta múltiples minimizados) ──
  const [npOrders, setNpOrders] = useState<{ id: number; open: boolean; mesa: { label: string; orderId?: string } | null }[]>([])
  const npCounter = useRef(0)
  // Pre-cargar menú en background al montar
  useEffect(() => { if (restaurantId) { prefetchMenu(restaurantId); prefetchPosOrderConfig(restaurantId) } }, [restaurantId])
  const openNewOrder = useCallback((mesa?: { label: string; orderId?: string }) => {
    // Gate obligatorio de caja: no se puede tomar/comandar NINGÚN pedido del POS
    // (mesa nueva, agregar ítems a una mesa, o venta rápida) sin una caja abierta.
    // Los pedidos de internet (ecommerce/Centro) NO pasan por aquí; entran por el
    // webhook y por eso no dependen de la caja. cashSession===null = caja cerrada
    // confirmada por el servidor; mientras carga (cashLoading) no se bloquea.
    if (posFeat.cash && !cashLoading && cashSession === null) {
      toast.warning('Abre la caja para tomar pedidos')
      if (embed) { embed.go(`${embed.panel}/caja-y-turnos`); return }
      setInnerPage('caja')
      window.history.replaceState(null, '', '/pos/caja')
      return
    }
    const id = ++npCounter.current
    setNpOrders(prev => [...prev, { id, open: true, mesa: mesa || null }])
  }, [cashSession, cashLoading, posFeat.cash, embed])
  // Interceptar navegación a tomar-pedido y mesa para abrir modal
  const navigate = useCallback((path: string) => {
    if (path === '/pos/tomar-pedido') { openNewOrder(); return }
    const mesaMatch = path.match(/^\/pos\/mesa\/([^?]+)(\?order=(.+))?/)
    if (mesaMatch) { openNewOrder({ label: decodeURIComponent(mesaMatch[1]), orderId: mesaMatch[3] || undefined }); return }
    rawNavigate(path)
  }, [rawNavigate, openNewOrder])
  // "Agregar productos" en el detalle de una mesa abierta → abre el tomador NUEVO
  // (modal PosQuickOrder en modo mesa, agrega a la cuenta corriente), no la página vieja.
  useEffect(() => {
    const h = (e: Event) => {
      const d = (e as CustomEvent).detail as { label?: string; orderId?: string } | undefined
      if (d) openNewOrder({ label: d.label || '', orderId: d.orderId })
    }
    window.addEventListener('pos:add-to-mesa', h)
    return () => window.removeEventListener('pos:add-to-mesa', h)
  }, [openNewOrder])
  const closeOrder = useCallback((id: number) => {
    setNpOrders(prev => prev.filter(o => o.id !== id))
  }, [])
  const minimizeOrder = useCallback((id: number) => {
    setNpOrders(prev => prev.map(o => o.id === id ? { ...o, open: false } : o))
  }, [])
  const restoreOrder = useCallback((id: number) => {
    setNpOrders(prev => prev.map(o => o.id === id ? { ...o, open: true } : o))
  }, [])

  const [mesaOrders, setMesaOrders] = useState<any[]>([])
  // Botón "Listo" en las tarjetas de mesa (config del local, Config → Pedidos). Default off.
  const [mesaReadyButton, setMesaReadyButton] = useState(false)
  const [mesaCuenta, setMesaCuenta] = useState<{ order: any; key: string } | null>(null)
  // Mantener el detalle de mesa abierto en sync con los datos frescos (p.ej. tras marcar
  // una cortesía): al refrescar mesaOrders, re-apunta mesaCuenta.order al mismo id.
  // Multi-branch mesa orders (for "todas las sucursales" mode)
  const [allBranchMesas, setAllBranchMesas] = useState<{ branchId: string; branchName: string; orders: any[] }[]>([])
  // (En «todas» la mesa abierta puede ser de otra sucursal: se busca también en allBranchMesas
  // y conserva su _branchId.)
  useEffect(() => {
    setMesaCuenta(prev => {
      if (!prev) return null
      const id = prev.order?.id
      const bid = prev.order?._branchId
      if (bid) {
        const b = allBranchMesas.find(x => x.branchId === bid)
        const o = b?.orders.find((x: any) => x.id === id)
        return o ? { ...prev, order: { ...o, _branchId: bid } } : prev
      }
      return { ...prev, order: mesaOrders.find((o: any) => o.id === id) ?? prev.order }
    })
  }, [mesaOrders, allBranchMesas])
  const fetchMesaOrders = useCallback(async () => {
    if (!restaurantId) return
    try {
      const r = await fetchCompartido(`/api/panel/ecommerce/pos-orders?restaurantId=${restaurantId}&scope=activos`)
      if (!r.ok) return
      // El tiempo de las mesas se cuenta con la hora del servidor (no la del equipo)
      syncServerClock(r.headers.get('date'))
      const d = await r.json()
      const list = Array.isArray(d.orders) ? d.orders : []
      setMesaReadyButton(!!d.mesaReadyButton)
      setMesaOrders(list.filter((o: any) =>
        (o.saleType === 'dine-in' || o.saleType === 'dinein') &&
        o.posStatus !== 'canceled' &&
        (o.paidAmount || 0) < (o.totalAmount || 0),
      ))
    } catch { /* noop */ }
  }, [restaurantId])
  // Mesas de todas las sucursales de la vista (modo «todas»), en paralelo.
  const fetchAllBranchMesas = useCallback(async () => {
    if (brandSiblings.length < 2) return
    const results = await Promise.all(brandSiblings.map(async branch => {
      try {
        const r = await fetchCompartido(`/api/panel/ecommerce/pos-orders?restaurantId=${branch.id}&scope=activos`)
        if (!r.ok) return null
        const d = await r.json()
        const list = Array.isArray(d.orders) ? d.orders : []
        const dineIn = list.filter((o: any) =>
          (o.saleType === 'dine-in' || o.saleType === 'dinein') &&
          o.posStatus !== 'canceled' &&
          (o.paidAmount || 0) < (o.totalAmount || 0),
        )
        return { branchId: branch.id, branchName: (branch as any).branchName || branch.name, orders: dineIn }
      } catch { return null }
    }))
    setAllBranchMesas(results.filter((x): x is { branchId: string; branchName: string; orders: any[] } => !!x))
  }, [brandSiblings])
  const mesaOrderByLabel = useMemo(() => {
    const m = new Map<string, any>()
    for (const o of mesaOrders) {
      const k = String(o.tableLabel || '').trim()
      if (k && !m.has(k)) m.set(k, o)
    }
    return m
  }, [mesaOrders])
  // Cobro + avance de etapa para el panel de mesa (reusa OrderDetailPanel/CobroModal
  // del board → mismo detalle en Mesas y en Todos).
  const [mesaCobro, setMesaCobro] = useState<any>(null)
  // «Corregir cobro» desde el Historial: pedido ya «despagado» listo para rehacer el cobro.
  const [corregirCobro, setCorregirCobro] = useState<any>(null)
  const [mesaStageBusy, setMesaStageBusy] = useState<string | null>(null)
  const refrescarMesas = useCallback(() => {
    fetchMesaOrders()
    if (effectiveBranchMode === 'todas') fetchAllBranchMesas()
  }, [fetchMesaOrders, fetchAllBranchMesas, effectiveBranchMode])
  // Mesa cobrada: se cierra el pedido (delivered) para liberar la mesa y mandarla al
  // historial (+ boleta). Mismo flujo en escritorio (cobro en el modal) y celular.
  const onMesaPagada = useCallback(() => {
    const o = mesaCobro
    // Cerrar el modal AL TIRO: al cobrar, el handler 'pay' ya deja la mesa en 'delivered'
    // (deliverNow para dine-in), así que NO hay que esperar una segunda petición antes de
    // cerrar — ese await extra era lo que hacía sentir el cobro "colgado mucho rato". El
    // 'delivered' igual se manda en segundo plano (sigue siendo necesario para «cerrar sin
    // cobrar», donde 'pay' no corre) y al terminar refresca las mesas con el estado real.
    setMesaCobro(null); setMesaCuenta(null)
    if (o) {
      fetch('/api/panel/ecommerce/pos-orders', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ restaurantId: o._branchId || restaurantId, id: o.id, opsStage: 'delivered' }) })
        .catch(() => { /* la mesa igual se libera al refrescar (ya quedó pagada) */ })
        .finally(() => refrescarMesas())
    } else {
      refrescarMesas()
    }
  }, [mesaCobro, restaurantId, refrescarMesas])
  // Al cerrar la cuenta de la mesa, se descarta el cobro en curso.
  useEffect(() => { if (!mesaCuenta) setMesaCobro(null) }, [mesaCuenta])
  // Subtítulo del cobro de mesa: «Mesa 4 · 3 personas · Garzón: Camila».
  const mesaCobroSub = (o: any): string => {
    const t = String(o?.tableLabel || '')
    const mm = (o?.rawPayload && typeof o.rawPayload === 'object' ? o.rawPayload.mesa : null) as { covers?: number; garzon?: string } | null
    return [t ? (/^\d+$/.test(t) ? `Mesa ${t}` : t) : 'Mesa', mm?.covers ? `${mm.covers} ${mm.covers === 1 ? 'persona' : 'personas'}` : '', mm?.garzon ? `Garzón: ${mm.garzon}` : ''].filter(Boolean).join(' · ')
  }
  const changeMesaStage = useCallback(async (o: any, stage: string) => {
    setMesaStageBusy(o?.id ?? null)
    try {
      await fetch('/api/panel/ecommerce/pos-orders', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ restaurantId: o?._branchId || restaurantId, id: o.id, opsStage: stage }) })
    } catch { /* noop */ }
    setMesaStageBusy(null)
    fetchMesaOrders()
    if (o?._branchId) fetchAllBranchMesas()
  }, [restaurantId, fetchMesaOrders, fetchAllBranchMesas])

  // La caja es server-authoritative (usePosCash): cashSession===null = cerrada
  // confirmada por el servidor; no hace falta el fallback a cash-status.

  // Timer: re-render cada 60s + al volver al tab (browsers congelan timers en bg)
  const [, setTick] = useState(0)
  useEffect(() => {
    const tick = () => setTick(n => n + 1)
    const t = setInterval(tick, 60_000)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [])

  const [logoSpin, setLogoSpin] = useState(false)
  const [floorSector, setFloorSector] = useState<string | null>(null)
  // Auto-seleccionar primer sector si hay sectores
  useEffect(() => {
    if (sectors.length > 0 && !floorSector) setFloorSector(sectors[0].id)
  }, [sectors, floorSector])
  const [tab, setTab] = useState<Tab>(() => {
    if (embed) return vistaATab(embed.vista)
    if (typeof window === 'undefined') return 'todos'
    const t = new URLSearchParams(window.location.search).get('tab')
    if (t === 'mesas' || t === 'delivery' || t === 'todos') return t
    if (t === 'retiro') return 'todos' // backward compat: retiro merged into pedidos
    // Restore tab from branch switch
    const saved = localStorage.getItem('pos:restoreTab')
    if (saved) { localStorage.removeItem('pos:restoreTab'); return (saved === 'mesas' || saved === 'delivery') ? saved : 'todos' }
    return 'todos'
  })
  // Garzón solo mesas: forzar tab
  useEffect(() => { if (mesasOnly && tab !== 'mesas') setTab('mesas') }, [mesasOnly, tab])
  const [sectorFilter, setSectorFilter] = useState<string>('all')
  const [menuOpen, setMenuOpen] = useState(false)
  const [pendingModal, setPendingModal] = useState(false)
  const [innerPage, setInnerPage] = useState<string | null>(() => {
    if (embed) return SUB_INNER[embed.sub]
    if (typeof window === 'undefined') return null
    const saved = localStorage.getItem('pos:restoreInnerPage')
    if (saved) { localStorage.removeItem('pos:restoreInnerPage'); return saved }
    // Read from URL path: /pos/reportes → 'reportes'
    const path = window.location.pathname
    for (const key of Object.keys(INNER_PAGES)) {
      if (path === `/pos/${key}`) return key
    }
    return null
  })

  // Bloqueo por URL: si el usuario no puede ver la inner page activa (reportes,
  // historial, caja, etc.), se cierra el panel y vuelve al /pos (complementa el
  // ocultamiento del menú para que no se entre por URL directa).
  useEffect(() => {
    if (posLoading || !innerPage) return;
    // Agotar productos (solo embebido) usa el permiso «Carta» del POS.
    if (!canSeePosSection(innerPage === 'agotar' ? 'carta' : innerPage, posSections, isOwner)) {
      setInnerPage(null);
      if (embed) { embed.go(embed.base, true); return }
      if (typeof window !== 'undefined') window.history.replaceState(null, '', '/pos');
    }
  }, [innerPage, posSections, isOwner, posLoading, embed]);

  // Embebido: la dirección manda (menú lateral, atrás/adelante del navegador).
  useEffect(() => {
    if (!embed) return
    setInnerPage(SUB_INNER[embed.sub])
    if (embed.sub === 'tablero' || embed.sub === 'tiempos') setTab(vistaATab(embed.vista))
  }, [embed?.sub, embed?.vista]) // eslint-disable-line react-hooks/exhaustive-deps

  const openInnerPage = useCallback((id: string | null) => {
    if (embed) {
      // Cada parte tiene su dirección dentro de la app; Caja, Reportes y Carta son secciones propias.
      const url = id === null ? urlTablero(embed, tabAVista(tab))
        : id === 'historial' ? `${embed.base}/historial`
        : id === 'config' ? `${embed.base}/configuracion`
        : id === 'kds' ? `${embed.base}/cocina`
        : id === 'caja' ? `${embed.panel}/caja-y-turnos`
        : id === 'reportes' ? `${embed.panel}/analytics`
        : id === 'carta' ? `${embed.panel}/menus`
        : embed.base
      embed.go(url)
      return
    }
    setInnerPage(id)
    // Al cerrar una inner page se conserva la pestaña activa en la URL, así un refresh
    // vuelve a la misma pestaña (y NO reabre Config por una URL /pos/config stale).
    const base = tab === 'todos' ? '/pos' : `/pos?tab=${tab}`
    window.history.replaceState(null, '', id ? `/pos/${id}` : base)
  }, [tab, embed])

  // Cambiar de pestaña: limpia la inner page Y la URL (si no, al salir de Config la URL
  // quedaba en /pos/config y el refresh reabría Config).
  const selectTab = useCallback((t: Tab) => {
    setTab(t)
    setInnerPage(null)
    if (embed) { embed.go(urlTablero(embed, tabAVista(t)), embed.sub === 'tablero'); return }
    window.history.replaceState(null, '', t === 'todos' ? '/pos' : `/pos?tab=${t}`)
  }, [embed])

  // Si Mesas queda apagado para el local, no dejar la pestaña 'mesas' activa.
  // Sin Mesas (tablero nativo) se oculta la barra de pestañas y se muestra una sola
  // vista con TODOS los pedidos — incluidos los dine-in que llegan de Toteat, que
  // deben verse aunque no se use el tablero de mesas de QuieroComer.
  useEffect(() => { if (!posFeat.tables && tab !== 'todos') selectTab('todos') }, [posFeat.tables, tab, selectTab])

  const handleReportesStateChange = useCallback((tab: string, from: string, to: string, chart: string, branch: string) => {
    const params = new URLSearchParams({ tab, from, to, chart, branch })
    window.history.replaceState(null, '', `/pos/reportes?${params.toString()}`)
  }, [])

  useState(() => {
    setRestaurantId(restaurantId)
    setUserId(TEST_USER_ID)
    // Migración one-time: sube la config vieja (Dexie/pos_events) al servidor si
    // éste aún está vacío para el local. Idempotente (ver backfillPosConfig).
    backfillPosConfig(restaurantId)
    purgeMirrorAccounts()
  })

  // Embebido: «Pantalla completa» esconde el menú lateral de la app (prototipo `focus`).
  const [foco, setFoco] = useState(false)
  useEffect(() => {
    if (!embedded) return
    window.dispatchEvent(new CustomEvent('qc:menu', { detail: { foco } }))
  }, [foco, embedded])
  useEffect(() => () => { if (embedded) window.dispatchEvent(new CustomEvent('qc:menu', { detail: { foco: false } })) }, [embedded])
  // Desde dónde se abrió un tiempo de la franja, para volver ahí al cerrarlo.
  const tiemposVolverRef = useRef<string | null>(null)

  const [branchCounts, setBranchCounts] = useState<Record<string, number>>({})
  const [branchOrderCounts, setBranchOrderCounts] = useState<Record<string, { delivery: number; retiro: number; mesas: number }>>({})

  // Tab counts for badges — mesas ocupadas = PosOrder dine-in abiertos. En «todas» salen del
  // mismo conteo por sucursal que delivery/retiro (una sola consulta → los números cuadran).
  const ocupadas = effectiveBranchMode === 'todas'
    ? brandSiblings.reduce((s, b) => s + (branchOrderCounts[b.id]?.mesas || 0), 0)
    : mesaOrders.length

  // Fetch per-branch counts + tab counts independently (always all branches)
  useEffect(() => {
    const fetchCounts = () => {
      const ids = restaurants.length > 1 ? restaurants.map(b => b.id) : [restaurantId]
      Promise.all(
        ids.map(id =>
          fetchCompartido(`/api/panel/ecommerce/pos-orders?restaurantId=${id}&scope=activos`)
            .then(r => r.ok ? r.json() : null)
            .then(d => ({ id, orders: Array.isArray(d?.orders) ? d.orders as any[] : [] }))
            .catch(() => ({ id, orders: [] as any[] }))
        )
      ).then(results => {
        const bc: Record<string, number> = {}
        const boc: Record<string, { delivery: number; retiro: number; mesas: number }> = {}
        for (const r of results) {
          bc[r.id] = r.orders.length
          let del = 0, ret = 0, mes = 0
          for (const o of r.orders) {
            const isD = o.isDelivery || o.saleType === 'delivery'
            const isDi = !isD && (o.saleType === 'dine-in' || o.saleType === 'dinein')
            if (isD) del++
            else if (!isDi) ret++
            // Mesa ocupada: igual que fetchMesaOrders (no cancelada y con saldo por pagar).
            else if (o.posStatus !== 'canceled' && (o.paidAmount || 0) < (o.totalAmount || 0)) mes++
          }
          boc[r.id] = { delivery: del, retiro: ret, mesas: mes }
        }
        setBranchCounts(bc)
        setBranchOrderCounts(boc)
      })
    }
    fetchCounts()
    const iv = setInterval(fetchCounts, 15_000)
    // En «todas»: al entrar o cambiar un pedido de cualquier sucursal de la vista, el contador
    // se actualiza al tiro (antes esperaba hasta 15 s y parecía no cuadrar).
    let t: ReturnType<typeof setTimeout> | null = null
    const pronto = () => { if (t) clearTimeout(t); t = setTimeout(fetchCounts, 600) }
    const sb = supabase
    const chs = sb && embedTodas ? embedTodas.map(id => sb
      .channel(`pos-counts-${id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'PosOrder', filter: `restaurantId=eq.${id}` }, pronto)
      .subscribe()) : []
    const onVis = () => { if (document.visibilityState === 'visible') fetchCounts() }
    document.addEventListener('visibilitychange', onVis)
    return () => { clearInterval(iv); if (t) clearTimeout(t); chs.forEach(ch => sb?.removeChannel(ch)); document.removeEventListener('visibilitychange', onVis) }
  }, [restaurants, restaurantId, embedTodas])
  // Pedidos activos + umbral de la alerta de preparación — para el watcher global.
  const [activeOrders, setActiveOrders] = useState<any[]>([])
  const [prepAlertMin, setPrepAlertMin] = useState<number | null>(null)
  const [readyAlertMin, setReadyAlertMin] = useState<number | null>(null)
  const refreshOrdersRef = useRef<() => void>(() => {})

  // Callback que recibe la lista de pedidos activos directamente desde OrdersBoard
  // (que ya tiene polling cada 15s + realtime). Así los counts siempre están en sync
  // con lo que muestra el tablero, sin necesitar una suscripción paralela.
  const handleOrdersUpdate = useCallback((orders: any[]) => {
    setActiveOrders(orders)
  }, [])

  // prepAlertMin / readyAlertMin: se cargan una vez al montar (no cambian frecuentemente)
  useEffect(() => {
    if (!restaurantId) return
    const fetchAlertConfig = async () => {
      try {
        const r = await fetchCompartido(`/api/panel/ecommerce/pos-orders?restaurantId=${restaurantId}&scope=activos`)
        if (!r.ok) return
        const d = await r.json()
        if (typeof d.prepAlertMinutes === 'number') setPrepAlertMin(d.prepAlertMinutes)
        if (typeof d.readyAlertMinutes === 'number') setReadyAlertMin(d.readyAlertMinutes)
      } catch { /* noop */ }
    }
    fetchAlertConfig()
  }, [restaurantId])

  // Load floor plan config (refresca al entrar a Mesas para reflejar lo recién guardado)
  useEffect(() => {
    if (!restaurantId) return
    fetch(`/api/admin/locales/${restaurantId}`, { cache: 'no-store' })
      .then(r => r.ok ? r.json() : null)
      .then(d => setPosFloorConfig(d?.posFloorConfig ?? null))
      .catch(() => {})
    // Refetchea al cambiar de pestaña Y al entrar/salir de una inner page (ej. cerrar el
    // editor de salón) → refleja el toggle "usar distribución" recién guardado sin refrescar.
  }, [restaurantId, tab, innerPage])

  // Ocupación de mesas: refresca SIEMPRE cada 15s (badge visible en todas las tabs).
  useEffect(() => {
    if (!restaurantId) return
    fetchMesaOrders()
    if (effectiveBranchMode === 'todas') fetchAllBranchMesas()
    const iv = setInterval(() => {
      fetchMesaOrders()
      if (effectiveBranchMode === 'todas') fetchAllBranchMesas()
    }, 15_000)
    const onVis = () => { if (document.visibilityState === 'visible') { fetchMesaOrders(); if (effectiveBranchMode === 'todas') fetchAllBranchMesas() } }
    document.addEventListener('visibilitychange', onVis)
    return () => { clearInterval(iv); document.removeEventListener('visibilitychange', onVis) }
  }, [restaurantId, fetchMesaOrders, fetchAllBranchMesas, effectiveBranchMode])

  // refreshOrdersRef se pasa a OrdersBoard que lo apunta a su fetchOrders interno.
  // PrepAlertWatcher y DelifastCancelWatcher lo usan para forzar un re-fetch.

  // Compute order counts based on selected branch
  const orderCounts = useMemo(() => {
    if (effectiveBranchMode === 'todas') {
      // Solo las sucursales de la vista (p. ej. «Todas · Kojo» no suma las de otra marca).
      let del = 0, ret = 0
      for (const b of brandSiblings) { const v = branchOrderCounts[b.id]; if (v) { del += v.delivery; ret += v.retiro } }
      return { delivery: del, retiro: ret }
    }
    return branchOrderCounts[effectiveBranchMode] || { delivery: 0, retiro: 0 }
  }, [branchOrderCounts, effectiveBranchMode, brandSiblings])

  const totalAll = orderCounts.retiro + orderCounts.delivery + ocupadas
  const totalOnline = orderCounts.retiro + orderCounts.delivery
  // Embebido: el contador ámbar de «Punto de venta» en el menú lateral = pedidos activos (pestaña Todos).
  useEffect(() => {
    if (!embedded) return
    window.dispatchEvent(new CustomEvent('qc:pos-badge', { detail: { n: totalAll } }))
  }, [embedded, totalAll])
  const tabCounts: Partial<Record<Tab, number>> = {
    ...(totalAll > 0 ? { todos: totalAll } : {}),
    ...(totalOnline > 0 ? { delivery: totalOnline } : {}),
    ...(ocupadas > 0 ? { mesas: ocupadas } : {}),
  }

  // Handlers
  const handleMesaClick = (table: PosTable) => {
    const key = table.label || String(table.number)
    const order = mesaOrderByLabel.get(key)
    if (!order) {
      // Mesa libre: tomar el primer pedido (modo mesa) → ocupa al enviar. Ruta
      // propia /pos/mesa/<label> (no /pos/tomar-pedido) para no mezclar el caché.
      navigate(`/pos/mesa/${encodeURIComponent(key)}`)
    } else {
      // Mesa ocupada: abre la cuenta (ítems + Agregar ítems + Cobrar).
      setMesaCuenta({ order, key })
    }
  }

  // Render de una tarjeta de mesa. Ocupación = PosOrder dine-in abierto (impago)
  // anclado a esta mesa por tableLabel. Muestra el total acumulado y el tiempo.
  const handleSplitMesa = async (tableId: string) => {
    try {
      await fetch('/api/pos/config', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ restaurantId, action: 'tables.split', tableId }) })
      // Refresh tables
      const { loadPosConfig } = await import('@/lib/pos/configApi')
      await loadPosConfig(restaurantId, { force: true })
    } catch {}
  }
  const handleMergeMesa = async (tableId: string) => {
    try {
      await fetch('/api/pos/config', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ restaurantId, action: 'tables.merge', tableId }) })
      const { loadPosConfig } = await import('@/lib/pos/configApi')
      await loadPosConfig(restaurantId, { force: true })
    } catch {}
  }

  const renderMesaButton = (table: PosTable) => {
    const key = table.label || String(table.number)
    const order = mesaOrderByLabel.get(key)
    const occupied = !!order
    const isSelected = isDesktop && mesaCuenta?.key === key
    const mesaMeta = (order?.rawPayload && typeof order.rawPayload === 'object' && !Array.isArray(order.rawPayload) ? (order.rawPayload as Record<string, any>).mesa : null) as { covers?: number; garzon?: string; billRequestedAt?: string | null } | null
    const covers = mesaMeta?.covers
    const canSplit = !occupied && (table as any).splittable && !(table as any).split_from
    const canMerge = !occupied && !!(table as any).split_from
    // Forma: la que se eligió en el editor de distribución (Ajustes → Mesas); si no hay, la columna shape.
    const floorShape = posFloorConfig?.tables?.[table.id]?.shape as string | undefined
    const round = floorShape ? floorShape === 'round' : table.shape === 'round'
    const total = order ? `$${Math.round(order.totalAmount || 0).toLocaleString('es-CL')}` : ''
    // En la tarjeta basta el número: "Mesa 12" → "12" (el plano ya dice que son mesas).
    const shown = key.replace(/^mesa\s+/i, '') || key
    return (
      <div key={table.id} className="pos-salon-cell">
        <button
          className={`pos-salon-table${round ? ' round' : ''}${occupied ? (mesaMeta?.billRequestedAt ? ' occ bill' : ' occ') : ' free'}${isSelected ? ' sel' : ''}`}
          onClick={(e) => { e.stopPropagation(); handleMesaClick(table) }}
          aria-label={occupied ? `Mesa ${key}, ${total}` : `Mesa ${key}, libre`}
        >
          {!occupied || !order ? (
            <span className="n">{shown}</span>
          ) : (
            // Ocupada, todo centrado: número, debajo personas y debajo tiempo (sin monto)
            <>
              <span className="n">{shown}</span>
              <span className="meta">
                {covers ? (
                  <span className="mi pers">
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="8" r="4"/><path d="M20 20c0-4.418-3.582-8-8-8s-8 3.582-8 8h16z"/></svg>
                    {covers}
                  </span>
                ) : null}
                <span className="mi">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
                  <LiveMinutes since={order.createdAt} />
                </span>
              </span>
            </>
          )}
        </button>
        {canSplit && (
          <button className="pos-salon-mini" onClick={(e) => { e.stopPropagation(); handleSplitMesa(table.id) }}>✂ Dividir</button>
        )}
        {canMerge && (
          <button className="pos-salon-mini merge" onClick={(e) => { e.stopPropagation(); handleMergeMesa(table.id) }}>⊕ Unir</button>
        )}
      </div>
    )
  }

  // Mientras resuelve la sesión, no mostrar nada (el useEffect redirige si no hay sesión)
  if (posLoading || (!posLoading && !restaurantId)) return null

  // Guard de acceso: si el local tiene el POS deshabilitado (posEnabled === false
  // vía sesión de panel) no se muestra. null = desconocido (sin sesión) → se permite.
  if (posEnabled === false) {
    return (
      <div style={{ minHeight: "100dvh", display: "flex", alignItems: "center", justifyContent: "center", padding: 24, background: "var(--bg)" }}>
        <div style={{ maxWidth: 420, textAlign: "center" }}>
          <div style={{ width: 64, height: 64, borderRadius: 18, background: "var(--sunk)", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 18px" }}>
            <span style={{ fontSize: 30 }}>🧾</span>
          </div>
          <h1 style={{ fontFamily: "var(--sans)", fontSize: "1.25rem", fontWeight: 700, color: "var(--ink)", margin: "0 0 10px" }}>
            Punto de venta no disponible
          </h1>
          <p style={{ fontFamily: "var(--sans)", fontSize: "0.9rem", color: "var(--ink-2)", lineHeight: 1.6, margin: 0 }}>
            Este módulo está en beta y aún no está habilitado para tu local. Contáctanos si quieres activarlo.
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="pos-shell">
      {/* Alerta global de reparto cancelado en Delifast. */}
      {restaurantId && (
        <DelifastCancelWatcher restaurantId={restaurantId} orders={activeOrders} onChanged={() => refreshOrdersRef.current()} />
      )}
      {/* ── POS dentro de la app: franja de tiempos + barra con pestañas (sin hamburguesa propia,
          logo ni selector de sucursal; la hamburguesa abre el menú lateral en celular). ── */}
      {embed && (
        <>
          {/* En «Todas» no hay franja: los tiempos son de cada sucursal. */}
          {!mesasOnly && !embedTodas && canSeePosSection('tiempos', posSections, isOwner) && (
            <PosTiemposStrip
              restaurantId={restaurantId}
              sucursal={restaurant?.branchName || restaurant?.name || 'tu local'}
              abierto={embed.tiempo || (embed.sub === 'tiempos' ? 'delivery' : null)}
              onAbrir={(k) => {
                // Como el prototipo: tocar un tiempo abre el cuadro encima de lo que se está viendo (?tiempo=),
                // sin cambiar de página; el menú sigue marcando «Punto de venta». /tiempos queda para el ítem del menú.
                const u = new URL(window.location.href)
                if (k) { u.searchParams.set('tiempo', k); embed.go(u.pathname + u.search, true) }
                else if (embed.sub === 'tiempos') { const v = tiemposVolverRef.current; tiemposVolverRef.current = null; embed.go(v || urlTablero(embed, tabAVista(tab)), true) }
                else { u.searchParams.delete('tiempo'); embed.go(u.pathname + u.search, true) }
              }}
            />
          )}
          <div className="pos-ebar">
            <button className="pos-eham qc-mbtn" onClick={() => window.dispatchEvent(new CustomEvent('qc:menu', { detail: { abrir: true } }))} aria-label="Menú">
              <span className="qc-mn" />
            </button>
            {mesasOnly ? <span className="pos-ettl">Mesas</span> : posFeat.tables ? (
              <div className="pos-tabs-bar" data-tour="pos-pestanas">
                {visibleTabs.map(t => (
                  <button key={t.id} className={`pos-tab${!innerPage && tab === t.id ? ' on' : ''}`} onClick={() => selectTab(t.id)}>
                    {t.label}
                    {tabCounts[t.id] ? <span className="pos-tab-badge">{tabCounts[t.id]}</span> : null}
                  </button>
                ))}
              </div>
            ) : null}
            <div className="pos-eright">
              {pendingCount > 0 && !mesasOnly && (
                <button className="pos-pending-btn" onClick={() => setPendingModal(true)} title={`${pendingCount} eventos sin sincronizar`}>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M12 8v4l3 3"/><circle cx="12" cy="12" r="9"/></svg>
                  {pendingCount}
                </button>
              )}
              <button className="pos-efoco" onClick={() => setFoco(f => !f)} title={foco ? 'Salir de pantalla completa' : 'Pantalla completa'} aria-label={foco ? 'Salir de pantalla completa' : 'Pantalla completa'}>
                {foco
                  ? <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
                  : <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3"/></svg>}
              </button>
            </div>
          </div>
        </>
      )}
      {/* ── Header unificado — siempre visible ── */}
      {!embedded && (
        <div style={{ flexShrink: 0, background: 'var(--surface)', borderBottom: '1px solid var(--line)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '0 14px', height: 54, position: 'relative' }}>
            {/* Hamburger (oculto para garzones solo-mesas) */}
            <button className="pos-hamburger" onClick={() => setMenuOpen(m => !m)} aria-label="Menú" style={{ flexShrink: 0, ...(isDesktop ? {} : { position: 'absolute', left: 14, zIndex: 1 }), ...(mesasOnly ? { display: 'none' } : {}) }}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M3 6h18M3 12h18M3 18h18"/>
              </svg>
            </button>

            {/* Logo + branch: centrado en mobile, después del hamburger en desktop */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, ...(isDesktop ? {} : { margin: '0 auto' }) }}>
              <a href="/pos" onClick={(e) => { e.preventDefault(); selectTab('todos'); setLogoSpin(true); setTimeout(() => setLogoSpin(false), 600) }} style={{ display: 'flex', alignItems: 'center', gap: 8, textDecoration: 'none', flexShrink: 0 }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/logo.png" alt="QuieroComer" style={{ width: 30, height: 30, borderRadius: 8, transition: 'transform .5s cubic-bezier(.34,1.56,.64,1)', transform: logoSpin ? 'rotate(360deg)' : 'rotate(0deg)' }} />
                <span style={{ fontFamily: 'var(--sans)', fontWeight: 800, fontSize: 15, color: 'var(--ink)', letterSpacing: '-0.01em' }}>QuieroComer</span>
              </a>

              {restaurants.length > 1 ? (
                <>
                  <span style={{ width: 1, height: 20, background: 'var(--line)', flexShrink: 0 }} />
                  <BranchDropdown
                    restaurants={restaurants}
                    value={effectiveBranchMode}
                    onChange={handleBranchSelect}
                    counts={branchCounts}
                    isDesktop={isDesktop}
                  />
                </>
              ) : restaurant?.name ? (
                <>
                  <span style={{ width: 1, height: 20, background: 'var(--line)', flexShrink: 0 }} />
                  {/* Nombre del local: sutil y alineado al centro con la marca */}
                  <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', lineHeight: 1.15 }}>
                    <span style={{ fontFamily: 'var(--sans)', fontWeight: 500, fontSize: 13, color: 'var(--ink-3)' }}>{restaurant.name}</span>
                    {restaurant.commune && (
                      <span style={{ fontFamily: 'var(--sans)', fontSize: 11, fontWeight: 500, color: 'var(--ink-3)', opacity: 0.7 }}>{restaurant.commune}</span>
                    )}
                  </div>
                </>
              ) : null}
            </div>

            {/* Desktop: tabs centrados — ocultos si solo mesas o si no usa Mesas. */}
            {isDesktop && posFeat.tables && !mesasOnly && (
              <div className="pos-tabs-bar" style={{ flexShrink: 0, position: 'absolute', left: '50%', transform: 'translateX(-50%)' }}>
                {visibleTabs.map(t => (
                  <button
                    key={t.id}
                    className={`pos-tab${tab === t.id ? ' on' : ''}`}
                    onClick={() => selectTab(t.id)}
                  >
                    {t.label}
                    {tabCounts[t.id] ? <span className="pos-tab-badge">{tabCounts[t.id]}</span> : null}
                  </button>
                ))}
              </div>
            )}

            {/* Pending sync */}
            {pendingCount > 0 && (
              <button className="pos-pending-btn" onClick={() => setPendingModal(true)} title={`${pendingCount} eventos pendientes`}>
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <path d="M12 8v4l3 3"/><circle cx="12" cy="12" r="9"/>
                </svg>
                {pendingCount}
              </button>
            )}
          </div>
        </div>
      )}


      {/* ── Tabs mobile: Todos · Pedidos · Mesas — oculto en inner pages y si no usa Mesas ── */}
      {!embedded && !isDesktop && !innerPage && posFeat.tables && !mesasOnly && (
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          padding: '8px 0', background: 'var(--bg)', borderBottom: '1px solid var(--line)',
          flexShrink: 0,
        }}>
          <div className="pos-tabs-bar">
            {visibleTabs.map(t => (
              <button
                key={t.id}
                className={`pos-tab${tab === t.id ? ' on' : ''}`}
                onClick={() => selectTab(t.id)}
              >
                {t.label}
                {tabCounts[t.id] ? <span className="pos-tab-badge">{tabCounts[t.id]}</span> : null}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ── Caja cerrada — ribbon siempre visible ── */}
      {/* Se muestra solo cuando la caja está CERRADA confirmada: cashSession===null
          (no undefined=cargando) Y la primera sincronización del local terminó
          (syncReady). Así no parpadea en cada sync incremental ni al cambiar de
          sucursal (mientras sincroniza el nuevo local, syncReady=false → no se
          muestra el falso "caja cerrada"). */}
      {posFeat.cash && !isOwner && restaurants.length <= 1 && cashSession === null && syncReady && !cashLoading && (() => {
        // Guía del paso pendiente (flujo obligatorio): 1 abrir turno · 2 abrir
        // caja · 4 cerrar turno. (En 3 la caja está abierta → no se muestra.)
        const msg = cajaStep === 1 ? 'Abre el turno para empezar'
          : cajaStep === 4 ? 'Falta cerrar el turno'
          : 'Falta abrir la caja'
        const cta = cajaStep === 1 ? 'Abrir turno →' : cajaStep === 4 ? 'Cerrar turno →' : 'Abrir caja →'
        return (
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          gap: 12, flexWrap: 'wrap',
          background: 'var(--amber-tint)',
          borderBottom: '1px solid var(--amber-tint)',
          padding: '9px 18px', flexShrink: 0,
        }}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--amber-press)" strokeWidth="2" style={{ flexShrink: 0 }}>
            <rect x="3" y="7" width="18" height="12" rx="2"/><path d="M3 11h18M7 15h3"/>
          </svg>
          <span style={{ color: 'var(--amber-ink,var(--amber-press))', fontWeight: 700, fontSize: 13, fontFamily: 'var(--sans)' }}>{msg}</span>
          <button
            onClick={() => openInnerPage('caja')}
            style={{ border: 'none', background: embedded ? '#FEAC01' : 'var(--amber)', color: '#fff', borderRadius: 8, padding: '6px 14px', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'var(--sans)' }}
          >
            {cta}
          </button>
        </div>
      )})()}

      {/* ── Caja abierta +24h — recordatorio de cierre ──
          Aparece cuando la caja de la(s) sucursal(es) en vista lleva 24 h o más
          abierta (olvido de cierre). Es consciente de multi-sucursal: mira la
          sucursal seleccionada, o TODAS en modo "todas". */}
      {/* Embebido: sin la cinta roja (004 «sin cinta roja de caja abierta»). */}
      {!embedded && posFeat.cash && (() => {
        const now = Date.now()
        const warn = ribbonBranchIds
          .map(id => {
            const oa = openCajaOpenedAt[id]
            if (!oa) return null
            const h = Math.floor((now - new Date(oa).getTime()) / 3600000)
            return h >= 24 ? { id, h } : null
          })
          .filter((w): w is { id: string; h: number } => w !== null)
          .sort((a, b) => b.h - a.h)
        if (!warn.length) return null
        const multi = restaurants.length > 1
        const nameOf = (id: string) => restaurants.find(r => r.id === id)?.branchName ?? restaurants.find(r => r.id === id)?.name ?? ''
        let msg: string
        if (warn.length === 1) {
          msg = multi
            ? `La caja de ${nameOf(warn[0].id)} tiene ${warn[0].h} horas abierta. Debes cerrar caja y turno.`
            : `La caja tiene ${warn[0].h} horas abierta. Debes cerrar caja y turno.`
        } else {
          msg = `${warn.length} cajas llevan más de 24 h abiertas (${warn.map(w => nameOf(w.id)).filter(Boolean).join(', ')}). Debes cerrar caja y turno.`
        }
        // CTA: lleva a cerrar la caja de la primera sucursal en aviso. Si no es la
        // que está en vista, cambia a esa sucursal y restaura la página de caja.
        const target = warn[0].id
        const goClose = () => {
          if (effectiveBranchMode !== 'todas' && effectiveBranchMode === target) {
            openInnerPage('caja')
          } else {
            try { localStorage.setItem('pos:restoreInnerPage', 'caja') } catch { /* noop */ }
            handleBranchSelect(target)
          }
        }
        return (
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          gap: 12, flexWrap: 'wrap',
          background: '#FEF2F2',
          borderBottom: '1px solid #FECACA',
          padding: '9px 18px', flexShrink: 0,
        }}>
          {/* Ícono y texto juntos: en celular el texto se parte en líneas al lado del reloj
              (antes el reloj quedaba solo arriba) y el botón baja debajo. */}
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, minWidth: 0, flex: '0 1 auto' }}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#DC2626" strokeWidth="2" style={{ flexShrink: 0, marginTop: 2 }}>
              <circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>
            </svg>
            <span style={{ color: '#B91C1C', fontWeight: 700, fontSize: 13, lineHeight: 1.4, fontFamily: 'var(--sans)' }}>
              {msg}
            </span>
          </div>
          <button
            onClick={goClose}
            style={{ border: 'none', background: '#DC2626', color: '#fff', borderRadius: 8, padding: '6px 14px', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'var(--sans)' }}
          >
            Cerrar caja →
          </button>
        </div>
      )})()}

      {/* Branch pills moved to top bar above header */}

      {/* ── Inner page (carta, caja, impresora, etc.) ── */}
      {innerPage && INNER_PAGES[innerPage] && (
        <>
          {React.createElement(INNER_PAGES[innerPage].component, {
              // Si hay una sucursal específica seleccionada con los pills, pasarla como restaurantId.
              // Para "todas" se mantiene el primario + allBranches para fetch en paralelo.
              restaurantId: effectiveBranchMode !== 'todas' ? effectiveBranchMode : restaurantId,
              title: INNER_PAGES[innerPage].title,
              onDone: () => openInnerPage(null),
              onBack: () => openInnerPage(null),
              allBranches,
              ...(embed && innerPage === 'config' ? {
                secciones: SECCIONES_APP,
                seccion: embed.seccion,
                onSeccion: (id: string | null) => embed.go(`${embed.base}/configuracion${id ? `?seccion=${id}` : ''}`),
              } : {}),
              ...(innerPage === 'reportes' ? {
                initialTab: new URLSearchParams(window.location.search).get('tab') || undefined,
                initialFrom: new URLSearchParams(window.location.search).get('from') || undefined,
                initialTo: new URLSearchParams(window.location.search).get('to') || undefined,
                initialChart: new URLSearchParams(window.location.search).get('chart') || undefined,
                onStateChange: handleReportesStateChange,
              } : {}),
              // «Corregir cobro» del Historial: deshace el cobro (en PastOrderDetail) y abre aquí
              // la pantalla de cobro para rehacerlo. Solo con la caja abierta y si es la caja del cobro.
              ...(innerPage === 'historial' ? {
                cajaOpen: !posFeat.cash || !!cashSession,
                cajaId: cashSession?.id ?? null,
                chargesEnabled: posFeat.charges,
                paymentFromToteat: posFeat.sendToToteat,
                onCorregirCobro: (o: any) => { openInnerPage(null); setCorregirCobro(o) },
              } : {}),
            })}
        </>
      )}

      {/* ── Agotar productos dentro de la app (solo embebido) ── */}
      {embed && innerPage === 'agotar' && <AgotarProductos restaurantId={restaurantId} />}

      {/* ── Cocina (KDS) dentro de la app (solo embebido) ── */}
      {embed && innerPage === 'kds' && (
        <div className="pos-scroll pos-ekds">
          <KdsPage embedded restaurantId={restaurantId} backHref={urlTablero(embed, tabAVista(tab))} restaurantName={restaurant?.name} restaurantCommune={restaurant?.branchName ?? undefined} />
        </div>
      )}

      {/* ── Main content (solo cuando no hay inner page) ── */}
      {!innerPage && <>

      {/* ── Retiro / Delivery / Todos ── */}
      {(tab === 'delivery' || tab === 'todos') && (
        <OrdersBoard barraNueva={embedded} restaurantId={restaurantId} type={tab} allBranches={allBranches} onOrdersUpdate={handleOrdersUpdate} refreshRef={refreshOrdersRef} onNewOrder={() => openNewOrder()} chargesEnabled={posFeat.charges} cashEnabled={posFeat.cash} paymentFromToteat={posFeat.sendToToteat} restaurantName={restaurant ? (sucDe(restaurant) ? `${restaurant.name} · ${sucDe(restaurant)}` : restaurant.name) : undefined} restaurantLogo={restaurant?.faviconUrl ?? null} multiBrandPos={restaurants.some(r => r.id !== restaurantId && (r as { fulfillmentRestaurantId?: string | null }).fulfillmentRestaurantId === restaurantId)} brandDirectory={restaurants.map(r => ({ id: r.id, name: r.name, branchName: sucDe(r), logoUrl: r.logoUrl, faviconUrl: (r as { faviconUrl?: string | null }).faviconUrl }))} />
      )}

      {/* ── Mesas en modo Todas: vista multi-sucursal ── */}
      {tab === 'mesas' && effectiveBranchMode === 'todas' && (
        <div className="pos-scroll" style={{ flex: 1, minHeight: 0 }}>
          <div className="pos-pad" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {/* KPIs */}
            {(() => {
              const totalOcupadas = allBranchMesas.reduce((s, b) => s + b.orders.length, 0)
              const totalVenta = allBranchMesas.reduce((s, b) => s + b.orders.reduce((ss: number, o: any) => ss + (o.totalAmount || 0), 0), 0)
              const avgTicket = totalOcupadas > 0 ? Math.round(totalVenta / totalOcupadas) : 0
              return (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
                  <div style={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 14, padding: '14px 16px', textAlign: 'center' }}>
                    <div style={{ fontFamily: 'var(--sans)', fontSize: '1.4rem', fontWeight: 900, color: '#8b5cf6' }}>{totalOcupadas}</div>
                    <div style={{ fontFamily: 'var(--sans)', fontSize: '0.68rem', color: 'var(--ink-3)', fontWeight: 600 }}>Mesas ocupadas</div>
                  </div>
                  <div style={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 14, padding: '14px 16px', textAlign: 'center' }}>
                    <div style={{ fontFamily: 'var(--mono)', fontSize: '1.2rem', fontWeight: 900, color: 'var(--ink)' }}>${totalVenta.toLocaleString('es-CL')}</div>
                    <div style={{ fontFamily: 'var(--sans)', fontSize: '0.68rem', color: 'var(--ink-3)', fontWeight: 600 }}>Venta en mesa</div>
                  </div>
                  <div style={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 14, padding: '14px 16px', textAlign: 'center' }}>
                    <div style={{ fontFamily: 'var(--mono)', fontSize: '1.2rem', fontWeight: 900, color: 'var(--ink)' }}>${avgTicket.toLocaleString('es-CL')}</div>
                    <div style={{ fontFamily: 'var(--sans)', fontSize: '0.68rem', color: 'var(--ink-3)', fontWeight: 600 }}>Ticket promedio</div>
                  </div>
                </div>
              )
            })()}

            {/* Por sucursal */}
            {allBranchMesas.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '40px 20px', color: 'var(--ink-3)', fontFamily: 'var(--sans)', fontSize: '0.84rem' }}>
                Cargando mesas...
              </div>
            ) : allBranchMesas.every(b => b.orders.length === 0) ? (
              <div style={{ textAlign: 'center', padding: '40px 20px', color: 'var(--ink-3)', fontFamily: 'var(--sans)', fontSize: '0.84rem' }}>
                No hay mesas ocupadas en ninguna sucursal.
              </div>
            ) : (
              allBranchMesas.map(branch => (
                <div key={branch.branchId} style={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 16, overflow: 'hidden' }}>
                  {/* Branch header */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 16px', borderBottom: branch.orders.length > 0 ? '1px solid var(--line)' : 'none', background: branch.orders.length > 0 ? '#8b5cf608' : 'transparent' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ fontFamily: 'var(--sans)', fontSize: '0.88rem', fontWeight: 800, color: 'var(--ink)' }}>{branch.branchName}</span>
                      <span style={{ fontFamily: 'var(--mono)', fontSize: '0.68rem', fontWeight: 700, padding: '2px 8px', borderRadius: 999, background: branch.orders.length > 0 ? '#8b5cf620' : 'var(--sunk)', color: branch.orders.length > 0 ? '#8b5cf6' : 'var(--ink-3)' }}>
                        {branch.orders.length} {branch.orders.length === 1 ? 'mesa' : 'mesas'}
                      </span>
                    </div>
                    {branch.orders.length > 0 && (
                      <span style={{ fontFamily: 'var(--mono)', fontSize: '0.78rem', fontWeight: 800, color: 'var(--ink)' }}>
                        ${branch.orders.reduce((s: number, o: any) => s + (o.totalAmount || 0), 0).toLocaleString('es-CL')}
                      </span>
                    )}
                  </div>
                  {/* Mesa rows */}
                  {branch.orders.length > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column' }}>
                      {branch.orders.map((o: any, i: number) => {
                        const mins = Math.round((Date.now() - new Date(o.createdAt).getTime()) / 60000)
                        const timeStr = mins < 60 ? `${mins} min` : `${Math.floor(mins / 60)}h ${mins % 60}m`
                        const paid = (o.paidAmount || 0) >= (o.totalAmount || 0) && (o.totalAmount || 0) > 0
                        // Antes de marcar "Listo" = "Ordenando"; después = "Comiendo" / "Esperando cuenta".
                        // Si el garzón marcó «pidió la cuenta» (rawPayload.mesa.billRequestedAt), manda eso, igual que el azul del plano.
                        const mReady = o.opsStage === 'ready' || o.posStatus === 'ready'
                        const pidioCuenta = !!(o.rawPayload && typeof o.rawPayload === 'object' && !Array.isArray(o.rawPayload) && o.rawPayload.mesa?.billRequestedAt)
                        const status = paid ? 'Pagado' : pidioCuenta ? 'Pidió la cuenta' : !mReady ? 'Ordenando' : mins > 60 ? 'Esperando cuenta' : 'Comiendo'
                        const statusColor = paid ? '#22c55e' : pidioCuenta ? '#3b6fe0' : !mReady ? '#f59e0b' : mins > 60 ? '#ef4444' : '#8b5cf6'
                        // Personas y garzón (rawPayload.mesa), como en las tarjetas del tablero. Título «Mesa 6»
                        // aunque la etiqueta sea solo «6»; el nombre del cliente solo si no repite la mesa.
                        const mm = (o.rawPayload && typeof o.rawPayload === 'object' && !Array.isArray(o.rawPayload) ? o.rawPayload.mesa : null) as { covers?: number; garzon?: string } | null
                        const covers = Number(mm?.covers) || 0
                        const garzon = typeof mm?.garzon === 'string' ? mm.garzon : ''
                        const lab = String(o.tableLabel || '').trim()
                        const titulo = !lab ? 'Mesa' : /^\d+$/.test(lab) ? `Mesa ${lab}` : lab
                        const cn = String(o.customerName || '').trim()
                        const cliente = cn && cn.toLowerCase() !== titulo.toLowerCase() && cn.toLowerCase() !== `mesa ${lab}`.toLowerCase() ? cn : ''
                        return (
                          <button type="button" key={o.id} className="pos-mrow" onClick={() => setMesaCuenta({ order: { ...o, _branchId: branch.branchId }, key: `${branch.branchId}|${o.tableLabel || o.id}` })} aria-label={`Ver ${o.tableLabel || 'mesa'} de ${branch.branchName}`} style={{ display: 'flex', width: '100%', textAlign: 'left', alignItems: 'center', gap: 12, padding: '10px 16px', border: 0, borderTop: i > 0 ? '1px solid var(--line)' : 'none', background: mesaCuenta?.order?.id === o.id ? 'var(--amber-tint-2, #FFF8E8)' : 'transparent', cursor: 'pointer', font: 'inherit', color: 'inherit' }}>
                            {/* Mesa icon */}
                            <div style={{ width: 36, height: 36, borderRadius: 10, background: `${statusColor}14`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={statusColor} strokeWidth="2"><rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v10"/><path d="M19 8v10"/><path d="M3 18h18"/></svg>
                            </div>
                            {/* Info */}
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                <span style={{ fontFamily: 'var(--sans)', fontSize: '0.84rem', fontWeight: 800, color: 'var(--ink)' }}>{titulo}</span>
                                {covers > 0 && (
                                  <span title={`${covers} ${covers === 1 ? 'persona' : 'personas'}`} aria-label={`${covers} ${covers === 1 ? 'persona' : 'personas'}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontFamily: 'var(--sans)', fontSize: '0.7rem', fontWeight: 700, color: 'var(--ink-3)' }}>
                                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
                                    {covers}
                                  </span>
                                )}
                                <span style={{ fontFamily: 'var(--mono)', fontSize: '0.65rem', fontWeight: 700, padding: '1px 6px', borderRadius: 999, background: `${statusColor}18`, color: statusColor }}>{status}</span>
                              </div>
                              <div style={{ fontFamily: 'var(--sans)', fontSize: '0.72rem', color: 'var(--ink-3)', marginTop: 1 }}>
                                {[cliente, garzon, timeStr].filter(Boolean).join(' · ')}
                              </div>
                            </div>
                            {/* Amount */}
                            <span style={{ fontFamily: 'var(--mono)', fontSize: '0.88rem', fontWeight: 800, color: 'var(--ink)', flexShrink: 0 }}>
                              ${(o.totalAmount || 0).toLocaleString('es-CL')}
                            </span>
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--ink-3)" strokeWidth="2" strokeLinecap="round" style={{ flexShrink: 0 }}><path d="m9 6 6 6-6 6"/></svg>
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Cuenta de una mesa abierta desde la vista «todas» (desktop): mismo detalle que en el plano. */}
      {tab === 'mesas' && effectiveBranchMode === 'todas' && isDesktop && mesaCuenta && (
        <DesktopDetailModal onClose={() => { setMesaCobro(null); setMesaCuenta(null) }}>
          {mesaCobro && mesaCobro.id === mesaCuenta.order?.id ? (
            <CobroEnModal order={mesaCobro} restaurantId={mesaCobro._branchId || restaurantId} type="todos" delifastEnabled={false} subtitle={mesaCobroSub(mesaCobro)}
              onBack={() => setMesaCobro(null)} onClose={() => { setMesaCobro(null); setMesaCuenta(null) }} onPaid={onMesaPagada} />
          ) : (
          <OrderDetailPanel
            order={mesaCuenta.order}
            restaurantId={mesaCuenta.order?._branchId || restaurantId}
            cajaOpen={!posFeat.cash || !!cashSession} cajaId={cashSession?.id ?? null}
            chargesEnabled={posFeat.charges}
            stageBusy={mesaStageBusy}
            delifastEnabled={false}
            mesaReadyButton={mesaReadyButton}
            blocked={false}
            onStageChange={changeMesaStage}
            onCobro={(o) => setMesaCobro({ ...o, _branchId: mesaCuenta.order?._branchId })}
            onBlock={() => {}}
            onDismissBlock={() => {}}
            onClose={() => setMesaCuenta(null)}
            onPaid={() => { setMesaCuenta(null); refrescarMesas() }}
            onRefresh={refrescarMesas}
            navigate={navigate}
            inlineHistory
          />
          )}
        </DesktopDetailModal>
      )}

      {/* ── Split layout: izquierda (mesas) + derecha (panel) ── */}
      {tab === 'mesas' && effectiveBranchMode !== 'todas' && (
      <div className="pos-split-wrapper" style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>

      {/* ── Lista de mesas (columna izquierda en desktop) ──────────── */}
      <div className="pos-scroll">
        <div className="pos-pad">

            {/* MESAS — Floor plan view (solo si el local activó "usar distribución real") */}
          {tab === 'mesas' && posFloorConfig?.enabled && tables.some(t => t.x > 0 || t.y > 0) && (
            <div style={{ display: 'flex', justifyContent: 'center', width: '100%', maxWidth: 1100, margin: '0 auto' }}>
            <PosFloorView
              tables={tables}
              config={posFloorConfig}
              mesaOrderByLabel={mesaOrderByLabel}
              sectors={sectors}
              onMesaClick={handleMesaClick}
              selectedKey={mesaCuenta?.key}
              activeSector={floorSector}
              onSectorChange={setFloorSector}
              onSplit={handleSplitMesa}
              onMerge={handleMergeMesa}
            />
            </div>
          )}

            {/* MESAS — Grid view (filas corridas; si el toggle de distribución está apagado) */}
          {tab === 'mesas' && !(posFloorConfig?.enabled && tables.some(t => t.x > 0 || t.y > 0)) && (() => {
            const filteredTables = sectorFilter === 'all'
              ? tables
              : sectorFilter === 'none'
                ? tables.filter(t => !t.sector_id)
                : tables.filter(t => t.sector_id === sectorFilter)

            return tables.length > 0 ? (
              <>
                {/* Sector pills — solo cuando hay 2+ sectores */}
                {sectors.length > 1 && (
                  <div className="pos-sector-pills">
                    <button
                      className={`pos-sector-pill${sectorFilter === 'all' ? ' on' : ''}`}
                      onClick={() => setSectorFilter('all')}
                    >
                      Todos <span className="pos-sector-count">{tables.length}</span>
                    </button>
                    {sectors.map(s => {
                      const count = tables.filter(t => t.sector_id === s.id).length
                      return (
                        <button
                          key={s.id}
                          className={`pos-sector-pill${sectorFilter === s.id ? ' on' : ''}`}
                          onClick={() => setSectorFilter(s.id)}
                        >
                          {s.name}
                          {count > 0 && <span className="pos-sector-count">{count}</span>}
                        </button>
                      )
                    })}
                    {tables.some(t => !t.sector_id) && (
                      <button
                        className={`pos-sector-pill${sectorFilter === 'none' ? ' on' : ''}`}
                        onClick={() => setSectorFilter('none')}
                      >
                        Sin sector <span className="pos-sector-count">{tables.filter(t => !t.sector_id).length}</span>
                      </button>
                    )}
                  </div>
                )}
                {sectorFilter === 'all' && sectors.length > 1 ? (
                  <>
                    {sectors.map(s => {
                      const group = tables.filter(t => t.sector_id === s.id)
                      if (group.length === 0) return null
                      return (
                        <div key={s.id} className="pos-sector-group">
                          <div className="pos-sector-head">{s.name}<span className="pos-sector-count">{group.length}</span></div>
                          <div className="pos-salon-grid">{group.map(renderMesaButton)}</div>
                        </div>
                      )
                    })}
                    {(() => {
                      const sinSector = tables.filter(t => !t.sector_id || !sectors.some(s => s.id === t.sector_id))
                      if (sinSector.length === 0) return null
                      return (
                        <div className="pos-sector-group">
                          <div className="pos-sector-head">Sin sector<span className="pos-sector-count">{sinSector.length}</span></div>
                          <div className="pos-salon-grid">{sinSector.map(renderMesaButton)}</div>
                        </div>
                      )
                    })()}
                  </>
                ) : (
                  <div className="pos-salon-grid">
                    {filteredTables.map(renderMesaButton)}
                    {filteredTables.length === 0 && (
                      <p style={{ gridColumn: '1/-1', textAlign: 'center', color: 'var(--ink-3)', fontSize: 13, padding: '20px 0' }}>
                        Sin mesas en este sector
                      </p>
                    )}
                  </div>
                )}
              </>
            ) : !configLoaded ? (
              // Mientras llega la config del servidor: NO mostrar "Sin mesas"
              // (parpadeaba al recargar). Mismo layout para no saltar.
              <div className="pos-empty" style={{ minHeight: 200 }} aria-busy="true">
                <div className="ring">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>
                </div>
                <p style={{ opacity: 0.55 }}>Cargando mesas…</p>
              </div>
            ) : (
              <div className="pos-empty" style={{ minHeight: 200 }}>
                <div className="ring">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>
                </div>
                <p>
                  Sin mesas configuradas.{' '}
                  <button
                    onClick={() => navigate('/pos/config/mesas')}
                    style={{ color: 'var(--amber-ink,var(--amber-press))', fontWeight: 600, background: 'none', border: 0, cursor: 'pointer', fontSize: 'inherit', fontFamily: 'inherit', padding: 0 }}
                  >
                    Configurar mesas
                  </button>
                </p>
              </div>
            )
          })()}

        </div>
      </div>

      {/* ── Detail modal (desktop) — mesa seleccionada ── */}
      {isDesktop && mesaCuenta && (
        <DesktopDetailModal onClose={() => { setMesaCobro(null); setMesaCuenta(null) }}>
          {mesaCobro && mesaCobro.id === mesaCuenta.order?.id ? (
            <CobroEnModal order={mesaCobro} restaurantId={mesaCobro._branchId || restaurantId} type="todos" delifastEnabled={false} subtitle={mesaCobroSub(mesaCobro)}
              onBack={() => setMesaCobro(null)} onClose={() => { setMesaCobro(null); setMesaCuenta(null) }} onPaid={onMesaPagada} />
          ) : (
          <OrderDetailPanel
            order={mesaCuenta.order}
            restaurantId={mesaCuenta.order?._branchId || restaurantId}
            cajaOpen={!posFeat.cash || !!cashSession} cajaId={cashSession?.id ?? null}
            chargesEnabled={posFeat.charges}
            stageBusy={mesaStageBusy}
            delifastEnabled={false}
            mesaReadyButton={mesaReadyButton}
            blocked={false}
            onStageChange={changeMesaStage}
            onCobro={(o) => setMesaCobro(o)}
            onBlock={() => {}}
            onDismissBlock={() => {}}
            onClose={() => setMesaCuenta(null)}
            onPaid={() => { setMesaCuenta(null); refrescarMesas() }}
            onRefresh={refrescarMesas}
            navigate={navigate}
            inlineHistory
          />
          )}
        </DesktopDetailModal>
      )}

      </div>
      )}{/* /pos-split-wrapper */}

      {/* ── Modals ──────────────────────────────────────────── */}
      {pendingModal && <PendingModal count={pendingCount} onClose={() => setPendingModal(false)} />}
      {/* Cuenta de mesa en MOBILE (sin panel lateral): pantalla completa.
          En desktop se muestra docked en pos-split-right (arriba). Mismo
          OrderDetailPanel que Todos. */}
      {!isDesktop && mesaCuenta && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 60, background: 'var(--surface)', display: 'flex', flexDirection: 'column' }}>
          <OrderDetailPanel
            order={mesaCuenta.order}
            restaurantId={mesaCuenta.order?._branchId || restaurantId}
            cajaOpen={!posFeat.cash || !!cashSession} cajaId={cashSession?.id ?? null}
            chargesEnabled={posFeat.charges}
            stageBusy={mesaStageBusy}
            delifastEnabled={false}
            mesaReadyButton={mesaReadyButton}
            blocked={false}
            onStageChange={changeMesaStage}
            onCobro={(o) => setMesaCobro({ ...o, _branchId: mesaCuenta.order?._branchId })}
            onBlock={() => {}}
            onDismissBlock={() => {}}
            onClose={() => setMesaCuenta(null)}
            onPaid={() => { setMesaCuenta(null); refrescarMesas() }}
            onRefresh={refrescarMesas}
            navigate={navigate}
          />
        </div>
      )}
      {/* Cobro de mesa (reusa CobroModal del board) → al cobrar, cierra el pedido
          (delivered) para liberar la mesa y mandarla al historial, + boleta. */}
      {/* En escritorio el cobro va dentro del mismo modal de la mesa (arriba); en celular, encima. */}
      {mesaCobro && !isDesktop && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 70 }}>
          <CobroModal
            order={mesaCobro}
            restaurantId={mesaCobro._branchId || restaurantId}
            type="todos"
            delifastEnabled={false}
            onClose={() => setMesaCobro(null)}
            onPaid={onMesaPagada}
          />
        </div>
      )}

      {/* «Corregir cobro» desde el Historial: reabre la pantalla de cobro sobre el pedido
          ya «despagado» (en escritorio y celular, con overlay propio). Al cobrar o cerrar,
          se vuelve al tablero; el Historial se recarga al reabrirlo. */}
      {corregirCobro && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 75 }}>
          <CobroModal
            order={corregirCobro}
            restaurantId={corregirCobro._branchId || restaurantId}
            type="todos"
            delifastEnabled={false}
            onClose={() => setCorregirCobro(null)}
            onPaid={() => setCorregirCobro(null)}
          />
        </div>
      )}

      </>}{/* /!innerPage */}

      {/* ── Drawer ── */}
      {!embedded && menuOpen && <PosMenuDrawer cashSession={!!cashSession} restaurant={restaurant} onClose={() => setMenuOpen(false)} onNavigate={navigate} onInline={openInnerPage} cashEnabled={posFeat.cash} />}

      {/* ── Modales nuevo pedido (multi-pedido) ── */}
      {(() => {
        const minimizedIds = npOrders.filter(o => !o.open).map(o => o.id)
        return npOrders.map(np => (
          <NuevoPedidoModal
            key={np.id}
            restaurantId={restaurantId}
            open={np.open}
            onClose={() => closeOrder(np.id)}
            onMinimize={() => minimizeOrder(np.id)}
            onRestore={() => restoreOrder(np.id)}
            onOrderCreated={() => { closeOrder(np.id); refreshOrdersRef.current?.(); fetchMesaOrders() }}
            tableLabel={np.mesa?.label}
            existingOrderId={np.mesa?.orderId}
            minimizedIndex={minimizedIds.indexOf(np.id)}
            currentUserName={userName}
          />
        ))
      })()}
    </div>
  )
}

