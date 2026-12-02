'use client'

import { useEffect, useState } from 'react'

// Garzones = usuarios del panel (panel → Configuración → Usuarios) marcados con
// "Es garzón". Antes se leían de la config del POS (Dexie useStaff); ahora vienen
// del panel para tener una sola fuente de verdad por sucursal.
export function usePanelGarzones(restaurantId: string | null | undefined): string[] {
  const [garzones, setGarzones] = useState<string[]>([])
  useEffect(() => {
    if (!restaurantId) { setGarzones([]); return }
    let alive = true
    fetch(`/api/pos/garzones?restaurantId=${encodeURIComponent(restaurantId)}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { garzones?: string[] } | null) => { if (alive && d && Array.isArray(d.garzones)) setGarzones(d.garzones) })
      .catch(() => {})
    return () => { alive = false }
  }, [restaurantId])
  return garzones
}
