"use client";

import AgotadoTag, { estaAgotado, FOTO_AGOTADA } from "./AgotadoTag";
import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import type { Dish, Category } from "@prisma/client";
import FavoriteHeart from "./FavoriteHeart";
import { getGuestId, getSessionId } from "@/lib/guestId";
import { trackDetailOpen, trackDetailClose, getDbSessionId } from "@/lib/sessionTracker";
import { useLang } from "@/contexts/LangContext";
import { getCrossSellDishes } from "./utils/getCrossSellDishes";
import { track } from "./utils/cartaAnalytics";
import { dishHidesBasePrice, dishBasePrice, optionPriceLabel } from "@/lib/qr/modifierPricing";
import DishPlaceholderIcon from "./DishPlaceholderIcon";

interface PersonalizationEntry {
  score: number;
  autoRecommended: boolean;
  reason: string | null;
  isExploration: boolean;
}

interface DishDetailProps {
  dish: Dish;
  allDishes: Dish[];
  categories: Category[];
  restaurantId: string;
  reviews: { id: string; dishId: string; rating: number; createdAt: Date }[];
  ratingMap: Record<string, { avg: number; count: number }>;
  onClose: () => void;
  onChangeDish: (dish: Dish) => void;
  personalizationMap?: Map<string, PersonalizationEntry> | null;
  restaurantName?: string;
  restaurantPlan?: string;
  popularDishIds?: Set<string>;
  allPhotosReferential?: boolean;
}

export default function DishDetail({
  dish,
  allDishes,
  categories,
  restaurantId,
  ratingMap,
  onClose,
  onChangeDish,
  personalizationMap,
  restaurantName,
  restaurantPlan,
  popularDishIds,
}: DishDetailProps) {
  // Freeze dish list on mount — prevents async pMap re-sorts from jumping slides mid-session
  const [stableDishes] = useState(() => allDishes);

  // Compute allergens that exist across the restaurant (for "Libre de" section)
  const restaurantAllergens = useMemo(() => {
    const allergens = new Set<string>();
    for (const d of stableDishes) {
      const ings = (d as any).dishIngredients || [];
      for (const di of ings) {
        for (const a of (di.ingredient?.allergens || [])) {
          if (a.type === "ALLERGEN") allergens.add(a.name.toLowerCase());
        }
      }
    }
    return allergens;
  }, [stableDishes]);

  const [visible, setVisible] = useState(true);
  const [expandedDescs, setExpandedDescs] = useState<Set<string>>(new Set());
  const scrollRef = useRef<HTMLDivElement>(null);
  const lastTrackedRef = useRef(dish.id);
  const currentIndex = stableDishes.findIndex((d) => d.id === dish.id);
  const [activeIdx, setActiveIdx] = useState(currentIndex >= 0 ? currentIndex : 0);

  // Sync activeIdx when dish changes externally (cross-sell click)
  useEffect(() => {
    if (currentIndex >= 0 && currentIndex !== activeIdx) {
      setActiveIdx(currentIndex);
    }
  }, [currentIndex]);

  // Mount: lock body first, then show modal — prevents flash
  useEffect(() => {
    const alreadyLocked = document.body.style.overflow === "hidden" || document.body.style.position === "fixed";
    const savedScrollY = window.scrollY;
    if (!alreadyLocked) {
      // Use overflow:hidden instead of position:fixed on body.
      // On iOS WebKit, body.position=fixed creates a new containing block for
      // position:fixed descendants — the modal ends up offset by scrollY,
      // leaving white gaps at the top and bottom of the screen.
      document.body.style.overflow = "hidden";
      document.body.style.width = "100%";
      document.documentElement.style.overflow = "hidden";
      document.body.dataset.savedScrollY = String(savedScrollY);
    }
    // Prevent iOS rubber-band scrolling behind the modal.
    // Allow touchmove only within the modal's own scroll container.
    const handleTouchMove = (e: TouchEvent) => {
      if (scrollRef.current && scrollRef.current.contains(e.target as Node)) return;
      if (e.cancelable) e.preventDefault();
    };
    document.addEventListener("touchmove", handleTouchMove, { passive: false });
    return () => {
      document.removeEventListener("touchmove", handleTouchMove);
      if (!alreadyLocked) {
        const y = Number(document.body.dataset.savedScrollY || 0);
        delete document.body.dataset.savedScrollY;
        document.body.style.overflow = "";
        document.body.style.width = "";
        document.documentElement.style.overflow = "";
        window.scrollTo(0, y);
      }
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Scroll to dish position when dish changes (including cross-sell navigation)
  const programmaticScrollRef = useRef(false);
  useEffect(() => {
    const el = scrollRef.current;
    if (el && currentIndex >= 0) {
      programmaticScrollRef.current = true;
      el.scrollTo({ left: currentIndex * el.clientWidth, behavior: "instant" as any });
      setTimeout(() => { programmaticScrollRef.current = false; }, 300);
    }
  }, [currentIndex]);


  // Track dish view stat on mount
  useEffect(() => {
    trackDetailOpen(dish.id);
    fetch("/api/qr/stats", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ eventType: "DISH_VIEW", dishId: dish.id, restaurantId, guestId: getGuestId(), sessionId: getSessionId(), dbSessionId: getDbSessionId() }),
    }).catch(() => {});
    return () => { trackDetailClose(); };
  }, [dish.id, restaurantId]);

  // Track whether observer has been initialized at least once (to skip the iOS delay on re-runs)
  const obsInitializedRef = useRef(false);

  // Observe which slide is active.
  // Re-runs when activeIdx changes because slides transition between placeholder <div> and
  // full <DishSlide> elements (different DOM nodes), so the observer must re-query them.
  // The 500ms iOS delay only applies on the very first mount.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const firstMount = !obsInitializedRef.current;
    let mounted = !firstMount;
    const timer = firstMount ? setTimeout(() => { mounted = true; obsInitializedRef.current = true; }, 500) : null;
    const slides = el.querySelectorAll("[data-dish-slide]");
    const obs = new IntersectionObserver((entries) => {
      if (!mounted || programmaticScrollRef.current) return;
      entries.forEach((e) => {
        if (e.isIntersecting && e.intersectionRatio > 0.6) {
          const idx = parseInt((e.target as HTMLElement).dataset.dishSlide || "0");
          setActiveIdx(idx);
          const d = stableDishes[idx];
          if (d && d.id !== lastTrackedRef.current) {
            trackDetailClose();
            trackDetailOpen(d.id);
            lastTrackedRef.current = d.id;
          }
        }
      });
    }, { root: el, threshold: [0.6] });
    slides.forEach((s) => obs.observe(s));
    return () => { if (timer) clearTimeout(timer); obs.disconnect(); };
  }, [stableDishes, dish.id, onChangeDish, activeIdx]);

  const close = useCallback(() => {
    // Notify parent of the current dish before closing (for scroll-to)
    const currentDish = stableDishes[activeIdx];
    if (currentDish && currentDish.id !== dish.id) {
      onChangeDish(currentDish);
    }
    setVisible(false);
    setTimeout(onClose, 200);
  }, [onClose, stableDishes, activeIdx, dish.id, onChangeDish]);


  return (
    <div
      className="font-[family-name:var(--font-dm)]"
      style={{
        position: "fixed", top: 0, left: 0, right: 0, bottom: 0,
        zIndex: 120, background: "var(--carta-detail-bg)",
        opacity: visible ? 1 : 0, transition: "opacity 0.2s ease-out",
      }}
    >
      {/* Horizontal scroll container — native snap */}
      <div
        ref={scrollRef}
        style={{
          display: "flex", width: "100%", height: "100%",
          overflowX: "scroll", scrollSnapType: "x mandatory",
          scrollbarWidth: "none", WebkitOverflowScrolling: "touch",
        }}
      >
        {stableDishes.map((d, idx) => {
          // Only render nearby slides — far slides are lightweight placeholders
          const distance = Math.abs(idx - activeIdx);
          if (distance > 5) return <div key={d.id} data-dish-slide={idx} style={{ flex: "0 0 100%", width: "100vw", scrollSnapAlign: "start" }} />;
          return (
          <DishSlide
            key={d.id}
            dish={d}
            index={idx}
            total={stableDishes.length}
            categories={categories}
            restaurantId={restaurantId}
            ratingMap={ratingMap}
            isActive={idx === activeIdx}
            expandedDescs={expandedDescs}
            setExpandedDescs={setExpandedDescs}
            onClose={close}
            personalizationEntry={personalizationMap?.get(d.id)}
            restaurantName={restaurantName}
            restaurantPlan={restaurantPlan}
            restaurantAllergens={restaurantAllergens}
            popularDishIds={popularDishIds}
            allDishes={stableDishes}
            onChangeDish={onChangeDish}
          />
          );
        })}
      </div>

      <style>{`
        @keyframes slideUp { from { transform: translateY(100%); } to { transform: translateY(0); } }
        @keyframes shimmer { from { background-position: 200% 0; } to { background-position: -200% 0; } }
        @keyframes fadeToast { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: translateY(0); } }
        div::-webkit-scrollbar { display: none; }
      `}</style>
    </div>
  );
}

/* ── Individual dish slide ── */
function DishSlide({
  dish, index, total, categories, restaurantId, ratingMap, isActive,
  expandedDescs, setExpandedDescs, onClose,
  personalizationEntry, restaurantName, restaurantPlan, restaurantAllergens, popularDishIds, allPhotosReferential,
  allDishes, onChangeDish,
}: {
  dish: Dish; index: number; total: number;
  categories: Category[]; restaurantId: string;
  ratingMap: Record<string, { avg: number; count: number }>;
  isActive: boolean;
  expandedDescs: Set<string>; setExpandedDescs: (fn: (s: Set<string>) => Set<string>) => void;
  onClose: () => void;
  personalizationEntry?: PersonalizationEntry;
  restaurantName?: string;
  restaurantPlan?: string;
  restaurantAllergens?: Set<string>;
  popularDishIds?: Set<string>;
  allPhotosReferential?: boolean;
  allDishes: Dish[];
  onChangeDish: (dish: Dish) => void;
}) {
  const [showParaTiTooltip, setShowParaTiTooltip] = useState(false);
  const [showRecTooltip, setShowRecTooltip] = useState(false);
  const [showPopularTooltip, setShowPopularTooltip] = useState(false);
  const isRec = dish.tags?.includes("RECOMMENDED");

  // Imágenes de cross-sell que fallaron al cargar (para mostrar placeholder)
  const [failedImages, setFailedImages] = useState<Set<string>>(new Set());

  // Restricciones de Genio (localStorage) — para badges condicionales
  const [genioRestrictions, setGenioRestrictions] = useState<string[]>([]);
  useEffect(() => {
    try {
      const raw = localStorage.getItem("qr_restrictions");
      if (raw) {
        const arr: string[] = JSON.parse(raw);
        setGenioRestrictions(arr.filter(r => r !== "ninguna"));
      }
    } catch {}
  }, []);

  // Memoize cross-sell so it doesn't reshuffle on every re-render
  const manualIds = useMemo(() => {
    try { return ((dish as any).suggestedWith || []).map((s: any) => s.suggestedDishId); } catch { return []; }
  }, [dish.id]);
  const crossSell = useMemo(() => {
    const diet = typeof window !== "undefined" ? localStorage.getItem("qr_diet") : null;
    try { return getCrossSellDishes(dish, allDishes, categories, manualIds.length > 0 ? manualIds : undefined, diet); } catch { return { title: "", items: [] }; }
  }, [dish.id, allDishes, categories, manualIds]);

  // Second-visit nudge: show tip near 👍 to educate about likes improving recommendations
  const [showLikeNudge, setShowLikeNudge] = useState(false);
  useEffect(() => {
    if (!isActive) return;
    const visited = localStorage.getItem(`qr_visited_${restaurantId}`);
    const nudgeShown = localStorage.getItem("qc_like_nudge_shown");
    const hasFavs = sessionStorage.getItem("qc_favorites_tip_seen");
    // Show on second+ visit, if never shown before and user hasn't given any likes yet
    if (visited && !nudgeShown && !hasFavs) {
      const timer = setTimeout(() => { setShowLikeNudge(true); localStorage.setItem("qc_like_nudge_shown", "1"); }, 1500);
      const hide = setTimeout(() => setShowLikeNudge(false), 6000);
      return () => { clearTimeout(timer); clearTimeout(hide); };
    }
  }, [isActive, restaurantId]);
  const photos = dish.photos?.length ? dish.photos : [];
  /** Optimize image URLs for detail/card view */
  const photoUrl = (url: string, size: "card" | "detail" | "blur" = "detail") => {
    if (url.includes("images.unsplash.com")) {
      const raw = url.split("?")[0];
      if (size === "blur") return `${raw}?w=40&q=10&fm=webp&fit=crop&crop=entropy&auto=compress`;
      return size === "detail"
        ? `${raw}?w=900&q=85&fm=webp&fit=crop&crop=entropy&auto=compress`
        : `${raw}?w=500&q=80&fm=webp&fit=crop&crop=entropy&auto=compress`;
    }
    if (url.includes(".supabase.co/storage/v1/object/public/")) {
      const baseUrl = url.split("?")[0];
      const ext = baseUrl.split(".").pop()?.toLowerCase();
      if (ext !== "svg" && ext !== "gif") {
        const renderUrl = baseUrl.replace("/storage/v1/object/public/", "/storage/v1/render/image/public/");
        if (size === "blur") return `${renderUrl}?width=40&quality=10&resize=cover`;
        const w = size === "detail" ? 900 : 500;
        const q = size === "detail" ? 85 : 80;
        return `${renderUrl}?width=${w}&quality=${q}&resize=cover`;
      }
    }
    return url;
  };
  const [photoIndex, setPhotoIndex] = useState(0);
  const [imgLoaded, setImgLoaded] = useState(false);
  useEffect(() => { setImgLoaded(false); }, [photoIndex]);
  const averageRating = ratingMap[dish.id];
  const categoryName = categories.find((c) => c.id === dish.categoryId)?.name;
  const desc = dish.description || "";
  const isLongDesc = desc.length > 120;
  const expandDesc = expandedDescs.has(dish.id);
  const discountPercent = dish.discountPrice && dish.price > 0 && dish.discountPrice < dish.price ? Math.round(((dish.price - dish.discountPrice) / dish.price) * 100) : null;
  // Derive allergens from ingredient → allergen chain
  const dishIngs = (dish as any).dishIngredients || [];
  const derivedAllergens: string[] = [];
  const seenAllergens = new Set<string>();
  for (const di of dishIngs) {
    for (const a of (di.ingredient?.allergens || [])) {
      if (a.type === "ALLERGEN" && !seenAllergens.has(a.name)) { seenAllergens.add(a.name); derivedAllergens.push(a.name); }
    }
  }

  const lang = useLang();
  const isIOS = typeof navigator !== "undefined" && /iPhone|iPad|iPod/.test(navigator.userAgent);
  const photoRef = useRef<HTMLDivElement>(null);

  // Reset photo ref on iOS (no JS parallax — causes flicker on Safari)
  const _ = photoRef; // keep ref for potential future use
  const ingredientNames = dishIngs.map((di: any) => {
    const ing = di.ingredient;
    if (!ing) return null;
    if (lang === "en" && ing.nameEn) return ing.nameEn;
    if (lang === "pt" && ing.namePt) return ing.namePt;
    return ing.name;
  }).filter(Boolean);
  const hasInfo = ingredientNames.length > 0 || derivedAllergens.length > 0;

  // Pull-down to close when at top
  const slideRef = useRef<HTMLDivElement>(null);
  const pullY = useRef<number | null>(null);

  return (
    <div
      ref={slideRef}
      data-dish-slide={index}
      onTouchStart={(e) => { pullY.current = e.touches[0].clientY; }}
      onTouchEnd={(e) => {
        if (pullY.current === null) return;
        const dy = e.changedTouches[0].clientY - pullY.current;
        pullY.current = null;
        const el = slideRef.current;
        if (el && el.scrollTop <= 0 && dy > 100) onClose();
      }}
      style={{
        flex: "0 0 100%", width: "100vw", minHeight: "100%", scrollSnapAlign: "start", scrollSnapStop: "always", overflowY: "auto", overflowX: "hidden", scrollbarWidth: "none", background: "var(--carta-detail-bg)",
      }}
    >
      {/* Photo */}
      <div ref={photoRef} style={{ position: "relative", width: "100%", height: photos.length > 0 ? "min(55vh, 420px)" : "26vh", overflow: "hidden", zIndex: 0, background: "var(--carta-img-placeholder)" }}>
        {photos.length === 0 && (
          <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 8 }}>
            <DishPlaceholderIcon size={48} />
          </div>
        )}
        {/* Shimmer skeleton while image loads */}
        {photos.length > 0 && !imgLoaded && (
          <div style={{ position: "absolute", inset: 0, overflow: "hidden" }}>
            <div style={{ position: "absolute", inset: 0, background: "linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.07) 50%, transparent 100%)", backgroundSize: "200% 100%", animation: "shimmer 1.5s infinite" }} />
          </div>
        )}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {photos.length > 0 && (
          <img
            src={photoUrl(photos[photoIndex])}
            alt=""
            key={photos[photoIndex]}
            loading="eager"
            decoding="async"
            onLoad={() => setImgLoaded(true)}
            style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", objectPosition: "center", opacity: imgLoaded ? 1 : 0, transition: "opacity 0.4s ease" }}
          />
        )}


        {/* Photo dots */}
        {photos.length > 1 && (
          <div className="absolute flex" style={{ top: 16, left: "50%", transform: "translateX(-50%)", gap: 5, zIndex: 10 }}>
            {photos.map((_, i) => (
              <button key={i} onClick={() => setPhotoIndex(i)} style={{ width: 6, height: 6, borderRadius: "50%", background: i === photoIndex ? "white" : "rgba(255,255,255,0.4)", border: "none", padding: 0 }} />
            ))}
          </div>
        )}

        {/* Counter — hidden in lista/galeria modals */}
      </div>

      {/* Content — flows below photo, black bg covers sticky photo */}
      {/* Close button — fixed, always visible */}
      <button onClick={onClose} className="flex items-center justify-center" style={{ position: "fixed", top: 16, right: 16, zIndex: 130, width: 34, height: 34, borderRadius: "50%", background: "rgba(0,0,0,0.5)", backdropFilter: "blur(8px)", border: "none", color: "white", fontSize: "1rem", boxShadow: "0 2px 8px rgba(0,0,0,0.15)" }}>✕</button>

      <div style={{ position: "relative", zIndex: 1, background: "var(--carta-detail-bg)", padding: "20px 20px 60px" }}>

        {/* "Recomendado" explanation toggle */}
        {showRecTooltip && isRec && (
          <div
            onClick={() => setShowRecTooltip(false)}
            style={{ marginBottom: 10, padding: "10px 14px", borderRadius: 12, background: "color-mix(in srgb, var(--carta-accent, #F4A623) 15%, transparent)", border: "1px solid color-mix(in srgb, var(--carta-accent, #F4A623) 25%, transparent)", backdropFilter: "blur(8px)", WebkitBackdropFilter: "blur(8px)", animation: "fadeToast 0.2s ease-out", cursor: "pointer" }}
          >
            <p style={{ margin: 0, fontSize: "0.88rem", color: "var(--carta-text)", lineHeight: 1.4 }}>
              ⭐ {restaurantName || "El local"} recomienda este plato.
            </p>
          </div>
        )}

        {/* "Popular" explanation toggle */}
        {showPopularTooltip && popularDishIds?.has(dish.id) && (
          <div
            onClick={() => setShowPopularTooltip(false)}
            style={{ marginBottom: 10, padding: "10px 14px", borderRadius: 12, background: "color-mix(in srgb, var(--carta-accent, #F4A623) 15%, transparent)", border: "1px solid color-mix(in srgb, var(--carta-accent, #F4A623) 25%, transparent)", backdropFilter: "blur(8px)", WebkitBackdropFilter: "blur(8px)", animation: "fadeToast 0.2s ease-out", cursor: "pointer" }}
          >
            <p style={{ margin: 0, fontSize: "0.88rem", color: "var(--carta-text)", lineHeight: 1.4 }}>
              🔥 Muy pedido hoy por los clientes.
            </p>
          </div>
        )}

        {/* BLOQUE 1: Header — name left + badges right */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, marginBottom: 12 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            {categoryName && <span style={{ color: "var(--carta-detail-sub)", fontSize: "13.5px", fontWeight: 500, textTransform: "uppercase", letterSpacing: "0.8px", marginBottom: 4, display: "block" }}>{categoryName}</span>}
            <h2 style={{ fontSize: "32px", fontWeight: 800, color: "var(--carta-detail-heading)", lineHeight: 1.1, margin: 0, letterSpacing: "-0.5px" }}>
              {dish.name}<AgotadoTag dish={dish} style={{ marginLeft: 10, fontSize: 12, padding: "3px 9px", letterSpacing: ".04em" }} />
            </h2>
            {/* Precio base: se oculta si algún grupo de modificadores usa "precio final por opción". */}
            {dishHidesBasePrice(dish) ? null : discountPercent ? (
              <div style={{ marginTop: 8, display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <span style={{ background: "var(--carta-accent, #F4A623)", color: "#fff", fontSize: "0.78rem", fontWeight: 800, padding: "5px 12px", borderRadius: 8, whiteSpace: "nowrap", letterSpacing: "0.3px" }}>
                  -{discountPercent}% OFERTA
                </span>
                <div style={{ display: "flex", alignItems: "baseline", gap: 6 }}>
                  <span className="line-through" style={{ color: "var(--carta-text3)", fontSize: "14px" }}>${dish.price.toLocaleString("es-CL")}</span>
                  <span style={{ color: "var(--carta-detail-price)", fontSize: "22px", fontWeight: 800 }}>${dish.discountPrice!.toLocaleString("es-CL")}</span>
                </div>
              </div>
            ) : (
              <div style={{ marginTop: 6 }}>
                <span style={{ color: "var(--carta-detail-price)", fontSize: "17px" }}>${dish.price.toLocaleString("es-CL")}</span>
              </div>
            )}
          </div>
          {/* Badge — Recomendado or Popular (only when no discount) */}
          {!discountPercent && (isRec || popularDishIds?.has(dish.id)) && (
          <div style={{ flexShrink: 0 }}>
            {isRec ? (
              <button
                onClick={() => { if (showRecTooltip) { setShowRecTooltip(false); } else { setShowRecTooltip(true); setTimeout(() => setShowRecTooltip(false), 2000); } }}
                style={{ background: "var(--carta-badge-bg)", border: "1px solid color-mix(in srgb, var(--carta-accent, #F4A623) 35%, transparent)", color: "var(--carta-badge-text)", fontSize: "0.85rem", fontWeight: 600, padding: "4px 12px", borderRadius: 50, cursor: "pointer", whiteSpace: "nowrap" }}
              >
                ⭐ Recomendado
              </button>
            ) : (
              <button
                onClick={() => { if (showPopularTooltip) { setShowPopularTooltip(false); } else { setShowPopularTooltip(true); setTimeout(() => setShowPopularTooltip(false), 2000); } }}
                style={{ background: "var(--carta-badge-bg)", border: "1px solid color-mix(in srgb, var(--carta-accent, #F4A623) 35%, transparent)", color: "var(--carta-badge-text)", fontSize: "0.85rem", fontWeight: 600, padding: "4px 12px", borderRadius: 50, cursor: "pointer", whiteSpace: "nowrap" }}
              >
                🔥 Popular hoy
              </button>
            )}
          </div>
          )}
        </div>

        {/* Rating + Stock */}
        {(averageRating || (dish.stockCountdown != null && dish.stockCountdown > 0)) && (
          <div className="flex items-center" style={{ gap: 6, marginBottom: 10 }}>
            {averageRating && <span style={{ background: "var(--carta-badge-bg)", color: "var(--carta-detail-heading)", fontSize: "0.68rem", fontWeight: 600, padding: "3px 10px", borderRadius: 50 }}>★ {averageRating.avg.toFixed(1)}</span>}
            {dish.stockCountdown != null && dish.stockCountdown > 0 && <span style={{ background: "var(--carta-badge-bg)", color: "var(--carta-detail-heading)", fontSize: "0.68rem", fontWeight: 600, padding: "3px 10px", borderRadius: 50 }}>🔥 Quedan {dish.stockCountdown}</span>}
          </div>
        )}


        {/* BLOQUE 2: Description — full width */}
        {desc && (
          <p
            onClick={() => isLongDesc && setExpandedDescs((s) => { const n = new Set(s); if (n.has(dish.id)) n.delete(dish.id); else n.add(dish.id); return new Set(n); })}
            style={{ margin: 0, fontSize: "18px", color: "var(--carta-detail-sub)", lineHeight: 1.5, display: "-webkit-box", WebkitLineClamp: expandDesc ? 999 : 5, WebkitBoxOrient: "vertical", overflow: "hidden", width: "100%", cursor: isLongDesc ? "pointer" : "default" }}
          >{desc}</p>
        )}

        {/* Sellos: dieta, alergenos, picante. Universales + condicionales segun Genio. */}
        {(() => {
          const d = dish as any;
          const ingsList: any[] = d.dishIngredients || [];
          const isFreeOf = (names: string[]) => {
            if (ingsList.length === 0) return false;
            return !ingsList.some((di: any) =>
              di.ingredient?.allergens?.some((a: any) =>
                names.includes(a.name?.toLowerCase?.())
              )
            );
          };
          const hasAny = (regex: RegExp) => {
            if (ingsList.length === 0) return false;
            return ingsList.some((di: any) =>
              di.ingredient?.allergens?.some((a: any) => regex.test(a.name || ""))
            );
          };

          // SEGURO ("sin X"): exige flag explicito === true. No inferimos.
          const glutenFree = d.isGlutenFree === true;
          const lactoseFree = d.isLactoseFree === true;
          const soyFree = d.isSoyFree === true;
          // WARNING ("contiene frutos secos"): cualquier señal — flag o alérgeno en ingredientes
          const containsNuts = d.containsNuts === true || hasAny(/man[ií]|nuez|nueces|almendr|frutos secos|avellana|pistach|mara[nñ]on|cashew/i);
          // SEGURO frutos secos para badge condicional: requiere flag explicito === false (no null)
          const explicitlyNutsFree = d.containsNuts === false && !hasAny(/man[ií]|nuez|nueces|almendr|frutos secos|avellana|pistach|mara[nñ]on|cashew/i);

          // Genio restrictions del usuario (acepta valores legacy y nuevos)
          const userR = genioRestrictions.map(r => r.toLowerCase());
          const NUT_ALIASES_DM = ["frutos secos", "maní", "mani", "nueces", "almendras", "nuez", "almendra"];
          const userWantsLactose = userR.includes("lactosa");
          const userWantsSoy = userR.includes("soya") || userR.includes("soja");
          const userWantsNutsFree = userR.some(r => NUT_ALIASES_DM.includes(r));

          const seals: { emoji: string; label: string; bg: string; color: string; forYou?: boolean; warning?: boolean }[] = [];
          // UNIVERSAL: dieta
          if (d.dishDiet === "VEGAN") seals.push({ emoji: "🌿", label: "Vegano", bg: "rgba(34,197,94,0.15)", color: "#4ade80" });
          else if (d.dishDiet === "VEGETARIAN") seals.push({ emoji: "🥗", label: "Vegetariano", bg: "rgba(34,197,94,0.12)", color: "#4ade80" });
          // UNIVERSAL: picante
          if (d.isSpicy) seals.push({ emoji: "🌶️", label: "Picante", bg: "rgba(239,68,68,0.12)", color: "#f87171" });
          // UNIVERSAL: sin gluten
          if (glutenFree) seals.push({ emoji: "🌾", label: "Sin gluten", bg: "rgba(212,160,71,0.16)", color: "#d4a047" });
          // UNIVERSAL: contiene frutos secos (informativo, mismo estilo que el resto)
          if (containsNuts) seals.push({ emoji: "🥜", label: "Frutos secos", bg: "rgba(234,88,12,0.12)", color: "#fb923c" });
          // CONDICIONAL: sin lactosa (solo si usuario tiene la restriccion)
          if (lactoseFree && userWantsLactose) seals.push({ emoji: "🥛", label: "Sin lactosa", bg: "rgba(96,165,250,0.15)", color: "#60a5fa", forYou: true });
          // CONDICIONAL: sin soya
          if (soyFree && userWantsSoy) seals.push({ emoji: "🫘", label: "Sin soya", bg: "rgba(52,211,153,0.15)", color: "#34d399", forYou: true });
          // CONDICIONAL: sin frutos secos (solo si usuario tiene la restriccion Y el plato lo confirma explicito)
          if (explicitlyNutsFree && userWantsNutsFree) seals.push({ emoji: "🥜", label: "Sin frutos secos", bg: "rgba(192,138,91,0.14)", color: "#854d0e", forYou: true });

          if (seals.length === 0) return null;
          return (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 16 }}>
              {seals.map((s) => (
                <span
                  key={s.label}
                  style={{
                    display: "inline-flex", alignItems: "center", gap: 5,
                    padding: (s.forYou || s.warning) ? "4px 12px" : "5px 12px",
                    borderRadius: 50, background: s.bg, color: s.color,
                    fontSize: "13px", fontWeight: 600, whiteSpace: "nowrap",
                    border: s.warning
                      ? "1px solid rgba(234,88,12,0.45)"
                      : s.forYou ? "1px solid color-mix(in srgb, var(--carta-accent, #F4A623) 55%, transparent)" : "none",
                    boxShadow: s.warning
                      ? "0 0 0 2px rgba(234,88,12,0.10)"
                      : s.forYou ? "0 0 0 2px color-mix(in srgb, var(--carta-accent, #F4A623) 8%, transparent)" : "none",
                  }}
                  title={s.warning ? "Este plato contiene frutos secos — confirmar con el local en caso de alergia" : (s.forYou ? "Coincide con tus preferencias de Genio" : undefined)}
                >
                  <span aria-hidden>{s.emoji}</span>
                  <span>{s.label}</span>
                  {s.forYou && <span style={{ fontSize: "10px", color: "var(--carta-accent, #F4A623)", fontWeight: 700, marginLeft: 2 }}>· para ti</span>}
                </span>
              ))}
            </div>
          );
        })()}

        {/* Modifier options */}
        {(() => {
          const templates = (dish as any).modifierTemplates || [];
          const allGroups = templates.flatMap((t: any) => t.groups || []);
          if (allGroups.length === 0) return null;

          const basePrice = dishBasePrice(dish);
          // Map options directly — no splitting, each option is one row
          const mapOptions = (options: any[]) =>
            options.map((o: any) => ({ name: o.name, price: o.priceAdjustment || 0, description: o.description, imageUrl: o.imageUrl }));

          return (
            <div style={{ marginTop: 24 }}>
              {allGroups.map((g: any) => {
                const options = g.options || [];
                if (options.length === 0) return null;
                const rows = mapOptions(options);

                return (
                  <div key={g.id} style={{ marginBottom: 16 }}>
                    <p style={{ color: "var(--carta-detail-sub)", fontSize: "13.5px", fontWeight: 500, margin: "0 0 4px", textTransform: "uppercase", letterSpacing: "0.8px" }}>{g.name}</p>
                    <div>
                      {rows.map((row, i) => (
                        <div key={i} style={{ padding: "10px 0", borderBottom: i < rows.length - 1 ? "1px solid var(--carta-card-border)" : "none" }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                            {row.imageUrl && (
                              <img src={row.imageUrl} alt="" style={{ width: 36, height: 36, borderRadius: 6, objectFit: "cover", flexShrink: 0 }} />
                            )}
                            <span style={{ color: "var(--carta-text)", fontSize: "0.92rem", fontWeight: 600, flex: 1 }}>{row.name}</span>
                            {(() => {
                              const lbl = optionPriceLabel(g, row.price, basePrice);
                              return lbl.show ? (
                                <span style={{ color: "var(--carta-detail-sub)", fontSize: "0.85rem", fontWeight: 400, flexShrink: 0, marginLeft: 12 }}>
                                  {lbl.text}
                                </span>
                              ) : null;
                            })()}
                          </div>
                          {row.description && (
                            <p style={{ color: "var(--carta-text3)", fontSize: "0.85rem", margin: "4px 0 0", lineHeight: 1.4 }}>{row.description}</p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          );
        })()}

        {/* Cross-sell suggestions — PREMIUM only */}
        {(() => {
          if (restaurantPlan && restaurantPlan !== "PREMIUM") return null;
          const { title, items: suggestions } = crossSell;
          if (suggestions.length === 0) return null;
          // SUGGESTION_SHOWN tracking removed — 825K+ rows sin valor accionable
          return (
            <div style={{ marginTop: 32 }}>
              <p style={{ fontSize: "0.82rem", color: "var(--carta-text3)", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 10, fontWeight: 600 }}>{title}</p>
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {suggestions.map((s) => (
                  <div
                    key={s.dish.id}
                    onClick={() => {
                      track(restaurantId, "SUGGESTION_CLICK", { dishId: s.dish.id, metadata: { fromDishId: dish.id, reason: s.reason } });
                      onChangeDish(s.dish);
                    }}
                    style={{ display: "flex", gap: 14, padding: "16px 18px", background: "var(--carta-card-border)", borderRadius: 16, cursor: "pointer" }}
                  >
                    {s.dish.photos?.[0] && !failedImages.has(s.dish.id) ? (
                      <div style={{ position: "relative", width: 78, height: 78, borderRadius: "50%", overflow: "hidden", flexShrink: 0, background: "var(--carta-img-placeholder)" }}>
                        <img
                          src={s.dish.photos[0]}
                          alt={s.dish.name}
                          loading="lazy"
                          onError={() => setFailedImages((prev) => new Set(prev).add(s.dish.id))}
                          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }}
                        />
                      </div>
                    ) : (
                      <div style={{ width: 78, height: 78, borderRadius: "50%", background: "var(--carta-img-placeholder)", flexShrink: 0, display: "grid", placeItems: "center", fontSize: "1.6rem", opacity: 0.5 }}>🍽</div>
                    )}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      {(s.dish.tags?.includes("RECOMMENDED") || popularDishIds?.has(s.dish.id)) && (
                        <div style={{ display: "flex", gap: 5, marginBottom: 4 }}>
                          {s.dish.tags?.includes("RECOMMENDED") && <span style={{ fontSize: "0.62rem", fontWeight: 600, padding: "2px 7px", borderRadius: 4, background: "var(--carta-badge-bg)", color: "var(--carta-badge-text)" }}>⭐ Recomendado</span>}
                          {popularDishIds?.has(s.dish.id) && !s.dish.tags?.includes("RECOMMENDED") && <span style={{ fontSize: "0.62rem", fontWeight: 600, padding: "2px 7px", borderRadius: 4, background: "rgba(239,68,68,0.10)", color: "#dc2626" }}>🔥 Popular hoy</span>}
                        </div>
                      )}
                      <p style={{ fontSize: "1.05rem", fontWeight: 600, color: "var(--carta-detail-heading)", margin: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {s.dish.name}
                        {(s.dish as any).dishDiet === "VEGAN" && <>{" "}<span style={{ fontSize: "12px", verticalAlign: "middle" }}>🌿</span></>}
                        {(s.dish as any).dishDiet === "VEGETARIAN" && <>{" "}<span style={{ fontSize: "12px", verticalAlign: "middle" }}>🥗</span></>}
                        {(s.dish as any).isSpicy && <>{" "}<span style={{ fontSize: "12px", verticalAlign: "middle" }}>🌶️</span></>}
                      </p>
                      {s.dish.description && (
                        <p style={{ fontSize: "0.92rem", color: "var(--carta-detail-sub)", margin: "4px 0 0", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden", lineHeight: 1.4 }}>{s.dish.description}</p>
                      )}
                      <span style={{ fontSize: "0.9rem", color: "var(--carta-detail-price)", fontWeight: 400, marginTop: 4, display: "block" }}>${s.dish.price.toLocaleString("es-CL")}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })()}
      </div>

    </div>
  );
}
