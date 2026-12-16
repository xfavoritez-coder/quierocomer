"use client";
import { useEffect, useState, useCallback } from "react";
import { LayoutGrid, Save, Clock, Tag, MessageSquare, Users, Smartphone, Apple } from "lucide-react";
import { useSessionContext } from "@/lib/admin/SessionContext";
import { DEFAULT_WIDGET_CONFIG, type ResolvedWidgetConfig } from "@/lib/ecommerce/config";

const F = "var(--font-display)";
const FB = "var(--font-body)";

type Dish = { id: string; name: string; price: number; originalPrice: number; image: string | null; promoId: string | null };

type InstallResumen = { total: number; activos: number; ios: number; android: number; identificados: number; anonimos: number };
type InstallRow = { platform: string; activo: boolean; nombre: string | null; email: string | null; telefono: string | null; identificado: boolean; primeraVez: string; ultimaVez: string };

function fechaCorta(iso: string): string {
  try { return new Date(iso).toLocaleDateString("es-CL", { day: "2-digit", month: "short" }); } catch { return ""; }
}

const clp = (n: number) => "$" + Math.round(n).toLocaleString("es-CL");

// Las 5 situaciones públicas editables (mensaje = subtítulo del widget).
const SITUACIONES: { key: keyof ResolvedWidgetConfig["messages"]; label: string; hint?: string }[] = [
  { key: "antesAbrir", label: "Antes de abrir", hint: "{hora} = hora de apertura de hoy" },
  { key: "almuerzo", label: "Hora de almuerzo" },
  { key: "mediaTarde", label: "Media tarde" },
  { key: "cena", label: "Hora de cenar" },
  { key: "cerrado", label: "Restaurante cerrado", hint: "{hora} = apertura del próximo día" },
];

export default function WidgetAdminPage() {
  const session = useSessionContext();
  const restaurantId = session?.selectedRestaurantId || "";

  const [cfg, setCfg] = useState<ResolvedWidgetConfig | null>(null);
  const [dishes, setDishes] = useState<Dish[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [resumen, setResumen] = useState<InstallResumen | null>(null);
  const [instalaciones, setInstalaciones] = useState<InstallRow[]>([]);

  const load = useCallback(async () => {
    if (!restaurantId) return;
    setLoading(true);
    try {
      const r = await fetch(`/api/panel/app/widget?restaurantId=${restaurantId}`);
      if (!r.ok) { setCfg(DEFAULT_WIDGET_CONFIG); return; }
      const d = await r.json();
      setCfg(d.config ?? DEFAULT_WIDGET_CONFIG);
      setDishes(Array.isArray(d.dishes) ? d.dishes : []);
    } catch { setCfg(DEFAULT_WIDGET_CONFIG); }
    finally { setLoading(false); }
  }, [restaurantId]);

  useEffect(() => { setCfg(null); setDishes([]); setResult(null); load(); }, [load]);

  useEffect(() => {
    if (!restaurantId) return;
    let alive = true;
    setResumen(null); setInstalaciones([]);
    fetch(`/api/panel/app/widget/installs?restaurantId=${restaurantId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (alive && d) { setResumen(d.resumen ?? null); setInstalaciones(Array.isArray(d.instalaciones) ? d.instalaciones : []); } })
      .catch(() => {});
    return () => { alive = false; };
  }, [restaurantId]);

  function setMsg(key: keyof ResolvedWidgetConfig["messages"], v: string) {
    setCfg((c) => c && ({ ...c, messages: { ...c.messages, [key]: v } }));
  }
  function toggleDish(id: string) {
    setCfg((c) => {
      if (!c) return c;
      const has = c.manualDishIds.includes(id);
      const next = has ? c.manualDishIds.filter((x) => x !== id) : [...c.manualDishIds, id].slice(0, 12);
      return { ...c, manualDishIds: next };
    });
  }

  async function guardar() {
    if (!cfg || !restaurantId) return;
    setSaving(true); setResult(null);
    try {
      const r = await fetch(`/api/panel/app/widget`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restaurantId, config: cfg }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setResult(d.error || "No se pudo guardar"); return; }
      if (d.config) setCfg(d.config);
      setResult("✓ Guardado");
    } catch { setResult("Error de conexión"); }
    finally { setSaving(false); }
  }

  const card: React.CSSProperties = { background: "var(--adm-card)", border: "1px solid var(--adm-card-border)", borderRadius: 16, padding: 20 };
  const label: React.CSSProperties = { display: "block", fontFamily: F, fontSize: "0.8rem", fontWeight: 700, color: "var(--adm-text)", marginBottom: 6 };
  const input: React.CSSProperties = { width: "100%", boxSizing: "border-box", padding: "10px 12px", borderRadius: 10, border: "1px solid var(--adm-card-border)", background: "var(--adm-hover)", color: "var(--adm-text)", fontFamily: FB, fontSize: "0.9rem" };
  const hint: React.CSSProperties = { fontFamily: FB, fontSize: "0.72rem", color: "var(--adm-text3)", margin: "6px 2px 0" };
  const sectionTitle = (icon: React.ReactNode, t: string) => (
    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
      {icon}<span style={{ fontFamily: F, fontSize: "0.95rem", fontWeight: 700, color: "var(--adm-text)" }}>{t}</span>
    </div>
  );

  if (loading || !cfg) {
    return <div style={{ maxWidth: 620, margin: "0 auto", padding: "40px 16px", textAlign: "center", fontFamily: FB, color: "var(--adm-text3)" }}>Cargando…</div>;
  }

  return (
    <div style={{ maxWidth: 620, margin: "0 auto", padding: "24px 16px", display: "grid", gap: 16 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <div style={{ width: 40, height: 40, borderRadius: 11, background: "rgba(99,102,241,0.12)", display: "flex", alignItems: "center", justifyContent: "center" }}>
          <LayoutGrid size={20} color="#6366f1" />
        </div>
        <div>
          <h1 style={{ fontFamily: F, fontSize: "1.3rem", fontWeight: 800, color: "var(--adm-text)", margin: 0 }}>Widget</h1>
          <p style={{ fontFamily: FB, fontSize: "0.82rem", color: "var(--adm-text2)", margin: "2px 0 0" }}>Personaliza lo que muestra el widget de la app en la pantalla de inicio.</p>
        </div>
      </div>

      {/* Registro de instalaciones del widget */}
      <div style={{ ...card, display: "grid", gap: 14 }}>
        {sectionTitle(<Users size={17} color="var(--adm-text2)" />, "Instalaciones del widget")}
        {!resumen ? (
          <p style={{ fontFamily: FB, fontSize: "0.82rem", color: "var(--adm-text3)", margin: 0 }}>Cargando…</p>
        ) : resumen.total === 0 ? (
          <p style={{ fontFamily: FB, fontSize: "0.82rem", color: "var(--adm-text3)", margin: 0 }}>
            Aún no se registran instalaciones del widget. Cuando un cliente agregue el widget desde la app, aparecerá aquí.
          </p>
        ) : (
          <>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(110px, 1fr))", gap: 10 }}>
              {([
                ["Activos", resumen.activos, "#6366f1"],
                ["Android", resumen.android, "#16a34a"],
                ["iPhone", resumen.ios, "#0ea5e9"],
                ["Identificados", resumen.identificados, "#f59e0b"],
              ] as const).map(([t, n, col]) => (
                <div key={t} style={{ background: "var(--adm-hover)", border: "1px solid var(--adm-card-border)", borderRadius: 12, padding: "12px 10px", textAlign: "center" }}>
                  <div style={{ fontFamily: F, fontSize: "1.5rem", fontWeight: 800, color: col }}>{n}</div>
                  <div style={{ fontFamily: FB, fontSize: "0.72rem", color: "var(--adm-text2)", marginTop: 2 }}>{t}</div>
                </div>
              ))}
            </div>
            <p style={hint}>
              «Activos» = widgets vistos en los últimos 14 días ({resumen.anonimos} sin sesión, {resumen.identificados} identificados). iPhone no avisa al quitar el widget, así que se estima por actividad reciente.
            </p>
            {instalaciones.length > 0 && (
              <div style={{ display: "grid", gap: 2, marginTop: 4 }}>
                {instalaciones.slice(0, 50).map((r, i) => (
                  <div key={i} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 2px", borderTop: i === 0 ? "none" : "1px solid var(--adm-card-border)", opacity: r.activo ? 1 : 0.5 }}>
                    {r.platform === "ios" ? <Apple size={15} color="var(--adm-text3)" /> : <Smartphone size={15} color="var(--adm-text3)" />}
                    <span style={{ minWidth: 0, flex: 1 }}>
                      <span style={{ display: "block", fontFamily: F, fontSize: "0.84rem", fontWeight: 700, color: "var(--adm-text)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {r.nombre || "Anónimo"}{!r.activo && <span style={{ fontWeight: 400, color: "var(--adm-text3)", marginLeft: 6 }}>· inactivo</span>}
                      </span>
                      {(r.email || r.telefono) && <span style={{ display: "block", fontFamily: FB, fontSize: "0.74rem", color: "var(--adm-text2)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.email || r.telefono}</span>}
                    </span>
                    <span style={{ fontFamily: FB, fontSize: "0.72rem", color: "var(--adm-text3)", flexShrink: 0 }}>{fechaCorta(r.ultimaVez)}</span>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {/* Mensajes por situación */}
      <div style={{ ...card, display: "grid", gap: 14 }}>
        {sectionTitle(<MessageSquare size={17} color="var(--adm-text2)" />, "Mensajes por situación")}
        {SITUACIONES.map((s) => (
          <div key={s.key}>
            <label style={label}>{s.label}</label>
            <input value={cfg.messages[s.key]} onChange={(e) => setMsg(s.key, e.target.value)} maxLength={80} style={input} />
            {s.hint && <p style={hint}>{s.hint}</p>}
          </div>
        ))}
        <div style={{ height: 1, background: "var(--adm-card-border)" }} />
        <div style={{ display: "grid", gap: 4 }}>
          <span style={{ fontFamily: F, fontSize: "0.82rem", fontWeight: 700, color: "var(--adm-text2)" }}>Automáticos (según el cliente)</span>
          <p style={{ fontFamily: FB, fontSize: "0.78rem", color: "var(--adm-text3)", margin: 0 }}>
            <b>Pedido activo:</b> muestra el estado y seguimiento de su pedido en curso.
          </p>
          <div>
            <label style={{ ...label, marginTop: 8 }}>Cliente frecuente — texto del botón</label>
            <input value={cfg.messages.reorder} onChange={(e) => setMsg("reorder", e.target.value)} maxLength={80} style={input} />
            <p style={hint}>Se muestra a quien ya pidió antes, para volver a pedir su favorito.</p>
          </div>
        </div>
      </div>

      {/* Franjas horarias */}
      <div style={{ ...card, display: "grid", gap: 12 }}>
        {sectionTitle(<Clock size={17} color="var(--adm-text2)" />, "Franjas horarias")}
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          <div style={{ flex: 1, minWidth: 160 }}>
            <label style={label}>Almuerzo hasta las</label>
            <select value={cfg.almuerzoHasta} onChange={(e) => setCfg((c) => c && ({ ...c, almuerzoHasta: Number(e.target.value) }))} style={input}>
              {Array.from({ length: 25 }, (_, h) => <option key={h} value={h}>{String(h).padStart(2, "0")}:00</option>)}
            </select>
          </div>
          <div style={{ flex: 1, minWidth: 160 }}>
            <label style={label}>Media tarde hasta las</label>
            <select value={cfg.mediaTardeHasta} onChange={(e) => setCfg((c) => c && ({ ...c, mediaTardeHasta: Number(e.target.value) }))} style={input}>
              {Array.from({ length: 25 }, (_, h) => <option key={h} value={h}>{String(h).padStart(2, "0")}:00</option>)}
            </select>
          </div>
        </div>
        <p style={hint}>
          Mientras está abierto: antes de las {String(cfg.almuerzoHasta).padStart(2, "0")}:00 se muestra el mensaje de <b>almuerzo</b>;
          hasta las {String(cfg.mediaTardeHasta).padStart(2, "0")}:00, el de <b>media tarde</b>; después, el de <b>cena</b>.
        </p>
      </div>

      {/* Productos en oferta */}
      <div style={{ ...card, display: "grid", gap: 12 }}>
        {sectionTitle(<Tag size={17} color="var(--adm-text2)" />, "Productos en oferta")}
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {([["auto", "Automático"], ["manual", "Elegir productos"]] as const).map(([mode, txt]) => (
            <button key={mode} onClick={() => setCfg((c) => c && ({ ...c, offerMode: mode }))}
              style={{ flex: 1, minWidth: 140, padding: "10px 12px", borderRadius: 10, cursor: "pointer",
                border: `1px solid ${cfg.offerMode === mode ? "#6366f1" : "var(--adm-card-border)"}`,
                background: cfg.offerMode === mode ? "rgba(99,102,241,0.12)" : "var(--adm-hover)",
                color: cfg.offerMode === mode ? "#6366f1" : "var(--adm-text2)",
                fontFamily: F, fontSize: "0.85rem", fontWeight: 700 }}>
              {txt}
            </button>
          ))}
        </div>
        <p style={hint}>
          {cfg.offerMode === "auto"
            ? "Automático: muestra las ofertas del día; si hoy no hay, los platos de la carta con mayor descuento."
            : "Elige qué platos (con descuento) aparecen en el widget. Si uno deja de tener descuento, se omite."}
        </p>

        {cfg.offerMode === "manual" && (
          dishes.length === 0 ? (
            <p style={{ fontFamily: FB, fontSize: "0.82rem", color: "var(--adm-text3)", margin: 0 }}>
              No hay platos con descuento vigente. Crea una oferta en Mi carta → Ofertas o pon un precio tachado.
            </p>
          ) : (
            <div style={{ display: "grid", gap: 8 }}>
              {dishes.map((d) => {
                const on = cfg.manualDishIds.includes(d.id);
                return (
                  <button key={d.id} onClick={() => toggleDish(d.id)}
                    style={{ display: "flex", alignItems: "center", gap: 10, padding: 8, borderRadius: 12, textAlign: "left", cursor: "pointer",
                      border: `1px solid ${on ? "#6366f1" : "var(--adm-card-border)"}`,
                      background: on ? "rgba(99,102,241,0.08)" : "var(--adm-hover)" }}>
                    <span style={{ width: 20, height: 20, flexShrink: 0, borderRadius: 6, border: `2px solid ${on ? "#6366f1" : "var(--adm-text3)"}`, background: on ? "#6366f1" : "transparent", display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", fontSize: 13, fontWeight: 900 }}>{on ? "✓" : ""}</span>
                    {d.image
                      // eslint-disable-next-line @next/next/no-img-element
                      ? <img src={d.image} alt="" style={{ width: 42, height: 42, borderRadius: 8, objectFit: "cover", flexShrink: 0 }} />
                      : <span style={{ width: 42, height: 42, borderRadius: 8, background: "var(--adm-card-border)", flexShrink: 0 }} />}
                    <span style={{ minWidth: 0, flex: 1 }}>
                      <span style={{ display: "block", fontFamily: F, fontSize: "0.86rem", fontWeight: 700, color: "var(--adm-text)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{d.name}</span>
                      <span style={{ fontFamily: FB, fontSize: "0.78rem", color: "var(--adm-text2)" }}>
                        {clp(d.price)} <span style={{ textDecoration: "line-through", color: "var(--adm-text3)", marginLeft: 4 }}>{clp(d.originalPrice)}</span>
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          )
        )}
      </div>

      <button onClick={guardar} disabled={saving || !restaurantId}
        style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8, padding: "12px", borderRadius: 12, border: "none", background: "#6366f1", color: "#fff", fontFamily: F, fontSize: "0.92rem", fontWeight: 800, cursor: saving ? "default" : "pointer", opacity: saving ? 0.6 : 1 }}>
        <Save size={16} /> {saving ? "Guardando…" : "Guardar cambios"}
      </button>
      {result && <p style={{ fontFamily: F, fontSize: "0.86rem", fontWeight: 700, textAlign: "center", color: result.startsWith("✓") ? "var(--jade, #16a34a)" : "#ef4444", margin: 0 }}>{result}</p>}
    </div>
  );
}
