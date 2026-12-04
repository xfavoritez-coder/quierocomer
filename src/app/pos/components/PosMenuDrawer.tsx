'use client'

import { useRouter } from 'next/navigation'
import type { PosRestaurant } from '../lib/usePosRestaurant'
import { usePosRestaurant } from '../lib/usePosRestaurant'
import PosTiemposInline from './PosTiemposInline'

type DrawerItem = {
  label: string
  icon: React.ReactNode
  inline?: string
  href?: string
  sec?: string // clave de permiso del POS (tiempos/historial/carta/reportes/kds/config)
}

// Secciones del POS que se pueden limitar por usuario. "caja" además depende del
// arqueo (cashEnabled): se muestra solo si el arqueo está activo Y el usuario tiene permiso.
const POS_GATED = new Set(['tiempos', 'historial', 'caja', 'carta', 'reportes', 'kds', 'config'])

// Fallback URLs for inline items when onInline is not provided (e.g. from PosTopBar)
const INLINE_FALLBACK_URLS: Record<string, string> = {
  carta: '/pos/carta',
  caja: '/pos/caja',
  config: '/pos',
}

// Drawer de Ajustes del POS (caja, mesas, garzones, impresora). Compartido por
// todas las pantallas del POS para que el menú del header sea idéntico.
export default function PosMenuDrawer({ cashSession, restaurant, onClose, onNavigate, onInline, cashEnabled = true }: { cashSession: boolean; restaurant: PosRestaurant | null; onClose: () => void; onNavigate: (url: string) => void; onInline?: (id: string) => void; cashEnabled?: boolean }) {
  const router = useRouter()
  const { posSections, isOwner } = usePosRestaurant()
  // El dueño ve todo; un usuario con posSections solo ve las secciones marcadas (null = todas).
  const canSee = (sec: string) => isOwner === true || !Array.isArray(posSections) || posSections.includes(sec)
  const items: DrawerItem[] = [
    {
      label: 'Historial pedidos',
      icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M12 8v4l3 3"/><circle cx="12" cy="12" r="9"/></svg>,
      inline: 'historial', sec: 'historial',
    },
    {
      label: 'Carta',
      icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/><rect x="9" y="3" width="6" height="4" rx="1"/><path d="M9 12h6M9 16h4"/></svg>,
      inline: 'carta', sec: 'carta',
    },
    {
      label: 'Caja',
      icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3" y="7" width="18" height="12" rx="2"/><path d="M3 11h18M7 15h3"/></svg>,
      inline: 'caja', sec: 'caja',
    },
    {
      label: 'Reportes',
      icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M18 20V10M12 20V4M6 20v-6"/></svg>,
      inline: 'reportes', sec: 'reportes',
    },
    {
      label: 'KDS',
      icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/></svg>,
      href: '/pos/kds', sec: 'kds',
    },
    {
      label: 'Configuración',
      icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>,
      inline: 'config', sec: 'config',
    },
  // Si el Arqueo de caja está apagado para el local, se oculta el acceso a Caja.
  ].filter(it => it.inline !== 'caja' || cashEnabled)
   // Permisos por usuario: oculta las secciones que este usuario no puede ver.
   .filter(it => !it.sec || !POS_GATED.has(it.sec) || canSee(it.sec))

  return (
    <>
      <div className="pos-drawer-overlay" onClick={onClose} />
      <div className="pos-drawer">
        <div className="pos-drawer-header" style={{ borderBottom: '1px solid var(--line)', gap: 10 }}>
          {restaurant ? (
            <>
              <div style={{ width: 34, height: 34, borderRadius: 10, background: 'var(--amber-tint)', display: 'grid', placeItems: 'center', flexShrink: 0, overflow: 'hidden' }}>
                {restaurant.logoUrl
                  ? <img src={restaurant.logoUrl} alt={restaurant.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  : <span style={{ fontFamily: 'var(--mono)', fontWeight: 700, fontSize: 13, color: 'var(--amber-ink,var(--amber-press))' }}>{restaurant.name.charAt(0).toUpperCase()}</span>
                }
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--ink)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{restaurant.name}</div>
                {restaurant.branchName && <div style={{ fontSize: 12, color: 'var(--ink-3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{restaurant.branchName}</div>}
              </div>
            </>
          ) : (
            <span style={{ flex: 1 }} />
          )}
          <button onClick={onClose} className="pos-drawer-close">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 6L6 18M6 6l12 12"/></svg>
          </button>
        </div>
        <div className="pos-drawer-items">
          {/* Tiempos de entrega — editables inline, arriba del menú (permiso por usuario) */}
          {restaurant?.id && canSee('tiempos') && <PosTiemposInline restaurantId={restaurant.id} />}
          {items.map(item => (
            <button
              key={item.label}
              className="pos-drawer-item"
              onClick={() => {
                onClose()
                if (item.inline) {
                  if (onInline) {
                    onInline(item.inline)
                  } else {
                    const fallback = INLINE_FALLBACK_URLS[item.inline]
                    if (fallback) onNavigate(fallback)
                  }
                } else if (item.href) {
                  // Usar router.push (SPA) para evitar que location.assign
                  // pase por el SW y sirva contenido cacheado incorrecto
                  router.push(item.href)
                }
              }}
            >
              <span className="pos-drawer-ic">{item.icon}</span>
              <span>{item.label}</span>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ marginLeft: 'auto', color: 'var(--ink-3)' }}>
                <path d="M9 18l6-6-6-6"/>
              </svg>
            </button>
          ))}
        </div>

        {/* Cerrar sesión — al fondo del drawer */}
        <div style={{ padding: '8px 16px 14px' }}>
          <button
            style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6, color: 'var(--ink-2)', fontSize: '0.8rem', padding: '4px 0' }}
            onClick={async () => {
              await fetch('/api/panel/logout', { method: 'POST' })
              localStorage.removeItem('qc_panel_remember')
              localStorage.removeItem('panel_selected_restaurant')
              localStorage.removeItem('pos:branchMode')
              sessionStorage.removeItem('panel_session')
              window.location.href = '/pos/login'
            }}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/>
              <polyline points="16 17 21 12 16 7"/>
              <line x1="21" y1="12" x2="9" y2="12"/>
            </svg>
            <span>Cerrar sesión</span>
          </button>
        </div>
      </div>
    </>
  )
}
