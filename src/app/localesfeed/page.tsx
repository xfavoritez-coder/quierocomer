'use client'

import { useState, useEffect, useMemo, useRef } from 'react'

type Local = {
  name: string
  address: string
  lat: number
  lng: number
  website: string
  provider: string
  rating: number
  reviews: number
  comuna: string
  extracted?: 'ok' | 'fail' | null
}

type PlaceResult = {
  id: string
  name: string
  address: string
  lat: number
  lng: number
  mapsUrl: string
  website: string | null
  rating: number | null
  reviews: number | null
}

const PROVIDER_COLORS: Record<string, string> = {
  Fudo: '#4ade80',
  Justo: '#60a5fa',
  OlaClick: '#f59e0b',
  Queresto: '#a78bfa',
  Gourmedia: '#f472b6',
  Toteat: '#fb923c',
  InfluyeApp: '#34d399',
}

const LOCALSTORAGE_KEY = 'qc_mapa_places'
const PROSPECTOS_KEY = 'qc_mapa_prospectos'

export default function LocalesFeedPage() {
  const [tab, setTab] = useState<'lista' | 'mapa'>('mapa')

  // Read tab from URL on mount
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    if (params.get('tab') === 'mapa') setTab('mapa')
  }, [])

  return (
    <div style={{ background: '#111', minHeight: '100vh', color: '#fff', fontFamily: 'system-ui, -apple-system, sans-serif' }}>
      <div style={{ maxWidth: 900, margin: '0 auto', padding: '24px 16px 60px' }}>

        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 16, marginBottom: 4 }}>
          <h1 style={{ fontSize: 26, fontWeight: 700, margin: 0 }}>Locales con carta extraíble</h1>
        </div>

        {/* Tabs */}
        <div style={{ display: 'flex', gap: 0, marginBottom: 20, borderBottom: '1px solid #222', marginTop: 16 }}>
          <TabButton active={tab === 'mapa'} onClick={() => setTab('mapa')}>Prospección mapa</TabButton>
          <TabButton active={tab === 'lista'} onClick={() => setTab('lista')}>Lista proveedores</TabButton>
        </div>

        {tab === 'lista' && <TabLista />}
        {tab === 'mapa' && <TabMapa />}
      </div>
    </div>
  )
}

// ---- TAB LISTA (original) ----

function TabLista() {
  const [locales, setLocales] = useState<Local[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<string | null>(null)
  const [comunaFilter, setComunaFilter] = useState<string | null>(null)
  const [search, setSearch] = useState('')

  useEffect(() => {
    fetch('/locales-feed.json')
      .then(r => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`)
        return r.json()
      })
      .then(data => { setLocales(data); setLoading(false) })
      .catch(e => { setError(e.message ?? 'Error desconocido'); setLoading(false) })
  }, [])

  const providers = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const l of locales) counts[l.provider] = (counts[l.provider] || 0) + 1
    return Object.entries(counts).sort(([, a], [, b]) => b - a)
  }, [locales])

  const comunas = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const l of locales) if (l.comuna) counts[l.comuna] = (counts[l.comuna] || 0) + 1
    return Object.entries(counts).sort(([a], [b]) => a.localeCompare(b))
  }, [locales])

  const filtered = useMemo(() => {
    const q = search.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    return locales.filter(l =>
      (!filter || l.provider === filter) &&
      (!comunaFilter || l.comuna === comunaFilter) &&
      (!q || l.name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').includes(q) ||
       l.address.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').includes(q))
    ).sort((a, b) => (b.rating || 0) - (a.rating || 0))
  }, [locales, filter, comunaFilter, search])

  if (loading) {
    return <div style={{ padding: 40, textAlign: 'center', color: '#666', fontSize: 14 }}>Cargando locales...</div>
  }

  if (error) {
    return (
      <div style={{ padding: 40, textAlign: 'center', color: '#888' }}>
        <p style={{ fontSize: 15, color: '#ef4444', marginBottom: 8 }}>Error al cargar locales-feed.json</p>
        <p style={{ fontSize: 13, color: '#555' }}>{error}</p>
      </div>
    )
  }

  if (locales.length === 0) {
    return (
      <div style={{ padding: 40, textAlign: 'center', color: '#888' }}>
        <p style={{ fontSize: 15 }}>No hay locales en el feed</p>
        <p style={{ fontSize: 13, color: '#555', marginTop: 8 }}>
          Ejecuta: <code style={{ background: '#222', padding: '2px 8px', borderRadius: 4 }}>npx ts-node --skip-project scripts/listar-santiago-proveedores.ts</code>
        </p>
      </div>
    )
  }

  return (
    <>
      <p style={{ fontSize: 14, color: '#666', margin: '0 0 16px' }}>
        {locales.length} restaurantes en Santiago con proveedores de carta digital
      </p>

      <input
        type="text" value={search} onChange={e => setSearch(e.target.value)}
        placeholder="Buscar por nombre o dirección..."
        style={{
          width: '100%', padding: '12px 16px', borderRadius: 12, fontSize: 14,
          background: '#1a1a1a', border: '1px solid #2a2a2a', color: '#fff',
          outline: 'none', marginBottom: 14, boxSizing: 'border-box',
        }}
      />

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
        <Chip active={!filter} onClick={() => setFilter(null)} color="#F4A623">Todos ({locales.length})</Chip>
        {providers.map(([p, count]) => (
          <Chip key={p} active={filter === p} onClick={() => setFilter(filter === p ? null : p)} color={PROVIDER_COLORS[p]}>
            {p} ({count})
          </Chip>
        ))}
      </div>

      <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginBottom: 20, maxHeight: 80, overflowY: 'auto' }}>
        <MiniChip active={!comunaFilter} onClick={() => setComunaFilter(null)}>Todas</MiniChip>
        {comunas.map(([c, count]) => (
          <MiniChip key={c} active={comunaFilter === c} onClick={() => setComunaFilter(comunaFilter === c ? null : c)}>
            {c} ({count})
          </MiniChip>
        ))}
      </div>

      <p style={{ fontSize: 12, color: '#444', marginBottom: 12 }}>{filtered.length} resultado{filtered.length !== 1 ? 's' : ''}</p>

      <div style={{ display: 'grid', gridTemplateColumns: '2fr 2fr 100px 60px 80px', padding: '8px 14px', fontSize: 11, color: '#555', fontWeight: 600, textTransform: 'uppercase', letterSpacing: 0.5, borderBottom: '1px solid #222' }}>
        <span>Local</span><span>Dirección</span><span>Proveedor</span><span>Estado</span><span style={{ textAlign: 'right' }}>Rating</span>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column' }}>
        {filtered.map((l, i) => (
          <div key={i} style={{ display: 'grid', gridTemplateColumns: '2fr 2fr 100px 60px 80px', padding: '12px 14px', alignItems: 'center', borderBottom: '1px solid #1a1a1a', transition: 'background 0.1s' }}
            onMouseOver={e => (e.currentTarget.style.background = '#1a1a1a')}
            onMouseOut={e => (e.currentTarget.style.background = 'transparent')}
          >
            <div>
              <p style={{ fontSize: 14, fontWeight: 600, color: '#fff', margin: 0 }}>{l.name}</p>
              <a href={l.website} target="_blank" rel="noopener noreferrer" style={{ fontSize: 11, color: PROVIDER_COLORS[l.provider] || '#888', textDecoration: 'none', wordBreak: 'break-all' }}>
                {l.website.replace(/https?:\/\//, '').substring(0, 50)}
              </a>
            </div>
            <p style={{ fontSize: 13, color: '#888', margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{l.address || '—'}</p>
            <span style={{ padding: '4px 10px', borderRadius: 8, fontSize: 11, fontWeight: 600, background: `${PROVIDER_COLORS[l.provider] || '#888'}15`, color: PROVIDER_COLORS[l.provider] || '#888', textAlign: 'center' }}>{l.provider}</span>
            <div>
              {l.extracted === 'ok' && <span style={{ fontSize: 10, color: '#4ade80', fontWeight: 600 }}>Extraído</span>}
              {l.extracted === 'fail' && <span style={{ fontSize: 10, color: '#ef4444', fontWeight: 600 }}>Falló</span>}
              {!l.extracted && <span style={{ fontSize: 10, color: '#555' }}>Pendiente</span>}
            </div>
            <div style={{ textAlign: 'right' }}>
              {l.rating ? (
                <>
                  <span style={{ fontSize: 13, color: '#F4A623', fontWeight: 600 }}>⭐ {l.rating}</span>
                  <p style={{ fontSize: 10, color: '#444', margin: '1px 0 0' }}>{l.reviews} reviews</p>
                </>
              ) : <span style={{ fontSize: 12, color: '#333' }}>—</span>}
            </div>
          </div>
        ))}
      </div>

      {filtered.length === 0 && <div style={{ padding: 40, textAlign: 'center', color: '#444' }}>No se encontraron resultados</div>}
    </>
  )
}

// ---- TAB MAPA ----

type ProspectoResult = {
  id: string
  name: string
  address: string
  mapsUrl: string
  status: 'encontrado' | 'sin_plataforma' | 'sin_fotos'
  provider?: string
  cartaUrl?: string
  fuenteMatch?: string
}

type ImportResult = {
  status: 'importing' | 'ok' | 'error'
  slug?: string
  dishCount?: number
  error?: string
  unmappedCategories?: string[]
  isShowcase?: boolean
}

const EXTRACTABLE_PROVIDERS = new Set([
  'Justo', 'OlaClick', 'UberEats', 'Fudo', 'Mercat', 'Gourmedia',
  'Rappi', 'Queresto', 'Toteat', 'InfluyeApp', 'Web propia',
])
// PedidosYa bloquea scraping con 403 + CAPTCHA — no extractable
const BLOCKED_PROVIDERS = new Set(['PedidosYa'])

// Extrae la comuna de una dirección chilena tipo "Calle 123, Comuna, Región Metropolitana"
function extractComuna(address: string): string {
  const parts = address.split(',').map(s => s.trim()).filter(Boolean)
  if (parts.length < 2) return ''
  const candidate = parts.length >= 3 ? parts[parts.length - 2] : parts[parts.length - 1]
  return candidate.replace(/^\d+\s*/, '').trim()
}

function TabMapa() {
  const [places, setPlaces] = useState<PlaceResult[]>([])
  const [search, setSearch] = useState(() => {
    if (typeof window !== 'undefined') {
      return new URLSearchParams(window.location.search).get('q') ?? ''
    }
    return ''
  })
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [lastAddedId, setLastAddedId] = useState<string | null>(null)

  // Prospecting state
  const [prospecting, setProspecting] = useState(false)
  const [prospectLog, setProspectLog] = useState<string[]>([])
  const [prospectMap, setProspectMap] = useState<Record<string, ProspectoResult>>({})
  const [processingId, setProcessingId] = useState<string | null>(null)
  const [prospectDone, setProspectDone] = useState(false)
  const abortRef = useRef<AbortController | null>(null)
  const logContainerRef = useRef<HTMLDivElement>(null)

  // Import state
  const [importing, setImporting] = useState(false)
  const [importMap, setImportMap] = useState<Record<string, ImportResult>>({})
  const [importProgress, setImportProgress] = useState<{ current: number; total: number; name: string } | null>(null)

  // Manual carta URL editing
  const [editingCartaId, setEditingCartaId] = useState<string | null>(null)
  const [editingCartaUrl, setEditingCartaUrl] = useState('')

  // Manual provider override
  const [editingProviderId, setEditingProviderId] = useState<string | null>(null)

  async function saveProvider(placeId: string, provider: string) {
    const prev = prospectMap[placeId]
    if (!prev) return
    const updated = { ...prev, provider }
    await fetch('/api/mapalocales/prospectos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ result: updated }),
    }).catch(() => {})
    setProspectMap(m => ({ ...m, [placeId]: updated }))
    setEditingProviderId(null)
  }

  // Modal de categorías sin mapear
  const [normModal, setNormModal] = useState<{ slug: string; placeId: string; categories: string[] } | null>(null)

  // Modal de revisión de carta completa
  const [cartaModal, setCartaModal] = useState<{ slug: string; name: string } | null>(null)

  // Slugs con taxonomía corriendo en background
  const [taxPendingSlugs, setTaxPendingSlugs] = useState<Set<string>>(new Set())

  // Modal agregar manual
  const [addModal, setAddModal] = useState(false)

  // Modal showcase — null=cerrado, {}=sin prefill, {mapsUrl,name,...}=prefill desde fila
  const [showcaseModal, setShowcaseModal] = useState<{ mapsUrl?: string; placeId?: string; name?: string; address?: string; lat?: number; lng?: number } | null>(null)

  // Polling: detectar cuando la taxonomía termina. Timeout de 3 min para no colgar el spinner.
  useEffect(() => {
    if (taxPendingSlugs.size === 0) return
    let attempts = 0
    const MAX_ATTEMPTS = 30 // 30 × 6s = 3 min
    const timer = setInterval(async () => {
      attempts++
      const done: string[] = []
      await Promise.allSettled([...taxPendingSlugs].map(async (slug) => {
        try {
          const r = await fetch(`/api/mapalocales/carta?slug=${encodeURIComponent(slug)}`)
          const d = await r.json()
          const classified = d?.categories?.some((c: any) => c.dishes?.some((dish: any) => dish.txDishType?.length > 0))
          if (classified || attempts >= MAX_ATTEMPTS) done.push(slug)
        } catch {}
      }))
      if (done.length > 0) {
        setTaxPendingSlugs(s => { const next = new Set(s); done.forEach(sl => next.delete(sl)); return next })
      }
    }, 6000)
    return () => clearInterval(timer)
  }, [taxPendingSlugs])

  async function saveCartaUrl(placeId: string, url: string) {
    if (!url.trim()) return
    // Detect provider from URL
    const u = url.toLowerCase()
    const provider = u.includes('ubereats.com') ? 'UberEats'
      : u.includes('pedidosya.cl') ? 'PedidosYa'
      : u.includes('rappi.cl') || u.includes('rappi.com') ? 'Rappi'
      : u.includes('getjusto.com') || u.includes('/pedir') ? 'Justo'
      : u.includes('fu.do') ? 'Fudo'
      : u.includes('ola.click') ? 'OlaClick'
      : u.includes('gour.media') ? 'Gourmedia'
      : u.includes('toteat.app') ? 'Toteat'
      : u.includes('mer-cat.com') || u.includes('mercat') ? 'Mercat'
      : u.includes('queresto.com') ? 'Queresto'
      : u.includes('influye.app') || u.includes('influyeapp') ? 'InfluyeApp'
      : 'Web propia'
    const result: ProspectoResult = {
      id: placeId,
      name: places.find(p => p.id === placeId)?.name ?? '',
      address: places.find(p => p.id === placeId)?.address ?? '',
      mapsUrl: places.find(p => p.id === placeId)?.mapsUrl ?? '',
      status: 'encontrado',
      provider,
      cartaUrl: url.trim(),
      fuenteMatch: 'maps-website',
    }
    await fetch('/api/mapalocales/prospectos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ result }),
    })
    setProspectMap(m => ({ ...m, [placeId]: result }))
    setEditingCartaId(null)
    setEditingCartaUrl('')
  }

  const [loading, setLoading] = useState(true)

  useEffect(() => {
    async function load() {
      try {
        const r = await fetch('/api/mapalocales/prospectos')
        if (!r.ok) return
        const rows: any[] = await r.json()

        // Si DB vacía, migrar desde localStorage
        if (rows.length === 0) {
          const oldPlaces: PlaceResult[] = JSON.parse(localStorage.getItem(LOCALSTORAGE_KEY) || '[]')
          if (oldPlaces.length > 0) {
            setPlaces(oldPlaces)
            const oldProspectos: Record<string, ProspectoResult> = JSON.parse(localStorage.getItem(PROSPECTOS_KEY) || '{}')
            setProspectMap(oldProspectos)
            // Subir a DB en background
            fetch('/api/mapalocales/prospectos', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ places: oldPlaces }),
            }).catch(() => {})
            return
          }
        }

        setPlaces(rows.map(r => ({
          id: r.id, name: r.name, address: r.address ?? '',
          lat: r.lat ?? 0, lng: r.lng ?? 0,
          mapsUrl: r.mapsUrl ?? '', website: r.website,
          rating: r.rating, reviews: r.reviews,
        })))

        const map: Record<string, ProspectoResult> = {}
        const impMap: Record<string, ImportResult> = {}
        for (const r of rows) {
          if (r.status) {
            map[r.id] = {
              id: r.id, name: r.name, address: r.address ?? '',
              mapsUrl: r.mapsUrl ?? '', status: r.status,
              provider: r.provider, cartaUrl: r.cartaUrl, fuenteMatch: r.fuenteMatch,
            }
          }
          if (r.importedSlug) {
            impMap[r.id] = {
              status: 'ok',
              slug: r.importedSlug,
              unmappedCategories: r.unmappedCategories?.length > 0 ? r.unmappedCategories : undefined,
              isShowcase: r.isShowcase ?? false,
            }
          }
        }
        setProspectMap(map)
        setImportMap(impMap)
      } catch {}
      finally {
        setLoading(false)
      }
    }
    load()
  }, [])

  useEffect(() => {
    const el = logContainerRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [prospectLog])

  async function clearAll() {
    await fetch('/api/mapalocales/prospectos?all=1', { method: 'DELETE' }).catch(() => {})
    setPlaces([])
    setProspectMap({})
    setSelected(new Set())
  }

  function removePlace(id: string) {
    fetch('/api/mapalocales/prospectos', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: [id] }),
    }).catch(() => {})
    setPlaces(prev => prev.filter(p => p.id !== id))
    setSelected(prev => { const s = new Set(prev); s.delete(id); return s })
    setProspectMap(m => { const n = { ...m }; delete n[id]; return n })
  }

  function toggleSelect(id: string) {
    setSelected(prev => {
      const s = new Set(prev)
      s.has(id) ? s.delete(id) : s.add(id)
      return s
    })
  }

  function toggleAll() {
    if (selected.size === filtered.length) {
      setSelected(new Set())
    } else {
      setSelected(new Set(filtered.map(p => p.id)))
    }
  }

  async function runProspecting() {
    const toProcess = places.filter(p => selected.has(p.id) && p.rating != null && p.rating > 4 && p.reviews != null && p.reviews >= 10).map(p => ({
      id: p.id,
      name: p.name,
      address: p.address,
      mapsUrl: p.mapsUrl,
      website: p.website,
    }))
    if (!toProcess.length) return

    setProspecting(true)
    setProspectLog([`Iniciando búsqueda para ${toProcess.length} locales...`])
    // No limpiar el mapa — mantener los resultados ya guardados de otros locales
    setProcessingId(null)
    setProspectDone(false)

    const ctrl = new AbortController()
    abortRef.current = ctrl
    const accumulated: ProspectoResult[] = []

    try {
      const res = await fetch('/api/mapalocales/prospectar-cartas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ places: toProcess }),
        signal: ctrl.signal,
      })

      const reader = res.body!.getReader()
      const dec = new TextDecoder()
      let buf = ''

      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buf += dec.decode(value, { stream: true })
        const lines = buf.split('\n')
        buf = lines.pop()!
        for (const line of lines) {
          if (!line.trim()) continue
          try {
            const msg = JSON.parse(line)
            if (msg.type === 'status') {
              setProspectLog(l => [...l, msg.message])
            } else if (msg.type === 'progress') {
              setProcessingId(msg.id)
              setProspectLog(l => [...l, `[${msg.current}] ${msg.name}`])
            } else if (msg.type === 'result') {
              setProcessingId(null)
              setProspectMap(m => ({ ...m, [msg.result.id]: msg.result }))
              accumulated.push(msg.result)
              // Guardar cada 10 resultados para no perder datos si se corta
              if (accumulated.length % 10 === 0) {
                const batch = accumulated.slice(-10)
                fetch('/api/mapalocales/prospectos', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ results: batch }),
                }).catch(() => {})
              }
            } else if (msg.type === 'done') {
              setProcessingId(null)
              setProspectLog(l => [...l, `✓ Listo — ${msg.encontrados} con carta · ${msg.sinFotos} sin fotos · ${msg.sinPlataforma} sin plataforma`])
              setProspectDone(true)
              // Guardar los que quedaron pendientes (no múltiplos de 10)
              const remaining = accumulated.slice(-(accumulated.length % 10 || 10))
              if (remaining.length > 0) {
                fetch('/api/mapalocales/prospectos', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ results: remaining }),
                }).catch(() => {})
              }
            }
          } catch {}
        }
      }
    } catch (e: any) {
      if (e?.name !== 'AbortError') {
        setProspectLog(l => [...l, `Error: ${e?.message}`])
      }
      // Si se cancela o hay error, guardar lo que se acumuló hasta ahora
      if (accumulated.length > 0) {
        fetch('/api/mapalocales/prospectos', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ results: accumulated }),
        }).catch(() => {})
      }
    } finally {
      setProspecting(false)
      setProcessingId(null)
    }
  }

  function cancelProspecting() {
    abortRef.current?.abort()
    setProspecting(false)
    setProcessingId(null)
    setProspectLog(l => [...l, 'Cancelado.'])
  }

  async function runImport() {
    const toImport = places
      .filter(p => selected.has(p.id))
      .filter(p => {
        const pr = prospectMap[p.id]
        return pr?.cartaUrl && (pr.provider == null || EXTRACTABLE_PROVIDERS.has(pr.provider))
      })
      .map(p => {
        const pr = prospectMap[p.id]
        return { id: p.id, name: p.name, address: p.address, lat: p.lat, lng: p.lng, mapsUrl: p.mapsUrl, cartaUrl: pr.cartaUrl!, provider: pr.provider ?? null }
      })

    if (!toImport.length) return

    setImporting(true)
    setImportProgress(null)
    // Mark all as importing
    const initial: Record<string, ImportResult> = {}
    toImport.forEach(p => { initial[p.id] = { status: 'importing' } })
    setImportMap(m => ({ ...m, ...initial }))

    try {
      const res = await fetch('/api/mapalocales/importar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prospectos: toImport }),
      })
      const reader = res.body!.getReader()
      const dec = new TextDecoder()
      let buf = ''
      let total = toImport.length
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buf += dec.decode(value, { stream: true })
        const lines = buf.split('\n')
        buf = lines.pop()!
        for (const line of lines) {
          if (!line.trim()) continue
          try {
            const msg = JSON.parse(line)
            if (msg.type === 'total') {
              total = msg.total
            } else if (msg.type === 'progress') {
              setImportProgress({ current: msg.current, total, name: msg.name })
            } else if (msg.type === 'taxonomy_start') {
              setImportProgress(p => p ? { ...p, name: `✦ Clasificando ${msg.total} platos con AI...` } : p)
            } else if (msg.type === 'taxonomy_progress') {
              setImportProgress(p => p ? { ...p, name: `✦ Clasificando platos con AI: ${msg.current}/${msg.total}` } : p)
            } else if (msg.type === 'taxonomy_done') {
              setImportProgress(p => p ? { ...p, name: `✦ Taxonomía lista (${msg.classified} platos)` } : p)
            } else if (msg.type === 'taxonomy_error') {
              setImportProgress(p => p ? { ...p, name: `⚠ Taxonomía falló: ${msg.error}` } : p)
            } else if (msg.type === 'result') {
              setImportMap(m => ({ ...m, [msg.id]: { status: msg.status, slug: msg.slug, dishCount: msg.dishCount, error: msg.error, unmappedCategories: msg.unmappedCategories } }))
              if (msg.status === 'ok' && msg.slug) {
                setTaxPendingSlugs(s => new Set([...s, msg.slug]))
              }
              if (msg.status === 'error') {
                setImportProgress(p => p ? { ...p, name: `✗ ${msg.name ?? ''}: ${msg.error ?? 'error'}` } : p)
              }
            } else if (msg.type === 'done') {
              setImportProgress(null)
            }
          } catch {}
        }
      }
    } catch {}
    finally { setImporting(false); setImportProgress(null) }
  }

  function handleNormSaved(placeId: string, savedCategories: string[]) {
    setImportMap(m => {
      const imp = m[placeId]
      if (!imp) return m
      const remaining = (imp.unmappedCategories ?? []).filter(c => !savedCategories.includes(c))
      return { ...m, [placeId]: { ...imp, unmappedCategories: remaining.length > 0 ? remaining : undefined } }
    })
  }

  const [hideImported, setHideImported] = useState(false)

  const filtered = useMemo(() => {
    const q = search.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    return places.filter(p => {
      if (hideImported && importMap[p.id]?.status === 'ok') return false
      return !q ||
        p.name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').includes(q) ||
        p.address.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').includes(q)
    })
  }, [places, search, hideImported, importMap])

  const allFilteredSelected = filtered.length > 0 && filtered.every(p => selected.has(p.id))
  const isFiltering = search.trim().length > 0 || hideImported

  if (loading) {
    return <div style={{ padding: '60px 0', textAlign: 'center', color: '#555', fontSize: 14 }}>Cargando prospectos...</div>
  }

  if (places.length === 0) {
    return (
      <div style={{ padding: '60px 0', textAlign: 'center', color: '#555' }}>
        <div style={{ fontSize: 32, marginBottom: 12 }}>🗺️</div>
        <p style={{ fontSize: 15, color: '#888', margin: '0 0 8px' }}>No hay locales prospectados aún</p>
        <p style={{ fontSize: 13, color: '#555', margin: 0 }}>
          Entra a{' '}
          <a href="/mapalocales" style={{ color: '#ff7a3c', textDecoration: 'none' }}>/mapalocales</a>
          , dibuja un área y haz clic en "Buscar en esta área"
        </p>
      </div>
    )
  }

  return (
    <>
      {/* Header row */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
        <p style={{ fontSize: 14, color: '#666', margin: 0 }}>
          {filtered.length} local{filtered.length !== 1 ? 'es' : ''}{isFiltering ? ` de ${places.length}` : ''} · {selected.size} seleccionado{selected.size !== 1 ? 's' : ''}
        </p>
        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={() => setShowcaseModal({})} style={{ fontSize: 12, color: '#34d399', background: 'none', border: '1px solid rgba(52,211,153,0.3)', borderRadius: 8, padding: '6px 12px', cursor: 'pointer' }}>
            + Agregar showcase
          </button>
          <button onClick={() => setAddModal(true)} style={{ fontSize: 12, color: '#a78bfa', background: 'none', border: '1px solid rgba(167,139,250,0.3)', borderRadius: 8, padding: '6px 12px', cursor: 'pointer' }}>
            + Agregar manual
          </button>
          <a href="/mapalocales" style={{ fontSize: 12, color: '#ff7a3c', textDecoration: 'none', padding: '6px 12px', border: '1px solid rgba(255,122,60,0.3)', borderRadius: 8 }}>
            + Buscar más áreas
          </a>
          <button onClick={clearAll} style={{ fontSize: 12, color: '#555', background: 'none', border: '1px solid #222', borderRadius: 8, padding: '6px 12px', cursor: 'pointer' }}>
            Limpiar todo
          </button>
        </div>
      </div>

      {/* Sticky controls bar */}
      <div style={{ position: 'sticky', top: 0, zIndex: 10, background: '#111', paddingBottom: 0 }}>
        {/* Search + select all + run button */}
        <div style={{ display: 'flex', gap: 8, paddingBottom: 10, alignItems: 'center' }}>
          <input
            type="text" value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Buscar por nombre o dirección..."
            style={{ flex: 1, padding: '10px 16px', borderRadius: 12, fontSize: 14, background: '#1a1a1a', border: '1px solid #2a2a2a', color: '#fff', outline: 'none', boxSizing: 'border-box' }}
          />
          <button
            onClick={() => setHideImported(h => !h)}
            style={{
              fontSize: 12, background: hideImported ? 'rgba(74,222,128,0.1)' : '#1a1a1a',
              border: `1px solid ${hideImported ? 'rgba(74,222,128,0.35)' : '#2a2a2a'}`,
              color: hideImported ? '#4ade80' : '#666',
              borderRadius: 8, padding: '10px 14px', cursor: 'pointer', whiteSpace: 'nowrap',
            }}
            title="Ocultar los que ya tienen carta importada al feed"
          >
            {hideImported ? '✓ Ocultando importados' : 'Ocultar importados'}
          </button>
          <button
            onClick={() => {
              if (allFilteredSelected) {
                // Quitar solo los filtrados de la selección
                setSelected(prev => { const s = new Set(prev); filtered.forEach(p => s.delete(p.id)); return s })
              } else {
                // Añadir los filtrados a la selección (sin tocar el resto)
                setSelected(prev => { const s = new Set(prev); filtered.forEach(p => s.add(p.id)); return s })
              }
            }}
            style={{ fontSize: 12, color: '#888', background: '#1a1a1a', border: '1px solid #2a2a2a', borderRadius: 8, padding: '10px 14px', cursor: 'pointer', whiteSpace: 'nowrap' }}
          >
            {allFilteredSelected
              ? (isFiltering ? 'Desmarcar filtrados' : 'Desmarcar todo')
              : (isFiltering ? 'Marcar filtrados' : 'Marcar todo')}
          </button>
          {selected.size > 0 && !prospecting && (
            <button
              onClick={async () => {
                const ids = [...selected]
                await fetch('/api/mapalocales/prospectos', {
                  method: 'DELETE',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ ids }),
                }).catch(() => {})
                setPlaces(prev => prev.filter(p => !ids.includes(p.id)))
                setProspectMap(m => { const n = { ...m }; ids.forEach(id => delete n[id]); return n })
                setImportMap(m => { const n = { ...m }; ids.forEach(id => delete n[id]); return n })
                setSelected(new Set())
              }}
              style={{ fontSize: 12, color: '#ef4444', background: 'none', border: '1px solid #ef444430', borderRadius: 8, padding: '10px 14px', cursor: 'pointer', whiteSpace: 'nowrap' }}
            >
              Borrar ({selected.size})
            </button>
          )}
          <button
            onClick={runProspecting}
            disabled={selected.size === 0 || prospecting}
            style={{
              fontSize: 13, fontWeight: 600, padding: '10px 18px', borderRadius: 8, cursor: selected.size === 0 || prospecting ? 'not-allowed' : 'pointer',
              background: selected.size > 0 && !prospecting ? '#ff4c00' : '#2a2a2a',
              color: selected.size > 0 && !prospecting ? '#fff' : '#555',
              border: 'none', whiteSpace: 'nowrap', transition: 'background 0.15s',
            }}
          >
            {prospecting ? 'Buscando...' : `Buscar cartas${selected.size > 0 ? ` (${selected.size})` : ''}`}
          </button>
          {(() => {
            const hasBlocked = selected.size > 0 && [...selected].every(id => {
              const pr = prospectMap[id]
              return pr?.provider && BLOCKED_PROVIDERS.has(pr.provider)
            })
            const importable = selected.size > 0 && !importing && [...selected].some(id => {
              const pr = prospectMap[id]
              return pr?.cartaUrl && (pr.provider == null || EXTRACTABLE_PROVIDERS.has(pr.provider))
            })
            if (hasBlocked && !importable) return (
              <div style={{ fontSize: 11, color: '#f87171', maxWidth: 200, lineHeight: 1.4 }}>
                PedidosYa bloquea extracción automática. Usa otra URL del local (UberEats, Rappi, Justo) o sube la carta manualmente.
              </div>
            )
            return importable || importing ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <button
                  onClick={runImport}
                  disabled={importing}
                  style={{
                    fontSize: 13, fontWeight: 600, padding: '10px 18px', borderRadius: 8,
                    cursor: importing ? 'not-allowed' : 'pointer',
                    background: importing ? '#155a2e' : '#22c55e', color: importing ? '#aaa' : '#000', border: 'none', whiteSpace: 'nowrap',
                  }}
                >
                  {importing ? `Importando...` : '⬆ Importar al feed'}
                </button>
                {importProgress && (
                  <div style={{ minWidth: 180 }}>
                    <div style={{ fontSize: 11, color: '#aaa', marginBottom: 4, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {importProgress.current}/{importProgress.total} — {importProgress.name}
                    </div>
                    <div style={{ height: 4, background: '#222', borderRadius: 999 }}>
                      <div style={{ height: '100%', borderRadius: 999, background: '#22c55e', width: `${(importProgress.current / importProgress.total) * 100}%`, transition: 'width 0.3s' }} />
                    </div>
                  </div>
                )}
              </div>
            ) : null
          })()}
        </div>

        {/* Table header */}
        <div style={{ display: 'grid', gridTemplateColumns: '32px 2fr 1.5fr 70px 120px 120px 110px 36px', padding: '8px 14px', fontSize: 11, color: '#555', fontWeight: 600, textTransform: 'uppercase', letterSpacing: 0.5, borderBottom: '1px solid #222', borderTop: '1px solid #1a1a1a', background: '#111' }}>
          <span />
          <span>Local</span>
          <span>Dirección</span>
          <span style={{ textAlign: 'center' }}>Rating</span>
          <span>Web Maps</span>
          <span>Carta</span>
          <span>Feed</span>
          <span />
        </div>
      </div>

      {/* Live log panel */}
      {prospectLog.length > 0 && (
        <div style={{ background: '#0d0d0d', border: '1px solid #222', borderRadius: 12, padding: 14, margin: '12px 0' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <span style={{ fontSize: 12, fontWeight: 600, color: '#666' }}>
              {prospecting ? 'Buscando cartas en vivo...' : 'Búsqueda completada'}
            </span>
            <div style={{ display: 'flex', gap: 8 }}>
              {prospecting && (
                <button onClick={cancelProspecting} style={{ fontSize: 11, color: '#ef4444', background: 'none', border: '1px solid #ef444440', borderRadius: 6, padding: '3px 10px', cursor: 'pointer' }}>
                  Cancelar
                </button>
              )}
              {prospectDone && (
                <button onClick={() => setProspectLog([])} style={{ fontSize: 11, color: '#555', background: 'none', border: '1px solid #333', borderRadius: 6, padding: '3px 10px', cursor: 'pointer' }}>
                  Cerrar
                </button>
              )}
            </div>
          </div>
          <div ref={logContainerRef} style={{ maxHeight: 110, overflowY: 'auto' }}>
            {prospectLog.map((line, i) => (
              <p key={i} style={{ fontSize: 11, color: '#555', margin: '1px 0', fontFamily: 'monospace' }}>{line}</p>
            ))}
          </div>
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column' }}>
        {filtered.map(p => {
          const prospecto = prospectMap[p.id]
          const isProcessing = processingId === p.id

          return (
          <div
            key={p.id}
            style={{ display: 'grid', gridTemplateColumns: '32px 2fr 1.5fr 70px 120px 120px 110px 28px 36px', padding: '10px 14px', alignItems: 'center', borderBottom: '1px solid #1a1a1a', border: lastAddedId === p.id ? '2px solid #a78bfa' : undefined, transition: 'background 0.1s', background: lastAddedId === p.id ? 'rgba(167,139,250,0.07)' : selected.has(p.id) ? '#1a1100' : 'transparent' }}
            onMouseOver={e => { if (!selected.has(p.id) && lastAddedId !== p.id) e.currentTarget.style.background = '#1a1a1a' }}
            onMouseOut={e => { e.currentTarget.style.background = lastAddedId === p.id ? 'rgba(167,139,250,0.07)' : selected.has(p.id) ? '#1a1100' : 'transparent' }}
          >
            {/* Checkbox */}
            <div style={{ display: 'flex', justifyContent: 'center' }}>
              <input
                type="checkbox"
                checked={selected.has(p.id)}
                onChange={() => toggleSelect(p.id)}
                style={{ accentColor: '#ff4c00', width: 20, height: 20, cursor: 'pointer' }}
              />
            </div>

            <div>
              <a
                href={`https://www.google.com/search?q=${encodeURIComponent(p.name + ' ' + extractComuna(p.address))}`}
                target="_blank" rel="noopener noreferrer"
                style={{ fontSize: 14, fontWeight: 600, color: '#fff', textDecoration: 'none', display: 'block' }}
              >
                {p.name} ↗
              </a>
              <a href={p.mapsUrl} target="_blank" rel="noopener noreferrer" style={{ fontSize: 11, color: '#4ade80', textDecoration: 'none' }}>
                Ver en Maps ↗
              </a>
            </div>
            <p style={{ fontSize: 12, color: '#888', margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.address || '—'}</p>
            <div style={{ textAlign: 'center' }}>
              {p.rating ? (
                <>
                  <div style={{ fontSize: 13, color: '#F4A623', fontWeight: 600 }}>⭐ {p.rating}</div>
                  {p.reviews && <div style={{ fontSize: 10, color: '#444' }}>{p.reviews}</div>}
                </>
              ) : <span style={{ color: '#333' }}>—</span>}
            </div>
            <div>
              {p.website ? (
                <a href={p.website} target="_blank" rel="noopener noreferrer" style={{ fontSize: 11, color: '#ff7a3c', textDecoration: 'none', wordBreak: 'break-all' }}>
                  {p.website.replace(/https?:\/\//, '').split('/')[0].substring(0, 24)}
                </a>
              ) : (
                <span style={{ fontSize: 11, color: '#333' }}>—</span>
              )}
            </div>

            {/* Columna carta prospectada */}
            <div style={{ position: 'relative' }}>
              {editingCartaId === p.id ? (
                <div style={{ display: 'flex', gap: 4 }}>
                  <input
                    autoFocus
                    value={editingCartaUrl}
                    onChange={e => setEditingCartaUrl(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter') saveCartaUrl(p.id, editingCartaUrl)
                      if (e.key === 'Escape') { setEditingCartaId(null); setEditingCartaUrl('') }
                    }}
                    placeholder="https://..."
                    style={{ fontSize: 11, background: '#1a1a1a', border: '1px solid #444', color: '#fff', borderRadius: 4, padding: '2px 6px', width: 140 }}
                  />
                  <button onClick={() => saveCartaUrl(p.id, editingCartaUrl)} style={{ fontSize: 11, background: '#22c55e', color: '#000', border: 'none', borderRadius: 4, padding: '2px 6px', cursor: 'pointer' }}>✓</button>
                </div>
              ) : isProcessing ? (
                <span style={{ fontSize: 11, color: '#888', fontStyle: 'italic' }}>buscando...</span>
              ) : prospecto ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  {prospecto.status === 'encontrado' ? (
                    <div>
                      <a href={prospecto.cartaUrl} target="_blank" rel="noopener noreferrer"
                        style={{ fontSize: 12, fontWeight: 600, color: '#4ade80', textDecoration: 'none', display: 'block' }}>
                        ✓ Ver carta ↗
                      </a>
                      {editingProviderId === p.id ? (
                        <select
                          autoFocus
                          value={prospecto.provider ?? ''}
                          onChange={e => saveProvider(p.id, e.target.value)}
                          onBlur={() => setEditingProviderId(null)}
                          style={{ fontSize: 10, background: '#222', color: '#fff', border: '1px solid #444', borderRadius: 4, padding: '1px 4px' }}
                        >
                          {['UberEats','Justo','Rappi','PedidosYa','Mercat','Gourmedia','OlaClick','Fudo','Queresto','Toteat','InfluyeApp','Web propia'].map(p => (
                            <option key={p} value={p}>{p}</option>
                          ))}
                        </select>
                      ) : (
                        <span
                          title="Click para cambiar proveedor"
                          onClick={() => setEditingProviderId(p.id)}
                          style={{ fontSize: 10, color: prospecto.provider === 'Web propia' ? '#f59e0b' : '#555', cursor: 'pointer', textDecoration: 'underline dotted' }}
                        >{prospecto.provider ?? '?'}</span>
                      )}
                    </div>
                  ) : prospecto.status === 'sin_fotos' ? (
                    <div>
                      <a href={prospecto.cartaUrl} target="_blank" rel="noopener noreferrer"
                        style={{ fontSize: 11, color: '#d97706', textDecoration: 'none', display: 'block' }}>
                        ⚠ Sin fotos ↗
                      </a>
                      {editingProviderId === p.id ? (
                        <select
                          autoFocus
                          value={prospecto.provider ?? ''}
                          onChange={e => saveProvider(p.id, e.target.value)}
                          onBlur={() => setEditingProviderId(null)}
                          style={{ fontSize: 10, background: '#222', color: '#fff', border: '1px solid #444', borderRadius: 4, padding: '1px 4px' }}
                        >
                          {['UberEats','Justo','Rappi','PedidosYa','Mercat','Gourmedia','OlaClick','Fudo','Queresto','Toteat','InfluyeApp','Web propia'].map(pv => (
                            <option key={pv} value={pv}>{pv}</option>
                          ))}
                        </select>
                      ) : (
                        <span
                          title="Click para cambiar proveedor"
                          onClick={() => setEditingProviderId(p.id)}
                          style={{ fontSize: 10, color: prospecto.provider === 'Web propia' ? '#f59e0b' : '#555', cursor: 'pointer', textDecoration: 'underline dotted' }}
                        >{prospecto.provider ?? '?'}</span>
                      )}
                    </div>
                  ) : (
                    <button
                      onClick={() => { setEditingCartaId(p.id); setEditingCartaUrl('') }}
                      style={{ fontSize: 11, color: '#f59e0b', background: 'none', border: '1px solid rgba(245,158,11,0.3)', borderRadius: 4, padding: '2px 8px', cursor: 'pointer' }}>
                      + Pegar URL
                    </button>
                  )}
                  <button onClick={() => { setEditingCartaId(p.id); setEditingCartaUrl(prospecto.cartaUrl ?? '') }}
                    style={{ fontSize: 12, background: 'rgba(255,255,255,0.07)', border: '1px solid #333', color: '#aaa', cursor: 'pointer', padding: '2px 6px', borderRadius: 4, flexShrink: 0 }}>✏</button>
                </div>
              ) : (
                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <span style={{ fontSize: 11, color: '#444' }}>—</span>
                  <button onClick={() => { setEditingCartaId(p.id); setEditingCartaUrl('') }}
                    style={{ fontSize: 12, background: 'rgba(255,255,255,0.07)', border: '1px solid #333', color: '#aaa', cursor: 'pointer', padding: '2px 6px', borderRadius: 4 }}>✏</button>
                </div>
              )}
            </div>

            {/* Columna Feed — estado de importación */}
            <div>
              {(() => {
                const imp = importMap[p.id]
                if (!imp) return <span style={{ fontSize: 11, color: '#2a2a2a' }}>—</span>
                if (imp.status === 'importing') return <span style={{ fontSize: 11, color: '#888', fontStyle: 'italic' }}>importando...</span>
                if (imp.status === 'ok') return (
                  <div>
                    <a href={`/qr/${imp.slug}`} target="_blank" rel="noopener noreferrer"
                      style={{ fontSize: 12, fontWeight: 600, color: '#22c55e', textDecoration: 'none', display: 'block' }}>
                      ✓ /qr/{imp.slug} ↗
                    </a>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 1 }}>
                      <span style={{ fontSize: 10, color: '#555' }}>{imp.dishCount} platos</span>
                      <button
                        onClick={() => setCartaModal({ slug: imp.slug!, name: p.name })}
                        style={{ fontSize: 10, color: '#a78bfa', background: 'none', border: 'none', padding: 0, cursor: 'pointer', textDecoration: 'underline dotted' }}>
                        Ver carta
                      </button>
                    </div>
                    {imp.slug && taxPendingSlugs.has(imp.slug) && (
                      <button
                        onClick={() => setCartaModal({ slug: imp.slug!, name: p.name })}
                        style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 2, background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}
                        title="Click para ver el progreso en el modal de carta"
                      >
                        <span style={{ display: 'inline-block', width: 8, height: 8, border: '1.5px solid #444', borderTopColor: '#a78bfa', borderRadius: '50%', animation: 'spin 0.8s linear infinite', flexShrink: 0 }} />
                        <span style={{ fontSize: 9, color: '#7c3aed', textDecoration: 'underline dotted' }}>clasificando taxonomía...</span>
                      </button>
                    )}
                    {imp.unmappedCategories && imp.unmappedCategories.length > 0 && (
                      <button
                        onClick={() => setNormModal({ slug: imp.slug!, placeId: p.id, categories: imp.unmappedCategories! })}
                        title={`Click para mapear: ${imp.unmappedCategories.join(', ')}`}
                        style={{ fontSize: 9, color: '#f59e0b', marginTop: 2, cursor: 'pointer', background: 'none', border: 'none', padding: 0, textAlign: 'left', display: 'block' }}>
                        ⚠ {imp.unmappedCategories.length} cat. sin mapear
                      </button>
                    )}
                  </div>
                )
                if (imp.status === 'error') return (
                  <span style={{ fontSize: 10, color: '#ef4444' }} title={imp.error}>
                    ✗ {imp.error ?? 'Error'}
                  </span>
                )
              })()}
            </div>

            {importMap[p.id]?.isShowcase ? (
              <span title="Agregado como showcase" style={{ fontSize: 14, textAlign: 'center', display: 'block' }}>📸</span>
            ) : (
              <button
                title="Agregar como showcase"
                onClick={() => setShowcaseModal({})}
                style={{ background: 'none', border: 'none', color: '#555', fontSize: 15, cursor: 'pointer', padding: 0, textAlign: 'center' }}
              >📸</button>
            )}
            <button onClick={() => removePlace(p.id)} style={{ background: 'none', border: 'none', color: '#333', fontSize: 16, cursor: 'pointer', padding: 0, textAlign: 'center' }}>
              ×
            </button>
          </div>
          )
        })}
      </div>

      {filtered.length === 0 && search && (
        <div style={{ padding: 40, textAlign: 'center', color: '#444' }}>No se encontraron resultados</div>
      )}

      {addModal && (
        <AddManualModal
          onClose={() => setAddModal(false)}
          onAdded={(place, prospecto) => {
            setPlaces(prev => [place, ...prev.filter(p => p.id !== place.id)])
            if (prospecto) setProspectMap(m => ({ ...m, [place.id]: prospecto }))
            setLastAddedId(place.id)
            setTimeout(() => setLastAddedId(null), 3000)
            setAddModal(false)
          }}
        />
      )}

      {normModal && (
        <NormModal
          slug={normModal.slug}
          placeId={normModal.placeId}
          categories={normModal.categories}
          onClose={() => setNormModal(null)}
          onSaved={handleNormSaved}
        />
      )}

      {cartaModal && (
        <CartaModal
          slug={cartaModal.slug}
          name={cartaModal.name}
          onClose={() => setCartaModal(null)}
        />
      )}

      {/* Showcase modal */}
      {showcaseModal !== null && <ShowcaseModal initialPlace={showcaseModal} onClose={() => setShowcaseModal(null)} />}
    </>
  )
}

// ---- Modal agregar prospecto manual ----

function detectProvider(url: string): string {
  const u = url.toLowerCase()
  if (u.includes('ubereats.com')) return 'UberEats'
  if (u.includes('pedidosya.cl')) return 'PedidosYa'
  if (u.includes('rappi.cl') || u.includes('rappi.com')) return 'Rappi'
  if (u.includes('getjusto.com') || u.includes('/pedir')) return 'Justo'
  if (u.includes('fu.do')) return 'Fudo'
  if (u.includes('ola.click')) return 'OlaClick'
  if (u.includes('gour.media')) return 'Gourmedia'
  if (u.includes('toteat.app')) return 'Toteat'
  return 'Web propia'
}

function AddManualModal({ onClose, onAdded }: {
  onClose: () => void
  onAdded: (place: PlaceResult, prospecto?: ProspectoResult) => void
}) {
  const [urlInput, setUrlInput] = useState('')       // Maps URL or any carta URL (for resolve)
  const [cartaUrl, setCartaUrl] = useState('')        // Carta URL (optional, if different from urlInput)
  const [resolving, setResolving] = useState(false)
  const [resolved, setResolved] = useState<{ name: string; address: string; lat: number | null; lng: number | null; placeId: string | null; mapsUrl: string; googleMapsUrl?: string | null; rating?: number | null; reviews?: number | null; website?: string | null; phone?: string | null; openingHours?: string[] | null } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  // The effective carta URL: cartaUrl if provided, else urlInput if it's a delivery URL
  const effectiveCartaUrl = cartaUrl.trim() || (['ubereats', 'rappi', 'pedidosya', 'getjusto', 'justo', 'fu.do', 'ola.click', 'gour.media', 'toteat'].some(p => urlInput.toLowerCase().includes(p)) ? urlInput.trim() : '')

  async function resolve() {
    const toResolve = urlInput.trim()
    if (!toResolve) return
    setResolving(true)
    setError(null)
    setResolved(null)
    try {
      const res = await fetch('/api/mapalocales/resolve-maps', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mapsUrl: toResolve }),
      })
      const data = await res.json()
      if (data.error) { setError(data.error); return }
      setResolved(data)
      // Auto-fill carta URL if the input was a delivery URL and carta field is empty
      if (!cartaUrl.trim() && effectiveCartaUrl) {
        setCartaUrl(effectiveCartaUrl)
      }
    } catch (e: any) {
      setError(e?.message ?? 'Error resolviendo URL')
    } finally {
      setResolving(false)
    }
  }

  async function save() {
    const name = resolved?.name || ''
    if (!name) { setError('Necesito al menos el nombre del local'); return }
    setSaving(true)
    try {
      const id = resolved?.placeId ?? `manual-${Date.now().toString(36)}`
      const finalCartaUrl = effectiveCartaUrl
      const provider = finalCartaUrl ? detectProvider(finalCartaUrl) : undefined
      const finalMapsUrl = resolved?.googleMapsUrl ?? resolved?.mapsUrl ?? urlInput.trim()
      const res = await fetch('/api/mapalocales/prospectos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          manual: {
            id,
            name,
            address: resolved?.address ?? '',
            lat: resolved?.lat ?? null,
            lng: resolved?.lng ?? null,
            mapsUrl: finalMapsUrl,
            rating: resolved?.rating ?? null,
            reviews: resolved?.reviews ?? null,
            website: resolved?.website ?? null,
            cartaUrl: finalCartaUrl || undefined,
            provider,
          },
        }),
      })
      if (!res.ok) { setError('Error guardando'); return }

      const place: PlaceResult = {
        id,
        name,
        address: resolved?.address ?? '',
        lat: resolved?.lat ?? 0,
        lng: resolved?.lng ?? 0,
        mapsUrl: finalMapsUrl,
        website: resolved?.website ?? null,
        rating: resolved?.rating ?? null,
        reviews: resolved?.reviews ?? null,
      }
      const prospecto: ProspectoResult | undefined = finalCartaUrl ? {
        id,
        name,
        address: resolved?.address ?? '',
        mapsUrl: resolved?.mapsUrl ?? urlInput.trim(),
        status: 'encontrado',
        provider,
        cartaUrl: finalCartaUrl,
        fuenteMatch: 'manual',
      } : undefined

      onAdded(place, prospecto)
    } catch (e: any) {
      setError(e?.message ?? 'Error guardando')
    } finally {
      setSaving(false)
    }
  }

  const canResolve = !!urlInput.trim()
  const canSave = !!resolved?.name

  return (
    <div
      onClick={e => { if (e.target === e.currentTarget) onClose() }}
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
    >
      <div style={{ background: '#1a1a1a', border: '1px solid #333', borderRadius: 16, padding: 28, width: 460, maxWidth: '95vw' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <h3 style={{ margin: 0, fontSize: 16, color: '#fff' }}>Agregar prospecto manual</h3>
          <button onClick={onClose} style={{ background: 'none', border: 'none', color: '#555', fontSize: 20, cursor: 'pointer', padding: 0 }}>×</button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* URL input — Maps, UberEats, Rappi, or any delivery URL */}
          <div>
            <label style={{ fontSize: 11, color: '#666', display: 'block', marginBottom: 5, textTransform: 'uppercase', letterSpacing: 0.5 }}>
              Link de Google Maps o URL de UberEats / Rappi *
            </label>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                value={urlInput}
                onChange={e => { setUrlInput(e.target.value); setResolved(null) }}
                onKeyDown={e => e.key === 'Enter' && resolve()}
                placeholder="maps.app.goo.gl/... o ubereats.com/cl/store/..."
                style={{ flex: 1, fontSize: 13, background: '#0d0d0d', border: '1px solid #333', color: '#fff', borderRadius: 8, padding: '8px 12px', outline: 'none' }}
              />
              <button
                onClick={resolve}
                disabled={resolving || !canResolve}
                style={{ fontSize: 12, fontWeight: 600, padding: '8px 14px', borderRadius: 8, background: resolving || !canResolve ? '#222' : '#a78bfa', color: resolving || !canResolve ? '#444' : '#000', border: 'none', cursor: resolving || !canResolve ? 'not-allowed' : 'pointer', whiteSpace: 'nowrap' }}
              >
                {resolving ? '...' : 'Resolver'}
              </button>
            </div>
          </div>

          {/* Resolved info */}
          {resolved && (
            <div style={{ background: '#0d0d0d', border: '1px solid #2a2a2a', borderRadius: 8, padding: '10px 14px', display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: '#fff' }}>{resolved.name || '—'}</div>
              <div style={{ fontSize: 12, color: '#888' }}>{resolved.address || 'Sin dirección'}</div>
              {resolved.lat
                ? <div style={{ fontSize: 11, color: '#555' }}>{resolved.lat.toFixed(5)}, {resolved.lng?.toFixed(5)}</div>
                : <div style={{ fontSize: 11, color: '#666' }}>⚠ Sin ubicación exacta</div>
              }
              {(resolved.rating || resolved.reviews) && (
                <div style={{ fontSize: 11, color: '#a78bfa' }}>
                  {resolved.rating ? `★ ${resolved.rating}` : ''}{resolved.reviews ? ` (${resolved.reviews.toLocaleString()} reseñas)` : ''}
                </div>
              )}
              {resolved.website && (
                <div style={{ fontSize: 11, color: '#60a5fa', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{resolved.website}</div>
              )}
              {resolved.googleMapsUrl && resolved.googleMapsUrl !== resolved.mapsUrl && (
                <div style={{ fontSize: 11, color: '#34d399' }}>Maps: {resolved.googleMapsUrl}</div>
              )}
              {resolved.openingHours && resolved.openingHours.length > 0 && (
                <details style={{ fontSize: 11, color: '#666', marginTop: 2 }}>
                  <summary style={{ cursor: 'pointer', color: '#888' }}>Horarios</summary>
                  <div style={{ marginTop: 4, display: 'flex', flexDirection: 'column', gap: 1 }}>
                    {resolved.openingHours.map((h, i) => <span key={i}>{h}</span>)}
                  </div>
                </details>
              )}
            </div>
          )}

          {/* Carta URL — optional if urlInput is already a delivery URL */}
          <div>
            <label style={{ fontSize: 11, color: '#666', display: 'block', marginBottom: 5, textTransform: 'uppercase', letterSpacing: 0.5 }}>
              URL de carta {effectiveCartaUrl && urlInput === effectiveCartaUrl ? '(auto-detectada del campo anterior)' : '(opcional si ya pegaste UberEats arriba)'}
            </label>
            <input
              value={cartaUrl}
              onChange={e => setCartaUrl(e.target.value)}
              placeholder="Solo si es diferente al link de arriba"
              style={{ width: '100%', fontSize: 13, background: '#0d0d0d', border: '1px solid #333', color: '#fff', borderRadius: 8, padding: '8px 12px', outline: 'none', boxSizing: 'border-box' }}
            />
            {effectiveCartaUrl && (
              <div style={{ fontSize: 11, color: '#a78bfa', marginTop: 4 }}>
                Proveedor detectado: {detectProvider(effectiveCartaUrl)}
              </div>
            )}
          </div>

          {error && <div style={{ fontSize: 12, color: '#ef4444' }}>✗ {error}</div>}
        </div>

        <div style={{ display: 'flex', gap: 10, marginTop: 24, justifyContent: 'flex-end' }}>
          <button onClick={onClose} style={{ fontSize: 13, padding: '8px 18px', borderRadius: 8, background: 'none', border: '1px solid #333', color: '#666', cursor: 'pointer' }}>
            Cancelar
          </button>
          <button
            onClick={save}
            disabled={saving || !canSave}
            style={{ fontSize: 13, fontWeight: 600, padding: '8px 18px', borderRadius: 8, background: !canSave || saving ? '#222' : '#a78bfa', color: !canSave || saving ? '#444' : '#000', border: 'none', cursor: !canSave || saving ? 'not-allowed' : 'pointer' }}
          >
            {saving ? 'Guardando...' : 'Agregar'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ---- Modal revisión carta completa ----

// ── Taxonomy constants (same as taxonomy-classify.ts) ─────────────────────
const TX_DISH_TYPE = ["combo","extra","hamburguesa","completo","sándwich","wrap","croissant","bagel","tostada","churrasco","milanesa","asado","costillas","pernil","anticucho","kebab","pollo asado","pollo frito","tenders","alitas","nuggets","ceviche","tiradito","pasta","lasagna","risotto","arroz","fideos","pizza","calzone","quiche","empanada","sopa","cazuela","ramen","ensalada","bowl","sushi","hand roll","curry","pad thai","gyoza","wantan","taco","burrito","quesadilla","arepa","salchipapa","sopaipilla","pastel de choclo","huevos","pancake","waffle","crepe","avena","omelet","papas fritas","nachos","aros de cebolla","croquetas","arrollado de primavera","spring roll","helado","torta","brownie","galleta","muffin","cheesecake","churros","donut","flan","café","café con leche","té","jugo","batido","bebida","alcohol","mocktail"]
const TX_CUISINE = ["chilena","peruana","nikkei","venezolana","italiana","americana","mexicana","japonesa","china","árabe","mediterránea","francesa","asiática","coreana","india","thai","griega","española","brasileña","fusión"]
const TX_MEAL_SLOT = ["desayuno","almuerzo","once","cena","snack"]
const TX_INGREDIENT = ["carne","pollo","cerdo","cordero","pescado","salmón","camarones","pulpo","mariscos","huevo","pasta","arroz","papa","verduras","legumbres","queso","queso crema","pan","fruta","tofu","tomate","lechuga","palta","cebolla","cebollín","jamón","salame","choclo","nutella","manjar","almendra","maní","nuez","plátano","frutilla"]
const TX_FLAVOR = ["dulce","salado","picante","frito","grillado","asado"]
const TX_ESTILO = ["comida rapida","saludable"]

function normTx(s: string) {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim()
}
function txIncludes(arr: string[], val: string) {
  return arr.some(x => normTx(x) === normTx(val))
}
function txToggle(arr: string[], val: string): string[] {
  return txIncludes(arr, val) ? arr.filter(x => normTx(x) !== normTx(val)) : [...arr, val]
}

type CartaDish = {
  id: string
  name: string
  description: string | null
  price: number
  photo: string | null
  isActive: boolean
  hiddenFromFeed: boolean
  diet: string
  leafOverride: string | null
  flavorTags: string[]
  dishLeafResolved: string
  txDishType: string[]
  txCuisine: string[]
  txMealSlot: string[]
  txIngredient: string[]
  txEstilo: string[]
}

type CartaCategory = {
  categoryId: string
  categoryName: string
  normOverride: string | null
  cuisineTag: string | null
  leafResolved: string
  isMapped: boolean
  dishes: CartaDish[]
}

type CartaData = {
  restaurant: { id: string; name: string; slug: string }
  categories: CartaCategory[]
  totalDishes: number
  unmappedCount: number
}

type TaxEdit = {
  txDishType?: string[]
  txCuisine?: string[]
  txMealSlot?: string[]
  txIngredient?: string[]
  txEstilo?: string[]
  flavorTags?: string[]
  diet?: string
}

function TxPill({ label, active, onClick, color }: { label: string; active: boolean; onClick: () => void; color?: 'amber' | 'green' }) {
  const amber = { border: '#f59e0b', bg: 'rgba(245,158,11,0.15)', text: '#fbbf24' }
  const green = { border: '#22c55e', bg: 'rgba(34,197,94,0.12)', text: '#86efac' }
  const purple = { border: '#a78bfa', bg: 'rgba(167,139,250,0.15)', text: '#c4b5fd' }
  const c = active ? (color === 'amber' ? amber : color === 'green' ? green : purple) : null
  return (
    <button onClick={onClick} style={{ padding: '2px 7px', borderRadius: 999, fontSize: 11, fontWeight: 500, border: `1px solid ${c ? c.border : '#2a2a2a'}`, background: c ? c.bg : 'transparent', color: c ? c.text : '#444', cursor: 'pointer' }}>
      {label}
    </button>
  )
}

function TxRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', gap: 6, alignItems: 'flex-start' }}>
      <span style={{ fontSize: 10, color: '#444', textTransform: 'uppercase', letterSpacing: 0.5, minWidth: 64, paddingTop: 3, flexShrink: 0 }}>{label}</span>
      <div style={{ flex: 1, display: 'flex', flexWrap: 'wrap', gap: 3 }}>{children}</div>
    </div>
  )
}

function CartaModal({ slug, name, onClose }: {
  slug: string
  name: string
  onClose: () => void
}) {
  const [data, setData] = useState<CartaData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [classifying, setClassifying] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [expandedDish, setExpandedDish] = useState<string | null>(null)
  const [taxEdits, setTaxEdits] = useState<Record<string, TaxEdit>>({})
  const [hoverDish, setHoverDish] = useState<{ name: string; description: string | null; photo: string; x: number; y: number } | null>(null)
  const [taxRunning, setTaxRunning] = useState(false)

  function hasTaxonomy(d: CartaData) {
    return d.categories.some(c => c.dishes.some(dish => dish.txDishType.length > 0))
  }

  function loadData() {
    setLoading(true)
    return fetch(`/api/mapalocales/carta?slug=${encodeURIComponent(slug)}`)
      .then(r => r.json())
      .then((d: any) => {
        if (!d?.categories) throw new Error(d?.error ?? 'Respuesta inesperada del servidor')
        const carta = d as CartaData
        setData(carta)
        setTaxEdits({})
        // Si no tiene taxonomía aún, activar polling
        if (!hasTaxonomy(carta)) setTaxRunning(true)
        else setTaxRunning(false)
      })
      .catch(e => setError(e?.message ?? 'Error'))
      .finally(() => setLoading(false))
  }

  useEffect(() => { loadData() }, [slug])

  // Polling cada 6s mientras la taxonomía background está corriendo
  useEffect(() => {
    if (!taxRunning) return
    const timer = setInterval(() => {
      fetch(`/api/mapalocales/carta?slug=${encodeURIComponent(slug)}`)
        .then(r => r.json())
        .then((d: any) => {
          if (!d?.categories) return
          const carta = d as CartaData
          if (hasTaxonomy(carta)) {
            setData(carta)
            setTaxEdits({})
            setTaxRunning(false)
          }
        })
        .catch(() => {})
    }, 6000)
    return () => clearInterval(timer)
  }, [taxRunning, slug])

  async function classifyAll() {
    setClassifying(true)
    setSaveError(null)
    try {
      const res = await fetch('/api/mapalocales/carta/taxonomy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug }),
      })
      const result = await res.json().catch(() => ({ error: `Error ${res.status} (timeout o respuesta inválida)` }))
      if (!res.ok) throw new Error(result.error ?? `Error ${res.status}`)
      await loadData()
      setSaved(true)
      setTimeout(() => setSaved(false), 3000)
    } catch (e: any) {
      setSaveError(e.message ?? 'Error clasificando')
    } finally {
      setClassifying(false)
    }
  }

  async function save() {
    if (!Object.keys(taxEdits).length) return
    setSaving(true)
    setSaveError(null)
    try {
      const overrides = Object.entries(taxEdits).map(([dishId, changes]) => ({ dishId, ...changes }))
      const res = await fetch('/api/mapalocales/carta/taxonomy', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ overrides }),
      })
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}))
        throw new Error((errData as any).error ?? `Error ${res.status}`)
      }
      setSaved(true)
      setTimeout(() => setSaved(false), 2500)
    } catch (e: any) {
      setSaveError(e.message ?? 'Error guardando')
      return
    } finally {
      setSaving(false)
    }
    fetch(`/api/mapalocales/carta?slug=${encodeURIComponent(slug)}`)
      .then(r => r.json())
      .then((refreshed: CartaData) => { setData(refreshed); setTaxEdits({}) })
      .catch(() => {})
  }

  function updateTax(dishId: string, field: keyof TaxEdit, value: any) {
    setTaxEdits(prev => ({ ...prev, [dishId]: { ...prev[dishId], [field]: value } }))
  }

  function getDishTax(dish: CartaDish): CartaDish & Required<TaxEdit> {
    const edits = taxEdits[dish.id] ?? {}
    return {
      ...dish,
      txDishType:   Array.isArray(dish.txDishType)   ? dish.txDishType   : [],
      txCuisine:    Array.isArray(dish.txCuisine)    ? dish.txCuisine    : [],
      txMealSlot:   Array.isArray(dish.txMealSlot)   ? dish.txMealSlot   : [],
      txIngredient: Array.isArray(dish.txIngredient) ? dish.txIngredient : [],
      txEstilo:     Array.isArray(dish.txEstilo)      ? dish.txEstilo     : [],
      flavorTags:   Array.isArray(dish.flavorTags)   ? dish.flavorTags   : [],
      diet:         dish.diet ?? 'OMNIVORE',
      ...edits,
    }
  }

  const hasChanges = Object.keys(taxEdits).length > 0

  return (
    <>
    <div
      onClick={e => { if (e.target === e.currentTarget) onClose() }}
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.8)', zIndex: 1000, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '24px 16px', overflowY: 'auto' }}
    >
      <div style={{ background: '#111', border: '1px solid #222', borderRadius: 16, width: '100%', maxWidth: 860 }}>
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '20px 24px', borderBottom: '1px solid #1a1a1a' }}>
          <div>
            <h3 style={{ margin: 0, fontSize: 18, color: '#fff' }}>{name}</h3>
            {data && (
              <p style={{ margin: '4px 0 0', fontSize: 13, color: '#555' }}>
                {data.totalDishes} platos · {data.categories.length} secciones
                {taxRunning && (
                  <span style={{ marginLeft: 8, color: '#7c3aed', fontSize: 11, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <span style={{ display: 'inline-block', width: 8, height: 8, border: '1.5px solid #444', borderTopColor: '#a78bfa', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
                    clasificando con AI...
                  </span>
                )}
              </p>
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {data && (
              <button
                onClick={classifyAll}
                disabled={classifying}
                style={{ padding: '8px 16px', background: classifying ? '#1a1a1a' : '#7c3aed', border: `1px solid ${classifying ? '#333' : '#7c3aed'}`, borderRadius: 8, color: classifying ? '#555' : '#fff', fontSize: 13, fontWeight: 600, cursor: classifying ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}
              >
                {classifying && <span style={{ display: 'inline-block', width: 12, height: 12, border: '2px solid #555', borderTopColor: '#a78bfa', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />}
                {classifying ? 'Clasificando...' : '✦ Clasificar con AI'}
              </button>
            )}
            <button onClick={onClose} style={{ background: 'none', border: 'none', color: '#555', fontSize: 20, cursor: 'pointer', padding: 0 }}>×</button>
          </div>
        </div>

        {loading && <div style={{ padding: '60px 24px', textAlign: 'center', color: '#555', fontSize: 14 }}>Cargando carta...</div>}
        {error && <div style={{ padding: '40px 24px', textAlign: 'center', color: '#ef4444', fontSize: 13 }}>{error}</div>}

        {data && !loading && (
          <>
            <div style={{ maxHeight: '68vh', overflowY: 'auto' }}>
              {data.categories.map(cat => (
                <div key={cat.categoryName} style={{ borderBottom: '1px solid #1a1a1a' }}>
                  {/* Category header */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 24px', background: '#0d0d0d' }}>
                    <span style={{ fontSize: 13, fontWeight: 600, color: '#777' }}>{cat.categoryName}</span>
                    <span style={{ fontSize: 11, color: '#333' }}>{cat.dishes.length} platos</span>
                  </div>

                  {/* Dish rows */}
                  <div style={{ padding: '4px 24px 8px' }}>
                    {cat.dishes.map(dish => {
                      const tx = getDishTax(dish)
                      const isExpanded = expandedDish === dish.id
                      const isEdited = !!taxEdits[dish.id]
                      const dietColor = tx.diet === 'VEGAN' ? '#22c55e' : tx.diet === 'VEGETARIAN' ? '#86efac' : '#666'
                      const dietLabel = tx.diet === 'VEGAN' ? 'V' : tx.diet === 'VEGETARIAN' ? 'VG' : 'O'

                      return (
                        <div key={dish.id} style={{ marginBottom: 2 }}>
                          {/* Compact row */}
                          <div
                            onClick={() => setExpandedDish(isExpanded ? null : dish.id)}
                            style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 6px', borderRadius: 6, cursor: 'pointer', background: isExpanded ? '#161616' : 'transparent', opacity: dish.isActive ? 1 : 0.4 }}
                          >
                            {dish.photo ? (
                              <img
                                src={dish.photo} alt=""
                                style={{ width: 28, height: 28, borderRadius: 4, objectFit: 'cover', flexShrink: 0 }}
                                onMouseEnter={e => { const r = (e.target as HTMLElement).getBoundingClientRect(); setHoverDish({ name: dish.name, description: dish.description, photo: dish.photo!, x: r.right + 8, y: r.top }) }}
                                onMouseLeave={() => setHoverDish(null)}
                                onClick={e => e.stopPropagation()}
                              />
                            ) : (
                              <div style={{ width: 28, height: 28, borderRadius: 4, background: '#1a1a1a', flexShrink: 0 }} />
                            )}
                            <span style={{ fontSize: 13, color: isEdited ? '#c4b5fd' : '#aaa', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{dish.name}</span>
                            {/* Compact taxonomy badges — todas las dimensiones */}
                            <div style={{ display: 'flex', gap: 3, flexShrink: 0, alignItems: 'center', flexWrap: 'wrap', maxWidth: 420 }}>
                              {(tx.txDishType ?? []).map(t => (
                                <span key={`dt-${t}`} style={{ fontSize: 10, padding: '1px 5px', borderRadius: 3, background: 'rgba(245,158,11,0.12)', border: '1px solid rgba(245,158,11,0.3)', color: '#fbbf24' }}>{t}</span>
                              ))}
                              {(tx.txCuisine ?? []).map(t => (
                                <span key={`cu-${t}`} style={{ fontSize: 10, padding: '1px 5px', borderRadius: 3, background: 'rgba(99,102,241,0.12)', border: '1px solid rgba(99,102,241,0.3)', color: '#818cf8' }}>{t}</span>
                              ))}
                              {(tx.txMealSlot ?? []).map(t => (
                                <span key={`ms-${t}`} style={{ fontSize: 10, padding: '1px 5px', borderRadius: 3, background: 'rgba(20,184,166,0.12)', border: '1px solid rgba(20,184,166,0.3)', color: '#2dd4bf' }}>{t}</span>
                              ))}
                              {(tx.txIngredient ?? []).map(t => (
                                <span key={`in-${t}`} style={{ fontSize: 10, padding: '1px 5px', borderRadius: 3, background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.25)', color: '#f87171' }}>{t}</span>
                              ))}
                              {(tx.txEstilo ?? []).map(t => (
                                <span key={`es-${t}`} style={{ fontSize: 10, padding: '1px 5px', borderRadius: 3, background: 'rgba(34,197,94,0.1)', border: '1px solid rgba(34,197,94,0.25)', color: '#4ade80' }}>{t}</span>
                              ))}
                              <span style={{ fontSize: 11, fontWeight: 700, color: dietColor, minWidth: 16, textAlign: 'center' }}>{dietLabel}</span>
                            </div>
                            <span style={{ fontSize: 12, color: '#333' }}>{isExpanded ? '▲' : '▼'}</span>
                          </div>

                          {/* Expanded taxonomy editor */}
                          {isExpanded && (
                            <div style={{ margin: '2px 0 8px 36px', padding: '12px 14px', background: '#0d0d0d', border: '1px solid #1e1e1e', borderRadius: 8, display: 'flex', flexDirection: 'column', gap: 8 }}>

                              <TxRow label="Tipo">
                                {TX_DISH_TYPE.map(v => (
                                  <TxPill key={v} label={v} active={txIncludes(tx.txDishType ?? [], v)} color="amber"
                                    onClick={() => updateTax(dish.id, 'txDishType', txToggle(tx.txDishType ?? [], v))} />
                                ))}
                              </TxRow>

                              <TxRow label="Cocina">
                                {TX_CUISINE.map(v => (
                                  <TxPill key={v} label={v} active={txIncludes(tx.txCuisine ?? [], v)}
                                    onClick={() => updateTax(dish.id, 'txCuisine', txToggle(tx.txCuisine ?? [], v))} />
                                ))}
                              </TxRow>

                              <TxRow label="Momento">
                                {TX_MEAL_SLOT.map(v => (
                                  <TxPill key={v} label={v} active={txIncludes(tx.txMealSlot ?? [], v)}
                                    onClick={() => updateTax(dish.id, 'txMealSlot', txToggle(tx.txMealSlot ?? [], v))} />
                                ))}
                              </TxRow>

                              <TxRow label="Ingrediente">
                                {TX_INGREDIENT.map(v => (
                                  <TxPill key={v} label={v} active={txIncludes(tx.txIngredient ?? [], v)}
                                    onClick={() => updateTax(dish.id, 'txIngredient', txToggle(tx.txIngredient ?? [], v))} />
                                ))}
                              </TxRow>

                              <TxRow label="Sabor">
                                {TX_FLAVOR.map(v => (
                                  <TxPill key={v} label={v} active={txIncludes(tx.flavorTags ?? [], v)}
                                    onClick={() => updateTax(dish.id, 'flavorTags', txToggle(tx.flavorTags ?? [], v))} />
                                ))}
                              </TxRow>

                              <TxRow label="Estilo">
                                {TX_ESTILO.map(v => (
                                  <TxPill key={v} label={v} active={txIncludes(tx.txEstilo ?? [], v)} color="green"
                                    onClick={() => updateTax(dish.id, 'txEstilo', txToggle(tx.txEstilo ?? [], v))} />
                                ))}
                              </TxRow>

                              <TxRow label="Dieta">
                                {(['OMNIVORE', 'VEGETARIAN', 'VEGAN'] as const).map(v => {
                                  const active = (tx.diet ?? dish.diet) === v
                                  const colors = {
                                    OMNIVORE: { bg: 'rgba(239,68,68,0.12)', border: 'rgba(239,68,68,0.35)', text: '#fca5a5' },
                                    VEGETARIAN: { bg: 'rgba(34,197,94,0.12)', border: 'rgba(34,197,94,0.35)', text: '#86efac' },
                                    VEGAN: { bg: 'rgba(16,185,129,0.12)', border: 'rgba(16,185,129,0.35)', text: '#6ee7b7' },
                                  }
                                  const labels = { OMNIVORE: 'Omnívoro', VEGETARIAN: 'Vegetariano', VEGAN: 'Vegano' }
                                  const c = colors[v]
                                  return (
                                    <button key={v} onClick={() => updateTax(dish.id, 'diet', v)}
                                      style={{ padding: '3px 8px', borderRadius: 6, fontSize: 11, fontWeight: 600, border: `1px solid ${active ? c.border : '#1e1e1e'}`, background: active ? c.bg : 'transparent', color: active ? c.text : '#444', cursor: 'pointer' }}>
                                      {labels[v]}
                                    </button>
                                  )
                                })}
                              </TxRow>

                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </div>
              ))}
            </div>

            {/* Footer */}
            <div style={{ display: 'flex', gap: 10, padding: '16px 24px', borderTop: '1px solid #1a1a1a', justifyContent: 'flex-end', alignItems: 'center' }}>
              {saved && <span style={{ fontSize: 14, color: '#22c55e' }}>✓ Guardado</span>}
              {saveError && <span style={{ fontSize: 13, color: '#ef4444' }}>Error: {saveError}</span>}
              {hasChanges && <span style={{ fontSize: 12, color: '#555' }}>{Object.keys(taxEdits).length} plato(s) modificado(s)</span>}
              <button onClick={onClose} style={{ fontSize: 14, padding: '9px 20px', borderRadius: 8, background: 'none', border: '1px solid #333', color: '#666', cursor: 'pointer' }}>
                Cerrar
              </button>
              <button
                onClick={save}
                disabled={saving || !hasChanges}
                style={{ fontSize: 14, fontWeight: 600, padding: '9px 20px', borderRadius: 8, background: hasChanges && !saving ? '#a78bfa' : '#222', color: hasChanges && !saving ? '#000' : '#444', border: 'none', cursor: saving || !hasChanges ? 'not-allowed' : 'pointer' }}
              >
                {saving ? 'Guardando...' : 'Guardar cambios'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>

    {hoverDish && (
      <div style={{ position: 'fixed', left: hoverDish.x, top: hoverDish.y, zIndex: 9999, background: '#1a1a1a', border: '1px solid #333', borderRadius: 10, boxShadow: '0 8px 32px rgba(0,0,0,0.7)', padding: 12, maxWidth: 260, pointerEvents: 'none' }}>
        <img src={hoverDish.photo} alt="" style={{ width: '100%', aspectRatio: '1', objectFit: 'cover', borderRadius: 6, display: 'block', marginBottom: 8 }} />
        <p style={{ margin: '0 0 4px', fontSize: 14, fontWeight: 600, color: '#e5e5e5', lineHeight: 1.3 }}>{hoverDish.name}</p>
        {hoverDish.description && <p style={{ margin: 0, fontSize: 12, color: '#888', lineHeight: 1.4 }}>{hoverDish.description}</p>}
      </div>
    )}

    <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </>
  )
}

// ---- Modal Showcase ----

type ShowcaseDishDraft = {
  name: string
  description: string | null
  photoUrl: string
  photoIndex: number
}

type ShowcasePlaceInfo = {
  name: string
  address: string
  lat: number
  lng: number
  mapsUrl: string
  placeId: string | null
  phone: string | null
  rating: number | null
  reviews: number | null
}

function ShowcaseModal({ onClose, initialPlace }: { onClose: () => void; initialPlace?: { mapsUrl?: string; placeId?: string; name?: string; address?: string; lat?: number; lng?: number } }) {
  // Si viene con datos desde una fila, pre-resolvemos y saltamos al paso 2
  const hasPrefill = !!initialPlace?.name && initialPlace.lat != null

  const [step, setStep] = useState(hasPrefill ? 2 : 1)

  // Step 1
  const [mapsUrl, setMapsUrl] = useState(initialPlace?.mapsUrl ?? '')
  const [resolving, setResolving] = useState(false)
  const [placeInfo, setPlaceInfo] = useState<ShowcasePlaceInfo | null>(
    hasPrefill ? {
      name: initialPlace!.name!,
      address: initialPlace!.address ?? '',
      lat: initialPlace!.lat!,
      lng: initialPlace!.lng!,
      mapsUrl: initialPlace!.mapsUrl ?? '',
      placeId: initialPlace!.placeId ?? null,
      phone: null,
      rating: null,
      reviews: null,
    } : null
  )
  const [resolveError, setResolveError] = useState<string | null>(null)

  // Links opcionales
  const [websiteInput, setWebsiteInput] = useState('')
  const [instagramInput, setInstagramInput] = useState('')

  // Step 2
  const [files, setFiles] = useState<File[]>([])
  const [previews, setPreviews] = useState<string[]>([])
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)

  // Step 3
  const [dishes, setDishes] = useState<ShowcaseDishDraft[]>([])
  const [importing, setImporting] = useState(false)
  const [importedSlug, setImportedSlug] = useState<string | null>(null)
  const [importError, setImportError] = useState<string | null>(null)

  async function resolvePlace() {
    if (!mapsUrl.trim()) return
    setResolving(true)
    setResolveError(null)
    try {
      const res = await fetch('/api/mapalocales/resolve-maps', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mapsUrl: mapsUrl.trim() }),
      })
      if (!res.ok) throw new Error(`Error ${res.status}`)
      const data = await res.json()
      if (!data.name) throw new Error('No se pudo resolver el lugar')
      setPlaceInfo({
        name: data.name,
        address: data.address ?? '',
        lat: data.lat ?? 0,
        lng: data.lng ?? 0,
        mapsUrl: mapsUrl.trim(),
        placeId: data.placeId ?? null,
        phone: data.phone ?? null,
        rating: data.rating ?? null,
        reviews: data.reviews ?? null,
      })
    } catch (e: any) {
      setResolveError(e.message ?? 'Error desconocido')
    } finally {
      setResolving(false)
    }
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(e.target.files ?? [])
    setFiles(selected)
    const urls = selected.map(f => URL.createObjectURL(f))
    setPreviews(urls)
  }

  async function uploadAndRecognize() {
    if (!files.length) return
    setUploading(true)
    setUploadError(null)
    try {
      // 1. Upload photos in batches of 3 to avoid 413 Payload Too Large
      const BATCH = 3
      const allUrls: string[] = []
      for (let i = 0; i < files.length; i += BATCH) {
        const batch = files.slice(i, i + BATCH)
        const formData = new FormData()
        batch.forEach(f => formData.append('photos', f))
        const upRes = await fetch('/api/showcase/upload-photos', { method: 'POST', body: formData })
        if (!upRes.ok) throw new Error(`Upload failed: ${upRes.status}`)
        const { urls: batchUrls } = await upRes.json()
        allUrls.push(...batchUrls)
      }
      const urls = allUrls

      // 2. Recognize with AI (si falla igual pasamos al paso 3 con nombres vacíos)
      let recognized: any[] = []
      try {
        const recRes = await fetch('/api/showcase/recognize', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ photos: urls }),
        })
        if (recRes.ok) {
          const data = await recRes.json()
          recognized = data.dishes ?? []
        }
      } catch {}

      const drafts: ShowcaseDishDraft[] = (urls as string[]).map((url: string, i: number) => ({
        name: recognized[i]?.name ?? '',
        description: recognized[i]?.description ?? null,
        photoUrl: url,
        photoIndex: i,
      }))
      setDishes(drafts)
      setStep(3)
    } catch (e: any) {
      setUploadError(e.message ?? 'Error al procesar fotos')
    } finally {
      setUploading(false)
    }
  }

  async function doImport() {
    if (!placeInfo || !dishes.length) return
    setImporting(true)
    setImportError(null)
    try {
      const res = await fetch('/api/showcase/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          restaurant: {
            name: placeInfo.name,
            address: placeInfo.address,
            lat: placeInfo.lat,
            lng: placeInfo.lng,
            googleMapsUrl: placeInfo.mapsUrl,
            googleRating: placeInfo.rating,
            googleRatingCount: placeInfo.reviews,
            website: websiteInput.trim() || null,
            instagram: instagramInput.trim() || null,
            placeId: placeInfo.placeId,
            phone: placeInfo.phone ?? null,
            mapsUrl: placeInfo.mapsUrl,
          },
          dishes: dishes.filter(d => d.name.trim()),
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? `Error ${res.status}`)
      const { slug } = data
      setImportedSlug(slug)
    } catch (e: any) {
      setImportError(e.message ?? 'Error al importar')
    } finally {
      setImporting(false)
    }
  }

  return (
    <div
      onClick={e => { if (e.target === e.currentTarget) onClose() }}
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', zIndex: 2000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
    >
      <div style={{ background: '#111', border: '1px solid #2a2a2a', borderRadius: 16, width: 580, maxWidth: '95vw', maxHeight: '90vh', overflowY: 'auto', boxShadow: '0 32px 80px rgba(0,0,0,0.7)' }}>
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '20px 24px 0' }}>
          <div>
            <p style={{ fontSize: 11, color: '#555', margin: '0 0 4px', textTransform: 'uppercase', letterSpacing: '0.08em', fontWeight: 600 }}>
              Paso {step} de 3 — {step === 1 ? 'Lugar' : step === 2 ? 'Fotos' : 'Platos'}
            </p>
            <h3 style={{ margin: 0, fontSize: 18, color: '#fff', fontWeight: 700 }}>Agregar showcase</h3>
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', color: '#555', fontSize: 22, cursor: 'pointer', lineHeight: 1, padding: 0 }}>×</button>
        </div>

        {/* Step indicator */}
        <div style={{ display: 'flex', gap: 6, padding: '14px 24px 0' }}>
          {[1, 2, 3].map(s => (
            <div key={s} style={{ flex: 1, height: 3, borderRadius: 2, background: s <= step ? '#34d399' : '#2a2a2a', transition: 'background 0.3s' }} />
          ))}
        </div>

        <div style={{ padding: '24px 24px 28px' }}>
          {/* ── STEP 1: Google Maps URL ── */}
          {step === 1 && (
            <div>
              <p style={{ fontSize: 14, color: '#888', margin: '0 0 16px' }}>
                Pega la URL de Google Maps del restaurante para obtener su información.
              </p>
              <label style={{ fontSize: 12, color: '#666', display: 'block', marginBottom: 6, fontWeight: 600 }}>URL de Google Maps</label>
              <input
                type="text"
                value={mapsUrl}
                onChange={e => setMapsUrl(e.target.value)}
                placeholder="https://maps.google.com/maps?..."
                style={{ width: '100%', padding: '12px 14px', borderRadius: 10, fontSize: 14, background: '#1a1a1a', border: '1px solid #2a2a2a', color: '#fff', outline: 'none', boxSizing: 'border-box', marginBottom: 12 }}
                onKeyDown={e => { if (e.key === 'Enter') resolvePlace() }}
              />
              <button
                onClick={resolvePlace}
                disabled={resolving || !mapsUrl.trim()}
                style={{ fontSize: 14, fontWeight: 600, padding: '11px 22px', borderRadius: 8, background: resolving || !mapsUrl.trim() ? '#222' : '#34d399', color: resolving || !mapsUrl.trim() ? '#444' : '#000', border: 'none', cursor: resolving || !mapsUrl.trim() ? 'not-allowed' : 'pointer' }}
              >
                {resolving ? 'Resolviendo...' : 'Resolver'}
              </button>

              {resolveError && <p style={{ fontSize: 13, color: '#f87171', margin: '12px 0 0' }}>{resolveError}</p>}

              {placeInfo && (
                <div style={{ marginTop: 20, padding: 16, background: '#1a1a1a', border: '1px solid #2a2a2a', borderRadius: 12 }}>
                  <p style={{ margin: '0 0 6px', fontSize: 16, fontWeight: 700, color: '#fff' }}>{placeInfo.name}</p>
                  <p style={{ margin: '0 0 4px', fontSize: 13, color: '#888' }}>{placeInfo.address}</p>
                  {placeInfo.rating != null && (
                    <p style={{ margin: '0 0 12px', fontSize: 13, color: '#F4A623' }}>
                      ★ {placeInfo.rating.toFixed(1)}
                      {placeInfo.reviews != null && <span style={{ color: '#555' }}> ({placeInfo.reviews} reviews)</span>}
                    </p>
                  )}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
                    <div>
                      <label style={{ fontSize: 11, color: '#666', display: 'block', marginBottom: 4, fontWeight: 600 }}>Página web (opcional)</label>
                      <input
                        type="url"
                        value={websiteInput}
                        onChange={e => setWebsiteInput(e.target.value)}
                        placeholder="https://..."
                        style={{ width: '100%', padding: '8px 12px', borderRadius: 8, fontSize: 13, background: '#0d0d0d', border: '1px solid #333', color: '#fff', outline: 'none', boxSizing: 'border-box' }}
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: 11, color: '#666', display: 'block', marginBottom: 4, fontWeight: 600 }}>Instagram (opcional)</label>
                      <input
                        type="url"
                        value={instagramInput}
                        onChange={e => setInstagramInput(e.target.value)}
                        placeholder="https://instagram.com/..."
                        style={{ width: '100%', padding: '8px 12px', borderRadius: 8, fontSize: 13, background: '#0d0d0d', border: '1px solid #333', color: '#fff', outline: 'none', boxSizing: 'border-box' }}
                      />
                    </div>
                  </div>
                  <button
                    onClick={() => setStep(2)}
                    style={{ marginTop: 0, fontSize: 14, fontWeight: 600, padding: '10px 22px', borderRadius: 8, background: '#34d399', color: '#000', border: 'none', cursor: 'pointer' }}
                  >
                    Continuar con este lugar
                  </button>
                </div>
              )}
            </div>
          )}

          {/* ── STEP 2: Upload photos ── */}
          {step === 2 && (
            <div>
              <p style={{ fontSize: 14, color: '#888', margin: '0 0 16px' }}>
                Sube fotos de los platos del restaurante. La IA reconocerá cada plato automáticamente.
              </p>
              <label
                style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '32px 20px', border: '2px dashed #2a2a2a', borderRadius: 12, cursor: 'pointer', marginBottom: 16, background: '#1a1a1a', gap: 8 }}
              >
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#555" strokeWidth="1.5" strokeLinecap="round">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                  <polyline points="17 8 12 3 7 8" />
                  <line x1="12" y1="3" x2="12" y2="15" />
                </svg>
                <span style={{ fontSize: 14, color: '#666' }}>Seleccionar fotos de platos</span>
                <span style={{ fontSize: 12, color: '#444' }}>JPG, PNG, WEBP — múltiples permitidas</span>
                <input type="file" multiple accept="image/*" onChange={handleFileChange} style={{ display: 'none' }} />
              </label>

              {previews.length > 0 && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(100px, 1fr))', gap: 8, marginBottom: 16 }}>
                  {previews.map((src, i) => (
                    <div key={i} style={{ position: 'relative', borderRadius: 8, overflow: 'hidden', aspectRatio: '1' }}>
                      <img src={src} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                    </div>
                  ))}
                </div>
              )}

              {uploadError && <p style={{ fontSize: 13, color: '#f87171', margin: '0 0 12px' }}>{uploadError}</p>}

              <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                <button onClick={() => setStep(1)} style={{ fontSize: 14, padding: '10px 18px', borderRadius: 8, background: 'none', border: '1px solid #2a2a2a', color: '#666', cursor: 'pointer' }}>
                  Volver
                </button>
                <button
                  onClick={uploadAndRecognize}
                  disabled={uploading || files.length === 0}
                  style={{ fontSize: 14, fontWeight: 600, padding: '10px 22px', borderRadius: 8, background: uploading || files.length === 0 ? '#222' : '#34d399', color: uploading || files.length === 0 ? '#444' : '#000', border: 'none', cursor: uploading || files.length === 0 ? 'not-allowed' : 'pointer' }}
                >
                  {uploading ? 'Procesando con IA...' : `Subir y reconocer (${files.length} foto${files.length !== 1 ? 's' : ''})`}
                </button>
              </div>
            </div>
          )}

          {/* ── STEP 3: Edit dishes and import ── */}
          {step === 3 && (
            <div>
              {importedSlug ? (
                <div style={{ textAlign: 'center', padding: '20px 0' }}>
                  <div style={{ fontSize: 36, marginBottom: 12 }}>✓</div>
                  <p style={{ fontSize: 16, fontWeight: 700, color: '#34d399', margin: '0 0 8px' }}>Showcase importado</p>
                  <p style={{ fontSize: 14, color: '#888', margin: '0 0 16px' }}>
                    Slug: <code style={{ background: '#1a1a1a', padding: '2px 8px', borderRadius: 4, color: '#fff' }}>{importedSlug}</code>
                  </p>
                  <button onClick={onClose} style={{ fontSize: 14, padding: '10px 22px', borderRadius: 8, background: '#34d399', color: '#000', border: 'none', cursor: 'pointer', fontWeight: 600 }}>
                    Cerrar
                  </button>
                </div>
              ) : (
                <>
                  <p style={{ fontSize: 14, color: '#888', margin: '0 0 16px' }}>
                    Revisa y edita los platos reconocidos. Puedes eliminar los que no correspondan.
                  </p>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 20 }}>
                    {dishes.map((d, i) => (
                      <div key={i} style={{ display: 'flex', gap: 12, alignItems: 'flex-start', padding: 12, background: '#1a1a1a', borderRadius: 10, border: '1px solid #2a2a2a' }}>
                        <img src={d.photoUrl} alt="" style={{ width: 70, height: 70, objectFit: 'cover', borderRadius: 8, flexShrink: 0 }} />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <input
                            value={d.name}
                            onChange={e => setDishes(prev => prev.map((x, j) => j === i ? { ...x, name: e.target.value } : x))}
                            style={{ width: '100%', padding: '7px 10px', borderRadius: 8, fontSize: 14, background: '#0d0d0d', border: '1px solid #333', color: '#fff', outline: 'none', boxSizing: 'border-box', marginBottom: 6, fontWeight: 600 }}
                            placeholder="Nombre del plato"
                          />
                          <input
                            value={d.description ?? ''}
                            onChange={e => setDishes(prev => prev.map((x, j) => j === i ? { ...x, description: e.target.value || null } : x))}
                            style={{ width: '100%', padding: '7px 10px', borderRadius: 8, fontSize: 13, background: '#0d0d0d', border: '1px solid #333', color: '#ccc', outline: 'none', boxSizing: 'border-box' }}
                            placeholder="Descripción (opcional)"
                          />
                        </div>
                        <button
                          onClick={() => setDishes(prev => prev.filter((_, j) => j !== i))}
                          style={{ flexShrink: 0, background: 'none', border: 'none', color: '#555', cursor: 'pointer', fontSize: 18, lineHeight: 1, padding: '2px 4px' }}
                          title="Eliminar plato"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>

                  {importError && <p style={{ fontSize: 13, color: '#f87171', margin: '0 0 12px' }}>{importError}</p>}

                  <div style={{ display: 'flex', gap: 10 }}>
                    <button onClick={() => setStep(2)} style={{ fontSize: 14, padding: '10px 18px', borderRadius: 8, background: 'none', border: '1px solid #2a2a2a', color: '#666', cursor: 'pointer' }}>
                      Volver
                    </button>
                    <button
                      onClick={doImport}
                      disabled={importing || dishes.length === 0}
                      style={{ fontSize: 14, fontWeight: 600, padding: '10px 22px', borderRadius: 8, background: importing || dishes.length === 0 ? '#222' : '#34d399', color: importing || dishes.length === 0 ? '#444' : '#000', border: 'none', cursor: importing || dishes.length === 0 ? 'not-allowed' : 'pointer', flex: 1 }}
                    >
                      {importing ? 'Importando...' : `Importar al feed (${dishes.length} plato${dishes.length !== 1 ? 's' : ''})`}
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

// ---- Modal mapeo de categorías ----

const QC_OPTS = [
  'Entradas', 'Platos de fondo', 'Combos',
  'Sushi', 'Pizzas', 'Hamburguesas', 'Sándwiches', 'Completos',
  'Parrilla', 'Pollo y alitas', 'Pastas', 'Peruana', 'Ceviches', 'Mariscos',
  'Mexicana', 'Asiática', 'China', 'Thai', 'India', 'Empanadas', 'Venezolana',
  'Saludable', 'Postres', 'Helados', 'Desayunos', 'Cafetería', 'Amasandería',
]

const DIET_OPTS = ['VEGETARIAN', 'VEGAN'] as const
type DietOpt = typeof DIET_OPTS[number]

function NormModal({ slug, placeId, categories, onClose, onSaved }: {
  slug: string
  placeId: string
  categories: string[]
  onClose: () => void
  onSaved: (placeId: string, savedCategories: string[]) => void
}) {
  const [mappings, setMappings] = useState<Record<string, string>>(
    Object.fromEntries(categories.map(c => [c, '']))
  )
  const [diets, setDiets] = useState<Record<string, string>>(
    Object.fromEntries(categories.map(c => [c, '']))
  )
  const [saving, setSaving] = useState(false)

  async function save() {
    const catToSave = Object.entries(mappings).filter(([, v]) => v)
    const dietToSave = Object.entries(diets).filter(([, v]) => v)
    if (!catToSave.length && !dietToSave.length) { onClose(); return }
    setSaving(true)
    try {
      if (catToSave.length) {
        await fetch('/api/mapalocales/category-norm', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mappings: catToSave.map(([categoryName, norm]) => ({ restaurantSlug: slug, categoryName, norm })),
          }),
        })
      }
      if (dietToSave.length) {
        await fetch('/api/mapalocales/category-diet', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mappings: dietToSave.map(([categoryName, diet]) => ({ restaurantSlug: slug, categoryName, diet })),
          }),
        })
      }
      const saved = new Set([...catToSave.map(([c]) => c), ...dietToSave.map(([c]) => c)])
      onSaved(placeId, [...saved])
    } finally {
      setSaving(false)
      onClose()
    }
  }

  const hasChanges = Object.values(mappings).some(v => v) || Object.values(diets).some(v => v)

  return (
    <div
      onClick={e => { if (e.target === e.currentTarget) onClose() }}
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
    >
      <div style={{ background: '#1a1a1a', border: '1px solid #333', borderRadius: 16, padding: 28, width: 560, maxWidth: '95vw', maxHeight: '80vh', overflowY: 'auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <h3 style={{ margin: 0, fontSize: 16, color: '#fff' }}>Mapear categorías sin asignar</h3>
          <button onClick={onClose} style={{ background: 'none', border: 'none', color: '#555', fontSize: 20, cursor: 'pointer', padding: 0 }}>×</button>
        </div>
        <p style={{ fontSize: 12, color: '#555', margin: '0 0 20px' }}>
          Local: <span style={{ color: '#aaa' }}>/qr/{slug}</span>
        </p>
        {/* Header */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 120px', gap: 10, marginBottom: 8 }}>
          <span style={{ fontSize: 11, color: '#555', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Categoría original</span>
          <span style={{ fontSize: 11, color: '#555', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Mapear a</span>
          <span style={{ fontSize: 11, color: '#555', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Dieta</span>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {categories.map(cat => (
            <div key={cat} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 120px', gap: 10, alignItems: 'center' }}>
              <span style={{ fontSize: 13, color: '#ccc', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={cat}>{cat}</span>
              <select
                value={mappings[cat] ?? ''}
                onChange={e => setMappings(m => ({ ...m, [cat]: e.target.value }))}
                style={{ fontSize: 13, background: '#0d0d0d', border: '1px solid #333', color: mappings[cat] ? '#fff' : '#aaa', borderRadius: 8, padding: '6px 10px', cursor: 'pointer' }}
              >
                <option value="">— sin cambio —</option>
                {QC_OPTS.map(o => <option key={o} value={o}>{o}</option>)}
              </select>
              <select
                value={diets[cat] ?? ''}
                onChange={e => setDiets(d => ({ ...d, [cat]: e.target.value }))}
                style={{ fontSize: 13, background: '#0d0d0d', border: '1px solid #333', color: diets[cat] ? (diets[cat] === 'VEGAN' ? '#22c55e' : '#86efac') : '#aaa', borderRadius: 8, padding: '6px 10px', cursor: 'pointer' }}
              >
                <option value="">—</option>
                <option value="VEGETARIAN">🥬 Vegetariano</option>
                <option value="VEGAN">🌱 Vegano</option>
              </select>
            </div>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 10, marginTop: 24, justifyContent: 'flex-end' }}>
          <button onClick={onClose} style={{ fontSize: 13, padding: '8px 18px', borderRadius: 8, background: 'none', border: '1px solid #333', color: '#666', cursor: 'pointer' }}>
            Cancelar
          </button>
          <button
            onClick={save}
            disabled={saving || !hasChanges}
            style={{ fontSize: 13, fontWeight: 600, padding: '8px 18px', borderRadius: 8, background: '#22c55e', color: '#000', border: 'none', cursor: saving ? 'not-allowed' : 'pointer', opacity: saving || !hasChanges ? 0.5 : 1 }}
          >
            {saving ? 'Guardando...' : 'Guardar'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ---- Shared components ----

function TabButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} style={{
      padding: '10px 20px', fontSize: 14, fontWeight: 600, cursor: 'pointer',
      background: 'none', border: 'none', borderBottom: active ? '2px solid #ff4c00' : '2px solid transparent',
      color: active ? '#fff' : '#555', transition: 'color 0.15s', marginBottom: -1,
    }}>
      {children}
    </button>
  )
}

function Chip({ active, onClick, color, children }: { active: boolean; onClick: () => void; color?: string; children: React.ReactNode }) {
  return (
    <button onClick={onClick} style={{
      padding: '6px 14px', borderRadius: 20, fontSize: 13, fontWeight: 600, cursor: 'pointer',
      background: active ? (color || '#F4A623') : '#1a1a1a',
      color: active ? '#000' : (color || '#888'),
      border: active ? 'none' : '1px solid #2a2a2a',
    }}>
      {children}
    </button>
  )
}

function MiniChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} style={{
      padding: '3px 10px', borderRadius: 10, fontSize: 11, cursor: 'pointer',
      background: active ? 'rgba(255,255,255,0.1)' : 'transparent',
      color: active ? '#fff' : '#555',
      border: '1px solid rgba(255,255,255,0.08)',
    }}>
      {children}
    </button>
  )
}
