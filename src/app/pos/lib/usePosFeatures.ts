'use client'

import { useState, useEffect } from 'react'

export interface PosFeatures {
  tables: boolean   // Mesas (salón / dine-in)
  cash: boolean     // Arqueo de caja (apertura/cierre de turno y caja)
  charges: boolean  // Cobros de pedidos
  sendToToteat: boolean // Modo híbrido: los pedidos del POS también van a Toteat (el pago viene de Toteat)
  perClient: boolean // Cuentas por cliente en mesas (comandar/precuenta por cliente). Default OFF.
}

// Features del POS por local. Default TODAS activas (comportamiento histórico) y
// se mantienen activas mientras carga, para no esconder features por un instante.
// El superadmin puede apagar cada una en /admin/locales.
export function usePosFeatures(restaurantId: string): PosFeatures {
  const [f, setF] = useState<PosFeatures>({ tables: true, cash: true, charges: true, sendToToteat: false, perClient: false })
  useEffect(() => {
    if (!restaurantId) return
    let active = true
    fetch(`/api/pos/features?restaurantId=${restaurantId}`)
      .then(r => (r.ok ? r.json() : null))
      .then(d => { if (active && d) setF({ tables: d.tables !== false, cash: d.cash !== false, charges: d.charges !== false, sendToToteat: d.sendToToteat === true, perClient: d.perClient === true }) })
      .catch(() => {})
    return () => { active = false }
  }, [restaurantId])
  return f
}
