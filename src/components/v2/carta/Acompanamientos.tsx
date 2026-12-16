"use client";
// Acompañamientos (palitos, salsas, extras). Vive en Mi carta › Acompañamientos (dueño, dic 2026): se usan en la
// tienda online y también en el POS al tomar un pedido manual. La ruta antigua /panel/ecommerce/acompanamientos sigue
// funcionando con esta misma pantalla.
import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Plus, Trash2, Save, UtensilsCrossed, Lock, AlertTriangle, Check } from "lucide-react";
import { toast } from "sonner";
import { useSessionContext } from "@/lib/admin/SessionContext";
import { parseAccompConfig, emptyAccompConfig, type AccompConfig } from "@/lib/ecommerce/accompaniments";
import CargaQC from "@/components/v2/CargaQC";

const F = "var(--font-display)";
const FB = "var(--font-body)";
const ACCENT = "#F4A623";

type Dish = { id: string; name: string; category?: string; hidden?: boolean };

export default function AccompanimentsPage({ enCarta = false }: { enCarta?: boolean }) {
  const session = useSessionContext();
  const restaurantId = session?.selectedRestaurantId;
  const [cfg, setCfg] = useState<AccompConfig>(emptyAccompConfig());
  const [dishes, setDishes] = useState<Dish[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!restaurantId) return;
    setLoading(true);
    fetch(`/api/panel/ecommerce/accompaniments?restaurantId=${restaurantId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d) { setCfg(parseAccompConfig(d.config)); setDishes(d.dishes || []); } })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [restaurantId]);

  const patch = (p: Partial<AccompConfig>) => setCfg((c) => ({ ...c, ...p }));

  // Items (por monto)
  const addItem = () => patch({ items: [...cfg.items, { name: "", qtyPer: 1, perAmount: 10000, minOrder: 0 }] });
  const updItem = (i: number, p: Partial<AccompConfig["items"][0]>) => patch({ items: cfg.items.map((x, j) => (j === i ? { ...x, ...p } : x)) });
  const delItem = (i: number) => patch({ items: cfg.items.filter((_, j) => j !== i) });

  // Groups (por producto)
  const addGroup = () => patch({ groups: [...cfg.groups, { id: Math.random().toString(36).slice(2, 9), name: "", options: [] }] });
  const updGroup = (i: number, p: Partial<AccompConfig["groups"][0]>) => patch({ groups: cfg.groups.map((x, j) => (j === i ? { ...x, ...p } : x)) });
  const delGroup = (i: number) => { const g = cfg.groups[i]; patch({ groups: cfg.groups.filter((_, j) => j !== i), rules: cfg.rules.filter((r) => r.groupId !== g.id) }); };
  const toggleOpt = (gi: number, name: string) => { const g = cfg.groups[gi]; updGroup(gi, { options: g.options.includes(name) ? g.options.filter((o) => o !== name) : [...g.options, name] }); };

  // Rules (producto -> grupo). Mosaico: asignar grupo/cantidad por producto.
  const [ruleFilter, setRuleFilter] = useState("");
  const [ruleOnly, setRuleOnly] = useState<"all" | "hidden">("all");

  // Quick-assign: productos visibles sin regla asignada
  const [quickGroup, setQuickGroup] = useState<Record<string, string>>({});
  const [quickQty, setQuickQty] = useState<Record<string, number>>({});
  const [quickSaving, setQuickSaving] = useState<string | null>(null);

  async function quickAssign(productId: string) {
    const groupId = quickGroup[productId];
    if (!groupId || !restaurantId) return;
    const quantity = quickQty[productId] || 1;
    const newCfg = { ...cfg, rules: [...cfg.rules, { productId, groupId, quantity }] };
    setCfg(newCfg);
    setQuickSaving(productId);
    try {
      const res = await fetch("/api/panel/ecommerce/accompaniments", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restaurantId, config: newCfg }),
      });
      const data = await res.json();
      if (!res.ok) { toast.error(data.error || "Error al guardar"); setCfg(cfg); setQuickSaving(null); return; }
      setCfg(parseAccompConfig(data.config));
      toast.success("Acompañamiento asignado y guardado");
    } catch { toast.error("Error de conexión"); setCfg(cfg); }
    setQuickSaving(null);
  }
  const setProductGroup = (productId: string, groupId: string) => setCfg((c) => {
    const rules = c.rules.filter((r) => r.productId !== productId);
    if (groupId) {
      const prev = c.rules.find((r) => r.productId === productId);
      rules.push({ productId, groupId, quantity: prev?.quantity ?? 1 });
    }
    return { ...c, rules };
  });
  const setProductQty = (productId: string, quantity: number) => setCfg((c) => ({ ...c, rules: c.rules.map((r) => r.productId === productId ? { ...r, quantity } : r) }));

  async function save() {
    if (!restaurantId) return;
    setSaving(true);
    try {
      const res = await fetch("/api/panel/ecommerce/accompaniments", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId, config: cfg }) });
      const data = await res.json();
      if (!res.ok) { toast.error(data.error || "Error al guardar"); setSaving(false); return; }
      setCfg(parseAccompConfig(data.config));
      toast.success("Acompañamientos guardados");
    } catch { toast.error("Error de conexión"); }
    setSaving(false);
  }

  const itemNames = cfg.items.map((i) => i.name).filter(Boolean);
  // Ítems por monto cuyo nombre se usa en un grupo "por producto" → se manejan
  // por producto y quedan bloqueados en la sección "Por monto".
  const usedByProduct = new Set<string>(cfg.perProductEnabled ? cfg.groups.flatMap((g) => g.options) : []);
  const itemsWithIdx = cfg.items.map((it, i) => ({ it, i }));
  const montoItems = itemsWithIdx.filter((x) => !x.it.name || !usedByProduct.has(x.it.name));
  const productItems = itemsWithIdx.filter((x) => x.it.name && usedByProduct.has(x.it.name));
  const groupsOf = (name: string) => cfg.groups.filter((g) => g.options.includes(name)).map((g) => g.name || "(sin nombre)").join(", ");

  return (
    <div style={{ maxWidth: 920, margin: "0 auto", padding: "8px 4px 40px" }}>
      {!enCarta && <Link href="/panel/ecommerce/configuracion" style={{ display: "inline-flex", alignItems: "center", gap: 6, fontFamily: FB, fontSize: "0.82rem", color: "var(--adm-text3)", textDecoration: "none", marginBottom: 18 }}>
        <ArrowLeft size={15} /> Configuración
      </Link>}

      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 6 }}>
        <div style={{ width: 42, height: 42, borderRadius: 12, background: `${ACCENT}1a`, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <UtensilsCrossed size={20} color={ACCENT} />
        </div>
        <div>
          <h1 style={{ fontFamily: F, fontSize: "1.3rem", fontWeight: 800, color: "var(--adm-text)", margin: 0 }}>Acompañamientos</h1>
          <p style={{ fontFamily: FB, fontSize: "0.82rem", color: "var(--adm-text2)", margin: "2px 0 0" }}>{enCarta ? "Palitos, salsas y extras que se suman al pedido en la tienda online y en el POS." : "Palitos, salsas y extras que el cliente elige en el checkout."}</p>
        </div>
      </div>

      {loading ? (
        <CargaQC enLinea />
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 16, marginTop: 20 }}>
          {/* ── Alerta: productos sin acompañamiento asignado ── */}
          {(() => {
            if (!cfg.perProductEnabled || !cfg.groups.length) return null;
            const unassigned = dishes.filter((d) => !d.hidden && !cfg.rules.some((r) => r.productId === d.id));
            if (!unassigned.length) return null;
            return (
              <div style={{ background: "rgba(239,68,68,0.06)", border: "1px solid rgba(239,68,68,0.3)", borderRadius: 16, padding: 16 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
                  <AlertTriangle size={16} color="#ef4444" style={{ flexShrink: 0 }} />
                  <span style={{ fontFamily: F, fontSize: "0.88rem", fontWeight: 800, color: "#ef4444" }}>
                    {unassigned.length} producto{unassigned.length !== 1 ? "s" : ""} sin acompañamiento asignado
                  </span>
                </div>
                <p style={{ fontFamily: FB, fontSize: "0.76rem", color: "var(--adm-text2)", margin: "0 0 12px", lineHeight: 1.4 }}>
                  Estos productos están visibles en la tienda pero no tienen acompañamiento configurado. El cliente puede quedar bloqueado al pedir.
                </p>
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {unassigned.map((d) => {
                    const gid = quickGroup[d.id] ?? "";
                    const qty = quickQty[d.id] ?? 1;
                    const saving = quickSaving === d.id;
                    return (
                      <div key={d.id} style={{ background: "var(--adm-card)", border: "1px solid var(--adm-card-border)", borderRadius: 10, padding: "10px 12px", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                        <span style={{ flex: "1 1 140px", fontFamily: FB, fontSize: "0.84rem", fontWeight: 700, color: "var(--adm-text)", minWidth: 100, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{d.name}</span>
                        {d.category && (
                          <span style={{ fontFamily: FB, fontSize: "0.68rem", color: "var(--adm-text3)", background: "var(--adm-hover)", border: "1px solid var(--adm-card-border)", borderRadius: 999, padding: "2px 8px", flexShrink: 0 }}>{d.category}</span>
                        )}
                        <select
                          value={gid}
                          onChange={(e) => setQuickGroup((p) => ({ ...p, [d.id]: e.target.value }))}
                          style={{ ...inp, marginTop: 0, flex: "1 1 130px", minWidth: 110, padding: "7px 8px", fontSize: "0.78rem" }}
                        >
                          <option value="">— Seleccionar grupo —</option>
                          {cfg.groups.map((g) => <option key={g.id} value={g.id}>{g.name || "(sin nombre)"}</option>)}
                        </select>
                        <input
                          value={qty}
                          onChange={(e) => setQuickQty((p) => ({ ...p, [d.id]: Math.max(1, Number(e.target.value.replace(/\D/g, "")) || 1) }))}
                          inputMode="numeric"
                          title="Cantidad"
                          style={{ ...inp, marginTop: 0, width: 52, flex: "0 0 52px", padding: "7px 6px", textAlign: "center", fontSize: "0.82rem" }}
                        />
                        <button
                          onClick={() => quickAssign(d.id)}
                          disabled={!gid || saving}
                          style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "8px 14px", background: gid ? ACCENT : "var(--adm-hover)", border: `1px solid ${gid ? ACCENT : "var(--adm-card-border)"}`, borderRadius: 8, color: gid ? "#1a1a1a" : "var(--adm-text3)", fontFamily: F, fontSize: "0.78rem", fontWeight: 800, cursor: gid && !saving ? "pointer" : "not-allowed", flexShrink: 0, opacity: saving ? 0.6 : 1 }}
                        >
                          <Check size={13} /> {saving ? "Guardando…" : "Asignar"}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}

          {/* ── Por monto ── */}
          <section style={card}>
            <div style={rowBetween}>
              <div>
                <h2 style={h2}>Por monto del pedido</h2>
                <p style={sub}>La cantidad máxima depende del subtotal (ej: 1 palito por cada $10.000).</p>
              </div>
              <Toggle on={cfg.perAmountEnabled} onClick={() => patch({ perAmountEnabled: !cfg.perAmountEnabled })} />
            </div>

            {cfg.perAmountEnabled && (
              <div style={{ marginTop: 14, display: "flex", flexDirection: "column", gap: 10 }}>
                {montoItems.map(({ it, i }) => (
                  <div key={i} style={{ background: "var(--adm-hover)", border: "1px solid var(--adm-card-border)", borderRadius: 12, padding: 12 }}>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-end" }}>
                      <div style={{ flex: "1 1 160px", minWidth: 130 }}>
                        <label style={lbl}>Nombre</label>
                        <input value={it.name} onChange={(e) => updItem(i, { name: e.target.value })} placeholder="Ej: Palitos" style={inp} />
                      </div>
                      <div style={{ flex: "0 1 90px", minWidth: 80 }}>
                        <label style={lbl}>Cantidad</label>
                        <input value={it.qtyPer || ""} onChange={(e) => updItem(i, { qtyPer: Number(e.target.value.replace(/\D/g, "")) || 1 })} inputMode="numeric" placeholder="1" style={inp} />
                      </div>
                      <div style={{ flex: "0 1 110px", minWidth: 90 }}>
                        <label style={lbl}>Por cada $</label>
                        <input value={it.perAmount || ""} onChange={(e) => updItem(i, { perAmount: Number(e.target.value.replace(/\D/g, "")) || 0 })} inputMode="numeric" placeholder="10000" style={inp} />
                      </div>
                      <div style={{ flex: "0 1 110px", minWidth: 90 }}>
                        <label style={lbl}>Mínimo $ (opc)</label>
                        <input value={it.minOrder || ""} onChange={(e) => updItem(i, { minOrder: Number(e.target.value.replace(/\D/g, "")) || 0 })} inputMode="numeric" placeholder="0" style={inp} />
                      </div>
                      <button onClick={() => delItem(i)} style={delBtn} title="Quitar"><Trash2 size={15} /></button>
                    </div>
                  </div>
                ))}
                {cfg.items.length === 0 && <p style={empty}>No hay acompañamientos. Agrega el primero.</p>}
                <button onClick={addItem} style={addBtn}><Plus size={15} /> Agregar acompañamiento</button>
                <p style={hint}><strong>Mínimo $</strong>: si el pedido no lo alcanza, el acompañamiento no aparece. 0 = siempre aparece.</p>

                {/* Manejados por producto específico — bloqueados */}
                {productItems.length > 0 && (
                  <div style={{ marginTop: 8, paddingTop: 14, borderTop: "1px solid var(--adm-card-border)" }}>
                    <p style={{ ...lbl, display: "inline-flex", alignItems: "center", gap: 6, marginBottom: 8 }}><Lock size={12} /> Manejados por producto específico</p>
                    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                      {productItems.map(({ it, i }) => (
                        <div key={i} style={{ background: "var(--adm-hover)", border: "1px dashed var(--adm-card-border)", borderRadius: 12, padding: "11px 12px", display: "flex", alignItems: "center", gap: 10, opacity: 0.9 }}>
                          <Lock size={14} color="var(--adm-text3)" style={{ flexShrink: 0 }} />
                          <span style={{ flex: 1, minWidth: 0, fontFamily: FB, fontSize: "0.86rem", fontWeight: 600, color: "var(--adm-text)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{it.name || "(sin nombre)"}</span>
                          <span style={{ fontFamily: FB, fontSize: "0.72rem", color: "var(--adm-text3)", flexShrink: 0 }}>Grupo: {groupsOf(it.name)}</span>
                        </div>
                      ))}
                    </div>
                    <p style={hint}>Estos se controlan en “Por producto específico” (según el producto del pedido). No se edita su cantidad por monto acá.</p>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* ── Por producto ── */}
          <section style={card}>
            <div style={rowBetween}>
              <div>
                <h2 style={h2}>Por producto específico</h2>
                <p style={sub}>Cada producto otorga un &quot;pool&quot; a un grupo de opciones (ej: cada roll da 2 salsas).</p>
              </div>
              <Toggle on={cfg.perProductEnabled} onClick={() => patch({ perProductEnabled: !cfg.perProductEnabled })} />
            </div>

            {cfg.perProductEnabled && (
              <div style={{ marginTop: 14, display: "flex", flexDirection: "column", gap: 16 }}>
                {/* Grupos */}
                <div>
                  <p style={{ ...lbl, marginBottom: 8 }}>Grupos de opciones</p>
                  <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    {cfg.groups.map((g, gi) => (
                      <div key={g.id} style={{ background: "var(--adm-hover)", border: "1px solid var(--adm-card-border)", borderRadius: 12, padding: 12 }}>
                        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                          <input value={g.name} onChange={(e) => updGroup(gi, { name: e.target.value })} placeholder="Nombre del grupo (ej: Salsas)" style={{ ...inp, marginTop: 0 }} />
                          <button onClick={() => delGroup(gi)} style={delBtn} title="Quitar grupo"><Trash2 size={15} /></button>
                        </div>
                        <p style={{ ...hint, margin: "8px 0 6px" }}>Opciones del grupo (desde los acompañamientos por monto):</p>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                          {itemNames.length === 0 && <span style={{ ...empty, padding: 0 }}>Primero agrega acompañamientos por monto.</span>}
                          {itemNames.map((name) => {
                            const on = g.options.includes(name);
                            return (
                              <button key={name} onClick={() => toggleOpt(gi, name)} style={{ padding: "5px 11px", borderRadius: 999, fontFamily: FB, fontSize: "0.76rem", fontWeight: 600, cursor: "pointer", border: `1px solid ${on ? ACCENT : "var(--adm-card-border)"}`, background: on ? `${ACCENT}22` : "transparent", color: on ? ACCENT : "var(--adm-text2)" }}>{name}</button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                    {cfg.groups.length === 0 && <p style={empty}>No hay grupos.</p>}
                    <button onClick={addGroup} style={addBtn}><Plus size={15} /> Agregar grupo</button>
                  </div>
                </div>

                {/* Mosaico: todos los productos visibles; asigna grupo y cantidad a cada uno */}
                <div>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 8, flexWrap: "wrap" }}>
                    <p style={{ ...lbl, marginBottom: 0 }}>Asigna acompañamientos por producto</p>
                    <span style={{ fontFamily: FB, fontSize: "0.72rem", color: "var(--adm-text3)" }}>{cfg.rules.length} con acompañamiento</span>
                  </div>

                  {!cfg.groups.length ? (
                    <p style={hint}>Crea al menos un grupo arriba para poder asignar acompañamientos a los productos.</p>
                  ) : dishes.length === 0 ? (
                    <p style={empty}>No hay productos.</p>
                  ) : (
                    <>
                      <input value={ruleFilter} onChange={(e) => setRuleFilter(e.target.value)} placeholder="Filtrar productos…" style={{ ...inp, marginTop: 0, marginBottom: 10 }} />
                      <div style={{ display: "flex", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
                        <AccompChip label="Todos" active={ruleOnly === "all"} onClick={() => setRuleOnly("all")} />
                        {(() => { const n = dishes.filter((d) => d.hidden).length; return <AccompChip label={`Ocultos${n ? ` (${n})` : ""}`} active={ruleOnly === "hidden"} onClick={() => setRuleOnly(ruleOnly === "hidden" ? "all" : "hidden")} hidden />; })()}
                      </div>
                      {(() => {
                        const q = ruleFilter.trim().toLowerCase();
                        let list = q ? dishes.filter((d) => d.name.toLowerCase().includes(q) || (d.category || "").toLowerCase().includes(q)) : dishes;
                        if (ruleOnly === "hidden") list = list.filter((d) => d.hidden);
                        // Agrupar por categoría preservando el orden.
                        const cats: { category: string; items: Dish[] }[] = [];
                        for (const d of list) {
                          const cat = d.category || "Sin categoría";
                          const last = cats[cats.length - 1];
                          if (last && last.category === cat) last.items.push(d);
                          else cats.push({ category: cat, items: [d] });
                        }
                        if (!list.length) return <p style={empty}>{ruleOnly === "hidden" ? "No hay productos ocultos." : "Sin resultados."}</p>;
                        return (
                          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                            {cats.map((c) => (
                              <div key={c.category}>
                                <p style={{ fontFamily: F, fontSize: "0.66rem", fontWeight: 800, color: "var(--adm-text3)", textTransform: "uppercase", letterSpacing: 0.4, margin: "0 0 8px" }}>{c.category}</p>
                                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", gap: 8 }}>
                                  {c.items.map((d) => {
                                    const rule = cfg.rules.find((r) => r.productId === d.id);
                                    const on = !!rule;
                                    return (
                                      <div key={d.id} style={{ background: on ? `${ACCENT}12` : "var(--adm-hover)", border: `1px solid ${on ? ACCENT : "var(--adm-card-border)"}`, borderRadius: 12, padding: "10px 11px", display: "flex", flexDirection: "column", gap: 8 }}>
                                        <div style={{ display: "flex", alignItems: "flex-start", gap: 6 }}>
                                          <span style={{ flex: 1, minWidth: 0, fontFamily: FB, fontSize: "0.82rem", fontWeight: 700, color: "var(--adm-text)", lineHeight: 1.25, overflow: "hidden", textOverflow: "ellipsis", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" }}>{d.name}</span>
                                          {d.hidden && <span title="No está visible para el cliente (categoría o producto inactivo/oculto)" style={{ flexShrink: 0, fontFamily: F, fontSize: "0.58rem", fontWeight: 800, letterSpacing: 0.3, textTransform: "uppercase", color: "#b45309", background: "rgba(245,158,11,0.16)", border: "1px solid rgba(245,158,11,0.35)", padding: "1px 6px", borderRadius: 999 }}>Oculto</span>}
                                        </div>
                                        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                                          <select value={rule?.groupId ?? ""} onChange={(e) => setProductGroup(d.id, e.target.value)} style={{ ...inp, marginTop: 0, flex: 1, minWidth: 0, padding: "7px 8px", fontSize: "0.78rem" }}>
                                            <option value="">— No incluir —</option>
                                            {cfg.groups.map((g) => <option key={g.id} value={g.id}>{g.name || "(sin nombre)"}</option>)}
                                          </select>
                                          {on && (
                                            <input value={rule!.quantity || ""} onChange={(e) => setProductQty(d.id, Number(e.target.value.replace(/\D/g, "")) || 1)} inputMode="numeric" title="Cantidad" style={{ ...inp, marginTop: 0, width: 48, flex: "0 0 48px", padding: "7px 6px", textAlign: "center", fontSize: "0.82rem" }} />
                                          )}
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            ))}
                          </div>
                        );
                      })()}
                    </>
                  )}
                </div>
              </div>
            )}
          </section>

          <button onClick={save} disabled={saving} style={{ alignSelf: "flex-start", display: "inline-flex", alignItems: "center", gap: 6, padding: "11px 20px", background: ACCENT, border: "none", borderRadius: 10, color: "#1a1a1a", fontFamily: F, fontSize: "0.85rem", fontWeight: 800, cursor: saving ? "wait" : "pointer", opacity: saving ? 0.6 : 1 }}>
            <Save size={16} /> {saving ? "Guardando…" : "Guardar acompañamientos"}
          </button>
        </div>
      )}
    </div>
  );
}

const card: React.CSSProperties = { background: "var(--adm-card)", border: "1px solid var(--adm-card-border)", borderRadius: 16, padding: 18 };
const rowBetween: React.CSSProperties = { display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12 };
const h2: React.CSSProperties = { fontFamily: F, fontSize: "0.95rem", fontWeight: 800, color: "var(--adm-text)", margin: 0 };
const sub: React.CSSProperties = { fontFamily: FB, fontSize: "0.76rem", color: "var(--adm-text3)", margin: "2px 0 0", lineHeight: 1.4, maxWidth: 440 };
const lbl: React.CSSProperties = { fontFamily: FB, fontSize: "0.66rem", fontWeight: 700, color: "var(--adm-text3)", textTransform: "uppercase", letterSpacing: 0.4, display: "block" };
const inp: React.CSSProperties = { width: "100%", marginTop: 4, padding: "8px 10px", background: "var(--adm-input, var(--adm-card))", border: "1px solid var(--adm-input-border, var(--adm-card-border))", borderRadius: 8, color: "var(--adm-text)", fontFamily: FB, fontSize: "0.84rem", outline: "none" };
const hint: React.CSSProperties = { fontFamily: FB, fontSize: "0.72rem", color: "var(--adm-text3)", margin: "4px 2px 0", lineHeight: 1.4 };
const empty: React.CSSProperties = { fontFamily: FB, fontSize: "0.78rem", color: "var(--adm-text3)", padding: "8px 2px", margin: 0 };
const addBtn: React.CSSProperties = { display: "inline-flex", alignItems: "center", gap: 6, padding: "9px 14px", background: "var(--adm-hover)", border: "1px solid var(--adm-card-border)", borderRadius: 10, color: "var(--adm-text)", fontFamily: F, fontSize: "0.8rem", fontWeight: 700, cursor: "pointer", alignSelf: "flex-start" };
const delBtn: React.CSSProperties = { display: "inline-flex", alignItems: "center", justifyContent: "center", width: 34, height: 34, background: "transparent", border: "1px solid rgba(239,68,68,0.3)", borderRadius: 8, color: "#ef4444", cursor: "pointer", flexShrink: 0 };

function AccompChip({ label, active, onClick, hidden }: { label: string; active: boolean; onClick: () => void; hidden?: boolean }) {
  const accent = hidden ? "#b45309" : ACCENT;
  const bg = active ? (hidden ? "rgba(245,158,11,0.16)" : `${ACCENT}22`) : "var(--adm-hover)";
  return (
    <button onClick={onClick} style={{ padding: "6px 12px", borderRadius: 999, cursor: "pointer", fontFamily: F, fontSize: "0.76rem", fontWeight: 700, border: `1px solid ${active ? accent : "var(--adm-card-border)"}`, background: bg, color: active ? accent : "var(--adm-text2)" }}>{label}</button>
  );
}

function Toggle({ on, onClick }: { on: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} style={{ width: 46, height: 26, borderRadius: 13, border: "none", cursor: "pointer", position: "relative", background: on ? "#22c55e" : "var(--adm-toggle-off, #ccc)", transition: "background .2s", flexShrink: 0 }}>
      <span style={{ position: "absolute", top: 3, left: on ? 23 : 3, width: 20, height: 20, borderRadius: "50%", background: "#fff", transition: "left .2s", boxShadow: "0 1px 3px rgba(0,0,0,.3)" }} />
    </button>
  );
}
