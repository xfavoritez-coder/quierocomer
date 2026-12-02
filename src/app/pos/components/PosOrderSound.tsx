'use client'

import { useEffect, useRef } from 'react'
import { usePosRestaurant } from '../lib/usePosRestaurant'
import { supabase } from '@/lib/supabase'
import { isOrderSoundEnabled, playOrderAlert, classifyOrderType, getDisabledOrderTypes, type OrderTypeKey } from '../lib/orderSound'

// Suena una alarma cuando entra un pedido nuevo (PosOrder INSERT) si el sonido
// está habilitado Y el tipo de pedido no está silenciado. Se monta en el layout
// del POS → activo en todas las pantallas.
export default function PosOrderSound() {
  const { restaurantId } = usePosRestaurant()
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
    if (!restaurantId || !supabase) return
    const ch = supabase
      .channel(`pos-order-sound-${restaurantId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'PosOrder', filter: `restaurantId=eq.${restaurantId}` }, (payload: { new?: Record<string, unknown> }) => {
        if (!enabledRef.current) return
        // Suena solo si el tipo de pedido está marcado en Config → Sonidos.
        const key = classifyOrderType(payload?.new as Parameters<typeof classifyOrderType>[0])
        if (!disabledRef.current.includes(key)) playOrderAlert()
      })
      .subscribe()
    return () => { supabase.removeChannel(ch) }
  }, [restaurantId])

  return null
}
