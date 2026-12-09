'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { StorefrontData, StoreProduct, StoreCategory } from '@/lib/ecommerce/storefront-data'
import type { AccompConfig } from '@/lib/ecommerce/accompaniments'
import { cleanAddr } from '@/lib/ecommerce/addressClean'
import { computeDiscount, type Coupon } from '@/lib/ecommerce/coupons'
import AccompanimentsSection from '@/components/ecommerce/AccompanimentsSection'
import { usePosFeatures } from '../lib/usePosFeatures'
import { juntarOpciones } from '@/lib/modificadores/texto'

// Cache de la config del POS (carta compartida + venta rápida) para que el modal la
// precargue y el selector de carta esté presente desde el primer render (sin salto).
type PosOrderCfg = { sellsMenuFromRestaurantId: string | null; crossMenuAttributeToOwner: boolean; quickSaleAskName: boolean; scheduledOrdersEnabled: boolean }
const posOrderCfgCache = new Map<string, PosOrderCfg>()
export function prefetchPosOrderConfig(restaurantId: string) {
  if (!restaurantId || posOrderCfgCache.has(restaurantId)) return
  fetch(`/api/panel/ecommerce/pos-orders/settings?restaurantId=${restaurantId}`, { cache: 'no-store' })
    .then(r => (r.ok ? r.json() : null))
    .then(d => {
      if (!d?.config) return
      posOrderCfgCache.set(restaurantId, {
        sellsMenuFromRestaurantId: typeof d.config.sellsMenuFromRestaurantId === 'string' ? d.config.sellsMenuFromRestaurantId : null,
        crossMenuAttributeToOwner: !!d.config.crossMenuAttributeToOwner,
        quickSaleAskName: !!d.config.quickSaleAskName,
        scheduledOrdersEnabled: d.config.scheduledOrdersEnabled !== false,
      })
    })
    .catch(() => {})
}

// ── Types ──────────────────────────────────────────────────
interface CartItem {
  key: string
  product_id: string
  name: string
  unit_price: number
  base_price: number
  quantity: number
  toteat_code: string | null
  options: CartOption[]
  comment: string
  courtesy: boolean
  addedAt: string
  // Cuentas por cliente (mesa): nº de comensal al que se comanda (1..N; null = compartido).
  seat?: number | null
  // Carta de origen del ítem: id del local dueño de la carta (null = carta de este local).
  menuRestaurantId?: string | null
  // Nombre + favicon de la marca de origen (para el pill, sin depender de permisos).
  menuBrandName?: string | null
  menuBrandLogo?: string | null
}
interface CartOption { group_id: string; group_name: string; value_id: string; value: string; price_delta: number; toteat_modifier_code?: string | null }

type SaleType = 'QUICK' | 'DELIVERY' | 'PICKUP'
type View = 'order' | 'products'
type PayMethod = 'efectivo' | 'debito' | 'credito' | 'transferencia'

const AMBER = '#f59e0b'
const F = "var(--sans, 'Inter', system-ui, sans-serif)"
const MONO = "var(--mono, 'JetBrains Mono', monospace)"

let _uid = 0
function uid() { return `qi_${Date.now()}_${++_uid}` }

// Cuentas por cliente (mesa): etiqueta legible de un comensal (nombre custom o "Cliente N").
function guestLabel(seat: number | null | undefined, names: Record<string, string>): string {
  if (!seat || seat <= 0) return 'Compartido'
  return names?.[String(seat)]?.trim() || `Cliente ${seat}`
}
function clp(n: number) { return '$' + Math.round(n).toLocaleString('es-CL') }
// Fecha de hoy en Chile como "YYYY-MM-DD" (para el selector de fecha programada).
function ymdChile(d: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
}
function addDaysYmd(ymd: string, n: number): string {
  const d = new Date(`${ymd}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10)
}
// "YYYY-MM-DD" → "lun 7 dic" (etiqueta corta en Chile).
function ymdLabel(ymd: string): string {
  const d = new Date(`${ymd}T12:00:00Z`)
  const dow = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'][d.getUTCDay()]
  const mon = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'][d.getUTCMonth()]
  return `${dow} ${d.getUTCDate()} ${mon}`
}
// Una dirección guardada viene como "<calle> · Dpto/casa: <ref>". Se separa para
// que el campo Dirección tenga SOLO la calle (geocodable) y el Depto su referencia;
// si no, el " · Dpto/casa: …" hace que Google la marque como imprecisa.
function splitSavedAddr(a: string): { street: string; ref: string } {
  return cleanAddr(a)
}

// ── Props ──────────────────────────────────────────────────
interface Props {
  restaurantId: string
  data: StorefrontData
  onDone: () => void
  // Mesa mode
  isMesa?: boolean
  tableLabel?: string
  existingOrderId?: string | null
  covers?: number
  garzon?: string
  onClientInfo?: (name: string, label: string) => void
}

// ── Main Component ──────────────────────────────────────────
export default function PosQuickOrder({ restaurantId, data, onDone, isMesa, tableLabel, existingOrderId, covers: initCovers, garzon: initGarzon, onClientInfo }: Props) {
  const perClient = usePosFeatures(restaurantId).perClient // Cuentas por cliente (default OFF, se activa por local)
  const [view, setView] = useState<View>(existingOrderId ? 'products' : 'order')
  const [saleType, setSaleType] = useState<SaleType>('QUICK')
  const [cart, setCart] = useState<CartItem[]>([])
  // Cuentas por cliente (mesa): comensales (editable: pueden llegar más invitados),
  // cliente activo al que se comanda (0 = Compartido) y nombres opcionales por cliente.
  const [coversLocal, setCoversLocal] = useState<number>(Math.max(0, Math.round(Number(initCovers) || 0)))
  const [activeSeat, setActiveSeat] = useState<number>(0) // 0 = Compartido (preseleccionado al abrir)
  const [guestNames, setGuestNames] = useState<Record<string, string>>({})
  const [renameSeat, setRenameSeat] = useState<number | null>(null)
  // Mesa existente: sembrar comensales + nombres por cliente (para los chips correctos).
  useEffect(() => {
    if (!isMesa || !existingOrderId || !restaurantId) return
    let alive = true
    fetch(`/api/panel/ecommerce/pos-orders?restaurantId=${restaurantId}&id=${existingOrderId}`)
      .then(r => (r.ok ? r.json() : null))
      .then(d => { if (!alive || !d) return; if (d.covers) setCoversLocal(Number(d.covers) || 0); if (d.guestNames && typeof d.guestNames === 'object') setGuestNames(d.guestNames as Record<string, string>) })
      .catch(() => {})
    return () => { alive = false }
  }, [isMesa, existingOrderId, restaurantId])
  const [customerName, setCustomerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  // Venta rápida: pedir (opcional) el nombre del cliente si el local lo activó en
  // Configuración → Pedidos (centroPedidosConfig.quickSaleAskName).
  const cfg0 = posOrderCfgCache.get(restaurantId)
  const [quickAskName, setQuickAskName] = useState(cfg0?.quickSaleAskName ?? false)
  // Carta compartida: este local también vende la carta de otro local del dueño.
  const [sharedMenuRestId, setSharedMenuRestId] = useState<string | null>(cfg0?.sellsMenuFromRestaurantId ?? null)
  const [sharedMenuName, setSharedMenuName] = useState<string>('')
  const [crossAttributeToOwner, setCrossAttributeToOwner] = useState(cfg0?.crossMenuAttributeToOwner ?? false)
  // ¿El local permite programar pedidos tomados en el POS? (default true).
  const [scheduleAllowed, setScheduleAllowed] = useState(cfg0?.scheduledOrdersEnabled ?? true)
  const [sharedData, setSharedData] = useState<StorefrontData | null>(null)
  const [menuSource, setMenuSource] = useState<'self' | 'shared'>('self')
  // Agotar/reponer en la carta del POS muta el menú cacheado en sitio; este contador
  // fuerza el re-render para reflejarlo al instante (sin recargar la página).
  const [, bumpSoldOut] = useState(0)
  useEffect(() => {
    const onSoldOut = () => bumpSoldOut(n => n + 1)
    window.addEventListener('pos:menu-soldout', onSoldOut)
    return () => window.removeEventListener('pos:menu-soldout', onSoldOut)
  }, [])
  useEffect(() => {
    let alive = true
    fetch(`/api/panel/ecommerce/pos-orders/settings?restaurantId=${restaurantId}`, { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null))
      .then(d => {
        if (!alive || !d?.config) return
        setQuickAskName(!!d.config.quickSaleAskName)
        setCrossAttributeToOwner(!!d.config.crossMenuAttributeToOwner)
        setScheduleAllowed(d.config.scheduledOrdersEnabled !== false)
        const other = typeof d.config.sellsMenuFromRestaurantId === 'string' ? d.config.sellsMenuFromRestaurantId : null
        setSharedMenuRestId(other)
      })
      .catch(() => {})
    return () => { alive = false }
  }, [restaurantId])
  // Carga la carta compartida (categorías + productos) del otro local.
  useEffect(() => {
    if (!sharedMenuRestId) { setSharedData(null); return }
    let alive = true
    fetch(`/api/panel/ecommerce/menu?restaurantId=${sharedMenuRestId}&forRestaurantId=${restaurantId}&forPos=1`, { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null))
      .then((d: StorefrontData | null) => { if (alive && d) { setSharedData(d); setSharedMenuName((d.tenant as { name?: string }).name || 'Otra carta') } })
      .catch(() => {})
    return () => { alive = false }
  }, [sharedMenuRestId])
  // Carta activa (propia o compartida) para el buscador/categorías.
  const activeData = (menuSource === 'shared' && sharedData) ? sharedData : data
  const { categories, products } = activeData
  const itemMenuRestId = menuSource === 'shared' ? sharedMenuRestId : null
  // Marca de origen (nombre + favicon) para etiquetar los ítems de la carta compartida.
  const sharedTenant = sharedData?.tenant as { name?: string; branchName?: string | null; faviconUrl?: string | null } | undefined
  const sharedBrandLabel = sharedTenant ? (sharedTenant.name || sharedMenuName) : sharedMenuName
  const sharedBrandLogo = sharedTenant?.faviconUrl ?? null
  const [address, setAddress] = useState('')
  const [addressRef, setAddressRef] = useState('')
  // Autocompletado de dirección (Google vía /api/geo/search, con fallback OSM).
  const [addrSug, setAddrSug] = useState<{ place_id: string; label: string }[]>([])
  const [addrSugOpen, setAddrSugOpen] = useState(false)
  const addrSugTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const skipAddrSug = useRef(false)
  // Búsqueda de cliente por teléfono (autollenar nombre + direcciones conocidas).
  const [custAddrs, setCustAddrs] = useState<string[]>([])
  const [custFound, setCustFound] = useState(false)
  const custTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const nameAutofilled = useRef(false)
  const [payMethod, setPayMethod] = useState<PayMethod>('efectivo')
  // Efectivo: con cuánto paga el cliente (para el vuelto) o "efectivo justo".
  const [cashPaysWith, setCashPaysWith] = useState('')
  const [cashExact, setCashExact] = useState(false)
  const [deliveryFee, setDeliveryFee] = useState(0)
  const [deliveryMsg, setDeliveryMsg] = useState('')
  const [deliveryLoading, setDeliveryLoading] = useState(false)
  const [deliveryOk, setDeliveryOk] = useState(false) // quote válido (zona con cobertura); bloquea tomar delivery sin cotizar
  const [manualFee, setManualFee] = useState('') // cobro de envío MANUAL cuando el quote no da cobertura (sin Google Maps / imprecisa / fuera de zona)
  const [sending, setSending] = useState(false)
  const [search, setSearch] = useState('')
  const [activeCat, setActiveCat] = useState<string | null>(null)
  const [discountType, setDiscountType] = useState<'%' | '$'>('%')
  const [discountInput, setDiscountInput] = useState('')
  // Cupón (manuales del ecommerce o de recuperación VUELVE-*). Al aplicarlo, su
  // descuento reemplaza al manual y el código viaja al servidor para canjearse.
  // Guardamos los parámetros del cupón (couponMeta) para recalcular el descuento
  // en vivo si cambia el carrito; el servidor igual lo recalcula al tomar el pedido.
  type CouponMeta = Pick<Coupon, 'type' | 'discountType' | 'discountValue' | 'maxDiscountAmount' | 'discountIncludesDelivery'>
  const [couponInput, setCouponInput] = useState('')
  const [couponCode, setCouponCode] = useState('')
  const [couponMeta, setCouponMeta] = useState<CouponMeta | null>(null)
  const [couponLabel, setCouponLabel] = useState<string | null>(null)
  const [couponErr, setCouponErr] = useState<string | null>(null)
  const [couponBusy, setCouponBusy] = useState(false)
  // Pedido programado: el cliente dice a qué hora lo quiere. Se guarda y el cron lo libera
  // (POS + cocina) en "hora objetivo − tiempo del local", igual que el ecommerce.
  type SlotDay = { ymd: string; label: string; slots: { iso: string; label: string }[] }
  const [scheduleOn, setScheduleOn] = useState(false)
  const [slotDays, setSlotDays] = useState<SlotDay[]>([])
  const [slotsLoading, setSlotsLoading] = useState(false)
  const [scheduleDay, setScheduleDay] = useState('')   // ymd elegido
  const [scheduleIso, setScheduleIso] = useState('')   // slot iso elegido
  const [slotEstimate, setSlotEstimate] = useState(0)  // minutos de preparación aplicados a las franjas
  const [slotMaxDays, setSlotMaxDays] = useState(0)    // días hacia adelante permitidos (0 = solo hoy)
  const [modProduct, setModProduct] = useState<StoreProduct | null>(null)
  const [editComment, setEditComment] = useState<string | null>(null)
  const [accomNote, setAccomNote] = useState('')
  const catScrollRef = useRef<HTMLDivElement>(null)

  // Mobile detection (must be before render)
  const [isMobile, setIsMobile] = useState(false)
  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth < 768)
    check()
    window.addEventListener('resize', check)
    return () => window.removeEventListener('resize', check)
  }, [])

  // Auto-calculate delivery fee
  const deliveryTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => {
    if (saleType !== 'DELIVERY' || address.trim().length < 6) {
      setDeliveryFee(0); setDeliveryMsg(''); setDeliveryLoading(false); setDeliveryOk(false); return
    }
    setDeliveryLoading(true); setDeliveryMsg('Calculando envio...'); setDeliveryOk(false)
    clearTimeout(deliveryTimer.current)
    deliveryTimer.current = setTimeout(async () => {
      try {
        const res = await fetch('/api/panel/ecommerce/delivery-quote', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ restaurantId, address: address.trim() }),
        })
        const q = await res.json()
        if (q.available) { setDeliveryFee(q.fee); setDeliveryMsg(`${clp(q.fee)} delivery · ${q.formatted || ''}`); setDeliveryOk(true) }
        else { setDeliveryFee(0); setDeliveryMsg(q.reason || 'Zona no disponible'); setDeliveryOk(false) }
      } catch { setDeliveryFee(0); setDeliveryMsg('Error al calcular'); setDeliveryOk(false) }
      setDeliveryLoading(false)
    }, 800)
    return () => clearTimeout(deliveryTimer.current)
  }, [address, saleType, restaurantId])

  // Sugerencias de dirección mientras se escribe (solo delivery).
  useEffect(() => {
    if (saleType !== 'DELIVERY') { setAddrSug([]); setAddrSugOpen(false); return }
    if (skipAddrSug.current) { skipAddrSug.current = false; return }
    const q = address.trim()
    clearTimeout(addrSugTimer.current)
    if (q.length < 3) { setAddrSug([]); setAddrSugOpen(false); return }
    addrSugTimer.current = setTimeout(async () => {
      try {
        const res = await fetch(`/api/geo/search?q=${encodeURIComponent(q)}`)
        const d = await res.json()
        const list = Array.isArray(d)
          ? d.map((s: { place_id?: string | number; display_name?: string; description?: string }) => ({ place_id: String(s.place_id ?? ''), label: String(s.display_name ?? s.description ?? '') })).filter((s) => s.label)
          : []
        setAddrSug(list)
        setAddrSugOpen(list.length > 0)
      } catch { setAddrSug([]); setAddrSugOpen(false) }
    }, 300)
    return () => clearTimeout(addrSugTimer.current)
  }, [address, saleType])

  const selectAddr = (label: string) => {
    skipAddrSug.current = true
    setAddress(label)
    setAddrSug([]); setAddrSugOpen(false)
  }

  // Búsqueda de cliente al escribir el teléfono: trae nombre + direcciones previas.
  useEffect(() => {
    if (isMesa || saleType === 'QUICK') { setCustAddrs([]); setCustFound(false); return }
    const digits = customerPhone.replace(/\D/g, '')
    clearTimeout(custTimer.current)
    if (digits.length < 8) { setCustAddrs([]); setCustFound(false); return }
    custTimer.current = setTimeout(async () => {
      try {
        const res = await fetch(`/api/panel/ecommerce/pos-orders/customer?restaurantId=${restaurantId}&phone=${encodeURIComponent(customerPhone)}&lite=1`, { cache: 'no-store' })
        const d = await res.json()
        if (!d?.found) { setCustFound(false); setCustAddrs([]); return }
        setCustFound(true)
        setCustAddrs(Array.isArray(d.addresses) ? d.addresses : [])
        if (d.name && (!customerName.trim() || nameAutofilled.current)) {
          nameAutofilled.current = true
          setCustomerName(d.name)
        }
        if (saleType === 'DELIVERY' && !address.trim() && Array.isArray(d.addresses) && d.addresses.length) {
          const { street, ref } = splitSavedAddr(d.addresses[0])
          skipAddrSug.current = true
          setAddress(street)
          if (ref && !addressRef.trim()) setAddressRef(ref)
        }
      } catch { /* noop */ }
    }, 450)
    return () => clearTimeout(custTimer.current)
  }, [customerPhone, saleType, isMesa, restaurantId]) // eslint-disable-line react-hooks/exhaustive-deps

  // Report client info to parent for minimized pill label
  useEffect(() => {
    if (!onClientInfo) return
    const label = isMesa ? `Mesa ${tableLabel}` : customerName.trim() || (saleType === 'QUICK' ? 'Venta rapida' : 'Nuevo pedido')
    onClientInfo(customerName, label)
  }, [customerName, saleType, isMesa, tableLabel, onClientInfo])

  const cartCount = cart.reduce((s, i) => s + i.quantity, 0)
  const subtotal = cart.reduce((s, i) => s + (i.courtesy ? 0 : i.unit_price * i.quantity), 0)
  const manualDiscount = discountInput ? (discountType === '%' ? Math.round(subtotal * Math.min(100, Number(discountInput) || 0) / 100) : Math.min(subtotal, Number(discountInput) || 0)) : 0
  // Envío: el cotizado automáticamente si hay cobertura; si no, el que ingresa el cajero.
  const manualFeeNum = Math.max(0, parseInt(manualFee.replace(/\D/g, ''), 10) || 0)
  const fee = saleType === 'DELIVERY' ? (deliveryOk ? deliveryFee : manualFeeNum) : 0
  // El descuento del cupón se recalcula en vivo contra el subtotal/envío actuales.
  const couponDiscount = couponMeta ? computeDiscount(couponMeta, subtotal, fee) : 0
  // Si hay un cupón aplicado, su descuento reemplaza al manual.
  const discount = couponCode ? couponDiscount : manualDiscount
  const total = Math.max(0, subtotal + fee - discount)

  // Puede verse el campo de cupón: delivery/retiro (no mesa, no venta rápida anónima).
  const canUseCoupon = !isMesa && saleType !== 'QUICK'
  // Se puede programar: delivery/retiro (no mesa ni venta rápida) y el local lo permite.
  const canSchedule = !isMesa && saleType !== 'QUICK' && scheduleAllowed
  // Dueño del cupón para la carta compartida: si este local vende la carta de otra marca
  // con atribución al dueño, el cupón (p. ej. un VUELVE-* de esa marca) se valida contra
  // ese dueño además de contra este local.
  const couponSharedOwner = (crossAttributeToOwner && sharedMenuRestId && sharedMenuRestId !== restaurantId) ? sharedMenuRestId : null
  const applyCoupon = async () => {
    const code = couponInput.trim().toUpperCase()
    if (!code || couponBusy) return
    setCouponBusy(true); setCouponErr(null)
    // Candidatos: primero este local; luego el dueño de la carta compartida (si aplica).
    const candidates = [restaurantId, ...(couponSharedOwner ? [couponSharedOwner] : [])]
    let lastErr: string | null = null
    try {
      for (const rid of candidates) {
        const res = await fetch('/api/ecommerce/coupons/validate', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            restaurantId: rid, code, subtotal, deliveryFee: fee,
            orderType: saleType === 'DELIVERY' ? 'DELIVERY' : 'PICKUP',
            phone: customerPhone.trim() || undefined,
          }),
        })
        const d = await res.json()
        if (d?.valid) {
          const c = d.coupon || {}
          if (c.type === 'product') { setCouponErr('Este cupón entrega un producto gratis; agrégalo como cortesía.'); setCouponBusy(false); return }
          setCouponCode(code)
          setCouponMeta({
            type: c.type === 'product' ? 'product' : 'discount',
            discountType: c.discountType === 'fixed' ? 'fixed' : 'percent',
            discountValue: Number(c.discountValue) || 0,
            maxDiscountAmount: c.maxDiscountAmount != null ? Number(c.maxDiscountAmount) : null,
            discountIncludesDelivery: !!c.discountIncludesDelivery,
          })
          setCouponLabel(c.label || null)
          setDiscountInput('') // el cupón reemplaza el descuento manual
          setCouponInput('')
          setCouponBusy(false)
          return
        }
        lastErr = d?.error || 'Cupón no válido'
      }
      setCouponErr(lastErr || 'Cupón no válido')
    } catch { setCouponErr('Error al validar el cupón') }
    setCouponBusy(false)
  }
  const removeCoupon = () => { setCouponCode(''); setCouponMeta(null); setCouponLabel(null); setCouponErr(null) }
  // Si el tipo pasa a uno sin cupón (venta rápida / mesa), se descarta el cupón.
  useEffect(() => { if (!canUseCoupon && (couponCode || couponMeta)) removeCoupon() }, [canUseCoupon]) // eslint-disable-line react-hooks/exhaustive-deps

  // Si el tipo deja de permitir programar, se apaga la programación.
  useEffect(() => { if (!canSchedule && scheduleOn) { setScheduleOn(false); setScheduleIso(''); setScheduleDay('') } }, [canSchedule]) // eslint-disable-line react-hooks/exhaustive-deps
  // Carga las franjas disponibles (modo staff) cuando se activa programar; el tipo de
  // entrega cambia el tiempo estimado, así que se recarga al cambiarlo.
  useEffect(() => {
    if (!scheduleOn || !canSchedule) return
    setSlotsLoading(true)
    const type = saleType === 'DELIVERY' ? 'DELIVERY' : 'PICKUP'
    fetch(`/api/ecommerce/schedule-slots?restaurantId=${restaurantId}&type=${type}&staff=1`, { cache: 'no-store' })
      .then(r => r.json())
      .then((d) => {
        const days: SlotDay[] = Array.isArray(d?.days) ? d.days : []
        setSlotDays(days)
        setSlotEstimate(typeof d?.estimatedMinutes === 'number' ? d.estimatedMinutes : 0)
        setSlotMaxDays(typeof d?.maxDaysAhead === 'number' ? d.maxDaysAhead : 0)
        // Mantener la selección si sigue válida; si no, elegir el primer día con slots.
        setScheduleDay(prev => (prev && days.some(x => x.ymd === prev)) ? prev : (days[0]?.ymd || ''))
        setScheduleIso(prev => {
          const dayList = days.find(x => x.ymd === (days.some(y => y.ymd === scheduleDay) ? scheduleDay : days[0]?.ymd))
          return (prev && dayList?.slots.some(s => s.iso === prev)) ? prev : ''
        })
      })
      .catch(() => setSlotDays([]))
      .finally(() => setSlotsLoading(false))
  }, [scheduleOn, saleType, canSchedule, restaurantId]) // eslint-disable-line react-hooks/exhaustive-deps

  // Product quantity map for badges
  const qtyMap = useMemo(() => {
    const m = new Map<string, number>()
    for (const i of cart) m.set(i.product_id, (m.get(i.product_id) || 0) + i.quantity)
    return m
  }, [cart])

  // ── Cart actions ──────────────────────────────────────────
  const addToCart = useCallback((p: StoreProduct, qty = 1, options: CartOption[] = []) => {
    const optDelta = options.reduce((s, o) => s + o.price_delta, 0)
    // Cuentas por cliente: el ítem se comanda al cliente activo (en mesa). Se fusiona
    // solo con una línea del MISMO cliente.
    const mySeat = isMesa && activeSeat > 0 ? activeSeat : null
    const existing = cart.find(i => i.product_id === p.id && i.options.length === 0 && options.length === 0 && (i.menuRestaurantId ?? null) === (itemMenuRestId ?? null) && (i.seat ?? null) === mySeat)
    if (existing) {
      setCart(prev => prev.map(i => i.key === existing.key ? { ...i, quantity: i.quantity + qty } : i))
    } else {
      setCart(prev => [...prev, {
        key: uid(), product_id: p.id, name: p.name,
        base_price: p.price, unit_price: p.price + optDelta,
        quantity: qty, toteat_code: p.toteat_code,
        options, comment: '', courtesy: false, addedAt: new Date().toISOString(),
        seat: mySeat,
        menuRestaurantId: itemMenuRestId,
        menuBrandName: itemMenuRestId ? sharedBrandLabel : null,
        menuBrandLogo: itemMenuRestId ? sharedBrandLogo : null,
      }])
    }
  }, [cart, itemMenuRestId, sharedBrandLabel, sharedBrandLogo, isMesa, activeSeat])

  const removeFromCart = useCallback((key: string) => {
    setCart(prev => prev.filter(i => i.key !== key))
  }, [])

  // Cuentas por cliente: reasignar una línea, agregar cliente (sube comensales) y renombrar.
  const moveItemSeat = useCallback((key: string, seat: number | null) => {
    setCart(prev => prev.map(i => i.key === key ? { ...i, seat: seat && seat > 0 ? seat : null } : i))
  }, [])
  const addGuest = useCallback(() => { setCoversLocal(c => { const next = Math.max(c, activeSeat, 0) + 1; setActiveSeat(next); return next }) }, [activeSeat])
  const setGuestName = useCallback((seat: number, name: string) => setGuestNames(prev => { const n = { ...prev }; const t = name.trim(); if (t) n[String(seat)] = t; else delete n[String(seat)]; return n }), [])

  const updateQty = useCallback((key: string, delta: number) => {
    setCart(prev => prev.map(i => {
      if (i.key !== key) return i
      const q = i.quantity + delta
      return q <= 0 ? i : { ...i, quantity: q }
    }).filter(i => i.quantity > 0))
  }, [])

  // ── Submit ──────────────────────────────────────────────
  const submit = async () => {
    setSending(true)
    try {
      if (isMesa) {
        const items = cart.map(i => ({
          product_id: i.product_id, name: i.name, unit_price: i.unit_price,
          quantity: i.quantity, comment: i.comment, courtesy: i.courtesy, options: i.options,
          seat: i.seat ?? null,
          addedAt: i.addedAt, menu_restaurant_id: i.menuRestaurantId ?? null,
          menu_brand_name: i.menuBrandName ?? null, menu_brand_logo: i.menuBrandLogo ?? null,
        }))
        const gnBody = Object.keys(guestNames).length ? guestNames : null
        let res: Response
        if (existingOrderId) {
          // Mesa existente: persiste comensales/nombres (pudo ampliarse/renombrarse) y
          // luego agrega los ítems de esta ronda.
          await fetch('/api/panel/ecommerce/pos-orders', {
            method: 'PATCH', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ restaurantId, id: existingOrderId, action: 'updateMesaMeta', covers: coversLocal || null, guestNames: gnBody }),
          }).catch(() => {})
          res = await fetch('/api/panel/ecommerce/pos-orders', {
            method: 'PATCH', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ restaurantId, id: existingOrderId, action: 'addItems', items }),
          })
        } else {
          res = await fetch('/api/panel/ecommerce/manual-order', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              restaurantId, orderType: 'DINEIN', tableLabel, posNative: true,
              covers: coversLocal || initCovers || null, garzon: initGarzon || null,
              guestNames: gnBody,
              items,
            }),
          })
        }
        const d = await res.json()
        if (!res.ok || (!d.ok && !d.order)) throw new Error(d.error || 'Error')
        onDone()
        return
      }

      const res = await fetch('/api/panel/ecommerce/manual-order', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          restaurantId,
          customerName: saleType === 'QUICK' ? (quickAskName ? customerName.trim() : '') : customerName.trim(),
          customerPhone: saleType === 'QUICK' ? '' : customerPhone.trim(),
          orderType: saleType,
          deliveryAddress: saleType === 'DELIVERY' ? [address, addressRef].filter(Boolean).join(', ') : null,
          paymentMethod: saleType === 'QUICK' ? 'efectivo' : (payMethod === 'debito' || payMethod === 'credito' ? 'tarjeta' : payMethod),
          // Efectivo (no QUICK): con cuánto paga el cliente / monto justo → para el vuelto del motorista.
          ...(saleType !== 'QUICK' && payMethod === 'efectivo' ? { cashPaysWith: !cashExact && Number(cashPaysWith) > 0 ? Number(cashPaysWith) : null, cashExact } : {}),
          discount,
          // Cupón canjeado desde el tomador: el servidor lo re-valida y registra su uso
          // (límites + conversión de recuperación), y recalcula el descuento.
          // couponRestaurantId = dueño de la carta compartida, para aceptar cupones de esa marca.
          ...(canUseCoupon && couponCode ? { couponCode, ...(couponSharedOwner ? { couponRestaurantId: couponSharedOwner } : {}) } : {}),
          // Pedido programado: el servidor lo guarda en espera y el cron lo libera a su hora.
          ...(canSchedule && scheduleOn && scheduleIso ? { scheduledFor: scheduleIso } : {}),
          deliveryFee: fee,
          notes: accomNote || null,
          posNative: true,
          // Carta compartida: atribución de las ventas de otra carta (por ítem).
          crossMenuAttributeToOwner: crossAttributeToOwner,
          items: cart.map(i => ({
            product_id: i.product_id, name: i.name, unit_price: i.unit_price,
            quantity: i.quantity, toteat_code: i.toteat_code, comment: i.comment,
            courtesy: i.courtesy, options: i.options, menu_restaurant_id: i.menuRestaurantId ?? null,
            menu_brand_name: i.menuBrandName ?? null, menu_brand_logo: i.menuBrandLogo ?? null,
          })),
        }),
      })
      const d = await res.json()
      if (!res.ok || !d.ok) throw new Error(d.error || 'Error')
      onDone()
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Error al enviar')
    } finally {
      setSending(false)
    }
  }

  // ── Filtered products ──────────────────────────────────
  // Los agotados SÍ se muestran (deshabilitados, con "AGOTADO"); solo se ocultan los
  // que están ocultos en la carta. El orden deja los agotados al final de cada categoría.
  const filtered = useMemo(() => {
    const base = !search.trim() ? products.filter(p => !p.hidden) : products.filter(p => !p.hidden && p.name.toLowerCase().includes(search.toLowerCase()))
    return [...base].sort((a, b) => (a.is_sold_out ? 1 : 0) - (b.is_sold_out ? 1 : 0))
  }, [products, search])

  const visibleCats = useMemo(() => {
    const catIds = new Set(filtered.map(p => p.category_id))
    return categories.filter(c => catIds.has(c.id))
  }, [categories, filtered])

  // ── Validation ──────────────────────────────────────────
  const validationMsg = !cart.length ? 'Agrega productos'
    : (saleType !== 'QUICK' && !isMesa && !customerName.trim()) ? 'Falta el nombre'
    : (saleType !== 'QUICK' && !isMesa && !customerPhone.trim()) ? 'Falta el telefono'
    : (saleType === 'DELIVERY' && !address.trim()) ? 'Falta la direccion'
    // Delivery: NO se toma sin un cobro de envío. Si Google no da cobertura (imprecisa /
    // sin Google Maps / fuera de zona), el cajero DEBE ingresar el envío manual.
    // Antes se tomaba con $0 silencioso cuando la dirección salía imprecisa.
    : (saleType === 'DELIVERY' && deliveryLoading) ? 'Calculando envío…'
    : (saleType === 'DELIVERY' && !deliveryOk && manualFee.trim() === '') ? 'Ingresa el cobro de envío'
    : (canSchedule && scheduleOn && !scheduleIso) ? 'Elige la hora programada'
    : null
  const canSubmit = !validationMsg && !sending

  // ── Render ──────────────────────────────────────────────
  const isNarrow = typeof window !== 'undefined' && window.innerWidth < 768

  if (view === 'products' || (!isNarrow && !isMesa)) {
    // Desktop: split view (always show products + cart sidebar)
    // Mobile products view
  }

  // ── ORDER VIEW (mobile or main) ──────────────────────────
  const orderPanel = (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14, padding: '4px 2px 12px', flex: 1, minHeight: 0, overflowY: 'auto' }}>
      {/* Sale type pills (not for mesa) */}
      {!isMesa && (
        <div style={{ display: 'flex', gap: 6 }}>
          {([
            ['QUICK', 'Rápida', <svg key="q" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/></svg>],
            ['DELIVERY', 'Delivery', <svg key="d" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>],
            ['PICKUP', 'Retiro', <svg key="p" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 2L3 6v14a2 2 0 002 2h14a2 2 0 002-2V6l-3-4z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 01-8 0"/></svg>],
          ] as [SaleType, string, React.ReactNode][]).map(([t, label, icon]) => (
            <button key={t} onClick={() => setSaleType(t)}
              style={{
                flex: 1, padding: '10px 8px', borderRadius: 10, fontFamily: F, fontSize: 13, fontWeight: 700, cursor: 'pointer',
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, whiteSpace: 'nowrap',
                border: saleType === t ? `2px solid ${AMBER}` : '1.5px solid var(--line)',
                background: saleType === t ? `${AMBER}12` : 'var(--surface)',
                color: saleType === t ? AMBER : 'var(--ink-2)',
              }}
            >{icon}{label}</button>
          ))}
        </div>
      )}

      {/* Venta rápida: nombre del cliente (opcional, si el local lo activó) */}
      {!isMesa && saleType === 'QUICK' && quickAskName && (
        <div>
          <label style={{ fontFamily: F, fontSize: 12, fontWeight: 600, color: 'var(--ink-3)', display: 'block', marginBottom: 4 }}>
            Nombre del cliente <span style={{ fontWeight: 500, color: 'var(--ink-4, var(--ink-3))' }}>(opcional)</span>
          </label>
          <input value={customerName} onChange={e => setCustomerName(e.target.value)} placeholder="Nombre del cliente"
            style={{ width: '100%', padding: '10px 12px', borderRadius: 10, border: '1.5px solid var(--line)', background: 'var(--surface)', color: 'var(--ink)', fontFamily: F, fontSize: 14, outline: 'none', boxSizing: 'border-box' }} />
        </div>
      )}

      {/* Customer info (retiro/delivery) */}
      {!isMesa && saleType !== 'QUICK' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div>
            <label style={{ fontFamily: F, fontSize: 12, fontWeight: 600, color: 'var(--ink-3)', display: 'block', marginBottom: 4 }}>Teléfono</label>
            <div style={{ display: 'flex', alignItems: 'center', borderRadius: 10, border: '1.5px solid var(--line)', background: 'var(--surface)', overflow: 'hidden' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 5, paddingLeft: 12, paddingRight: 6, fontFamily: F, fontSize: 14, color: 'var(--ink-3)', userSelect: 'none', flexShrink: 0 }} aria-hidden>
                <svg width="20" height="14" viewBox="0 0 20 14" style={{ borderRadius: 2, flexShrink: 0, boxShadow: '0 0 0 .5px rgba(0,0,0,.1)' }}><rect width="20" height="14" fill="#D52B1E"/><rect width="20" height="7" fill="#fff"/><rect width="7" height="7" fill="#002868"/><polygon points="3.5,1.8 4.1,3.6 2,2.5 5,2.5 2.9,3.6" fill="#fff"/></svg>
                +56
              </span>
              <input value={customerPhone} onChange={e => { let v = e.target.value; if (v.startsWith('+56')) v = v.slice(3); else if (v.startsWith('56') && v.length > 9) v = v.slice(2); setCustomerPhone(v.trimStart()); }} placeholder="9 1234 5678" type="tel" inputMode="tel"
                style={{ flex: 1, padding: '10px 12px 10px 0', border: 'none', background: 'transparent', color: 'var(--ink)', fontFamily: F, fontSize: 14, outline: 'none', boxSizing: 'border-box', minWidth: 0 }} />
            </div>
            {custFound && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 4, fontFamily: F, fontSize: 12, fontWeight: 600, color: 'var(--jade)' }}>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6L9 17l-5-5"/></svg>
                Cliente encontrado
              </div>
            )}
          </div>
          <div>
            <label style={{ fontFamily: F, fontSize: 12, fontWeight: 600, color: 'var(--ink-3)', display: 'block', marginBottom: 4 }}>Nombre</label>
            <input value={customerName} onChange={e => { setCustomerName(e.target.value); nameAutofilled.current = false }} placeholder="Nombre del cliente"
              style={{ width: '100%', padding: '10px 12px', borderRadius: 10, border: '1.5px solid var(--line)', background: 'var(--surface)', color: 'var(--ink)', fontFamily: F, fontSize: 14, outline: 'none', boxSizing: 'border-box' }} />
          </div>
          {saleType === 'DELIVERY' && (
            <>
              {custAddrs.length > 0 && (
                <div>
                  <div style={{ fontFamily: F, fontSize: 11, fontWeight: 600, color: 'var(--ink-4)', marginBottom: 5 }}>
                    {custAddrs.length > 1 ? 'Direcciones del cliente — elige una o escribe otra' : 'Dirección del cliente'}
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {custAddrs.map((a, i) => {
                      const { street, ref } = splitSavedAddr(a)
                      const active = address.trim().toLowerCase() === street.toLowerCase()
                      const shortStreet = street.replace(/,?\s*chile\b/gi, '').replace(/\s{2,}/g, ' ').trim()
                      return (
                        <button key={i} type="button" onClick={() => { skipAddrSug.current = true; setAddress(street); setAddressRef(ref) }}
                          style={{ display: 'inline-flex', alignItems: 'center', gap: 5, maxWidth: '100%', padding: '6px 10px', borderRadius: 999, border: `1.5px solid ${active ? 'var(--amber)' : 'var(--line)'}`, background: active ? 'rgba(222,124,0,.08)' : 'var(--surface)', color: active ? 'var(--amber)' : 'var(--ink-2)', fontFamily: F, fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" style={{ flexShrink: 0 }}><path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5z"/></svg>
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 220 }}>{shortStreet}{ref ? ` · ${ref}` : ''}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}
              <div style={{ position: 'relative' }}>
                <label style={{ fontFamily: F, fontSize: 12, fontWeight: 600, color: 'var(--ink-3)', display: 'block', marginBottom: 4 }}>Direccion</label>
                <input value={address} onChange={e => setAddress(e.target.value)} placeholder="Calle y numero" autoComplete="off"
                  onFocus={() => { if (addrSug.length) setAddrSugOpen(true) }}
                  onBlur={() => setTimeout(() => setAddrSugOpen(false), 150)}
                  style={{ width: '100%', padding: '10px 12px', borderRadius: 10, border: '1.5px solid var(--line)', background: 'var(--surface)', color: 'var(--ink)', fontFamily: F, fontSize: 14, outline: 'none', boxSizing: 'border-box' }} />
                {addrSugOpen && addrSug.length > 0 && (
                  <div style={{ position: 'absolute', top: 'calc(100% + 4px)', left: 0, right: 0, zIndex: 60, background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 10, boxShadow: '0 6px 20px rgba(0,0,0,.14)', overflow: 'hidden', maxHeight: 240, overflowY: 'auto' }}>
                    {addrSug.map((s, i) => (
                      <button key={s.place_id || `${s.label}-${i}`} type="button"
                        onMouseDown={(e) => { e.preventDefault(); selectAddr(s.label) }}
                        style={{ display: 'flex', alignItems: 'flex-start', gap: 8, width: '100%', textAlign: 'left', background: 'transparent', border: 'none', borderBottom: i < addrSug.length - 1 ? '1px solid var(--line)' : 'none', padding: '10px 12px', cursor: 'pointer', fontFamily: F, fontSize: 13.5, color: 'var(--ink)' }}>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" style={{ flexShrink: 0, marginTop: 1, color: 'var(--ink-3)' }}><path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5z"/></svg>
                        <span>{s.label}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div>
                <label style={{ fontFamily: F, fontSize: 12, fontWeight: 600, color: 'var(--ink-3)', display: 'block', marginBottom: 4 }}>Depto / casa / referencia</label>
                <input value={addressRef} onChange={e => setAddressRef(e.target.value)} placeholder="Ej: depto 302, casa azul"
                  style={{ width: '100%', padding: '10px 12px', borderRadius: 10, border: '1.5px solid var(--line)', background: 'var(--surface)', color: 'var(--ink)', fontFamily: F, fontSize: 14, outline: 'none', boxSizing: 'border-box' }} />
              </div>
              {/* Delivery fee */}
              {deliveryMsg && (
                <div style={{ fontFamily: F, fontSize: 13, fontWeight: 600, color: deliveryLoading ? 'var(--ink-3)' : deliveryOk ? '#16a34a' : '#ef4444', display: 'flex', alignItems: 'center', gap: 6, padding: '4px 0' }}>
                  {deliveryLoading && <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ animation: 'spin 1s linear infinite' }}><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>}
                  <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
                  {deliveryMsg}
                </div>
              )}
              {/* Envío MANUAL: cuando el cálculo automático no da cobertura (imprecisa /
                  sin Google Maps / fuera de zona), el cajero ingresa el envío a mano.
                  Sin esto el pedido se tomaba con $0 de delivery. */}
              {saleType === 'DELIVERY' && !deliveryOk && !deliveryLoading && address.trim().length >= 6 && (
                <div style={{ marginTop: 4 }}>
                  <label style={{ fontFamily: F, fontSize: 12, fontWeight: 700, color: '#ef4444', display: 'block', marginBottom: 5 }}>Cobro de envío (ingresar manual)</label>
                  <div style={{ position: 'relative' }}>
                    <span style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', fontFamily: F, fontSize: 14, fontWeight: 700, color: 'var(--ink-3)' }}>$</span>
                    <input value={manualFee} onChange={e => setManualFee(e.target.value)} inputMode="numeric" placeholder="0"
                      style={{ width: '100%', padding: '10px 12px 10px 26px', borderRadius: 10, border: `1.5px solid ${manualFee.trim() ? AMBER : '#ef4444'}`, background: 'var(--surface)', color: 'var(--ink)', fontFamily: F, fontSize: 14, fontWeight: 700, outline: 'none', boxSizing: 'border-box' }} />
                  </div>
                </div>
              )}
            </>
          )}
          {/* Payment */}
          <div>
            <label style={{ fontFamily: F, fontSize: 12, fontWeight: 600, color: 'var(--ink-3)', display: 'block', marginBottom: 6 }}>Medio de pago</label>
            {/* Efectivo: fila completa (al elegirlo aparece el cuadro de "con cuánto paga") */}
            <button onClick={() => setPayMethod('efectivo')}
              style={{
                width: '100%', padding: '9px 6px', borderRadius: 8, fontFamily: F, fontSize: 12, fontWeight: 700, cursor: 'pointer', marginBottom: 5,
                border: payMethod === 'efectivo' ? `2px solid ${AMBER}` : '1.5px solid var(--line)',
                background: payMethod === 'efectivo' ? `${AMBER}12` : 'var(--surface)',
                color: payMethod === 'efectivo' ? AMBER : 'var(--ink-3)',
              }}
            >Efectivo</button>
            {payMethod === 'efectivo' && (
              <div style={{ padding: 10, borderRadius: 8, border: '1.5px solid var(--line)', background: 'var(--surface-2, var(--surface))', marginBottom: 5, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontFamily: F, fontSize: 13, fontWeight: 600, color: 'var(--ink-2)', cursor: 'pointer' }}>
                  <input type="checkbox" checked={cashExact} onChange={e => { setCashExact(e.target.checked); if (e.target.checked) setCashPaysWith('') }} style={{ width: 16, height: 16, accentColor: AMBER }} />
                  Paga con el monto justo (sin vuelto)
                </label>
                {!cashExact && (
                  <>
                    <label style={{ fontFamily: F, fontSize: 12, fontWeight: 600, color: 'var(--ink-3)' }}>¿Con cuánto paga? <span style={{ fontWeight: 500 }}>(opcional, para el vuelto)</span></label>
                    <div style={{ display: 'flex', alignItems: 'center', borderRadius: 8, border: '1.5px solid var(--line)', background: 'var(--surface)', overflow: 'hidden' }}>
                      <span style={{ paddingLeft: 12, paddingRight: 4, fontFamily: F, fontSize: 14, color: 'var(--ink-3)' }}>$</span>
                      <input value={cashPaysWith ? Number(cashPaysWith).toLocaleString('es-CL') : ''} onChange={e => setCashPaysWith(e.target.value.replace(/[^\d]/g, ''))} inputMode="numeric" placeholder="20.000"
                        style={{ flex: 1, padding: '9px 12px 9px 0', border: 'none', background: 'transparent', color: 'var(--ink)', fontFamily: F, fontSize: 14, outline: 'none', minWidth: 0 }} />
                    </div>
                    {Number(cashPaysWith) > 0 && (
                      Number(cashPaysWith) >= total
                        ? <span style={{ fontFamily: F, fontSize: 12, fontWeight: 700, color: 'var(--jade)' }}>Vuelto: ${(Number(cashPaysWith) - total).toLocaleString('es-CL')}</span>
                        : <span style={{ fontFamily: F, fontSize: 12, fontWeight: 600, color: '#ef4444' }}>El monto es menor al total (${total.toLocaleString('es-CL')})</span>
                    )}
                  </>
                )}
              </div>
            )}
            {/* Débito / Crédito / Transferencia */}
            <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
              {([['debito', 'Debito'], ['credito', 'Credito'], ['transferencia', 'Transferencia']] as [PayMethod, string][]).map(([m, label]) => (
                <button key={m} onClick={() => setPayMethod(m)}
                  style={{
                    flex: '1 1 calc(33.33% - 4px)', padding: '8px 6px', borderRadius: 8, fontFamily: F, fontSize: 12, fontWeight: 600, cursor: 'pointer',
                    border: payMethod === m ? `2px solid ${AMBER}` : '1.5px solid var(--line)',
                    background: payMethod === m ? `${AMBER}12` : 'var(--surface)',
                    color: payMethod === m ? AMBER : 'var(--ink-3)',
                  }}
                >{label}</button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Acompañamientos */}
      {!isMesa && cart.length > 0 && data.tenant.accompaniments && ((data.tenant.accompaniments as AccompConfig).perAmountEnabled || (data.tenant.accompaniments as AccompConfig).perProductEnabled) && (
        <AccompanimentsSection sutil
          config={data.tenant.accompaniments as AccompConfig}
          items={cart.map(i => ({ product_id: i.product_id, name: i.name, quantity: i.quantity, unit_price: i.unit_price }))}
          subtotal={subtotal}
          primaryColor={AMBER}
          onResolve={(r) => setAccomNote(r.notesPart)}
        />
      )}

      {/* Programar pedido (delivery/retiro): el cliente dice a qué hora lo quiere y el
          pedido entra a cocina/POS solo a su hora (hora objetivo − tiempo del local). */}
      {canSchedule && cart.length > 0 && (
        <div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <label style={{ fontFamily: F, fontSize: 12, fontWeight: 600, color: 'var(--ink-3)', display: 'flex', alignItems: 'center', gap: 6 }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
              Programar para después
            </label>
            <button onClick={() => { const next = !scheduleOn; setScheduleOn(next); if (!next) { setScheduleIso(''); setScheduleDay('') } }} role="switch" aria-checked={scheduleOn} aria-label="Programar pedido"
              style={{ flexShrink: 0, width: 46, height: 26, borderRadius: 999, border: 'none', cursor: 'pointer', background: scheduleOn ? AMBER : 'var(--line-strong, var(--line))', position: 'relative', transition: 'background .2s' }}>
              <span style={{ position: 'absolute', top: 3, left: scheduleOn ? 23 : 3, width: 20, height: 20, borderRadius: '50%', background: '#fff', transition: 'left .2s', boxShadow: '0 1px 3px rgba(0,0,0,.3)' }} />
            </button>
          </div>
          {scheduleOn && (
            <div style={{ marginTop: 10 }}>
              {slotsLoading ? (
                <div style={{ fontFamily: F, fontSize: 13, color: 'var(--ink-3)' }}>Cargando horarios…</div>
              ) : slotDays.length === 0 ? (
                <div style={{ fontFamily: F, fontSize: 12.5, color: '#ef4444' }}>No hay horarios disponibles para programar (revisa el horario del local).</div>
              ) : (() => {
                const today = ymdChile()
                const todayHasSlots = slotDays.some(d => d.ymd === today)
                const curSlots = slotDays.find(d => d.ymd === scheduleDay)?.slots || []
                const isToday = scheduleDay === today
                const maxYmd = addDaysYmd(today, Math.max(0, slotMaxDays))
                return (
                <>
                  {/* Día: Hoy o un calendario para otra fecha */}
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    <button onClick={() => { setScheduleDay(today); setScheduleIso('') }} disabled={!todayHasSlots}
                      style={{ flexShrink: 0, padding: '8px 16px', borderRadius: 999, border: `1.5px solid ${isToday ? AMBER : 'var(--line)'}`, background: isToday ? `${AMBER}12` : 'var(--surface)', color: !todayHasSlots ? 'var(--ink-3)' : isToday ? AMBER : 'var(--ink-2)', fontFamily: F, fontSize: 13, fontWeight: 700, cursor: todayHasSlots ? 'pointer' : 'not-allowed', opacity: todayHasSlots ? 1 : 0.5 }}>
                      Hoy
                    </button>
                    {slotMaxDays > 0 && (
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flex: 1, minWidth: 150 }}>
                        <span style={{ fontFamily: F, fontSize: 12.5, fontWeight: 600, color: 'var(--ink-3)', whiteSpace: 'nowrap' }}>Otra fecha:</span>
                        <input type="date" value={scheduleDay || today} min={today} max={maxYmd}
                          onChange={e => { if (e.target.value) { setScheduleDay(e.target.value); setScheduleIso('') } }}
                          style={{ flex: 1, minWidth: 0, padding: '8px 10px', borderRadius: 10, border: `1.5px solid ${!isToday && scheduleDay ? AMBER : 'var(--line)'}`, background: 'var(--surface)', color: 'var(--ink)', fontFamily: F, fontSize: 13.5, outline: 'none', cursor: 'pointer' }} />
                      </label>
                    )}
                  </div>
                  {!isToday && scheduleDay && (
                    <div style={{ fontFamily: F, fontSize: 12, fontWeight: 600, color: 'var(--ink-2)', marginTop: 6, textTransform: 'capitalize' }}>{ymdLabel(scheduleDay)}</div>
                  )}
                  {/* Hora */}
                  {scheduleDay && curSlots.length === 0 ? (
                    <div style={{ fontFamily: F, fontSize: 12.5, color: '#ef4444', marginTop: 8 }}>No hay horarios disponibles para esa fecha (revisa el horario del local).</div>
                  ) : (
                    <select value={scheduleIso} onChange={e => setScheduleIso(e.target.value)} disabled={!scheduleDay}
                      style={{ width: '100%', marginTop: 8, padding: '10px 12px', borderRadius: 10, border: `1.5px solid ${scheduleIso ? AMBER : 'var(--line)'}`, background: 'var(--surface)', color: scheduleDay ? 'var(--ink)' : 'var(--ink-3)', fontFamily: F, fontSize: 14, outline: 'none', boxSizing: 'border-box', cursor: scheduleDay ? 'pointer' : 'not-allowed' }}>
                      <option value="">{scheduleDay ? 'Elige la hora…' : 'Elige primero la fecha'}</option>
                      {curSlots.map(s => (
                        <option key={s.iso} value={s.iso}>{s.label}</option>
                      ))}
                    </select>
                  )}
                  {slotEstimate > 0 && (
                    <div style={{ fontFamily: F, fontSize: 11.5, color: 'var(--ink-3)', marginTop: 6 }}>
                      Solo se ofrecen horarios con al menos {slotEstimate} min de anticipación (tiempo de {saleType === 'DELIVERY' ? 'delivery' : 'retiro'}).
                    </div>
                  )}
                  {scheduleIso && (
                    <div style={{ fontFamily: F, fontSize: 11.5, color: 'var(--ink-3)', marginTop: 4 }}>
                      Entra a cocina y al POS automáticamente antes de esa hora.
                    </div>
                  )}
                </>
                )
              })()}
            </div>
          )}
        </div>
      )}

      {/* Descuento (todos los tipos) */}
      {!isMesa && cart.length > 0 && (
        <div>
          <label style={{ fontFamily: F, fontSize: 12, fontWeight: 600, color: 'var(--ink-3)', display: 'block', marginBottom: 6 }}>Descuento</label>
          {/* Descuento manual: oculto cuando hay un cupón aplicado (el cupón manda). */}
          {!couponCode && (
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <div style={{ display: 'flex', borderRadius: 8, border: '1.5px solid var(--line)', overflow: 'hidden', flexShrink: 0 }}>
                <button onClick={() => setDiscountType('%')} style={{ padding: '7px 10px', border: 'none', fontFamily: F, fontSize: 13, fontWeight: 700, cursor: 'pointer', background: discountType === '%' ? `${AMBER}18` : 'var(--surface)', color: discountType === '%' ? AMBER : 'var(--ink-3)' }}>%</button>
                <button onClick={() => setDiscountType('$')} style={{ padding: '7px 10px', border: 'none', borderLeft: '1px solid var(--line)', fontFamily: F, fontSize: 13, fontWeight: 700, cursor: 'pointer', background: discountType === '$' ? `${AMBER}18` : 'var(--surface)', color: discountType === '$' ? AMBER : 'var(--ink-3)' }}>$</button>
              </div>
              <input value={discountInput} onChange={e => setDiscountInput(e.target.value.replace(/[^0-9]/g, ''))} placeholder={discountType === '%' ? '0%' : '$0'}
                style={{ flex: 1, padding: '8px 12px', borderRadius: 8, border: '1.5px solid var(--line)', background: 'var(--surface)', color: 'var(--ink)', fontFamily: MONO, fontSize: 14, outline: 'none', boxSizing: 'border-box' }} />
              {discount > 0 && <span style={{ fontFamily: MONO, fontSize: 13, fontWeight: 700, color: '#ef4444', flexShrink: 0 }}>-{clp(discount)}</span>}
            </div>
          )}

          {/* Cupón: solo delivery/retiro con cliente. Pasa por toda la lógica de canje. */}
          {canUseCoupon && (
            <div style={{ marginTop: couponCode ? 0 : 8 }}>
              {couponCode ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '9px 12px', borderRadius: 10, border: '1.5px solid var(--jade)', background: 'rgba(16,163,74,.08)' }}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--jade)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontFamily: MONO, fontSize: 13, fontWeight: 800, color: 'var(--jade)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{couponCode}</div>
                    <div style={{ fontFamily: F, fontSize: 11.5, color: 'var(--ink-3)' }}>{couponLabel || 'Cupón aplicado'}{couponCode.startsWith('VUELVE-') ? ' · recuperación' : ''}</div>
                  </div>
                  <span style={{ fontFamily: MONO, fontSize: 13, fontWeight: 700, color: '#ef4444', flexShrink: 0 }}>-{clp(discount)}</span>
                  <button onClick={removeCoupon} aria-label="Quitar cupón" style={{ display: 'flex', padding: 4, border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--ink-3)', flexShrink: 0 }}>
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                  </button>
                </div>
              ) : (
                <>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <input
                      value={couponInput}
                      onChange={e => { setCouponInput(e.target.value.toUpperCase().replace(/\s/g, '')); if (couponErr) setCouponErr(null) }}
                      onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); applyCoupon() } }}
                      placeholder="Código de cupón (ej. VUELVE-XXXX)"
                      style={{ flex: 1, padding: '8px 12px', borderRadius: 8, border: `1.5px solid ${couponErr ? '#ef4444' : 'var(--line)'}`, background: 'var(--surface)', color: 'var(--ink)', fontFamily: MONO, fontSize: 13, outline: 'none', boxSizing: 'border-box', textTransform: 'uppercase' }} />
                    <button onClick={applyCoupon} disabled={!couponInput.trim() || couponBusy}
                      style={{ padding: '8px 14px', borderRadius: 8, border: 'none', fontFamily: F, fontSize: 13, fontWeight: 700, cursor: couponInput.trim() && !couponBusy ? 'pointer' : 'default', background: couponInput.trim() && !couponBusy ? AMBER : 'var(--line)', color: couponInput.trim() && !couponBusy ? '#fff' : 'var(--ink-3)', flexShrink: 0, whiteSpace: 'nowrap' }}>
                      {couponBusy ? '…' : 'Aplicar'}
                    </button>
                  </div>
                  {couponErr && <div style={{ fontFamily: F, fontSize: 11.5, color: '#ef4444', marginTop: 5 }}>{couponErr}</div>}
                </>
              )}
            </div>
          )}
        </div>
      )}

      {/* Cuentas por cliente (mesa): a quién se comandan los productos que se agreguen.
          "Compartido" = ítems de la mesa; + agrega un invitado; lápiz renombra. */}
      {isMesa && perClient && (() => {
        const seatCount = Math.max(coversLocal, activeSeat, 1)
        const chip = (n: number, label: string) => {
          const on = activeSeat === n
          return (
            <button key={n} onClick={() => setActiveSeat(n)}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 11px', borderRadius: 999, cursor: 'pointer', fontFamily: F, fontSize: 13, fontWeight: 700, border: on ? `2px solid ${AMBER}` : '1px solid var(--line)', background: on ? '#fef3e2' : 'var(--surface)', color: on ? '#9a5a00' : 'var(--ink-2)' }}>
              {label}
              {on && n > 0 && (
                <span role="button" tabIndex={0} aria-label="Renombrar cliente" onClick={e => { e.stopPropagation(); setRenameSeat(n) }} style={{ display: 'inline-flex', color: '#b8792e' }}>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>
                </span>
              )}
            </button>
          )
        }
        return (
          <div style={{ marginBottom: 14 }}>
            <div style={{ fontFamily: F, fontSize: 11.5, fontWeight: 700, color: 'var(--ink-4)', textTransform: 'uppercase', letterSpacing: '.07em', margin: '0 2px 8px' }}>Comandar a</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {chip(0, 'Compartido')}
              {Array.from({ length: seatCount }, (_, i) => i + 1).map(n => chip(n, guestLabel(n, guestNames)))}
              <button onClick={addGuest} title="Agregar cliente"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '6px 11px', borderRadius: 999, cursor: 'pointer', fontFamily: F, fontSize: 13, fontWeight: 700, border: '1px dashed var(--line)', background: 'var(--surface)', color: 'var(--ink-2)' }}>
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><path d="M12 5v14M5 12h14"/></svg> Cliente
              </button>
            </div>
          </div>
        )
      })()}

      {/* Cart items */}
      <div>
        {cart.length === 0 ? (
          /* Vacío: solo el botón y una línea de ayuda (sin tarjeta ni ícono) */
          <div style={{ paddingTop: 4 }}>
            {isMobile && (
              <button onClick={() => setView('products')}
                style={{ width: '100%', padding: '15px', borderRadius: 16, border: 'none', background: AMBER, color: '#fff', fontFamily: F, fontSize: 16, fontWeight: 800, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, boxShadow: `0 8px 20px -12px ${AMBER}` }}>
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><path d="M12 5v14M5 12h14"/></svg>
                Agregar productos
              </button>
            )}
            <div style={{ fontFamily: F, fontSize: 13.5, color: 'var(--ink-3)', textAlign: 'center', marginTop: isMobile ? 12 : 8 }}>
              {isMobile
                ? (isMesa ? 'Aún no hay productos en esta mesa' : 'Aún no hay productos en el pedido')
                : 'Elige los productos a la derecha'}
            </div>
          </div>
        ) : (
          <>
            <div style={{ fontFamily: F, fontSize: 11.5, fontWeight: 700, color: 'var(--ink-4)', textTransform: 'uppercase', letterSpacing: '.07em', margin: '0 2px 10px' }}>
              Productos · {cartCount}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {cart.map(item => {
                const editing = editComment === item.key
                const toggleNote = () => setEditComment(editing ? null : item.key)
                return (
                  <div key={item.key} style={{ padding: 14, borderRadius: 16, background: 'var(--surface)', boxShadow: '0 0 0 1px var(--line)' }}>
                    {/* Nombre completo + precio */}
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontFamily: F, fontSize: 15, fontWeight: 700, color: 'var(--ink)', lineHeight: 1.3 }}>{item.name}</div>
                        {item.options.length > 0 && (
                          <div style={{ fontFamily: F, fontSize: 12.5, color: 'var(--ink-3)', marginTop: 2 }}>{juntarOpciones(item.options.map(o => o.value), ' · ')}</div>
                        )}
                      </div>
                      <div style={{ textAlign: 'right', flexShrink: 0 }}>
                        <div style={{ fontFamily: F, fontSize: 15, fontWeight: 800, color: 'var(--ink)', fontVariantNumeric: 'tabular-nums' }}>{clp(item.unit_price * item.quantity)}</div>
                        {item.quantity > 1 && <div style={{ fontFamily: F, fontSize: 11.5, color: 'var(--ink-4)', marginTop: 2, fontVariantNumeric: 'tabular-nums' }}>{item.quantity} × {clp(item.unit_price)}</div>}
                      </div>
                    </div>
                    {/* Cuentas por cliente: a quién pertenece la línea (reasignable). */}
                    {isMesa && perClient && (
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5, marginTop: 8 }}>
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="var(--ink-3)" strokeWidth="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/></svg>
                        <select value={item.seat ?? 0} onChange={e => moveItemSeat(item.key, Number(e.target.value))}
                          style={{ fontFamily: F, fontSize: 12.5, fontWeight: 700, color: (item.seat ?? 0) > 0 ? '#9a5a00' : 'var(--ink-3)', background: 'transparent', border: 'none', outline: 'none', cursor: 'pointer', appearance: 'auto', padding: 0 }}>
                          <option value={0}>Compartido</option>
                          {Array.from({ length: Math.max(coversLocal, item.seat ?? 0, activeSeat, 1) }, (_, i) => i + 1).map(n => (
                            <option key={n} value={n}>{guestLabel(n, guestNames)}</option>
                          ))}
                        </select>
                      </div>
                    )}
                    {/* Nota visible (para que cocina no se la pierda) */}
                    {item.comment && !editing && (
                      <div onClick={toggleNote} style={{ marginTop: 10, padding: '8px 11px', borderRadius: 10, background: '#fdf6ec', color: '#9a5a00', fontFamily: F, fontSize: 13, fontWeight: 600, cursor: 'pointer', display: 'flex', gap: 6, alignItems: 'flex-start' }}>
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" style={{ flexShrink: 0, marginTop: 2 }}><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>
                        <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{item.comment}</span>
                      </div>
                    )}
                    {editing && (
                      <input value={item.comment} onChange={e => setCart(prev => prev.map(i => i.key === item.key ? { ...i, comment: e.target.value } : i))}
                        onKeyDown={e => { if (e.key === 'Enter') setEditComment(null) }}
                        placeholder="Nota para cocina: ej. sin cebolla"
                        autoFocus
                        style={{ width: '100%', marginTop: 10, padding: '10px 12px', borderRadius: 10, border: `1.5px solid ${AMBER}`, background: '#fffaf3', fontFamily: F, fontSize: 14, color: 'var(--ink)', outline: 'none', boxSizing: 'border-box' }} />
                    )}
                    {/* Cantidad + nota */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 12 }}>
                      <div style={{ display: 'flex', alignItems: 'center', background: '#f4f3ef', borderRadius: 12, padding: 3 }}>
                        <button onClick={() => item.quantity === 1 ? removeFromCart(item.key) : updateQty(item.key, -1)} aria-label={item.quantity === 1 ? 'Quitar producto' : 'Uno menos'}
                          style={{ width: 36, height: 36, borderRadius: 9, border: 'none', background: 'transparent', cursor: 'pointer', display: 'grid', placeItems: 'center', color: item.quantity === 1 ? '#dc2626' : 'var(--ink-2)', fontSize: 20, fontWeight: 600, fontFamily: F }}>
                          {item.quantity === 1
                            ? <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M6 6l1 14h10l1-14"/></svg>
                            : '−'}
                        </button>
                        <span style={{ minWidth: 30, textAlign: 'center', fontFamily: F, fontSize: 15, fontWeight: 800, color: 'var(--ink)', fontVariantNumeric: 'tabular-nums' }}>{item.quantity}</span>
                        <button onClick={() => updateQty(item.key, 1)} aria-label="Uno más"
                          style={{ width: 36, height: 36, borderRadius: 9, border: 'none', background: 'var(--surface)', boxShadow: '0 1px 3px rgba(0,0,0,.08)', cursor: 'pointer', display: 'grid', placeItems: 'center', color: 'var(--ink)', fontSize: 20, fontWeight: 600, fontFamily: F }}>+</button>
                      </div>
                      <button onClick={toggleNote}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '10px 13px', borderRadius: 12, border: 'none', cursor: 'pointer', fontFamily: F, fontSize: 13, fontWeight: 700, background: item.comment || editing ? '#fdf1e1' : '#f4f3ef', color: item.comment || editing ? '#b45309' : 'var(--ink-3)' }}>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
                        {editing ? 'Listo' : item.comment ? 'Editar nota' : 'Nota'}
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>

            {/* Agregar más (en computador los productos ya están a la derecha) */}
            {isMobile && (
              <button onClick={() => setView('products')}
                style={{ width: '100%', marginTop: 10, padding: '15px', borderRadius: 16, border: '1.5px dashed #e3b06a', background: '#fffaf3', color: '#c06d00', fontFamily: F, fontSize: 15, fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><path d="M12 5v14M5 12h14"/></svg>
                Agregar productos
              </button>
            )}
          </>
        )}
      </div>
    </div>

      {/* Total + enviar: fijo abajo, siempre visible aunque haya muchos productos */}
      {cart.length > 0 && (
        <div style={{ flexShrink: 0, borderTop: '1px solid var(--line)', padding: '12px 2px 4px', background: 'var(--surface, #fff)' }}>
          {(discount > 0 || fee > 0) && (
            <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: F, fontSize: 13, color: 'var(--ink-3)', marginBottom: 4 }}>
              <span>Subtotal</span><span style={{ fontVariantNumeric: 'tabular-nums' }}>{clp(subtotal)}</span>
            </div>
          )}
          {fee > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: F, fontSize: 13, color: 'var(--ink-3)', marginBottom: 4 }}>
              <span>Delivery</span><span style={{ fontVariantNumeric: 'tabular-nums' }}>{clp(fee)}</span>
            </div>
          )}
          {discount > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: F, fontSize: 13, color: '#ef4444', marginBottom: 4 }}>
              <span>Descuento</span><span style={{ fontVariantNumeric: 'tabular-nums' }}>-{clp(discount)}</span>
            </div>
          )}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 10 }}>
            <span style={{ fontFamily: F, fontSize: 13.5, fontWeight: 600, color: 'var(--ink-3)' }}>Total · {cartCount} {cartCount === 1 ? 'producto' : 'productos'}</span>
            <span style={{ fontFamily: F, fontSize: 24, fontWeight: 800, color: 'var(--ink)', letterSpacing: '-.02em', fontVariantNumeric: 'tabular-nums' }}>{clp(total)}</span>
          </div>
          <button onClick={canSubmit ? submit : undefined}
            style={{
              width: '100%', padding: '15px', borderRadius: 16, border: 'none',
              background: canSubmit ? AMBER : '#d1d5db', color: canSubmit ? '#fff' : '#4b5563',
              fontFamily: F, fontSize: 16, fontWeight: 800, cursor: canSubmit ? 'pointer' : 'default',
              opacity: sending ? 0.6 : 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 9,
              boxShadow: canSubmit ? `0 10px 24px -12px ${AMBER}` : 'none',
            }}
          >
            {isMesa && !sending && <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 2 11 13"/><path d="M22 2l-7 20-4-9-9-4 20-7z"/></svg>}
            {sending ? 'Enviando...' : isMesa ? 'Enviar a cocina' : (canSchedule && scheduleOn && scheduleIso) ? 'Programar pedido' : 'Tomar pedido'}
          </button>
          {validationMsg && !sending && (
            <p style={{ fontFamily: F, fontSize: 12, color: '#ef4444', textAlign: 'center', marginTop: 6, marginBottom: 0 }}>{validationMsg}</p>
          )}
        </div>
      )}
    </div>
  )

  // ── PRODUCTS VIEW ──────────────────────────────────────────
  const productsPanel = (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
      {/* Selector de carta: este local vs la carta compartida de otro local. Se muestra
          apenas se sabe que hay carta compartida (tras cargar la config), con el botón de
          la otra carta deshabilitado hasta que termine de cargar (evita que "aparezca de
          repente" al final y mueva el layout). */}
      {sharedMenuRestId && (
        <div style={{ display: 'flex', gap: 6, flexShrink: 0, marginBottom: 10 }}>
          {([['self', (data.tenant as { name?: string }).name || 'Este local', true], ['shared', sharedMenuName || 'Otra carta', !!sharedData]] as ['self' | 'shared', string, boolean][]).map(([m, label, ready]) => (
            <button key={m} disabled={!ready} onClick={() => { if (!ready) return; setMenuSource(m); setActiveCat(null); setSearch('') }}
              style={{
                flex: 1, padding: '8px 6px', borderRadius: 8, fontFamily: F, fontSize: 12.5, fontWeight: 700, cursor: ready ? 'pointer' : 'default',
                border: menuSource === m ? `2px solid ${AMBER}` : '1.5px solid var(--line)',
                background: menuSource === m ? `${AMBER}12` : 'var(--surface)',
                color: menuSource === m ? AMBER : 'var(--ink-2)', opacity: ready ? 1 : 0.5,
                whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
              }}
            >{m === 'shared' && !sharedData ? 'Cargando carta…' : label}</button>
          ))}
        </div>
      )}
      {/* Search */}
      <div style={{ position: 'relative', marginBottom: 10, flexShrink: 0 }}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--ink-3)" strokeWidth="2" style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>
        <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Buscar producto..."
          style={{ width: '100%', padding: '9px 12px 9px 32px', borderRadius: 10, border: '1.5px solid var(--line)', background: 'var(--surface)', color: 'var(--ink)', fontFamily: F, fontSize: 13, outline: 'none', boxSizing: 'border-box' }} />
      </div>

      {/* Categories */}
      {!search && (
        <div ref={catScrollRef} style={{ display: 'flex', gap: 6, flexShrink: 0, marginBottom: 10, paddingBottom: 2, ...(isMobile ? { overflowX: 'auto', scrollbarWidth: 'none' } : { flexWrap: 'wrap' }) }}>
          <style>{`div::-webkit-scrollbar{display:none}`}</style>
          <button onClick={() => setActiveCat(null)}
            style={{
              padding: '6px 14px', borderRadius: 999, whiteSpace: 'nowrap', flexShrink: 0,
              fontFamily: F, fontSize: 14, fontWeight: 700, cursor: 'pointer',
              border: !activeCat ? `2px solid ${AMBER}` : '1.5px solid var(--line)',
              background: !activeCat ? `${AMBER}12` : 'var(--surface)',
              color: !activeCat ? AMBER : 'var(--ink-3)',
            }}
          >Todos</button>
          {visibleCats.map(c => (
            <button key={c.id} onClick={() => setActiveCat(c.id)}
              style={{
                padding: '6px 14px', borderRadius: 999, whiteSpace: 'nowrap', flexShrink: 0,
                fontFamily: F, fontSize: 14, fontWeight: 700, cursor: 'pointer',
                border: activeCat === c.id ? `2px solid ${AMBER}` : '1.5px solid var(--line)',
                background: activeCat === c.id ? `${AMBER}12` : 'var(--surface)',
                color: activeCat === c.id ? AMBER : 'var(--ink-3)',
              }}
            >{c.name}</button>
          ))}
        </div>
      )}

      {/* Product grid/list */}
      <div style={{ flex: 1, overflowY: 'auto' }}>
        {(activeCat ? visibleCats.filter(c => c.id === activeCat) : visibleCats).map(cat => {
          const catProducts = filtered.filter(p => p.category_id === cat.id)
          if (!catProducts.length) return null
          return (
            <div key={cat.id} style={{ marginBottom: 16 }}>
              {!activeCat && <div style={{ fontFamily: F, fontSize: 12, fontWeight: 700, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 8, paddingLeft: 2 }}>{cat.name}</div>}
              <div style={isMobile
                ? { display: 'flex', flexDirection: 'column', gap: 2 }
                : { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 8 }
              }>
                {catProducts.map(p => {
                  const qty = qtyMap.get(p.id) || 0
                  const hasModifiers = p.option_groups && p.option_groups.length > 0
                  const soldOut = !!p.is_sold_out
                  const onPick = () => { if (soldOut) return; hasModifiers ? setModProduct(p) : addToCart(p) }
                  return isMobile ? (
                    /* Mobile: lista compacta */
                    <button key={p.id} disabled={soldOut} onClick={onPick}
                      style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 10, border: 'none', background: qty > 0 ? `${AMBER}08` : 'transparent', cursor: soldOut ? 'not-allowed' : 'pointer', textAlign: 'left', fontFamily: F, width: '100%', contentVisibility: 'auto', containIntrinsicSize: '320px 68px', opacity: soldOut ? 0.6 : 1 }}>
                      {p.image_url && <img src={p.image_url} alt="" loading="lazy" decoding="async" style={{ width: 48, height: 48, borderRadius: 10, objectFit: 'cover', flexShrink: 0, filter: soldOut ? 'grayscale(1)' : undefined }} />}
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                          <span style={{ fontSize: 15, fontWeight: 600, color: 'var(--ink)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</span>
                          {soldOut && <span style={{ flexShrink: 0, fontSize: 9.5, fontWeight: 800, color: '#ef4444', background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: 5, padding: '1px 6px', letterSpacing: '.03em' }}>AGOTADO</span>}
                        </div>
                        <div style={{ fontSize: 14, fontWeight: 800, color: AMBER, fontFamily: F, fontVariantNumeric: 'tabular-nums' }}>{clp(p.price)}</div>
                      </div>
                      {!soldOut && (
                        <div style={{ width: 32, height: 32, borderRadius: 8, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: qty > 0 ? AMBER : 'var(--sunk)', color: qty > 0 ? '#fff' : 'var(--ink-3)', fontWeight: 800, fontSize: qty > 0 ? 13 : 16 }}>
                          {qty > 0 ? qty : '+'}
                        </div>
                      )}
                    </button>
                  ) : (
                    /* Desktop: card con foto grande */
                    <button key={p.id} disabled={soldOut} onClick={onPick}
                      style={{ display: 'flex', flexDirection: 'column', borderRadius: 12, border: qty > 0 ? `2px solid ${AMBER}` : '1.5px solid var(--line)', background: 'var(--surface)', cursor: soldOut ? 'not-allowed' : 'pointer', textAlign: 'left', fontFamily: F, overflow: 'hidden', position: 'relative', contentVisibility: 'auto', containIntrinsicSize: '180px 168px', opacity: soldOut ? 0.6 : 1 }}>
                      {/* Con foto: foto arriba. Sin foto: tarjeta limpia, solo nombre y precio (sin ícono de relleno). */}
                      {p.image_url && (
                        <img src={p.image_url} alt="" loading="lazy" decoding="async" style={{ width: '100%', height: 100, objectFit: 'cover', filter: soldOut ? 'grayscale(1)' : undefined }} />
                      )}
                      <div style={{ padding: p.image_url ? '8px 10px' : '12px 12px 11px', paddingRight: !p.image_url && qty > 0 ? 40 : undefined, flex: 1, display: 'flex', flexDirection: 'column' }}>
                        <div style={{ fontSize: p.image_url ? 13 : 14, fontWeight: 600, color: 'var(--ink)', lineHeight: 1.3, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' as any, overflow: 'hidden' }}>{p.name}</div>
                        <div style={{ marginTop: 'auto', paddingTop: 4, display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <span style={{ fontSize: 14, fontWeight: 800, color: AMBER, fontFamily: F, fontVariantNumeric: 'tabular-nums' }}>{clp(p.price)}</span>
                          {hasModifiers && !p.image_url && !soldOut && (
                            <span style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--ink-3)', background: 'var(--sunk)', border: '1px solid var(--line)', borderRadius: 99, padding: '1px 7px' }}>+ Opciones</span>
                          )}
                        </div>
                      </div>
                      {qty > 0 && !soldOut && (
                        <div style={{ position: 'absolute', top: 6, right: 6, width: 26, height: 26, borderRadius: 999, background: AMBER, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 900, fontSize: 12, boxShadow: '0 2px 6px rgba(0,0,0,.2)' }}>{qty}</div>
                      )}
                      {soldOut && (
                        <div style={{ position: 'absolute', top: 6, right: 6, padding: '2px 7px', borderRadius: 5, background: '#ef4444', color: '#fff', fontSize: 9.5, fontWeight: 800, letterSpacing: '.03em', boxShadow: '0 2px 6px rgba(0,0,0,.2)' }}>AGOTADO</div>
                      )}
                      {hasModifiers && p.image_url && !soldOut && (
                        <div style={{ position: 'absolute', top: 6, left: 6, padding: '2px 6px', borderRadius: 4, background: 'rgba(0,0,0,.5)', color: '#fff', fontSize: 9, fontWeight: 700 }}>+ Opciones</div>
                      )}
                    </button>
                  )
                })}
              </div>
            </div>
          )
        })}
      </div>

      {/* Bottom: "Listo" button (solo mobile, en desktop ambos paneles son visibles) */}
      {cartCount > 0 && isMobile && (
        <button onClick={() => setView('order')}
          style={{
            marginTop: 8, padding: '12px', borderRadius: 12, border: 'none', flexShrink: 0,
            background: AMBER, color: '#fff', fontFamily: F, fontSize: 14, fontWeight: 800,
            cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
          }}
        >
          Listo · {cartCount} {cartCount === 1 ? 'producto' : 'productos'}
        </button>
      )}
    </div>
  )

  // ── Layout ──────────────────────────────────────────────
  // Desktop: split (order left, products right)
  // Mobile: tabs
  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth < 768)
    check()
    window.addEventListener('resize', check)
    return () => window.removeEventListener('resize', check)
  }, [])

  // ── Modifiers Modal ──────────────────────────────────────
  const modifiersModal = modProduct && (() => {
    const groups = modProduct.option_groups ?? []
    return (
      <ModifiersOverlay product={modProduct} groups={groups} onAdd={(options, qty) => {
        addToCart(modProduct, qty, options)
        setModProduct(null)
      }} onClose={() => setModProduct(null)} />
    )
  })()

  // Cuentas por cliente: modal para renombrar un comensal (ej. "Cliente 2" → "Ana").
  const renameModal = renameSeat != null && (() => {
    const current = guestNames[String(renameSeat)] ?? ''
    return (
      <div onClick={() => setRenameSeat(null)} style={{ position: 'fixed', inset: 0, zIndex: 95, background: 'rgba(27,26,23,.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
        <div onClick={e => e.stopPropagation()} style={{ width: '100%', maxWidth: 340, background: 'var(--surface)', borderRadius: 16, border: '1px solid var(--line)', boxShadow: '0 16px 48px rgba(0,0,0,0.28)', padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ fontFamily: F, fontSize: 16, fontWeight: 800, color: 'var(--ink)' }}>Nombre del Cliente {renameSeat}</div>
          <input autoFocus defaultValue={current} placeholder={`Cliente ${renameSeat}`} maxLength={30}
            onKeyDown={e => { if (e.key === 'Enter') { setGuestName(renameSeat, (e.target as HTMLInputElement).value); setRenameSeat(null) } }}
            id="pqo-rename-guest" style={{ width: '100%', padding: '11px 12px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--sunk,var(--surface))', color: 'var(--ink)', fontFamily: F, fontSize: 14, outline: 'none', boxSizing: 'border-box' }} />
          <div style={{ display: 'flex', gap: 8 }}>
            <button onClick={() => { setGuestName(renameSeat, ''); setRenameSeat(null) }} style={{ flex: 1, padding: '10px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--surface)', color: 'var(--ink-2)', fontFamily: F, fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>Quitar nombre</button>
            <button onClick={() => { const el = document.getElementById('pqo-rename-guest') as HTMLInputElement | null; setGuestName(renameSeat, el?.value ?? ''); setRenameSeat(null) }} style={{ flex: 1, padding: '10px', borderRadius: 10, border: 'none', background: AMBER, color: '#fff', fontFamily: F, fontWeight: 800, fontSize: 13, cursor: 'pointer' }}>Guardar</button>
          </div>
        </div>
      </div>
    )
  })()

  if (!isMobile) {
    // Desktop split
    return (
      <div style={{ display: 'flex', gap: 12, flex: 1, minHeight: 0, height: '100%', position: 'relative' }}>
        <div style={{ width: 360, flexShrink: 0, display: 'flex', flexDirection: 'column', borderRadius: 14, border: '1px solid var(--line)', background: 'var(--surface)', padding: '14px 16px', overflow: 'hidden' }}>
          {orderPanel}
        </div>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', borderRadius: 14, border: '1px solid var(--line)', background: 'var(--surface)', padding: '14px 16px', overflow: 'hidden' }}>
          {productsPanel}
        </div>
        {modifiersModal}
        {renameModal}
      </div>
    )
  }

  // Mobile: tabs
  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
      {/* Pestañas arriba (debajo del encabezado): así abajo queda libre para "Enviar a cocina" */}
      <div role="tablist" style={{ display: 'flex', gap: 4, padding: 4, marginBottom: 12, borderRadius: 14, background: '#ebe9e4', flexShrink: 0 }}>
        {([['order', 'Pedido'], ['products', 'Productos']] as const).map(([v, label]) => {
          const on = view === v
          return (
            <button key={v} role="tab" aria-selected={on} onClick={() => setView(v)}
              style={{
                flex: 1, padding: '10px 8px', borderRadius: 11, border: 'none', cursor: 'pointer',
                fontFamily: F, fontSize: 14, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7,
                background: on ? '#fff' : 'transparent', color: on ? 'var(--ink)' : 'var(--ink-2)',
                boxShadow: on ? '0 1px 3px rgba(0,0,0,.1)' : 'none',
              }}
            >
              {label}
              {/* Cantidad como globito neutro (tipo notificación) */}
              {v === 'order' && cartCount > 0 && (
                <span aria-label={`${cartCount} productos`} style={{ minWidth: 20, height: 20, padding: '0 6px', borderRadius: 99, display: 'inline-grid', placeItems: 'center', boxSizing: 'border-box', fontSize: 11.5, fontWeight: 800, fontVariantNumeric: 'tabular-nums', lineHeight: 1, background: on ? '#ebe9e4' : '#fff', color: 'var(--ink)' }}>{cartCount}</span>
              )}
            </button>
          )
        })}
      </div>
      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
        {view === 'order' ? (
          <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', padding: '0 2px' }}>{orderPanel}</div>
        ) : (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0, padding: '0 2px' }}>
            {productsPanel}
          </div>
        )}
      </div>
      {modifiersModal}
      {renameModal}
    </div>
  )
}

// ── Modifiers Overlay ──────────────────────────────────────
function ModifiersOverlay({ product, groups, onAdd, onClose }: {
  product: StoreProduct
  groups: StoreProduct['option_groups']
  onAdd: (options: CartOption[], qty: number) => void
  onClose: () => void
}) {
  const [selected, setSelected] = useState<Record<string, string[]>>({})
  const [qty, setQty] = useState(1)

  const toggle = (gId: string, maxSelect: number, valueId: string) => {
    setSelected(prev => {
      const cur = prev[gId] ?? []
      if (cur.includes(valueId)) return { ...prev, [gId]: cur.filter(v => v !== valueId) }
      if (maxSelect === 1) return { ...prev, [gId]: [valueId] }
      if (cur.length < maxSelect) return { ...prev, [gId]: [...cur, valueId] }
      return prev
    })
  }
  // Preguntas repetibles (allow_repeat): la misma opción puede ir varias veces (− / +).
  const cambiar = (gId: string, maxSelect: number, valueId: string, delta: number) => {
    setSelected(prev => {
      const cur = [...(prev[gId] ?? [])]
      if (delta > 0) { if (cur.length >= maxSelect) return prev; cur.push(valueId) }
      else { const i = cur.lastIndexOf(valueId); if (i < 0) return prev; cur.splice(i, 1) }
      return { ...prev, [gId]: cur }
    })
  }

  const optionsFlat: CartOption[] = groups.flatMap(g => (selected[g.id] ?? []).map(vid => {
    const val = (g.values ?? []).find(v => v.id === vid)!
    return { group_id: g.id, group_name: g.name, value_id: vid, value: val.name, price_delta: val.price_delta, toteat_modifier_code: val.toteat_modifier_code ?? null }
  }))
  const unitPrice = product.price + optionsFlat.reduce((s, o) => s + o.price_delta, 0)
  // Un grupo OPCIONAL (is_required=false, min 0) se satisface con 0 selecciones.
  // Solo los requeridos exigen al menos 1 (o su min_select si es mayor). Antes se
  // usaba Math.max(1, min_select) para TODOS, lo que obligaba a elegir también en
  // los opcionales (ej. "Agrega una bebida" min 0) — la web sí lo hacía bien.
  const canAdd = groups.every(g => (selected[g.id]?.length ?? 0) >= (g.is_required ? Math.max(1, g.min_select) : g.min_select))

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 200, background: 'rgba(0,0,0,.5)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}
      onClick={onClose}>
      <div onClick={e => e.stopPropagation()} style={{ background: '#fff', borderRadius: 16, width: '100%', maxWidth: 400, maxHeight: '85vh', display: 'flex', flexDirection: 'column', boxShadow: '0 20px 60px rgba(0,0,0,.2)' }}>
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', padding: '16px 18px', borderBottom: '1px solid #d1d5db' }}>
          <div style={{ flex: 1, minWidth: 0, paddingRight: 12 }}>
            <h2 style={{ fontFamily: F, fontSize: 16, fontWeight: 800, color: '#111', margin: 0 }}>{product.name}</h2>
            {product.description && <p style={{ fontFamily: F, fontSize: 12, color: '#4b5563', margin: '2px 0 0' }}>{product.description}</p>}
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#4b5563', padding: 2 }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 6L6 18M6 6l12 12"/></svg>
          </button>
        </div>
        {/* Groups */}
        <div style={{ overflowY: 'auto', flex: 1, padding: '14px 18px', display: 'flex', flexDirection: 'column', gap: 14 }}>
          {groups.map(g => (
            <div key={g.id}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                <span style={{ fontFamily: F, fontSize: 14, fontWeight: 700, color: '#111' }}>{g.name}</span>
                {g.is_required && <span style={{ fontSize: 10, fontWeight: 700, color: '#ef4444', background: '#fef2f2', padding: '1px 6px', borderRadius: 4 }}>Requerido</span>}
                {g.max_select > 1 && <span style={{ fontSize: 11, color: '#4b5563' }}>{g.allow_repeat ? `${(selected[g.id] ?? []).length} de ${g.max_select}` : `Max ${g.max_select}`}</span>}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {g.allow_repeat && (g.values ?? []).map(v => {
                  const n = (selected[g.id] ?? []).filter(x => x === v.id).length
                  const lleno = (selected[g.id] ?? []).length >= g.max_select
                  const soldOut = v.is_sold_out === true
                  const b = (on: boolean): React.CSSProperties => ({ width: 30, height: 30, borderRadius: '50%', border: `1.5px solid ${AMBER}`, background: '#fff', color: AMBER, fontSize: 17, lineHeight: 1, cursor: on ? 'pointer' : 'default', opacity: on ? 1 : 0.3, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0 })
                  return (
                    <div key={v.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 8px 6px 10px', borderRadius: 8, border: n ? `2px solid ${AMBER}` : '1.5px solid #d1d5db', background: n ? `${AMBER}08` : '#fff', opacity: soldOut ? 0.6 : 1 }}>
                      <span style={{ flex: 1, fontFamily: F, fontSize: 13, color: '#111', textDecoration: soldOut ? 'line-through' : 'none' }}>{v.name}{v.price_delta !== 0 && <span style={{ fontFamily: MONO, fontSize: 12, color: '#4b5563' }}> {v.price_delta > 0 ? '+' : ''}{clp(v.price_delta)}</span>}</span>
                      {soldOut ? <span style={{ fontFamily: F, fontSize: 10.5, fontWeight: 800, color: '#ef4444', background: 'rgba(239,68,68,0.12)', borderRadius: 5, padding: '1px 6px' }}>Agotado</span> : (
                        <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <button type="button" aria-label={`Quitar ${v.name}`} disabled={!n} onClick={() => cambiar(g.id, g.max_select, v.id, -1)} style={b(n > 0)}>−</button>
                          <span style={{ minWidth: 14, textAlign: 'center', fontFamily: F, fontWeight: 800, fontSize: 14 }}>{n}</span>
                          <button type="button" aria-label={`Agregar ${v.name}`} disabled={lleno} onClick={() => cambiar(g.id, g.max_select, v.id, 1)} style={b(!lleno)}>+</button>
                        </span>
                      )}
                    </div>
                  )
                })}
                {!g.allow_repeat && (g.values ?? []).map(v => {
                  const checked = (selected[g.id] ?? []).includes(v.id)
                  const soldOut = v.is_sold_out === true
                  return (
                    <button key={v.id} disabled={soldOut} onClick={() => { if (!soldOut) toggle(g.id, g.max_select, v.id) }}
                      style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', borderRadius: 8, cursor: soldOut ? 'not-allowed' : 'pointer', textAlign: 'left', border: checked ? `2px solid ${AMBER}` : '1.5px solid #d1d5db', background: checked ? `${AMBER}08` : '#fff', opacity: soldOut ? 0.6 : 1 }}>
                      <span style={{ width: 16, height: 16, borderRadius: '50%', border: `2px solid ${checked ? AMBER : '#d1d5db'}`, background: checked ? AMBER : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                        {checked && <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#fff' }} />}
                      </span>
                      <span style={{ flex: 1, fontFamily: F, fontSize: 13, color: '#111', textDecoration: soldOut ? 'line-through' : 'none' }}>{v.name}</span>
                      {soldOut
                        ? <span style={{ fontFamily: F, fontSize: 10.5, fontWeight: 800, color: '#ef4444', background: 'rgba(239,68,68,0.12)', borderRadius: 5, padding: '1px 6px' }}>Agotado</span>
                        : (v.price_delta !== 0 && <span style={{ fontFamily: MONO, fontSize: 12, color: '#4b5563' }}>{v.price_delta > 0 ? '+' : ''}{clp(v.price_delta)}</span>)}
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
        {/* Footer */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 18px', borderTop: '1px solid #d1d5db' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button onClick={() => setQty(q => Math.max(1, q - 1))} style={{ width: 30, height: 30, borderRadius: 8, border: '1px solid #d1d5db', background: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, color: '#4b5563' }}>−</button>
            <span style={{ width: 24, textAlign: 'center', fontFamily: F, fontWeight: 800, fontSize: 15 }}>{qty}</span>
            <button onClick={() => setQty(q => q + 1)} style={{ width: 30, height: 30, borderRadius: 8, border: '1px solid #d1d5db', background: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, color: '#4b5563' }}>+</button>
          </div>
          <button onClick={() => { if (canAdd) onAdd(optionsFlat, qty) }} disabled={!canAdd}
            style={{ flex: 1, padding: '11px', borderRadius: 10, border: 'none', fontFamily: F, fontSize: 14, fontWeight: 800, cursor: canAdd ? 'pointer' : 'default', background: canAdd ? AMBER : '#d1d5db', color: canAdd ? '#fff' : '#4b5563' }}>
            {canAdd ? `Agregar — ${clp(unitPrice * qty)}` : 'Selecciona una opcion'}
          </button>
        </div>
      </div>
    </div>
  )
}
