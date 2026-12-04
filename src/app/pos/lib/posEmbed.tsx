'use client'

// POS embebido en la app (diseño nuevo, decisión 004 «El POS se abre dentro de la app»).
// El mismo POS de /pos se monta dentro del menú lateral nuevo en /panel/punto-de-venta.
// Sin este contexto (es decir, en /pos) TODO funciona exactamente igual que siempre:
// cada cambio del POS que depende de estar embebido pregunta `usePosEmbed()` y, si es
// null, sigue el camino de siempre.
import { createContext, useContext } from 'react'

/** Parte del POS que muestra la dirección actual dentro de /panel/punto-de-venta. */
export type PosSub = 'tablero' | 'historial' | 'cocina' | 'tiempos' | 'configuracion' | 'agotar'
/** Pestaña del tablero (?vista=). */
export type PosVista = 'todos' | 'pedidos' | 'mesas'
/** Tiempo de entrega abierto en la franja (?tiempo=). */
export type PosTiempo = 'delivery' | 'retiro' | 'motoristas'

export interface PosEmbed {
  /** Raíz del panel (p. ej. /panel). */
  panel: string
  /** Raíz del POS embebido (p. ej. /panel/punto-de-venta). */
  base: string
  sub: PosSub
  vista: PosVista | null
  /** ?seccion= de Configuración (impresion | pedidos | sonido | mesas). */
  seccion: string | null
  tiempo: PosTiempo | null
  /**
   * Sucursales en vista cuando en el menú se eligió «Todas las sucursales» o «Todas · {marca}»
   * (ids; incluye la sucursal elegida). null = una sola sucursal. Con 2 o más, el POS usa su modo 'todas'.
   */
  todas?: string[] | null
  /** Navega dentro de la app (router de Next). replace = no suma al historial. */
  go: (url: string, replace?: boolean) => void
}

const PosEmbedContext = createContext<PosEmbed | null>(null)
export const PosEmbedProvider = PosEmbedContext.Provider

/** null = POS de siempre (/pos). */
export function usePosEmbed(): PosEmbed | null {
  return useContext(PosEmbedContext)
}

/** Dirección del tablero con su pestaña. */
export function urlTablero(e: Pick<PosEmbed, 'base'>, vista?: PosVista | null): string {
  return vista && vista !== 'todos' ? `${e.base}?vista=${vista}` : e.base
}

/**
 * Traduce una dirección del POS de siempre (/pos/...) a su lugar dentro de la app.
 * Lo que no tiene lugar propio en la app sigue yendo a /pos (sale del panel).
 */
export function posUrlEnPanel(url: string, e: Pick<PosEmbed, 'base' | 'panel'>): string {
  const [path, query = ''] = url.split('?')
  const q = new URLSearchParams(query)
  switch (path) {
    case '/pos': {
      const t = q.get('tab')
      return urlTablero(e, t === 'mesas' ? 'mesas' : t === 'delivery' ? 'pedidos' : null)
    }
    case '/pos/caja': return `${e.panel}/caja-y-turnos`
    case '/pos/historial': return `${e.base}/historial`
    case '/pos/kds': return `${e.base}/cocina`
    case '/pos/config': return `${e.base}/configuracion`
    case '/pos/config/mesas': return `${e.base}/configuracion?seccion=mesas`
    case '/pos/config/sonido': return `${e.base}/configuracion?seccion=sonido`
    case '/pos/config/tiempos': return `${e.base}/tiempos`
    case '/pos/reportes': return `${e.panel}/analytics`
    case '/pos/carta': return `${e.panel}/menus`
    default: return url
  }
}
