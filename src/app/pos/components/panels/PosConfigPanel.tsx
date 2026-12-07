'use client'

import { useEffect, useState } from 'react'
import PosConfigImpresionPanel from './PosConfigImpresionPanel'
import PosConfigPedidosPanel from './PosConfigPedidosPanel'
import PosConfigToteatPanel from './PosConfigToteatPanel'
import PosSonidoPanel from './PosSonidoPanel'
import PosMesasConfigPanel from './PosMesasConfigPanel'
import PosGarzonesPanel from './PosGarzonesPanel'
type SectionId = 'impresion' | 'pedidos' | 'toteat' | 'sonido' | 'mesas' | 'usuarios'

interface SectionItem {
  id: SectionId
  icon: string
  title: string
  desc: string
  component: React.ComponentType<{ restaurantId: string; title?: string; onBack?: () => void; onDone?: () => void }>
}

const SECTIONS: SectionItem[] = [
  { id: 'impresion', icon: '🖨️', title: 'Impresión',           desc: 'Agente, configuración de papel e impresora',              component: PosConfigImpresionPanel },
  { id: 'pedidos',   icon: '🛒', title: 'Pedidos',             desc: 'Modo POS, canales y comportamiento de pedidos',           component: PosConfigPedidosPanel },
  { id: 'toteat',    icon: '🔗', title: 'Integración Toteat',  desc: 'Webhook y token de conexión con tu POS',                  component: PosConfigToteatPanel },
  { id: 'sonido',    icon: '🔊', title: 'Sonido',              desc: 'Aviso sonoro al llegar un pedido',                        component: PosSonidoPanel },
  { id: 'mesas',     icon: '🪑', title: 'Mesas',               desc: 'Crear y configurar mesas del salón',                     component: PosMesasConfigPanel },
  { id: 'usuarios',  icon: '👤', title: 'Usuarios',            desc: 'Garzones, cajeros y permisos',                           component: PosGarzonesPanel },
]

export default function PosConfigPanel({ restaurantId, title, onDone, onBack, secciones, seccion, onSeccion }: {
  restaurantId: string; title?: string; onDone?: () => void; onBack?: () => void
  // Solo en la app (POS embebido, diseño nuevo): qué secciones se muestran (sin Toteat ni Usuarios,
  // que viven en Integraciones y Usuarios) y la sección abierta según la dirección (?seccion=).
  // Sin estas props, /pos funciona igual que siempre.
  secciones?: SectionId[]; seccion?: string | null; onSeccion?: (id: SectionId | null) => void
}) {
  const controlled = !!onSeccion
  // La sección abierta se maneja SIEMPRE con estado local, para que un clic (abrir/volver)
  // responda al instante aunque el cambio de URL no re-renderice. En modo controlado (app
  // embebida) el estado se sincroniza desde la dirección (?seccion=) —deep links, back/forward
  // del navegador— y cada cambio también actualiza la URL vía onSeccion.
  // Antes el modo controlado leía la sección SOLO de la URL: si el router.push que limpia el
  // query resultaba no-op (flaky en App Router al cambiar solo el query), el botón "volver" no
  // cerraba el sub-panel. Con el estado local el panel se cierra igual.
  const [localSection, setLocalSection] = useState<SectionId | null>(controlled ? ((seccion as SectionId | null) ?? null) : null)
  useEffect(() => { if (controlled) setLocalSection((seccion as SectionId | null) ?? null) }, [controlled, seccion])
  const activeSection = localSection
  const setActiveSection = (id: SectionId | null) => { setLocalSection(id); if (controlled) onSeccion!(id) }
  const visibles = secciones ? SECTIONS.filter(s => secciones.includes(s.id)) : SECTIONS

  const active = activeSection ? visibles.find(s => s.id === activeSection) ?? null : null

  if (active) {
    const SubPanel = active.component
    return (
      <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <SubPanel restaurantId={restaurantId} title={active.title} onBack={() => setActiveSection(null)} />
      </div>
    )
  }

  return (
    <div className="pos-scroll">
      <div style={{ padding: '20px 16px 48px', maxWidth: 520, margin: '0 auto', width: '100%' }}>
        {title && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 20 }}>
            {onBack && <button onClick={onBack} style={{ display: 'flex', padding: '5px 10px', border: '1px solid var(--line)', borderRadius: 10, background: 'var(--sunk)', cursor: 'pointer', color: 'var(--ink-2)', flexShrink: 0 }}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="M15 18l-6-6 6-6"/></svg></button>}
            <p className="pos-inner-title" style={{ margin: 0 }}>{title}</p>
          </div>
        )}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {visibles.map(section => (
            <button
              key={section.id}
              onClick={() => setActiveSection(section.id)}
              style={{
                display: 'flex', alignItems: 'center', gap: 14,
                border: '1px solid var(--line)', borderRadius: 14,
                padding: '14px 16px', background: 'var(--surface)',
                cursor: 'pointer', textAlign: 'left', width: '100%',
                fontFamily: 'var(--sans)',
                transition: 'background .12s',
              }}
              onMouseEnter={e => (e.currentTarget.style.background = 'var(--sunk)')}
              onMouseLeave={e => (e.currentTarget.style.background = 'var(--surface)')}
            >
              <span style={{ fontSize: '1.4rem', flexShrink: 0 }}>{section.icon}</span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 700, fontSize: '0.95rem', color: 'var(--ink)' }}>{section.title}</div>
                <div style={{ fontSize: '0.76rem', color: 'var(--ink-2)', marginTop: 2, lineHeight: 1.4 }}>{section.desc}</div>
              </div>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--ink-3)" strokeWidth="2.2" style={{ flexShrink: 0 }}>
                <path d="M9 18l6-6-6-6"/>
              </svg>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
