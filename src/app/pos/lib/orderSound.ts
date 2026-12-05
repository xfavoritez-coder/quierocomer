'use client'

// Sonido de aviso de pedidos (ecommerce) en el POS. Se puede elegir entre varios
// sonidos (incluido uno tipo teléfono "riiing"). Flag + tipo se guardan por equipo
// en localStorage. Se genera con Web Audio (sin archivos) y suena FUERTE. La primera
// activación debe venir de un gesto del usuario para desbloquear el audio.

const KEY_ON = 'pos_order_sound'
const KEY_TYPE = 'pos_order_sound_type'
const KEY_TYPES_OFF = 'pos_order_sound_types_off' // tipos de pedido SILENCIADOS (lista); vacío = todos suenan
const KEY_VOL = 'pos_order_sound_vol' // volumen 0..1 (default 1 = máximo, comportamiento histórico)

export type SoundType = 'beeps' | 'telefono' | 'campana' | 'alarma'
export const SOUND_OPTIONS: { id: SoundType; label: string }[] = [
  { id: 'beeps', label: 'Beeps' },
  { id: 'telefono', label: 'Teléfono (riiing)' },
  { id: 'campana', label: 'Campana' },
  { id: 'alarma', label: 'Alarma' },
]

// ── Tipos de pedido que pueden sonar ──────────────────────────────
// El usuario marca/desmarca cuáles disparan el sonido al entrar un pedido nuevo.
export type OrderTypeKey = 'delivery' | 'pickup' | 'mesa' | 'ubereats' | 'toteat' | 'otro'
export const ORDER_TYPES: { id: OrderTypeKey; label: string; hint: string }[] = [
  { id: 'delivery', label: 'Delivery', hint: 'Pedidos a domicilio de tu tienda y app' },
  { id: 'pickup', label: 'Retiro / Para llevar', hint: 'Pedidos para retirar en el local' },
  { id: 'mesa', label: 'Mesa / Salón', hint: 'Pedidos tomados en una mesa' },
  { id: 'ubereats', label: 'Uber Eats', hint: 'Pedidos del marketplace de Uber Eats' },
  { id: 'toteat', label: 'Toteat / integración', hint: 'Pedidos que entran por Toteat' },
  { id: 'otro', label: 'Otros', hint: 'Cualquier otro origen de pedido' },
]

/** Clasifica una fila cruda de PosOrder (payload del realtime) en un tipo de pedido. */
export function classifyOrderType(row: {
  provider?: string | null; saleType?: string | null; isDelivery?: boolean | null;
  tableLabel?: string | null; vendorName?: string | null;
} | null | undefined): OrderTypeKey {
  if (!row) return 'otro'
  const provider = String(row.provider || '').toLowerCase()
  const saleType = String(row.saleType || '').toLowerCase()
  const vendor = String(row.vendorName || '').toLowerCase()
  if (provider === 'toteat') return 'toteat'
  if (provider === 'ubereats' || /uber\s*eats/.test(vendor)) return 'ubereats'
  if (saleType === 'dine-in' || String(row.tableLabel || '').trim()) return 'mesa'
  if (row.isDelivery || saleType === 'delivery') return 'delivery'
  if (saleType === 'pickup') return 'pickup'
  return 'otro'
}

/** Tipos de pedido silenciados (no suenan). Vacío ⇒ todos suenan (default). */
export function getDisabledOrderTypes(): OrderTypeKey[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = localStorage.getItem(KEY_TYPES_OFF)
    if (!raw) return []
    const arr = JSON.parse(raw)
    return Array.isArray(arr) ? arr.filter((x): x is OrderTypeKey => typeof x === 'string') : []
  } catch { return [] }
}
export function isOrderTypeSoundEnabled(key: OrderTypeKey): boolean {
  return !getDisabledOrderTypes().includes(key)
}
export function setOrderTypeSoundEnabled(key: OrderTypeKey, enabled: boolean): void {
  if (typeof window === 'undefined') return
  try {
    const set = new Set(getDisabledOrderTypes())
    if (enabled) set.delete(key); else set.add(key)
    localStorage.setItem(KEY_TYPES_OFF, JSON.stringify([...set]))
  } catch { /* noop */ }
  try { window.dispatchEvent(new Event('pos-order-sound-change')) } catch { /* noop */ }
}

let _ctx: AudioContext | null = null

// defaultWhenUnset: qué devolver si el usuario NUNCA tocó el toggle en este
// dispositivo. El POS usa false (silencioso hasta activar); el Centro de pedidos
// y la bandeja de ecommerce usan true (históricamente siempre sonaban), de modo
// que solo un OFF explícito los silencia.
export function isOrderSoundEnabled(defaultWhenUnset = false): boolean {
  if (typeof window === 'undefined') return defaultWhenUnset
  try {
    const v = localStorage.getItem(KEY_ON)
    if (v === null) return defaultWhenUnset
    return v === '1'
  } catch { return defaultWhenUnset }
}
export function setOrderSoundEnabled(v: boolean): void {
  if (typeof window === 'undefined') return
  try { localStorage.setItem(KEY_ON, v ? '1' : '0') } catch { /* noop */ }
  try { window.dispatchEvent(new Event('pos-order-sound-change')) } catch { /* noop */ }
}
export function getOrderSoundType(): SoundType {
  if (typeof window === 'undefined') return 'beeps'
  try {
    const v = localStorage.getItem(KEY_TYPE)
    if (v === 'telefono' || v === 'campana' || v === 'alarma' || v === 'beeps') return v
  } catch { /* noop */ }
  return 'beeps'
}
export function setOrderSoundType(t: SoundType): void {
  if (typeof window === 'undefined') return
  try { localStorage.setItem(KEY_TYPE, t) } catch { /* noop */ }
  try { window.dispatchEvent(new Event('pos-order-sound-change')) } catch { /* noop */ }
}

/** Volumen del aviso, 0..1. Default 1 (máximo) = comportamiento histórico. */
export function getOrderSoundVolume(): number {
  if (typeof window === 'undefined') return 1
  try {
    const v = parseFloat(localStorage.getItem(KEY_VOL) || '')
    if (Number.isFinite(v)) return Math.min(1, Math.max(0, v))
  } catch { /* noop */ }
  return 1
}
export function setOrderSoundVolume(v: number): void {
  if (typeof window === 'undefined') return
  const clamped = Math.min(1, Math.max(0, Number.isFinite(v) ? v : 1))
  try { localStorage.setItem(KEY_VOL, String(clamped)) } catch { /* noop */ }
  try { window.dispatchEvent(new Event('pos-order-sound-change')) } catch { /* noop */ }
}

function ctx(): AudioContext | null {
  if (typeof window === 'undefined') return null
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AC) return null
    if (!_ctx) _ctx = new AC()
    if (_ctx.state === 'suspended') { void _ctx.resume() }
    return _ctx
  } catch { return null }
}

/** Desbloquea el audio (llamar desde un gesto del usuario, ej. el toggle). */
export function primeOrderSound(): void { ctx() }

// ── Sonidos ───────────────────────────────────────────────────────
function beep(c: AudioContext, master: GainNode, start: number, freq: number, dur: number, type: OscillatorType = 'square') {
  const o = c.createOscillator()
  const g = c.createGain()
  o.type = type
  o.frequency.value = freq
  g.gain.setValueAtTime(0.0001, start)
  g.gain.exponentialRampToValueAtTime(0.95, start + 0.012)
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur)
  o.connect(g); g.connect(master)
  o.start(start); o.stop(start + dur + 0.02)
}

function playBeeps(c: AudioContext, master: GainNode, t0: number) {
  beep(c, master, t0 + 0.00, 988, 0.22)
  beep(c, master, t0 + 0.26, 1319, 0.22)
  beep(c, master, t0 + 0.60, 988, 0.22)
  beep(c, master, t0 + 0.86, 1319, 0.22)
}

function playAlarma(c: AudioContext, master: GainNode, t0: number) {
  // Urgente: beeps rápidos y agudos (tipo alarma).
  for (let i = 0; i < 6; i++) beep(c, master, t0 + i * 0.16, 1760, 0.10, 'square')
}

function playCampana(c: AudioContext, master: GainNode, t0: number) {
  // Campana: fundamental + armónicos con decaimiento, golpeada 2 veces.
  const strike = (start: number) => {
    const partials = [{ f: 660, g: 0.9, d: 1.1 }, { f: 1320, g: 0.5, d: 0.9 }, { f: 1980, g: 0.25, d: 0.6 }]
    for (const p of partials) {
      const o = c.createOscillator(); const g = c.createGain()
      o.type = 'sine'; o.frequency.value = p.f
      g.gain.setValueAtTime(0.0001, start)
      g.gain.exponentialRampToValueAtTime(p.g, start + 0.006)
      g.gain.exponentialRampToValueAtTime(0.0001, start + p.d)
      o.connect(g); g.connect(master)
      o.start(start); o.stop(start + p.d + 0.02)
    }
  }
  strike(t0); strike(t0 + 0.6)
}

function playTelefono(c: AudioContext, master: GainNode, t0: number) {
  // Teléfono "riiing riiing riiing": 3 timbres con warble entre dos tonos.
  const rings = 3, ringDur = 0.9, gap = 0.35, step = 0.045
  for (let r = 0; r < rings; r++) {
    const start = t0 + r * (ringDur + gap)
    const o = c.createOscillator(); o.type = 'triangle'
    const g = c.createGain()
    g.gain.setValueAtTime(0.0001, start)
    g.gain.exponentialRampToValueAtTime(0.95, start + 0.02)
    g.gain.setValueAtTime(0.95, start + ringDur - 0.06)
    g.gain.exponentialRampToValueAtTime(0.0001, start + ringDur)
    for (let tt = 0; tt < ringDur; tt += step * 2) {
      o.frequency.setValueAtTime(480, start + tt)
      o.frequency.setValueAtTime(620, start + Math.min(tt + step, ringDur))
    }
    o.connect(g); g.connect(master)
    o.start(start); o.stop(start + ringDur + 0.02)
  }
}

/** Sonido de advertencia Delifast: dos tonos graves cortos (distinto al de pedido nuevo). */
export function playDelifastWarning(): void {
  const c = ctx()
  if (!c) return
  const master = c.createGain()
  master.gain.value = getOrderSoundVolume()
  master.connect(c.destination)
  const t0 = c.currentTime + 0.02
  // Dos tonos graves y cortos — claramente distinto al beep agudo de nuevo pedido.
  beep(c, master, t0, 440, 0.18, 'sawtooth')
  beep(c, master, t0 + 0.25, 330, 0.28, 'sawtooth')
}

/** Reproduce el sonido elegido (o uno dado), fuerte. */
export function playOrderAlert(type?: SoundType): void {
  const c = ctx()
  if (!c) return
  const master = c.createGain()
  master.gain.value = getOrderSoundVolume()
  master.connect(c.destination)
  const t0 = c.currentTime + 0.02
  const t = type ?? getOrderSoundType()
  if (t === 'telefono') playTelefono(c, master, t0)
  else if (t === 'campana') playCampana(c, master, t0)
  else if (t === 'alarma') playAlarma(c, master, t0)
  else playBeeps(c, master, t0)
}
