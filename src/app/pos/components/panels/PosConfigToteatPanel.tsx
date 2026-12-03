'use client'

import { useState, useEffect, useCallback } from 'react'

function CopyField({ label, value }: { label: string; value: string }) {
  const copy = () => navigator.clipboard?.writeText(value).catch(() => {})
  return (
    <div>
      <div style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--ink-2)', marginBottom: 4 }}>{label}</div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'var(--sunk)', border: '1px solid var(--line)', borderRadius: 10, padding: '8px 10px' }}>
        <code style={{ flex: 1, minWidth: 0, fontFamily: 'var(--mono)', fontSize: '0.72rem', color: 'var(--ink)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{value}</code>
        <button onClick={copy} style={{ flexShrink: 0, padding: '5px 10px', borderRadius: 7, border: '1px solid var(--line)', background: 'var(--surface)', color: 'var(--ink-2)', fontFamily: 'var(--sans)', fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer' }}>Copiar</button>
      </div>
    </div>
  )
}

// "10 = S-1" por línea → { "10": "S-1" }. Tolerante a =, =>, :, , o tab.
function parseTableMapText(text: string): Record<string, string> {
  const map: Record<string, string> = {}
  for (const line of text.split(/[\n;]+/)) {
    const m = line.match(/^\s*(\d+)\s*(?:=>|=|:|,|\t)\s*(.+?)\s*$/)
    if (m) {
      const name = m[2].trim().replace(/^['"]+|['"]+$/g, '').trim().slice(0, 40)
      if (name) map[m[1]] = name
    }
  }
  return map
}
function serializeTableMap(map: Record<string, string>): string {
  return Object.entries(map).sort((a, b) => Number(a[0]) - Number(b[0])).map(([k, v]) => `${k} = ${v}`).join('\n')
}

export default function PosConfigToteatPanel({ restaurantId, title, onBack }: { restaurantId: string; title?: string; onBack?: () => void; onDone?: () => void }) {
  const [toteatToken,   setToteatToken]   = useState<string | null>(null)
  const [testingToteat, setTestingToteat] = useState(false)
  const [toteatMsg,     setToteatMsg]     = useState('')
  const [tableMapText,  setTableMapText]  = useState('')
  const [savingTables,  setSavingTables]  = useState(false)
  const [tablesMsg,     setTablesMsg]     = useState('')
  const [missing, setMissing] = useState<{ products: { name: string; price: number }[]; modifiersPaid: { name: string; price: number }[]; modifiersFree: { name: string }[] } | null>(null)
  useEffect(() => {
    if (!restaurantId) return
    fetch(`/api/panel/ecommerce/pos-orders/toteat-missing-codes?restaurantId=${restaurantId}`)
      .then(r => (r.ok ? r.json() : null))
      .then(d => { if (d?.ok) setMissing(d) })
      .catch(() => {})
  }, [restaurantId])

  const loadToteat = useCallback(async () => {
    if (!restaurantId) return
    try {
      const r = await fetch(`/api/panel/ecommerce/pos-orders/config?restaurantId=${restaurantId}`)
      const d = await r.json()
      if (r.ok) setToteatToken(d.token ?? null)
    } catch { /* noop */ }
  }, [restaurantId])
  useEffect(() => { loadToteat() }, [loadToteat])

  // Carga el diccionario de mesas (centroPedidosConfig.toteatTableMap).
  useEffect(() => {
    if (!restaurantId) return
    let alive = true
    fetch(`/api/panel/ecommerce/pos-orders/settings?restaurantId=${restaurantId}`)
      .then(r => (r.ok ? r.json() : null))
      .then(d => {
        if (!alive) return
        const map = (d?.config?.toteatTableMap && typeof d.config.toteatTableMap === 'object') ? d.config.toteatTableMap as Record<string, string> : {}
        setTableMapText(serializeTableMap(map))
      })
      .catch(() => {})
    return () => { alive = false }
  }, [restaurantId])

  const saveTableMap = async () => {
    if (!restaurantId) return
    setSavingTables(true); setTablesMsg('')
    try {
      const map = parseTableMapText(tableMapText)
      const r = await fetch('/api/panel/ecommerce/pos-orders/settings', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ restaurantId, config: { toteatTableMap: map } }),
      })
      if (r.ok) {
        const n = Object.keys(map).length
        setTableMapText(serializeTableMap(map))
        setTablesMsg(`✓ Guardado — ${n} ${n === 1 ? 'mesa' : 'mesas'}.`)
      } else { const d = await r.json().catch(() => ({})); setTablesMsg(d.error || 'No se pudo guardar') }
    } catch { setTablesMsg('Error de conexión') }
    setSavingTables(false)
  }

  const generateToteatToken = async () => {
    if (!restaurantId) return
    try {
      const r = await fetch('/api/panel/ecommerce/pos-orders/config', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ restaurantId }),
      })
      const d = await r.json()
      if (r.ok) { setToteatToken(d.token); setToteatMsg('Token generado') }
      else setToteatMsg(d.error || 'Error al generar')
    } catch { setToteatMsg('Error de conexión') }
  }

  const testToteat = async () => {
    if (!restaurantId) return
    setTestingToteat(true); setToteatMsg('')
    try {
      const r = await fetch('/api/panel/ecommerce/pos-orders/test', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ restaurantId }),
      })
      const d = await r.json()
      if (!r.ok) { setToteatMsg(d.error || 'La prueba falló'); setTestingToteat(false); return }
      const created = d.webhook?.created ?? 0
      setToteatMsg(created > 0 ? '✓ Funciona — pedido de prueba recibido en el tablero.' : 'El webhook respondió, pero no creó el pedido de prueba.')
      loadToteat()
    } catch { setToteatMsg('Error de conexión') }
    setTestingToteat(false)
  }

  const webhookBase     = typeof window !== 'undefined' ? window.location.origin : 'https://quierocomer.com'
  const webhookUrl      = `${webhookBase}/api/ecommerce/toteat/webhook`
  const webhookUrlToken = toteatToken ? `${webhookUrl}?token=${toteatToken}` : webhookUrl

  const amberBtn: React.CSSProperties = { padding: '12px 14px', borderRadius: 12, border: 'none', background: 'var(--amber)', color: '#fff', fontWeight: 700, fontSize: '0.88rem', cursor: 'pointer', fontFamily: 'var(--sans)' }
  const clp = (n: number) => '$' + Math.round(n || 0).toLocaleString('es-CL')
  const codeRow: React.CSSProperties = { display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: '0.8rem', padding: '5px 0', borderTop: '1px solid var(--line)' }

  return (
    <div className="pos-scroll">
      <div style={{ padding: '20px 16px 48px', maxWidth: 520, margin: '0 auto', width: '100%' }}>
        {title && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 20 }}>
            {onBack && <button onClick={onBack} style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '5px 10px', border: '1px solid var(--line)', borderRadius: 10, background: 'var(--sunk)', cursor: 'pointer', color: 'var(--ink-2)', fontFamily: 'var(--sans)', fontSize: '0.82rem', fontWeight: 600, flexShrink: 0 }}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="M15 18l-6-6 6-6"/></svg></button>}
            <p className="pos-inner-title" style={{ margin: 0 }}>{title}</p>
          </div>
        )}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>

          <p style={{ fontSize: '0.82rem', color: 'var(--ink-2)', margin: 0, lineHeight: 1.5 }}>
            En Toteat, configura el <strong>Post Hook URL</strong> de pedidos con esta URL y agrega el header <strong>x-webhook-token</strong>. Si Toteat no permite headers, usa la URL con token incluido.
          </p>

          {!toteatToken ? (
            <button onClick={generateToteatToken} style={{ ...amberBtn, alignSelf: 'flex-start' }}>Generar token del local</button>
          ) : (
            <>
              <CopyField label="Post Hook URL" value={webhookUrl} />
              <CopyField label="Header · x-webhook-token" value={toteatToken} />
              <CopyField label="URL con token incluido" value={webhookUrlToken} />
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <button onClick={testToteat} disabled={testingToteat} style={{ ...amberBtn, opacity: testingToteat ? 0.6 : 1 }}>
                  {testingToteat ? 'Probando…' : '📡 Probar conexión'}
                </button>
                <span style={{ fontSize: '0.74rem', color: 'var(--ink-3)', flex: 1 }}>Envía un pedido de prueba para verificar el token.</span>
              </div>
              {toteatMsg && <p style={{ fontSize: '0.82rem', fontWeight: 600, color: toteatMsg.startsWith('✓') ? '#16a34a' : '#e05252', margin: 0 }}>{toteatMsg}</p>}
              <button onClick={generateToteatToken} style={{ alignSelf: 'flex-start', background: 'none', border: 'none', color: 'var(--ink-3)', fontSize: '0.72rem', fontWeight: 600, textDecoration: 'underline', cursor: 'pointer', padding: 0, fontFamily: 'var(--sans)' }}>Regenerar token (invalida el anterior)</button>
            </>
          )}

          {/* ── Diccionario de mesas (ID de Toteat → nombre visible en el POS) ── */}
          <div style={{ borderTop: '1px solid var(--line)', paddingTop: 16, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div>
              <div style={{ fontSize: '0.92rem', fontWeight: 800, color: 'var(--ink)' }}>Nombres de las mesas</div>
              <p style={{ fontSize: '0.78rem', color: 'var(--ink-2)', margin: '2px 0 0', lineHeight: 1.5 }}>
                Toteat identifica cada mesa con un número. Acá le pones el nombre con el que se verá en el POS (ej. <strong>S-1</strong>, <strong>T-1</strong>, <strong>C-1</strong>). Una por línea, con el formato <code style={{ fontFamily: 'var(--mono)' }}>ID = Nombre</code>.
              </p>
            </div>
            <textarea
              value={tableMapText}
              onChange={e => setTableMapText(e.target.value)}
              rows={8}
              spellCheck={false}
              placeholder={'10 = S-1\n20 = S-2\n60 = T-1\n210 = C-1'}
              style={{ width: '100%', padding: '10px 12px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--sunk)', color: 'var(--ink)', fontFamily: 'var(--mono)', fontSize: '0.8rem', lineHeight: 1.6, outline: 'none', resize: 'vertical', boxSizing: 'border-box' }}
            />
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <button onClick={saveTableMap} disabled={savingTables} style={{ ...amberBtn, opacity: savingTables ? 0.6 : 1 }}>
                {savingTables ? 'Guardando…' : 'Guardar mesas'}
              </button>
              {tablesMsg && <span style={{ fontSize: '0.8rem', fontWeight: 600, color: tablesMsg.startsWith('✓') ? '#16a34a' : '#e05252' }}>{tablesMsg}</span>}
            </div>
            <p style={{ fontSize: '0.72rem', color: 'var(--ink-3)', margin: 0, lineHeight: 1.5 }}>
              Las mesas que no estén en la lista se mostrarán como “Mesa &lt;número&gt;”. El cambio aplica a los pedidos nuevos que lleguen de Toteat.
            </p>
          </div>

          {/* ── Productos y modificadores SIN código Toteat ── */}
          {missing && (
            <div style={{ borderTop: '1px solid var(--line)', paddingTop: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div>
                <div style={{ fontSize: '0.92rem', fontWeight: 800, color: 'var(--ink)' }}>Productos y modificadores sin código</div>
                <p style={{ fontSize: '0.78rem', color: 'var(--ink-2)', margin: '2px 0 0', lineHeight: 1.5 }}>
                  Toteat exige un código por producto. Los <strong>productos</strong> sin código no se pueden comandar a Toteat. Los <strong>modificadores con precio</strong> sin código no se itemizan (su valor igual va en el total). Mapea su código en la carta.
                </p>
              </div>

              {/* Pendiente REAL = productos sin código o modificadores CON precio sin
                  código. Los modificadores gratis no necesitan código (no afectan el
                  total), así que no cuentan como pendiente. */}
              {(missing.products.length === 0 && missing.modifiersPaid.length === 0) ? (
                <div style={{ fontSize: '0.84rem', fontWeight: 700, color: '#16a34a' }}>✓ Todos los productos y modificadores tienen código Toteat.</div>
              ) : (
                <>
                  {missing.products.length > 0 && (
                    <div style={{ borderRadius: 12, border: '1px solid rgba(239,68,68,0.3)', background: 'rgba(239,68,68,0.06)', padding: '10px 12px' }}>
                      <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#b91c1c', marginBottom: 2 }}>⚠️ Productos sin código ({missing.products.length}) — bloquean el envío a Toteat</div>
                      {missing.products.map(p => (
                        <div key={p.name} style={codeRow}><span style={{ color: 'var(--ink)', fontWeight: 600 }}>{p.name}</span><span style={{ fontFamily: 'var(--mono)', color: 'var(--ink-2)', flexShrink: 0 }}>{clp(p.price)}</span></div>
                      ))}
                    </div>
                  )}
                  {missing.modifiersPaid.length > 0 && (
                    <div style={{ borderRadius: 12, border: '1px solid rgba(245,158,11,0.35)', background: 'rgba(245,158,11,0.08)', padding: '10px 12px' }}>
                      <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#b45309', marginBottom: 2 }}>Modificadores con precio sin código ({missing.modifiersPaid.length})</div>
                      {missing.modifiersPaid.map(m => (
                        <div key={m.name} style={codeRow}><span style={{ color: 'var(--ink)', fontWeight: 600 }}>{m.name}</span><span style={{ fontFamily: 'var(--mono)', color: 'var(--ink-2)', flexShrink: 0 }}>+{clp(m.price)}</span></div>
                      ))}
                    </div>
                  )}
                  {missing.modifiersFree.length > 0 && (
                    <p style={{ fontSize: '0.74rem', color: 'var(--ink-3)', margin: 0, lineHeight: 1.5 }}>
                      Modificadores gratis sin código (opcional, no afectan el total): {missing.modifiersFree.map(m => m.name).join(', ')}.
                    </p>
                  )}
                </>
              )}
            </div>
          )}

        </div>
      </div>
    </div>
  )
}
