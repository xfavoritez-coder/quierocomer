'use client'

import { useState, useEffect } from 'react'

export interface PosFeatures {
  tables: boolean   // Mesas (salón / dine-in)
  cash: boolean     // Arqueo de caja (apertura/cierre de turno y caja)
  charges: boolean  // Cobros de pedidos
}

// Features del POS por local. Default TODAS activas (comportamiento histórico) y
// se mantienen activas mientras carga, para no esconder features por un instante.
// El superadmin puede apagar cada una en /admin/locales.
export function usePosFeatures(restaurantId: string): PosFeatures {
  const [f, setF] = useState<PosFeatures>({ tables: true, cash: true, charges: true })
  useEffect(() => {
    if (!restaurantId) return
    let active = true
    fetch(`/api/pos/features?restaurantId=${restaurantId}`)
      .then(r => (r.ok ? r.json() : null))
      .then(d => { if (active && d) setF({ tables: d.tables !== false, cash: d.cash !== false, charges: d.charges !== false }) })
      .catch(() => {})
    return () => { active = false }
  }, [restaurantId])
  return f
}
