"use client";
import { useState, useEffect, useCallback } from "react";
import { Settings, Moon, Sun, Bell, Layout, List, BookOpen, Rocket, LayoutGrid, Lock } from "lucide-react";
import { useAdminSession } from "@/lib/admin/useAdminSession";
import { usePanelSession } from "@/lib/admin/usePanelSession";
import { toast } from "sonner";
import SkeletonLoading from "@/components/admin/SkeletonLoading";
import { usePanelLang } from "@/lib/i18n/panel";
import { ColoresMarca } from "@/components/v2/ColoresMarca";

const F = "var(--font-display)";
const FB = "var(--font-body)";
const GOLD = "#F4A623";

const inputStyle: React.CSSProperties = {
  width: "100%", padding: "10px 14px", background: "var(--adm-input)", border: "1px solid var(--adm-input-border)",
  borderRadius: 8, fontFamily: "var(--font-body)", fontSize: "0.85rem", color: "var(--adm-text)",
  outline: "none", boxSizing: "border-box",
};

interface SettingsData {
  id: string;
  cartaColorMode: string;
  cartaAccentColor: string | null;
  waiterPanelActive: boolean;
  allPhotosReferential: boolean;
  birthdayPerk: string | null;
  defaultView: string | null;
  showCategoryLobby: boolean;
  filterBarEnabled: boolean;
}


const VIEW_OPTIONS_KEYS = [
  { value: "premium", labelKey: "view_gallery", icon: LayoutGrid },
  { value: "lista", labelKey: "view_list", icon: List },
  { value: "impact", labelKey: "view_impact", icon: Rocket },
];

function Toggle({ active, onToggle }: { active: boolean; onToggle: () => void }) {
  return (
    <button
      onClick={onToggle}
      style={{
        width: 44, height: 24, borderRadius: 12, border: "none", cursor: "pointer", position: "relative",
        background: active ? GOLD : "var(--adm-toggle-off)",
        boxShadow: active ? "0 0 8px rgba(244,166,35,0.3)" : "none",
        transition: "all 0.2s", flexShrink: 0,
      }}
    >
      <div style={{
        width: 18, height: 18, borderRadius: "50%", background: "white", position: "absolute", top: 3,
        left: active ? 23 : 3, transition: "left 0.2s",
        boxShadow: "0 1px 2px rgba(0,0,0,0.2)", pointerEvents: "none",
      }} />
    </button>
  );
}

export default function AjustesPage() {
  const { selectedRestaurantId, restaurants } = useAdminSession();
  const currentRestaurant = restaurants.find(r => r.id === selectedRestaurantId);
  const { activePlan } = usePanelSession();
  const { lang, t } = usePanelLang();
  const [data, setData] = useState<SettingsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [birthdayPerk, setBirthdayPerk] = useState("");
  const [titleMenu, setTitleMenu] = useState("");
  const [titleRecomendados, setTitleRecomendados] = useState("");
  const [titleCraving, setTitleCraving] = useState("");
  const [titlesSaving, setTitlesSaving] = useState(false);
  const VIEW_OPTIONS = VIEW_OPTIONS_KEYS.map(o => ({ ...o, label: t(o.labelKey) }));

  const rid = selectedRestaurantId;

  const fetchData = useCallback(async () => {
    if (!rid) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/locales/${rid}`);
      if (!res.ok) { setLoading(false); return; }
      const d = await res.json();
      console.log("AJUSTES fetch:", JSON.stringify({ cartaColorMode: d.cartaColorMode, waiterPanelActive: d.waiterPanelActive, allPhotosReferential: d.allPhotosReferential, defaultView: d.defaultView }));
      setData(d);
      setBirthdayPerk(d.birthdayPerk || "");
      setTitleMenu(d.sectionTitleMenu || "");
      setTitleRecomendados(d.sectionTitleRecomendados || "");
      setTitleCraving(d.sectionTitleCraving || "");
    } catch {}
    setLoading(false);
  }, [rid]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const trackSetting = (action: string, details: Record<string, any>) => {
    if (!rid) return;
    fetch("/api/panel/activity", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ restaurantId: rid, action, details }),
    }).catch(() => {});
  };

  const save = async (fields: Record<string, any>) => {
    if (!rid) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/locales/${rid}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(fields),
      });
      if (res.ok) {
        const updated = await res.json();
        setData((prev: any) => ({ ...prev, ...updated }));
        trackSetting("settings_change", fields);
        toast.success(t("saved"));
      } else {
        const err = await res.json();
        toast.error(err.error || t("save_error"));
      }
    } catch { toast.error(t("save_error")); }
    setSaving(false);
  };

  const hasDesign = activePlan === "SILVER" || activePlan === "GOLD" || activePlan === "PREMIUM";
  // Ya no hay planes Pro/Premium a la venta (dueño, dic 2026): los diseños y la campanita vienen con la Carta inteligente.
  // «Activar» lleva a Mi suscripción con el modal de activar la Carta inteligente abierto (?agregar=mod:…).
  const showPlanModal = () => { window.location.href = "/panel/suscripcion?agregar=mod:carta-inteligente"; };
  const lockCarta = (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", background: "#FFF8E6", border: "1px solid #F5D9A8", borderRadius: 12, padding: "9px 10px 9px 12px", margin: "0 0 12px" }}>
      <span style={{ fontFamily: FB, fontSize: "0.78rem", color: "#8A5A00", fontWeight: 600, display: "flex", alignItems: "center", gap: 6 }}><Lock size={13} /> Viene con la Carta inteligente</span>
      <button onClick={showPlanModal} style={{ fontFamily: F, fontSize: "0.78rem", fontWeight: 700, color: "#fff", background: "#FEAC01", border: "none", borderRadius: 9, padding: "7px 14px", cursor: "pointer", whiteSpace: "nowrap" }}>Activar</button>
    </div>
  );

  if (loading) return <SkeletonLoading type="form" />;
  if (!data || !rid) return <div style={{ padding: 40, textAlign: "center" }}><p style={{ color: "var(--adm-text2)", fontFamily: F }}>{t("select_restaurant")}</p></div>;

  return (
    <div style={{ maxWidth: 640 }}>
      <h1 style={{ fontFamily: F, fontSize: "1.2rem", fontWeight: 700, color: "var(--adm-text)", margin: "0 0 20px", display: "flex", alignItems: "center", gap: 8 }}><Settings size={20} color="var(--adm-text3)" /> {t("settings_title")}</h1>


      {/* Diseño de la carta (dic 2026): antes en Configuración › Mi restaurante. La página de links tiene el suyo. */}
      <div style={{ background: "var(--adm-card)", border: "1px solid var(--adm-card-border)", borderRadius: 16, padding: "20px", marginBottom: 16, boxShadow: "var(--adm-card-shadow, none)" }}>
        <h3 style={{ fontFamily: F, fontSize: "0.9rem", fontWeight: 700, color: "var(--adm-text)", margin: "0 0 4px", display: "flex", alignItems: "center", gap: 7 }}><Sun size={16} color="var(--adm-text3)" /> Diseño de la carta</h3>
        <p style={{ fontFamily: FB, fontSize: "0.75rem", color: "var(--adm-text3)", margin: "0 0 14px" }}>El color y el modo de tu carta QR. También se usan en tu tarjeta de loyalty. El de tu página de links se cambia en <a href="/panel/pagina-links" style={{ color: "#B45309", fontWeight: 600 }}>Página de links</a>.</p>
        <ColoresMarca color={data.cartaAccentColor} modo={data.cartaColorMode === "DARK" ? "DARK" : "LIGHT"} labelColor="Color de tu carta" labelModo="Modo de la carta"
          onColor={(c) => save({ cartaAccentColor: c })} onModo={(m) => save({ cartaColorMode: m })} />
      </div>

      {/* Vista por defecto — FIRST */}
      <div style={{ background: "var(--adm-card)", border: "1px solid var(--adm-card-border)", borderRadius: 16, padding: "20px", marginBottom: 16, boxShadow: "var(--adm-card-shadow, none)" }}>
        <h3 style={{ fontFamily: F, fontSize: "0.9rem", fontWeight: 700, color: "var(--adm-text)", margin: "0 0 4px", display: "flex", alignItems: "center", gap: 7 }}><Layout size={16} color="var(--adm-text3)" /> {t("default_view")}</h3>
        <p style={{ fontFamily: FB, fontSize: "0.75rem", color: "var(--adm-text3)", margin: "0 0 14px" }}>{t("default_view_desc")}</p>
        {!hasDesign && lockCarta}
        <div style={{ display: "flex", gap: 8, position: "relative" }}>
          {VIEW_OPTIONS.map(opt => {
            const active = (data.defaultView || "lista") === opt.value;
            const locked = !hasDesign && opt.value !== "lista";
            const Icon = opt.icon;
            return (
              <button
                key={opt.value}
                onClick={() => locked ? showPlanModal() : save({ defaultView: opt.value })}
                style={{
                  flex: 1, padding: "10px 8px", borderRadius: 10, border: "none", cursor: locked ? "not-allowed" : "pointer",
                  background: active && !locked ? GOLD : "var(--adm-input)",
                  color: active && !locked ? "white" : locked ? "var(--adm-text3)" : "var(--adm-text)",
                  fontFamily: F, fontSize: "0.82rem", fontWeight: active && !locked ? 700 : 500,
                  display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
                  transition: "all 0.2s", opacity: locked ? 0.5 : 1,
                }}
              >
                <Icon size={14} />
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Índice de categorías */}
      {(() => {
        const catCount = (data as any)?.categories?.length ?? (data as any)?._count?.categories ?? 0;
        const canEnableLobby = catCount >= 3;
        return (
      <div style={{ background: "var(--adm-card)", border: "1px solid var(--adm-card-border)", borderRadius: 16, padding: "20px", marginBottom: 16, boxShadow: "var(--adm-card-shadow, none)" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <div style={{ flex: 1 }}>
            <h3 style={{ fontFamily: F, fontSize: "0.9rem", fontWeight: 700, color: "var(--adm-text)", margin: "0 0 4px", display: "flex", alignItems: "center", gap: 7 }}>🗂️ {t("category_index")}</h3>
            <p style={{ fontFamily: FB, fontSize: "0.75rem", color: "var(--adm-text3)", margin: "0 0 0" }}>
              {!canEnableLobby
                ? t("category_index_need").replace("{count}", String(catCount))
                : data.showCategoryLobby
                ? t("category_index_active")
                : t("category_index_inactive")}
            </p>
          </div>
          <Toggle
            active={data.showCategoryLobby}
            onToggle={() => {
              if (!canEnableLobby && !data.showCategoryLobby) {
                toast.error(t("category_index_need").replace("{count}", String(catCount)));
                return;
              }
              save({ showCategoryLobby: !data.showCategoryLobby });
            }}
          />
        </div>
        {data.showCategoryLobby && currentRestaurant?.slug && (
          <a
            href={`/qr/${currentRestaurant.slug}`}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              display: "inline-flex", alignItems: "center", gap: 6,
              marginTop: 12, padding: "7px 14px", borderRadius: 8,
              background: "rgba(244,166,35,0.08)", border: "1px solid rgba(244,166,35,0.2)",
              color: GOLD, fontFamily: F, fontSize: "0.72rem", fontWeight: 600,
              textDecoration: "none", cursor: "pointer",
            }}
          >
            👁 {t("preview")}
          </a>
        )}
      </div>
        );
      })()}


{(() => {
        const hasWaiter = activePlan === "PREMIUM";
        return (
          <div style={{ background: "var(--adm-card)", border: "1px solid var(--adm-card-border)", borderRadius: 16, padding: "20px", marginBottom: 16, boxShadow: "var(--adm-card-shadow, none)" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <h3 style={{ fontFamily: F, fontSize: "0.9rem", fontWeight: 700, color: "var(--adm-text)", margin: "0 0 4px", display: "flex", alignItems: "center", gap: 7 }}><Bell size={16} color="var(--adm-text3)" /> {t("waiter_bell")}</h3>
                {!hasWaiter
                  ? <p style={{ fontFamily: FB, fontSize: "0.75rem", color: "var(--adm-text3)", margin: "0 0 12px" }}>Tu cliente toca un botón en la carta y el garzón lo sabe al instante.</p>
                  : <p style={{ fontFamily: FB, fontSize: "0.75rem", color: "var(--adm-text3)", margin: 0 }}>
                      {data.waiterPanelActive ? t("waiter_active") : t("waiter_inactive")}
                    </p>
                }
                {!hasWaiter && <div style={{ margin: "0 0 -12px" }}>{lockCarta}</div>}
              </div>
              {hasWaiter && (
                <Toggle
                  active={data.waiterPanelActive}
                  onToggle={() => save({ waiterPanelActive: !data.waiterPanelActive })}
                />
              )}
            </div>
          </div>
        );
      })()}

      {/* Filtros de la carta */}
      <div style={{ background: "var(--adm-card)", border: "1px solid var(--adm-card-border)", borderRadius: 16, padding: "20px", marginBottom: 16, boxShadow: "var(--adm-card-shadow, none)" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <div style={{ flex: 1 }}>
            <h3 style={{ fontFamily: F, fontSize: "0.9rem", fontWeight: 700, color: "var(--adm-text)", margin: "0 0 4px", display: "flex", alignItems: "center", gap: 7 }}>🔥 Filtros de la carta</h3>
            <p style={{ fontFamily: FB, fontSize: "0.75rem", color: "var(--adm-text3)", margin: 0 }}>
              {data.filterBarEnabled !== false
                ? "Visible — tus clientes pueden filtrar por Popular, Veggie, Estrella y Sin Gluten."
                : "Oculto — no se muestran los filtros en la carta."}
            </p>
          </div>
          <Toggle
            active={data.filterBarEnabled !== false}
            onToggle={() => save({ filterBarEnabled: data.filterBarEnabled === false })}
          />
        </div>
      </div>

      {/* Títulos de la carta */}
      <div style={{ background: "var(--adm-card)", border: "1px solid var(--adm-card-border)", borderRadius: 16, padding: "20px", marginBottom: 16, boxShadow: "var(--adm-card-shadow, none)" }}>
        <h3 style={{ fontFamily: F, fontSize: "0.9rem", fontWeight: 700, color: "var(--adm-text)", margin: "0 0 4px", display: "flex", alignItems: "center", gap: 7 }}><BookOpen size={16} color="var(--adm-text3)" /> Títulos de la carta</h3>
        <p style={{ fontFamily: FB, fontSize: "0.75rem", color: "var(--adm-text3)", margin: "0 0 14px" }}>
          Personaliza los títulos de sección en la carta QR. Déjalos en blanco para usar los valores por defecto.
        </p>
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div>
            <label style={{ display: "block", fontFamily: FB, fontSize: "0.72rem", fontWeight: 700, color: "var(--adm-text2)", marginBottom: 4, textTransform: "uppercase", letterSpacing: "0.04em" }}>
              Sección menú <span style={{ color: "var(--adm-text3)", fontWeight: 400, textTransform: "none" }}>(por defecto: "MENÚ")</span>
            </label>
            <input value={titleMenu} onChange={e => setTitleMenu(e.target.value)} placeholder="MENÚ" style={inputStyle} />
          </div>
          <div>
            <label style={{ display: "block", fontFamily: FB, fontSize: "0.72rem", fontWeight: 700, color: "var(--adm-text2)", marginBottom: 4, textTransform: "uppercase", letterSpacing: "0.04em" }}>
              Sección recomendados <span style={{ color: "var(--adm-text3)", fontWeight: 400, textTransform: "none" }}>(por defecto: "Recomendados")</span>
            </label>
            <input value={titleRecomendados} onChange={e => setTitleRecomendados(e.target.value)} placeholder="Recomendados" style={inputStyle} />
          </div>
          <div>
            <label style={{ display: "block", fontFamily: FB, fontSize: "0.72rem", fontWeight: 700, color: "var(--adm-text2)", marginBottom: 4, textTransform: "uppercase", letterSpacing: "0.04em" }}>
              Sección "¿Qué se te antoja?" <span style={{ color: "var(--adm-text3)", fontWeight: 400, textTransform: "none" }}>(por defecto: "¿Qué se te antoja?")</span>
            </label>
            <input value={titleCraving} onChange={e => setTitleCraving(e.target.value)} placeholder="¿Qué se te antoja?" style={inputStyle} />
          </div>
          <button
            onClick={async () => {
              setTitlesSaving(true);
              await save({ sectionTitleMenu: titleMenu.trim() || null, sectionTitleRecomendados: titleRecomendados.trim() || null, sectionTitleCraving: titleCraving.trim() || null });
              setTitlesSaving(false);
            }}
            disabled={titlesSaving}
            style={{ alignSelf: "flex-start", marginTop: 4, padding: "9px 20px", borderRadius: 10, border: "none", background: GOLD, color: "#fff", fontFamily: F, fontSize: "0.85rem", fontWeight: 700, cursor: titlesSaving ? "default" : "pointer", opacity: titlesSaving ? 0.6 : 1, transition: "opacity 0.2s" }}
          >
            {titlesSaving ? "Guardando…" : "Guardar títulos"}
          </button>
        </div>
      </div>

    </div>
  );
}
