'use client'

// Configuración del sonido de pedidos (ecommerce): activar + elegir el tipo.
import { useState } from 'react'
import {
  isOrderSoundEnabled, setOrderSoundEnabled, primeOrderSound, playOrderAlert,
  getOrderSoundType, setOrderSoundType, SOUND_OPTIONS, type SoundType,
  ORDER_TYPES, getDisabledOrderTypes, setOrderTypeSoundEnabled, type OrderTypeKey,
  getOrderSoundVolume, setOrderSoundVolume,
} from '../../lib/orderSound'

export default function PosSonidoPanel({ restaurantId, title, onBack }: { restaurantId: string; title?: string; onBack?: () => void; onDone?: () => void }) {
  const [soundOn, setSoundOn] = useState(isOrderSoundEnabled())
  const [soundType, setSoundTypeState] = useState<SoundType>(getOrderSoundType())
  const [disabledTypes, setDisabledTypes] = useState<OrderTypeKey[]>(getDisabledOrderTypes())
  const [volume, setVolume] = useState(() => Math.round(getOrderSoundVolume() * 100))

  const toggleSound = () => {
    const next = !soundOn
    setSoundOn(next)
    setOrderSoundEnabled(next)
    if (next) { primeOrderSound(); playOrderAlert() }
  }
  const onVolumeInput = (pct: number) => {
    setVolume(pct)
    setOrderSoundVolume(pct / 100) // se guarda al instante para que lo tome el siguiente aviso
  }
  const previewVolume = () => { if (volume > 0) { primeOrderSound(); playOrderAlert() } }
  const pickSound = (t: SoundType) => {
    setSoundTypeState(t)
    setOrderSoundType(t)
    primeOrderSound(); playOrderAlert(t)
  }
  const toggleType = (key: OrderTypeKey) => {
    const willEnable = disabledTypes.includes(key) // estaba silenciado → ahora suena
    setOrderTypeSoundEnabled(key, willEnable)
    setDisabledTypes(getDisabledOrderTypes())
    if (willEnable) { primeOrderSound(); playOrderAlert() }
  }

  return (
    <div className="pos-scroll">
      <div style={{ flex: 1, padding: '24px 16px', maxWidth: 480, margin: '0 auto', width: '100%' }}>
        {title && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 20 }}>
            {onBack && <button onClick={onBack} style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '5px 10px', border: '1px solid var(--line)', borderRadius: 10, background: 'var(--sunk)', cursor: 'pointer', color: 'var(--ink-2)', fontFamily: 'var(--sans)', fontSize: '0.82rem', fontWeight: 600, flexShrink: 0 }}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="M15 18l-6-6 6-6"/></svg></button>}
            <p className="pos-inner-title" style={{ margin: 0 }}>{title}</p>
          </div>
        )}
        <p style={{ fontSize: 13.5, color: 'var(--ink-2)', lineHeight: 1.5, marginBottom: 18 }}>
          Suena fuerte cada vez que entra un pedido nuevo. Elige el sonido, pruébalo y marca qué tipos de pedido quieres que suenen.
        </p>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '14px 16px', borderRadius: 14, border: '1px solid var(--line)', background: 'var(--surface)', marginBottom: 16 }}>
          <div>
            <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--ink)' }}>Sonido de pedidos</div>
            <div style={{ fontSize: 12.5, color: 'var(--ink-3)' }}>Activa el aviso sonoro</div>
          </div>
          <button onClick={toggleSound} role="switch" aria-checked={soundOn} aria-label="Sonido de pedidos"
            style={{ flexShrink: 0, width: 50, height: 28, borderRadius: 999, border: 'none', cursor: 'pointer', background: soundOn ? 'var(--amber)' : 'var(--line-strong)', position: 'relative', transition: 'background .2s' }}>
            <span style={{ position: 'absolute', top: 3, left: soundOn ? 25 : 3, width: 22, height: 22, borderRadius: '50%', background: '#fff', transition: 'left .2s', boxShadow: '0 1px 3px rgba(0,0,0,.3)' }} />
          </button>
        </div>

        {soundOn && (
          <>
            <div style={{ padding: '14px 16px', borderRadius: 14, border: '1px solid var(--line)', background: 'var(--surface)', marginBottom: 16 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 10 }}>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--ink)' }}>Volumen</div>
                  <div style={{ fontSize: 12.5, color: 'var(--ink-3)' }}>{volume === 0 ? 'Silenciado' : `Nivel del aviso · ${volume}%`}</div>
                </div>
                <span style={{ fontSize: 15, fontWeight: 800, color: volume === 0 ? 'var(--ink-3)' : 'var(--amber-press)', fontVariantNumeric: 'tabular-nums', minWidth: 46, textAlign: 'right' }}>{volume}%</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--ink-3)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}><path d="M11 5 6 9H2v6h4l5 4V5z"/></svg>
                <input type="range" min={0} max={100} step={5} value={volume} aria-label="Volumen del aviso"
                  onChange={(e) => onVolumeInput(Number(e.target.value))}
                  onMouseUp={previewVolume} onTouchEnd={previewVolume} onKeyUp={previewVolume}
                  style={{ flex: 1, accentColor: 'var(--amber)', height: 26, cursor: 'pointer' }} />
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--ink-3)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}><path d="M11 5 6 9H2v6h4l5 4V5z"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>
              </div>
            </div>

            <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--ink-2)', marginBottom: 8 }}>Tipo de sonido</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {SOUND_OPTIONS.map(s => (
                <button key={s.id} onClick={() => pickSound(s.id)}
                  style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '13px 14px', borderRadius: 12, cursor: 'pointer', fontSize: 15, fontWeight: 600, textAlign: 'left',
                    border: `1.5px solid ${soundType === s.id ? 'var(--amber)' : 'var(--line)'}`,
                    background: soundType === s.id ? 'var(--amber-tint)' : 'var(--sunk)',
                    color: soundType === s.id ? 'var(--amber-press)' : 'var(--ink)',
                  }}>
                  {s.label}
                  <span style={{ fontSize: 13, color: soundType === s.id ? 'var(--amber-press)' : 'var(--ink-3)' }}>{soundType === s.id ? '✓ Elegido · tocar para oír' : 'Oír'}</span>
                </button>
              ))}
            </div>

            <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--ink-2)', margin: '22px 0 4px' }}>¿Qué pedidos suenan?</div>
            <div style={{ fontSize: 12.5, color: 'var(--ink-3)', marginBottom: 10 }}>Desmarca los tipos que no quieras escuchar.</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {ORDER_TYPES.map(t => {
                const on = !disabledTypes.includes(t.id)
                return (
                  <div key={t.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '12px 14px', borderRadius: 12, border: '1px solid var(--line)', background: 'var(--surface)' }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 700, fontSize: 14.5, color: 'var(--ink)' }}>{t.label}</div>
                      <div style={{ fontSize: 12, color: 'var(--ink-3)' }}>{t.hint}</div>
                    </div>
                    <button onClick={() => toggleType(t.id)} role="switch" aria-checked={on} aria-label={t.label}
                      style={{ flexShrink: 0, width: 50, height: 28, borderRadius: 999, border: 'none', cursor: 'pointer', background: on ? 'var(--amber)' : 'var(--line-strong)', position: 'relative', transition: 'background .2s' }}>
                      <span style={{ position: 'absolute', top: 3, left: on ? 25 : 3, width: 22, height: 22, borderRadius: '50%', background: '#fff', transition: 'left .2s', boxShadow: '0 1px 3px rgba(0,0,0,.3)' }} />
                    </button>
                  </div>
                )
              })}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
