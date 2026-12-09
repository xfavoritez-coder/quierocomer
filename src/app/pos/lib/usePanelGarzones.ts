'use client'

import { useEffect, useState } from 'react'

// Garzones = usuarios del panel (panel → Configuración → Usuarios) marcados con
// "Es garzón". Antes se leían de la config del POS (Dexie useStaff); ahora vienen
// del panel para tener una sola fuente de verdad por sucursal.
//
// La lista queda en memoria por local: al abrir una mesa los garzones aparecen al
// tiro (sin esperar la API) y se refrescan por detrás. El POS la precarga al entrar
// (precargarGarzones) para que la primera mesa tampoco espere.
const cache = new Map<string, string[]>()
const enCurso = new Map<string, Promise<string[] | null>>()

function pedir(restaurantId: string): Promise<string[] | null> {
  const ya = enCurso.get(restaurantId)
  if (ya) return ya
  const p = fetch(`/api/pos/garzones?restaurantId=${encodeURIComponent(restaurantId)}`, { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : null))
    .then((d: { garzones?: string[] } | null) => {
      if (d && Array.isArray(d.garzones)) { cache.set(restaurantId, d.garzones); return d.garzones }
      return null
    })
    .catch(() => null)
    .finally(() => { enCurso.delete(restaurantId) })
  enCurso.set(restaurantId, p)
  return p
}

/** Carga los garzones en segundo plano (no hace nada si ya están en memoria). */
export function precargarGarzones(restaurantId: string | null | undefined) {
  if (restaurantId && !cache.has(restaurantId)) void pedir(restaurantId)
}

/** Garzones del local y si ya se sabe la lista (loaded=false mientras llega la primera respuesta). */
export function usePanelGarzonesState(restaurantId: string | null | undefined): { garzones: string[]; loaded: boolean } {
  const [st, setSt] = useState<{ id: string; garzones: string[]; loaded: boolean }>(() => {
    const c = restaurantId ? cache.get(restaurantId) : undefined
    return { id: restaurantId || '', garzones: c ?? [], loaded: !!c }
  })
  useEffect(() => {
    if (!restaurantId) return
    let alive = true
    const c = cache.get(restaurantId)
    if (c) setSt((s) => (s.id === restaurantId && s.loaded && s.garzones === c ? s : { id: restaurantId, garzones: c, loaded: true }))
    pedir(restaurantId).then((g) => {
      if (!alive) return
      // Si la API falla y no había nada en memoria, igual se da por cargado (lista vacía).
      setSt({ id: restaurantId, garzones: g ?? cache.get(restaurantId) ?? [], loaded: true })
    })
    return () => { alive = false }
  }, [restaurantId])
  if (!restaurantId) return { garzones: [], loaded: false }
  // Cambió de local y el efecto aún no corre: no mostrar los garzones del anterior.
  if (st.id !== restaurantId) { const c = cache.get(restaurantId); return { garzones: c ?? [], loaded: !!c } }
  return { garzones: st.garzones, loaded: st.loaded }
}

export function usePanelGarzones(restaurantId: string | null | undefined): string[] {
  return usePanelGarzonesState(restaurantId).garzones
}
