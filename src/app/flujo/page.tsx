"use client";
import { useState, useEffect, useRef, Suspense } from "react";
import { useSearchParams } from "next/navigation";

type Gasto = { id: string; monto: number; comentario: string; createdAt: string; categoryName?: string; categoryIcon?: string | null };
type Category = { id: string; name: string; type: string; color: string | null; icon: string | null; position: number };
type CatStat = { categoryId: string; uses: number };

const ACCENT = "#F4A623";
const BG = "#0a0500";
const CARD = "rgba(255,255,255,0.04)";
const BORDER = "rgba(232,168,76,0.18)";
const MUTED = "rgba(240,234,214,0.35)";
const TEXT = "rgba(240,234,214,0.9)";
const F_DISPLAY = "var(--font-display, 'Space Grotesk', sans-serif)";
const F_BODY = "var(--font-body, 'Inter', sans-serif)";
const HORUS_ID = "cmo31qnls0000k004o6ry1wgq";

// Categorías que siempre aparecen en "Más usadas" independiente del historial
const PINNED_PATTERNS = ["colac", "sueldo", "bebest", "materia prima"];

function formatCLP(n: number) { return "$" + n.toLocaleString("es-CL"); }
function formatFecha(iso: string) {
  const d = new Date(iso);
  return d.toLocaleDateString("es-CL", { weekday: "short", day: "numeric", month: "short" }) +
    " · " + d.toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" });
}
function totalDelDia(gastos: Gasto[]) {
  const hoy = new Date().toDateString();
  return gastos.filter(g => new Date(g.createdAt).toDateString() === hoy).reduce((s, g) => s + g.monto, 0);
}
function isPinned(name: string) {
  const n = name.toLowerCase();
  return PINNED_PATTERNS.some(p => n.includes(p));
}
function catLabel(cat: Category) {
  return cat.icon ? `${cat.icon} ${cat.name}` : cat.name;
}

type ResumenMes = { month: string; totalRetirado: number; totalReportado: number; sinJustificar: number };
type Resumen = { month: string; months?: ResumenMes[]; totalSinJustificar?: number };

const TOP_N = 10;

function buildCatGroups(categories: Category[], stats: CatStat[]) {
  const expenseCats = categories.filter(c => c.type === "EXPENSE");
  if (expenseCats.length === 0) return { topCats: [], restCats: [] };

  const usageMap = new Map(stats.map(s => [s.categoryId, s.uses]));

  // Separar pinned y no pinned
  const pinned = expenseCats.filter(c => isPinned(c.name));
  const unpinned = expenseCats.filter(c => !isPinned(c.name));

  // Ordenar no pinned por uso DESC, luego nombre ASC
  const unpinnedSorted = [...unpinned].sort((a, b) => {
    const ua = usageMap.get(a.id) ?? 0;
    const ub = usageMap.get(b.id) ?? 0;
    if (ub !== ua) return ub - ua;
    return a.name.localeCompare(b.name, "es");
  });

  // Top: pinned siempre + completar hasta TOP_N con los más usados no pinned
  const slotsLeft = Math.max(0, TOP_N - pinned.length);
  const topFromUnpinned = unpinnedSorted.filter(c => (usageMap.get(c.id) ?? 0) > 0).slice(0, slotsLeft);
  const topIds = new Set([...pinned.map(c => c.id), ...topFromUnpinned.map(c => c.id)]);

  // Ordenar pinned entre sí: por uso DESC, luego nombre
  const pinnedSorted = [...pinned].sort((a, b) => {
    const ua = usageMap.get(a.id) ?? 0;
    const ub = usageMap.get(b.id) ?? 0;
    if (ub !== ua) return ub - ua;
    return a.name.localeCompare(b.name, "es");
  });

  const topCats = [...pinnedSorted, ...topFromUnpinned];

  // El resto: todo lo que no está en top, orden alfabético
  const restCats = expenseCats
    .filter(c => !topIds.has(c.id))
    .sort((a, b) => a.name.localeCompare(b.name, "es"));

  return { topCats, restCats };
}


export default function FlujoPageWrapper() {
  return <Suspense><FlujoPage /></Suspense>;
}

function FlujoPage() {
  const searchParams = useSearchParams();
  const authKey = searchParams.get("key") || "";
  const q = authKey ? `key=${encodeURIComponent(authKey)}` : "";

  const [gastos, setGastos] = useState<Gasto[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [catStats, setCatStats] = useState<CatStat[]>([]);
  const [monto, setMonto] = useState("");
  const [comentario, setComentario] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [fecha, setFecha] = useState(() => new Date().toISOString().slice(0, 10));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [resumen, setResumen] = useState<Resumen | null>(null);
  const montoRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!authKey) return;
    fetch(`/api/flujo/gastos?${q}`)
      .then(r => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .then((data) => { if (Array.isArray(data)) setGastos(data); })
      .catch(() => {});
    fetch(`/api/flujo/categories?${q}`)
      .then(r => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .then((data) => { if (Array.isArray(data)) setCategories(data); })
      .catch(() => {});
    fetch(`/api/flujo/category-stats?${q}`)
      .then(r => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .then((data) => { if (Array.isArray(data)) setCatStats(data); })
      .catch(() => {});
    fetch(`/api/flujo/resumen?restaurantId=${HORUS_ID}&${q}`)
      .then(r => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .then(setResumen)
      .catch(() => {});
  }, [authKey, q]);

  // Construye los dos grupos del select
  const { topCats, restCats } = buildCatGroups(categories, catStats);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const montoNum = parseInt(monto.replace(/\D/g, ""), 10);
    if (!montoNum || montoNum <= 0) return setError("Ingresa un monto válido.");
    if (!categoryId) return setError("Selecciona una categoría.");
    setLoading(true);
    try {
      const res = await fetch(`/api/flujo/gastos?${q}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ monto: montoNum, comentario: comentario.trim(), categoryId: categoryId || null, fecha }),
      });
      if (!res.ok) { const d = await res.json(); setError(d.error ?? "Error"); setLoading(false); return; }
      const nuevo = await res.json();
      setGastos(prev => [nuevo, ...prev]);
      // Actualizar stats localmente sumando 1 al uso de la categoría elegida
      setCatStats(prev => {
        const existing = prev.find(s => s.categoryId === categoryId);
        if (existing) return prev.map(s => s.categoryId === categoryId ? { ...s, uses: s.uses + 1 } : s);
        return [...prev, { categoryId, uses: 1 }];
      });
      setMonto(""); setComentario(""); setCategoryId(""); setFecha(new Date().toISOString().slice(0, 10));
      setSuccess(true);
      setTimeout(() => setSuccess(false), 2000);
      montoRef.current?.focus();
    } catch { setError("Error de conexión"); }
    setLoading(false);
  }

  async function handleDelete(id: string) {
    setDeletingId(id);
    await fetch(`/api/flujo/gastos?${q}`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) });
    setGastos(prev => prev.filter(g => g.id !== id));
    setDeletingId(null);
  }

  function handleMontoChange(e: React.ChangeEvent<HTMLInputElement>) {
    setMonto(e.target.value.replace(/\D/g, ""));
  }

  const montoDisplay = monto ? formatCLP(parseInt(monto, 10)) : "";
  const todayTotal = totalDelDia(gastos);
  const selectedCat = categories.find(c => c.id === categoryId);

  if (!authKey) {
    return (
      <main style={{ background: BG, minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: F_BODY }}>
        <div style={{ textAlign: "center", color: MUTED }}>
          <p style={{ fontSize: "2.5rem", margin: "0 0 12px" }}>🔒</p>
          <p style={{ fontFamily: F_DISPLAY, fontSize: "1.1rem", color: TEXT }}>Acceso restringido</p>
          <p style={{ fontSize: "0.85rem", marginTop: 8 }}>Necesitas el link con clave para entrar.</p>
        </div>
      </main>
    );
  }

  return (
    <main style={{ background: BG, minHeight: "100vh", padding: "0 0 80px", fontFamily: F_BODY }}>
      <style>{`
        .flujo-input::placeholder, .flujo-textarea::placeholder { color: rgba(240,234,214,0.2) !important; }
      `}</style>

      {/* Header */}
      <div style={{ background: "rgba(10,5,0,0.95)", borderBottom: `1px solid ${BORDER}`, padding: "20px 20px 16px", position: "sticky", top: 0, zIndex: 10, backdropFilter: "blur(12px)" }}>
        <p style={{ fontFamily: F_DISPLAY, fontSize: "0.65rem", letterSpacing: "0.25em", textTransform: "uppercase", color: MUTED, margin: "0 0 2px" }}>HORUS</p>
        <h1 style={{ fontFamily: F_DISPLAY, fontSize: "1.4rem", color: ACCENT, margin: 0, fontWeight: 700 }}>Flujo de Caja</h1>
        {todayTotal > 0 && (
          <p style={{ fontFamily: F_BODY, fontSize: "0.8rem", color: MUTED, margin: "6px 0 0" }}>
            Hoy: <span style={{ color: TEXT, fontWeight: 600 }}>{formatCLP(todayTotal)}</span>
          </p>
        )}
      </div>

      {/* Balance por mes */}
      {resumen?.months && resumen.months.some(m => m.sinJustificar > 0) && (
        <div style={{ padding: "12px 20px 0", maxWidth: "480px", margin: "0 auto", display: "flex", flexDirection: "column", gap: 8 }}>
          {resumen.months.filter(m => m.sinJustificar > 0).map((m) => {
            const hasPending = m.sinJustificar > 0;
            const monthLabel = new Date(m.month + "-15").toLocaleDateString("es-CL", { month: "long", year: "numeric" });
            return (
              <div key={m.month} style={{
                background: "rgba(255,255,255,0.03)",
                border: `1px solid ${hasPending ? "rgba(239,68,68,0.3)" : "rgba(34,197,94,0.2)"}`,
                borderRadius: 12, padding: "12px 16px",
              }}>
                <p style={{ fontFamily: F_DISPLAY, fontSize: "0.6rem", letterSpacing: "0.15em", textTransform: "uppercase", color: MUTED, margin: "0 0 8px" }}>
                  {monthLabel}
                </p>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
                  <div>
                    <p style={{ fontFamily: F_BODY, fontSize: "0.63rem", color: MUTED, margin: "0 0 2px" }}>Retirado</p>
                    <p style={{ fontFamily: F_DISPLAY, fontSize: "0.9rem", fontWeight: 700, color: TEXT, margin: 0 }}>{formatCLP(m.totalRetirado)}</p>
                  </div>
                  <div>
                    <p style={{ fontFamily: F_BODY, fontSize: "0.63rem", color: MUTED, margin: "0 0 2px" }}>Reportado</p>
                    <p style={{ fontFamily: F_DISPLAY, fontSize: "0.9rem", fontWeight: 700, color: "#22c55e", margin: 0 }}>{formatCLP(m.totalReportado)}</p>
                  </div>
                  <div>
                    <p style={{ fontFamily: F_BODY, fontSize: "0.63rem", color: MUTED, margin: "0 0 2px" }}>Por justificar</p>
                    <p style={{ fontFamily: F_DISPLAY, fontSize: "0.9rem", fontWeight: 700, color: hasPending ? "#ef4444" : "#22c55e", margin: 0 }}>
                      {hasPending ? formatCLP(m.sinJustificar) : "✓ OK"}
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div style={{ padding: "24px 20px 0", maxWidth: "480px", margin: "0 auto" }}>
        <form onSubmit={handleSubmit} style={cardS}>

          {/* Monto */}
          <label style={labelS}>Monto</label>
          <input
            ref={montoRef}
            inputMode="numeric"
            placeholder="$0"
            value={montoDisplay}
            onChange={handleMontoChange}
            onFocus={focusIn}
            onBlur={focusOut}
            className="flujo-input"
            style={montoInputS}
            autoFocus
          />

          {/* Categoría — select dinámico */}
          {(topCats.length > 0 || restCats.length > 0) && (
            <div style={{ marginTop: 18 }}>
              <label style={labelS}>Categoría de gasto</label>
              <select
                value={categoryId}
                onChange={e => setCategoryId(e.target.value)}
                className="flujo-input"
                style={selectS}
              >
                <option value="" style={{ background: "#1a1000", color: "#f0ead6" }}>— Sin categoría</option>
                {topCats.length > 0 && (
                  <optgroup label="── Más usadas ──">
                    {topCats.map(cat => (
                      <option key={cat.id} value={cat.id} style={{ background: "#1a1000", color: "#f0ead6" }}>
                        {catLabel(cat)}
                      </option>
                    ))}
                  </optgroup>
                )}
                {restCats.length > 0 && (
                  <optgroup label="── Todas ──">
                    {restCats.map(cat => (
                      <option key={cat.id} value={cat.id} style={{ background: "#1a1000", color: "#f0ead6" }}>
                        {catLabel(cat)}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </div>
          )}

          {/* Fecha */}
          <div style={{ marginTop: 18 }}>
            <label style={labelS}>
              Fecha del gasto
              {fecha.slice(0, 7) !== new Date().toISOString().slice(0, 7) && (
                <span style={{ marginLeft: 8, fontSize: "0.6rem", color: ACCENT, fontWeight: 600, textTransform: "none", letterSpacing: 0 }}>
                  ← cubriendo mes anterior
                </span>
              )}
            </label>
            <input
              type="date"
              value={fecha}
              onChange={e => setFecha(e.target.value)}
              className="flujo-input"
              style={{ ...selectS, colorScheme: "dark" }}
            />
          </div>

          {/* Detalle */}
          <label style={{ ...labelS, marginTop: "18px" }}>Detalle <span style={{ opacity: 0.45, fontWeight: 400, textTransform: "none", letterSpacing: 0 }}>(opcional)</span></label>
          <textarea
            placeholder={selectedCat ? `Detalle de ${selectedCat.name}... ej: proveedor, referencia` : "¿Qué fue? Ej: Ferretería — 2 llaves y cinta"}
            value={comentario}
            onChange={e => setComentario(e.target.value)}
            rows={3}
            onFocus={e => { e.target.style.borderColor = ACCENT; }}
            onBlur={e => { e.target.style.borderColor = BORDER; }}
            className="flujo-textarea"
            style={textareaS}
          />

          {error && <p style={{ fontFamily: F_BODY, fontSize: "0.82rem", color: "#ff6b6b", margin: "10px 0 0" }}>⚠️ {error}</p>}

          <button
            type="submit"
            disabled={loading || success}
            style={{ ...btnS, ...(success ? { background: "#2a9d6b" } : {}) }}
          >
            {success ? "✓ Guardado" : loading ? "Guardando..." : selectedCat ? `Registrar — ${selectedCat.icon || ""} ${selectedCat.name}` : "Registrar movimiento"}
          </button>
        </form>

        {/* Historial */}
        {gastos.length > 0 && (
          <div style={{ marginTop: "28px" }}>
            <p style={{ fontFamily: F_DISPLAY, fontSize: "0.65rem", letterSpacing: "0.2em", textTransform: "uppercase", color: MUTED, margin: "0 0 12px" }}>Historial</p>
            <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
              {gastos.map(g => <GastoRow key={g.id} gasto={g} onDelete={handleDelete} deleting={deletingId === g.id} />)}
            </div>
          </div>
        )}

        {gastos.length === 0 && (
          <div style={{ textAlign: "center", padding: "48px 0", color: MUTED }}>
            <p style={{ fontSize: "2rem", margin: "0 0 8px" }}>💸</p>
            <p style={{ fontFamily: F_BODY, fontSize: "0.85rem" }}>Aún no hay movimientos registrados</p>
          </div>
        )}
      </div>
    </main>
  );
}

function GastoRow({ gasto, onDelete, deleting }: { gasto: Gasto; onDelete: (id: string) => void; deleting: boolean }) {
  const [confirmando, setConfirmando] = useState(false);
  return (
    <div style={rowS}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <p style={{ fontFamily: F_DISPLAY, fontSize: "1.05rem", color: ACCENT, margin: "0 0 3px", fontWeight: 700 }}>{formatCLP(gasto.monto)}</p>
        {gasto.categoryName && (
          <p style={{ fontFamily: F_BODY, fontSize: "0.75rem", color: MUTED, margin: "0 0 3px", fontWeight: 600 }}>
            {gasto.categoryIcon ? `${gasto.categoryIcon} ${gasto.categoryName}` : gasto.categoryName}
          </p>
        )}
        {gasto.comentario && (
          <p style={{ fontFamily: F_BODY, fontSize: "0.85rem", color: TEXT, margin: "0 0 4px", lineHeight: 1.4, wordBreak: "break-word" }}>{gasto.comentario}</p>
        )}
        <p style={{ fontFamily: F_BODY, fontSize: "0.72rem", color: MUTED, margin: 0, textTransform: "capitalize" }}>{formatFecha(gasto.createdAt)}</p>
      </div>
      <div style={{ marginLeft: "12px", flexShrink: 0 }}>
        {confirmando ? (
          <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
            <button onClick={() => { setConfirmando(false); onDelete(gasto.id); }} disabled={deleting}
              style={{ padding: "5px 10px", background: "rgba(255,80,80,0.15)", border: "1px solid rgba(255,80,80,0.4)", borderRadius: "8px", color: "#ff6b6b", fontFamily: F_BODY, fontSize: "0.75rem", cursor: "pointer" }}>
              {deleting ? "..." : "Sí, borrar"}
            </button>
            <button onClick={() => setConfirmando(false)}
              style={{ padding: "5px 10px", background: "transparent", border: `1px solid ${BORDER}`, borderRadius: "8px", color: MUTED, fontFamily: F_BODY, fontSize: "0.75rem", cursor: "pointer" }}>
              Cancelar
            </button>
          </div>
        ) : (
          <button onClick={() => setConfirmando(true)}
            style={{ padding: "6px 10px", background: "transparent", border: `1px solid ${BORDER}`, borderRadius: "8px", color: MUTED, fontFamily: F_BODY, fontSize: "0.8rem", cursor: "pointer" }}>✕</button>
        )}
      </div>
    </div>
  );
}

const cardS: React.CSSProperties = { background: CARD, border: `1px solid ${BORDER}`, borderRadius: "20px", padding: "24px 20px" };
const labelS: React.CSSProperties = { fontFamily: F_DISPLAY, fontSize: "0.65rem", letterSpacing: "0.2em", textTransform: "uppercase", color: MUTED, display: "block", marginBottom: "8px" };
const montoInputS: React.CSSProperties = { width: "100%", padding: "14px 16px", background: "rgba(255,255,255,0.05)", border: `1px solid ${BORDER}`, borderRadius: "12px", color: ACCENT, fontFamily: F_DISPLAY, fontSize: "1.8rem", fontWeight: 700, outline: "none", boxSizing: "border-box", letterSpacing: "0.02em", transition: "border-color 0.2s" };
const textareaS: React.CSSProperties = { width: "100%", padding: "12px 14px", background: "rgba(255,255,255,0.05)", border: `1px solid ${BORDER}`, borderRadius: "12px", color: TEXT, fontFamily: F_BODY, fontSize: "0.95rem", outline: "none", boxSizing: "border-box", resize: "none", lineHeight: 1.5, transition: "border-color 0.2s" };
const btnS: React.CSSProperties = { width: "100%", marginTop: "20px", padding: "15px", background: ACCENT, border: "none", borderRadius: "12px", fontFamily: F_DISPLAY, fontSize: "0.85rem", letterSpacing: "0.1em", textTransform: "uppercase", color: BG, fontWeight: 700, cursor: "pointer", transition: "background 0.2s" };
const rowS: React.CSSProperties = { display: "flex", alignItems: "flex-start", background: CARD, border: `1px solid ${BORDER}`, borderRadius: "14px", padding: "14px 16px" };
const selectS: React.CSSProperties = { width: "100%", padding: "12px 14px", background: "#1a1000", border: `1px solid ${BORDER}`, borderRadius: "12px", color: TEXT, fontFamily: F_BODY, fontSize: "0.95rem", outline: "none", boxSizing: "border-box", cursor: "pointer", appearance: "auto" };
const focusIn = (e: React.FocusEvent<HTMLInputElement>) => { e.target.style.borderColor = ACCENT; };
const focusOut = (e: React.FocusEvent<HTMLInputElement>) => { e.target.style.borderColor = BORDER; };
