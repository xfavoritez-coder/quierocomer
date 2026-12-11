'use client'

import { useEffect, useRef, useState } from 'react'
import { usePosRestaurant } from '../lib/usePosRestaurant'
import { usePosEmbed } from '../lib/posEmbed'
import { supabase } from '@/lib/supabase'
import { getIminAutoPrint, getIminAutoPrintSince, iminPrintKitchenComanda } from '@/lib/pos/iminPrint'
import type { KitchenComandaPayload } from '@/lib/pos/bridge'

// Impresión AUTOMÁTICA de comandas de tienda online en la impresora iMin
// integrada, SIN necesidad de dejar abierta la pantalla de «Pedidos» de tienda
// online. Se monta en el layout del POS → activo en todas las pantallas del POS.
//
// Solo actúa en el equipo que el local marcó como «este equipo imprime»
// (flag por dispositivo, ver iminPrint.setIminAutoPrint) y cuando el local está
// en modo iMin + automático. Debe encenderse en UN SOLO equipo para no duplicar.
//
// Reutiliza la cola del agente (/api/print/queue) + ack (/api/print/ack): mismo
// conjunto de pedidos y el MISMO dedup server-side (printedAt) que usa el agente
// de Windows. El SDK iMin es por texto, así que construimos la comanda de cocina
// estructurada (no ESC/POS crudo) con iminPrintKitchenComanda.

type QueueEntry = {
  id: string; orderNumber?: number | null; orderType?: string
  customerName?: string | null; customerPhone?: string | null
  deliveryAddress?: string | null; items?: unknown; customerNote?: string | null
  createdAt?: string; escpos?: string
}
type StoreCfg = { printToken?: string | null; printTransport?: string; printMode?: string; printPaperWidth?: number }

function buildComanda(o: QueueEntry): KitchenComandaPayload {
  const rawItems = Array.isArray(o.items) ? (o.items as Record<string, unknown>[]) : []
  const items = rawItems.map((it) => ({
    quantity: Number(it.quantity) || 1,
    dish_name: String(it.dishName || it.name || 'Producto'),
    modifiers: Array.isArray(it.selectedOptions)
      ? (it.selectedOptions as Record<string, unknown>[]).filter((op) => op && op.optionName).map((op) => ({ name: String(op.optionName), price_adjustment: 0 }))
      : Array.isArray(it.options)
        ? (it.options as unknown[]).filter(Boolean).map((v) => ({ name: String(v), price_adjustment: 0 }))
        : [],
    note: (typeof it.comment === 'string' && it.comment) || (typeof it.note === 'string' && it.note) || (typeof (it as { notes?: unknown }).notes === 'string' && (it as { notes?: string }).notes) || undefined,
  }))
  const isDelivery = o.orderType === 'DELIVERY'
  return {
    jobId: 'auto_' + o.id,
    type: isDelivery ? 'delivery' : 'retiro',
    orderLabel: '#' + (o.orderNumber ?? o.id.slice(-5)),
    customerName: o.customerName || undefined,
    customerPhone: o.customerPhone || undefined,
    customerAddress: isDelivery ? (o.deliveryAddress || undefined) : undefined,
    customerNote: o.customerNote || undefined,
    sentBy: 'tienda online',
    items,
  }
}

export default function PosAutoPrint() {
  const { restaurantId } = usePosRestaurant()
  const todas = usePosEmbed()?.todas
  const idsKey = (todas && todas.length > 1 ? todas : [restaurantId].filter(Boolean)).join(',')
  const [enabled, setEnabled] = useState(false)
  const busyRef = useRef(false)

  // Sincroniza el flag por-dispositivo (cambiado desde Config → Impresión).
  useEffect(() => {
    const sync = () => setEnabled(getIminAutoPrint())
    sync()
    window.addEventListener('pos-imin-autoprint-change', sync)
    window.addEventListener('storage', sync)
    return () => { window.removeEventListener('pos-imin-autoprint-change', sync); window.removeEventListener('storage', sync) }
  }, [])

  useEffect(() => {
    if (!enabled || !idsKey) return
    const ids = idsKey.split(',').filter(Boolean)
    let stopped = false
    const cfgCache = new Map<string, StoreCfg>()

    async function loadCfg(id: string): Promise<StoreCfg | null> {
      try {
        const r = await fetch(`/api/panel/ecommerce/settings?restaurantId=${id}`, { cache: 'no-store' })
        if (!r.ok) return null
        const d = await r.json()
        return (d?.config ?? null) as StoreCfg | null
      } catch { return null }
    }

    async function tick() {
      if (stopped || busyRef.current || !getIminAutoPrint()) return
      busyRef.current = true
      try {
        const since = getIminAutoPrintSince()
        const sinceMs = since ? new Date(since).getTime() : 0
        for (const id of ids) {
          if (stopped) break
          let cfg = cfgCache.get(id)
          if (!cfg) { const c = await loadCfg(id); if (c) { cfg = c; cfgCache.set(id, c) } }
          // Solo locales en modo iMin + automático, con token de impresión.
          if (!cfg || cfg.printTransport !== 'imin' || cfg.printMode !== 'auto' || !cfg.printToken) continue
          const token = cfg.printToken
          const pw: 58 | 80 = cfg.printPaperWidth === 58 ? 58 : 80
          const r = await fetch(`/api/print/queue?token=${encodeURIComponent(token)}`, { cache: 'no-store' })
          if (!r.ok) continue
          const d = await r.json()
          const entries: QueueEntry[] = Array.isArray(d?.orders) ? d.orders : []
          // Imprimibles: entradas estructuradas (items + orderType). Se descartan
          // las entradas `escpos` (mesa/dine-in/precuenta → las maneja el POS
          // manual) y la de prueba. Dedup por id (las copias colapsan a una).
          const seen = new Set<string>()
          const printable: QueueEntry[] = []
          for (const e of entries) {
            if (!e || typeof e.id !== 'string' || e.id.startsWith('test-')) continue
            if (e.escpos || !e.orderType || !Array.isArray(e.items)) continue
            if (seen.has(e.id)) continue
            seen.add(e.id); printable.push(e)
          }
          for (const o of printable) {
            if (stopped) break
            const createdMs = o.createdAt ? new Date(o.createdAt).getTime() : Date.now()
            if (createdMs >= sinceMs) {
              const res = await iminPrintKitchenComanda(buildComanda(o), { paperWidth: pw })
              if (!res.ok) continue // falló la impresión → NO confirmar, reintenta en el próximo tick
            }
            // createdMs < since → historial previo a activar: confirmar sin imprimir
            // (limpia la cola para que los pedidos nuevos no queden tapados por los 20 cupos).
            await fetch('/api/print/ack', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, orderId: o.id }) }).catch(() => {})
          }
        }
      } finally {
        busyRef.current = false
      }
    }

    void tick()
    const iv = setInterval(() => void tick(), 12_000)
    const cfgIv = setInterval(() => cfgCache.clear(), 60_000)
    const sb = supabase
    const subs = sb ? ids.map(id => sb
      .channel(`pos-autoprint-${id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'PosOrder', filter: `restaurantId=eq.${id}` }, () => { void tick() })
      .subscribe()) : []
    const onVis = () => { if (document.visibilityState === 'visible') void tick() }
    document.addEventListener('visibilitychange', onVis)

    return () => {
      stopped = true
      clearInterval(iv); clearInterval(cfgIv)
      document.removeEventListener('visibilitychange', onVis)
      if (sb) subs.forEach(ch => sb.removeChannel(ch))
    }
  }, [enabled, idsKey])

  return null
}
