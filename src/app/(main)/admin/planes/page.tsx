"use client";
import { useState, useEffect } from "react";
import Link from "next/link";
import { useAdminSession } from "@/lib/admin/useAdminSession";
import { toast } from "sonner";
import type { PricingConfig, PricePlan, PriceLine, PricingHeadings } from "@/lib/pricing";
import { CONFIG_ID, INC_CODIGO, MODULOS_CAT, TRAMOS_MULTI } from "@/lib/precios/catalogo";
/** «29.900», «$29.900» o «29900» → 29900 (un campo numérico con punto daba 29,9 o vacío y no se guardaba). */
const soloPesos = (v: string) => Math.max(0, Math.round(Number(String(v).replace(/[^0-9]/g, "")) || 0));

const F = "var(--font-display)";
const GOLD = "#F4A623";

type Tab = "planes" | "modulos" | "extras" | "multi";

const clone = <T,>(x: T): T => (typeof structuredClone === "function" ? structuredClone(x) : JSON.parse(JSON.stringify(x)));
const fmt = (n: number) => `$${(Number(n) || 0).toLocaleString("es-CL")}`;
/** Módulos que trae el plan: los marcados en /admin/planes o, si nunca se tocaron, los del código. */
const modulosDe = (p: PricePlan): string[] => p.modulos ?? INC_CODIGO[p.id] ?? [];
const uid = () => (typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()));

/* ── Styles ─────────────────────────────────────────────────── */
const cardS: React.CSSProperties = {
  background: "var(--adm-card)", border: "1.5px solid var(--adm-card-border)",
  borderRadius: 18, padding: "24px 20px 20px", display: "flex", flexDirection: "column",
  position: "relative", transition: "border-color 0.2s, box-shadow 0.2s",
  boxShadow: "var(--adm-card-shadow)",
};
const cardRecS: React.CSSProperties = {
  ...cardS, borderColor: GOLD,
  boxShadow: `0 0 0 1px rgba(244,166,35,0.2), 0 12px 32px -16px rgba(244,166,35,0.3)`,
};
const badgeS: React.CSSProperties = {
  position: "absolute", top: -10, left: 20, background: GOLD, color: "#fff",
  fontFamily: F, fontSize: "0.6rem", fontWeight: 800, letterSpacing: "0.5px",
  textTransform: "uppercase", padding: "3px 10px", borderRadius: 50,
};
const soonBadge: React.CSSProperties = {
  position: "absolute", top: -9, right: 12, background: "#1f2937", color: "#fff",
  fontFamily: F, fontSize: "0.56rem", fontWeight: 800, letterSpacing: "0.4px",
  textTransform: "uppercase", padding: "3px 9px", borderRadius: 50,
};
const btnOutline: React.CSSProperties = {
  flex: 1, padding: "8px 0", borderRadius: 10, border: "1px solid var(--adm-card-border)",
  background: "none", color: "var(--adm-text3)", fontFamily: F, fontSize: "0.72rem",
  fontWeight: 600, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 4,
};
const btnDanger: React.CSSProperties = {
  ...btnOutline, borderColor: "#fecaca", color: "#ef4444",
};
const btnNew: React.CSSProperties = {
  display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 16px",
  borderRadius: 10, border: "1px solid var(--adm-card-border)", background: "var(--adm-card)",
  fontFamily: F, fontSize: "0.78rem", fontWeight: 700, color: "var(--adm-text3)", cursor: "pointer",
};
const inp: React.CSSProperties = {
  background: "var(--adm-select-bg)", border: "1px solid var(--adm-card-border)", borderRadius: 8,
  padding: "8px 10px", color: "var(--adm-text)", fontFamily: F, fontSize: "0.85rem",
  width: "100%", boxSizing: "border-box", outline: "none",
};
const goldBtn: React.CSSProperties = {
  background: GOLD, border: "none", borderRadius: 10, color: "#fff",
  fontFamily: F, fontWeight: 900, fontSize: "0.85rem", padding: "10px 20px", cursor: "pointer",
};
const sectionHead: React.CSSProperties = {
  display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 12, marginBottom: 20,
};
const moduleIcon: React.CSSProperties = {
  width: 38, height: 38, borderRadius: 10, background: "rgba(244,166,35,0.12)", color: "#d97706",
  display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18, marginBottom: 10,
};

/* ── Default module icons ─────────────────────────────────── */
const MODULE_ICONS: Record<string, string> = {
  loyalty: "🎁", "carta-qr": "📱", "qr-loyalty": "📱", "apps-delivery": "🚗",
  repartidores: "🚴", mesas: "🍽️", recuperacion: "📧", reservas: "📅", boletas: "🧾",
  "pedidos-wa": "💬", "whatsapp": "💬",
};

function iconFor(p: PricePlan) {
  const id = p.id.toLowerCase();
  for (const [key, icon] of Object.entries(MODULE_ICONS)) {
    if (id.includes(key)) return icon;
  }
  const name = p.name.toLowerCase();
  for (const [key, icon] of Object.entries(MODULE_ICONS)) {
    if (name.includes(key.replace("-", " "))) return icon;
  }
  return "📦";
}

export default function PlanesPage() {
  const { isSuper } = useAdminSession();
  const [cfg, setCfg] = useState<PricingConfig | null>(null);
  const [saved, setSaved] = useState<PricingConfig | null>(null);
  const [tab, setTab] = useState<Tab>("planes");
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/admin/pricing")
      .then(r => r.ok ? r.json() : null)
      .then(d => { if (d) { setCfg(d); setSaved(clone(d)); } })
      .catch(() => toast.error("No se pudieron cargar los planes"));
  }, []);

  const mutate = (fn: (c: PricingConfig) => void) =>
    setCfg(prev => { if (!prev) return prev; const c = clone(prev); fn(c); return c; });

  const save = async () => {
    if (!cfg) return;
    setSaving(true);
    try {
      const r = await fetch("/api/admin/pricing", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cfg) });
      const d = await r.json().catch(() => null);
      if (!r.ok) throw new Error(d?.error || "Error al guardar");
      const next = d?.pricing || cfg;
      setCfg(next); setSaved(clone(next)); setEditingId(null);
      toast.success("Planes guardados");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error al guardar");
    } finally { setSaving(false); }
  };

  const hasChanges = cfg && saved && JSON.stringify(cfg) !== JSON.stringify(saved);

  const resetToDefault = async () => {
    if (!confirm("¿Restaurar todos los planes, módulos y extras a los valores por defecto? Esto reemplaza la configuración actual.")) return;
    setSaving(true);
    try {
      const r = await fetch("/api/admin/pricing", { method: "DELETE" });
      const d = await r.json().catch(() => null);
      if (!r.ok) throw new Error("Error al restaurar");
      const next = d?.pricing;
      if (next) { setCfg(next); setSaved(clone(next)); }
      setEditingId(null);
      toast.success("Planes restaurados a valores por defecto");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error al restaurar");
    } finally { setSaving(false); }
  };

  /* ── CRUD helpers ─────────────────────────────────────────── */
  type PK = "plans" | "addons";
  const setPlan = (k: PK, i: number, field: keyof PricePlan, v: string | number | boolean | string[]) =>
    mutate(c => { (c[k][i] as unknown as Record<string, unknown>)[field] = v; });
  const addPlan = (k: PK, defaults?: Partial<PricePlan>) =>
    mutate(c => { const id = uid(); c[k].push({ id, name: "Nuevo", price: 0, features: [], ...defaults }); setEditingId(id); });
  const removePlan = (k: PK, i: number) => mutate(c => { c[k].splice(i, 1); });
  const setLine = (k: "implementation" | "extras", i: number, field: keyof PriceLine, v: string | number) =>
    mutate(c => { (c[k][i] as unknown as Record<string, unknown>)[field] = v; });
  const addLine = (k: "implementation" | "extras") =>
    mutate(c => { const id = uid(); c[k].push({ id, label: "Nuevo", price: 0, note: "" }); setEditingId(id); });
  const removeLine = (k: "implementation" | "extras", i: number) => mutate(c => { c[k].splice(i, 1); });

  if (!isSuper) return <div style={{ padding: 32, color: "var(--adm-text3)", fontFamily: F }}>Solo superadmin</div>;
  if (!cfg) return <div className="qc-loading" />;

  /* ── Group plans by category ─────────────────────────────── */
  const categories = cfg.categories || [];
  const defaultCatId = "__plans";
  const planGroups: { id: string; title: string; subtitle: string; plans: { plan: PricePlan; idx: number }[] }[] = [];

  // Build groups from categories
  const catIds = new Set([defaultCatId, ...categories.map(c => c.id)]);
  const groupMap = new Map<string, { plan: PricePlan; idx: number }[]>();
  cfg.plans.forEach((p, idx) => {
    const cid = p.categoryId && catIds.has(p.categoryId) ? p.categoryId : defaultCatId;
    if (!groupMap.has(cid)) groupMap.set(cid, []);
    groupMap.get(cid)!.push({ plan: p, idx });
  });

  // Default group
  const defaultGroup = groupMap.get(defaultCatId);
  if (defaultGroup?.length) {
    const h = cfg.headings || {};
    planGroups.push({
      id: defaultCatId, title: h.plansTitle || "Planes",
      subtitle: h.plansSub || "Suscripción mensual.", plans: defaultGroup,
    });
  }
  // Custom categories
  for (const cat of categories) {
    const items = groupMap.get(cat.id);
    if (items?.length) {
      planGroups.push({ id: cat.id, title: cat.title, subtitle: cat.subtitle || "", plans: items });
    }
  }

  /* ── Render helpers ──────────────────────────────────────── */
  const tabBtn = (key: Tab, label: string) => (
    <button key={key} onClick={() => setTab(key)} style={{
      padding: "10px 20px", border: "none", background: "none", fontFamily: F,
      fontSize: "0.85rem", fontWeight: 600, cursor: "pointer",
      color: tab === key ? "var(--adm-text)" : "var(--adm-text3)",
      borderBottom: tab === key ? `2px solid ${GOLD}` : "2px solid transparent",
      transition: "all 0.15s",
    }}>{label}</button>
  );

  /* ── Plan card (view mode) ──────────────────────────────── */
  /** Vista previa (dueño, dic 2026): los módulos incluidos que no están escritos en la lista ni vienen del plan
   *  anterior («Todo lo de …») se muestran solos, igual que en el sitio (p. ej. App propia en Tienda ilimitada). */
  const extrasModulos = (p: PricePlan, pool: PK): string[] => {
    if (pool !== "plans" || !INC_CODIGO[p.id]) return [];
    const cat = (x: PricePlan) => x.categoryId && catIds.has(x.categoryId) ? x.categoryId : defaultCatId;
    const grupo = cfg.plans.filter((x) => cat(x) === cat(p));
    const prev = grupo[grupo.findIndex((x) => x.id === p.id) - 1];
    const base = prev && p.features.some((f) => /^todo lo de/i.test(f.trim())) ? modulosDe(prev) : [];
    const escrito = (n: string) => p.features.some((f) => { const a = f.trim().toLowerCase(), b = n.toLowerCase(); return a.length > 3 && (b.includes(a) || a.includes(b)); });
    const out: string[] = [];
    for (const id of modulosDe(p)) {
      if (base.includes(id)) continue;
      const m = MODULOS_CAT.find((x) => x.id === id);
      if (!m || escrito(m.n)) continue;
      out.push(m.n);
      // Pago único según lo configurado aquí (no el del código).
      const un = cfg.addons.find((a) => a.id === (CONFIG_ID[id] || id))?.unico || 0;
      if (un && !p.features.some((f) => /implementaci/i.test(f))) out.push(`Implementación de la app gratis (${fmt(un)})`);
    }
    return out;
  };

  const renderPlanCard = (p: PricePlan, idx: number, pool: PK) => {
    const isRec = p.recommended === true;
    const isEditing = editingId === p.id;

    if (isEditing) {
      return (
        <div key={p.id} style={cardS}>
          <input style={{ ...inp, fontWeight: 800, marginBottom: 8 }} value={p.name}
            onChange={e => setPlan(pool, idx, "name", e.target.value)} placeholder="Nombre" />
          <div style={{ display: "flex", gap: 6, alignItems: "center", marginBottom: 12 }}>
            <span style={{ fontFamily: F, fontWeight: 900, color: GOLD }}>$</span>
            <input style={{ ...inp, fontFamily: F, fontWeight: 900, color: GOLD }} type="number" min={0} step={100}
              value={p.price} onChange={e => setPlan(pool, idx, "price", Math.max(0, Math.round(Number(e.target.value) || 0)))} />
            <span style={{ fontFamily: F, fontSize: "0.78rem", color: "var(--adm-text3)" }}>/mes</span>
          </div>
          {pool === "plans" && (
            <div style={{ marginBottom: 10 }}>
              <label style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer", fontFamily: F, fontSize: "0.78rem", color: p.recommended ? GOLD : "var(--adm-text3)" }}>
                <input type="checkbox" checked={p.recommended === true}
                  onChange={() => mutate(c => { const was = c[pool][idx].recommended; c[pool].forEach(x => { x.recommended = false; }); if (!was) c[pool][idx].recommended = true; })}
                  style={{ accentColor: GOLD }} />
                Recomendado
              </label>
            </div>
          )}
          {pool === "plans" && (
            <div style={{ marginBottom: 10 }}>
              <select style={{ ...inp, fontSize: "0.78rem", cursor: "pointer" }}
                value={p.categoryId || defaultCatId}
                onChange={e => setPlan(pool, idx, "categoryId", e.target.value)}>
                <option value={defaultCatId}>{cfg.headings?.plansTitle || "Planes"}</option>
                {categories.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}
              </select>
            </div>
          )}
          {pool === "plans" && INC_CODIGO[p.id] && (
            <div style={{ marginBottom: 12 }}>
              <div style={{ fontFamily: F, fontSize: "0.72rem", fontWeight: 700, color: "var(--adm-text2)", marginBottom: 6 }}>Módulos incluidos</div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {MODULOS_CAT.map(m => {
                  const sel = modulosDe(p);
                  const on = sel.includes(m.id);
                  return (
                    <button key={m.id} type="button" title={on ? "Incluido en el plan (no se cobra aparte)" : "No incluido: se vende como módulo extra"}
                      onClick={() => mutate(c => { const actual = modulosDe(c[pool][idx]); c[pool][idx].modulos = on ? actual.filter(x => x !== m.id) : [...actual, m.id]; })}
                      style={{ border: `1.5px solid ${on ? GOLD : "var(--adm-card-border)"}`, background: on ? "rgba(254,172,1,.14)" : "transparent", color: on ? "#57534E" : "var(--adm-text3)", borderRadius: 99, padding: "4px 10px", fontFamily: F, fontSize: "0.72rem", fontWeight: on ? 700 : 500, cursor: "pointer" }}>
                      {on ? "✓ " : "+ "}{m.n}
                    </button>
                  );
                })}
              </div>
              <div style={{ fontFamily: F, fontSize: "0.68rem", color: "var(--adm-text3)", marginTop: 6, lineHeight: 1.4 }}>Lo que no esté marcado se ofrece como módulo extra. Si incluyes la app, su implementación queda gratis. Los textos de abajo no cambian solos: ajústalos si hace falta.</div>
            </div>
          )}
          <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 10 }}>
            {p.features.map((f, fi) => (
              <div key={fi} style={{ display: "flex", gap: 6, alignItems: "center" }}>
                <input style={{ ...inp, fontSize: "0.8rem", padding: "6px 8px" }} value={f}
                  onChange={e => mutate(c => { c[pool][idx].features[fi] = e.target.value; })}
                  placeholder="Característica" />
                <button onClick={() => mutate(c => { c[pool][idx].features.splice(fi, 1); })}
                  style={{ background: "none", border: "none", color: "#ef4444", cursor: "pointer", fontSize: "0.9rem" }}>✕</button>
              </div>
            ))}
            <button onClick={() => mutate(c => { c[pool][idx].features.push(""); })}
              style={{ ...btnOutline, alignSelf: "flex-start", padding: "4px 10px", fontSize: "0.72rem" }}>+ característica</button>
          </div>
          <button onClick={() => save()} disabled={saving} style={{ ...goldBtn, fontSize: "0.78rem", padding: "8px 14px", alignSelf: "flex-end" }}>{saving ? "Guardando…" : "Listo y guardar"}</button>
        </div>
      );
    }

    return (
      <div key={p.id} style={isRec ? cardRecS : cardS}>
        {isRec && <span style={badgeS}>Recomendado</span>}
        <div style={{ fontFamily: F, fontSize: "1rem", fontWeight: 800, color: "var(--adm-text)", marginBottom: 8 }}>{p.name}</div>
        <div style={{ display: "flex", alignItems: "baseline", gap: 5, flexWrap: "wrap" }}>
          <span style={{ fontFamily: F, fontSize: "1.75rem", fontWeight: 900, letterSpacing: "-1px", color: isRec ? GOLD : "var(--adm-text)" }}>{fmt(p.price)}</span>
          <span style={{ fontFamily: F, fontSize: "0.78rem", color: "var(--adm-text3)" }}>/mes</span>
        </div>
        {p.subtitle && <div style={{ fontFamily: F, fontSize: "0.72rem", color: "var(--adm-text3)", marginTop: 4 }}>{p.subtitle}</div>}
        <div style={{ height: 1, background: "var(--adm-card-border)", margin: "16px 0 14px" }} />
        <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 7, flex: 1 }}>
          {[...p.features, ...extrasModulos(p, pool)].map((f, fi) => {
            const hi = (p.highlightedFeatures || []).some(h => h.trim().toLowerCase() === f.trim().toLowerCase());
            return (
              <li key={fi} style={{ display: "flex", gap: 7, alignItems: "flex-start", fontFamily: F, fontSize: "0.8rem", color: hi ? "var(--adm-text)" : "var(--adm-text2)", fontWeight: hi ? 700 : 400, lineHeight: 1.35 }}>
                <span style={{ color: GOLD, fontWeight: 900, flexShrink: 0, marginTop: 1, fontSize: "0.72rem" }}>{hi ? "★" : "✓"}</span>
                <span>{f}</span>
              </li>
            );
          })}
        </ul>
        {pool === "plans" && INC_CODIGO[p.id] && (
          <div style={{ marginTop: 12, paddingTop: 10, borderTop: "1px dashed var(--adm-card-border)", fontFamily: F, fontSize: "0.72rem", color: "var(--adm-text3)", lineHeight: 1.45 }}>
            <b style={{ color: "var(--adm-text2)" }}>Módulos incluidos:</b>{" "}
            {modulosDe(p).length ? modulosDe(p).map(id => MODULOS_CAT.find(m => m.id === id)?.n || id).join(", ") : "ninguno"}
          </div>
        )}
        <div style={{ display: "flex", gap: 6, marginTop: 14 }}>
          <button style={btnOutline} onClick={() => setEditingId(p.id)}>✏️ Editar</button>
          <button style={btnDanger} onClick={() => { removePlan(pool, idx); }}>🗑</button>
        </div>
      </div>
    );
  };

  /* ── Module card (addons) ───────────────────────────────── */
  const renderModuleCard = (p: PricePlan, idx: number) => {
    const isEditing = editingId === p.id;
    const icon = iconFor(p);

    if (isEditing) {
      return (
        <div key={p.id} style={{ ...cardS, borderRadius: 14, padding: "18px 16px" }}>
          <input style={{ ...inp, fontWeight: 800, marginBottom: 8 }} value={p.name}
            onChange={e => setPlan("addons", idx, "name", e.target.value)} placeholder="Nombre" />
          <div style={{ display: "flex", gap: 6, alignItems: "center", marginBottom: 10 }}>
            <span style={{ fontFamily: F, fontWeight: 900, color: GOLD }}>$</span>
            <input style={{ ...inp, fontFamily: F, fontWeight: 800, color: GOLD }} type="text" inputMode="numeric"
              value={p.price ? p.price.toLocaleString("es-CL") : ""} placeholder="0" onChange={e => setPlan("addons", idx, "price", soloPesos(e.target.value))} />
            <span style={{ fontFamily: F, fontSize: "0.72rem", color: "var(--adm-text3)" }}>{p.cobro === "anual" ? "/año" : "/mes"}</span>
          </div>
          {/* Cómo se cobra: mensual (suma al cobro de cada mes) o anual (una vez al año, nunca en el mes). */}
          <div style={{ display: "flex", gap: 4, padding: 3, borderRadius: 10, background: "rgba(87,83,78,.07)", marginBottom: 8 }}>
            {([["", "Mensual"], ["anual", "Anual"]] as const).map(([v, l]) => (
              <button key={l} type="button" onClick={() => setPlan("addons", idx, "cobro", v)}
                style={{ flex: 1, border: 0, borderRadius: 8, padding: "6px 8px", cursor: "pointer", fontFamily: F, fontSize: "0.74rem", fontWeight: 700, color: "#57534E", background: (p.cobro || "") === v ? "#fff" : "transparent", boxShadow: (p.cobro || "") === v ? "0 1px 3px rgba(87,83,78,.16), inset 0 -2px 0 #FEAC01" : "none" }}>{l}</button>
            ))}
          </div>
          {/* Etiqueta arriba y campo a lo ancho: en fila, la etiqueta dejaba el campo sin espacio. */}
          <div style={{ display: "flex", flexDirection: "column", gap: 4, marginBottom: 10 }}>
            <span style={{ fontFamily: F, fontSize: "0.72rem", color: "var(--adm-text2)", fontWeight: 600 }}>Pago único al contratar (opcional, $)</span>
            <input style={{ ...inp, width: "100%", minWidth: 0, boxSizing: "border-box", fontFamily: F, fontWeight: 700, padding: "7px 10px" }} type="text" inputMode="numeric" placeholder="Ej: 29.900"
              value={p.unico ? p.unico.toLocaleString("es-CL") : ""} onChange={e => setPlan("addons", idx, "unico", soloPesos(e.target.value))} />
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 10 }}>
            {p.features.map((f, fi) => (
              <div key={fi} style={{ display: "flex", gap: 6, alignItems: "center" }}>
                <input style={{ ...inp, fontSize: "0.78rem", padding: "5px 8px" }} value={f}
                  onChange={e => mutate(c => { c.addons[idx].features[fi] = e.target.value; })}
                  placeholder="Característica" />
                <button onClick={() => mutate(c => { c.addons[idx].features.splice(fi, 1); })}
                  style={{ background: "none", border: "none", color: "#ef4444", cursor: "pointer", fontSize: "0.85rem" }}>✕</button>
              </div>
            ))}
            <button onClick={() => mutate(c => { c.addons[idx].features.push(""); })}
              style={{ ...btnOutline, alignSelf: "flex-start", padding: "3px 8px", fontSize: "0.68rem" }}>+ característica</button>
          </div>
          <label style={{ display: "flex", alignItems: "center", gap: 7, cursor: "pointer", marginBottom: 10, fontFamily: F, fontSize: "0.74rem", color: "var(--adm-text2)", fontWeight: 600 }}>
            <input type="checkbox" checked={p.comingSoon === true}
              onChange={e => setPlan("addons", idx, "comingSoon", e.target.checked)} />
            Próximamente (aún no disponible)
          </label>
          <button onClick={() => save()} disabled={saving} style={{ ...goldBtn, fontSize: "0.72rem", padding: "6px 12px", alignSelf: "flex-end" }}>{saving ? "Guardando…" : "Listo y guardar"}</button>
        </div>
      );
    }

    const soon = p.comingSoon === true;
    return (
      <div key={p.id} style={{ ...cardS, borderRadius: 14, padding: "18px 16px", ...(soon ? { opacity: 0.85 } : {}) }}>
        {soon && <span style={soonBadge}>Próximamente</span>}
        <div style={moduleIcon}>{icon}</div>
        <div style={{ fontFamily: F, fontSize: "0.88rem", fontWeight: 800, color: "var(--adm-text)", marginBottom: 3 }}>{p.name}</div>
        <div style={{ fontFamily: F, fontSize: "0.75rem", color: "var(--adm-text3)", fontWeight: 600, marginBottom: 8 }}>{fmt(p.price)} {p.cobro === "anual" ? "/año" : "/mes"}{p.unico ? ` + ${fmt(p.unico)} único` : ""}</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
          {p.features.map((f, fi) => (
            <span key={fi} style={{ fontFamily: F, fontSize: "0.72rem", color: "var(--adm-text2)", display: "flex", gap: 5 }}>
              <span style={{ color: GOLD }}>•</span>{f}
            </span>
          ))}
        </div>
        <button
          style={{ ...btnOutline, padding: "5px 8px", fontSize: "0.66rem", marginTop: 10, ...(soon ? { borderColor: GOLD, color: "#b45309", background: "rgba(244,166,35,0.1)" } : {}) }}
          onClick={() => setPlan("addons", idx, "comingSoon", !soon)}>
          {soon ? "★ Próximamente" : "☆ Marcar Próximamente"}
        </button>
        <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
          <button style={{ ...btnOutline, padding: "4px 8px", fontSize: "0.68rem" }} onClick={() => setEditingId(p.id)}>✏️</button>
          <button style={{ ...btnDanger, padding: "4px 8px", fontSize: "0.68rem", flex: 0 }} onClick={() => removePlan("addons", idx)}>🗑</button>
        </div>
      </div>
    );
  };

  /* ── Tab content ─────────────────────────────────────────── */
  const renderPlanesTab = () => (
    <div>
      <div style={{ fontFamily: F, fontSize: "0.72rem", color: "var(--adm-text3)", marginBottom: 20, fontWeight: 500 }}>
        Todos los precios son neto + IVA
      </div>
      {planGroups.map(group => (
        <div key={group.id} style={{ marginBottom: 36 }}>
          <div style={sectionHead}>
            <div>
              <h2 style={{ fontFamily: F, fontSize: "1.1rem", fontWeight: 800, color: "var(--adm-text)", margin: 0 }}>{group.title}</h2>
              {group.subtitle && <p style={{ fontFamily: F, fontSize: "0.78rem", color: "var(--adm-text3)", margin: "4px 0 0" }}>{group.subtitle}</p>}
            </div>
            <button style={btnNew} onClick={() => addPlan("plans", { categoryId: group.id === defaultCatId ? undefined : group.id })}>+ Nuevo plan</button>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 16 }}>
            {group.plans.map(({ plan, idx }) => renderPlanCard(plan, idx, "plans"))}
          </div>
        </div>
      ))}
      {/* If no groups or need to add first plan */}
      {planGroups.length === 0 && (
        <div style={{ textAlign: "center", padding: "40px 0" }}>
          <p style={{ fontFamily: F, fontSize: "0.85rem", color: "var(--adm-text3)", marginBottom: 12 }}>No hay planes configurados</p>
          <button style={btnNew} onClick={() => addPlan("plans")}>+ Nuevo plan</button>
        </div>
      )}
    </div>
  );

  const renderModulosTab = () => (
    <div>
      <div style={sectionHead}>
        <div>
          <h2 style={{ fontFamily: F, fontSize: "1.1rem", fontWeight: 800, color: "var(--adm-text)", margin: 0 }}>Módulos y extras</h2>
          <p style={{ fontFamily: F, fontSize: "0.78rem", color: "var(--adm-text3)", margin: "4px 0 0" }}>Módulos que se contratan aparte o se suman a un plan.</p>
        </div>
        <button style={btnNew} onClick={() => addPlan("addons")}>+ Nuevo módulo</button>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", gap: 12 }}>
        {cfg.addons.map((p, i) => renderModuleCard(p, i))}
      </div>
      {cfg.addons.length === 0 && (
        <p style={{ fontFamily: F, fontSize: "0.85rem", color: "var(--adm-text3)", textAlign: "center", padding: "40px 0" }}>No hay módulos configurados</p>
      )}
    </div>
  );

  // Descuento multisucursal: se gana pagando varias sucursales juntas desde Mi suscripción › Todas.
  const tramos = cfg.multisucursal ?? TRAMOS_MULTI.map(([desde, , pct]) => ({ desde, pct }));
  const setTramos = (fn: (t: { desde: number; pct: number }[]) => void) => mutate(c => { const t = (c.multisucursal ?? tramos).map(x => ({ ...x })); fn(t); c.multisucursal = t; });
  const rango = (i: number) => { const d = tramos[i].desde, sig = tramos[i + 1]?.desde; return sig == null ? `${d} o más sucursales` : sig - 1 === d ? `${d} sucursales` : `${d} a ${sig - 1} sucursales`; };
  const renderMultiTab = () => (
    <div>
      <div style={sectionHead}>
        <div>
          <h2 style={{ fontFamily: F, fontSize: "1.1rem", fontWeight: 800, color: "var(--adm-text)", margin: 0 }}>Descuento multisucursal</h2>
          <p style={{ fontFamily: F, fontSize: "0.78rem", color: "var(--adm-text3)", margin: "4px 0 0" }}>Se aplica a todo lo del local cuando el dueño paga varias sucursales juntas. No aplica a locales con precio especial.</p>
        </div>
        <button style={btnNew} onClick={() => setTramos(t => { const u = t[t.length - 1]; t.push({ desde: (u?.desde ?? 1) + 1, pct: Math.min(90, (u?.pct ?? 0) + 5) }); })}>+ Nuevo tramo</button>
      </div>
      <div style={{ background: "var(--adm-card)", border: "1px solid var(--adm-card-border)", borderRadius: 14, overflow: "hidden", boxShadow: "var(--adm-card-shadow)", maxWidth: 560 }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontFamily: F }}>
          <thead>
            <tr style={{ fontSize: "0.68rem", fontWeight: 700, color: "var(--adm-text3)", textTransform: "uppercase", letterSpacing: "0.5px", background: "var(--adm-select-bg)" }}>
              <th style={{ textAlign: "left", padding: "10px 14px" }}>Desde</th>
              <th style={{ textAlign: "left", padding: "10px 14px" }}>Aplica a</th>
              <th style={{ textAlign: "left", padding: "10px 14px" }}>Descuento</th>
              <th style={{ width: 60 }}></th>
            </tr>
          </thead>
          <tbody>
            {tramos.map((t, i) => (
              <tr key={i} style={{ borderTop: i > 0 ? "1px solid var(--adm-card-border)" : undefined }}>
                <td style={{ padding: "10px 14px" }}>
                  <input style={{ ...inp, padding: "5px 8px", width: 70, fontWeight: 700 }} type="number" min={2} value={t.desde}
                    onChange={e => setTramos(x => { x[i].desde = Math.max(2, Math.round(Number(e.target.value) || 2)); })}
                    onBlur={() => setTramos(x => { x.sort((a, b) => a.desde - b.desde); })} />
                </td>
                <td style={{ padding: "10px 14px", fontSize: "0.82rem", color: "var(--adm-text2)" }}>{rango(i)}</td>
                <td style={{ padding: "10px 14px" }}>
                  <input style={{ ...inp, padding: "5px 8px", width: 70, fontWeight: 700 }} type="number" min={0} max={90} value={t.pct}
                    onChange={e => setTramos(x => { x[i].pct = Math.min(90, Math.max(0, Math.round(Number(e.target.value) || 0))); })} /> <span style={{ fontSize: "0.82rem", color: "var(--adm-text3)" }}>%</span>
                </td>
                <td style={{ padding: "10px 14px", textAlign: "right" }}>
                  <button onClick={() => setTramos(x => { x.splice(i, 1); })} style={{ border: "none", background: "none", cursor: "pointer", color: "var(--adm-text3)", fontSize: "0.8rem" }}>Quitar</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {tramos.length === 0 && <p style={{ fontFamily: F, fontSize: "0.85rem", color: "var(--adm-text3)", padding: "16px 0" }}>Sin tramos: no hay descuento por pagar varias sucursales.</p>}
      <div style={{ marginTop: 16, maxWidth: 560, background: "var(--adm-card)", border: "1px solid var(--adm-card-border)", borderRadius: 14, padding: "14px 16px", boxShadow: "var(--adm-card-shadow)", fontFamily: F }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <b style={{ fontSize: "0.88rem", color: "var(--adm-text)" }}>Mínimo por sucursal para contar</b>
          <span style={{ marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 6, fontSize: "0.82rem", color: "var(--adm-text3)" }}>$
            <input style={{ ...inp, padding: "5px 8px", width: 100, fontWeight: 700 }} type="number" min={0} step={100} value={cfg.multisucursalMinimo ?? 19900}
              onChange={e => mutate(c => { c.multisucursalMinimo = Math.max(0, Math.round(Number(e.target.value) || 0)); })} /> neto/mes</span>
        </div>
        <p style={{ fontSize: "0.76rem", color: "var(--adm-text3)", margin: "6px 0 0" }}>Una sucursal suma al descuento solo si está al día y paga al menos este monto al mes. Evita que se creen sucursales vacías para subir de tramo. Las de $0 o exentas no cuentan.</p>
      </div>
    </div>
  );

  const renderExtrasTab = () => (
    <div>
      <div style={sectionHead}>
        <div>
          <h2 style={{ fontFamily: F, fontSize: "1.1rem", fontWeight: 800, color: "var(--adm-text)", margin: 0 }}>Extras</h2>
          <p style={{ fontFamily: F, fontSize: "0.78rem", color: "var(--adm-text3)", margin: "4px 0 0" }}>Cobros variables y servicios adicionales.</p>
        </div>
        <button style={btnNew} onClick={() => addLine("extras")}>+ Nuevo extra</button>
      </div>
      {cfg.extras.length > 0 ? (
        <div style={{ background: "var(--adm-card)", border: "1px solid var(--adm-card-border)", borderRadius: 14, overflow: "hidden", boxShadow: "var(--adm-card-shadow)" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontFamily: F }}>
            <thead>
              <tr style={{ fontSize: "0.68rem", fontWeight: 700, color: "var(--adm-text3)", textTransform: "uppercase", letterSpacing: "0.5px", background: "var(--adm-select-bg)" }}>
                <th style={{ textAlign: "left", padding: "10px 14px" }}>Servicio</th>
                <th style={{ textAlign: "left", padding: "10px 14px" }}>Precio</th>
                <th style={{ textAlign: "left", padding: "10px 14px" }}>Nota</th>
                <th style={{ textAlign: "right", padding: "10px 14px", width: 60 }}></th>
              </tr>
            </thead>
            <tbody>
              {cfg.extras.map((l, i) => {
                const isEditing2 = editingId === l.id;
                return (
                  <tr key={l.id} style={{ borderTop: i > 0 ? "1px solid var(--adm-card-border)" : undefined }}>
                    <td style={{ padding: "12px 14px", fontSize: "0.85rem", color: "var(--adm-text)" }}>
                      {isEditing2 ? <input style={{ ...inp, padding: "5px 8px", fontSize: "0.82rem" }} value={l.label} onChange={e => setLine("extras", i, "label", e.target.value)} /> : l.label}
                    </td>
                    <td style={{ padding: "12px 14px" }}>
                      {isEditing2 ? (
                        <input style={{ ...inp, padding: "5px 8px", fontFamily: F, fontWeight: 700, fontSize: "0.82rem", width: 120 }} type="number" min={0} step={100} value={l.price}
                          onChange={e => setLine("extras", i, "price", Math.max(0, Math.round(Number(e.target.value) || 0)))} />
                      ) : (
                        <span style={{ fontFamily: "monospace", fontWeight: 700, fontSize: "0.82rem", color: GOLD }}>{fmt(l.price)}</span>
                      )}
                    </td>
                    <td style={{ padding: "12px 14px", fontSize: "0.78rem", color: "var(--adm-text3)", maxWidth: 300 }}>
                      {isEditing2 ? <input style={{ ...inp, padding: "5px 8px", fontSize: "0.78rem" }} value={l.note || ""} onChange={e => setLine("extras", i, "note", e.target.value)} placeholder="Nota" /> : (l.note || "—")}
                    </td>
                    <td style={{ padding: "12px 14px", textAlign: "right" }}>
                      {isEditing2 ? (
                        <button onClick={() => setEditingId(null)} style={{ background: "none", border: "none", color: GOLD, cursor: "pointer", fontFamily: F, fontSize: "0.78rem", fontWeight: 700 }}>Listo</button>
                      ) : (
                        <span style={{ display: "flex", gap: 4, justifyContent: "flex-end" }}>
                          <button onClick={() => setEditingId(l.id)} style={{ background: "none", border: "none", color: "var(--adm-text3)", cursor: "pointer", fontSize: "0.82rem" }}>✏️</button>
                          <button onClick={() => removeLine("extras", i)} style={{ background: "none", border: "none", color: "#ef4444", cursor: "pointer", fontSize: "0.82rem" }}>🗑</button>
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p style={{ fontFamily: F, fontSize: "0.85rem", color: "var(--adm-text3)", textAlign: "center", padding: "40px 0" }}>No hay extras configurados</p>
      )}
    </div>
  );

  return (
    <div style={{ maxWidth: 1100, margin: "0 auto", padding: "0 0 80px" }}>
      {/* Header */}
      <div style={{ padding: "20px 0", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <h1 style={{ fontFamily: F, fontSize: "1.35rem", fontWeight: 800, color: "var(--adm-text)", margin: 0 }}>Planes y precios</h1>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <Link href="/admin/planes/presentacion" style={{ ...btnNew, textDecoration: "none" }}>▶ Presentación</Link>
          {hasChanges && (
            <button onClick={save} disabled={saving} style={{ ...goldBtn, opacity: saving ? 0.6 : 1 }}>
              {saving ? "Guardando…" : "Guardar cambios"}
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div style={{ display: "flex", gap: 4, borderBottom: "1px solid var(--adm-card-border)", marginBottom: 28 }}>
        {tabBtn("planes", "Planes")}
        {tabBtn("modulos", "Módulos")}
        {tabBtn("extras", "Extras")}
        {tabBtn("multi", "Multisucursal")}
      </div>

      {/* Content */}
      <div style={{ padding: "0 4px" }}>
        {tab === "planes" && renderPlanesTab()}
        {tab === "modulos" && renderModulosTab()}
        {tab === "extras" && renderExtrasTab()}
        {tab === "multi" && renderMultiTab()}
      </div>

      {/* Floating save bar */}
      {hasChanges && (
        <div style={{
          position: "fixed", bottom: 0, left: 0, right: 0, padding: "12px 24px",
          background: "var(--adm-card)", borderTop: "1px solid var(--adm-card-border)",
          display: "flex", alignItems: "center", justifyContent: "center", gap: 12, zIndex: 50,
        }}>
          <span style={{ fontFamily: F, fontSize: "0.82rem", color: "var(--adm-text2)" }}>Hay cambios sin guardar</span>
          <button onClick={() => { if (saved) setCfg(clone(saved)); setEditingId(null); }}
            style={{ ...btnOutline, flex: "none", padding: "8px 16px" }}>Descartar</button>
          <button onClick={save} disabled={saving} style={{ ...goldBtn, opacity: saving ? 0.6 : 1 }}>
            {saving ? "Guardando…" : "Guardar"}
          </button>
        </div>
      )}
    </div>
  );
}
