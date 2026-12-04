'use client'

import { useRouter } from 'next/navigation'
import { useCallback } from 'react'
import { isConfirmedOnline } from '@/lib/pos/notify'
import { usePosEmbed, posUrlEnPanel } from './posEmbed'

/**
 * Navegación POS:
 * - Si el último ciclo de sync a Supabase fue exitoso hace <15s → router.push() (SPA rápido)
 * - Si no → location.assign() → SW sirve HTML cacheado (seguro offline)
 * navigator.onLine es poco confiable en móviles, por eso usamos el flag del sync.
 * - Embebido en la app (diseño nuevo): las direcciones /pos/... se traducen a su lugar
 *   dentro de /panel (p. ej. /pos/caja → Caja y turnos) y se navega con el router.
 */
export function usePosNav() {
  const router = useRouter()
  const embed = usePosEmbed()
  return useCallback((url: string) => {
    if (embed) { embed.go(posUrlEnPanel(url, embed)); return }
    if (isConfirmedOnline()) {
      router.push(url)
    } else {
      location.assign(url)
    }
  }, [router, embed])
}
