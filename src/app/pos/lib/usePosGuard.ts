'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { usePosRestaurant } from './usePosRestaurant'

/** ¿Este usuario puede ver la sección del POS? Dueño ve todo; posSections null = todas. */
export function canSeePosSection(sec: string, posSections: string[] | null, isOwner: boolean | null): boolean {
  return isOwner === true || !Array.isArray(posSections) || posSections.includes(sec)
}

/**
 * Bloqueo por URL: si el usuario no tiene permiso para `sec`, lo manda a /pos.
 * Complementa el ocultamiento en el menú (PosMenuDrawer) para que no se pueda
 * entrar escribiendo la URL directa (/pos/reportes, /pos/kds, etc.).
 * Pasa `null` para no evaluar (ej. cuando no hay sección activa).
 */
export function usePosSectionGuard(sec: string | null | undefined) {
  const { posSections, isOwner, loading } = usePosRestaurant()
  const router = useRouter()
  useEffect(() => {
    if (!sec || loading) return
    if (!canSeePosSection(sec, posSections, isOwner)) router.replace('/pos')
  }, [sec, posSections, isOwner, loading, router])
}
