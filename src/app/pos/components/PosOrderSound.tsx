'use client'

import { useEffect, useRef } from 'react'
import { usePosRestaurant } from '../lib/usePosRestaurant'
import { usePosEmbed } from '../lib/posEmbed'
import { supabase } from '@/lib/supabase'
import { isOrderSoundEnabled, playOrderAlert, classifyOrderType, getDisabledOrderTypes, type OrderTypeKey } from '../lib/orderSound'

// Suena una alarma cuando entra un pedido nuevo (PosOrder INSERT) si el sonido
// está habilitado Y el tipo de pedido no está silenciado. Se monta en el layout
// del POS → activo en todas las pantallas.
export default function PosOrderSound() {
  const { restaurantId } = usePosRestaurant()
  // En el panel con «Todas las sucursales» / «Todas · {marca}» suena con los pedidos de cada sucursal de la vista.
  const todas = usePosEmbed()?.todas
  const idsKey = (todas && todas.length > 1 ? todas : [restaurantId].filter(Boolean)).join(',')
  const enabledRef = useRef(isOrderSoundEnabled())
  const disabledRef = useRef<OrderTypeKey[]>(getDisabledOrderTypes())

  useEffect(() => {
    const sync = () => {
      enabledRef.current = isOrderSoundEnabled()
      disabledRef.current = getDisabledOrderTypes()
    }
    sync()
    window.addEventListener('pos-order-sound-change', sync)
    return () => window.removeEventListener('pos-order-sound-change', sync)
  }, [])

  useEffect(() => {
    if (!idsKey || !supabase) return
    const sb = supabase
    const chs = idsKey.split(',').map(id => sb
      .channel(`pos-order-sound-${id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'PosOrder', filter: `restaurantId=eq.${id}` }, (payload: { new?: Record<string, unknown> }) => {
        if (!enabledRef.current) return
        // Suena solo si el tipo de pedido está marcado en Config → Sonidos.
        const key = classifyOrderType(payload?.new as Parameters<typeof classifyOrderType>[0])
        if (!disabledRef.current.includes(key)) playOrderAlert()
      })
      .subscribe())
    return () => { chs.forEach(ch => sb.removeChannel(ch)) }
  }, [idsKey])

  return null
}
