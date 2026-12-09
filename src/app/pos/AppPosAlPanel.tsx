'use client'

// Lanzamiento del panel nuevo (dueño, dic 2026): muchos dueños instalaron la app del POS (/pos) en su
// escritorio y nunca entraban al panel. Al ABRIR esa app instalada, el dueño o un administrador cae en el
// panel nuevo (ahí ve la bienvenida y tiene el POS dentro, en «Punto de venta»). Cajeros, garzones y
// cocina siguen entrando directo a la caja, como siempre.
// Solo actúa al lanzar la app: ventana instalada (display-mode standalone), en /pos, sin venir de otra
// página y una sola vez por ventana (sessionStorage). Abrir /pos en el navegador o desde el panel no cambia nada.
// Quien eligió «Volver al diseño antiguo» (cookie qc_ui=old) tampoco se mueve.
import { useEffect } from 'react'

const MARCA = 'qc_pos_app_lanzada'

export default function AppPosAlPanel() {
  useEffect(() => {
    try {
      if (window.location.pathname !== '/pos') return
      const app = window.matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true
      if (!app) return
      if (sessionStorage.getItem(MARCA)) return
      sessionStorage.setItem(MARCA, '1')
      if (document.referrer && new URL(document.referrer).origin === window.location.origin) return
      if (/(?:^|;\s*)qc_ui=old/.test(document.cookie)) return
    } catch { return }
    let vivo = true
    fetch('/api/panel/me', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { teamMember?: boolean; role?: string } | null) => {
        if (!vivo || !d) return
        if (!d.teamMember || d.role === 'ADMIN') window.location.replace('/panel')
      })
      .catch(() => {})
    return () => { vivo = false }
  }, [])
  return null
}
