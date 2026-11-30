"use client";
import { useState, useEffect, useMemo, useRef } from "react";
import { toast } from "sonner";
import { usePathname, useSearchParams, useRouter } from "next/navigation";
import { useAdminSession } from "@/lib/admin/useAdminSession";
import ModifierTemplatesTab from "@/components/admin/ModifierTemplatesTab";
import CategoriesManager from "@/components/admin/CategoriesManager";
import ToteatMappingPanel from "@/components/admin/ToteatMappingPanel";
import MenuGroupsManager from "@/components/admin/MenuGroupsManager";
import HappyHoursTab from "@/components/admin/HappyHoursTab";
import AdminPromos from "@/components/admin/pages/promocionesPage";
import PlanPageGate from "@/components/admin/PlanPageGate";
import SkeletonLoading from "@/components/admin/SkeletonLoading";
import { norm } from "@/lib/normalize";
import { Star, Eye, EyeOff, MoreVertical, Plus, Search, Globe, RefreshCw, UtensilsCrossed, FileUp, ShoppingCart, Smartphone } from "lucide-react";

// Carrito con línea diagonal cuando el producto está bloqueado de Pedidos online.
function OrderingCartIcon({ blocked, size = 16 }: { blocked: boolean; size?: number }) {
  return (
    <span style={{ position: "relative", display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
      <ShoppingCart size={size} color={blocked ? "#ff6b6b" : "#888"} />
      {blocked && (
        <span style={{ position: "absolute", width: size + 6, height: 2, background: "#ff6b6b", transform: "rotate(45deg)", borderRadius: 2, boxShadow: "0 0 0 1.5px var(--adm-card, #fff)" }} />
      )}
    </span>
  );
}
import ImportMenuModal from "@/components/admin/ImportMenuModal";
import { usePanelSession } from "@/lib/admin/usePanelSession";
import { canAccess } from "@/lib/plans";
import PlanGate from "@/components/admin/PlanGate";
import { usePanelLang } from "@/lib/i18n/panel";

interface Category { id: string; name: string; position: number; isActive: boolean; }
interface Dish {
  id: string; name: string; description: string | null; detailedDescription?: string | null; price: number; discountPrice: number | null; appPrice?: number | null; uberEatsPrice?: number | null;
  photos: string[]; tags: string[]; isHero: boolean; isActive: boolean; hideFromOrdering?: boolean; ecommerceOnly?: boolean; appOnly?: boolean; ingredients: string | null;
  allergens: string | null; dishDiet?: string; isSpicy?: boolean; flavorTags?: string[]; position: number; categoryId: string; daysOfWeek?: number[];
  toteatProductId?: string | null;
  category: { id: string; name: string };
}
interface Restaurant { id: string; name: string; slug: string; }

const F = "var(--font-display)";
const GOLD = "#F4A623";
const TAG_COLORS: Record<string, string> = { RECOMMENDED: "#F4A623", NEW: "#e85530", MOST_ORDERED: "#7fbfdc", PROMOTION: "#e85530" };

/* ── Dish translations editor ── */
// LANG_INFO labels are resolved inside components using usePanelLang
const LANG_FLAGS: Record<string, string> = {
  en: "🇺🇸",
  pt: "🇧🇷",
};

function DishTranslationsEditor({ dishId, restaurantId }: { dishId: string; restaurantId: string }) {
  const { t } = usePanelLang();
  const LANG_INFO: Record<string, { label: string; flag: string }> = {
    en: { label: t("menu_lang_english"), flag: LANG_FLAGS["en"] },
    pt: { label: t("menu_lang_portuguese"), flag: LANG_FLAGS["pt"] },
  };
  const [open, setOpen] = useState(false);
  const [translations, setTranslations] = useState<Record<string, { description: string; isManual: boolean }>>({});
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  const [regenerating, setRegenerating] = useState<string | null>(null);
  const [enabledLangs, setEnabledLangs] = useState<string[]>([]);

  const load = async () => {
    setLoading(true);
    try {
      const [trRes, restRes] = await Promise.all([
        fetch(`/api/admin/dishes/${dishId}/translations`),
        fetch(`/api/admin/locales/${restaurantId}`),
      ]);
      const trData = await trRes.json();
      const restData = await restRes.json();
      const map: Record<string, { description: string; isManual: boolean }> = {};
      const draftMap: Record<string, string> = {};
      if (Array.isArray(trData)) {
        for (const t of trData) {
          map[t.lang] = { description: t.description || "", isManual: t.isManual };
          draftMap[t.lang] = t.description || "";
        }
      }
      setTranslations(map);
      setDrafts(draftMap);
      const langs = restData?.enabledLangs?.filter((l: string) => l !== "es") || ["en", "pt"];
      setEnabledLangs(langs);
    } catch {}
    setLoading(false);
  };

  const handleOpen = () => {
    if (!open) load();
    setOpen(!open);
  };

  const saveTranslation = async (lang: string) => {
    const desc = drafts[lang]?.trim();
    if (!desc) return;
    setSaving(lang);
    try {
      await fetch(`/api/admin/dishes/${dishId}/translations`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lang, description: desc }),
      });
      setTranslations(prev => ({ ...prev, [lang]: { description: desc, isManual: true } }));
    } catch {}
    setSaving(null);
  };

  const regenerate = async (lang: string) => {
    setRegenerating(lang);
    try {
      const res = await fetch(`/api/admin/dishes/${dishId}/translations`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lang, description: translations[lang]?.description || "", regenerate: true }),
      });
      const data = await res.json();
      if (Array.isArray(data)) {
        const map: Record<string, { description: string; isManual: boolean }> = {};
        const draftMap: Record<string, string> = {};
        for (const t of data) {
          map[t.lang] = { description: t.description || "", isManual: t.isManual };
          draftMap[t.lang] = t.description || "";
        }
        setTranslations(map);
        setDrafts(draftMap);
      }
    } catch {}
    setRegenerating(null);
  };

  const langs = enabledLangs.length > 0 ? enabledLangs : ["en", "pt"];

  return (
    <div style={{ marginBottom: 16 }}>
      <button
        onClick={handleOpen}
        style={{
          display: "flex", alignItems: "center", gap: 8, width: "100%",
          padding: "10px 14px", background: open ? "rgba(127,191,220,0.08)" : "var(--adm-input, #F5F4F1)",
          border: open ? "1px solid rgba(127,191,220,0.2)" : "1px solid var(--adm-card-border, #eee)",
          borderRadius: 10, cursor: "pointer", fontFamily: F, fontSize: "0.82rem",
          fontWeight: 600, color: open ? "#7fbfdc" : "var(--adm-text2, #666)",
        }}
      >
        <Globe size={15} />
        {t("menu_translations_title")}
        <span style={{ marginLeft: "auto", fontSize: "0.7rem", color: "var(--adm-text3, #999)" }}>
          {Object.values(translations).filter(t => t.description).length}/{langs.length}
        </span>
        <span style={{ transform: open ? "rotate(180deg)" : "rotate(0)", transition: "transform 0.2s", fontSize: "0.8rem" }}>▾</span>
      </button>

      {open && (
        <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 10 }}>
          {loading ? (
            <p style={{ fontFamily: F, fontSize: "0.78rem", color: "var(--adm-text3, #999)", padding: "10px 0" }}>{t("menu_translations_loading")}</p>
          ) : (
            langs.map(lang => {
              const info = LANG_INFO[lang];
              if (!info) return null;
              const tr = translations[lang];
              const draft = drafts[lang] || "";
              const changed = draft !== (tr?.description || "");
              return (
                <div key={lang} style={{ background: "var(--adm-input, #F5F4F1)", borderRadius: 10, padding: "10px 12px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 6 }}>
                    <span style={{ fontSize: "1rem" }}>{info.flag}</span>
                    <span style={{ fontFamily: F, fontSize: "0.75rem", fontWeight: 600, color: "var(--adm-text, #333)" }}>{info.label}</span>
                    {tr?.isManual && (
                      <span style={{ fontSize: "0.58rem", fontWeight: 600, padding: "1px 6px", borderRadius: 4, background: "rgba(127,191,220,0.15)", color: "#7fbfdc" }}>{t("menu_translation_manual")}</span>
                    )}
                    {tr && !tr.isManual && tr.description && (
                      <span style={{ fontSize: "0.58rem", fontWeight: 600, padding: "1px 6px", borderRadius: 4, background: "rgba(74,222,128,0.1)", color: "#4ade80" }}>{t("menu_translation_auto")}</span>
                    )}
                    {!tr?.description && (
                      <span style={{ fontSize: "0.58rem", fontWeight: 600, padding: "1px 6px", borderRadius: 4, background: "rgba(255,255,255,0.06)", color: "var(--adm-text3, #999)" }}>{t("menu_translation_none")}</span>
                    )}
                  </div>
                  <textarea
                    value={draft}
                    onChange={e => setDrafts(prev => ({ ...prev, [lang]: e.target.value }))}
                    placeholder={`Descripción en ${info.label.toLowerCase()}...`}
                    rows={4}
                    style={{
                      width: "100%", padding: "8px 10px", borderRadius: 8,
                      border: "1px solid var(--adm-card-border, #eee)", background: "var(--adm-card, white)",
                      fontFamily: F, fontSize: "0.78rem", color: "var(--adm-text, #333)",
                      outline: "none", resize: "vertical", boxSizing: "border-box",
                    }}
                  />
                  <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
                    {changed && (
                      <button
                        onClick={() => saveTranslation(lang)}
                        disabled={saving === lang || !draft.trim()}
                        style={{
                          padding: "5px 12px", borderRadius: 6, border: "none",
                          background: "#F4A623", color: "white", fontFamily: F,
                          fontSize: "0.7rem", fontWeight: 600, cursor: "pointer",
                          opacity: saving === lang ? 0.5 : 1,
                        }}
                      >
                        {saving === lang ? t("menu_translation_saving") : t("menu_translation_save")}
                      </button>
                    )}
                    <button
                      onClick={() => regenerate(lang)}
                      disabled={!!regenerating}
                      title={tr?.description ? t("menu_translation_regenerate_tooltip") : t("menu_translation_generate_tooltip")}
                      style={{
                        padding: "5px 10px", borderRadius: 6, border: "1px solid var(--adm-card-border, #eee)",
                        background: !tr?.description ? "rgba(244,166,35,0.1)" : "transparent",
                        color: !tr?.description ? "#F4A623" : "var(--adm-text3, #999)", fontFamily: F,
                        fontSize: "0.68rem", fontWeight: !tr?.description ? 600 : 500, cursor: "pointer",
                        display: "flex", alignItems: "center", gap: 4,
                        opacity: regenerating === lang ? 0.5 : 1,
                      }}
                    >
                      <RefreshCw size={11} className={regenerating === lang ? "animate-spin" : ""} />
                      {regenerating === lang ? t("menu_translation_generating") : !tr?.description ? t("menu_translation_generate") : t("menu_translation_regenerate")}
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}

/* ── Dish suggestions editor ("Va bien con") ── */
function DishSuggestionsEditor({ dishId, allDishes }: { dishId: string; allDishes: Dish[] }) {
  const { t } = usePanelLang();
  const [suggestions, setSuggestions] = useState<{ id: string; name: string; photos: string[]; price: number }[]>([]);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [search, setSearch] = useState("");

  useEffect(() => {
    fetch(`/api/admin/dish-suggestions?dishId=${dishId}`).then(r => r.json()).then(d => setSuggestions(d.suggestions || [])).catch(() => {}).finally(() => setLoading(false));
  }, [dishId]);

  const filtered = search.trim()
    ? allDishes.filter(d => d.id !== dishId && !suggestions.some(s => s.id === d.id) && norm(d.name).includes(norm(search)))
    : [];

  const add = async (suggestedDishId: string) => {
    await fetch("/api/admin/dish-suggestions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dishId, suggestedDishId }) });
    const dish = allDishes.find(d => d.id === suggestedDishId);
    if (dish) setSuggestions(prev => [...prev, { id: dish.id, name: dish.name, photos: dish.photos, price: dish.price }]);
    setSearch("");
    setAdding(false);
  };

  const remove = async (suggestedDishId: string) => {
    await fetch("/api/admin/dish-suggestions", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dishId, suggestedDishId }) });
    setSuggestions(prev => prev.filter(s => s.id !== suggestedDishId));
  };

  if (loading) return null;

  return (
    <div style={{ marginBottom: 24 }}>
      <label style={{ display: "block", fontFamily: F, fontSize: "0.7rem", color: "var(--adm-text2)", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 6 }}>{t("menu_suggestions_label")}</label>
      <p style={{ fontFamily: F, fontSize: "0.75rem", color: "var(--adm-text3)", margin: "0 0 8px", lineHeight: 1.45 }}>Aparecen como sugerencia cuando alguien ve este producto. Si no agregas ninguna, el sistema sugerirá platos automáticamente según el tipo (entrada, fondo, bebida, postre).</p>

      {suggestions.length > 0 && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
          {suggestions.map(s => (
            <span key={s.id} onClick={() => remove(s.id)} style={{ fontSize: "0.75rem", padding: "4px 10px", borderRadius: 50, background: "rgba(244,166,35,0.12)", color: "#F4A623", cursor: "pointer", display: "flex", alignItems: "center", gap: 4, fontFamily: F, fontWeight: 500 }}>
              {s.name} ✕
            </span>
          ))}
        </div>
      )}

      {suggestions.length < 5 && (
        adding ? (
          <div>
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder={t("menu_suggestions_search")} autoFocus style={{ width: "100%", padding: "8px 12px", background: "var(--adm-input)", border: "1px solid var(--adm-input-border)", borderRadius: 8, fontFamily: F, fontSize: "0.82rem", color: "var(--adm-text)", outline: "none", boxSizing: "border-box" }} />
            {filtered.length > 0 && (
              <div style={{ maxHeight: 150, overflowY: "auto", marginTop: 4, background: "var(--adm-card)", border: "1px solid var(--adm-card-border)", borderRadius: 8 }}>
                {filtered.slice(0, 8).map(d => (
                  <button key={d.id} onClick={() => add(d.id)} style={{ display: "flex", alignItems: "center", gap: 8, width: "100%", padding: "8px 12px", background: "none", border: "none", borderBottom: "1px solid var(--adm-card-border)", cursor: "pointer", textAlign: "left" }}>
                    {d.photos?.[0] && <img src={d.photos[0]} alt="" style={{ width: 28, height: 28, borderRadius: "50%", objectFit: "cover" }} />}
                    <span style={{ fontFamily: F, fontSize: "0.8rem", color: "var(--adm-text)" }}>{d.name}</span>
                    <span style={{ fontFamily: F, fontSize: "0.7rem", color: "var(--adm-text3)", marginLeft: "auto" }}>${d.price.toLocaleString("es-CL")}</span>
                  </button>
                ))}
              </div>
            )}
            <button onClick={() => { setAdding(false); setSearch(""); }} style={{ marginTop: 6, background: "none", border: "none", color: "var(--adm-text3)", fontFamily: F, fontSize: "0.72rem", cursor: "pointer" }}>{t("menu_suggestions_cancel")}</button>
          </div>
        ) : (
          <button onClick={() => setAdding(true)} style={{ padding: "6px 12px", background: "var(--adm-input)", border: "none", borderRadius: 8, color: "var(--adm-text3)", fontFamily: F, fontSize: "0.75rem", cursor: "pointer" }}>
            {t("menu_suggestions_add")}
          </button>
        )
      )}
    </div>
  );
}

/* ── Inline modifier preview (read-only, used inside dish editMode) ── */
interface IMEOption { id: string; name: string; priceAdjustment: number; isHidden?: boolean; position: number; }
interface IMEGroup { id: string; name: string; required: boolean; maxSelect: number; position: number; options: IMEOption[]; }

function InlineModifierEditor({ templateId, restaurantId }: { templateId: string; restaurantId: string }) {
  const { t } = usePanelLang();
  const [groups, setGroups] = useState<IMEGroup[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch(`/api/admin/modifier-templates?restaurantId=${restaurantId}&scope=product`)
      .then(r => r.json())
      .then((templates: any[]) => {
        const t = templates.find((x: any) => x.id === templateId);
        if (t) setGroups(t.groups || []);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [templateId, restaurantId]);

  if (loading) return <div style={{ padding: "8px 12px" }}><span style={{ fontFamily: F, fontSize: "0.7rem", color: "var(--adm-text3)" }}>{t("menu_modifiers_loading")}</span></div>;

  return (
    <div style={{ padding: "8px 12px 12px", borderTop: "1px solid var(--adm-card-border)" }}>
      {groups.length === 0 && (
        <p style={{ fontFamily: F, fontSize: "0.7rem", color: "var(--adm-text3)", margin: 0 }}>{t("menu_modifiers_no_groups")}</p>
      )}
      {groups.map(g => (
        <div key={g.id} style={{ marginBottom: 8 }}>
          <span style={{ fontFamily: F, fontSize: "0.72rem", fontWeight: 600, color: "var(--adm-text)" }}>
            {g.name} <span style={{ fontWeight: 400, color: "var(--adm-text3)", fontSize: "0.62rem" }}>({g.required ? t("menu_modifier_required") : t("menu_modifier_optional")}, máx {g.maxSelect})</span>
          </span>
          <div style={{ paddingLeft: 10, display: "flex", flexDirection: "column", gap: 2, marginTop: 3 }}>
            {g.options.map(o => (
              <div key={o.id} style={{ display: "flex", alignItems: "center", gap: 6, opacity: o.isHidden ? 0.4 : 1 }}>
                <span style={{ fontSize: "0.62rem", color: "var(--adm-text3)" }}>·</span>
                <span style={{ fontFamily: F, fontSize: "0.72rem", color: "var(--adm-text2)", flex: 1, textDecoration: o.isHidden ? "line-through" : "none" }}>{o.name}</span>
                {o.isHidden && <span style={{ fontSize: "0.55rem", color: "#ef4444", fontFamily: F }}>{t("menu_modifier_hidden")}</span>}
                {o.priceAdjustment !== 0 && <span style={{ fontFamily: F, fontSize: "0.65rem", color: "#F4A623" }}>+${Math.abs(o.priceAdjustment).toLocaleString("es-CL")}</span>}
              </div>
            ))}
            {g.options.length === 0 && <span style={{ fontFamily: F, fontSize: "0.65rem", color: "var(--adm-text3)" }}>{t("menu_modifier_no_options")}</span>}
          </div>
        </div>
      ))}
    </div>
  );
}

export default function AdminMenus() {
  const { t } = usePanelLang();
  const { selectedRestaurantId, restaurants, isSuper, loading: sessionLoading } = useAdminSession();
  const ecommerceEnabled = !!restaurants.find((r) => r.id === selectedRestaurantId)?.ecommerceEnabled;
  const { activePlan } = usePanelSession();
  const canHighlight = canAccess(activePlan, "highlight_dishes");
  const [dishes, setDishes] = useState<Dish[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState<string>("all");
  const [dietFilter, setDietFilter] = useState<string>("all");
  const [spicyFilter, setSpicyFilter] = useState(false);
  const [glutenFreeFilter, setGlutenFreeFilter] = useState(false);
  const [lactoseFreeFilter, setLactoseFreeFilter] = useState(false);
  const [soyFreeFilter, setSoyFreeFilter] = useState(false);
  const [nutsFilter, setNutsFilter] = useState(false);
  const [visibilityFilter, setVisibilityFilter] = useState<"all" | "visible" | "hidden" | "blocked">("all");
  const [sortMode, setSortMode] = useState<"category" | "alpha" | "recent">("category");
  const [bulkSelected, setBulkSelected] = useState<Set<string>>(new Set());
  const [bulkAction, setBulkAction] = useState<string>("");
  const [bulkActionValue, setBulkActionValue] = useState<string>("");
  const [bulkProcessing, setBulkProcessing] = useState(false);
  const [selectedDish, setSelectedDish] = useState<Dish | null>(null);
  const [photoModal, setPhotoModal] = useState<string | null>(null);
  const [expandedDishId, setExpandedDishId] = useState<string | null>(null);
  const [kebabOpenId, setKebabOpenId] = useState<string | null>(null);
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);
  const [showImportModal, setShowImportModal] = useState(false);
  const [importBannerReady, setImportBannerReady] = useState(false); // wait for fetch before showing
  const [importBannerDismissed, setImportBannerDismissed] = useState(() => {
    if (typeof window === "undefined") return false;
    return localStorage.getItem("import-banner-dismissed") === "true";
  });
  const [importBtnPulse, setImportBtnPulse] = useState(false);
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 20;
  const router = useRouter();
  const searchParams = useSearchParams();
  const validTabs = ["productos", "categorias", "ofertas", "precios", "modificadores", "horarios", "multimenu", "toteat"] as const;
  type MenuTab = typeof validTabs[number];
  const tabFromUrl = searchParams.get("tab") as MenuTab | null;
  const [menuTab, setMenuTabState] = useState<MenuTab>(tabFromUrl && validTabs.includes(tabFromUrl) ? tabFromUrl : "productos");
  const setMenuTab = (tab: MenuTab) => {
    setMenuTabState(tab);
    const params = new URLSearchParams(searchParams.toString());
    params.set("tab", tab);
    router.replace(`?${params.toString()}`, { scroll: false });
  };

  // Reset when clicking same nav link (e.g. "Mi Carta" while viewing a dish)
  useEffect(() => {
    const handler = () => { setSelectedDish(null); setExpandedDishId(null); setEditMode(false); setMenuTab("productos"); };
    window.addEventListener("nav-same-page", handler);
    return () => window.removeEventListener("nav-same-page", handler);
  }, []);

  // Close menu on outside click
  useEffect(() => {
    if (!menuOpenId) return;
    const close = () => setMenuOpenId(null);
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, [menuOpenId]);

  const handleTabChange = (tab: typeof menuTab) => {
    setMenuTab(tab);
    setSelectedDish(null);
    setExpandedDishId(null);
    setEditMode(false);
  };

  // Category management
  const [catMgmtOpen, setCatMgmtOpen] = useState(false);
  const [fullCategories, setFullCategories] = useState<(Category & { _count?: { dishes: number } })[]>([]);
  const [newCatName, setNewCatName] = useState("");
  const [editingCat, setEditingCat] = useState<string | null>(null);
  const [editCatName, setEditCatName] = useState("");
  const [catSaving, setCatSaving] = useState(false);

  // Create new dish
  const [creatingDish, setCreatingDish] = useState(false);
  const [newDishName, setNewDishName] = useState("");
  const [newDishPrice, setNewDishPrice] = useState("");
  const [newDishDesc, setNewDishDesc] = useState("");
  const [newDishCatId, setNewDishCatId] = useState("");
  const [newDishPhoto, setNewDishPhoto] = useState("");
  const [newDishPhotoUploading, setNewDishPhotoUploading] = useState(false);
  const [newDishPhotoError, setNewDishPhotoError] = useState("");
  const [newDishDiet, setNewDishDiet] = useState("OMNIVORE");
  const [dishSaving, setDishSaving] = useState(false);
  const [dishCreatedMsg, setDishCreatedMsg] = useState("");
  const [recentlyCreated, setRecentlyCreated] = useState<Set<string>>(new Set());

  const activeRestaurant = restaurants.find(r => r.id === selectedRestaurantId);

  // Multi-menu group filter
  const [menuGroups, setMenuGroups] = useState<{ id: string; name: string; slug: string; categories: { id: string }[] }[]>([]);
  const [activeMenuGroupId, setActiveMenuGroupId] = useState<string | null>(null);
  const [multiMenuEnabled, setMultiMenuEnabled] = useState(false);
  const [uberEatsEnabled, setUberEatsEnabled] = useState(false); // el local tiene integración Uber Eats (habilita el precio Uber por plato)
  // Tabla de precios (pestaña): orden + filtro de activos.
  const [priceSort, setPriceSort] = useState<"cat" | "price-asc" | "price-desc" | "name">("cat");
  const [priceActiveOnly, setPriceActiveOnly] = useState(false);
  const [bulkPct, setBulkPct] = useState("");
  const [bulkBusy, setBulkBusy] = useState(false);
  const [uberSyncBusy, setUberSyncBusy] = useState(false);
  const isMultiMenu = multiMenuEnabled && menuGroups.length >= 1;

  useEffect(() => {
    if (!selectedRestaurantId) return;
    Promise.all([
      fetch(`/api/admin/menu-groups?restaurantId=${selectedRestaurantId}`).then(r => r.json()),
      fetch(`/api/admin/locales/${selectedRestaurantId}`).then(r => r.json()),
    ]).then(([groups, rest]) => {
      if (Array.isArray(groups)) { setMenuGroups(groups); setActiveMenuGroupId(null); }
      setMultiMenuEnabled(rest?.multiMenuEnabled || false);
      const ue = rest?.ecommerceConfig?.ubereats;
      setUberEatsEnabled(!!(ue?.enabled && ue?.storeId));
    }).catch(() => {});
  }, [selectedRestaurantId, menuTab]);

  // Snapshot de IDs destacados al cargar la lista. Lo usamos para ordenar
  // los destacados arriba SIN que un toggle inmediato reordene la lista
  // (eso confunde al usuario porque el plato 'desaparece' de su vista).
  // Se actualiza solo al cambiar de restaurante o recargar.
  const [recommendedSnapshot, setRecommendedSnapshot] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!selectedRestaurantId) return;
    setLoading(true);
    setSelectedDish(null);
    fetch(`/api/admin/dishes?restaurantId=${selectedRestaurantId}`)
      .then(r => r.json())
      .then(data => {
        // Support both old format (array) and new format ({ dishes, menuImported })
        const d = Array.isArray(data) ? data : data.dishes;
        if (Array.isArray(d)) {
          setDishes(d);
          setRecommendedSnapshot(new Set(d.filter((x: any) => x.tags?.includes("RECOMMENDED")).map((x: any) => x.id)));
          // Hide import banner if restaurant already has a solid menu (>20 dishes)
          const imported = !Array.isArray(data) && data.menuImported;
          if (imported || d.length > 20) setImportBannerDismissed(true);
          setImportBannerReady(true);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [selectedRestaurantId]);

  const categories = useMemo(() => {
    const cats = new Map<string, string>();
    // Include categories from dishes
    dishes.forEach(d => { if (d.category) cats.set(d.category.id, d.category.name); });
    // Also include empty categories from fullCategories
    fullCategories.forEach(c => { if (!cats.has(c.id)) cats.set(c.id, c.name); });
    return Array.from(cats.entries()).map(([id, name]) => ({ id, name }));
  }, [dishes, fullCategories]);

  // Categories filtered by active menu group (for dropdowns)
  const menuFilteredCategories = useMemo(() => {
    if (!isMultiMenu || !activeMenuGroupId) return categories;
    const group = menuGroups.find(g => g.id === activeMenuGroupId);
    if (!group) return categories;
    const groupCatIds = new Set(group.categories.map(c => c.id));
    return categories.filter(c => groupCatIds.has(c.id));
  }, [categories, isMultiMenu, activeMenuGroupId, menuGroups]);

  // Fetch full categories (including empty ones) on load and tab change
  useEffect(() => {
    if (!selectedRestaurantId) return;
    fetch(`/api/admin/categories?restaurantId=${selectedRestaurantId}`)
      .then(r => r.json())
      .then(d => { if (Array.isArray(d)) setFullCategories(d); })
      .catch(() => {});
  }, [menuTab, selectedRestaurantId]);

  const createCategory = async () => {
    if (!newCatName.trim() || !selectedRestaurantId) return;
    setCatSaving(true);
    const res = await fetch("/api/admin/categories", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ restaurantId: selectedRestaurantId, name: newCatName.trim() }),
    });
    const cat = await res.json();
    if (!res.ok) { setCatSaving(false); return; }
    setFullCategories(prev => [...prev, { ...cat, _count: { dishes: 0 } }]);
    setNewCatName("");
    setCatSaving(false);
    // Auto-assign to active menu group
    if (activeMenuGroupId && cat.id) {
      const group = menuGroups.find(g => g.id === activeMenuGroupId);
      if (group) {
        const updatedCatIds = [...group.categories.map((c: any) => c.id), cat.id];
        fetch("/api/admin/menu-groups", {
          method: "PUT", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: activeMenuGroupId, categoryIds: updatedCatIds }),
        }).then(() => {
          setMenuGroups(prev => prev.map(g => g.id === activeMenuGroupId ? { ...g, categories: [...g.categories, { id: cat.id }] } : g));
        }).catch(() => {});
      }
    }
  };

  const updateCategory = async (id: string, data: Record<string, any>) => {
    setCatSaving(true);
    await fetch("/api/admin/categories", {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, ...data }),
    });
    setFullCategories(prev => prev.map(c => c.id === id ? { ...c, ...data } : c));
    setEditingCat(null);
    setCatSaving(false);
    // Refresh dishes to update category names
    if (data.name) {
      setDishes(prev => prev.map(d => d.categoryId === id ? { ...d, category: { ...d.category, name: data.name } } : d));
    }
  };

  const deleteCategory = async (id: string) => {
    const cat = fullCategories.find(c => c.id === id);
    if (cat?._count?.dishes && cat._count.dishes > 0) return;
    const res = await fetch("/api/admin/categories", {
      method: "DELETE", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    if (res.ok) setFullCategories(prev => prev.filter(c => c.id !== id));
  };

  const filtered = useMemo(() => {
    let list = dishes;
    // Filter by active menu group
    if (isMultiMenu && activeMenuGroupId) {
      const group = menuGroups.find(g => g.id === activeMenuGroupId);
      if (group) {
        const groupCatIds = new Set(group.categories.map(c => c.id));
        list = list.filter(d => groupCatIds.has(d.categoryId));
      }
    }
    if (search) {
      const q = norm(search);
      list = list.filter(d => norm(d.name).includes(q) || norm(d.description || "").includes(q) || norm(d.ingredients || "").includes(q));
    }
    if (catFilter !== "all") list = list.filter(d => d.categoryId === catFilter);
    if (dietFilter !== "all") list = list.filter(d => (d.dishDiet || "OMNIVORE") === dietFilter);
    // Helper: alguna señal de alergeno (string CSV)
    const allergensHas = (d: any, names: string[]) => {
      const allergens = (d.allergens || "").toLowerCase();
      return names.some(n => allergens.includes(n));
    };
    if (spicyFilter) list = list.filter(d => (d as any).isSpicy === true);
    // Filtros "sin X": exigen flag explicito === true. No inferimos por ausencia (peligroso).
    if (glutenFreeFilter) list = list.filter(d => (d as any).isGlutenFree === true);
    if (lactoseFreeFilter) list = list.filter(d => (d as any).isLactoseFree === true);
    if (soyFreeFilter) list = list.filter(d => (d as any).isSoyFree === true);
    // Filtro warning "Frutos secos": cualquier señal positiva (containsNuts O alergeno)
    if (nutsFilter) list = list.filter(d => (d as any).containsNuts === true || allergensHas(d, ["maní", "mani", "nuez", "nueces", "almendra", "frutos secos"]));
    // Visibility filter
    if (visibilityFilter === "hidden") list = list.filter(d => !d.isActive);
    else if (visibilityFilter === "visible") list = list.filter(d => d.isActive);
    else if (visibilityFilter === "blocked") list = list.filter(d => d.hideFromOrdering);

    // Recently created first, then featured/recommended always at the top,
    // then the rest by the selected sort mode.
    return [...list].sort((a, b) => {
      const aNew = recentlyCreated.has(a.id) ? 0 : 1;
      const bNew = recentlyCreated.has(b.id) ? 0 : 1;
      if (aNew !== bNew) return aNew - bNew;
      // Featured dishes always float to top
      const aRec = a.tags?.includes("RECOMMENDED") ? 0 : 1;
      const bRec = b.tags?.includes("RECOMMENDED") ? 0 : 1;
      if (aRec !== bRec) return aRec - bRec;
      if (sortMode === "alpha") return a.name.localeCompare(b.name, "es");
      if (sortMode === "recent") return ((b as any).updatedAt || "").localeCompare((a as any).updatedAt || "");
      // Default: category position + dish position (same as carta)
      const aCat = categories.findIndex(c => c.id === a.categoryId);
      const bCat = categories.findIndex(c => c.id === b.categoryId);
      if (aCat !== bCat) return aCat - bCat;
      return (a.position ?? 0) - (b.position ?? 0);
    });
  }, [dishes, search, catFilter, dietFilter, visibilityFilter, spicyFilter, glutenFreeFilter, lactoseFreeFilter, soyFreeFilter, nutsFilter, recentlyCreated, categories, sortMode]);

  // Reset page when filters change
  useEffect(() => { setPage(1); }, [search, catFilter, dietFilter, visibilityFilter, spicyFilter, glutenFreeFilter, lactoseFreeFilter, soyFreeFilter, nutsFilter, selectedRestaurantId]);

  const totalPages = Math.ceil(filtered.length / PAGE_SIZE);
  const paginated = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const createDish = async () => {
    if (!newDishName.trim() || !newDishPrice || !newDishCatId || !selectedRestaurantId) return;
    setDishSaving(true);
    try {
      const res = await fetch("/api/admin/dishes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          restaurantId: selectedRestaurantId,
          categoryId: newDishCatId,
          name: newDishName.trim(),
          price: Number(newDishPrice),
          description: newDishDesc.trim() || null,
          photos: newDishPhoto ? [newDishPhoto] : [],
          dishDiet: newDishDiet,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        const { aiIngredients, suggestedAllergens, ...dish } = data;
        // Add to top of list and open it
        setDishes(prev => [dish, ...prev]);
        setSelectedDish(dish);
        setNewDishName("");
        setNewDishPrice("");
        setNewDishDesc("");
        setNewDishPhoto("");
        setNewDishDiet("OMNIVORE");
        setCreatingDish(false);
        // Badge "Recién creado" — disappears after 5 min
        setRecentlyCreated(prev => new Set(prev).add(dish.id));
        setTimeout(() => setRecentlyCreated(prev => { const n = new Set(prev); n.delete(dish.id); return n; }), 5 * 60 * 1000);
        setDishCreatedMsg("Producto creado");
        setTimeout(() => setDishCreatedMsg(""), 8000);
      } else {
        setDishCreatedMsg(`Error: ${data?.detail || data?.error || "No se pudo crear el plato"}`);
        setTimeout(() => setDishCreatedMsg(""), 6000);
      }
    } catch {
      setDishCreatedMsg("Error de conexión al crear el plato");
      setTimeout(() => setDishCreatedMsg(""), 6000);
    }
    setDishSaving(false);
  };

  const toggleDishActive = async (dish: Dish) => {
    const newActive = !dish.isActive;
    // Optimistic update
    setDishes(prev => prev.map(d => d.id === dish.id ? { ...d, isActive: newActive } : d));
    if (selectedDish?.id === dish.id) setSelectedDish(prev => prev ? { ...prev, isActive: newActive } : prev);
    try {
      const res = await fetch(`/api/admin/dishes/${dish.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ isActive: newActive }) });
      if (!res.ok) {
        // Revert on error
        setDishes(prev => prev.map(d => d.id === dish.id ? { ...d, isActive: dish.isActive } : d));
        if (selectedDish?.id === dish.id) setSelectedDish(prev => prev ? { ...prev, isActive: dish.isActive } : prev);
        console.error("Toggle failed:", await res.text());
      }
    } catch (e) {
      setDishes(prev => prev.map(d => d.id === dish.id ? { ...d, isActive: dish.isActive } : d));
      if (selectedDish?.id === dish.id) setSelectedDish(prev => prev ? { ...prev, isActive: dish.isActive } : prev);
      console.error("Toggle error:", e);
    }
  };

  // Ocultar / mostrar el producto SOLO en Pedidos online (/pedir), sin afectar la carta.
  const toggleDishOrdering = async (dish: Dish) => {
    const newHidden = !dish.hideFromOrdering;
    setDishes(prev => prev.map(d => d.id === dish.id ? { ...d, hideFromOrdering: newHidden } : d));
    if (selectedDish?.id === dish.id) setSelectedDish(prev => prev ? { ...prev, hideFromOrdering: newHidden } : prev);
    try {
      const res = await fetch(`/api/admin/dishes/${dish.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ hideFromOrdering: newHidden }) });
      if (!res.ok) {
        setDishes(prev => prev.map(d => d.id === dish.id ? { ...d, hideFromOrdering: dish.hideFromOrdering } : d));
        if (selectedDish?.id === dish.id) setSelectedDish(prev => prev ? { ...prev, hideFromOrdering: dish.hideFromOrdering } : prev);
        console.error("Toggle ordering failed:", await res.text());
      }
    } catch (e) {
      setDishes(prev => prev.map(d => d.id === dish.id ? { ...d, hideFromOrdering: dish.hideFromOrdering } : d));
      if (selectedDish?.id === dish.id) setSelectedDish(prev => prev ? { ...prev, hideFromOrdering: dish.hideFromOrdering } : prev);
      console.error("Toggle ordering error:", e);
    }
  };

  // "Solo online": el plato se muestra únicamente en el Ecommerce (oculto en la carta QR).
  const toggleDishEcommerceOnly = async (dish: Dish) => {
    const newVal = !dish.ecommerceOnly;
    setDishes(prev => prev.map(d => d.id === dish.id ? { ...d, ecommerceOnly: newVal } : d));
    if (selectedDish?.id === dish.id) setSelectedDish(prev => prev ? { ...prev, ecommerceOnly: newVal } : prev);
    try {
      const res = await fetch(`/api/admin/dishes/${dish.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ecommerceOnly: newVal }) });
      if (!res.ok) {
        setDishes(prev => prev.map(d => d.id === dish.id ? { ...d, ecommerceOnly: dish.ecommerceOnly } : d));
        if (selectedDish?.id === dish.id) setSelectedDish(prev => prev ? { ...prev, ecommerceOnly: dish.ecommerceOnly } : prev);
        console.error("Toggle ecommerceOnly failed:", await res.text());
      }
    } catch (e) {
      setDishes(prev => prev.map(d => d.id === dish.id ? { ...d, ecommerceOnly: dish.ecommerceOnly } : d));
      if (selectedDish?.id === dish.id) setSelectedDish(prev => prev ? { ...prev, ecommerceOnly: dish.ecommerceOnly } : prev);
      console.error("Toggle ecommerceOnly error:", e);
    }
  };

  // "Solo app": el plato solo se muestra y se puede pedir desde la app nativa
  // (oculto en la web del Ecommerce). Útil para productos exclusivos de la app.
  const toggleDishAppOnly = async (dish: Dish) => {
    const newVal = !dish.appOnly;
    setDishes(prev => prev.map(d => d.id === dish.id ? { ...d, appOnly: newVal } : d));
    if (selectedDish?.id === dish.id) setSelectedDish(prev => prev ? { ...prev, appOnly: newVal } : prev);
    try {
      const res = await fetch(`/api/admin/dishes/${dish.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ appOnly: newVal }) });
      if (!res.ok) {
        setDishes(prev => prev.map(d => d.id === dish.id ? { ...d, appOnly: dish.appOnly } : d));
        if (selectedDish?.id === dish.id) setSelectedDish(prev => prev ? { ...prev, appOnly: dish.appOnly } : prev);
        console.error("Toggle appOnly failed:", await res.text());
      }
    } catch (e) {
      setDishes(prev => prev.map(d => d.id === dish.id ? { ...d, appOnly: dish.appOnly } : d));
      if (selectedDish?.id === dish.id) setSelectedDish(prev => prev ? { ...prev, appOnly: dish.appOnly } : prev);
      console.error("Toggle appOnly error:", e);
    }
  };

  const toggleBulk = (id: string) => {
    setBulkSelected(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };
  const toggleBulkAll = () => {
    // Si hay mas productos en otras paginas, seleccionar TODOS los filtrados (no solo la pagina visible)
    const target = filtered.length > paginated.length ? filtered : paginated;
    const allSelected = target.length > 0 && target.every(d => bulkSelected.has(d.id));
    if (allSelected) setBulkSelected(new Set());
    else setBulkSelected(new Set(target.map(d => d.id)));
  };

  const executeBulkAction = async () => {
    if (!bulkAction || bulkSelected.size === 0) return;
    const ids = Array.from(bulkSelected);
    if (bulkAction === "delete" && !confirm(`¿Eliminar ${ids.length} producto${ids.length > 1 ? "s" : ""}?`)) return;
    setBulkProcessing(true);
    const succeeded = new Set<string>();
    const failed: string[] = [];
    try {
      for (const id of ids) {
        let res: Response | null = null;
        try {
          if (bulkAction === "delete") {
            res = await fetch(`/api/admin/dishes/${id}`, { method: "DELETE" });
          } else if (bulkAction === "hide") {
            res = await fetch(`/api/admin/dishes/${id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ isActive: false }) });
          } else if (bulkAction === "show") {
            res = await fetch(`/api/admin/dishes/${id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ isActive: true }) });
          } else if (bulkAction === "diet" && bulkActionValue) {
            res = await fetch(`/api/admin/dishes/${id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dishDiet: bulkActionValue }) });
          } else if (bulkAction === "category" && bulkActionValue) {
            res = await fetch(`/api/admin/dishes/${id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ categoryId: bulkActionValue }) });
          } else if ((bulkAction === "addCharacteristic" || bulkAction === "removeCharacteristic") && bulkActionValue) {
            const isAdd = bulkAction === "addCharacteristic";
            res = await fetch(`/api/admin/dishes/${id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ [bulkActionValue]: isAdd }) });
          }
          if (res && res.ok) succeeded.add(id);
          else failed.push(id);
        } catch {
          failed.push(id);
        }
      }
      // Update local state only for dishes that succeeded
      const target = succeeded.size > 0 ? succeeded : null;
      if (target) {
        if (bulkAction === "delete") {
          setDishes(prev => prev.filter(d => !target.has(d.id)));
        } else if (bulkAction === "hide") {
          setDishes(prev => prev.map(d => target.has(d.id) ? { ...d, isActive: false } : d));
        } else if (bulkAction === "show") {
          setDishes(prev => prev.map(d => target.has(d.id) ? { ...d, isActive: true } : d));
        } else if (bulkAction === "diet" && bulkActionValue) {
          setDishes(prev => prev.map(d => target.has(d.id) ? { ...d, dishDiet: bulkActionValue } : d));
        } else if (bulkAction === "category" && bulkActionValue) {
          const cat = categories.find(c => c.id === bulkActionValue);
          setDishes(prev => prev.map(d => target.has(d.id) ? { ...d, categoryId: bulkActionValue, category: { id: bulkActionValue, name: cat?.name || "" } } : d));
        } else if ((bulkAction === "addCharacteristic" || bulkAction === "removeCharacteristic") && bulkActionValue) {
          const isAdd = bulkAction === "addCharacteristic";
          setDishes(prev => prev.map(d => target.has(d.id) ? { ...d, [bulkActionValue]: isAdd } : d));
        }
      }
      if (failed.length > 0 && succeeded.size > 0) {
        alert(`${succeeded.size} producto${succeeded.size > 1 ? "s" : ""} actualizado${succeeded.size > 1 ? "s" : ""}, ${failed.length} fallaron. Intenta de nuevo.`);
      } else if (failed.length > 0 && succeeded.size === 0) {
        alert("No se pudieron actualizar los productos. Recarga la página e intenta de nuevo.");
      }
      setBulkSelected(new Set(failed));
      setBulkAction(failed.length > 0 ? bulkAction : "");
      setBulkActionValue(failed.length > 0 ? bulkActionValue : "");
    } catch {
      alert("Error de conexión. Recarga la página e intenta de nuevo.");
    }
    setBulkProcessing(false);
  };

  if (sessionLoading) return <SkeletonLoading type="list" />;

  if (!selectedRestaurantId) return (
    <div style={{ padding: 40, textAlign: "center" }}>
      <p style={{ color: "var(--adm-text2)", fontFamily: F, fontSize: "0.92rem" }}>{t("menu_select_restaurant_hint")}</p>
    </div>
  );

  // Edit state (must be at top level, not inside conditional)
  const [editMode, setEditMode] = useState(false);
  const editFromCategoriesRef = useRef(false);
  const [eName, setEName] = useState("");
  const [eDesc, setEDesc] = useState("");
  const [eDetailedDesc, setEDetailedDesc] = useState("");
  const [ePrice, setEPrice] = useState("");
  const [eDiscountPrice, setEDiscountPrice] = useState("");
  const [eAppPrice, setEAppPrice] = useState("");
  const [eUberPrice, setEUberPrice] = useState("");
  const [eToteatCode, setEToteatCode] = useState("");
  const [eDaysOfWeek, setEDaysOfWeek] = useState<number[]>([]);
  const [eIngredients, setEIngredients] = useState("");
  const [eIngredientIds, setEIngredientIds] = useState<string[]>([]);
  const [allIngredients, setAllIngredients] = useState<{ id: string; name: string; category: string; allergens?: { id: string; name: string }[] }[]>([]);
  const [ingSearch, setIngSearch] = useState("");
  const [allAllergens, setAllAllergens] = useState<{ id: string; name: string; type: string }[]>([]);
  // Load allergens once para bulk actions
  useEffect(() => {
    fetch("/api/qr/restrictions").then(r => r.json()).then(d => setAllAllergens(Array.isArray(d) ? d : (d.allergens || []))).catch(() => {});
  }, []);
  // Per-session: alergenos donde el usuario ya intervino — no auto-toggle ahi mas
  const [respectAllergens, setRespectAllergens] = useState<Set<string>>(new Set());
  const [allergenToast, setAllergenToast] = useState<string | null>(null);
  const [eTags, setETags] = useState<string[]>([]);
  const [eDailyBadge, setEDailyBadge] = useState(false);
  const [eIsHero, setEIsHero] = useState(false);
  const [eDiet, setEDiet] = useState("OMNIVORE");
  const [eSpicy, setESpicy] = useState(false);
  const [eGlutenFree, setEGlutenFree] = useState(false);
  const [eLactoseFree, setELactoseFree] = useState(false);
  const [eSoyFree, setESoyFree] = useState(false);
  const [eContainsNuts, setEContainsNuts] = useState(false);
  const [ePhotoRef, setEPhotoRef] = useState(false);
  const [eLeafOverride, setELeafOverride] = useState("");
  const [eFlavorTags, setEFlavorTags] = useState<string[]>([]);
  const [eCategoryId, setECategoryId] = useState("");
  const [ingListOpen, setIngListOpen] = useState(false);
  const [ePhotoUrl, setEPhotoUrl] = useState("");
  const [photoUploading, setPhotoUploading] = useState(false);
  const [photoSuccess, setPhotoSuccess] = useState(false);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const [saving, setSaving] = useState(false);
  const [availableTemplates, setAvailableTemplates] = useState<{ id: string; name: string }[]>([]);
  const [assignedTemplateIds, setAssignedTemplateIds] = useState<string[]>([]);
  const [editModExpanded, setEditModExpanded] = useState<string | null>(null);
  const [editModPickerOpen, setEditModPickerOpen] = useState(false);
  const [editModSearch, setEditModSearch] = useState("");
  const [editModQuickCreating, setEditModQuickCreating] = useState(false);
  const [editModQuickName, setEditModQuickName] = useState("");
  const ingRef = useRef<HTMLDivElement>(null);

  // Load templates when a dish is selected (not just in edit mode)
  useEffect(() => {
    if (!selectedDish || !selectedRestaurantId) return;
    setAssignedTemplateIds(((selectedDish as any).modifierTemplates || []).map((t: any) => t.id));
    setEditModPickerOpen(false);
    setEditModExpanded(null);
    fetch(`/api/admin/modifier-templates?restaurantId=${selectedRestaurantId}&scope=product`)
      .then(r => r.json())
      .then(d => { if (Array.isArray(d)) setAvailableTemplates(d.map((t: any) => ({ id: t.id, name: t.name }))); })
      .catch(() => {});
  }, [selectedDish?.id, selectedRestaurantId]);

  // Close ingredient list on click outside
  useEffect(() => {
    if (!ingListOpen) return;
    const handler = (e: MouseEvent) => {
      if (ingRef.current && !ingRef.current.contains(e.target as Node)) {
        setIngListOpen(false);
        setIngSearch("");
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [ingListOpen]);

  const TAG_OPTIONS: { value: string; label: string }[] = [
    { value: "RECOMMENDED", label: t("menu_tag_recommended") },
    { value: "NEW", label: t("menu_tag_new") },
  ];
  const DIET_COLORS: Record<string, { bg: string; color: string }> = {
    OMNIVORE: { bg: "rgba(139,90,43,0.1)", color: "#8b5a2b" },
    VEGAN: { bg: "rgba(74,222,128,0.1)", color: "#4ade80" },
    VEGETARIAN: { bg: "rgba(74,222,128,0.1)", color: "#4ade80" },
  };
  const DIET_OPTIONS: { value: string; label: string; icon: string }[] = [
    { value: "OMNIVORE", label: t("clients_diet_omnivore"), icon: "🍖" },
    { value: "VEGAN", label: t("clients_diet_vegan"), icon: "🌿" },
    { value: "VEGETARIAN", label: t("clients_diet_vegetarian"), icon: "🥗" },
  ];

  // Auto-toggle de sellos al agregar un ingrediente con alergenos
  // Solo dispara una vez por alergeno por sesion de edicion (respectAllergens)
  const NUT_NAMES_AUTO = ["maní", "mani", "nuez", "nueces", "almendra", "almendras", "frutos secos"];
  const applyAllergenAutoToggle = (ingredient: { name: string; allergens?: { name: string }[] }) => {
    const allergens = (ingredient.allergens || []).map(a => (a.name || "").toLowerCase());
    if (allergens.length === 0) return;
    const changes: string[] = [];
    const newRespect = new Set(respectAllergens);
    if (allergens.includes("gluten") && eGlutenFree && !respectAllergens.has("gluten")) {
      setEGlutenFree(false); changes.push("Sin gluten"); newRespect.add("gluten");
    }
    if (allergens.includes("lactosa") && eLactoseFree && !respectAllergens.has("lactosa")) {
      setELactoseFree(false); changes.push("Sin lactosa"); newRespect.add("lactosa");
    }
    if ((allergens.includes("soya") || allergens.includes("soja")) && eSoyFree && !respectAllergens.has("soya")) {
      setESoyFree(false); changes.push("Sin soya"); newRespect.add("soya");
    }
    if (allergens.some(a => NUT_NAMES_AUTO.includes(a)) && !eContainsNuts && !respectAllergens.has("nuts")) {
      setEContainsNuts(true); changes.push("Frutos secos (activado)"); newRespect.add("nuts");
    }
    if (changes.length > 0) {
      setRespectAllergens(newRespect);
      setAllergenToast(`${ingredient.name}: actualizamos ${changes.join(", ")}`);
      setTimeout(() => setAllergenToast(null), 3500);
    }
  };

  // Wrappers de los toggles: marcar como "respetado" al click manual del usuario
  const onUserToggleGlutenFree = () => { setEGlutenFree(v => !v); setRespectAllergens(s => new Set(s).add("gluten")); };
  const onUserToggleLactoseFree = () => { setELactoseFree(v => !v); setRespectAllergens(s => new Set(s).add("lactosa")); };
  const onUserToggleSoyFree = () => { setESoyFree(v => !v); setRespectAllergens(s => new Set(s).add("soya")); };
  const onUserToggleContainsNuts = () => { setEContainsNuts(v => !v); setRespectAllergens(s => new Set(s).add("nuts")); };

  const startEditDish = async (d: Dish) => {
    setEditMode(true);
    setEName(d.name);
    setEDesc(d.description || "");
    setEDetailedDesc(d.detailedDescription || "");
    setEPrice(String(d.price));
    setEDiscountPrice(d.discountPrice != null ? String(d.discountPrice) : "");
    setEAppPrice((d as any).appPrice != null ? String((d as any).appPrice) : "");
    setEUberPrice((d as any).uberEatsPrice != null ? String((d as any).uberEatsPrice) : "");
    setEToteatCode((d as any).toteatProductId || "");
    setEDaysOfWeek(d.daysOfWeek || []);
    setEIngredients(d.ingredients || "");
    setRespectAllergens(new Set()); // reset al abrir un plato distinto
    setETags([...d.tags]);
    setEDailyBadge(!!(d as any).dailyBadge);
    setEIsHero(d.isHero);
    setEDiet((d as any).dishDiet || "OMNIVORE");
    setESpicy((d as any).isSpicy || false);
    setEGlutenFree((d as any).isGlutenFree || false);
    setELactoseFree((d as any).isLactoseFree || false);
    setESoyFree((d as any).isSoyFree || false);
    setEContainsNuts((d as any).containsNuts || false);
    setEPhotoRef((d as any).isPhotoReferential || false);
    setELeafOverride((d as any).leafOverride || "");
    setEFlavorTags((d as any).flavorTags || []);
    setECategoryId(d.categoryId);
    setEPhotoUrl(d.photos?.[0] || "");
    setIngSearch("");
    setIngListOpen(false);
    setAssignedTemplateIds(((d as any).modifierTemplates || []).map((t: any) => t.id));
    // Load templates + ingredients
    if (selectedRestaurantId) {
      fetch(`/api/admin/modifier-templates?restaurantId=${selectedRestaurantId}&scope=product`)
        .then(r => r.json())
        .then(d => { if (Array.isArray(d)) setAvailableTemplates(d.map((t: any) => ({ id: t.id, name: t.name }))); })
        .catch(() => {});
    }
    fetch(`/api/admin/ingredients?dishId=${d.id}`)
      .then(r => r.json())
      .then(data => {
        setAllIngredients(data.ingredients || []);
        setEIngredientIds(data.linkedIds || []);
      }).catch(() => {});
    if (allAllergens.length === 0) {
      fetch("/api/qr/restrictions").then(r => r.json()).then(d => setAllAllergens(Array.isArray(d) ? d : (d.allergens || []))).catch(() => {});
    }
  };

  const saveDishEdit = async () => {
    if (!selectedDish) return;
    setSaving(true);
    const updates: Record<string, any> = {
      name: eName,
      description: eDesc || null,
      detailedDescription: eDetailedDesc || null,
      price: Number(ePrice),
      discountPrice: eDiscountPrice ? Number(eDiscountPrice) : null,
      appPrice: (!selectedDish.appOnly && eAppPrice) ? Number(eAppPrice) : null,
      uberEatsPrice: (uberEatsEnabled && eUberPrice) ? Number(eUberPrice) : null,
      toteatProductId: eToteatCode.trim() || null,
      daysOfWeek: eDaysOfWeek,
      photos: ePhotoUrl ? [ePhotoUrl] : [],
      ingredients: eIngredients || null,
      tags: eTags,
      isHero: eTags.includes("RECOMMENDED"),
      dailyBadge: eDailyBadge,
      dishDiet: eDiet,
      isSpicy: eSpicy,
      isGlutenFree: eGlutenFree,
      isLactoseFree: eLactoseFree,
      isSoyFree: eSoyFree,
      containsNuts: eContainsNuts,
      isPhotoReferential: ePhotoRef,
      leafOverride: eLeafOverride || null,
      flavorTags: eFlavorTags,
      ingredientIds: eIngredientIds,
      // El campo `allergens` ya no se manda — el backend lo deriva de los ingredientes
    };
    if (eCategoryId !== selectedDish.categoryId) {
      updates.categoryId = eCategoryId;
    }
    const res = await fetch(`/api/admin/dishes/${selectedDish.id}`, {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updates),
    });
    const saved = await res.json();
    if (!res.ok) { alert(saved.error || "Error al guardar"); setSaving(false); return; }
    const newCat = categories.find(c => c.id === eCategoryId) || selectedDish.category;
    // Merge server response with local data for immediate update
    const updated = {
      ...selectedDish,
      ...saved,
      categoryId: eCategoryId,
      category: { id: newCat.id, name: newCat.name },
      modifierTemplates: (selectedDish as any).modifierTemplates || [],
    };
    setDishes(prev => prev.map(d => d.id === selectedDish.id ? updated : d));
    if (editFromCategoriesRef.current) {
      editFromCategoriesRef.current = false;
      setSelectedDish(null);
      setEditMode(false);
      handleTabChange("categorias");
    } else {
      setSelectedDish(updated);
      setEditMode(false);
    }
    setSaving(false);
  };

  const MAX_RECOMMENDED = 5;
  const recCount = dishes.filter(d => d.tags?.includes("RECOMMENDED") && d.isActive && d.id !== selectedDish?.id).length;
  const toggleTag = async (t: string) => {
    if (!selectedDish) return;
    if (t === "RECOMMENDED" && !eTags.includes(t) && !canHighlight) {
      window.dispatchEvent(new CustomEvent("show-plan-modal", { detail: { initialTab: "GOLD", source: "star_highlight", context: "featured_dishes" } }));
      return;
    }
    if (t === "RECOMMENDED" && !eTags.includes(t) && recCount >= MAX_RECOMMENDED) return;
    const dishId = selectedDish.id; // capture before await
    const newTags = eTags.includes(t) ? eTags.filter(x => x !== t) : [...eTags, t];
    setETags(newTags);
    setDishes(prev => prev.map(x => x.id === dishId ? { ...x, tags: newTags, isHero: newTags.includes("RECOMMENDED") } : x));
    fetch(`/api/admin/dishes/${dishId}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tags: newTags, isHero: newTags.includes("RECOMMENDED") }) });
  };

  if (selectedDish && editMode) return (
    <div style={{ maxWidth: 500 }}>
      <button onClick={() => { setSelectedDish(null); setEditMode(false); if (editFromCategoriesRef.current) { editFromCategoriesRef.current = false; handleTabChange("categorias"); } }} style={{ background: "none", border: "none", color: "#F4A623", fontFamily: F, fontSize: "0.85rem", cursor: "pointer", marginBottom: 20 }}>{t("menu_back")}</button>
      <div style={{ background: "var(--adm-card)", border: "1px solid var(--adm-card-border)", borderRadius: 16, overflow: "hidden" }}>
        {(ePhotoUrl || selectedDish.photos?.[0]) && (
          <div style={{ height: 200, position: "relative", overflow: "hidden" }}>
            <img src={ePhotoUrl || selectedDish.photos[0]} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
            {/* Referential badge — bottom right */}
            <button onClick={async () => {
              const newVal = !ePhotoRef;
              setEPhotoRef(newVal);
              await fetch(`/api/admin/dishes/${selectedDish.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ isPhotoReferential: newVal }) });
              setDishes(prev => prev.map(x => x.id === selectedDish.id ? { ...x, isPhotoReferential: newVal } as any : x));
            }} style={{ position: "absolute", bottom: 10, right: 10, padding: "4px 10px", borderRadius: 50, border: "none", cursor: "pointer", fontFamily: F, fontSize: "0.65rem", fontWeight: 600, background: ePhotoRef ? "rgba(255,255,255,0.9)" : "rgba(0,0,0,0.5)", backdropFilter: "blur(6px)", color: ePhotoRef ? "#333" : "rgba(255,255,255,0.7)", transition: "all 0.15s", zIndex: 2 }}>
              📷 {ePhotoRef ? t("menu_photo_referential_checked") : t("menu_photo_referential")}
            </button>
            {/* Tags over photo */}
            <div style={{ position: "absolute", bottom: 10, left: 10, right: 10 }}>
              {canHighlight && recCount >= MAX_RECOMMENDED && !eTags.includes("RECOMMENDED") && (
                <p style={{ fontFamily: F, fontSize: "0.65rem", color: "#fbbf24", margin: "0 0 6px", background: "rgba(0,0,0,0.6)", backdropFilter: "blur(4px)", padding: "3px 10px", borderRadius: 6, display: "inline-block" }}>{t("menu_max_recommended").replace("{n}", String(MAX_RECOMMENDED))}</p>
              )}
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {TAG_OPTIONS.map(t => {
                  const active = eTags.includes(t.value);
                  const atLimit = t.value === "RECOMMENDED" && !active && recCount >= MAX_RECOMMENDED;
                  return (
                    <button key={t.value} onClick={() => toggleTag(t.value)} disabled={atLimit} style={{ padding: "5px 12px", borderRadius: 50, border: "none", cursor: atLimit ? "not-allowed" : "pointer", fontFamily: F, fontSize: "0.72rem", fontWeight: 600, background: active ? TAG_COLORS[t.value] : "rgba(0,0,0,0.5)", backdropFilter: "blur(6px)", color: "white", opacity: atLimit ? 0.3 : active ? 1 : 0.7, transition: "all 0.15s" }}>
                      {t.value === "RECOMMENDED" && "★ "}{t.label}
                    </button>
                  );
                })}
                <button onClick={() => { const next = !eDailyBadge; setEDailyBadge(next); if (selectedDish) { fetch(`/api/admin/dishes/${selectedDish.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dailyBadge: next }) }); setDishes(prev => prev.map(x => x.id === selectedDish.id ? { ...x, dailyBadge: next } as any : x)); } }} style={{ padding: "5px 12px", borderRadius: 50, border: "none", cursor: "pointer", fontFamily: F, fontSize: "0.72rem", fontWeight: 600, background: eDailyBadge ? "#f97316" : "rgba(0,0,0,0.5)", backdropFilter: "blur(6px)", color: "white", opacity: eDailyBadge ? 1 : 0.7, transition: "all 0.15s" }}>
                  🏷 Solo hoy{eDailyBadge ? " ✓" : ""}
                </button>
              </div>
            </div>
          </div>
        )}
        <div style={{ padding: 24 }}>
          {!editMode ? (
            <>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 12 }}>
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <h2 style={{ fontFamily: F, fontSize: "1.2rem", color: "var(--adm-text)", margin: 0 }}>{selectedDish.name}</h2>
                    {selectedDish.tags?.includes("RECOMMENDED") && canHighlight && <span style={{ fontSize: "0.82rem", color: "#F4A623" }}>★</span>}
                    {selectedDish.tags?.includes("NEW") && <span style={{ fontSize: "0.58rem", fontWeight: 700, color: "white", background: "#e85530", padding: "2px 7px", borderRadius: 50 }}>Nuevo</span>}
                  </div>
                  <p style={{ fontFamily: F, fontSize: "0.78rem", color: "var(--adm-text2)", margin: "4px 0 0" }}>{selectedDish.category.name}</p>
                </div>
                <div style={{ textAlign: "right" }}>
                  <p style={{ fontFamily: F, fontSize: "1.1rem", color: "#F4A623", margin: 0, fontWeight: 700 }}>${selectedDish.price.toLocaleString("es-CL")}</p>
                  {selectedDish.discountPrice && <p style={{ fontFamily: F, fontSize: "0.78rem", color: "#4ade80", margin: 0 }}>${selectedDish.discountPrice.toLocaleString("es-CL")}</p>}
                </div>
              </div>
              {/* Diet + Spicy + Flavor badges */}
              <div style={{ display: "flex", gap: 6, marginBottom: 10, flexWrap: "wrap" }}>
                {(selectedDish as any).dishDiet && (() => { const dc = DIET_COLORS[(selectedDish as any).dishDiet] || DIET_COLORS.OMNIVORE; const opt = DIET_OPTIONS.find(d => d.value === (selectedDish as any).dishDiet); return <span style={{ fontSize: "0.65rem", fontWeight: 600, padding: "2px 8px", borderRadius: 6, background: dc.bg, color: dc.color }}>{opt?.icon} {opt?.label}</span>; })()}
                {(selectedDish as any).isSpicy && <span style={{ fontSize: "0.65rem", fontWeight: 600, padding: "2px 8px", borderRadius: 6, background: "rgba(232,85,48,0.1)", color: "#e85530" }}>🌶️ Picante</span>}
                {(selectedDish as any).isGlutenFree && <span style={{ fontSize: "0.65rem", fontWeight: 600, padding: "2px 8px", borderRadius: 6, background: "rgba(139,105,20,0.1)", color: "#8B6914" }}>🌾 Sin gluten</span>}
                {(selectedDish as any).isLactoseFree && <span style={{ fontSize: "0.65rem", fontWeight: 600, padding: "2px 8px", borderRadius: 6, background: "rgba(59,130,246,0.1)", color: "#2563EB" }}>🥛 Sin lactosa</span>}
                {(selectedDish as any).isSoyFree && <span style={{ fontSize: "0.65rem", fontWeight: 600, padding: "2px 8px", borderRadius: 6, background: "rgba(16,185,129,0.1)", color: "#059669" }}>🫘 Sin soya</span>}
                {(selectedDish as any).containsNuts && <span style={{ fontSize: "0.65rem", fontWeight: 600, padding: "2px 8px", borderRadius: 6, background: "rgba(192,138,91,0.12)", color: "#a06a3a" }}>🥜 Frutos secos</span>}
                {((selectedDish as any).flavorTags || []).map((f: string) => {
                  const icons: Record<string, string> = { dulce: "🍯", agridulce: "🍊", "ácido": "🍋", umami: "🍄", ahumado: "🔥" };
                  const colors: Record<string, string> = { dulce: "#f59e0b", agridulce: "#fb923c", "ácido": "#a3e635", umami: "#c084fc", ahumado: "#a78bfa" };
                  return <span key={f} style={{ fontSize: "0.65rem", fontWeight: 600, padding: "2px 8px", borderRadius: 6, background: `${colors[f] || "#888"}1a`, color: colors[f] || "#888" }}>{icons[f] || "•"} {f.charAt(0).toUpperCase() + f.slice(1)}</span>;
                })}
              </div>
              {selectedDish.description && <p style={{ fontFamily: F, fontSize: "0.85rem", color: "var(--adm-text2)", lineHeight: 1.5, margin: "0 0 12px" }}>{selectedDish.description}</p>}

              {selectedDish.ingredients && (
                <div style={{ marginBottom: 9 }}>
                  <div style={{ marginBottom: 5 }}>
                    <span style={{ fontFamily: F, fontSize: "0.72rem", color: "var(--adm-text2)", fontWeight: 600 }}>{t("menu_ingredients_label")}</span>
                  </div>
                  <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                    {selectedDish.ingredients.split(",").map(i => i.trim()).filter(Boolean).map(i => (
                      <span key={i} style={{ fontSize: "0.68rem", padding: "3px 10px", borderRadius: 50, background: "#f3f0e8", color: "#5f5e5a", fontFamily: F, fontWeight: 500 }}>{i}</span>
                    ))}
                  </div>
                </div>
              )}
              {(selectedDish as any).allergenDetails && (
                <div style={{ marginBottom: 9 }}>
                  <div style={{ marginBottom: 5 }}>
                    <span style={{ fontFamily: F, fontSize: "0.72rem", color: "var(--adm-text2)", fontWeight: 600 }}>{t("menu_allergens_label")}</span>
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                    {Object.entries((selectedDish as any).allergenDetails as Record<string, string[]>).map(([allergen, ingredients]) => (
                      <div key={allergen} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        <span style={{ fontSize: "0.68rem", padding: "3px 8px", borderRadius: 50, background: "#faeeda", color: "#854f0b", fontFamily: F, fontWeight: 600 }}>⚠️ {allergen}</span>
                        <span style={{ fontSize: "0.62rem", color: "var(--adm-text3)", fontFamily: F }}>{t("menu_allergen_via").replace("{ingredients}", ingredients.join(", "))}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 16 }}>
                <div style={{ display: "flex", gap: 8 }}>
                  <button onClick={() => startEditDish(selectedDish)} style={{ flex: 1, padding: "16px", background: "#DBEAFE", border: "none", borderRadius: 12, color: "#1E40AF", fontFamily: F, fontSize: "0.92rem", fontWeight: 600, cursor: "pointer" }}>
                    {t("menu_edit_btn")}
                  </button>
                  <button onClick={async () => {
                    if (!confirm(`¿Eliminar "${selectedDish.name}"?`)) return;
                    await fetch(`/api/admin/dishes/${selectedDish.id}`, { method: "DELETE" });
                    setDishes(prev => prev.filter(d => d.id !== selectedDish.id));
                    setSelectedDish(null);
                  }} style={{ padding: "16px 20px", borderRadius: 12, border: "none", cursor: "pointer", fontFamily: F, fontSize: "0.92rem", fontWeight: 600, background: "rgba(239,68,68,0.08)", color: "#ef4444" }}>
                    🗑
                  </button>
                </div>
                <button onClick={() => toggleDishActive(selectedDish)} style={{ padding: "16px", borderRadius: 12, border: "none", cursor: "pointer", fontFamily: F, fontSize: "0.92rem", fontWeight: 600, background: selectedDish.isActive ? "rgba(255,100,100,0.1)" : "rgba(74,222,128,0.1)", color: selectedDish.isActive ? "#ff6b6b" : "#4ade80", display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
                  {selectedDish.isActive ? (
                    <><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></svg> {t("menu_hide_btn")}</>
                  ) : (
                    <><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg> {t("menu_show_btn")}</>
                  )}
                </button>
                <button onClick={() => toggleDishOrdering(selectedDish)} style={{ marginTop: 8, padding: "16px", borderRadius: 12, border: "none", cursor: "pointer", fontFamily: F, fontSize: "0.92rem", fontWeight: 600, background: selectedDish.hideFromOrdering ? "rgba(74,222,128,0.1)" : "rgba(255,100,100,0.1)", color: selectedDish.hideFromOrdering ? "#4ade80" : "#ff6b6b", display: "flex", alignItems: "center", justifyContent: "center", gap: 8, width: "100%" }}>
                  <ShoppingCart size={17} />
                  {selectedDish.hideFromOrdering ? "Mostrar en Pedidos por WhatsApp" : "Ocultar de Pedidos por WhatsApp"}
                </button>
                {ecommerceEnabled && (
                  <button onClick={() => toggleDishEcommerceOnly(selectedDish)} style={{ marginTop: 8, padding: "16px", borderRadius: 12, border: "none", cursor: "pointer", fontFamily: F, fontSize: "0.92rem", fontWeight: 600, background: selectedDish.ecommerceOnly ? "rgba(244,166,35,0.14)" : "rgba(120,120,120,0.1)", color: selectedDish.ecommerceOnly ? "#F4A623" : "var(--adm-text2)", display: "flex", alignItems: "center", justifyContent: "center", gap: 8, width: "100%" }}>
                    <Globe size={17} />
                    {selectedDish.ecommerceOnly ? "Solo en Ecommerce · volver a la carta QR" : "Mostrar solo en Ecommerce"}
                  </button>
                )}
              </div>


            </>
          ) : (
            <>
              {/* Full edit mode */}
              <div style={{ marginBottom: 14 }}>
                <label style={LBL}>{t("menu_name_edit")}</label>
                <input value={eName} onChange={e => setEName(e.target.value)} style={INP} />
              </div>
              <div style={{ marginBottom: 14 }}>
                <label style={LBL}>{t("menu_photo_edit")}</label>
                <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                  {ePhotoUrl && <img src={ePhotoUrl} alt="" onClick={(e) => { e.preventDefault(); e.stopPropagation(); photoInputRef.current?.click(); }} style={{ width: 56, height: 56, borderRadius: 10, objectFit: "cover", flexShrink: 0, cursor: "pointer" }} title="Cambiar foto" />}
                  <label style={{ flex: 1, padding: "10px 12px", background: "var(--adm-input)", border: "1px solid var(--adm-card-border)", borderRadius: 8, textAlign: "center", cursor: "pointer", fontFamily: F, fontSize: "0.82rem", color: "var(--adm-text2)" }}>
                    {photoUploading ? t("menu_uploading_photo") : ePhotoUrl ? t("menu_change_photo") : t("menu_upload_photo")}
                    <input ref={photoInputRef} type="file" accept="image/*" style={{ display: "none" }} onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      setPhotoUploading(true);
                      try {
                        // Downscale only if needed to fit Vercel 4.5MB body limit
                        let uploadFile: File | Blob = file;
                        if (file.size > 4 * 1024 * 1024) {
                          const img = new Image();
                          const url = URL.createObjectURL(file);
                          await new Promise<void>((resolve) => { img.onload = () => resolve(); img.src = url; });
                          const canvas = document.createElement("canvas");
                          const MAX = 2400;
                          let w = img.width, h = img.height;
                          if (w > MAX || h > MAX) { const r = Math.min(MAX / w, MAX / h); w = Math.round(w * r); h = Math.round(h * r); }
                          canvas.width = w; canvas.height = h;
                          canvas.getContext("2d")!.drawImage(img, 0, 0, w, h);
                          URL.revokeObjectURL(url);
                          // WebP 0.99 = near-lossless but much smaller than PNG
                          uploadFile = await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!), "image/webp", 0.85));
                        }
                        const fd = new FormData();
                        fd.append("file", uploadFile, file.name);
                        fd.append("localId", selectedRestaurantId || "");
                        fd.append("dishName", eName);
                        const res = await fetch("/api/admin/upload-dish-image", { method: "POST", body: fd });
                        const data = await res.json();
                        if (data.url) { setEPhotoUrl(data.url); setPhotoSuccess(true); setTimeout(() => setPhotoSuccess(false), 2500); }
                        else alert(data.error || "Error al subir foto");
                      } catch (err: any) { alert(err?.message || "Error al subir foto"); }
                      setPhotoUploading(false);
                    }} />
                  </label>
                  {ePhotoUrl && <button onClick={() => setEPhotoUrl("")} style={{ padding: "6px 10px", background: "rgba(239,68,68,0.08)", border: "none", borderRadius: 6, fontFamily: F, fontSize: "0.72rem", color: "#ef4444", cursor: "pointer" }}>{t("menu_remove_photo")}</button>}
                  {photoSuccess && <span style={{ fontFamily: F, fontSize: "0.72rem", color: "#16a34a", fontWeight: 600 }}>{t("menu_photo_uploaded")}</span>}
                </div>
              </div>
              <div style={{ marginBottom: 14 }}>
                <label style={LBL}>{t("menu_category_edit")}</label>
                <select value={eCategoryId} onChange={e => setECategoryId(e.target.value)} style={{ ...INP, cursor: "pointer" }}>
                  {menuFilteredCategories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div style={{ marginBottom: 14 }}>
                <label style={LBL}>{t("menu_desc_edit")}</label>
                <textarea value={eDesc} onChange={e => setEDesc(e.target.value)} rows={4} style={{ ...INP, resize: "vertical", minHeight: 80 }} />
              </div>
              <div style={{ marginBottom: 14 }}>
                <label style={LBL}>Descripción detallada <span style={{ fontWeight: 400, color: "var(--adm-text3, #999)" }}>· opcional</span></label>
                <textarea value={eDetailedDesc} onChange={e => setEDetailedDesc(e.target.value)} rows={5} placeholder={"Una línea por elemento. Ej:\n10 Envueltos en panko (Pollo, queso crema y cebollín)\n10 Envueltos en palta (Camarón)"} style={{ ...INP, resize: "vertical", minHeight: 92 }} />
                <p style={{ fontFamily: F, fontSize: "0.7rem", color: "var(--adm-text3, #999)", margin: "6px 0 0", lineHeight: 1.5 }}>
                  Se muestra en el ecommerce como una lista tipo &ldquo;Incluye&rdquo; debajo de la descripción. Escribe una línea por ítem; el texto entre paréntesis o tras &ldquo;-&rdquo; se ve como detalle.
                </p>
              </div>
              <div style={{ display: "flex", gap: 10, marginBottom: 14 }}>
                <div style={{ flex: 1 }}>
                  <label style={LBL}>{t("menu_price_edit")}</label>
                  <input type="number" value={ePrice} onChange={e => setEPrice(e.target.value)} style={INP} />
                </div>
                <div style={{ flex: 1 }}>
                  <label style={LBL}>Precio oferta <span style={{ fontWeight: 400, color: "var(--adm-text3)" }}>(se muestra tachado)</span></label>
                  <input type="number" value={eDiscountPrice} onChange={e => setEDiscountPrice(e.target.value)} placeholder="Opcional" style={INP} />
                </div>
              </div>
              {/* Precio para Uber Eats — solo si el local tiene la integración de Uber Eats.
                  Uber cobra comisión → normalmente el precio publicado en Uber es más alto. */}
              {uberEatsEnabled && (
                <div style={{ marginBottom: 14, padding: "12px 14px", borderRadius: 10, background: "rgba(0,0,0,0.03)", border: "1px solid var(--adm-card-border)" }}>
                  <label style={{ display: "block", fontSize: "0.78rem", fontWeight: 600, color: "var(--adm-text2)", marginBottom: 6 }}>🛵 Precio en Uber Eats <span style={{ fontWeight: 400, color: "var(--adm-text3)" }}>(opcional)</span></label>
                  <input type="number" inputMode="numeric" value={eUberPrice} onChange={e => setEUberPrice(e.target.value)} placeholder={`Normal: $${Number(ePrice || selectedDish.price || 0).toLocaleString("es-CL")}`} style={INP} />
                  <p style={{ margin: "6px 2px 0", fontSize: "0.72rem", color: "var(--adm-text3)", lineHeight: 1.4 }}>
                    Precio con el que se publica este plato en <strong>Uber Eats</strong> (al sincronizar el menú). Como Uber cobra comisión, suele ser más alto. Vacío = se publica con el precio normal. Se guarda con <strong>Guardar</strong> y aplica al <strong>sincronizar el menú con Uber Eats</strong>.
                  </p>
                </div>
              )}

              {/* Código Toteat (POS) */}
              <div style={{ marginBottom: 14 }}>
                <label style={LBL}>
                  Código Toteat (POS)
                  <span style={{ fontWeight: 400, color: "var(--adm-text3)", marginLeft: 4 }}>(para comandar a Toteat; vacío = sin código)</span>
                </label>
                <input type="text" value={eToteatCode} onChange={e => setEToteatCode(e.target.value)} placeholder="Ej: 10234" style={INP} />
              </div>

              {/* Visibilidad por días */}
              <div style={{ marginBottom: 20 }}>
                <label style={LBL}>
                  Mostrar solo estos días
                  <span style={{ fontWeight: 400, color: "var(--adm-text3)", marginLeft: 4 }}>(vacío = siempre)</span>
                </label>
                <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                  {["Dom","Lun","Mar","Mié","Jue","Vie","Sáb"].map((d, i) => {
                    const on = eDaysOfWeek.includes(i);
                    return (
                      <button key={i} type="button" onClick={() => setEDaysOfWeek(prev => on ? prev.filter(x => x !== i) : [...prev, i])} style={{ padding: "6px 12px", borderRadius: 8, border: on ? "1.5px solid rgba(244,166,35,0.4)" : "1.5px solid var(--adm-card-border)", cursor: "pointer", fontFamily: "var(--font-display)", fontSize: "0.75rem", fontWeight: 600, background: on ? "rgba(244,166,35,0.12)" : "transparent", color: on ? "#F4A623" : "var(--adm-text3)" }}>
                        {d}
                      </button>
                    );
                  })}
                  {eDaysOfWeek.length > 0 && (
                    <button type="button" onClick={() => setEDaysOfWeek([])} style={{ padding: "6px 10px", borderRadius: 8, border: "1.5px solid var(--adm-card-border)", cursor: "pointer", fontFamily: "var(--font-display)", fontSize: "0.72rem", background: "transparent", color: "var(--adm-text3)" }}>
                      Limpiar
                    </button>
                  )}
                </div>
                {eDaysOfWeek.length > 0 && (
                  <p style={{ fontFamily: "var(--font-display)", fontSize: "0.72rem", color: "#F4A623", marginTop: 6 }}>
                    Este plato solo aparece los {eDaysOfWeek.map(i => ["Dom","Lun","Mar","Mié","Jue","Vie","Sáb"][i]).join(", ")}
                  </p>
                )}
              </div>

              <div style={{ marginBottom: 24 }}>
                <label style={LBL}>{t("menu_diet_edit")}</label>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {DIET_OPTIONS.map(d => (
                    <button key={d.value} onClick={() => setEDiet(d.value)} style={{ padding: "6px 12px", borderRadius: 8, border: eDiet === d.value ? "1.5px solid rgba(74,222,128,0.3)" : "1.5px solid var(--adm-card-border)", cursor: "pointer", fontFamily: F, fontSize: "0.75rem", fontWeight: 600, background: eDiet === d.value ? "rgba(74,222,128,0.1)" : "transparent", color: eDiet === d.value ? "#4ade80" : "var(--adm-text3)" }}>
                      {d.icon} {d.label}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ marginBottom: 24 }}>
                <label style={LBL}>{t("menu_restrictions_edit")}</label>
                <p style={{ fontFamily: F, fontSize: "0.75rem", color: "var(--adm-text3)", margin: "0 0 8px", lineHeight: 1.45 }}>Se ajustan automáticamente al detectar alérgenos en la descripción. Si los desmarcas manualmente, respetamos tu decisión.</p>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  <button onClick={() => setESpicy(!eSpicy)} style={{ padding: "6px 12px", borderRadius: 8, border: eSpicy ? "1.5px solid rgba(232,85,48,0.3)" : "1.5px solid var(--adm-card-border)", cursor: "pointer", fontFamily: F, fontSize: "0.75rem", fontWeight: 600, background: eSpicy ? "rgba(232,85,48,0.1)" : "transparent", color: eSpicy ? "#e85530" : "var(--adm-text3)" }}>
                    🌶️ Picante
                  </button>
                  <button onClick={onUserToggleGlutenFree} style={{ padding: "6px 12px", borderRadius: 8, border: eGlutenFree ? "1.5px solid rgba(139,105,20,0.3)" : "1.5px solid var(--adm-card-border)", cursor: "pointer", fontFamily: F, fontSize: "0.75rem", fontWeight: 600, background: eGlutenFree ? "rgba(139,105,20,0.1)" : "transparent", color: eGlutenFree ? "#8B6914" : "var(--adm-text3)" }}>
                    🌾 Sin gluten
                  </button>
                  <button onClick={onUserToggleLactoseFree} style={{ padding: "6px 12px", borderRadius: 8, border: eLactoseFree ? "1.5px solid rgba(59,130,246,0.3)" : "1.5px solid var(--adm-card-border)", cursor: "pointer", fontFamily: F, fontSize: "0.75rem", fontWeight: 600, background: eLactoseFree ? "rgba(59,130,246,0.1)" : "transparent", color: eLactoseFree ? "#2563EB" : "var(--adm-text3)" }}>
                    🥛 Sin lactosa
                  </button>
                  <button onClick={onUserToggleSoyFree} style={{ padding: "6px 12px", borderRadius: 8, border: eSoyFree ? "1.5px solid rgba(16,185,129,0.3)" : "1.5px solid var(--adm-card-border)", cursor: "pointer", fontFamily: F, fontSize: "0.75rem", fontWeight: 600, background: eSoyFree ? "rgba(16,185,129,0.1)" : "transparent", color: eSoyFree ? "#059669" : "var(--adm-text3)" }}>
                    🫘 Sin soya
                  </button>
                  <button onClick={onUserToggleContainsNuts} style={{ padding: "6px 12px", borderRadius: 8, border: eContainsNuts ? "1.5px solid rgba(192,138,91,0.4)" : "1.5px solid var(--adm-card-border)", cursor: "pointer", fontFamily: F, fontSize: "0.75rem", fontWeight: 600, background: eContainsNuts ? "rgba(192,138,91,0.12)" : "transparent", color: eContainsNuts ? "#a06a3a" : "var(--adm-text3)" }}>
                    🥜 Contiene frutos secos
                  </button>
                </div>
              </div>

              {/* Ingredientes y alérgenos derivados — quitados temporalmente: simplificación del editor */}

              {/* Modificadores — inline management */}
              <div style={{ marginBottom: 24 }}>
                <label style={LBL}>{t("menu_modifiers_edit")}</label>

                {/* Assigned list with expandable preview */}
                {assignedTemplateIds.length > 0 && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 10 }}>
                    {assignedTemplateIds.map(id => {
                      const t = availableTemplates.find(at => at.id === id);
                      if (!t) return null;
                      const isExpanded = editModExpanded === id;
                      return (
                        <div key={id} style={{ background: "var(--adm-hover)", border: "1px solid var(--adm-card-border)", borderRadius: 10, overflow: "hidden" }}>
                          <div style={{ display: "flex", alignItems: "center", padding: "8px 12px", gap: 8 }}>
                            <button onClick={() => setEditModExpanded(isExpanded ? null : id)} style={{ flex: 1, background: "none", border: "none", cursor: "pointer", textAlign: "left", padding: 0, display: "flex", alignItems: "center", gap: 6 }}>
                              <span style={{ fontFamily: F, fontSize: "0.78rem", fontWeight: 600, color: "#F4A623" }}>{t.name}</span>
                              <span style={{ fontSize: "0.6rem", color: "var(--adm-text3)", transform: isExpanded ? "rotate(180deg)" : "rotate(0deg)", transition: "transform 0.2s" }}>▾</span>
                            </button>
                            <span onClick={async () => {
                              await fetch("/api/admin/modifier-templates", {
                                method: "PUT", headers: { "Content-Type": "application/json" },
                                body: JSON.stringify({ templateId: id, unassignDishId: selectedDish!.id }),
                              });
                              setAssignedTemplateIds(prev => prev.filter(x => x !== id));
                              if (editModExpanded === id) setEditModExpanded(null);
                            }} style={{ cursor: "pointer", fontSize: "0.6rem", color: "#ef4444", padding: "2px 6px", background: "rgba(239,68,68,0.06)", borderRadius: 4 }}>×</span>
                          </div>
                          {isExpanded && <InlineModifierEditor templateId={id} restaurantId={selectedRestaurantId!} />}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Add + Create row */}
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {availableTemplates.length > 0 && (
                    <div style={{ position: "relative" }}>
                      <button onClick={() => setEditModPickerOpen(!editModPickerOpen)} style={{ padding: "7px 14px", background: "var(--adm-hover)", border: "1px solid var(--adm-card-border)", borderRadius: 8, fontFamily: F, fontSize: "0.75rem", color: "var(--adm-text2)", cursor: "pointer" }}>
                        {t("menu_suggestions_add")}
                      </button>
                      {editModPickerOpen && (
                        <div style={{ position: "absolute", top: "100%", left: 0, marginTop: 4, background: "var(--adm-card)", border: "1px solid var(--adm-card-border)", borderRadius: 10, boxShadow: "0 8px 24px rgba(0,0,0,0.15)", zIndex: 100, width: 240, overflow: "hidden" }}>
                          <input
                            value={editModSearch} onChange={e => setEditModSearch(e.target.value)}
                            placeholder="Buscar..."
                            style={{ width: "100%", padding: "8px 12px", border: "none", borderBottom: "1px solid var(--adm-card-border)", background: "transparent", fontFamily: F, fontSize: "0.78rem", color: "var(--adm-text)", outline: "none", boxSizing: "border-box" }}
                            autoFocus
                          />
                          <div style={{ maxHeight: 160, overflowY: "auto" }}>
                            {availableTemplates
                              .filter(t => !assignedTemplateIds.includes(t.id) && (!editModSearch || norm(t.name).includes(norm(editModSearch))))
                              .map(t => (
                                <button key={t.id} onClick={async () => {
                                  await fetch("/api/admin/modifier-templates", {
                                    method: "PUT", headers: { "Content-Type": "application/json" },
                                    body: JSON.stringify({ templateId: t.id, assignDishId: selectedDish!.id }),
                                  });
                                  setAssignedTemplateIds(prev => [...prev, t.id]);
                                  setEditModPickerOpen(false);
                                  setEditModSearch("");
                                }} style={{ display: "block", width: "100%", padding: "8px 12px", background: "none", border: "none", borderBottom: "1px solid var(--adm-card-border)", textAlign: "left", cursor: "pointer", fontFamily: F, fontSize: "0.78rem", color: "var(--adm-text)" }}>
                                  {t.name}
                                </button>
                              ))}
                            {availableTemplates.filter(t => !assignedTemplateIds.includes(t.id) && (!editModSearch || norm(t.name).includes(norm(editModSearch)))).length === 0 && (
                              <p style={{ fontFamily: F, fontSize: "0.72rem", color: "var(--adm-text3)", textAlign: "center", padding: 10, margin: 0 }}>{t("menu_no_results")}</p>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                  {editModQuickCreating ? (
                    <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                      <input value={editModQuickName} onChange={e => setEditModQuickName(e.target.value)} placeholder="Ej: Extras, Acompañamiento..." onKeyDown={async (e) => {
                        if (e.key !== "Enter" || !editModQuickName.trim() || !selectedRestaurantId || !selectedDish) return;
                        const res = await fetch("/api/admin/modifier-templates", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: selectedRestaurantId, name: editModQuickName.trim() }) });
                        const t = await res.json();
                        if (res.ok) {
                          setAvailableTemplates(prev => [...prev, { id: t.id, name: t.name }]);
                          await fetch("/api/admin/modifier-templates", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ templateId: t.id, assignDishId: selectedDish.id }) });
                          setAssignedTemplateIds(prev => [...prev, t.id]);
                          setEditModQuickName(""); setEditModQuickCreating(false);
                          setEditModExpanded(t.id);
                        }
                      }} style={{ padding: "7px 10px", background: "var(--adm-input)", border: "1px solid var(--adm-card-border)", borderRadius: 8, fontFamily: F, fontSize: "0.75rem", color: "var(--adm-text)", outline: "none", width: 170 }} autoFocus />
                      <button onClick={async () => {
                        if (!editModQuickName.trim() || !selectedRestaurantId || !selectedDish) return;
                        const res = await fetch("/api/admin/modifier-templates", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: selectedRestaurantId, name: editModQuickName.trim() }) });
                        const t = await res.json();
                        if (res.ok) {
                          setAvailableTemplates(prev => [...prev, { id: t.id, name: t.name }]);
                          await fetch("/api/admin/modifier-templates", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ templateId: t.id, assignDishId: selectedDish.id }) });
                          setAssignedTemplateIds(prev => [...prev, t.id]);
                          setEditModQuickName(""); setEditModQuickCreating(false);
                          setEditModExpanded(t.id);
                        }
                      }} disabled={!editModQuickName.trim()} style={{ padding: "7px 12px", background: "#F4A623", color: "white", border: "none", borderRadius: 8, fontFamily: F, fontSize: "0.72rem", fontWeight: 700, cursor: "pointer", opacity: !editModQuickName.trim() ? 0.5 : 1 }}>{t("menu_create_modifier")}</button>
                      <button onClick={() => { setEditModQuickCreating(false); setEditModQuickName(""); }} style={{ padding: "5px 8px", background: "none", border: "none", color: "var(--adm-text3)", cursor: "pointer", fontSize: "0.7rem" }}>×</button>
                    </div>
                  ) : (
                    <button onClick={() => setEditModQuickCreating(true)} style={{ padding: "7px 14px", background: "#F4A623", color: "white", border: "none", borderRadius: 8, fontFamily: F, fontSize: "0.75rem", fontWeight: 600, cursor: "pointer" }}>
                      {t("menu_create_new")}
                    </button>
                  )}
                </div>
              </div>


              {/* Sugerencias — "Va bien con" */}
              <DishSuggestionsEditor dishId={selectedDish.id} allDishes={dishes} />

              {/* Traducciones — PREMIUM only */}
              {selectedRestaurantId && (
                <PlanGate feature="multilang" plan={activePlan} blur={false}>
                  <DishTranslationsEditor dishId={selectedDish.id} restaurantId={selectedRestaurantId} />
                </PlanGate>
              )}

              {ecommerceEnabled && (
                <div style={{ marginBottom: 16, padding: 14, borderRadius: 12, border: `1px solid ${selectedDish.appOnly ? "rgba(99,102,241,0.4)" : "var(--adm-card-border)"}`, background: selectedDish.appOnly ? "rgba(99,102,241,0.08)" : "transparent" }}>
                  <button onClick={() => toggleDishAppOnly(selectedDish)} style={{ padding: "14px", borderRadius: 10, border: "none", cursor: "pointer", fontFamily: F, fontSize: "0.9rem", fontWeight: 700, background: selectedDish.appOnly ? "#6366f1" : "rgba(99,102,241,0.12)", color: selectedDish.appOnly ? "white" : "#6366f1", display: "flex", alignItems: "center", justifyContent: "center", gap: 8, width: "100%" }}>
                    <Smartphone size={17} />
                    {selectedDish.appOnly ? "✓ Solo en la app — toca para mostrarlo en todos lados" : "📲 Disponible solo en la app"}
                  </button>
                  <p style={{ margin: "8px 2px 0", fontSize: "0.76rem", color: "var(--adm-text3)", lineHeight: 1.45 }}>
                    {selectedDish.appOnly ? "Este producto solo aparece y se puede pedir desde la app. Queda oculto en todos lados: web del Ecommerce, carta QR y Pedidos por WhatsApp." : "Si lo activas, el producto será exclusivo de la app: oculto en la web del Ecommerce, la carta QR y Pedidos por WhatsApp. Se guarda al instante."}
                  </p>
                  {/* Precio exclusivo en la app — solo para productos que NO son solo-app */}
                  {!selectedDish.appOnly && (
                    <div style={{ marginTop: 14, paddingTop: 14, borderTop: "1px solid rgba(99,102,241,0.2)" }}>
                      <label style={{ display: "block", fontSize: "0.78rem", fontWeight: 600, color: "var(--adm-text2)", marginBottom: 6 }}>💲 Precio exclusivo en la app <span style={{ fontWeight: 400, color: "var(--adm-text3)" }}>(opcional)</span></label>
                      <input type="number" inputMode="numeric" value={eAppPrice} onChange={e => setEAppPrice(e.target.value)} placeholder={`Normal: $${Number(ePrice || selectedDish.price || 0).toLocaleString("es-CL")}`} style={INP} />
                      <p style={{ margin: "6px 2px 0", fontSize: "0.72rem", color: "var(--adm-text3)", lineHeight: 1.4 }}>
                        Si lo defines, al pedir <strong>desde la app</strong> este producto cuesta ese precio (reemplaza oferta y happy hour). En la web sigue con su precio normal. Vacío = sin precio especial. Se guarda con <strong>Guardar</strong>.
                      </p>
                    </div>
                  )}
                </div>
              )}
              <div style={{ display: "flex", gap: 8 }}>
                <button onClick={saveDishEdit} disabled={saving || !eName || !ePrice} style={{ flex: 1, padding: "10px", background: "#F4A623", color: "white", border: "none", borderRadius: 10, fontFamily: F, fontSize: "0.82rem", fontWeight: 700, cursor: "pointer", opacity: saving ? 0.5 : 1 }}>{saving ? t("saving") : t("save")}</button>
                <button onClick={() => setEditMode(false)} style={{ flex: 1, padding: "10px", background: "none", border: "1px solid var(--adm-card-border)", borderRadius: 10, color: "var(--adm-text2)", fontFamily: F, fontSize: "0.82rem", cursor: "pointer" }}>{t("promo_cancel")}</button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div style={{ maxWidth: 800 }}>
      <div className="adm-flex-wrap" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16, gap: 10 }}>
        <div>
          <h1 style={{ fontFamily: F, fontSize: "1.2rem", fontWeight: 700, color: "var(--adm-text)", margin: 0, display: "flex", alignItems: "center", gap: 8 }}><UtensilsCrossed size={20} color="var(--adm-text3)" /> {t("menu_my_menu")}</h1>
          <p style={{ fontFamily: F, fontSize: "0.78rem", color: "var(--adm-text3)", margin: "4px 0 0" }}>{filtered.length} productos · {categories.length} categorías</p>
        </div>
      </div>

      {/* Tabs — pill style. Multi-Menú ya no es tab: vive en el sidebar (Carta QR).
          Al entrar a esa vista (?tab=multimenu) se oculta la barra de tabs. */}
      {menuTab !== "multimenu" && (
      <div style={{ display: "flex", gap: 6, marginBottom: 20, overflowX: "auto", scrollbarWidth: "none" as any, alignItems: "center" }}>
        {([
          { key: "productos" as const, label: t("menu_products_tab") },
          { key: "categorias" as const, label: t("menu_categories_tab") },
          { key: "ofertas" as const, label: "Ofertas" },
          { key: "precios" as const, label: "Tabla de precios" },
          { key: "modificadores" as const, label: t("menu_modifiers_tab") },
          { key: "horarios" as const, label: t("menu_schedules_tab") },
        ]).map(tab => (
          <button key={tab.key} onClick={() => handleTabChange(tab.key)} style={{
            padding: "8px 14px", borderRadius: 999, cursor: "pointer",
            fontFamily: F, fontSize: "13px", fontWeight: menuTab === tab.key ? 600 : 500, whiteSpace: "nowrap", flexShrink: 0,
            background: menuTab === tab.key ? "var(--adm-card-border)" : "transparent",
            border: menuTab === tab.key ? "1px solid transparent" : "1px solid var(--adm-card-border)",
            color: menuTab === tab.key ? "var(--adm-text)" : "var(--adm-text2)",
          }}>{tab.label}</button>
        ))}
      </div>
      )}


      {/* Multi-menu group selector */}
      {isMultiMenu && (menuTab === "productos" || menuTab === "categorias") && (
        <div style={{ marginBottom: 14 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 6 }}>
            <span style={{ fontFamily: F, fontSize: "11px", fontWeight: 600, color: "var(--adm-text3)", textTransform: "uppercase", letterSpacing: "0.5px" }}>Multi-Carta</span>
          </div>
          <div style={{ display: "flex", gap: 6, overflowX: "auto", scrollbarWidth: "none" as any }}>
            {[{ id: null as string | null, name: t("menu_all_multimenu") }, ...menuGroups.map(g => ({ id: g.id as string | null, name: g.name }))].map(item => {
              const isActive = item.id === null ? activeMenuGroupId === null : activeMenuGroupId === item.id;
              return (
                <button
                  key={item.id || "__all__"}
                  onClick={() => setActiveMenuGroupId(item.id)}
                  style={{
                    padding: "6px 14px", borderRadius: 999,
                    border: "none",
                    cursor: "pointer", fontFamily: F, fontSize: "12px", fontWeight: isActive ? 700 : 500,
                    whiteSpace: "nowrap", flexShrink: 0,
                    background: isActive ? "#F4A623" : "var(--adm-input, rgba(0,0,0,0.06))",
                    color: isActive ? "#fff" : "var(--adm-text2)",
                    outline: isActive ? "2px solid #F4A623" : "none",
                    outlineOffset: isActive ? "-2px" : undefined,
                  }}
                >
                  {item.name}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {menuTab === "productos" && (<>
      {/* Import banner — waits for fetch, shows X to dismiss with pulse animation on Importar btn */}
      {importBannerReady && !importBannerDismissed && (
        <div style={{
          display: "flex", alignItems: "center", gap: 14, padding: "16px 18px", marginBottom: 14,
          background: "var(--adm-card)", border: "1px solid var(--adm-accent)",
          borderRadius: 16, boxShadow: "0 2px 12px rgba(244,166,35,.08)", position: "relative",
          animation: "fadeSlideIn .3s ease",
        }}>
          <button onClick={(e) => {
            e.stopPropagation();
            setImportBannerDismissed(true);
            localStorage.setItem("import-banner-dismissed", "true");
            setImportBtnPulse(true);
            setTimeout(() => setImportBtnPulse(false), 2000);
          }} style={{
            position: "absolute", top: 8, right: 10, background: "none", border: "none",
            color: "var(--adm-text3)", cursor: "pointer", fontSize: 16, lineHeight: 1, padding: 4, zIndex: 1,
          }}>✕</button>
          <div onClick={() => setShowImportModal(true)} style={{ display: "flex", alignItems: "center", gap: 14, flex: 1, cursor: "pointer" }}>
            <div style={{ width: 44, height: 44, minWidth: 44, borderRadius: 14, background: "rgba(244,166,35,.12)", display: "grid", placeItems: "center" }}>
              <FileUp size={22} color={GOLD} />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontFamily: F, fontSize: "0.9rem", fontWeight: 700, color: "var(--adm-text)", marginBottom: 2 }}>
                {t("menu_import_banner_title")}
              </div>
              <div style={{ fontFamily: F, fontSize: "0.78rem", color: "var(--adm-text3)", lineHeight: 1.4 }}>
                {t("menu_import_banner_desc")}
              </div>
            </div>
            <div style={{ fontFamily: F, fontSize: "0.82rem", fontWeight: 700, color: GOLD, whiteSpace: "nowrap", flexShrink: 0 }}>
              {t("menu_import_banner_cta")}
            </div>
          </div>
        </div>
      )}

      {/* Search + Nuevo (desktop) */}
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
        <div style={{ position: "relative", flex: 1, minWidth: 0 }}>
          <Search size={16} style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "#999", pointerEvents: "none" }} />
          <input
            placeholder={t("menu_search_dish")}
            value={search}
            onChange={e => setSearch(e.target.value)}
            style={{ width: "100%", padding: "10px 14px 10px 36px", paddingRight: search ? 36 : 14, background: "var(--adm-input)", border: "none", borderRadius: 10, color: "var(--adm-text)", fontFamily: F, fontSize: "13px", outline: "none", boxSizing: "border-box" }}
          />
          {search && (
            <button onClick={() => setSearch("")} style={{ position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)", background: "none", border: "none", cursor: "pointer", color: "#999", fontSize: "0.85rem", padding: 2 }}>✕</button>
          )}
        </div>
        {!creatingDish && (
          <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
            <button
              onClick={() => setShowImportModal(true)}
              title="Importar carta existente"
              style={{
                padding: "10px 14px", background: importBtnPulse ? GOLD : "var(--adm-input)",
                color: importBtnPulse ? "#fff" : "var(--adm-text2)",
                border: `1px solid ${importBtnPulse ? GOLD : "var(--adm-card-border)"}`,
                borderRadius: 10, fontFamily: F, fontSize: "13px", fontWeight: 600, cursor: "pointer",
                whiteSpace: "nowrap", display: "flex", alignItems: "center", gap: 6,
                animation: importBtnPulse ? "importPulse 0.5s ease 3" : "none",
                transition: "all .3s ease",
              }}
            >
              <FileUp size={14} /> {t("menu_import_btn")}
            </button>
            <button
              onClick={() => { setCreatingDish(true); setNewDishCatId(categories[0]?.id || ""); }}
              style={{ padding: "10px 18px", background: "#F4A623", color: "white", border: "none", borderRadius: 10, fontFamily: F, fontSize: "0.85rem", fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap", flexShrink: 0 }}
            >
              {t("menu_add_btn")}
            </button>
          </div>
        )}
      </div>
      {/* Filters — all in one horizontal scroll */}
      <div style={{ position: "relative", marginBottom: creatingDish ? 10 : 16 }}>
        <div className="adm-filter-chips" style={{ display: "flex", gap: 8, overflowX: "auto", scrollbarWidth: "none" as any, paddingRight: 24, flexWrap: "nowrap" }}>
          <div style={{ position: "relative", flexShrink: 0 }}>
            <select
              value={dietFilter}
              onChange={e => setDietFilter(e.target.value)}
              style={{ appearance: "none", WebkitAppearance: "none", padding: "8px 28px 8px 12px", borderRadius: 999, border: "none", cursor: "pointer", fontFamily: F, fontSize: "12px", fontWeight: 500, background: dietFilter !== "all" ? "var(--adm-accent)" : "var(--adm-input)", color: dietFilter !== "all" ? "#fff" : "var(--adm-text)", outline: "none" }}
            >
              <option value="all">{t("menu_filter_all_types")}</option>
              {DIET_OPTIONS.map(d => <option key={d.value} value={d.value}>{d.icon} {d.label}</option>)}
            </select>
            <span style={{ position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)", fontSize: "8px", color: dietFilter !== "all" ? "#fff" : "#888", pointerEvents: "none" }}>▼</span>
          </div>
          <div style={{ position: "relative", flexShrink: 0 }}>
            <select
              value={catFilter}
              onChange={e => setCatFilter(e.target.value)}
              style={{ appearance: "none", WebkitAppearance: "none", padding: "8px 28px 8px 12px", borderRadius: 999, border: "none", cursor: "pointer", fontFamily: F, fontSize: "12px", fontWeight: 500, background: catFilter !== "all" ? "var(--adm-accent)" : "var(--adm-input)", color: catFilter !== "all" ? "#fff" : "var(--adm-text)", outline: "none" }}
            >
              <option value="all">{t("menu_filter_all_categories")}</option>
              {menuFilteredCategories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <span style={{ position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)", fontSize: "8px", color: catFilter !== "all" ? "#fff" : "#888", pointerEvents: "none" }}>▼</span>
          </div>
          {/* Visibility filter */}
          {(() => {
            const hiddenCount = dishes.filter(d => !d.isActive).length;
            return hiddenCount > 0 ? (
              <button
                onClick={() => setVisibilityFilter(v => v === "hidden" ? "all" : "hidden")}
                style={{
                  padding: "8px 12px", borderRadius: 999, border: "none", cursor: "pointer", fontFamily: F,
                  fontSize: "12px", fontWeight: 500, whiteSpace: "nowrap", flexShrink: 0,
                  background: visibilityFilter === "hidden" ? "rgba(220,80,40,0.15)" : "var(--adm-input)",
                  color: visibilityFilter === "hidden" ? "#dc5028" : "var(--adm-text2)",
                }}
              >
                <EyeOff size={12} style={{ display: "inline", verticalAlign: "-2px", marginRight: 4 }} />
                {t("menu_hidden_count").replace("{n}", String(hiddenCount))}
              </button>
            ) : null;
          })()}
          {/* Blocked-from-ordering filter */}
          {(() => {
            const blockedCount = dishes.filter(d => d.hideFromOrdering).length;
            return blockedCount > 0 ? (
              <button
                onClick={() => setVisibilityFilter(v => v === "blocked" ? "all" : "blocked")}
                style={{
                  padding: "8px 12px", borderRadius: 999, border: "none", cursor: "pointer", fontFamily: F,
                  fontSize: "12px", fontWeight: 500, whiteSpace: "nowrap", flexShrink: 0,
                  background: visibilityFilter === "blocked" ? "rgba(255,107,107,0.15)" : "var(--adm-input)",
                  color: visibilityFilter === "blocked" ? "#ff6b6b" : "var(--adm-text2)",
                }}
              >
                <ShoppingCart size={12} style={{ display: "inline", verticalAlign: "-2px", marginRight: 4 }} />
                {blockedCount} bloqueados online
              </button>
            ) : null;
          })()}
          {/* Separator */}
          <div style={{ width: 1, height: 24, background: "var(--adm-card-border)", flexShrink: 0, alignSelf: "center" }} />
          <button onClick={() => setSpicyFilter(!spicyFilter)} style={{ padding: "8px 12px", borderRadius: 999, border: "none", cursor: "pointer", fontFamily: F, fontSize: "12px", fontWeight: 500, whiteSpace: "nowrap", flexShrink: 0, background: spicyFilter ? "rgba(232,85,48,0.15)" : "var(--adm-input)", color: spicyFilter ? "#e85530" : "var(--adm-text2)" }}>
            🌶️ Picante
          </button>
          <button onClick={() => setGlutenFreeFilter(!glutenFreeFilter)} style={{ padding: "8px 12px", borderRadius: 999, border: "none", cursor: "pointer", fontFamily: F, fontSize: "12px", fontWeight: 500, whiteSpace: "nowrap", flexShrink: 0, background: glutenFreeFilter ? "rgba(139,105,20,0.15)" : "var(--adm-input)", color: glutenFreeFilter ? "#8B6914" : "var(--adm-text2)" }}>
            🌾 Sin gluten
          </button>
          <button onClick={() => setLactoseFreeFilter(!lactoseFreeFilter)} style={{ padding: "8px 12px", borderRadius: 999, border: "none", cursor: "pointer", fontFamily: F, fontSize: "12px", fontWeight: 500, whiteSpace: "nowrap", flexShrink: 0, background: lactoseFreeFilter ? "rgba(59,130,246,0.15)" : "var(--adm-input)", color: lactoseFreeFilter ? "#2563EB" : "var(--adm-text2)" }}>
            🥛 Sin lactosa
          </button>
          <button onClick={() => setSoyFreeFilter(!soyFreeFilter)} style={{ padding: "8px 12px", borderRadius: 999, border: "none", cursor: "pointer", fontFamily: F, fontSize: "12px", fontWeight: 500, whiteSpace: "nowrap", flexShrink: 0, background: soyFreeFilter ? "rgba(16,185,129,0.15)" : "var(--adm-input)", color: soyFreeFilter ? "#059669" : "var(--adm-text2)" }}>
            🫘 Sin soya
          </button>
          <button onClick={() => setNutsFilter(!nutsFilter)} style={{ padding: "8px 12px", borderRadius: 999, border: "none", cursor: "pointer", fontFamily: F, fontSize: "12px", fontWeight: 500, whiteSpace: "nowrap", flexShrink: 0, background: nutsFilter ? "rgba(160,106,58,0.15)" : "var(--adm-input)", color: nutsFilter ? "#a06a3a" : "var(--adm-text2)" }}>
            🥜 Frutos secos
          </button>
        </div>
        <div style={{ position: "absolute", top: 0, right: 0, width: 24, height: "100%", background: "linear-gradient(to right, transparent, var(--adm-bg, #0e0e0e))", pointerEvents: "none" }} />
      </div>

      {/* Bulk actions bar */}
      {bulkSelected.size > 0 && (
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", background: "rgba(244,166,35,0.06)", border: "1px solid rgba(244,166,35,0.15)", borderRadius: 10, marginBottom: 14, flexWrap: "wrap" }}>
          <span style={{ fontFamily: F, fontSize: "0.78rem", fontWeight: 600, color: "var(--adm-text)" }}>{bulkSelected.size > 1 ? t("menu_bulk_selected_plural").replace("{n}", String(bulkSelected.size)) : t("menu_bulk_selected").replace("{n}", String(bulkSelected.size))}</span>
          <select value={bulkAction} onChange={e => { setBulkAction(e.target.value); setBulkActionValue(""); }} style={{ padding: "6px 10px", background: "var(--adm-card)", border: "1px solid var(--adm-card-border)", borderRadius: 8, fontFamily: F, fontSize: "0.75rem", color: "var(--adm-text)", outline: "none" }}>
            <option value="">{t("menu_bulk_action_placeholder")}</option>
            <option value="hide">{t("menu_bulk_hide")}</option>
            <option value="show">{t("menu_bulk_show")}</option>
            <option value="diet">{t("menu_bulk_diet")}</option>
            <option value="category">{t("menu_bulk_category")}</option>
            <option value="addCharacteristic">{t("menu_bulk_add_char")}</option>
            <option value="removeCharacteristic">{t("menu_bulk_remove_char")}</option>
            <option value="delete">{t("menu_bulk_delete")}</option>
          </select>
          {bulkAction === "diet" && (
            <select value={bulkActionValue} onChange={e => setBulkActionValue(e.target.value)} style={{ padding: "6px 10px", background: "var(--adm-card)", border: "1px solid var(--adm-card-border)", borderRadius: 8, fontFamily: F, fontSize: "0.75rem", color: "var(--adm-text)", outline: "none" }}>
              <option value="">{t("menu_bulk_select")}</option>
              {DIET_OPTIONS.map(d => <option key={d.value} value={d.value}>{d.icon} {d.label}</option>)}
            </select>
          )}
          {bulkAction === "category" && (
            <select value={bulkActionValue} onChange={e => setBulkActionValue(e.target.value)} style={{ padding: "6px 10px", background: "var(--adm-card)", border: "1px solid var(--adm-card-border)", borderRadius: 8, fontFamily: F, fontSize: "0.75rem", color: "var(--adm-text)", outline: "none" }}>
              <option value="">{t("menu_bulk_select")}</option>
              {menuFilteredCategories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          )}
          {(bulkAction === "addCharacteristic" || bulkAction === "removeCharacteristic") && (
            <select value={bulkActionValue} onChange={e => setBulkActionValue(e.target.value)} style={{ padding: "6px 10px", background: "var(--adm-card)", border: "1px solid var(--adm-card-border)", borderRadius: 8, fontFamily: F, fontSize: "0.75rem", color: "var(--adm-text)", outline: "none" }}>
              <option value="">{t("menu_bulk_select_char")}</option>
              <option value="isSpicy">🌶️ Picante</option>
              <option value="isGlutenFree">🌾 Sin gluten</option>
              <option value="isLactoseFree">🥛 Sin lactosa</option>
              <option value="isSoyFree">🫘 Sin soya</option>
              <option value="containsNuts">🥜 Contiene frutos secos</option>
            </select>
          )}
          <button
            onClick={executeBulkAction}
            disabled={!bulkAction || ((bulkAction === "diet" || bulkAction === "category" || bulkAction === "addCharacteristic" || bulkAction === "removeCharacteristic") && !bulkActionValue) || bulkProcessing}
            style={{ padding: "6px 14px", background: bulkAction === "delete" ? "#ef4444" : "#F4A623", color: "#fff", border: "none", borderRadius: 8, fontFamily: F, fontSize: "0.75rem", fontWeight: 700, cursor: "pointer", opacity: (!bulkAction || ((bulkAction === "diet" || bulkAction === "category" || bulkAction === "addCharacteristic" || bulkAction === "removeCharacteristic") && !bulkActionValue) || bulkProcessing) ? 0.5 : 1 }}
          >
            {bulkProcessing ? t("menu_bulk_applying") : t("menu_bulk_apply")}
          </button>
          <button onClick={() => { setBulkSelected(new Set()); setBulkAction(""); setBulkActionValue(""); }} style={{ padding: "6px 10px", background: "none", border: "1px solid var(--adm-card-border)", borderRadius: 8, fontFamily: F, fontSize: "0.75rem", color: "var(--adm-text3)", cursor: "pointer" }}>{t("menu_bulk_cancel")}</button>
        </div>
      )}

      {/* Create dish form */}
      {creatingDish && (
        <div style={{ background: "var(--adm-card)", border: "1px solid var(--adm-card-border)", borderRadius: 14, padding: 16, marginBottom: 20 }}>
          <h3 style={{ fontFamily: F, fontSize: "0.85rem", fontWeight: 700, color: "var(--adm-text)", margin: "0 0 12px" }}>{t("menu_new_product")}</h3>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div>
              <label style={{ fontFamily: F, fontSize: "0.68rem", color: "var(--adm-text3)", textTransform: "uppercase", letterSpacing: "0.08em", display: "block", marginBottom: 4 }}>{t("menu_name_label")}</label>
              <input value={newDishName} onChange={e => setNewDishName(e.target.value)} placeholder="Ej: Roll de Salmón" style={{ width: "100%", padding: "10px 12px", background: "var(--adm-input)", border: "1px solid var(--adm-card-border)", borderRadius: 8, color: "var(--adm-text)", fontFamily: F, fontSize: "0.85rem", outline: "none", boxSizing: "border-box" }} autoFocus />
            </div>
            <div style={{ display: "flex", gap: 10 }}>
              <div style={{ flex: 1 }}>
                <label style={{ fontFamily: F, fontSize: "0.68rem", color: "var(--adm-text3)", textTransform: "uppercase", letterSpacing: "0.08em", display: "block", marginBottom: 4 }}>{t("menu_price_label")}</label>
                <input type="number" value={newDishPrice} onChange={e => setNewDishPrice(e.target.value)} placeholder="5990" style={{ width: "100%", padding: "10px 12px", background: "var(--adm-input)", border: "1px solid var(--adm-card-border)", borderRadius: 8, color: "var(--adm-text)", fontFamily: F, fontSize: "0.85rem", outline: "none", boxSizing: "border-box" }} />
              </div>
              <div style={{ flex: 1 }}>
                <label style={{ fontFamily: F, fontSize: "0.68rem", color: "var(--adm-text3)", textTransform: "uppercase", letterSpacing: "0.08em", display: "block", marginBottom: 4 }}>{t("menu_category_label")}</label>
                <select value={newDishCatId} onChange={e => setNewDishCatId(e.target.value)} style={{ width: "100%", padding: "10px 12px", background: "var(--adm-input)", border: "1px solid var(--adm-card-border)", borderRadius: 8, color: "var(--adm-text)", fontFamily: F, fontSize: "0.82rem", outline: "none", boxSizing: "border-box", cursor: "pointer" }}>
                  {menuFilteredCategories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
            </div>
            <div>
              <label style={{ fontFamily: F, fontSize: "0.68rem", color: "var(--adm-text3)", textTransform: "uppercase", letterSpacing: "0.08em", display: "block", marginBottom: 4 }}>{t("menu_diet_label")}</label>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {DIET_OPTIONS.map(d => (
                  <button key={d.value} type="button" onClick={() => setNewDishDiet(d.value)} style={{ padding: "6px 12px", borderRadius: 8, border: newDishDiet === d.value ? "1.5px solid rgba(74,222,128,0.3)" : "1.5px solid var(--adm-card-border)", cursor: "pointer", fontFamily: F, fontSize: "0.75rem", fontWeight: 600, background: newDishDiet === d.value ? "rgba(74,222,128,0.1)" : "transparent", color: newDishDiet === d.value ? "#4ade80" : "var(--adm-text3)" }}>
                    {d.icon} {d.label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label style={{ fontFamily: F, fontSize: "0.68rem", color: "var(--adm-text3)", textTransform: "uppercase", letterSpacing: "0.08em", display: "block", marginBottom: 4 }}>{t("menu_desc_label")}</label>
              <textarea value={newDishDesc} onChange={e => setNewDishDesc(e.target.value)} placeholder="Ej: Salmón fresco sobre arroz con palta, togarashi y salsa ponzu" rows={2} style={{ width: "100%", padding: "10px 12px", background: "var(--adm-input)", border: "1px solid var(--adm-card-border)", borderRadius: 8, color: "var(--adm-text)", fontFamily: F, fontSize: "0.85rem", outline: "none", boxSizing: "border-box" as const, resize: "vertical" }} />
            </div>
            <div>
              <label style={{ fontFamily: F, fontSize: "0.68rem", color: "var(--adm-text3)", textTransform: "uppercase", letterSpacing: "0.08em", display: "block", marginBottom: 4 }}>{t("menu_photo_label")}</label>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                {newDishPhoto && <img src={newDishPhoto} alt="" style={{ width: 48, height: 48, borderRadius: 8, objectFit: "cover" }} />}
                <label style={{ padding: "8px 14px", background: "var(--adm-input)", border: "1px solid var(--adm-card-border)", borderRadius: 8, fontFamily: F, fontSize: "0.78rem", color: "var(--adm-text2)", cursor: "pointer" }}>
                  {newDishPhotoUploading ? t("menu_uploading_photo") : newDishPhoto ? t("menu_change_photo") : t("menu_upload_photo")}
                  <input type="file" accept="image/*" style={{ display: "none" }} onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    setNewDishPhotoUploading(true);
                    let uploadFile: File | Blob = file;
                    if (file.size > 4 * 1024 * 1024) {
                      const img = new window.Image();
                      const url = URL.createObjectURL(file);
                      await new Promise<void>((r) => { img.onload = () => r(); img.src = url; });
                      const canvas = document.createElement("canvas");
                      const MAX = 2400;
                      let w = img.width, h = img.height;
                      if (w > MAX || h > MAX) { const ratio = Math.min(MAX / w, MAX / h); w = Math.round(w * ratio); h = Math.round(h * ratio); }
                      canvas.width = w; canvas.height = h;
                      canvas.getContext("2d")!.drawImage(img, 0, 0, w, h);
                      URL.revokeObjectURL(url);
                      uploadFile = await new Promise<Blob>((r) => canvas.toBlob((b) => r(b!), "image/webp", 0.99));
                    }
                    const fd = new FormData();
                    fd.append("file", uploadFile, file.name);
                    fd.append("localId", selectedRestaurantId || "");
                    fd.append("dishName", newDishName || "plato");
                    const res = await fetch("/api/admin/upload-dish-image", { method: "POST", body: fd });
                    const data = await res.json();
                    if (data.url) { setNewDishPhoto(data.url); setNewDishPhotoError(""); }
                    else setNewDishPhotoError(data.error || "Error al subir foto");
                    setNewDishPhotoUploading(false);
                  }} />
                </label>
                {newDishPhoto && <button onClick={() => setNewDishPhoto("")} style={{ padding: "4px 8px", background: "rgba(239,68,68,0.06)", border: "none", borderRadius: 6, fontFamily: F, fontSize: "0.68rem", color: "#ef4444", cursor: "pointer" }}>×</button>}
                {newDishPhotoError && <p style={{ fontFamily: F, fontSize: "0.75rem", color: "#ef4444", margin: "4px 0 0" }}>{newDishPhotoError}</p>}
              </div>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button onClick={createDish} disabled={dishSaving || newDishPhotoUploading || !newDishName.trim() || !newDishPrice || !newDishCatId} style={{ flex: 1, padding: "10px", background: "#F4A623", color: "white", border: "none", borderRadius: 10, fontFamily: F, fontSize: "0.82rem", fontWeight: 700, cursor: "pointer", opacity: (dishSaving || newDishPhotoUploading || !newDishName.trim() || !newDishPrice) ? 0.5 : 1 }}>{newDishPhotoUploading ? t("menu_uploading_photo_long") : dishSaving ? t("menu_creating") : t("menu_create_dish")}</button>
              <button onClick={() => { setCreatingDish(false); setNewDishName(""); setNewDishPrice(""); setNewDishDesc(""); setNewDishPhoto(""); setNewDishPhotoError(""); }} style={{ padding: "10px 16px", background: "none", border: "1px solid var(--adm-card-border)", borderRadius: 10, color: "var(--adm-text2)", fontFamily: F, fontSize: "0.82rem", cursor: "pointer" }}>{t("promo_cancel")}</button>
            </div>
          </div>
        </div>
      )}

      {dishCreatedMsg && (
        <div style={{ padding: "10px 14px", background: dishCreatedMsg.startsWith("Error") ? "rgba(239,68,68,0.08)" : "rgba(22,163,74,0.08)", border: `1px solid ${dishCreatedMsg.startsWith("Error") ? "rgba(239,68,68,0.2)" : "rgba(22,163,74,0.15)"}`, borderRadius: 10, marginBottom: 12, display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ fontSize: "0.85rem" }}>{dishCreatedMsg.startsWith("Error") ? "✗" : "✓"}</span>
          <span style={{ fontFamily: F, fontSize: "0.78rem", color: dishCreatedMsg.startsWith("Error") ? "#ef4444" : "#16a34a" }}>{dishCreatedMsg}</span>
        </div>
      )}

      {allergenToast && (
        <div style={{ position: "fixed", bottom: 20, left: "50%", transform: "translateX(-50%)", padding: "10px 16px", background: "#fef9e7", border: "1px solid rgba(244,166,35,0.4)", borderRadius: 10, display: "flex", alignItems: "center", gap: 8, boxShadow: "0 4px 12px rgba(0,0,0,0.1)", zIndex: 200 }}>
          <span style={{ fontSize: "0.95rem" }}>🪄</span>
          <span style={{ fontFamily: F, fontSize: "0.78rem", color: "#854f0b" }}>{allergenToast}</span>
        </div>
      )}

      {loading ? (
        <SkeletonLoading type="list" />
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {paginated.length > 0 && (() => {
            const hasFilters = !!search || catFilter !== "all" || dietFilter !== "all" || visibilityFilter !== "all" || spicyFilter || glutenFreeFilter || lactoseFreeFilter || soyFreeFilter || nutsFilter;
            const allFilteredSelected = filtered.length > 0 && filtered.every(d => bulkSelected.has(d.id));
            const moreInOtherPages = filtered.length > paginated.length;
            const target = moreInOtherPages ? filtered : paginated;
            const label = allFilteredSelected
              ? t("menu_deselect_all")
              : moreInOtherPages
                ? hasFilters
                  ? t("menu_select_filtered").replace("{n}", String(filtered.length))
                  : t("menu_select_all_menu").replace("{n}", String(filtered.length))
                : t("menu_select_all");
            return (
              <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "4px 10px", flexWrap: "wrap" }}>
                <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", userSelect: "none" }}>
                  <input
                    type="checkbox"
                    checked={target.length > 0 && target.every(d => bulkSelected.has(d.id))}
                    onChange={toggleBulkAll}
                    style={{ width: 16, height: 16, accentColor: "#F4A623", cursor: "pointer", flexShrink: 0 }}
                  />
                  <span style={{ fontFamily: F, fontSize: "0.72rem", color: "var(--adm-text3)" }}>
                    {label}
                  </span>
                </label>
                {hasFilters && (
                  <span style={{ fontFamily: F, fontSize: "0.7rem", color: "var(--adm-text3)" }}>
                    · <strong style={{ color: "var(--adm-text2)" }}>{filtered.length > 1 ? t("menu_filtered_count_plural").replace("{n}", String(filtered.length)) : t("menu_filtered_count").replace("{n}", String(filtered.length))}</strong>
                  </span>
                )}
                <div style={{ marginLeft: "auto", position: "relative", flexShrink: 0 }}>
                  <select
                    value={sortMode}
                    onChange={e => setSortMode(e.target.value as any)}
                    style={{ appearance: "none", WebkitAppearance: "none", padding: "5px 24px 5px 8px", borderRadius: 6, border: "1px solid var(--adm-card-border)", background: "var(--adm-input)", fontFamily: F, fontSize: "0.68rem", color: "var(--adm-text2)", cursor: "pointer", outline: "none" }}
                  >
                    <option value="category">{t("menu_sort_category")}</option>
                    <option value="alpha">{t("menu_sort_alpha")}</option>
                    <option value="recent">{t("menu_sort_recent")}</option>
                  </select>
                  <span style={{ position: "absolute", right: 6, top: "50%", transform: "translateY(-50%)", fontSize: "7px", color: "var(--adm-text3)", pointerEvents: "none" }}>▼</span>
                </div>
              </div>
            );
          })()}
          {paginated.map(d => {
            const isRec = d.tags?.includes("RECOMMENDED");
            const isExpanded = expandedDishId === d.id;
            const isHidden = !d.isActive;
            return (
            <div key={d.id} className="adm-dish-card" style={{
              background: isHidden ? "var(--adm-bg)" : (isRec ? "linear-gradient(135deg, rgba(244,166,35,0.06) 0%, rgba(244,166,35,0.12) 100%)" : "var(--adm-card)"),
              border: isRec ? "1px solid rgba(244,166,35,0.35)" : "0.5px solid var(--adm-card-border)",
              boxShadow: isRec ? "0 1px 0 rgba(244,166,35,0.08), 0 0 0 3px rgba(244,166,35,0.06)" : undefined,
              borderRadius: 12, overflow: menuOpenId === d.id ? "visible" : "hidden", opacity: isHidden ? 0.7 : 1,
              position: menuOpenId === d.id ? "relative" as const : undefined, zIndex: menuOpenId === d.id ? 100 : undefined,
              cursor: "pointer", transition: "box-shadow 0.15s, transform 0.15s, background 0.2s",
            }}>
              {/* Row */}
              <div style={{ display: "flex", gap: 12, padding: 10, alignItems: "center" }}>
                {/* Bulk checkbox */}
                <input
                  type="checkbox"
                  checked={bulkSelected.has(d.id)}
                  onClick={(e) => e.stopPropagation()}
                  onChange={() => toggleBulk(d.id)}
                  aria-label={`Seleccionar ${d.name}`}
                  style={{ width: 16, height: 16, accentColor: "#F4A623", cursor: "pointer", flexShrink: 0 }}
                />
                {/* Photo */}
                <div style={{ position: "relative", width: 56, height: 56, flexShrink: 0 }}>
                  {d.photos?.[0] ? (
                    <img src={d.photos[0]} alt="" onClick={() => setPhotoModal(d.photos[0])} style={{ width: 56, height: 56, borderRadius: 8, objectFit: "cover", cursor: "zoom-in", display: "block" }} />
                  ) : (
                    <div onClick={() => { setSelectedDish(d); startEditDish(d); }} style={{ width: 56, height: 56, borderRadius: 8, background: "var(--adm-card-border)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "1.2rem", color: "var(--adm-text3)", cursor: "pointer" }}>🍽️</div>
                  )}
                  {/* Badge destacado en la foto */}
                  {isRec && (
                    <span title="Plato destacado" style={{ position: "absolute", top: -4, left: -4, width: 26, height: 26, borderRadius: "50%", background: "#F4A623", color: "white", display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 2px 6px rgba(244,166,35,0.4)", fontSize: "0.85rem", fontWeight: 700 }}>★</span>
                  )}
                </div>
                {/* Info */}
                <div style={{ flex: 1, minWidth: 0 }} onClick={() => { setSelectedDish(d); startEditDish(d); }} role="button" tabIndex={0}>
                  <div style={{ display: "flex", alignItems: "center", gap: 0, overflow: "hidden" }}>
                    <p style={{ fontFamily: F, fontSize: "14px", fontWeight: isRec ? 600 : 500, color: isHidden ? "var(--adm-text3)" : "var(--adm-text)", margin: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 }}>
                      {d.name}
                      {(d as any).dishDiet === "VEGAN" && <span style={{ marginLeft: 4, fontSize: "12px" }} title="Vegano">🌿</span>}
                      {(d as any).dishDiet === "VEGETARIAN" && <span style={{ marginLeft: 4, fontSize: "12px" }} title="Vegetariano">🥗</span>}
                      {(d as any).isSpicy && <span style={{ marginLeft: 2, fontSize: "12px" }} title="Picante">🌶️</span>}
                      {(d as any).isGlutenFree && <span style={{ marginLeft: 2, fontSize: "12px" }} title="Sin gluten">🌾</span>}
                    </p>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap", marginTop: 4 }}>
                    {isHidden && (
                      <span style={{ display: "inline-block", fontFamily: F, fontSize: "10.5px", fontWeight: 600, color: "#9a3d2c", background: "rgba(220,80,40,0.10)", border: "1px solid rgba(220,80,40,0.18)", padding: "2px 7px", borderRadius: 999 }}>
                        🚫 No se ve en la carta
                      </span>
                    )}
                    {d.discountPrice && (
                      <span style={{ display: "inline-block", fontFamily: F, fontSize: "10.5px", fontWeight: 700, color: "#b45309", background: "rgba(245,158,11,0.12)", border: "1px solid rgba(245,158,11,0.30)", padding: "2px 7px", borderRadius: 999 }}>
                        % OFERTA
                      </span>
                    )}
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, margin: "4px 0 0" }}>
                    {d.discountPrice ? (
                      <>
                        <span style={{ fontFamily: "var(--font-body)", fontSize: "13px", fontWeight: 700, color: "#F4A623" }}>${Math.min(d.price, d.discountPrice).toLocaleString("es-CL")}</span>
                        <span style={{ fontFamily: "var(--font-body)", fontSize: "11px", fontWeight: 500, color: "var(--adm-text3)", textDecoration: "line-through" }}>${Math.max(d.price, d.discountPrice).toLocaleString("es-CL")}</span>
                      </>
                    ) : (
                      <span style={{ fontFamily: "var(--font-body)", fontSize: "13px", fontWeight: 500, color: isHidden ? "var(--adm-text3)" : "var(--adm-text)" }}>${d.price.toLocaleString("es-CL")}</span>
                    )}
                  </div>
                </div>
                {/* Actions */}
                <div onClick={e => e.stopPropagation()} style={{ display: "flex", gap: 2, flexShrink: 0, alignItems: "center" }}>
                  {/* Star — visible siempre, abre modal de planes si no tiene acceso */}
                  <button onClick={async () => {
                    if (!canHighlight) {
                      window.dispatchEvent(new CustomEvent("show-plan-modal", { detail: { initialTab: "GOLD", source: "star_highlight", context: "featured_dishes" } }));
                      return;
                    }
                    const wasRec = d.tags?.includes("RECOMMENDED");
                    if (!wasRec) {
                      const currentRecCount = dishes.filter(x => x.tags?.includes("RECOMMENDED") && x.isActive && x.id !== d.id).length;
                      if (activePlan !== "PREMIUM" && currentRecCount >= 3) {
                        window.dispatchEvent(new CustomEvent("show-plan-modal", { detail: { initialTab: "PREMIUM", source: "star_highlight_limit", context: "featured_dishes" } }));
                        return;
                      }
                      if (currentRecCount >= 5) { toast.error("Máximo 5 platos destacados"); return; }
                    }
                    const newTags = wasRec ? (d.tags || []).filter(t => t !== "RECOMMENDED") : [...(d.tags || []), "RECOMMENDED"];
                    await fetch(`/api/admin/dishes/${d.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tags: newTags }) });
                    setDishes(prev => prev.map(x => x.id === d.id ? { ...x, tags: newTags } : x));
                  }} style={{ width: 32, height: 32, borderRadius: 8, border: "none", background: "transparent", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>
                    <Star size={16} fill={isRec ? "#EF9F27" : "none"} color={isRec ? "#EF9F27" : "#888"} />
                  </button>
                  {/* Eye — ocultar de la carta */}
                  <button onClick={() => toggleDishActive(d)} title={d.isActive ? "Ocultar de la carta" : "Mostrar en la carta"} style={{ width: 32, height: 32, borderRadius: 8, border: "none", background: "transparent", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>
                    {d.isActive ? <Eye size={16} color="#888" /> : <EyeOff size={16} color="#C5C0B5" />}
                  </button>
                  {/* Carrito — ocultar de Pedidos online */}
                  <button onClick={() => toggleDishOrdering(d)} title={d.hideFromOrdering ? "Mostrar en Pedidos por WhatsApp" : "Ocultar de Pedidos por WhatsApp"} style={{ width: 32, height: 32, borderRadius: 8, border: "none", background: "transparent", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>
                    <OrderingCartIcon blocked={!!d.hideFromOrdering} />
                  </button>
                  {/* Globe — solo en Ecommerce (oculto en carta QR) */}
                  {ecommerceEnabled && (
                    <button onClick={() => toggleDishEcommerceOnly(d)} title={d.ecommerceOnly ? "Solo en Ecommerce — volver a la carta QR" : "Mostrar solo en Ecommerce (ocultar de la carta QR)"} style={{ width: 32, height: 32, borderRadius: 8, border: "none", background: "transparent", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>
                      <Globe size={16} color={d.ecommerceOnly ? "#F4A623" : "#888"} />
                    </button>
                  )}
                  {/* More menu */}
                  <div style={{ position: "relative" }}>
                    <button onClick={(e) => { e.stopPropagation(); setMenuOpenId(menuOpenId === d.id ? null : d.id); }} style={{ width: 32, height: 32, borderRadius: 8, border: "none", background: "transparent", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>
                      <MoreVertical size={16} color="#888" />
                    </button>
                    {menuOpenId === d.id && (
                      <div onClick={e => e.stopPropagation()} style={{ position: "absolute", top: "100%", right: 0, marginTop: 4, background: "#fff", border: "1px solid #eee", borderRadius: 10, boxShadow: "0 4px 16px rgba(0,0,0,0.12)", zIndex: 50, minWidth: 140, overflow: "hidden" }}>
                        <button onClick={() => { setMenuOpenId(null); setSelectedDish(d); startEditDish(d); }} style={{ width: "100%", padding: "10px 14px", background: "none", border: "none", borderBottom: "1px solid #f5f5f5", cursor: "pointer", fontFamily: F, fontSize: "13px", color: "var(--adm-text)", textAlign: "left" }}>{t("promo_action_edit")}</button>
                        <button onClick={async () => {
                          setMenuOpenId(null);
                          try {
                            const res = await fetch(`/api/admin/dishes/${d.id}/duplicate`, { method: "POST" });
                            if (!res.ok) { const e = await res.json().catch(() => ({})); alert(e.error || "No se pudo duplicar el producto"); return; }
                            const nd = await res.json();
                            setDishes(prev => {
                              const i = prev.findIndex(x => x.id === d.id);
                              if (i < 0) return [nd, ...prev];
                              const copy = [...prev]; copy.splice(i + 1, 0, nd); return copy;
                            });
                          } catch { alert("Error al duplicar el producto"); }
                        }} style={{ width: "100%", padding: "10px 14px", background: "none", border: "none", borderBottom: "1px solid #f5f5f5", cursor: "pointer", fontFamily: F, fontSize: "13px", color: "var(--adm-text)", textAlign: "left" }}>Duplicar</button>
                        <button onClick={async () => {
                          setMenuOpenId(null);
                          if (!confirm(`¿Eliminar "${d.name}"?`)) return;
                          await fetch(`/api/admin/dishes/${d.id}`, { method: "DELETE" });
                          setDishes(prev => prev.filter(x => x.id !== d.id));
                          setExpandedDishId(null);
                        }} style={{ width: "100%", padding: "10px 14px", background: "none", border: "none", cursor: "pointer", fontFamily: F, fontSize: "13px", color: "#A32D2D", textAlign: "left" }}>{t("promo_action_delete")}</button>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Expanded content */}
              {isExpanded && (
                <div style={{ padding: "0 14px 14px", borderTop: "1px solid var(--adm-card-border)" }}>
                  {/* Description */}
                  {/* Diet + Spicy */}
                  {((d as any).dishDiet || (d as any).isSpicy || (d as any).isGlutenFree || (d as any).isLactoseFree || (d as any).isSoyFree || ((d as any).flavorTags || []).length > 0) && (
                    <div style={{ display: "flex", gap: 6, margin: "10px 0 8px", flexWrap: "wrap" }}>
                      {(d as any).dishDiet && (() => { const dc = DIET_COLORS[(d as any).dishDiet] || DIET_COLORS.OMNIVORE; const opt = DIET_OPTIONS.find(o => o.value === (d as any).dishDiet); return <span style={{ fontSize: "0.62rem", fontWeight: 600, padding: "2px 8px", borderRadius: 6, background: dc.bg, color: dc.color }}>{opt?.icon} {opt?.label}</span>; })()}
                      {(d as any).isSpicy && <span style={{ fontSize: "0.62rem", fontWeight: 600, padding: "2px 8px", borderRadius: 6, background: "rgba(232,85,48,0.1)", color: "#e85530" }}>🌶️ Picante</span>}
                      {(d as any).isGlutenFree && <span style={{ fontSize: "0.62rem", fontWeight: 600, padding: "2px 8px", borderRadius: 6, background: "rgba(139,105,20,0.1)", color: "#8B6914" }}>🌾 Sin gluten</span>}
                      {(d as any).isLactoseFree && <span style={{ fontSize: "0.62rem", fontWeight: 600, padding: "2px 8px", borderRadius: 6, background: "rgba(59,130,246,0.1)", color: "#2563EB" }}>🥛 Sin lactosa</span>}
                      {(d as any).isSoyFree && <span style={{ fontSize: "0.62rem", fontWeight: 600, padding: "2px 8px", borderRadius: 6, background: "rgba(16,185,129,0.1)", color: "#059669" }}>🫘 Sin soya</span>}
                      {((d as any).flavorTags || []).map((f: string) => {
                        const icons: Record<string, string> = { dulce: "🍯", agridulce: "🍊", "ácido": "🍋", umami: "🍄", ahumado: "🔥" };
                        const colors: Record<string, string> = { dulce: "#f59e0b", agridulce: "#fb923c", "ácido": "#a3e635", umami: "#c084fc", ahumado: "#a78bfa" };
                        return <span key={f} style={{ fontSize: "0.62rem", fontWeight: 600, padding: "2px 8px", borderRadius: 6, background: `${colors[f] || "#888"}1a`, color: colors[f] || "#888" }}>{icons[f] || "•"} {f.charAt(0).toUpperCase() + f.slice(1)}</span>;
                      })}
                    </div>
                  )}

                  <p
                    contentEditable
                    suppressContentEditableWarning
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }}
                    onBlur={async (e) => {
                      const newDesc = e.currentTarget.textContent?.trim() || "";
                      if (newDesc === (d.description || "")) return;
                      e.currentTarget.style.opacity = "0.5";
                      await fetch(`/api/admin/dishes/${d.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ description: newDesc || null }) });
                      setDishes(prev => prev.map(x => x.id === d.id ? { ...x, description: newDesc || null } : x));
                      e.currentTarget.style.opacity = "1";
                    }}
                    onFocus={(e) => { e.currentTarget.style.borderBottomColor = "#F4A623"; }}
                    style={{ fontFamily: F, fontSize: "0.82rem", color: "var(--adm-text2)", lineHeight: 1.5, margin: "6px 0 10px", cursor: "text", outline: "none", borderBottom: "1px dashed var(--adm-card-border)", paddingBottom: 4, minHeight: 20, transition: "border-color 0.2s" }}
                  >{d.description || ""}</p>

                  {/* Ingredients */}
                  {d.ingredients && (
                    <div style={{ marginBottom: 7 }}>
                      <span style={{ fontFamily: F, fontSize: "0.68rem", color: "var(--adm-text3)", display: "block", marginBottom: 3 }}>{t("menu_ingredients_label")}</span>
                      <div style={{ display: "flex", gap: 3, flexWrap: "wrap" }}>
                        {d.ingredients.split(",").map(i => i.trim()).filter(Boolean).map(i => (
                          <span key={i} style={{ fontSize: "0.63rem", padding: "2px 8px", borderRadius: 50, background: "#f3f0e8", color: "#5f5e5a", fontFamily: F }}>{i}</span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Allergens */}
                  {d.allergens && d.allergens !== "ninguno" && (
                    <div style={{ marginBottom: 7 }}>
                      <span style={{ fontFamily: F, fontSize: "0.68rem", color: "var(--adm-text3)", display: "block", marginBottom: 3 }}>{t("menu_allergens_label")}</span>
                      <div style={{ display: "flex", gap: 3, flexWrap: "wrap" }}>
                        {d.allergens.split(",").map(a => a.trim()).filter(a => a && a !== "ninguno").map(a => (
                          <span key={a} style={{ fontSize: "0.62rem", padding: "2px 8px", borderRadius: 50, background: "#faeeda", color: "#854f0b", fontFamily: F }}>⚠️ {a}</span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Modifiers */}
                  {(d as any).modifierTemplates?.length > 0 && (
                    <div style={{ marginBottom: 7 }}>
                      <span style={{ fontFamily: F, fontSize: "0.68rem", color: "var(--adm-text3)", display: "block", marginBottom: 3 }}>{t("menu_modifiers_edit")}</span>
                      <div style={{ display: "flex", gap: 3, flexWrap: "wrap" }}>
                        {(d as any).modifierTemplates.map((t: any) => (
                          <span key={t.id} style={{ fontSize: "0.62rem", padding: "2px 8px", borderRadius: 50, background: "rgba(244,166,35,0.08)", color: "#F4A623", fontFamily: F }}>{t.name}</span>
                        ))}
                      </div>
                    </div>
                  )}

                </div>
              )}
            </div>
            );
          })}
          {filtered.length === 0 && (
            <p style={{ fontFamily: F, fontSize: "0.85rem", color: "var(--adm-text2)", textAlign: "center", padding: 40 }}>
              {dishes.length === 0 ? t("menu_no_products") : t("menu_no_match")}
            </p>
          )}
        </div>
      )}

      {totalPages > 1 && (
        <div style={{ display: "flex", justifyContent: "center", gap: 8, marginTop: 20 }}>
          <button disabled={page <= 1} onClick={() => setPage(p => p - 1)} style={{ padding: "8px 16px", borderRadius: 8, border: "1px solid var(--adm-card-border)", background: page <= 1 ? "transparent" : "var(--adm-hover)", color: page <= 1 ? "var(--adm-text3)" : "var(--adm-text)", fontFamily: F, fontSize: "0.8rem", cursor: page <= 1 ? "default" : "pointer" }}>{t("menu_previous")}</button>
          <span style={{ fontFamily: F, fontSize: "0.8rem", color: "var(--adm-text2)", padding: "8px 12px" }}>{page} / {totalPages}</span>
          <button disabled={page >= totalPages} onClick={() => setPage(p => p + 1)} style={{ padding: "8px 16px", borderRadius: 8, border: "1px solid var(--adm-card-border)", background: page >= totalPages ? "transparent" : "var(--adm-hover)", color: page >= totalPages ? "var(--adm-text3)" : "var(--adm-text)", fontFamily: F, fontSize: "0.8rem", cursor: page >= totalPages ? "default" : "pointer" }}>{t("menu_next")}</button>
        </div>
      )}
      </>)}

      {/* ── Categorías tab ── */}
      {menuTab === "categorias" && selectedRestaurantId && (
        <CategoriesManager restaurantId={selectedRestaurantId} allDishes={dishes} onDishesChange={setDishes} activeMenuGroupId={activeMenuGroupId} menuGroups={menuGroups} canHighlight={canHighlight} onEditDish={(dish: any) => { editFromCategoriesRef.current = true; handleTabChange("productos"); setSelectedDish(dish); startEditDish(dish); window.scrollTo({ top: 0 }); }} onToggleFeatured={(dishId) => {
          if (!canHighlight) {
            window.dispatchEvent(new CustomEvent("show-plan-modal", { detail: { initialTab: "GOLD", source: "star_highlight", context: "featured_dishes" } }));
            return;
          }
          const dish = dishes.find(d => d.id === dishId);
          if (!dish) return;
          const hasTags = dish.tags?.includes("RECOMMENDED");
          if (!hasTags) {
            const currentRecCount = dishes.filter(x => x.tags?.includes("RECOMMENDED") && x.id !== dishId).length;
            if (activePlan !== "PREMIUM" && currentRecCount >= 3) {
              window.dispatchEvent(new CustomEvent("show-plan-modal", { detail: { initialTab: "PREMIUM", source: "star_highlight_limit", context: "featured_dishes" } }));
              return;
            }
          }
          const newTags = hasTags ? dish.tags.filter((t: string) => t !== "RECOMMENDED") : [...(dish.tags || []), "RECOMMENDED"];
          setDishes(prev => prev.map(x => x.id === dishId ? { ...x, tags: newTags, isHero: newTags.includes("RECOMMENDED") } : x));
          fetch(`/api/admin/dishes/${dishId}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tags: newTags, isHero: newTags.includes("RECOMMENDED") }) });
        }} onToggleVisibility={(dishId, isActive) => {
          setDishes(prev => prev.map(x => x.id === dishId ? { ...x, isActive } : x));
          fetch(`/api/admin/dishes/${dishId}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ isActive }) });
        }} onPhotoClick={(url) => setPhotoModal(url)} hasEcommerce={ecommerceEnabled} onToggleEcommerce={async (id, hide) => {
          await fetch("/api/admin/categories", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, hideFromEcommerce: hide }) });
        }} />
      )}

      {/* ── Modificadores tab ── */}
      {menuTab === "modificadores" && selectedRestaurantId && (
        <ModifierTemplatesTab restaurantId={selectedRestaurantId} />
      )}

      {/* ── Ofertas tab (movido desde Carta QR → Ofertas) ── */}
      {menuTab === "ofertas" && selectedRestaurantId && (
        <PlanPageGate feature="promotions">
          <AdminPromos />
        </PlanPageGate>
      )}

      {/* ── Tabla de precios tab ── */}
      {menuTab === "precios" && selectedRestaurantId && (() => {
        const list = dishes.filter(d => !priceActiveOnly || d.isActive);
        const sorted = [...list].sort((a, b) => {
          if (priceSort === "price-asc") return (a.price || 0) - (b.price || 0);
          if (priceSort === "price-desc") return (b.price || 0) - (a.price || 0);
          if (priceSort === "name") return a.name.localeCompare(b.name, "es");
          // "cat": por categoría y luego por nombre
          const c = (a.category?.name || "").localeCompare(b.category?.name || "", "es");
          return c !== 0 ? c : a.name.localeCompare(b.name, "es");
        });
        const money = (n?: number | null) => (n != null && n > 0 ? "$" + Math.round(n).toLocaleString("es-CL") : "—");
        const th: React.CSSProperties = { textAlign: "left", padding: "8px 10px", fontFamily: F, fontSize: "0.72rem", fontWeight: 700, color: "var(--adm-text3)", textTransform: "uppercase", letterSpacing: "0.03em", borderBottom: "1px solid var(--adm-card-border)", whiteSpace: "nowrap", cursor: "pointer", userSelect: "none" };
        const td: React.CSSProperties = { padding: "9px 10px", fontFamily: F, fontSize: "0.82rem", color: "var(--adm-text)", borderBottom: "1px solid var(--adm-card-border)", whiteSpace: "nowrap" };
        const tdNum: React.CSSProperties = { ...td, textAlign: "right", fontVariantNumeric: "tabular-nums" };
        const bulkCount = dishes.filter(d => (!priceActiveOnly || d.isActive) && d.price > 0).length;
        const applyBulk = async () => {
          const pct = Number(bulkPct);
          if (!Number.isFinite(pct) || !bulkPct.trim()) { alert("Ingresa un porcentaje (ej. 15)."); return; }
          if (!window.confirm(`Se fijará el precio de Uber Eats de ${priceActiveOnly ? "los productos activos" : "TODOS los productos"} (${bulkCount}) como el precio de carta ${pct >= 0 ? "+" : ""}${pct}%. Esto sobrescribe los precios Uber actuales. ¿Continuar?`)) return;
          setBulkBusy(true);
          try {
            const res = await fetch(`/api/admin/dishes/bulk-uber-price`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: selectedRestaurantId, percent: pct, activeOnly: priceActiveOnly }) });
            const d = await res.json().catch(() => ({}));
            if (!res.ok) { alert(d.error || "No se pudo aplicar"); return; }
            const fresh = await fetch(`/api/admin/dishes?restaurantId=${selectedRestaurantId}`).then(r => r.json()).catch(() => null);
            const arr = Array.isArray(fresh) ? fresh : fresh?.dishes;
            if (Array.isArray(arr)) setDishes(arr);
            setBulkPct("");
            alert(d.synced
              ? `✓ Precio Uber Eats aplicado a ${d.updated ?? bulkCount} productos y publicado en Uber Eats.`
              : `✓ Precios aplicados a ${d.updated ?? bulkCount} productos, pero no se pudo publicar en Uber Eats${d.syncError ? ` (${d.syncError})` : ""}. Reintenta con “Sincronizar ahora”.`);
          } catch { alert("Error de conexión"); }
          finally { setBulkBusy(false); }
        };
        const syncUberMenu = async () => {
          setUberSyncBusy(true);
          try {
            const res = await fetch(`/api/admin/ubereats/sync-menu`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: selectedRestaurantId }) });
            const d = await res.json().catch(() => ({}));
            alert(res.ok ? "✓ Menú publicado en Uber Eats con los precios actuales." : (d.error || "No se pudo publicar en Uber Eats"));
          } catch { alert("Error de conexión"); }
          finally { setUberSyncBusy(false); }
        };
        return (
          <div style={{ marginTop: 6 }}>
            {/* Controles */}
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center", marginBottom: 14 }}>
              <select value={priceSort} onChange={e => setPriceSort(e.target.value as typeof priceSort)}
                style={{ padding: "8px 12px", borderRadius: 10, border: "1px solid var(--adm-card-border)", background: "var(--adm-input)", color: "var(--adm-text)", fontFamily: F, fontSize: "0.82rem", outline: "none", cursor: "pointer" }}>
                <option value="cat">Ordenar: Categoría</option>
                <option value="price-asc">Ordenar: Precio ↑</option>
                <option value="price-desc">Ordenar: Precio ↓</option>
                <option value="name">Ordenar: Nombre</option>
              </select>
              <label style={{ display: "inline-flex", alignItems: "center", gap: 7, fontFamily: F, fontSize: "0.82rem", color: "var(--adm-text2)", cursor: "pointer" }}>
                <input type="checkbox" checked={priceActiveOnly} onChange={e => setPriceActiveOnly(e.target.checked)} /> Solo activos
              </label>
              <span style={{ marginLeft: "auto", fontFamily: F, fontSize: "0.78rem", color: "var(--adm-text3)" }}>{sorted.length} producto{sorted.length === 1 ? "" : "s"}</span>
            </div>
            {/* Aplicar % de aumento a TODOS los precios de Uber Eats de una */}
            {uberEatsEnabled && (
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginBottom: 16, padding: "12px 14px", borderRadius: 10, background: "rgba(0,0,0,0.03)", border: "1px solid var(--adm-card-border)" }}>
                <span style={{ fontFamily: F, fontSize: "0.82rem", fontWeight: 600, color: "var(--adm-text2)" }}>🛵 Precio Uber Eats = precio de carta</span>
                <div style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                  <span style={{ fontFamily: F, fontSize: "0.9rem", color: "var(--adm-text2)" }}>+</span>
                  <input type="number" inputMode="numeric" value={bulkPct} onChange={e => setBulkPct(e.target.value)} placeholder="15" style={{ width: 70, padding: "8px 10px", borderRadius: 8, border: "1px solid var(--adm-card-border)", background: "var(--adm-input)", color: "var(--adm-text)", fontFamily: F, fontSize: "0.85rem", outline: "none", textAlign: "right" }} />
                  <span style={{ fontFamily: F, fontSize: "0.9rem", color: "var(--adm-text2)" }}>%</span>
                </div>
                <button onClick={applyBulk} disabled={bulkBusy || !bulkPct.trim()} style={{ padding: "8px 16px", borderRadius: 8, border: "none", background: "#111", color: "#fff", fontFamily: F, fontSize: "0.82rem", fontWeight: 700, cursor: bulkBusy || !bulkPct.trim() ? "default" : "pointer", opacity: bulkBusy || !bulkPct.trim() ? 0.5 : 1 }}>{bulkBusy ? "Aplicando…" : `Aplicar a ${priceActiveOnly ? "activos" : "todos"} (${bulkCount})`}</button>
                <button onClick={syncUberMenu} disabled={uberSyncBusy} title="Publica el menú actual (con estos precios) en Uber Eats" style={{ padding: "8px 14px", borderRadius: 8, border: "1px solid var(--adm-card-border)", background: "var(--adm-card)", color: "var(--adm-text)", fontFamily: F, fontSize: "0.82rem", fontWeight: 700, cursor: uberSyncBusy ? "default" : "pointer", opacity: uberSyncBusy ? 0.5 : 1 }}>{uberSyncBusy ? "Sincronizando…" : "↻ Sincronizar ahora"}</button>
                <span style={{ fontFamily: F, fontSize: "0.72rem", color: "var(--adm-text3)", flexBasis: "100%" }}>Aplicar sobrescribe el precio Uber de cada producto y lo publica en Uber Eats al instante (respeta “Solo activos”). Si editas precios sueltos, usa “Sincronizar ahora” para publicarlos.</span>
              </div>
            )}
            {/* Tabla (sin fotos) */}
            <div style={{ overflowX: "auto", border: "1px solid var(--adm-card-border)", borderRadius: 12, background: "var(--adm-card)" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 620 }}>
                <thead>
                  <tr>
                    <th style={th} onClick={() => setPriceSort("name")}>Producto</th>
                    <th style={th} onClick={() => setPriceSort("cat")}>Categoría</th>
                    <th style={{ ...th, textAlign: "right", cursor: "pointer" }} onClick={() => setPriceSort(priceSort === "price-asc" ? "price-desc" : "price-asc")}>Carta</th>
                    <th style={{ ...th, textAlign: "right" }}>App</th>
                    <th style={{ ...th, textAlign: "right" }}>Uber Eats</th>
                    <th style={{ ...th, textAlign: "right" }}>Margen</th>
                    <th style={{ ...th, textAlign: "center" }}>Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {sorted.map(d => (
                    <tr key={d.id} style={{ opacity: d.isActive ? 1 : 0.55 }}>
                      <td style={{ ...td, fontWeight: 600, whiteSpace: "normal" }}>{d.name}</td>
                      <td style={{ ...td, color: "var(--adm-text2)" }}>{d.category?.name || "—"}</td>
                      <td style={tdNum}>
                        {money(d.price)}
                        {d.discountPrice != null && d.discountPrice > 0 && <span style={{ display: "block", fontSize: "0.72rem", color: "#16a34a", fontWeight: 700 }}>of. {money(d.discountPrice)}</span>}
                      </td>
                      <td style={{ ...tdNum, color: d.appPrice != null && d.appPrice > 0 ? "var(--adm-text)" : "var(--adm-text3)" }}>{money(d.appPrice)}</td>
                      <td style={{ ...tdNum, color: d.uberEatsPrice != null && d.uberEatsPrice > 0 ? "var(--adm-text)" : "var(--adm-text3)" }}>{money(d.uberEatsPrice)}</td>
                      <td style={tdNum}>{(() => {
                        if (d.uberEatsPrice == null || !(d.uberEatsPrice > 0) || !(d.price > 0)) return <span style={{ color: "var(--adm-text3)" }}>—</span>;
                        const pct = Math.round(((d.uberEatsPrice - d.price) / d.price) * 100);
                        return <span style={{ fontWeight: 700, color: pct > 0 ? "#16a34a" : pct < 0 ? "#dc2626" : "var(--adm-text3)" }}>{pct > 0 ? "+" : ""}{pct}%</span>;
                      })()}</td>
                      <td style={{ ...td, textAlign: "center" }}>
                        <span style={{ display: "inline-block", fontFamily: F, fontSize: "0.68rem", fontWeight: 700, padding: "2px 8px", borderRadius: 999, background: d.isActive ? "rgba(22,163,74,0.14)" : "var(--adm-hover)", color: d.isActive ? "#16a34a" : "var(--adm-text3)" }}>{d.isActive ? "Activo" : "Inactivo"}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {sorted.length === 0 && <div style={{ padding: 24, textAlign: "center", fontFamily: F, fontSize: "0.84rem", color: "var(--adm-text3)" }}>No hay productos.</div>}
            </div>
            <p style={{ margin: "10px 2px 0", fontFamily: F, fontSize: "0.72rem", color: "var(--adm-text3)", lineHeight: 1.4 }}>
              “—” en App o Uber Eats = ese producto se publica con el precio de carta (no tiene precio especial definido).
            </p>
          </div>
        );
      })()}

      {/* ── Horarios tab ── */}
      {menuTab === "horarios" && selectedRestaurantId && (
        <HappyHoursTab restaurantId={selectedRestaurantId} categories={categories} dishes={dishes.map(d => ({ id: d.id, name: d.name, categoryId: (d as any).categoryId }))} />
      )}
      {/* ── Multi-Menú tab ── */}
      {menuTab === "multimenu" && selectedRestaurantId && (
        <MenuGroupsManager restaurantId={selectedRestaurantId} />
      )}
      {/* ── Toteat tab ── */}
      {menuTab === "toteat" && selectedRestaurantId && (
        <ToteatMappingPanel restaurantId={selectedRestaurantId} />
      )}
      {/* FAB — mobile only */}

      {photoModal && (
        <div onClick={() => setPhotoModal(null)} style={{ position: "fixed", inset: 0, zIndex: 200, background: "rgba(0,0,0,0.85)", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", padding: 20 }}>
          <img src={photoModal} alt="" style={{ maxWidth: "100%", maxHeight: "90vh", borderRadius: 12, objectFit: "contain" }} />
        </div>
      )}

      {showImportModal && selectedRestaurantId && (
        <ImportMenuModal
          restaurantId={selectedRestaurantId}
          onClose={() => setShowImportModal(false)}
          onDone={(result) => {
            setShowImportModal(false);
            setImportBannerDismissed(true);
            window.location.reload();
          }}
        />
      )}

      <style>{`
        .adm-dish-card:hover { box-shadow: 0 2px 12px rgba(0,0,0,0.06); transform: translateY(-1px); }
        @keyframes fadeSlideIn { from { opacity: 0; transform: translateY(-8px); } to { opacity: 1; transform: translateY(0); } }
        @keyframes importPulse { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.08); } }
        /* En desktop, los chips de filtro se ven todos en una línea */
      `}</style>
    </div>
  );
}

const LBL: React.CSSProperties = { fontFamily: "var(--font-display)", fontSize: "0.7rem", color: "var(--adm-text2)", textTransform: "uppercase", letterSpacing: "0.08em", display: "block", marginBottom: 6 };
const INP: React.CSSProperties = { width: "100%", padding: "10px 12px", background: "var(--adm-input)", border: "1px solid var(--adm-card-border)", borderRadius: 8, color: "var(--adm-text)", fontFamily: "var(--font-display)", fontSize: "0.82rem", outline: "none", boxSizing: "border-box" };
