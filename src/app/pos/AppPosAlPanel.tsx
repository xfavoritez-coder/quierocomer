'use client'

// Lanzamiento del panel nuevo (dueño, dic 2026): muchos locales instalaron la app del POS (/pos) en su
// computador y nunca entraban al panel. Al ABRIR esa app instalada, TODOS (dueño, administradores, cajeros,
// garzones y cocina) caen en el panel nuevo: ahí ven la bienvenida «Renovamos QuieroComer» y tienen el POS
// dentro, en «Punto de venta». Cada uno llega a lo que su rol puede ver (ver destinoPanel).
// Solo actúa al lanzar la app: ventana instalada (display-mode standalone), en /pos, sin venir de otra
// página y una sola vez por ventana (sessionStorage). Abrir /pos en el navegador o desde el panel no cambia nada.
// Quien eligió «Volver al diseño antiguo» (cookie qc_ui=old) tampoco se mueve.
// El login del POS (/pos/login) también manda al panel nuevo al entrar (ver irAlPanel).
import { useEffect } from 'react'

const MARCA = 'qc_pos_app_lanzada'

type Me = { teamMember?: boolean; role?: string; selectedRestaurantId?: string; restaurants?: { id: string; menuSections?: string[] | null; posSections?: string[] | null }[] }

/** Dónde cae cada persona en el panel nuevo según su rol: dueño/administrador en Inicio; quien no ve Inicio
 *  (garzón, cocina) directo en Punto de venta (cocina en el KDS). */
export function destinoPanel(d: Me | null): string {
  if (!d || !d.teamMember || d.role === 'ADMIN') return '/panel'
  const sel = d.restaurants?.find((r) => r.id === d.selectedRestaurantId) || d.restaurants?.[0]
  const ms = Array.isArray(sel?.menuSections) ? sel!.menuSections! : null
  if (!ms || ms.includes('dashboard')) return '/panel'
  if (ms.includes('pos')) {
    const ps = Array.isArray(sel?.posSections) ? sel!.posSections! : null
    return ps && ps.length === 1 && ps[0] === 'kds' ? '/panel/punto-de-venta/cocina' : '/panel/punto-de-venta'
  }
  return '/panel'
}

const usaDisenoAntiguo = () => { try { return /(?:^|;\s*)qc_ui=old/.test(document.cookie) } catch { return false } }

/** Después de entrar (login del POS): al panel nuevo, a lo que su rol puede ver. */
export async function irAlPanel() {
  if (usaDisenoAntiguo()) { window.location.href = '/pos'; return }
  const d = await fetch('/api/panel/me', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null) as Me | null
  window.location.href = d ? destinoPanel(d) : '/pos'
}

export default function AppPosAlPanel() {
  useEffect(() => {
    try {
      if (window.location.pathname !== '/pos') return
      const app = window.matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true
      if (!app) return
      if (sessionStorage.getItem(MARCA)) return
      sessionStorage.setItem(MARCA, '1')
      if (document.referrer && new URL(document.referrer).origin === window.location.origin) return
      if (usaDisenoAntiguo()) return
    } catch { return }
    let vivo = true
    fetch('/api/panel/me', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: Me | null) => { if (vivo && d) window.location.replace(destinoPanel(d)) })
      .catch(() => {})
    return () => { vivo = false }
  }, [])
  return null
}
