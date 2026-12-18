'use client'

import { useState, useEffect, useCallback } from 'react'
import type { PaymentMethodConfig } from '@/lib/ecommerce/config'

interface PedidosCfg {
  autoDeliverPickup?: boolean
  quickSaleAskName?: boolean
  sellsMenuFromRestaurantId?: string | null
  crossMenuAttributeToOwner?: boolean
  uberEnabled?: boolean
  pedidosyaEnabled?: boolean
  customerAbsorbsSurcharge?: boolean
  alertOpenOrdersOnClose?: boolean
  mesaReadyButton?: boolean
  uberEatsAutoAccept?: boolean
  prepAlertMinutes?: number
  boardView?: 'list' | 'grouped'
  scheduledOrdersEnabled?: boolean
  scheduleMaxDaysAhead?: number
  posPerClientEnabled?: boolean
}

function PosToggle({ checked, disabled, onChange }: { checked: boolean; disabled?: boolean; onChange: () => void }) {
  return (
    <button role="switch" aria-checked={checked} disabled={disabled} onClick={onChange}
      style={{ flexShrink: 0, width: 48, height: 28, borderRadius: 999, border: 'none', cursor: disabled ? 'wait' : 'pointer', background: checked ? 'var(--amber)' : 'var(--line)', position: 'relative', transition: 'background .2s', opacity: disabled ? 0.6 : 1 }}>
      <span style={{ position: 'absolute', top: 3, left: checked ? 23 : 3, width: 22, height: 22, borderRadius: '50%', background: '#fff', transition: 'left .2s', boxShadow: '0 1px 3px rgba(0,0,0,.3)' }} />
    </button>
  )
}

function MinutesRow({ title, desc, value, disabled, onInput, onCommit }: { title: string; desc: string; value: string; disabled?: boolean; onInput: (v: string) => void; onCommit: () => void }) {
  const active = (parseInt(value, 10) || 0) > 0
  return (
    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, background: 'var(--sunk)', border: `1px solid ${active ? 'var(--amber)' : 'var(--line)'}`, borderRadius: 14, padding: '14px 16px' }}>
      <div style={{ flex: 1 }}>
        <div style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--ink)' }}>{title}</div>
        <div style={{ fontSize: '0.76rem', color: 'var(--ink-2)', lineHeight: 1.5, marginTop: 3 }}>{desc}</div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
        <input
          type="number" inputMode="numeric" min={0} max={600}
          value={value} disabled={disabled}
          onChange={(e) => onInput(e.target.value.replace(/\D/g, ''))}
          onBlur={onCommit}
          onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
          style={{ width: 64, textAlign: 'right', padding: '8px 10px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--surface)', fontSize: 15, fontFamily: 'var(--mono)', fontWeight: 700, color: 'var(--ink)', outline: 'none' }}
        />
        <span style={{ fontSize: '0.8rem', color: 'var(--ink-2)', fontWeight: 600 }}>min</span>
      </div>
    </div>
  )
}

function ToggleRow({ title, desc, checked, disabled, onChange }: { title: string; desc: string; checked: boolean; disabled?: boolean; onChange: () => void }) {
  return (
    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, background: 'var(--sunk)', border: `1px solid ${checked ? 'var(--amber)' : 'var(--line)'}`, borderRadius: 14, padding: '14px 16px' }}>
      <div style={{ flex: 1 }}>
        <div style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--ink)' }}>{title}</div>
        <div style={{ fontSize: '0.76rem', color: 'var(--ink-2)', lineHeight: 1.5, marginTop: 3 }}>{desc}</div>
      </div>
      <PosToggle checked={checked} disabled={disabled} onChange={onChange} />
    </div>
  )
}

export default function PosConfigPedidosPanel({ restaurantId, title, onBack }: { restaurantId: string; title?: string; onBack?: () => void; onDone?: () => void }) {
  const [pedidos,   setPedidos]   = useState<PedidosCfg>({})
  const [posMode,   setPosMode]   = useState(false)
  const [showDesc,  setShowDesc]  = useState(false)
  const [savingPed, setSavingPed] = useState(false)
  const [prepMin,   setPrepMin]   = useState('60')
  const [readyMin,  setReadyMin]  = useState('30')
  const [daysAhead, setDaysAhead] = useState('')     // días de anticipación para programar (vacío = default)
  const [defDays,   setDefDays]   = useState(7)      // valor por defecto si no se definió uno propio
  const [methods, setMethods] = useState<PaymentMethodConfig[]>([])
  const [sharkposEnabled, setSharkposEnabled] = useState(false)
  const [uberEatsEnabled, setUberEatsEnabled] = useState(false)
  const [savingMethods, setSavingMethods] = useState(false)
  // Logo/branding de la boleta (SharkPOS, se guarda 1 vez por RUT).
  const [brandHasLogo, setBrandHasLogo] = useState(false)
  const [brandMsg, setBrandMsg] = useState('')
  const [restaurantLogoUrl, setRestaurantLogoUrl] = useState<string | null>(null)
  const [savingBrand, setSavingBrand] = useState(false)
  const [brandNote, setBrandNote] = useState('')
  // Locales del dueño (para "este local también vende la carta de…").
  const [ownerRestaurants, setOwnerRestaurants] = useState<{ id: string; name: string; branchName?: string | null }[]>([])
  useEffect(() => {
    let alive = true
    fetch('/api/panel/me').then(r => r.ok ? r.json() : null).then(d => {
      if (alive && Array.isArray(d?.restaurants)) setOwnerRestaurants(d.restaurants.map((r: { id: string; name: string; branchName?: string | null }) => ({ id: r.id, name: r.name, branchName: r.branchName })))
    }).catch(() => {})
    return () => { alive = false }
  }, [])

  const loadPedidos = useCallback(async () => {
    if (!restaurantId) return
    try {
      const r = await fetch(`/api/panel/ecommerce/pos-orders/settings?restaurantId=${restaurantId}`)
      const d = await r.json()
      if (r.ok && d.config) {
        setPedidos(d.config)
        setPrepMin(String(typeof d.config.prepAlertMinutes === 'number' ? d.config.prepAlertMinutes : 60))
        setReadyMin(String(typeof d.config.readyAlertMinutes === 'number' ? d.config.readyAlertMinutes : 30))
        const dflt = typeof d.posScheduleDefaultDays === 'number' ? d.posScheduleDefaultDays : 7
        setDefDays(dflt)
        // El input muestra el valor efectivo: el propio del POS si está definido, si no el default.
        setDaysAhead(String(typeof d.config.scheduleMaxDaysAhead === 'number' ? d.config.scheduleMaxDaysAhead : dflt))
        if (typeof d.posModeEffective === 'boolean') setPosMode(d.posModeEffective)
        if (typeof d.posShowDescriptions === 'boolean') setShowDesc(d.posShowDescriptions)
      }
      if (r.ok && Array.isArray(d.paymentMethods)) setMethods(d.paymentMethods)
      if (r.ok && typeof d.sharkposEnabled === 'boolean') setSharkposEnabled(d.sharkposEnabled)
      if (r.ok && typeof d.uberEatsEnabled === 'boolean') setUberEatsEnabled(d.uberEatsEnabled)
    } catch { /* noop */ }
  }, [restaurantId])

  // Carga el estado del branding solo si el local emite boletas por SharkPOS.
  useEffect(() => {
    if (!restaurantId || !sharkposEnabled) return
    let alive = true
    fetch(`/api/pos/boleta-branding?restaurantId=${restaurantId}`)
      .then(r => r.ok ? r.json() : null)
      .then(d => {
        if (!alive || !d) return
        setBrandHasLogo(!!d.hasLogo)
        setBrandMsg(typeof d.message === 'string' ? d.message : '')
        setRestaurantLogoUrl(d.restaurantLogoUrl || null)
      })
      .catch(() => {})
    return () => { alive = false }
  }, [restaurantId, sharkposEnabled])

  const postBranding = useCallback(async (payload: Record<string, unknown>, okNote: string) => {
    if (!restaurantId) return
    setSavingBrand(true); setBrandNote('')
    try {
      const r = await fetch('/api/pos/boleta-branding', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ restaurantId, ...payload }),
      })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) { setBrandNote(d?.error || 'No se pudo guardar.'); return }
      if (typeof d.hasLogo === 'boolean') setBrandHasLogo(d.hasLogo)
      setBrandNote(okNote)
    } catch { setBrandNote('Error de red.') }
    finally { setSavingBrand(false) }
  }, [restaurantId])

  const onUploadLogo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (file.size > 3_000_000) { setBrandNote('Imagen muy pesada (máx 3 MB).'); return }
    const reader = new FileReader()
    reader.onload = () => postBranding({ logoBase64: String(reader.result) }, 'Logo subido ✓')
    reader.onerror = () => setBrandNote('No se pudo leer el archivo.')
    reader.readAsDataURL(file)
  }

  const setMethodAt = (i: number, patch: Partial<PaymentMethodConfig>) => setMethods(ms => ms.map((m, idx) => idx === i ? { ...m, ...patch } : m))
  const addMethod = () => setMethods(ms => [...ms, { key: '', label: '', emitsFiscal: false }])
  const removeMethod = (i: number) => setMethods(ms => ms.filter((_, idx) => idx !== i))
  const saveMethods = async () => {
    if (!restaurantId) return
    const clean = methods.map(m => ({ ...m, label: (m.label || '').trim() })).filter(m => m.label)
    if (!clean.length) return
    setSavingMethods(true)
    try {
      const r = await fetch('/api/panel/ecommerce/pos-orders/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ restaurantId, config: { paymentMethods: clean } }) })
      const d = await r.json().catch(() => ({}))
      if (r.ok && Array.isArray(d.config?.paymentMethods)) setMethods(d.config.paymentMethods)
    } catch { /* noop */ }
    setSavingMethods(false)
  }
  useEffect(() => { loadPedidos() }, [loadPedidos])

  const saveMinutes = async (field: 'prepAlertMinutes' | 'readyAlertMinutes', raw: string, setRaw: (s: string) => void) => {
    if (!restaurantId) return
    const n = Math.min(600, Math.max(0, parseInt(raw, 10) || 0))
    setRaw(String(n))
    setPedidos(p => ({ ...p, [field]: n }))
    setSavingPed(true)
    try {
      await fetch('/api/panel/ecommerce/pos-orders/settings', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ restaurantId, config: { [field]: n } }),
      })
    } catch { /* noop */ }
    setSavingPed(false)
  }

  const saveDaysAhead = async () => {
    if (!restaurantId) return
    const n = Math.min(60, Math.max(0, parseInt(daysAhead, 10) || 0))
    setDaysAhead(String(n))
    setPedidos(p => ({ ...p, scheduleMaxDaysAhead: n }))
    setSavingPed(true)
    try {
      await fetch('/api/panel/ecommerce/pos-orders/settings', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ restaurantId, config: { scheduleMaxDaysAhead: n } }),
      })
    } catch { /* noop */ }
    setSavingPed(false)
  }

  const updatePedidos = async (patch: Partial<PedidosCfg & { posMode?: boolean }>) => {
    if (!restaurantId) return
    if (typeof patch.posMode === 'boolean') setPosMode(patch.posMode)
    else setPedidos(p => ({ ...p, ...patch }))
    setSavingPed(true)
    try {
      await fetch('/api/panel/ecommerce/pos-orders/settings', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ restaurantId, config: patch }),
      })
    } catch { /* noop */ }
    setSavingPed(false)
  }

  const updateShowDesc = async (v: boolean) => {
    if (!restaurantId) return
    setShowDesc(v); setSavingPed(true)
    try {
      const r = await fetch('/api/panel/ecommerce/pos-orders/settings', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ restaurantId, posShowDescriptions: v }),
      })
      if (!r.ok) setShowDesc(!v)
    } catch { setShowDesc(!v) }
    setSavingPed(false)
  }

  return (
    <div className="pos-scroll">
      <div style={{ padding: '20px 16px 48px', maxWidth: 520, margin: '0 auto', width: '100%' }}>
        {title && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 20 }}>
            {onBack && <button onClick={onBack} style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '5px 10px', border: '1px solid var(--line)', borderRadius: 10, background: 'var(--sunk)', cursor: 'pointer', color: 'var(--ink-2)', fontFamily: 'var(--sans)', fontSize: '0.82rem', fontWeight: 600, flexShrink: 0 }}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="M15 18l-6-6 6-6"/></svg></button>}
            <p className="pos-inner-title" style={{ margin: 0 }}>{title}</p>
          </div>
        )}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>

          {/* Vista del tablero */}
          {(() => {
            const bv = pedidos.boardView === 'grouped' ? 'grouped' : 'list'
            const opts: { key: 'list' | 'grouped'; title: string; desc: string }[] = [
              { key: 'list', title: 'Lista', desc: 'Todos los pedidos corridos, sin agrupar.' },
              { key: 'grouped', title: 'Agrupado por estado', desc: 'Separados en Aceptado · Preparación · Listo · Reparto, con las mesas activas arriba.' },
            ]
            return (
              <div style={{ background: 'var(--sunk)', border: '1px solid var(--line)', borderRadius: 14, padding: '14px 16px' }}>
                <div style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--ink)', marginBottom: 2 }}>Vista del tablero</div>
                <div style={{ fontSize: '0.78rem', color: 'var(--ink-3)', marginBottom: 12 }}>Cómo se muestran los pedidos en «Todos» y «Pedidos».</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  {opts.map(({ key, title, desc }) => {
                    const on = bv === key
                    return (
                      <button key={key} type="button" disabled={savingPed || on} onClick={() => updatePedidos({ boardView: key })}
                        style={{
                          flex: 1, textAlign: 'left', padding: '10px 12px', borderRadius: 10, cursor: savingPed ? 'wait' : 'pointer',
                          border: on ? '2px solid var(--amber)' : '1.5px solid var(--line)',
                          background: on ? 'rgba(245,158,11,.08)' : 'var(--surface)',
                        }}>
                        <div style={{ fontWeight: 700, fontSize: '0.82rem', color: on ? 'var(--amber)' : 'var(--ink)' }}>{title}</div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--ink-3)', marginTop: 2, lineHeight: 1.3 }}>{desc}</div>
                      </button>
                    )
                  })}
                </div>
              </div>
            )
          })()}

          {/* Programar pedidos tomados (Nuevo pedido) */}
          {(() => {
            const schedOn = pedidos.scheduledOrdersEnabled !== false
            const usesOwn = typeof pedidos.scheduleMaxDaysAhead === 'number'
            const daysN = parseInt(daysAhead, 10) || 0
            const daysTxt = daysN === 0 ? 'solo hoy' : daysN === 1 ? 'hoy y mañana' : `hasta ${daysN} días`
            return (
              <div style={{ background: 'var(--sunk)', border: `1px solid ${schedOn ? 'var(--amber)' : 'var(--line)'}`, borderRadius: 14, padding: '14px 16px' }}>
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--ink)' }}>Programar pedidos</div>
                    <div style={{ fontSize: '0.76rem', color: 'var(--ink-2)', lineHeight: 1.5, marginTop: 3 }}>En «Nuevo pedido» (delivery/retiro) aparece «Programar para después»: el cliente dice a qué hora lo quiere y el pedido entra a cocina y al POS solo a esa hora, descontando el tiempo de preparación.</div>
                  </div>
                  <PosToggle checked={schedOn} disabled={savingPed} onChange={() => updatePedidos({ scheduledOrdersEnabled: !schedOn })} />
                </div>
                {schedOn && (
                  <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--line)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontWeight: 700, fontSize: '0.84rem', color: 'var(--ink)' }}>Días de anticipación</div>
                        <div style={{ fontSize: '0.74rem', color: 'var(--ink-2)', lineHeight: 1.5, marginTop: 2 }}>Hasta cuántos días hacia adelante se puede programar. 0 = solo hoy, 1 = hoy y mañana, etc. Ahora: <b>{daysTxt}</b>.{!usesOwn ? ` (por defecto: ${defDays})` : ''}</div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                        <input
                          type="number" inputMode="numeric" min={0} max={60}
                          value={daysAhead} disabled={savingPed}
                          onChange={(e) => setDaysAhead(e.target.value.replace(/\D/g, ''))}
                          onBlur={saveDaysAhead}
                          onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
                          style={{ width: 60, textAlign: 'right', padding: '8px 10px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--surface)', fontSize: 15, fontFamily: 'var(--mono)', fontWeight: 700, color: 'var(--ink)', outline: 'none' }}
                        />
                        <span style={{ fontSize: '0.8rem', color: 'var(--ink-2)', fontWeight: 600 }}>días</span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )
          })()}

          <ToggleRow title="Gestionar todos los pedidos del POS" desc="Activado: el tablero se alimenta SOLO de pedidos que envía tu POS (Toteat) y NO trae los de ecommerce ni manuales (evita duplicados)." checked={posMode} disabled={savingPed} onChange={() => updatePedidos({ posMode: !posMode })} />
          {([
            { key: 'autoDeliverPickup' as const, title: 'Auto-entregar retiro', desc: 'Los pedidos de retiro pasan a «Entregado» al marcarlos «Listo».' },
            { key: 'quickSaleAskName' as const, title: 'Pedir nombre en venta rápida', desc: 'En la venta rápida del POS muestra un campo (opcional) para el nombre del cliente. Si se deja vacío, se nombra «Venta rápida #N».' },
            { key: 'uberEnabled'          as const, title: 'Solicitar Uber Direct',  desc: 'Muestra el botón Uber en las tarjetas. Desactívalo si no usas Uber.' },
            { key: 'pedidosyaEnabled'     as const, title: 'Solicitar PedidosYa',    desc: 'Muestra el botón PedidosYa en las tarjetas. Desactívalo si no lo usas.' },
            { key: 'customerAbsorbsSurcharge' as const, title: 'Cliente paga cargo de servicio', desc: 'El cargo de la plataforma se suma al despacho que paga el cliente.' },
            { key: 'alertOpenOrdersOnClose' as const, title: 'Avisar pedidos abiertos al cerrar caja', desc: 'Al cerrar la caja, si hay pedidos sin entregar, el POS los muestra y deja entregarlos ahí mismo antes de cerrar.' },
            { key: 'mesaReadyButton' as const, title: 'Botón «Listo» en las tarjetas', desc: 'Muestra el botón «Listo» en las tarjetas de pedidos en preparación (mesas, retiro y delivery) como señal a cocina. En mesas no cambia el estado (la mesa se cierra al cobrar); en retiro y delivery avanza el pedido a «Listo». Desactivado: no se muestra el botón en ninguna tarjeta.' },
            ...(uberEatsEnabled ? [{ key: 'uberEatsAutoAccept' as const, title: 'Auto-aceptar pedidos de Uber Eats', desc: 'Activado: los pedidos de Uber Eats se aceptan solos al entrar. Desactívalo para aceptarlos o rechazarlos a mano desde el tablero.' }] : []),
          ] as { key: keyof PedidosCfg; title: string; desc: string }[]).map(({ key, title, desc }) => {
            const checked = key === 'uberEnabled' || key === 'pedidosyaEnabled' || key === 'uberEatsAutoAccept' ? pedidos[key] !== false : !!pedidos[key]
            return <ToggleRow key={key} title={title} desc={desc} checked={checked} disabled={savingPed} onChange={() => updatePedidos({ [key]: !checked })} />
          })}
          <ToggleRow title="Mostrar descripción de productos" desc="En «Tomar pedidos» muestra la descripción debajo del nombre de cada producto." checked={showDesc} disabled={savingPed} onChange={() => updateShowDesc(!showDesc)} />
          <ToggleRow title="Cuentas por cliente en mesas" desc="Permite comandar cada producto a un cliente (nº o nombre) dentro de la mesa y, al imprimir precuenta de garzón, separar las cuentas por cliente o por productos." checked={!!pedidos.posPerClientEnabled} disabled={savingPed} onChange={() => updatePedidos({ posPerClientEnabled: !pedidos.posPerClientEnabled })} />

          {/* Vender también la carta de otro local del dueño */}
          {ownerRestaurants.length > 1 && (
            <div style={{ padding: '12px 0', borderTop: '1px solid var(--line)' }}>
              <div style={{ fontFamily: 'var(--sans)', fontSize: '0.9rem', fontWeight: 700, color: 'var(--ink)' }}>Este local también vende productos de</div>
              <div style={{ fontSize: '0.78rem', color: 'var(--ink-3)', margin: '2px 0 8px', lineHeight: 1.4 }}>Habilita la carta completa de otro de tus locales. En «Nuevo pedido» y en las mesas podrás elegir entre la carta de este local y la compartida.</div>
              <select
                value={pedidos.sellsMenuFromRestaurantId ?? ''}
                disabled={savingPed}
                onChange={e => updatePedidos({ sellsMenuFromRestaurantId: e.target.value || null, ...(e.target.value ? {} : { crossMenuAttributeToOwner: false }) })}
                style={{ width: '100%', padding: '10px 12px', background: 'var(--adm-input, var(--surface))', border: '1px solid var(--line)', borderRadius: 8, fontFamily: 'var(--sans)', fontSize: '0.85rem', color: 'var(--ink)', outline: 'none', boxSizing: 'border-box', cursor: 'pointer' }}
              >
                <option value="">Ninguna (solo la carta de este local)</option>
                {ownerRestaurants.filter(r => r.id !== restaurantId).map(r => (
                  <option key={r.id} value={r.id}>{r.branchName || r.name}</option>
                ))}
              </select>
              {pedidos.sellsMenuFromRestaurantId && (
                <div style={{ marginTop: 6 }}>
                  <ToggleRow
                    title="Esas ventas van a la marca dueña de la carta"
                    desc="Activado: los productos vendidos de la carta compartida cuentan en el reporte del local DUEÑO de esa carta (no en el de este local). Desactivado: cuentan en este local."
                    checked={!!pedidos.crossMenuAttributeToOwner}
                    disabled={savingPed}
                    onChange={() => updatePedidos({ crossMenuAttributeToOwner: !pedidos.crossMenuAttributeToOwner })}
                  />
                </div>
              )}
            </div>
          )}

          {/* Alertas de retiro */}
          <MinutesRow
            title="Alerta de retiro en preparación"
            desc="Avisa con un modal si un pedido de retiro lleva demasiado tiempo «En preparación». 0 = desactivado."
            value={prepMin} disabled={savingPed}
            onInput={setPrepMin} onCommit={() => saveMinutes('prepAlertMinutes', prepMin, setPrepMin)}
          />
          <MinutesRow
            title="Alerta de retiro sin retirar"
            desc="Avisa si un retiro lleva demasiado tiempo «Listo» sin que el cliente lo retire (sugiere llamarlo). 0 = desactivado."
            value={readyMin} disabled={savingPed}
            onInput={setReadyMin} onCommit={() => saveMinutes('readyAlertMinutes', readyMin, setReadyMin)}
          />

          {/* Métodos de pago */}
          <div style={{ marginTop: 10 }}>
            <div style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--ink)', marginBottom: 4 }}>Métodos de pago</div>
            <div style={{ fontSize: '0.76rem', color: 'var(--ink-2)', lineHeight: 1.5, marginBottom: 10 }}>
              {sharkposEnabled
                ? 'Agrega o quita métodos. «Emite documento fiscal» = al cobrar con ese método se emite la boleta.'
                : '«Emite documento fiscal» solo tiene efecto cuando el local tiene la boleta electrónica configurada.'}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {methods.map((m, i) => (
                <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'var(--sunk)', border: '1px solid var(--line)', borderRadius: 14, padding: '12px 14px' }}>
                  {m.key && <span title={`Medio: ${m.key}`} style={{ flexShrink: 0, fontSize: '0.64rem', fontWeight: 700, color: 'var(--ink-3)', fontFamily: 'var(--mono)', padding: '3px 7px', background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 6, maxWidth: 110, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.key}</span>}
                  <input value={m.label} onChange={e => setMethodAt(i, { label: e.target.value })} placeholder="Nombre del método"
                    style={{ flex: 1, minWidth: 0, padding: '8px 10px', borderRadius: 8, border: '1px solid var(--line)', background: 'var(--surface)', color: 'var(--ink)', fontSize: '0.88rem' }} />
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexShrink: 0 }}>
                    <span style={{ fontSize: '0.72rem', color: 'var(--ink-2)', fontWeight: 600, maxWidth: 88, lineHeight: 1.2 }}>Emite documento fiscal</span>
                    <PosToggle checked={m.emitsFiscal} onChange={() => setMethodAt(i, { emitsFiscal: !m.emitsFiscal })} />
                  </div>
                  <button type="button" aria-label="Eliminar método" onClick={() => removeMethod(i)}
                    style={{ flexShrink: 0, width: 32, height: 32, borderRadius: 8, border: '1px solid var(--line)', background: 'var(--surface)', color: '#dc2626', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2m2 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/></svg>
                  </button>
                </div>
              ))}
              <div style={{ display: 'flex', gap: 10 }}>
                <button type="button" onClick={addMethod} style={{ flex: 1, padding: '10px', borderRadius: 10, border: '1px dashed var(--line)', background: 'var(--surface)', color: 'var(--ink-2)', fontWeight: 700, fontSize: '0.85rem', cursor: 'pointer' }}>+ Agregar método</button>
                <button type="button" disabled={savingMethods} onClick={saveMethods} style={{ flex: 1, padding: '10px', borderRadius: 10, border: 'none', background: 'var(--amber)', color: '#fff', fontWeight: 700, fontSize: '0.85rem', cursor: savingMethods ? 'wait' : 'pointer', opacity: savingMethods ? 0.6 : 1 }}>{savingMethods ? 'Guardando…' : 'Guardar métodos'}</button>
              </div>
            </div>
          </div>

          {/* Logo en la boleta (SharkPOS) */}
          {sharkposEnabled && (
            <div style={{ marginTop: 10 }}>
              <div style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--ink)', marginBottom: 4 }}>Logo en la boleta</div>
              <div style={{ fontSize: '0.76rem', color: 'var(--ink-2)', lineHeight: 1.5, marginBottom: 10 }}>
                El logo aparece en la boleta impresa y en la que ve el cliente. Se guarda una vez; también se aplica a las boletas ya emitidas al re-descargarlas.
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12, background: 'var(--sunk)', border: '1px solid var(--line)', borderRadius: 14, padding: '12px 14px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ fontSize: '0.82rem', fontWeight: 700, color: brandHasLogo ? '#16a34a' : 'var(--ink-2)' }}>
                    {brandHasLogo ? '● Logo configurado' : '○ Sin logo'}
                  </span>
                  {restaurantLogoUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={restaurantLogoUrl} alt="Logo del local" style={{ height: 34, width: 'auto', marginLeft: 'auto', borderRadius: 6, background: '#fff', padding: 2, objectFit: 'contain' }} />
                  )}
                </div>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  {restaurantLogoUrl && (
                    <button type="button" disabled={savingBrand} onClick={() => postBranding({ useExistingLogo: true }, 'Logo del local aplicado ✓')}
                      style={{ flex: 1, minWidth: 150, padding: '10px', borderRadius: 10, border: 'none', background: 'var(--amber)', color: '#fff', fontWeight: 700, fontSize: '0.85rem', cursor: savingBrand ? 'wait' : 'pointer', opacity: savingBrand ? 0.6 : 1 }}>
                      Usar el logo del local
                    </button>
                  )}
                  <label style={{ flex: 1, minWidth: 150, padding: '10px', borderRadius: 10, border: '1px dashed var(--line)', background: 'var(--surface)', color: 'var(--ink-2)', fontWeight: 700, fontSize: '0.85rem', cursor: 'pointer', textAlign: 'center' }}>
                    Subir otro logo
                    <input type="file" accept="image/png,image/jpeg,image/webp" onChange={onUploadLogo} style={{ display: 'none' }} />
                  </label>
                  {brandHasLogo && (
                    <button type="button" disabled={savingBrand} onClick={() => postBranding({ removeLogo: true }, 'Logo quitado')}
                      style={{ flexShrink: 0, padding: '10px 14px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--surface)', color: '#dc2626', fontWeight: 700, fontSize: '0.85rem', cursor: savingBrand ? 'wait' : 'pointer' }}>
                      Quitar
                    </button>
                  )}
                </div>
                <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end' }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: '0.72rem', color: 'var(--ink-2)', fontWeight: 600, marginBottom: 4 }}>Mensaje bajo el total (opcional)</div>
                    <input value={brandMsg} onChange={e => setBrandMsg(e.target.value)} maxLength={200} placeholder="¡Gracias por tu compra!"
                      style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid var(--line)', background: 'var(--surface)', color: 'var(--ink)', fontSize: '0.88rem' }} />
                  </div>
                  <button type="button" disabled={savingBrand} onClick={() => postBranding({ message: brandMsg }, 'Mensaje guardado ✓')}
                    style={{ flexShrink: 0, padding: '10px 14px', borderRadius: 10, border: 'none', background: 'var(--amber)', color: '#fff', fontWeight: 700, fontSize: '0.85rem', cursor: savingBrand ? 'wait' : 'pointer', opacity: savingBrand ? 0.6 : 1 }}>
                    Guardar
                  </button>
                </div>
                {brandNote && <div style={{ fontSize: '0.78rem', color: 'var(--ink-2)' }}>{brandNote}</div>}
              </div>
            </div>
          )}

        </div>
      </div>
    </div>
  )
}
