'use client'

// Franja de tiempos de entrega del POS en la app (diseño nuevo, 004 «Barra del POS y tiempos» y
// «Punto de venta: ajustes de la franja de tiempos»): una línea arriba de todo con
// «Delivery 45 min · Retiro 20 min · Motoristas 15 min». Al tocar uno se abre un cuadro con − / +
// (de 5 en 5), el número se puede escribir (0 a 180, Enter cierra) y atajos −10 · +10 · +15.
//
// MISMA fuente que PosTiemposInline (menú del POS de siempre) y /pos/config/tiempos:
// `waitTimeDelivery`, `waitTimePickup` y `waitTimeDriver` de la config de la tienda del local
// (GET/PUT /api/panel/ecommerce/settings). Se guarda como texto de minutos, igual que hoy
// (Delifast lo lee). Solo la usa el POS embebido; /pos no cambia.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import type { PosTiempo } from '../lib/posEmbed'

const CAMPOS: { k: PosTiempo; label: string; key: 'waitTimeDelivery' | 'waitTimePickup' | 'waitTimeDriver'; desc: string }[] = [
  { k: 'delivery', label: 'Delivery', key: 'waitTimeDelivery', desc: 'El tiempo de entrega que ven tus clientes cuando piden delivery.' },
  { k: 'retiro', label: 'Retiro', key: 'waitTimePickup', desc: 'El tiempo que ven tus clientes para pasar a retirar su pedido.' },
  { k: 'motoristas', label: 'Motoristas', key: 'waitTimeDriver', desc: 'Lo que se demora el motorista en llegar al local desde que se inicia el pedido.' },
]

type Valores = Record<PosTiempo, string>
// Tiempos por defecto (dueño, dic 2026): un local nuevo o en prueba no tenía ninguno y la franja mostraba «—».
// Si falta alguno, se completa con estos y se guarda (así la tienda online también los muestra); se cambian tocándolos.
const POR_DEFECTO: Valores = { delivery: '45', retiro: '20', motoristas: '15' }
const aNum = (s: string) => { const n = parseInt(s, 10); return Number.isFinite(n) ? n : 0 }

export default function PosTiemposStrip({ restaurantId, sucursal, abierto, onAbrir }: {
  restaurantId: string
  /** Nombre de la sucursal para el título del cuadro («Delivery · Providencia»). */
  sucursal: string
  /** Tiempo con el cuadro abierto (lo decide la dirección: ?tiempo= sobre la página actual del POS). */
  abierto: PosTiempo | null
  onAbrir: (k: PosTiempo | null) => void
}) {
  const [vals, setVals] = useState<Valores | null>(null)
  const [guardado, setGuardado] = useState('')
  const stripRef = useRef<HTMLDivElement>(null)
  const popRef = useRef<HTMLDivElement>(null)
  const btnRefs = useRef<Partial<Record<PosTiempo, HTMLButtonElement | null>>>({})
  const [left, setLeft] = useState(8)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (!restaurantId) return
    let vivo = true
    setVals(null)
    fetch(`/api/panel/ecommerce/settings?restaurantId=${restaurantId}`, { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null))
      .then(d => {
        if (!vivo || !d?.config) return
        const v: Valores = { delivery: String(d.config.waitTimeDelivery ?? '').trim(), retiro: String(d.config.waitTimePickup ?? '').trim(), motoristas: String(d.config.waitTimeDriver ?? '').trim() }
        const faltan = CAMPOS.filter(c => !v[c.k])
        if (faltan.length) {
          for (const c of faltan) v[c.k] = POR_DEFECTO[c.k]
          const config = { ...d.config }
          for (const c of faltan) config[c.key] = POR_DEFECTO[c.k]
          fetch('/api/panel/ecommerce/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ restaurantId, config }) }).catch(() => {})
        }
        setVals(v)
      })
      .catch(() => {})
    return () => { vivo = false }
  }, [restaurantId])

  // Los minutos de Delivery y Retiro se muestran también en el menú lateral (004, prototipo).
  useEffect(() => {
    if (!vals) return
    window.dispatchEvent(new CustomEvent('qc:pos-tiempos', { detail: { delivery: vals.delivery, retiro: vals.retiro } }))
  }, [vals])

  // Guarda al tiro (con una pequeña espera para no mandar cada clic de + y −). Lee la config
  // fresca justo antes de escribir para no pisar cambios hechos en otra pantalla.
  const guardar = useCallback((k: PosTiempo, v: string) => {
    if (timer.current) clearTimeout(timer.current)
    setGuardado('')
    timer.current = setTimeout(async () => {
      const campo = CAMPOS.find(c => c.k === k)!
      try {
        const r = await fetch(`/api/panel/ecommerce/settings?restaurantId=${restaurantId}`, { cache: 'no-store' })
        const d = r.ok ? await r.json() : null
        if (!d?.config) throw new Error('sin config')
        const res = await fetch('/api/panel/ecommerce/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ restaurantId, config: { ...d.config, [campo.key]: v } }) })
        if (!res.ok) throw new Error('no ok')
        setGuardado(`✓ Guardado · ${campo.label} ${v} min`)
      } catch {
        toast.error('No se pudo guardar el tiempo')
      }
    }, 450)
  }, [restaurantId])
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])

  const fijar = (k: PosTiempo, n: number) => {
    const v = String(Math.max(0, Math.min(180, Math.round(n || 0))))
    setVals(p => (p ? { ...p, [k]: v } : p))
    guardar(k, v)
  }

  // Ubica el cuadro bajo el tiempo tocado, sin salirse de la pantalla.
  useLayoutEffect(() => {
    if (!abierto) return
    const s = stripRef.current, b = btnRefs.current[abierto], p = popRef.current
    if (!s || !b || !p) return
    const sr = s.getBoundingClientRect(), br = b.getBoundingClientRect()
    const w = p.offsetWidth
    setLeft(Math.max(8, Math.min(br.left - sr.left + br.width / 2 - w / 2, sr.width - w - 8)))
  }, [abierto, vals])

  // Cerrar tocando afuera o con Esc.
  useEffect(() => {
    if (!abierto) return
    const fuera = (e: MouseEvent) => {
      const t = e.target as Node
      if (popRef.current?.contains(t) || stripRef.current?.contains(t)) return
      onAbrir(null)
    }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onAbrir(null) }
    document.addEventListener('mousedown', fuera)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', fuera); document.removeEventListener('keydown', esc) }
  }, [abierto, onAbrir])
  useEffect(() => { setGuardado('') }, [abierto])

  if (!vals) return null
  const campo = abierto ? CAMPOS.find(c => c.k === abierto)! : null

  return (
    <div className="pos-tstrip" data-tour="pos-tiempos" ref={stripRef} role="group" aria-label={`Tiempos de entrega de ${sucursal}`}>
      {CAMPOS.map((c, i) => (
        <span key={c.k} style={{ display: 'contents' }}>
          {i > 0 && <i className="pos-tdot" />}
          <button
            ref={el => { btnRefs.current[c.k] = el }}
            className={`pos-tcell${abierto === c.k ? ' on' : ''}`}
            onClick={() => onAbrir(abierto === c.k ? null : c.k)}
            aria-label={`${c.label}: ${vals[c.k] || 'sin definir'} minutos. Cambiar`}
          >
            <span className="tn">{c.label}</span>
            <b>{vals[c.k] ? `${vals[c.k]} min` : '—'}<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg></b>
          </button>
        </span>
      ))}
      {campo && (
        <div className="pos-tone" ref={popRef} style={{ left }}>
          <button className="pos-fx" onClick={() => onAbrir(null)} aria-label="Cerrar">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12" /></svg>
          </button>
          <div className="t2">{campo.label} · {sucursal}</div>
          <p>{campo.desc}</p>
          <div className="pos-tstep">
            <button onClick={() => fijar(campo.k, aNum(vals[campo.k]) - 5)} aria-label="Restar 5 minutos">−</button>
            <label className="pos-tval" title="Toca para escribir">
              <input
                type="number" inputMode="numeric" min={0} max={180}
                value={vals[campo.k]}
                aria-label={`Minutos de ${campo.label}`}
                onChange={e => { const t = e.target.value; if (t === '') { setVals(p => (p ? { ...p, [campo.k]: '' } : p)); return } fijar(campo.k, aNum(t)) }}
                onKeyDown={e => { if (e.key === 'Enter') onAbrir(null) }}
              />
              <span>min</span>
            </label>
            <button onClick={() => fijar(campo.k, aNum(vals[campo.k]) + 5)} aria-label="Sumar 5 minutos">+</button>
          </div>
          <div className="pos-tquick">
            <button onClick={() => fijar(campo.k, aNum(vals[campo.k]) - 10)}>−10</button>
            <button onClick={() => fijar(campo.k, aNum(vals[campo.k]) + 10)}>+10</button>
            <button onClick={() => fijar(campo.k, aNum(vals[campo.k]) + 15)}>+15</button>
          </div>
          <div className="pos-tsaved">{guardado}</div>
        </div>
      )}
    </div>
  )
}
