"use client";
import { useState, useMemo, useRef, useCallback, useEffect } from "react";
import { capturePendingCouponFromUrl } from "@/lib/ecommerce/pendingCoupon";
import { Toaster, toast } from "sonner";
import { ShoppingCart, Search, Plus, Minus, X, MapPin, Store, ChevronDown, ChevronLeft, ChevronRight, Pencil, Menu as MenuIcon, Heart, User, Clock, Motorbike, Lock, UtensilsCrossed, Phone, MessageCircle } from "lucide-react";
import BienvenidaCliente from "./BienvenidaCliente";
import ParaTiCliente from "./ParaTiCliente";
import CodigoCasillas from "./CodigoCasillas";
import CustomerMenu, { BeneficiosLogin, type CustomerMenuView } from "./CustomerMenu";
import { RedesLocal, BotonesApp, redesDe } from "./MenuLocal";
import type { StoreTenant, StoreCategory, StoreProduct, BrandBranch } from "@/lib/ecommerce/storefront-data";
import { useCartStore } from "@/lib/ecommerce/cart-store";
import { clp, slugify } from "@/lib/ecommerce/format";
import { useFavicon } from "@/lib/ecommerce/useFavicon";
import ProductModal from "./ProductModal";
import StoreStyles from "./StoreStyles";
import { trackStoreView, trackDishView, trackCartAdd, trackCartView, trackSessionEnd, trackScrollCategory, trackSearch, trackModifierOpen } from "@/lib/ecommerce/storeAnalytics";
import { type BrandControls, shortAddr, DeliveryModal } from "./StoreFront";
import StoreFooter from "./StoreFooter";
import CartDrawer from "./CartDrawer";
import { useGoogleMaps } from "@/lib/ecommerce/useGoogleMaps";
import PageContentRenderer from "./PageContentRenderer";
import { storeFontById, storeFontHref, storeFontVarsFor, bgPhotoLayer, DEFAULT_BG_VEIL } from "@/lib/ecommerce/storeFonts";
const PageContentRendererLazy = PageContentRenderer;

const MODERN_SANS_DEFAULT = "'DM Sans', 'Inter', system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const modernFontVarsDefault: React.CSSProperties = {
  fontFamily: MODERN_SANS_DEFAULT,
  ["--font-body" as string]: MODERN_SANS_DEFAULT,
  ["--font-display" as string]: MODERN_SANS_DEFAULT,
  ["--font-category" as string]: MODERN_SANS_DEFAULT,
  ["--font-product-name" as string]: MODERN_SANS_DEFAULT,
  ["--font-product-detail" as string]: MODERN_SANS_DEFAULT,
} as React.CSSProperties;

interface Props {
  tenant: StoreTenant;
  categories: StoreCategory[];
  products: StoreProduct[];
  basePath?: string;
  brandControls?: BrandControls;
  siblings?: BrandBranch[];
  initialProductSlug?: string;
  pages?: import("@/lib/ecommerce/page-blocks").EcommercePageData[];
  initialPageSlug?: string;
}

function fbTrack(event: string, params?: Record<string, unknown>) {
  try { (window as any).fbq?.("track", event, params); } catch {}
}

function isDarkHex(hex?: string): boolean {
  if (!hex) return false;
  const m = hex.replace("#", "").trim();
  const s = m.length === 3 ? m.split("").map((c) => c + c).join("") : m;
  if (s.length < 6) return false;
  const r = parseInt(s.slice(0, 2), 16), g = parseInt(s.slice(2, 4), 16), b = parseInt(s.slice(4, 6), 16);
  if ([r, g, b].some((n) => Number.isNaN(n))) return false;
  return (r * 299 + g * 587 + b * 114) / 1000 < 140;
}


export default function ModernStoreFront({ tenant, categories, products, basePath, brandControls, siblings, initialProductSlug, pages = [], initialPageSlug }: Props) {
  const storeBase = basePath ?? `/ecommerce/${tenant.slug}`;
  // ?coupon=CODE (link del email de recuperación): el checkout lo aplica solo.
  useEffect(() => { capturePendingCouponFromUrl(); }, []);
  const communeSlug = tenant.commune ? slugify(tenant.commune) : "";
  const brandMode = !!brandControls;
  const hasBranch = brandControls?.hasBranch ?? false;
  const primaryColor = tenant.primaryColor;
  const categoryColor = tenant.categoryColor;
  // Fondo de la tienda (configurable en Diseño). El tema modern nació beige #f5f3ee.
  const pageBg = tenant.pageBgColor || "#f5f3ee";
  // Tipografía elegida en Diseño (si no eligió, DM Sans como siempre).
  const fuente = storeFontById(tenant.storeFont);
  const MODERN_SANS = fuente ? fuente.family : MODERN_SANS_DEFAULT;
  const modernFontVars = (fuente ? storeFontVarsFor(fuente.family) : modernFontVarsDefault) as React.CSSProperties;
  const headerDark = isDarkHex(tenant.headerBgColor);
  useFavicon(tenant.faviconUrl || tenant.logoUrl);

  const [activeCat, setActiveCat] = useState<string | null>(null);
  const pageSlugs = pages.filter(p => p.pageType === "content").map(p => p.slug);
  type ViewMode = "carta" | "locales" | "branch-detail" | `page:${string}`;
  const [activeView, setActiveView] = useState<ViewMode>(() => {
    try {
      const path = window.location.pathname;
      if (path.endsWith("/locales")) return "locales";
      if (path.endsWith("/local")) return "branch-detail";
      if (initialPageSlug) return `page:${initialPageSlug}`;
      const lastSeg = path.split("/").pop() || "";
      if (pageSlugs.includes(lastSeg)) return `page:${lastSeg}`;
      return "carta";
    } catch { return "carta"; }
  });
  // Sync URL with view
  useEffect(() => {
    try {
      const base = window.location.pathname.replace(/\/(locales|local|[a-z0-9-]+)$/, "").replace(/\/$/, "") || "";
      const target = activeView === "locales" ? `${base}/locales`
        : activeView === "branch-detail" ? `${base}/local`
        : activeView.startsWith("page:") ? `${base}/${activeView.slice(5)}`
        : (base || "/");
      if (window.location.pathname !== target) window.history.pushState(null, "", target);
    } catch {}
  }, [activeView]);
  // Handle browser back/forward
  useEffect(() => {
    const onPop = () => {
      const path = window.location.pathname;
      if (path.endsWith("/locales")) setActiveView("locales");
      else if (path.endsWith("/local")) setActiveView("branch-detail");
      else {
        const lastSeg = path.split("/").pop() || "";
        if (pageSlugs.includes(lastSeg)) setActiveView(`page:${lastSeg}`);
        else setActiveView("carta");
      }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  const [search, setSearch] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<StoreProduct | null>(null);
  const selectedProductRef = useRef<StoreProduct | null>(null);
  const viewedCatIdsRef = useRef<Set<string>>(new Set());
  const [viewedProductIds, setViewedProductIds] = useState<Set<string>>(new Set());

  // Load viewed products from localStorage on mount
  const VIEWED_KEY = `qc-viewed:${tenant.id}`;
  useEffect(() => {
    try {
      const stored = localStorage.getItem(VIEWED_KEY);
      if (stored) {
        const ids = JSON.parse(stored) as string[];
        if (Array.isArray(ids)) {
          setViewedProductIds(new Set(ids.slice(-50))); // keep last 50
          ids.forEach(id => {
            const p = products.find(x => x.id === id);
            if (p) viewedCatIdsRef.current.add(p.category_id);
          });
        }
      }
    } catch {}
  }, [tenant.id, VIEWED_KEY, products]);

  // Save viewed product to localStorage
  const trackViewed = useCallback((productId: string, categoryId: string) => {
    setViewedProductIds(prev => {
      const next = new Set(prev);
      next.add(productId);
      try { localStorage.setItem(VIEWED_KEY, JSON.stringify([...next].slice(-50))); } catch {}
      return next;
    });
    viewedCatIdsRef.current.add(categoryId);
  }, [VIEWED_KEY]);
  const [deliveryModalOpen, setDeliveryModalOpen] = useState(false);
  const [cartDrawerOpen, setCartDrawerOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuView, setMenuView] = useState<CustomerMenuView>("root");
  const [menuLoginExpanded, setMenuLoginExpanded] = useState(false);
  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const openMenu = useCallback((v: CustomerMenuView) => { setMenuView(v); setMenuLoginExpanded(false); setMenuOpen(true); }, []);
  const dishOpenAtRef = useRef<number>(0);
  const dishAddedToCartRef = useRef<boolean>(false);
  const sessionStartRef = useRef<number>(Date.now());
  const dishesViewedRef = useRef<number>(0);
  const catById = useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories]);
  const productsRef = useRef(products);
  useEffect(() => { productsRef.current = products; }, [products]);

  // Hamburger drawer
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerClosing, setDrawerClosing] = useState(false);
  const closeDrawer = useCallback(() => {
    setDrawerClosing(true);
    setTimeout(() => { setDrawerOpen(false); setDrawerClosing(false); }, 150);
  }, []);

  // Header scroll blur
  const [headerScrolled, setHeaderScrolled] = useState(false);
  useEffect(() => {
    function onScroll() { setHeaderScrolled(window.scrollY > 10); }
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const openProduct = useCallback((p: StoreProduct) => {
    selectedProductRef.current = p;
    dishOpenAtRef.current = Date.now();
    dishAddedToCartRef.current = false;
    dishesViewedRef.current += 1;
    viewedCatIdsRef.current.add(p.category_id);
    trackViewed(p.id, p.category_id);
    setSelectedProduct(p);
    try {
      const catSlug = slugify(catById.get(p.category_id) ?? "");
      const productSlug = slugify(p.name);
      const segments = [communeSlug, catSlug, productSlug].filter(Boolean);
      window.history.replaceState(null, "", `${storeBase}/${segments.join("/")}`);
    } catch { /* noop */ }
    fbTrack("ViewContent", { content_ids: [p.id], content_name: p.name, content_type: "product", value: p.price, currency: "CLP" });
    if (p.option_groups && p.option_groups.length > 0) trackModifierOpen(tenant.id, p.id, p.name);
  }, [tenant.id, catById, communeSlug, storeBase]);

  const [cartBump, setCartBump] = useState(false);
  const [hoursModalOpen, setHoursModalOpen] = useState(
    () => !brandControls?.resolving && !(brandControls && !brandControls.hasBranch) && !tenant.openStatus.open && !tenant.scheduledOrdersEnabled && !!tenant.weeklyHours
  );
  const [mounted, setMounted] = useState(false);
  const [favIds, setFavIds] = useState<Set<string>>(new Set());
  const [loggedIn, setLoggedIn] = useState<boolean | null>(null);
  const [userName, setUserName] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);

  const catNavRef = useRef<HTMLDivElement>(null);
  const catScrollRef = useRef<HTMLDivElement>(null);
  const lockSpyRef = useRef(false);

  // Category scroll arrows
  const [catScroll, setCatScroll] = useState({ left: false, right: false });
  const updateCatScroll = useCallback(() => {
    const el = catScrollRef.current;
    if (!el) { setCatScroll({ left: false, right: false }); return; }
    const maxScroll = el.scrollWidth - el.clientWidth;
    setCatScroll({ left: el.scrollLeft > 4, right: el.scrollLeft < maxScroll - 4 });
  }, []);
  const scrollCats = (dir: 1 | -1) => {
    const el = catScrollRef.current;
    if (el) el.scrollBy({ left: dir * el.clientWidth * 0.7, behavior: "smooth" });
  };
  useEffect(() => {
    updateCatScroll();
    const el = catScrollRef.current;
    if (!el) return;
    el.addEventListener("scroll", updateCatScroll, { passive: true });
    window.addEventListener("resize", updateCatScroll);
    return () => { el.removeEventListener("scroll", updateCatScroll); window.removeEventListener("resize", updateCatScroll); };
  }, [updateCatScroll, categories.length, searchOpen]);

  const setRestaurantId = useCartStore((s) => s.setRestaurantId);
  const repriceItems = useCartStore((s) => s.repriceItems);
  const itemCount = useCartStore((s) => s.itemCount());

  useEffect(() => {
    setMounted(true);
    trackStoreView(tenant.id);
  }, [tenant.id]);

  // Scroll category tracking via IntersectionObserver
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const timers = new Map<string, ReturnType<typeof setTimeout>>();
    const catMap = new Map(categories.map((c) => [c.id, c.name]));
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        const id = entry.target.id.replace("cat-", "");
        if (entry.isIntersecting) {
          if (!timers.has(id)) {
            timers.set(id, setTimeout(() => {
              trackScrollCategory(tenant.id, id, catMap.get(id) ?? id);
              timers.delete(id);
            }, 2000));
          }
        } else {
          const t = timers.get(id);
          if (t) { clearTimeout(t); timers.delete(id); }
        }
      }
    }, { threshold: 0.5 });
    categories.forEach((c) => {
      const el = document.getElementById(`cat-${c.id}`);
      if (el) observer.observe(el);
    });
    return () => { observer.disconnect(); timers.forEach(clearTimeout); };
  }, [tenant.id, categories]);

  useEffect(() => { if (brandMode) return; setRestaurantId(tenant.id); repriceItems(products); }, [tenant.id, products, setRestaurantId, repriceItems, brandMode]);

  const openDelivery = useCallback(() => {
    if (brandMode) { brandControls!.onRequireBranch(null); return; }
    setDeliveryModalOpen(true);
  }, [brandMode, brandControls]);

  const openCart = useCallback(() => {
    if (brandMode && !hasBranch) { brandControls!.onRequireBranch(null); return; }
    const cartValue = useCartStore.getState().subtotal?.() ?? 0;
    trackCartView(tenant.id, useCartStore.getState().itemCount(), cartValue);
    setCartDrawerOpen(true);
  }, [brandMode, hasBranch, brandControls, tenant.id]);

  // Open menu from URL param
  useEffect(() => {
    try {
      const sp = new URLSearchParams(window.location.search);
      const m = sp.get("menu");
      if (!m) return;
      const view: CustomerMenuView = m === "favorites" ? "favorites" : m === "contact" ? "contact" : m === "orders" ? "orders" : "root";
      openMenu(view);
      sp.delete("menu");
      const qs = sp.toString();
      window.history.replaceState(null, "", window.location.pathname + (qs ? `?${qs}` : "") + window.location.hash);
    } catch { /* noop */ }
  }, [openMenu]);

  // Open product from initial slug
  const initialProductOpenedRef = useRef(false);
  useEffect(() => {
    if (initialProductOpenedRef.current) return;
    if (!initialProductSlug) return;
    const product = products.find((p) => slugify(p.name) === initialProductSlug);
    if (product) {
      initialProductOpenedRef.current = true;
      openProduct(product);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialProductSlug]);

  // Favorites
  const pendingFavRef = useRef<string | null>(null);
  const loadFavState = useCallback(async () => {
    if (!tenant.favoritesEnabled) return;
    let isLogged = false;
    try {
      const d = await fetch("/api/qr/user/me").then((r) => (r.ok ? r.json() : null));
      isLogged = !!d?.user;
      if (d?.user) { setUserName(d.user.name || null); setUserEmail(d.user.email || null); }
    } catch {}
    setLoggedIn(isLogged);
    const pend = pendingFavRef.current;
    if (pend && isLogged) {
      pendingFavRef.current = null;
      await fetch("/api/qr/favorites", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dishId: pend, restaurantId: tenant.id }) }).catch(() => {});
    }
    try {
      const f = await fetch("/api/qr/favorites").then((r) => (r.ok ? r.json() : null));
      if (Array.isArray(f?.dishIds)) setFavIds(new Set(f.dishIds));
    } catch {}
  }, [tenant.favoritesEnabled, tenant.id]);
  useEffect(() => { loadFavState(); }, [loadFavState]);

  const promptLogin = useCallback((dishId: string) => {
    pendingFavRef.current = dishId;
    setMenuView("root");
    setMenuLoginExpanded(true);
    setMenuOpen(true);
    toast("Inicia sesión para guardar tus favoritos");
  }, []);

  const toggleFav = useCallback((dishId: string) => {
    setFavIds((prev) => {
      const next = new Set(prev);
      const isFav = next.has(dishId);
      if (isFav) { next.delete(dishId); fetch(`/api/qr/favorites?dishId=${encodeURIComponent(dishId)}`, { method: "DELETE" }).catch(() => {}); }
      else { next.add(dishId); fetch("/api/qr/favorites", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dishId, restaurantId: tenant.id }) }).catch(() => {}); }
      return next;
    });
  }, [tenant.id]);

  // Cart bump animation
  useEffect(() => {
    function handleAdded(ev: Event) {
      setCartBump(true);
      setTimeout(() => setCartBump(false), 450);
      // «Suelen pedirlo con» agrega OTRO producto desde la ficha: se registra ese, no el que está abierto.
      const otro = (ev as CustomEvent<{ productId?: string } | null>).detail?.productId;
      if (otro) {
        const q = productsRef.current.find((x) => x.id === otro);
        if (q) { fbTrack("AddToCart", { content_ids: [q.id], content_name: q.name, content_type: "product", value: q.price, currency: "CLP" }); trackCartAdd(tenant.id, q.id, q.name, q.price); }
        return;
      }
      const p = selectedProductRef.current;
      if (p) {
        dishAddedToCartRef.current = true;
        fbTrack("AddToCart", { content_ids: [p.id], content_name: p.name, content_type: "product", value: p.price, currency: "CLP" });
        trackCartAdd(tenant.id, p.id, p.name, p.price);
      }
    }
    window.addEventListener("cart:item-added", handleAdded);
    return () => window.removeEventListener("cart:item-added", handleAdded);
  }, [tenant.id]);

  // Session end tracking
  useEffect(() => {
    const getCartValue = () => {
      try { return useCartStore.getState().subtotal?.() ?? 0; } catch { return 0; }
    };
    const handleUnload = () => {
      trackSessionEnd(tenant.id, Date.now() - sessionStartRef.current, dishesViewedRef.current, getCartValue());
    };
    window.addEventListener("beforeunload", handleUnload);
    return () => window.removeEventListener("beforeunload", handleUnload);
  }, [tenant.id]);

  // Search and filter
  const filtered = useMemo(() => {
    if (!search.trim()) return products;
    const q = search.toLowerCase();
    return products.filter((p) => p.name.toLowerCase().includes(q) || (p.description ?? "").toLowerCase().includes(q));
  }, [products, search]);

  useEffect(() => {
    if (!search.trim() || filtered.length > 0) return;
    const t = setTimeout(() => trackSearch(tenant.id, search.trim()), 1000);
    return () => clearTimeout(t);
  }, [search, filtered.length, tenant.id]);

  const byCategory = useMemo(() => {
    const map = new Map<string, StoreProduct[]>();
    for (const cat of categories) map.set(cat.id, []);
    for (const p of filtered) {
      if (!map.has(p.category_id)) map.set(p.category_id, []);
      map.get(p.category_id)!.push(p);
    }
    return map;
  }, [filtered, categories]);

  // "Inspirado en lo que has visto" — sugerencias inteligentes basadas en historial
  // Se recalcula cada vez que viewedProductIds cambia (en vivo al ver productos)
  const suggestions = useMemo(() => {
    const viewedCats = viewedCatIdsRef.current;
    const candidates = products.filter(p => p.image_url && !p.is_sold_out);

    // Necesita al menos 3 productos vistos para tener suficiente contexto
    if (viewedProductIds.size < 3) return [];

    // Calcular qué categorías ha visto más (frecuencia)
    const catFreq = new Map<string, number>();
    for (const id of viewedProductIds) {
      const p = products.find(x => x.id === id);
      if (p) catFreq.set(p.category_id, (catFreq.get(p.category_id) || 0) + 1);
    }

    // Precio promedio de lo que ha visto (para sugerir rango similar)
    const viewedPrices = [...viewedProductIds].map(id => products.find(x => x.id === id)?.price ?? 0).filter(p => p > 0);
    const avgPrice = viewedPrices.length > 0 ? viewedPrices.reduce((a, b) => a + b, 0) / viewedPrices.length : 0;

    // Productos no vistos
    const unseen = candidates.filter(p => !viewedProductIds.has(p.id));

    // Scoring inteligente
    const scored = unseen.map(p => {
      let score = 0;
      // Categoría visitada: más puntos cuantas más veces se visitó esa categoría
      const catVisits = catFreq.get(p.category_id) || 0;
      score += catVisits * 25;
      // Rango de precio similar (+15 si está dentro del ±40% del promedio)
      if (avgPrice > 0 && p.price >= avgPrice * 0.6 && p.price <= avgPrice * 1.4) score += 15;
      // Destacados / promos
      score += (p.is_hero ? 12 : 0) + (p.daily_badge ? 10 : 0) + (p.new_badge ? 8 : 0) + (p.original_price ? 6 : 0);
      return { p, score };
    });

    scored.sort((a, b) => b.score - a.score);

    // Solo mostrar si hay al menos 3 sugerencias con score > 0
    const relevant = scored.filter(s => s.score > 0);
    return relevant.length >= 3 ? relevant.slice(0, 8).map(s => s.p) : [];
  }, [products, viewedProductIds]);

  const alignCatChip = useCallback((catId: string) => {
    const cont = catScrollRef.current;
    if (!cont) return;
    const chip = cont.querySelector<HTMLElement>(`[data-cat="${catId}"]`);
    if (!chip) return;
    const delta = chip.getBoundingClientRect().left - cont.getBoundingClientRect().left;
    cont.scrollTo({ left: Math.max(0, cont.scrollLeft + delta - 8), behavior: "smooth" });
  }, []);

  const scrollToCategory = useCallback((catId: string) => {
    const el = document.getElementById(`cat-${catId}`);
    if (!el) return;
    const offset = (catNavRef.current?.offsetHeight ?? 56) + 8;
    const y = el.getBoundingClientRect().top + window.scrollY - offset;
    setActiveCat(catId);
    alignCatChip(catId);
    lockSpyRef.current = true;
    setTimeout(() => { lockSpyRef.current = false; }, 700);
    window.scrollTo({ top: y, behavior: "smooth" });
  }, [alignCatChip]);

  // Scroll spy for categories (+ sugeridos)
  useEffect(() => {
    function onScroll() {
      if (lockSpyRef.current) return;
      const offset = (catNavRef.current?.offsetHeight ?? 56) + 16;
      let current: string | null = null;

      for (const cat of categories) {
        const el = document.getElementById(`cat-${cat.id}`);
        if (!el) continue;
        if (el.getBoundingClientRect().top - offset <= 0) current = cat.id;
        else break;
      }

      if (!current && categories.length) current = categories[0].id;
      if (current) {
        setActiveCat((prev) => {
          if (prev !== current) alignCatChip(current!);
          return current;
        });
      }
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener("scroll", onScroll);
  }, [categories, alignCatChip]);

  // Native status bar (Capacitor)
  useEffect(() => {
    const Cap = (window as unknown as { Capacitor?: Record<string, any> }).Capacitor;
    const SB = Cap?.Plugins?.StatusBar;
    if (!SB || !Cap?.isNativePlatform?.()) return;
    (async () => {
      try {
        await SB.setStyle({ style: headerDark ? "DARK" : "LIGHT" });
        if (Cap.getPlatform?.() === "android") {
          if (tenant.headerBgColor) await SB.setBackgroundColor({ color: tenant.headerBgColor });
          await SB.setOverlaysWebView({ overlay: false });
        }
      } catch {}
    })();
  }, [headerDark, tenant.headerBgColor]);

  const badge = mounted ? itemCount : 0;

  // Quick add to cart (no required modifiers)
  // Fly-to-cart animation
  const flyToCart = useCallback((imgUrl: string | null, sourceEl?: HTMLElement | null) => {
    try {
      // Find the visible cart icon (there may be multiple — mobile + desktop headers)
      const all = document.querySelectorAll<HTMLElement>('[aria-label="Ver carrito"]');
      let cartIcon: HTMLElement | null = null;
      for (const el of all) {
        if (el.offsetParent !== null || el.getBoundingClientRect().width > 0) { cartIcon = el; break; }
      }
      if (!cartIcon || !imgUrl) return;
      const cartRect = cartIcon.getBoundingClientRect();
      const startX = sourceEl ? sourceEl.getBoundingClientRect().left + sourceEl.getBoundingClientRect().width / 2 : window.innerWidth / 2;
      const startY = sourceEl ? sourceEl.getBoundingClientRect().top : window.innerHeight / 2;
      const endX = cartRect.left + cartRect.width / 2;
      const endY = cartRect.top + cartRect.height / 2;

      const el = document.createElement("div");
      el.style.cssText = `position:fixed;z-index:9999;width:44px;height:44px;border-radius:50%;overflow:hidden;pointer-events:none;left:${startX - 22}px;top:${startY - 22}px;box-shadow:0 4px 16px rgba(0,0,0,0.2);transition:all 0.55s cubic-bezier(0.2,0.8,0.2,1);opacity:1;transform:scale(1);`;
      const img = document.createElement("img");
      img.src = imgUrl;
      img.style.cssText = "width:100%;height:100%;object-fit:cover;";
      el.appendChild(img);
      document.body.appendChild(el);

      requestAnimationFrame(() => {
        el.style.left = `${endX - 10}px`;
        el.style.top = `${endY - 10}px`;
        el.style.width = "20px";
        el.style.height = "20px";
        el.style.opacity = "0.4";
        el.style.transform = "scale(0.3)";
      });
      setTimeout(() => el.remove(), 600);
    } catch {}
  }, []);

  const quickAddToCart = useCallback((p: StoreProduct, sourceEl?: HTMLElement | null) => {
    if (brandMode && !hasBranch) { brandControls!.onRequireBranch(p); return; }
    selectedProductRef.current = p;
    flyToCart(p.image_url, sourceEl);
    useCartStore.getState().addItem({
      product_id: p.id,
      name: p.name,
      unit_price: p.price,
      base_price: p.price,
      quantity: 1,
      image_url: p.image_url ?? null,
      toteat_code: p.toteat_code ?? null,
      is_happy_hour: false,
      promo_id: p.promo_id ?? null,
      options: [],
    });
    window.dispatchEvent(new Event("cart:item-added"));
  }, [brandMode, hasBranch, brandControls, flyToCart]);

  const hasRequiredModifiers = useCallback((p: StoreProduct) => {
    return p.option_groups?.some((g) => g.is_required) ?? false;
  }, []);

  // Delivery bar data
  const { deliveryType, deliveryAddress, deliverySelected } = useCartStore();
  const estimatedTime = deliverySelected ? ((deliveryType === "delivery" ? tenant.waitTimeDelivery : tenant.waitTimePickup) || tenant.waitTime || "") : "";

  return (
    <div className="qc-storefront min-h-screen flex flex-col" style={{ ...modernFontVars, paddingTop: "env(safe-area-inset-top)", background: pageBg, ...(tenant.pageBgImageUrl ? { isolation: "isolate" as const } : {}) }}>
      {/* Foto de fondo (Diseño), fija detrás de la carta y cubierta con un velo del color de fondo. */}
      {tenant.pageBgImageUrl && <div aria-hidden style={{ position: "fixed", inset: 0, zIndex: -1, pointerEvents: "none", background: bgPhotoLayer(tenant.pageBgImageUrl, pageBg, tenant.pageBgImageVeil ?? DEFAULT_BG_VEIL) }} />}
      {/* Desktop: tipografía más grande para mejor legibilidad */}
      <style>{`
        @media (min-width: 768px) {
          .qc-storefront .qc-product-name { font-size: 19px !important; }
          .qc-storefront .qc-product-desc { font-size: 15.5px !important; }
          .qc-storefront .qc-product-price { font-size: 16.5px !important; }
          .qc-storefront .qc-cat-title { font-size: 15px !important; letter-spacing: 0.18em !important; }
        }
      `}</style>
      {/* Load DM Sans from Google Fonts */}
      {/* eslint-disable-next-line @next/next/no-page-custom-font */}
      {fuente ? <link rel="stylesheet" href={storeFontHref(fuente)} /> : <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=DM+Sans:ital,opsz,wght@0,9..40,300;0,9..40,400;0,9..40,500;0,9..40,600;0,9..40,700;0,9..40,800;1,9..40,400&display=swap" />}
      <style dangerouslySetInnerHTML={{ __html: `html{background:${tenant.headerBgColor || "#ffffff"};overscroll-behavior-y:none}body{overscroll-behavior-y:none}.qc-storefront,.qc-storefront *,.qc-storefront ::before,.qc-storefront ::after{font-family:${MODERN_SANS}}.qc-storefront button,.qc-storefront a,.qc-storefront [role=button]{cursor:pointer}@keyframes qc-cart-shake{0%{transform:scale(1) rotate(0)}15%{transform:scale(1.08) rotate(-10deg)}30%{transform:scale(1.08) rotate(10deg)}45%{transform:scale(1.05) rotate(-6deg)}60%{transform:scale(1.03) rotate(4deg)}75%{transform:scale(1.01) rotate(-2deg)}100%{transform:scale(1) rotate(0)}}.qc-storefront .cart-bump{animation:qc-cart-shake .6s ease!important}.qc-catnav{top:calc(env(safe-area-inset-top) + 66px)}@media(min-width:1024px){.qc-catnav{top:calc(env(safe-area-inset-top) + 64px)}}` }} />
      <div aria-hidden className="fixed top-0 inset-x-0 z-[35]" style={{ height: "env(safe-area-inset-top)", background: tenant.headerBgColor || "#ffffff" }} />
      <StoreStyles />
      <Toaster position="top-center" richColors offset={{ top: "calc(env(safe-area-inset-top) + 16px)" }} mobileOffset={{ top: "calc(env(safe-area-inset-top) + 16px)" }} />

      {/* ── Sticky Header with backdrop blur ────── */}
      <header
        className="sticky top-0 z-30 transition-all duration-200"
        style={{
          background: tenant.headerBgColor || "#ffffff",
          paddingTop: "env(safe-area-inset-top)",
        }}
      >
        {/* ── Mobile header ── */}
        {/* Íconos de menú y carrito sobre la misma línea que las tarjetas de abajo (16 px), con el área de toque de 40 px. */}
        <div className="lg:hidden max-w-5xl mx-auto h-[66px] flex items-center justify-between relative" style={{ paddingLeft: 4, paddingRight: 5 }}>
          <button onClick={() => setDrawerOpen(true)} aria-label="Menú" className={`w-10 h-10 flex items-center justify-center rounded-lg transition ${headerDark ? "text-white hover:bg-white/15" : "text-gray-700 hover:bg-black/5"}`}>
            <MenuIcon className="w-[24px] h-[24px]" />
          </button>
          <a href={storeBase || "/"} className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex items-center" onClick={(e) => { e.preventDefault(); setActiveView("carta"); window.scrollTo({ top: 0, behavior: "smooth" }); }}>
            {tenant.logoUrl ? (
              <img src={tenant.logoUrl} alt={tenant.name} className="w-auto object-contain" style={{ height: 54 }} />
            ) : (
              <span className="flex items-center gap-2.5 min-w-0">
                {/* Sin logo: inicial del local en un círculo con el color de la tienda. */}
                <span className="grid place-items-center rounded-full text-white font-black shrink-0" style={{ width: 36, height: 36, fontSize: 16, background: primaryColor || "#E23B2E", boxShadow: headerDark ? "0 0 0 2px rgba(255,255,255,.25)" : "0 1px 3px rgba(0,0,0,.12)" }}>{(tenant.name || "?").trim().charAt(0).toUpperCase()}</span>
                <span className={`font-black text-xl truncate ${headerDark ? "text-white" : "text-gray-900"}`}>{tenant.name}</span>
              </span>
            )}
          </a>
          <div className="flex items-center gap-1">
            <button onClick={() => loggedIn ? openMenu("root") : setLoginModalOpen(true)} aria-label="Mi cuenta" className={`w-10 h-10 flex items-center justify-center rounded-lg transition ${headerDark ? "text-white hover:bg-white/15" : "text-gray-700 hover:bg-black/5"}`}>
              <User className="w-[24px] h-[24px]" />
            </button>
            <button onClick={openCart} aria-label="Ver carrito" className={`w-10 h-10 flex items-center justify-center rounded-lg transition relative ${headerDark ? "text-white hover:bg-white/15" : "text-gray-700 hover:bg-black/5"}`}>
              <span className={`relative inline-flex ${cartBump ? "cart-bump" : ""}`}>
                <ShoppingCart className="w-[24px] h-[24px]" />
                {badge > 0 && <span className="absolute -top-1.5 -right-2 text-white text-[10px] font-black rounded-full min-w-[18px] h-[18px] px-1 flex items-center justify-center shadow bg-red-500">{badge}</span>}
              </span>
            </button>
          </div>
        </div>

        {/* ── Desktop header ── */}
        <div className="hidden lg:flex max-w-5xl mx-auto px-0 h-[72px] items-center gap-5">
          {/* Logo */}
          <a href={storeBase || "/"} className="shrink-0" onClick={(e) => { e.preventDefault(); setActiveView("carta"); window.scrollTo({ top: 0, behavior: "smooth" }); }}>
            {tenant.logoUrl ? (
              <img src={tenant.logoUrl} alt={tenant.name} className="w-auto object-contain" style={{ height: 50 }} />
            ) : (
              <span className="flex items-center gap-2.5 min-w-0">
                {/* Sin logo: inicial del local en un círculo con el color de la tienda. */}
                <span className="grid place-items-center rounded-full text-white font-black shrink-0" style={{ width: 34, height: 34, fontSize: 15, background: primaryColor || "#E23B2E", boxShadow: headerDark ? "0 0 0 2px rgba(255,255,255,.25)" : "0 1px 3px rgba(0,0,0,.12)" }}>{(tenant.name || "?").trim().charAt(0).toUpperCase()}</span>
                <span className={`font-black text-lg truncate ${headerDark ? "text-white" : "text-gray-900"}`}>{tenant.name}</span>
              </span>
            )}
          </a>

          {/* Address input */}
          <button
            onClick={openDelivery}
            className="flex items-center gap-2.5 rounded-full px-4 py-2 transition group cursor-pointer"
            style={{ background: headerDark ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.05)", flex: "1 1 0%", maxWidth: 420, margin: "0 auto" }}
          >
            {!deliverySelected ? (
              <>
                <MapPin className="w-4 h-4 shrink-0" style={{ opacity: 0.6, color: headerDark ? "#fff" : primaryColor }} />
                <span className={`flex-1 text-left text-sm ${headerDark ? "text-white/50" : "text-gray-400"}`}>¿Dónde enviamos tu pedido?</span>
              </>
            ) : deliveryType === "delivery" && deliveryAddress ? (
              <>
                <Motorbike className="w-4 h-4 shrink-0" style={{ color: headerDark ? "#fff" : primaryColor }} />
                <span className={`text-left text-sm font-semibold truncate ${headerDark ? "text-white" : "text-gray-700"}`}>{shortAddr(deliveryAddress.address)}</span>
                <ChevronDown className={`w-3.5 h-3.5 shrink-0 ${headerDark ? "text-white/40" : "text-gray-400"}`} />
                <span className="flex-1" />
                {estimatedTime && <span className={`shrink-0 flex items-center gap-1 text-[13px] font-medium ${headerDark ? "text-white/40" : "text-gray-400"}`}><Clock className="w-3.5 h-3.5" />{estimatedTime} min</span>}
              </>
            ) : (
              <>
                <Store className="w-4 h-4 shrink-0" style={{ color: headerDark ? "#fff" : primaryColor }} />
                <span className={`text-left text-sm font-semibold truncate ${headerDark ? "text-white" : "text-gray-700"}`}>{tenant.branchName || "Retiro en tienda"}</span>
                {!tenant.openStatus.open && <span className="text-[10px] font-semibold text-red-400 bg-red-50 px-2 py-px rounded-full shrink-0">Cerrado</span>}
                <ChevronDown className={`w-3.5 h-3.5 shrink-0 ${headerDark ? "text-white/40" : "text-gray-400"}`} />
                <span className="flex-1" />
                {tenant.openStatus.open && estimatedTime && <span className={`shrink-0 flex items-center gap-1 text-[13px] font-medium ${headerDark ? "text-white/40" : "text-gray-400"}`}><Clock className="w-3.5 h-3.5" />{estimatedTime} min</span>}
              </>
            )}
          </button>

          {/* Nav links */}
          <button
            onClick={() => { setActiveView("carta"); window.scrollTo({ top: 0, behavior: "smooth" }); }}
            className={`shrink-0 relative text-[15px] font-semibold px-2 pb-2 transition cursor-pointer ${activeView === "carta" ? (headerDark ? "text-white" : "text-gray-900") : (headerDark ? "text-white/50 hover:text-white" : "text-gray-400 hover:text-gray-700")}`}
          >
            Carta
            {activeView === "carta" && <span className="absolute bottom-0 left-0 right-0 h-[2px] rounded-full" style={{ background: headerDark ? "#fff" : primaryColor }} />}
          </button>
          <button
            onClick={() => { setActiveView("locales"); window.scrollTo({ top: 0 }); }}
            className={`shrink-0 relative text-[15px] font-semibold px-2 pb-2 transition cursor-pointer ${activeView === "locales" ? (headerDark ? "text-white" : "text-gray-900") : (headerDark ? "text-white/50 hover:text-white" : "text-gray-400 hover:text-gray-700")}`}
          >
            Locales
            {activeView === "locales" && <span className="absolute bottom-0 left-0 right-0 h-[2px] rounded-full" style={{ background: headerDark ? "#fff" : primaryColor }} />}
          </button>
          {pages.map(pg => pg.pageType === "external_link" ? (
            <a key={pg.id} href={pg.externalUrl || "#"} target="_blank" rel="noopener noreferrer" className={`shrink-0 text-[15px] font-semibold px-2 pb-2 transition ${headerDark ? "text-white/50 hover:text-white" : "text-gray-400 hover:text-gray-700"}`}>{pg.title}</a>
          ) : (
            <button key={pg.id} onClick={() => { setActiveView(`page:${pg.slug}`); window.scrollTo({ top: 0 }); }} className={`shrink-0 relative text-[15px] font-semibold px-2 pb-2 transition cursor-pointer ${activeView === `page:${pg.slug}` ? (headerDark ? "text-white" : "text-gray-900") : (headerDark ? "text-white/50 hover:text-white" : "text-gray-400 hover:text-gray-700")}`}>
              {pg.title}
              {activeView === `page:${pg.slug}` && <span className="absolute bottom-0 left-0 right-0 h-[2px] rounded-full" style={{ background: headerDark ? "#fff" : primaryColor }} />}
            </button>
          ))}

          {/* User */}
          <button onClick={() => loggedIn ? openMenu("root") : setLoginModalOpen(true)} aria-label="Mi cuenta" className={`shrink-0 w-10 h-10 flex items-center justify-center rounded-lg transition ${headerDark ? "text-white hover:bg-white/15" : "text-gray-600 hover:bg-black/5"}`}>
            <User className="w-[20px] h-[20px]" />
          </button>

          {/* Cart */}
          <button onClick={openCart} aria-label="Ver carrito" className={`shrink-0 w-10 h-10 flex items-center justify-center rounded-lg transition relative ${headerDark ? "text-white hover:bg-white/15" : "text-gray-600 hover:bg-black/5"}`}>
            <span className={`relative inline-flex ${cartBump ? "cart-bump" : ""}`}>
              <ShoppingCart className="w-[20px] h-[20px]" />
              {badge > 0 && <span className="absolute -top-1.5 -right-2 text-white text-[10px] font-black rounded-full min-w-[18px] h-[18px] px-1 flex items-center justify-center shadow bg-red-500">{badge}</span>}
            </span>
          </button>
        </div>

      </header>

      {/* ── Hamburger Drawer (slide from left) ────── */}
      {drawerOpen && (
        <div className="fixed inset-0 z-[60]">
          <div
            className={`absolute inset-0 bg-black/40 ${drawerClosing ? "qc-fade-out" : "qc-fade-in"}`}
            onClick={closeDrawer}
          />
          <div
            className={`absolute top-0 left-0 bottom-0 w-72 bg-white shadow-2xl flex flex-col ${drawerClosing ? "animate-slide-out-left" : "animate-slide-in-left"}`}
            style={{ paddingTop: "env(safe-area-inset-top)" }}
          >
            {/* Top bar */}
            <div className="flex items-center justify-between px-5 pt-3.5 pb-0">
              <span className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-widest text-gray-500">
                {(tenant.faviconUrl || tenant.logoUrl) && <img src={tenant.faviconUrl || tenant.logoUrl!} alt="" className="w-5 h-5 rounded-full object-cover" />}
                {tenant.name}
              </span>
              <button onClick={closeDrawer} aria-label="Cerrar" className="w-8 h-8 flex items-center justify-center rounded-full bg-gray-100/80 text-gray-400 hover:bg-gray-200 hover:text-gray-600 transition shrink-0">
                <X className="w-4 h-4" strokeWidth={2} />
              </button>
            </div>

            {/* User account header */}
            <div className="px-5 pt-6 pb-5" style={{ background: `linear-gradient(135deg, ${primaryColor}08, ${primaryColor}03)` }}>
              {loggedIn ? (
                <button
                  onClick={() => { closeDrawer(); openMenu("root"); }}
                  className="flex items-center gap-3.5 w-full text-left"
                >
                  <div className="w-12 h-12 rounded-full flex items-center justify-center shrink-0 shadow-sm bg-white text-lg font-bold" style={{ color: primaryColor }}>
                    {userName ? userName.charAt(0).toUpperCase() : <User className="w-6 h-6" />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-[15px] font-bold text-gray-900">{userName || "Mi cuenta"}</p>
                    <p className="text-[12px] text-gray-400 mt-0.5 truncate">{userEmail || "Pedidos, favoritos y más"}</p>
                  </div>
                </button>
              ) : (
                <button
                  onClick={() => { closeDrawer(); setTimeout(() => setLoginModalOpen(true), 150); }}
                  className="flex items-center gap-3.5 w-full text-left group"
                >
                  <div className="w-12 h-12 rounded-full bg-white shadow-sm flex items-center justify-center shrink-0">
                    <User className="w-6 h-6 text-gray-400" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-[15px] font-bold text-gray-900">Inicia sesión</p>
                    <p className="text-[12px] text-gray-400 mt-0.5">Guarda favoritos y revisa tus pedidos</p>
                  </div>
                </button>
              )}
            </div>

            {/* Drawer links */}
            <nav className="flex-1 min-h-0 overflow-y-auto flex flex-col py-3 px-4 gap-0.5">
              <button
                onClick={() => { closeDrawer(); if (activeView !== "carta") setActiveView("carta"); window.scrollTo({ top: 0, behavior: "smooth" }); }}
                className={`flex items-center gap-3 px-3 py-3.5 rounded-xl transition text-left ${activeView === "carta" ? "text-gray-900" : "text-gray-700 hover:bg-gray-50"}`}
                style={activeView === "carta" ? { background: `${primaryColor}10` } : {}}
              >
                <span className="text-[15px] font-semibold flex-1">Carta</span>
                <ChevronRight className="w-4 h-4 text-gray-300 shrink-0" />
              </button>
              {tenant.favoritesEnabled && loggedIn && (
                <button
                  onClick={() => { closeDrawer(); openMenu("favorites"); }}
                  className="flex items-center gap-3 px-3 py-3.5 rounded-xl text-gray-700 hover:bg-gray-50 transition text-left"
                >
                  <span className="text-[15px] font-semibold flex-1">Favoritos</span>
                  <ChevronRight className="w-4 h-4 text-gray-300 shrink-0" />
                </button>
              )}
              <button
                onClick={() => { closeDrawer(); setTimeout(() => { setActiveView("locales"); setActiveCat("locales"); window.scrollTo({ top: 0 }); }, 300); }}
                className={`flex items-center gap-3 px-3 py-3.5 rounded-xl transition text-left ${activeView === "locales" ? "text-gray-900" : "text-gray-700 hover:bg-gray-50"}`}
                style={activeView === "locales" ? { background: `${primaryColor}10` } : {}}
              >
                <span className="text-[15px] font-semibold flex-1">Locales</span>
                <ChevronRight className="w-4 h-4 text-gray-300 shrink-0" />
              </button>
              {tenant.showTableMenu && (
                <a href={`https://quierocomer.com/qr/${tenant.slug}`} target="_blank" rel="noopener noreferrer" onClick={() => closeDrawer()} className="flex items-center gap-3 px-3 py-3.5 rounded-xl text-gray-700 hover:bg-gray-50 transition text-left">
                  <span className="text-[15px] font-semibold flex-1">Carta mesa</span>
                  <ChevronRight className="w-4 h-4 text-gray-300 shrink-0" />
                </a>
              )}
              {pages.map(pg => pg.pageType === "external_link" ? (
                <a key={pg.id} href={pg.externalUrl || "#"} target="_blank" rel="noopener noreferrer" onClick={() => closeDrawer()} className="flex items-center gap-3 px-3 py-3.5 rounded-xl text-gray-700 hover:bg-gray-50 transition text-left">
                  <span className="text-[15px] font-semibold flex-1">{pg.title}</span>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-gray-300 shrink-0"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
                </a>
              ) : (
                <button key={pg.id} onClick={() => { closeDrawer(); setTimeout(() => { setActiveView(`page:${pg.slug}`); window.scrollTo({ top: 0 }); }, 300); }} className={`flex items-center gap-3 px-3 py-3.5 rounded-xl transition text-left ${activeView === `page:${pg.slug}` ? "text-gray-900" : "text-gray-700 hover:bg-gray-50"}`} style={activeView === `page:${pg.slug}` ? { background: `${primaryColor}10` } : {}}>
                  <span className="text-[15px] font-semibold flex-1">{pg.title}</span>
                  <ChevronRight className="w-4 h-4 text-gray-300 shrink-0" />
                </button>
              ))}
            </nav>

            {/* Drawer footer: app del local y redes con su logo real (dic 2026) */}
            <div className="mt-auto border-t border-gray-100 px-5 py-4 flex flex-col items-center gap-3">
              {(tenant.appIosUrl || tenant.appAndroidUrl) && <div className="w-full"><BotonesApp tenant={tenant} columna /></div>}
              {redesDe(tenant).length > 0 && <RedesLocal tenant={tenant} compacto />}
              <a href="https://quierocomer.com" target="_blank" rel="noopener noreferrer" className="text-[11px] text-gray-400 hover:text-gray-600 transition">
                Creado por <span className="font-semibold">QuieroComer.com</span>
              </a>
            </div>
          </div>
        </div>
      )}

      {/* ── Drawer slide animations (CSS) ────── */}
      <style dangerouslySetInnerHTML={{ __html: `
        @keyframes slideInLeft { from { transform: translateX(-100%); } to { transform: translateX(0); } }
        @keyframes slideOutLeft { from { transform: translateX(0); } to { transform: translateX(-100%); } }
        .animate-slide-in-left { animation: slideInLeft 0.18s ease-out forwards; }
        .animate-slide-out-left { animation: slideOutLeft 0.15s ease-in forwards; }
      `}} />

      {/* ── Hero banner ────── */}
      {tenant.bannerUrl && (
        <div className="w-full overflow-hidden">
          <img src={tenant.bannerUrl} alt="" className="block w-full h-auto" />
        </div>
      )}

      {/* ── Closed banner ────── */}
      {!tenant.openStatus.open && tenant.openStatus.closedByClosure && tenant.openStatus.closure && (
        <div className="bg-gray-100 text-gray-700 border-b border-gray-200 text-center py-3 px-4">
          <span className="text-sm font-semibold inline-flex items-center gap-1.5"><Lock size={14} className="shrink-0" /> {tenant.openStatus.closure.reason}</span>
        </div>
      )}
      {/* ── Partial closure notice ────── */}
      {tenant.openStatus.open && tenant.openStatus.closure && (tenant.openStatus.closure.affectsDelivery || tenant.openStatus.closure.affectsPickup) && (
        <div className="bg-amber-50 text-amber-900 border-b border-amber-200 text-center py-2.5 px-4">
          <span className="text-sm font-semibold">
            {tenant.openStatus.closure.affectsDelivery && !tenant.openStatus.closure.affectsPickup && "Delivery no disponible"}
            {tenant.openStatus.closure.affectsPickup && !tenant.openStatus.closure.affectsDelivery && "Retiro no disponible"}
            {" · "}{tenant.openStatus.closure.reason}
          </span>
        </div>
      )}

      {/* ── Address/delivery bar (mobile only, desktop has it in header) ────── */}
      <div style={{ background: pageBg, borderBottom: "1px solid rgba(0,0,0,.04)" }} className="relative lg:hidden">
        <div className="w-full max-w-5xl mx-auto px-4 pt-3 pb-3">
          <button
            onClick={openDelivery}
            className="w-full flex items-center gap-3 bg-white rounded-full px-4 py-3 shadow-sm hover:shadow transition group cursor-pointer"
          >
            {!deliverySelected ? (
              <>
                <MapPin className="w-5 h-5 shrink-0" style={{ color: primaryColor }} />
                <span className="flex-1 text-left text-[16.5px] text-gray-400 truncate">¿Dónde enviamos tu pedido?</span>
              </>
            ) : deliveryType === "delivery" && deliveryAddress ? (
              <>
                <Motorbike className="w-5 h-5 shrink-0" style={{ color: primaryColor }} />
                <span className="flex-1 text-left text-[17px] font-bold text-gray-700 truncate flex items-center gap-1.5">{shortAddr(deliveryAddress.address)} <ChevronDown className="w-4 h-4 text-gray-400 shrink-0 inline" /></span>
                {estimatedTime && <span className="shrink-0 flex items-center gap-1 text-[15.5px] font-medium text-gray-400 mr-1"><Clock className="w-4 h-4" />{estimatedTime} min</span>}
              </>
            ) : (
              <>
                <Store className="w-5 h-5 shrink-0" style={{ color: primaryColor }} />
                <span className="flex-1 text-left text-[17px] font-bold text-gray-700 truncate flex items-center gap-1.5">
                  {tenant.branchName || "Retiro en tienda"}
                  {!tenant.openStatus.open && <span className="shrink-0 text-[12px] font-semibold text-red-500 bg-red-50 border border-red-200 px-2.5 py-px rounded-full">Cerrado</span>}
                  <ChevronDown className="w-4 h-4 text-gray-400 shrink-0 inline" />
                </span>
                {tenant.openStatus.open && estimatedTime && <span className="shrink-0 flex items-center gap-1 text-[15.5px] font-medium text-gray-400 mr-1"><Clock className="w-4 h-4" />{estimatedTime} min</span>}
                {!tenant.openStatus.open && tenant.weeklyHours && <span onClick={(e) => { e.stopPropagation(); setHoursModalOpen(true); }} className="shrink-0 text-[14.5px] font-semibold text-gray-500 underline underline-offset-2 hover:text-gray-700 transition mr-1">Ver horarios</span>}
              </>
            )}
          </button>
        </div>
      </div>

      {/* ── Lo del cliente (dueño, dic 2026): saludo + «Repetir pedido» y «Pidieron lo mismo que tú», ARRIBA del nav de
          categorías; el nav queda justo antes de la carta. «Tu año» se quitó de la tienda. ────── */}
      {activeView === "carta" && !search.trim() && (
        <div className="w-full max-w-5xl mx-auto px-4 pt-5 pb-8 flex flex-col gap-7 empty:hidden">
          <BienvenidaCliente restaurantId={tenant.id} products={products} color={primaryColor} className="md:max-w-[720px]" onAgregado={() => setCartDrawerOpen(true)} />
          <ParaTiCliente restaurantId={tenant.id} products={products} color={primaryColor} onAbrir={openProduct} onAgregar={(p, el) => quickAddToCart(p, el)} />
        </div>
      )}

      {/* ── Category navigation — premium minimal ────── */}
      {activeView === "carta" && <div ref={catNavRef} className="sticky z-20 qc-catnav" style={{ background: pageBg }}>
        <div className="w-full max-w-5xl mx-auto px-4">
          {searchOpen ? (
            <div className="flex items-center gap-2" style={{ height: 60 }}>
              <Search className="w-5 h-5 text-gray-400 shrink-0" />
              <input
                autoFocus
                type="text"
                placeholder="Buscar en la carta..."
                className="flex-1 text-[16px] outline-none bg-transparent text-gray-800 placeholder-gray-400"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <button
                onClick={() => { setSearchOpen(false); setSearch(""); }}
                className="shrink-0 text-[14px] font-semibold text-gray-400 hover:text-gray-600 transition px-2"
              >
                Cancelar
              </button>
            </div>
          ) : (
            <div className="flex items-center py-2.5">
              <div ref={catScrollRef} className="no-scrollbar flex overflow-x-auto flex-1 min-w-0 items-center py-0.5" style={{ scrollbarWidth: "none" }}>
                {categories.map((cat) => {
                  const isActive = activeCat === cat.id;
                  return (
                    <button
                      key={cat.id}
                      data-cat={cat.id}
                      onClick={() => { if (activeView !== "carta") setActiveView("carta"); scrollToCategory(cat.id); }}
                      className={`shrink-0 rounded-full px-4 py-2 text-[15.5px] whitespace-nowrap transition-colors ${isActive ? "font-bold" : "font-semibold text-gray-500 hover:text-gray-700 bg-white"}`}
                      style={{ marginRight: 8, border: "1px solid transparent", boxShadow: "0 1px 2px rgba(0,0,0,.06)", ...(isActive ? { color: primaryColor, background: `color-mix(in srgb, ${primaryColor} 12%, white)`, borderColor: `color-mix(in srgb, ${primaryColor} 35%, white)`, boxShadow: "none" } : {}) }}
                    >
                      {cat.name}
                    </button>
                  );
                })}
              </div>
              <div className="relative shrink-0 flex items-center">
                <div className="absolute right-full top-0 bottom-0 w-8 pointer-events-none" style={{ background: `linear-gradient(to right, transparent, ${pageBg})` }} />
                <button
                  onClick={() => setSearchOpen(true)}
                  className="w-10 h-10 flex items-center justify-center rounded-full bg-white text-gray-500 hover:text-gray-700 transition ml-1.5"
                  style={{ boxShadow: "0 1px 2px rgba(0,0,0,.06)" }}
                  aria-label="Buscar en la carta"
                >
                  <Search className="w-5 h-5" strokeWidth={2.4} />
                </button>
              </div>
            </div>
          )}
        </div>
        {/* Thin shadow line */}
        <div className="h-px" style={{ background: "linear-gradient(90deg, transparent, rgba(0,0,0,0.06) 20%, rgba(0,0,0,0.06) 80%, transparent)" }} />
      </div>}

      {activeView === "carta" && (<>

      {/* ── Main content ────── */}
      <div className="w-full max-w-5xl mx-auto px-4 pt-4 pb-6">
        <div className="flex flex-col gap-8">
          {categories.map((cat) => {
            const catProducts = byCategory.get(cat.id) ?? [];
            if (!catProducts.length) return null;
            return (
              <section key={cat.id} id={`cat-${cat.id}`}>
                <h2 className="qc-cat-title text-sm font-semibold uppercase tracking-[0.15em] text-gray-500 mb-3">{cat.name}</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {catProducts.map((p) => (
                    <ModernProductCard
                      key={p.id}
                      product={p}
                      primaryColor={primaryColor}
                      onClickDetails={() => openProduct(p)}
                      onQuickAdd={(el) => quickAddToCart(p, el)}
                      hasRequired={hasRequiredModifiers(p)}
                      showFav={tenant.favoritesEnabled && loggedIn === true}
                      isFav={favIds.has(p.id)}
                      onToggleFav={() => toggleFav(p.id)}
                      favNeedsLogin={loggedIn === false}
                      onRequireLogin={promptLogin}
                      brandIntercept={brandMode && !hasBranch}
                      onBrandIntercept={() => brandControls!.onRequireBranch(p)}
                    />
                  ))}
                </div>
              </section>
            );
          })}

          {filtered.length === 0 && (
            <div className="text-center py-16 text-gray-400">
              <Search className="mx-auto mb-2 text-gray-300" size={40} strokeWidth={1.5} />
              <p className="text-sm">No encontramos productos para tu búsqueda</p>
            </div>
          )}
        </div>
      </div>

      </>)}

      {/* ── Locales view ────── */}
      {activeView === "locales" && (
        <LocalesViewContent tenant={tenant} siblings={siblings ?? []} primaryColor={primaryColor} onViewHours={() => setHoursModalOpen(true)} />
      )}

      {/* ── Branch detail view ────── */}
      {activeView === "branch-detail" && (
        <BranchDetailView tenant={tenant} primaryColor={primaryColor} storeUrl={storeBase} onGoToMenu={() => { setActiveView("carta"); window.scrollTo({ top: 0, behavior: "smooth" }); }} />
      )}

      {/* ── Custom page view ────── */}
      {activeView.startsWith("page:") && (() => {
        const pageSlug = activeView.slice(5);
        const page = pages.find(p => p.slug === pageSlug && p.pageType === "content");
        if (!page) return null;
        return <PageContentRendererLazy blocks={page.content} primaryColor={primaryColor} title={page.title} />;
      })()}

      {/* ── Footer ────── */}
      <div className="pb-28 sm:pb-8">
        <StoreFooter tenant={tenant} primaryColor={primaryColor} variant="modern" brandMode={!!brandControls} siblings={siblings} hideAddress={brandControls?.hiddenBranch} pages={pages} />
      </div>

      {/* ── Product modal ────── */}
      {selectedProduct && (
        <ProductModal
          product={selectedProduct}
          primaryColor={primaryColor}
          key={selectedProduct.id}
          crossSell={{ products, restaurantId: tenant.id, catNombre: (id) => catById.get(id) ?? "", onOpen: (q) => {
            // Abre otro producto desde «Suelen pedirlo con»: se registra la vista del que se deja.
            const p = selectedProductRef.current;
            if (p) { const dwellMs = Date.now() - dishOpenAtRef.current; trackDishView(tenant.id, p.id, p.name, dwellMs > 500 ? dwellMs : undefined, dishAddedToCartRef.current); }
            openProduct(q);
          } }}
          onClose={() => {
            const p = selectedProductRef.current;
            if (p) {
              const dwellMs = Date.now() - dishOpenAtRef.current;
              trackDishView(tenant.id, p.id, p.name, dwellMs > 500 ? dwellMs : undefined, dishAddedToCartRef.current);
            }
            setSelectedProduct(null);
            try { window.history.replaceState(null, "", storeBase || "/"); } catch { /* noop */ }
          }}
          scrollImage
          itemNotes={tenant.itemNotesEnabled === true}
          intercept={brandMode && !hasBranch}
          onIntercept={() => { const p = selectedProduct; setSelectedProduct(null); brandControls!.onRequireBranch(p); }}
        />
      )}

      {/* ── Cart drawer ────── */}
      <CartDrawer open={cartDrawerOpen} onClose={() => setCartDrawerOpen(false)} tenant={tenant} primaryColor={primaryColor} onOpenDeliveryModal={() => { setCartDrawerOpen(false); setDeliveryModalOpen(true); }} mobileOnly={false} basePath={storeBase} products={products} categories={categories} onOpenProduct={openProduct} />

      {/* ── Delivery modal ────── */}
      {deliveryModalOpen && (
        <DeliveryModal tenant={tenant} primaryColor={primaryColor} onClose={() => setDeliveryModalOpen(false)} siblings={siblings} variant="modern" />
      )}

      {/* ── Login modal (modern) ────── */}
      {loginModalOpen && (
        <ModernLoginModal
          tenant={tenant}
          primaryColor={primaryColor}
          onClose={() => setLoginModalOpen(false)}
          onLogged={() => { setLoginModalOpen(false); loadFavState(); }}
        />
      )}

      {/* ── Customer menu (for logged-in users) ────── */}
      {menuOpen && (
        <CustomerMenu tenant={tenant} primaryColor={primaryColor} onClose={() => { setMenuOpen(false); setMenuLoginExpanded(false); loadFavState(); }} products={products} initialView={menuView} initialLoginExpanded={menuLoginExpanded} variant="modern" soloCuenta />
      )}


      {/* ── WhatsApp floating button ────── */}
      {tenant.showWhatsApp !== false && (tenant.whatsapp || tenant.phone) ? (
        <a
          href={`https://wa.me/${(tenant.whatsapp || tenant.phone || "").replace(/[^0-9]/g, "")}`}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Contactar por WhatsApp"
          className="fixed z-40 w-14 h-14 rounded-full flex items-center justify-center shadow-lg hover:shadow-xl hover:scale-105 transition-all"
          style={{ background: "#25D366", right: 16, bottom: 20 }}
        >
          <svg className="w-7 h-7 text-white" viewBox="0 0 24 24" fill="currentColor"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>
        </a>
      ) : null}

      {/* ── Hours modal ────── */}
      {hoursModalOpen && tenant.weeklyHours && (
        <HoursModal
          weeklyHours={tenant.weeklyHours}
          primaryColor={primaryColor}
          branchName={brandMode ? (tenant.branchName ?? null) : null}
          onClose={() => setHoursModalOpen(false)}
          currentlyClosed={!tenant.openStatus.open}
          opensAt={tenant.openStatus.opensAt}
        />
      )}
    </div>
  );
}

// ── Modern Product Card (vertical layout) ──────────────────────
function ModernProductCard({
  product, primaryColor, onClickDetails, onQuickAdd, hasRequired, showFav, isFav, onToggleFav, favNeedsLogin, onRequireLogin, brandIntercept, onBrandIntercept,
}: {
  product: StoreProduct; primaryColor: string;
  onClickDetails: () => void; onQuickAdd: (el?: HTMLElement | null) => void; hasRequired: boolean;
  showFav?: boolean; isFav?: boolean; onToggleFav?: () => void; favNeedsLogin?: boolean; onRequireLogin?: (dishId: string) => void;
  brandIntercept?: boolean; onBrandIntercept?: () => void;
}) {
  const soldOut = product.is_sold_out;
  const [heartPop, setHeartPop] = useState(false);
  const [justAdded, setJustAdded] = useState(false);
  const cartQty = useCartStore((s) => s.items.filter(i => i.product_id === product.id).reduce((sum, i) => sum + i.quantity, 0));

  const handleFav = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (favNeedsLogin) { onRequireLogin?.(product.id); return; }
    const willFav = !isFav;
    onToggleFav?.();
    if (willFav) { setHeartPop(true); setTimeout(() => setHeartPop(false), 340); }
  };

  const handleAdd = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (soldOut) return;
    if (brandIntercept) { onBrandIntercept?.(); return; }
    if (hasRequired) {
      onClickDetails();
    } else {
      onQuickAdd(e.currentTarget as HTMLElement);
      setJustAdded(true);
      setTimeout(() => setJustAdded(false), 600);
    }
  };

  return (
    <div className={`relative bg-white rounded-lg shadow-sm overflow-hidden flex transition-shadow cursor-pointer ${soldOut ? "opacity-60 cursor-default" : "hover:shadow-md"}`} onClick={soldOut ? undefined : onClickDetails}>
      {/* Photo (left, square, large) */}
      <button onClick={soldOut ? undefined : onClickDetails} disabled={soldOut} className="relative w-36 sm:w-40 shrink-0 aspect-square bg-gray-100 overflow-hidden">
        {product.image_url ? (
          <img src={product.image_url} alt={product.name} loading="lazy" decoding="async" className="w-full h-full object-cover" />
        ) : (
          <div className="w-full h-full flex items-center justify-center"><UtensilsCrossed size={32} className="text-gray-300" strokeWidth={1.5} /></div>
        )}
        {soldOut && (
          <div className="absolute inset-0 bg-white/55 flex items-center justify-center">
            <span className="text-[10px] font-black uppercase tracking-wide px-2 py-0.5 rounded-full bg-gray-900/80 text-white">Agotado</span>
          </div>
        )}
        {!soldOut && product.daily_badge && (
          <div className="absolute top-0 left-0 overflow-hidden" style={{ width: 68, height: 68 }}>
            <div style={{ position: "absolute", top: 14, left: -15, width: 84, textAlign: "center", background: "linear-gradient(90deg,#f97316,#ef4444)", color: "#fff", fontSize: 9, fontWeight: 900, letterSpacing: "0.05em", textTransform: "uppercase", padding: "3px 0", transform: "rotate(-45deg)", boxShadow: "0 2px 8px rgba(0,0,0,.25)" }}>
              Solo hoy
            </div>
          </div>
        )}
        {!soldOut && !product.daily_badge && product.new_badge && (
          <div className="absolute top-0 left-0 overflow-hidden" style={{ width: 68, height: 68 }}>
            <div style={{ position: "absolute", top: 14, left: -15, width: 84, textAlign: "center", background: "linear-gradient(90deg,#f59e0b,#d97706)", color: "#fff", fontSize: 9, fontWeight: 900, letterSpacing: "0.05em", textTransform: "uppercase", padding: "3px 0", transform: "rotate(-45deg)", boxShadow: "0 2px 8px rgba(0,0,0,.25)" }}>
              Nuevo
            </div>
          </div>
        )}
      </button>

      {/* Favorite button */}
      {showFav && (
        <button
          onClick={handleFav}
          aria-label={isFav ? "Quitar de favoritos" : "Agregar a favoritos"}
          className="absolute top-2 right-2 z-10 w-8 h-8 flex items-center justify-center rounded-full hover:bg-gray-50 transition"
        >
          <Heart className={`w-4 h-4 ${heartPop ? "qc-heart-pop" : ""}`} fill={isFav ? primaryColor : "none"} color={isFav ? primaryColor : "#cbd5e1"} />
        </button>
      )}

      {/* Text content (right) */}
      <div className="flex-1 min-w-0 p-3 flex flex-col justify-center">
        <button onClick={soldOut ? undefined : onClickDetails} disabled={soldOut} className="text-left w-full">
          <span className={`flex items-center gap-1.5 ${showFav ? "pr-10" : ""}`}>
            <span className="qc-product-name font-bold text-gray-900 text-[18px] leading-snug line-clamp-2 min-w-0">{product.name}</span>
            {product.diet === "VEGAN" && <span title="Vegano" style={{ fontSize: 14, lineHeight: 1, flexShrink: 0 }}>🍃</span>}
            {product.diet === "VEGETARIAN" && <span title="Vegetariano" style={{ fontSize: 14, lineHeight: 1, flexShrink: 0 }}>🌱</span>}
          </span>
          {product.description && (
            <p className="qc-product-desc text-[14.5px] text-gray-500 mt-1 line-clamp-2 leading-snug">{product.description}</p>
          )}
        </button>
        <div className="mt-1.5 flex items-baseline gap-1.5">
          <span className="qc-product-price font-semibold text-[15px] text-gray-600">{clp(product.price)}</span>
          {product.original_price ? (
            <span className="text-[11px] text-gray-400 line-through">{clp(product.original_price)}</span>
          ) : null}
        </div>
        {!soldOut && (
          <div className="mt-2 flex justify-end">
            <button
              onClick={handleAdd}
              aria-label={`Agregar ${product.name}`}
              className={`rounded-full flex items-center justify-center shadow-sm hover:opacity-90 transition active:scale-90 shrink-0 cursor-pointer ${justAdded ? "scale-110" : ""}`}
              style={{ background: cartQty > 0 ? primaryColor : primaryColor, minWidth: 32, height: 32, padding: cartQty > 0 ? "0 10px" : "0", gap: 4 }}
            >
              {cartQty > 0 ? (
                <>
                  <span className="text-white text-[11px] font-bold">{cartQty}</span>
                  <Plus className="w-3 h-3 text-white" strokeWidth={3} />
                </>
              ) : (
                <Plus className="w-3.5 h-3.5 text-white" strokeWidth={3} />
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Modern Cart Panel (desktop sidebar) ──────────────────────
function ModernCartPanel({ tenant, primaryColor, cartBump, mounted, onOpenDeliveryModal, storeBase, onCheckout }: {
  tenant: StoreTenant; primaryColor: string; cartBump: boolean; mounted: boolean; onOpenDeliveryModal: () => void; storeBase: string; onCheckout?: () => void;
}) {
  const { items, deliveryType, deliveryAddress, deliverySelected, updateQty } = useCartStore();
  const subtotal = useCartStore((s) => s.subtotal());
  const total = useCartStore((s) => s.total());
  const deliveryFee = deliveryType === "delivery" ? deliveryAddress?.fee ?? 0 : 0;
  const estimatedTime = deliverySelected ? ((deliveryType === "delivery" ? tenant.waitTimeDelivery : tenant.waitTimePickup) || tenant.waitTime || "") : "";
  const showItems = mounted && items.length > 0;
  const minPerType = deliveryType === "delivery" ? (deliveryAddress?.minOrder ?? tenant.minOrderDelivery) : tenant.minOrderPickup;
  const minReq = minPerType && minPerType > 0 ? minPerType : null;
  const belowMin = minReq != null && subtotal < minReq;

  return (
    <div className="bg-white rounded-lg border border-gray-100 shadow-sm overflow-hidden">
      {/* Delivery selector */}
      <div>
        <button onClick={onOpenDeliveryModal} className="w-full flex items-center gap-3 px-4 py-3.5 border-b border-gray-100 hover:bg-gray-50 transition group text-left">
          <div className="w-8 h-8 rounded-lg bg-gray-100 flex items-center justify-center shrink-0 group-hover:bg-gray-200 transition">
            {deliverySelected && deliveryType === "delivery" ? <MapPin className="w-4 h-4 text-gray-500" /> : deliverySelected && deliveryType === "pickup" ? <Store className="w-4 h-4 text-gray-500" /> : <ChevronDown className="w-4 h-4 text-gray-400" />}
          </div>
          <div className="flex-1 min-w-0">
            {!deliverySelected ? (
              <p className="text-sm font-semibold text-gray-500">¿Cómo quieres pedir?</p>
            ) : deliveryType === "delivery" && deliveryAddress ? (
              <>
                <p className="text-xs font-bold text-gray-700 inline-flex items-center gap-1"><Motorbike size={13} className="shrink-0" /> Delivery</p>
                <p className="text-xs text-gray-500 truncate">{shortAddr(deliveryAddress.address)}</p>
              </>
            ) : (
              <>
                <p className="text-xs font-bold text-gray-700 inline-flex items-center gap-1"><Store size={13} className="shrink-0" /> {tenant.branchName ? `Retiro · ${tenant.branchName}` : "Retiro en tienda"}</p>
                {tenant.address && <p className="text-xs text-gray-400 truncate">{tenant.address}</p>}
              </>
            )}
          </div>
          {deliverySelected && <Pencil className="w-3.5 h-3.5 text-gray-400 shrink-0" />}
        </button>
        {deliverySelected && estimatedTime && (
          <div className="px-4 py-2 border-b border-gray-100 bg-gray-50">
            <p className="text-xs text-gray-500 flex items-center gap-1"><Clock className="w-3.5 h-3.5 shrink-0" /> Tiempo estimado: <span className="font-bold" style={{ color: primaryColor }}>{estimatedTime} min</span></p>
          </div>
        )}
      </div>

      {/* Title */}
      <div className="px-5 py-3 border-b border-gray-100">
        <h2 className={`font-black text-base text-gray-900 inline-block ${cartBump ? "cart-bump" : ""}`}>Tu Carrito</h2>
      </div>

      {!showItems ? (
        <div className="px-5 py-10 text-center">
          <ShoppingCart className="mx-auto mb-3 text-gray-300" size={40} strokeWidth={1.5} />
          <p className="text-sm font-semibold text-gray-500">Tu carrito está vacío</p>
          <p className="text-xs mt-1 text-gray-300">Los productos que agregues aparecerán aquí</p>
        </div>
      ) : (
        <>
          <div className="p-4 flex flex-col gap-3 max-h-64 overflow-y-auto">
            {items.map((item) => (
              <div key={`${item.product_id}-${item.options.map((o) => o.value_id).join(",")}-${item.comment || ""}`} className="flex gap-2 items-center">
                {item.image_url ? (
                  <img src={item.image_url} alt="" loading="lazy" decoding="async" className="w-10 h-10 rounded-lg object-cover shrink-0" />
                ) : (
                  <div className="w-10 h-10 rounded-lg bg-gray-100 flex items-center justify-center shrink-0"><UtensilsCrossed size={18} className="text-gray-400" strokeWidth={1.5} /></div>
                )}
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-bold text-gray-900 truncate">{item.name}</p>
                  {item.comment && <p className="text-[11px] text-gray-500 italic truncate">Nota: {item.comment}</p>}
                  <p className="text-xs font-black mt-0.5" style={{ color: primaryColor }}>{clp(item.unit_price * item.quantity)}</p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button onClick={() => updateQty(item.product_id, item.options, -1, item.comment)} className="w-6 h-6 rounded-md border border-gray-200 flex items-center justify-center text-gray-500 hover:bg-gray-50 transition">
                    <Minus className="w-3 h-3" />
                  </button>
                  <span className="w-5 text-center text-xs font-black text-gray-900">{item.quantity}</span>
                  <button onClick={() => updateQty(item.product_id, item.options, 1, item.comment)} className="w-6 h-6 rounded-md border border-gray-200 flex items-center justify-center text-gray-500 hover:bg-gray-50 transition">
                    <Plus className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="border-t border-gray-100 px-5 py-4 flex flex-col gap-2">
            <div className="flex justify-between text-sm text-gray-500"><span>Subtotal</span><span>{clp(subtotal)}</span></div>
            {deliveryType === "delivery" && (
              <div className="flex justify-between text-sm text-gray-500"><span>Delivery</span><span>{deliveryAddress ? clp(deliveryFee) : "—"}</span></div>
            )}
            <div className="flex justify-between font-black text-base text-gray-900 pt-1 border-t border-gray-100"><span>Total</span><span style={{ color: primaryColor }}>{clp(total)}</span></div>
            {!tenant.openStatus.open && !tenant.scheduledOrdersEnabled ? (
              <div className="mt-1 w-full py-3 rounded-lg bg-gray-100 text-gray-500 font-bold text-xs flex items-center justify-center gap-1.5"><Lock size={13} className="shrink-0" /> Cerrado por ahora</div>
            ) : !deliverySelected ? (
              <button onClick={onOpenDeliveryModal} className="mt-1 w-full py-3 rounded-lg text-white font-black text-sm transition hover:opacity-90" style={{ background: primaryColor }}>
                {tenant.pickupEnabled && tenant.deliveryEnabled ? "Elige cómo recibir tu pedido" : tenant.deliveryEnabled ? "Ingresa tu dirección de entrega" : "Confirmar retiro"} →
              </button>
            ) : belowMin ? (
              <div className="mt-1 w-full py-3 rounded-lg bg-gray-100 text-gray-500 font-bold text-xs text-center">Monto mínimo: {clp(minReq!)}</div>
            ) : (
              <button onClick={() => (onCheckout ? onCheckout() : (window.location.href = `${storeBase}/checkout`))} className="mt-1 w-full py-3 rounded-lg text-white font-black text-sm transition hover:opacity-90" style={{ background: primaryColor }}>
                Continuar con mi pedido →
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}

// ── Hours modal (closed store) ──────────────────────────────
// ── Branch Card (locales section) ──────────────────────
// ── Modern Login Modal ──────────────────────
// ── Suggestions Carousel ──────────────────────
function SuggestionsCarousel({ suggestions, primaryColor, onOpenProduct, onQuickAdd, hasRequiredModifiers, brandMode, hasBranch, brandControls }: {
  suggestions: StoreProduct[]; primaryColor: string;
  onOpenProduct: (p: StoreProduct) => void; onQuickAdd: (p: StoreProduct) => void;
  hasRequiredModifiers: (p: StoreProduct) => boolean;
  brandMode: boolean; hasBranch: boolean; brandControls?: BrandControls;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState(0);
  const [itemsPerPage, setItemsPerPage] = useState(5);
  useEffect(() => {
    const update = () => setItemsPerPage(window.innerWidth < 640 ? 2 : window.innerWidth < 1024 ? 3 : 5);
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  const totalPages = Math.ceil(suggestions.length / itemsPerPage);

  const scrollToPage = (p: number) => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ left: p * el.clientWidth, behavior: "smooth" });
    setPage(p);
  };

  const nextPage = () => scrollToPage(Math.min(page + 1, totalPages - 1));
  const prevPage = () => scrollToPage(Math.max(page - 1, 0));

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onScroll = () => {
      const currentPage = Math.round(el.scrollLeft / el.clientWidth);
      setPage(Math.min(currentPage, totalPages - 1));
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [totalPages]);

  return (
    <div id="sugeridos" className="w-full max-w-5xl mx-auto pt-6 pb-3 px-4">
      <div className="bg-white rounded-xl shadow-sm relative">
        {/* Header with dots */}
        <div className="px-5 pt-4 pb-3 flex items-center justify-between">
          <h2 className="text-[15px] font-bold text-gray-900">Inspirado en lo que has visto</h2>
          {totalPages > 1 && (
            <div className="hidden sm:flex items-center gap-1">
              {Array.from({ length: totalPages }).map((_, i) => (
                <button
                  key={i}
                  onClick={() => scrollToPage(i)}
                  className={`rounded-full transition-all cursor-pointer ${i === page ? "w-1.5 h-1.5" : "w-1.5 h-1.5 hover:bg-gray-400"}`}
                  style={i === page ? { background: primaryColor } : { background: "#d1d5db" }}
                />
              ))}
            </div>
          )}
        </div>

        {/* Products row */}
        <div ref={scrollRef} className="no-scrollbar flex overflow-x-auto sm:overflow-x-hidden gap-0 px-2 pb-4" style={{ scrollbarWidth: "none" }}>
          {suggestions.map((p, i) => {
            const hasReq = hasRequiredModifiers(p);
            return (
              <button key={p.id} onClick={() => onOpenProduct(p)} className="shrink-0 group text-left cursor-pointer px-2 relative" style={{ width: itemsPerPage <= 2 ? 150 : `${100 / itemsPerPage}%` }}>
                <div className="w-full aspect-[4/3] rounded-md overflow-hidden bg-gray-50 relative mb-2.5">
                  <img src={p.image_url!} alt={p.name} loading="lazy" decoding="async" className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      if (brandMode && !hasBranch) { brandControls!.onRequireBranch(p); return; }
                      if (hasReq) { onOpenProduct(p); } else { onQuickAdd(p); }
                    }}
                    className="absolute bottom-1.5 right-1.5 w-7 h-7 rounded-full flex items-center justify-center text-white shadow-md opacity-0 group-hover:opacity-100 transition-opacity active:scale-90 cursor-pointer"
                    style={{ background: primaryColor }}
                  >
                    <Plus className="w-3.5 h-3.5" strokeWidth={3} />
                  </button>
                </div>
                <span className="flex items-center gap-1 text-[13px] font-semibold text-gray-800 leading-snug min-h-[32px]">
                  <span className="line-clamp-2">{p.name}</span>
                  {p.diet === "VEGAN" && <span title="Vegano" style={{ fontSize: 13, lineHeight: 1, flexShrink: 0 }}>🍃</span>}
                  {p.diet === "VEGETARIAN" && <span title="Vegetariano" style={{ fontSize: 13, lineHeight: 1, flexShrink: 0 }}>🌱</span>}
                </span>
                <p className="mt-1 text-[13px] text-gray-500">{clp(p.price)}</p>
              </button>
            );
          })}
        </div>

        {/* Mobile fade right */}
        <div className="sm:hidden absolute top-0 right-0 bottom-0 w-10 pointer-events-none rounded-r-xl" style={{ background: "linear-gradient(to right, transparent, white)" }} />

        {/* Right arrow (desktop only) */}
        {page < totalPages - 1 && (
          <button
            onClick={nextPage}
            className="hidden sm:flex absolute top-1/2 -translate-y-1/2 w-9 h-9 items-center justify-center bg-white rounded-full shadow-lg border border-gray-100 text-gray-500 hover:text-gray-800 hover:shadow-xl transition cursor-pointer z-10"
            style={{ right: -4 }}
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        )}
        {/* Left arrow (desktop only) */}
        {page > 0 && (
          <button
            onClick={prevPage}
            className="hidden sm:flex absolute top-1/2 -translate-y-1/2 w-9 h-9 items-center justify-center bg-white rounded-full shadow-lg border border-gray-100 text-gray-500 hover:text-gray-800 hover:shadow-xl transition cursor-pointer z-10"
            style={{ left: -4 }}
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
}

function ModernLoginModal({ tenant, primaryColor, onClose, onLogged }: {
  tenant: StoreTenant; primaryColor: string; onClose: () => void; onLogged: () => void;
}) {
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const emailOk = /\S+@\S+\.\S+/.test(email.trim());
  const inputStyle = { fontSize: "16px" } as const;

  useEffect(() => { const prev = document.body.style.overflow; document.body.style.overflow = "hidden"; return () => { document.body.style.overflow = prev; }; }, []);

  async function send() {
    if (!emailOk || busy) return;
    setBusy(true); setMsg(null);
    try {
      const res = await fetch("/api/qr/user/send-otp", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: email.trim(), storeName: tenant.name, logoUrl: tenant.logoUrl ?? null, primaryColor }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setMsg(d.error || "No se pudo enviar"); setBusy(false); return; }
      setStep("code"); setMsg(d.devCode ? `Código (dev): ${d.devCode}` : null);
    } catch { setMsg("Error de conexión"); }
    setBusy(false);
  }
  async function verify(c = code) {
    if (c.trim().length !== 6 || busy) return;
    setBusy(true); setMsg(null);
    try {
      const res = await fetch("/api/qr/user/verify-otp", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: email.trim(), code: c.trim() }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setMsg(d.error || "Código incorrecto"); setBusy(false); return; }
      toast("¡Sesión iniciada!"); onLogged();
    } catch { setMsg("Error de conexión"); }
    setBusy(false);
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center px-5" onClick={onClose}>
      <div className="absolute inset-0 bg-black/40" />
      <div onClick={(e) => e.stopPropagation()} className="relative w-full max-w-sm bg-white rounded-2xl shadow-2xl overflow-hidden">
        {/* Close */}
        <button onClick={onClose} aria-label="Cerrar" className="absolute top-4 right-4 w-8 h-8 flex items-center justify-center rounded-full border border-gray-200 text-gray-400 hover:text-gray-600 hover:border-gray-300 transition z-10">
          <X className="w-4 h-4" />
        </button>

        {/* Header */}
        <div className="px-7 pt-8 pb-5 text-center" style={{ background: `linear-gradient(135deg, ${primaryColor}10, ${primaryColor}05)` }}>
          <div className="w-14 h-14 rounded-full mx-auto mb-4 flex items-center justify-center bg-white shadow-sm">
            <User className="w-7 h-7" style={{ color: primaryColor }} />
          </div>
          <h2 className="text-xl font-bold text-gray-900">{step === "email" ? "Inicia sesión" : "Verifica tu correo"}</h2>
          <p className="text-[13px] text-gray-400 mt-1">
            {step === "email" ? "Solo tu correo, sin contraseñas" : `Enviamos un código de 6 dígitos a ${email}`}
          </p>
        </div>

        {/* Form */}
        <div className="px-8 py-6 flex flex-col gap-3">
          {step === "email" ? (
            <>
              <BeneficiosLogin color={primaryColor} className="mb-2" />
              <input
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") send(); }}
                inputMode="email" type="email" autoComplete="email" style={inputStyle} autoFocus
                placeholder="tu@email.com"
                className="w-full rounded-xl border border-gray-200 px-4 py-3 outline-none focus:border-gray-400 text-gray-800 placeholder-gray-400 transition"
              />
              <button
                onClick={send}
                disabled={!emailOk || busy}
                className="w-full py-3 rounded-xl text-white font-bold text-sm disabled:opacity-40 transition hover:opacity-90"
                style={{ background: primaryColor }}
              >
                {busy ? "Enviando..." : "Continuar"}
              </button>
            </>
          ) : (
            <>
              <CodigoCasillas value={code} onChange={setCode} onCompleto={(v) => verify(v)} color={primaryColor} />
              <button
                onClick={() => verify()}
                disabled={code.length !== 6 || busy}
                className="w-full py-3 rounded-xl text-white font-bold text-sm disabled:opacity-40 transition hover:opacity-90"
                style={{ background: primaryColor }}
              >
                {busy ? "Verificando..." : "Verificar"}
              </button>
              <button onClick={send} disabled={busy} className="text-[12px] text-gray-400 hover:text-gray-600 transition self-center mt-1">
                ¿No llegó? Reenviar código
              </button>
            </>
          )}
          {msg && <p className={`text-[12px] text-center ${msg.includes("incorrecto") || msg.includes("No se pudo") || msg.includes("Error") ? "text-red-500" : "text-gray-500"}`}>{msg}</p>}
        </div>
      </div>
    </div>
  );
}

// ── Locales View Content ──────────────────────
export function LocalesViewContent({ tenant, siblings, primaryColor, onViewHours }: {
  tenant: StoreTenant; siblings: BrandBranch[]; primaryColor: string; onViewHours: () => void;
}) {
  const [branchHours, setBranchHours] = useState<Map<string, import("@/lib/ecommerce/hours").DayHours[] | null>>(new Map());
  const [hoursModalBranch, setHoursModalBranch] = useState<{ name: string; hours: import("@/lib/ecommerce/hours").DayHours[] } | null>(null);

  // Fetch hours for all branches
  useEffect(() => {
    (async () => {
      const hours = new Map<string, import("@/lib/ecommerce/hours").DayHours[] | null>();
      // Current tenant hours
      hours.set(tenant.id, tenant.weeklyHours);
      // Fetch sibling hours
      for (const b of siblings) {
        if (b.id === tenant.id) continue;
        try {
          const r = await fetch(`/api/ecommerce/storefront/${encodeURIComponent(b.slug)}`);
          if (r.ok) {
            const d = await r.json();
            hours.set(b.id, d?.tenant?.weeklyHours ?? null);
          }
        } catch {}
      }
      setBranchHours(hours);
    })();
  }, [siblings, tenant.id, tenant.slug, tenant.weeklyHours]);

  return (
    <div className="max-w-5xl mx-auto px-4 pt-4 pb-10 w-full flex-1">
      <h3 className="text-sm font-semibold uppercase tracking-[0.15em] text-gray-500 mb-3">Área de reparto</h3>
      <LocalesMap
        googleMapsKey={tenant.googleMapsKey}
        siblings={siblings}
        tenant={tenant}
        primaryColor={primaryColor}
      />

      <h2 className="text-sm font-semibold uppercase tracking-[0.15em] text-gray-500 mb-3 mt-6">Nuestros locales</h2>
      <div className="flex flex-col gap-4">
        {siblings.filter(b => !(b as any).hidden).length > 0 ? (
          siblings.filter(b => !(b as any).hidden).map(b => (
            <BranchCard
              key={b.id}
              name={b.branchName || b.name}
              address={b.address}
              phone={b.phone ?? null}
              whatsapp={b.whatsapp ?? null}
              instagram={b.instagram ?? null}
              googleMapsUrl={b.googleMapsUrl ?? null}
              open={b.open}
              opensAt={b.opensAt}
              weeklyHours={branchHours.get(b.id) ?? null}
              primaryColor={primaryColor}
              logoUrl={tenant.faviconUrl || b.logoUrl}
              slug={b.slug}
              onViewHours={branchHours.get(b.id) ? () => {
                if (b.id === tenant.id) { onViewHours(); return; }
                const h = branchHours.get(b.id);
                if (h) setHoursModalBranch({ name: b.branchName || b.name, hours: h });
              } : undefined}
              current={b.id === tenant.id}
            />
          ))
        ) : (
          <BranchCard
            name={tenant.branchName || tenant.name}
            address={tenant.address}
            phone={tenant.phone}
            whatsapp={tenant.whatsapp}
            instagram={tenant.instagram}
            googleMapsUrl={(tenant as any).googleMapsUrl ?? null}
            open={tenant.openStatus.open}
            opensAt={tenant.openStatus.opensAt ?? null}
            weeklyHours={tenant.weeklyHours}
            primaryColor={primaryColor}
            logoUrl={tenant.faviconUrl || tenant.logoUrl}
            onViewHours={onViewHours}
          />
        )}
      </div>
      {/* Mapa de cobertura removido — se usa el existente */}
      {hoursModalBranch && (
        <HoursModal
          weeklyHours={hoursModalBranch.hours}
          primaryColor={primaryColor}
          branchName={hoursModalBranch.name}
          onClose={() => setHoursModalBranch(null)}
        />
      )}
    </div>
  );
}

function LocalesMap({ googleMapsKey, siblings, tenant, primaryColor }: {
  googleMapsKey: string | null; siblings: BrandBranch[]; tenant: StoreTenant; primaryColor: string;
}) {
  const mapReady = useGoogleMaps(googleMapsKey);
  const containerRef = useRef<HTMLDivElement>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const mapRef = useRef<any>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const deliveryAddress = useCartStore((s) => s.deliveryAddress);
  // Fetch delivery polygons for all branches
  const [allPolygons, setAllPolygons] = useState<{ slug: string; polygon: { lat: number; lng: number }[] }[]>([]);

  useEffect(() => {
    (async () => {
      const results: { slug: string; polygon: { lat: number; lng: number }[] }[] = [];
      // Current tenant polygon
      if (tenant.deliveryConfig.polygonIncluded.length >= 3) {
        results.push({ slug: tenant.slug, polygon: tenant.deliveryConfig.polygonIncluded });
      }
      // Fetch sibling storefronts for their polygons
      for (const b of siblings) {
        if (b.slug === tenant.slug) continue;
        try {
          const r = await fetch(`/api/ecommerce/storefront/${encodeURIComponent(b.slug)}`);
          if (r.ok) {
            const d = await r.json();
            const poly = d?.tenant?.deliveryConfig?.polygonIncluded;
            if (poly && poly.length >= 3) results.push({ slug: b.slug, polygon: poly });
          }
        } catch {}
      }
      setAllPolygons(results);
    })();
  }, [siblings, tenant.slug, tenant.deliveryConfig.polygonIncluded]);

  const pts = useMemo(() => siblings.filter(b => b.lat && b.lng), [siblings]);
  const hasTenantCoords = !!(tenant.lat && tenant.lng);
  const hasPolygon = tenant.deliveryConfig.polygonIncluded.length >= 3 || allPolygons.length > 0;
  const hasAnything = pts.length > 0 || hasTenantCoords || tenant.deliveryConfig.origin != null || hasPolygon;

  // Initialize map — re-init when polygons arrive (they load async)
  const [mapVersion, setMapVersion] = useState(0);
  const prevPolygonCount = useRef(0);
  useEffect(() => {
    if (allPolygons.length > prevPolygonCount.current) {
      prevPolygonCount.current = allPolygons.length;
      setMapVersion(v => v + 1);
    }
  }, [allPolygons.length]);

  useEffect(() => {
    // Sin ubicación ni zonas configuradas igual se muestra el mapa, centrado en Santiago (defaultCenter).
    if (!mapReady || !containerRef.current) return;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const G = (window as any).google?.maps;
    if (!G) return;

    // Clear previous map content on re-init
    if (mapRef.current) { containerRef.current.innerHTML = ""; mapRef.current = null; }

    const bounds = new G.LatLngBounds();
    const polyCenter = tenant.deliveryConfig.polygonIncluded.length >= 3
      ? { lat: tenant.deliveryConfig.polygonIncluded.reduce((s, p) => s + p.lat, 0) / tenant.deliveryConfig.polygonIncluded.length, lng: tenant.deliveryConfig.polygonIncluded.reduce((s, p) => s + p.lng, 0) / tenant.deliveryConfig.polygonIncluded.length }
      : null;
    const defaultCenter = pts.length > 0
      ? { lat: pts[0].lat!, lng: pts[0].lng! }
      : tenant.deliveryConfig.origin ?? polyCenter ?? { lat: -33.45, lng: -70.65 };

    const map = new G.Map(containerRef.current, {
      center: defaultCenter,
      zoom: 12,
      disableDefaultUI: true,
      zoomControl: true,
      gestureHandling: "cooperative",
      styles: [
        { featureType: "all", elementType: "labels.text.fill", stylers: [{ color: "#616161" }] },
        { featureType: "water", elementType: "geometry", stylers: [{ color: "#c9c9c9" }] },
      ],
    });
    mapRef.current = map;

    // Branch markers (siblings)
    const faviconUrl = tenant.faviconUrl || tenant.logoUrl;
    pts.forEach(b => {
      const pos = { lat: b.lat!, lng: b.lng! };
      new G.Marker({
        position: pos, map,
        title: b.branchName || b.name,
        icon: faviconUrl ? { url: faviconUrl, scaledSize: new G.Size(24, 24), anchor: new G.Point(12, 12) }
          : { path: G.SymbolPath.CIRCLE, scale: 9, fillColor: primaryColor, fillOpacity: 1, strokeColor: "#ffffff", strokeWeight: 2.5 },
      });
      bounds.extend(pos);
    });
    // Current tenant marker (when not in siblings list)
    if (tenant.lat && tenant.lng && !pts.some(b => b.slug === tenant.slug)) {
      const pos = { lat: tenant.lat, lng: tenant.lng };
      new G.Marker({
        position: pos, map,
        title: tenant.branchName || tenant.name,
        icon: faviconUrl ? { url: faviconUrl, scaledSize: new G.Size(28, 28), anchor: new G.Point(14, 14) }
          : { path: G.SymbolPath.CIRCLE, scale: 10, fillColor: primaryColor, fillOpacity: 1, strokeColor: "#ffffff", strokeWeight: 2.5 },
      });
      bounds.extend(pos);
    }

    // Delivery polygons
    allPolygons.forEach(({ polygon }) => {
      const gPoly = new G.Polygon({ paths: polygon, strokeColor: primaryColor, strokeOpacity: 0.7, strokeWeight: 2, fillColor: primaryColor, fillOpacity: 0.08, map });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      gPoly.getPath().forEach((p: any) => bounds.extend(p));
    });

    // User location
    if (deliveryAddress?.lat != null && deliveryAddress?.lng != null) {
      const userPos = { lat: deliveryAddress.lat, lng: deliveryAddress.lng };
      new G.Marker({ position: userPos, map, title: deliveryAddress.address, icon: { path: G.SymbolPath.CIRCLE, scale: 14, fillColor: "#3b82f6", fillOpacity: 0.15, strokeColor: "#3b82f6", strokeOpacity: 0.3, strokeWeight: 1 } });
      new G.Marker({ position: userPos, map, icon: { path: G.SymbolPath.CIRCLE, scale: 7, fillColor: "#3b82f6", fillOpacity: 1, strokeColor: "#ffffff", strokeWeight: 2.5 } });
      bounds.extend(userPos);
    }

    // fitBounds: ajustar zoom para que se vea todo
    const boundsNotEmpty = !bounds.isEmpty();
    if (boundsNotEmpty) {
      map.fitBounds(bounds, 30);
      // Evitar zoom excesivo cuando hay pocos puntos (1 marker sin polígono)
      const listener = G.event.addListenerOnce(map, "idle", () => {
        if (map.getZoom() > 14) map.setZoom(14);
      });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapReady, hasAnything, mapVersion, deliveryAddress?.lat, deliveryAddress?.lng]);

  // Fullscreen toggle
  const toggleFullscreen = useCallback(() => {
    const el = wrapperRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      // Try standard fullscreen, fallback to webkit for iOS
      const req = el.requestFullscreen?.() || (el as any).webkitRequestFullscreen?.();
      if (req?.then) req.then(() => setIsFullscreen(true)).catch(() => {});
    } else {
      const exit = document.exitFullscreen?.() || (document as any).webkitExitFullscreen?.();
      if (exit?.then) exit.then(() => setIsFullscreen(false)).catch(() => {});
    }
  }, []);

  useEffect(() => {
    const onFsChange = () => { if (!document.fullscreenElement) setIsFullscreen(false); };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  const wrapperRef = useRef<HTMLDivElement>(null);
  if (!hasAnything && !googleMapsKey) return null;

  return (
    <div ref={wrapperRef} className="relative mb-5">
      <div ref={containerRef} className={`overflow-hidden shadow-sm bg-gray-200 ${isFullscreen ? "h-full w-full" : "rounded-xl h-[300px] sm:h-[400px]"}`}>
        {!mapReady && (
          <div className="absolute inset-0 flex items-center justify-center">
            <MapPin className="w-8 h-8 text-gray-400 animate-pulse" />
          </div>
        )}
      </div>
      <button
        onClick={toggleFullscreen}
        className="absolute top-3 right-3 z-50 w-9 h-9 flex items-center justify-center rounded-lg bg-white shadow-md text-gray-600 hover:text-gray-900 transition cursor-pointer"
        aria-label={isFullscreen ? "Salir de pantalla completa" : "Pantalla completa"}
      >
        {isFullscreen ? (
          <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="4 14 4 20 10 20"/><polyline points="20 10 20 4 14 4"/><line x1="14" y1="10" x2="21" y2="3"/><line x1="3" y1="21" x2="10" y2="14"/></svg>
        ) : (
          <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>
        )}
      </button>
    </div>
  );
}

function BranchCard({ name, address, phone, whatsapp, instagram, googleMapsUrl, open, opensAt, weeklyHours, primaryColor, onViewHours, current, logoUrl, slug, onSelect }: {
  name: string; address: string | null; phone: string | null; whatsapp: string | null; instagram: string | null; googleMapsUrl: string | null;
  open: boolean; opensAt: string | null;
  weeklyHours: import("@/lib/ecommerce/hours").DayHours[] | null; primaryColor: string;
  onViewHours?: () => void; current?: boolean; logoUrl?: string | null;
  slug?: string; onSelect?: () => void;
}) {
  const today = (() => { try { return new Date(new Date().toLocaleString("en-US", { timeZone: "America/Santiago" })).getDay(); } catch { return -1; } })();
  const todayHours = weeklyHours?.[today];
  return (
    <div className="bg-white rounded-xl overflow-hidden shadow-sm">
      <div className="p-4">
        {/* Name + status */}
        <div className="flex items-center gap-2.5 mb-2">
          {logoUrl && (
            <img src={logoUrl} alt="" className="w-8 h-8 rounded-full object-cover shrink-0 border border-gray-100" />
          )}
          {slug ? (
            <a href={`/ecommerce/${slug}/local`} className="text-lg font-bold text-gray-900 hover:underline">{name}</a>
          ) : (
            <h3 className="text-lg font-bold text-gray-900">{name}</h3>
          )}
          {open ? (
            <span className="text-[10px] font-semibold text-green-600 bg-green-50 px-2 py-0.5 rounded-full">Abierto</span>
          ) : (
            <span className="text-[10px] font-semibold text-red-500 bg-red-50 px-2 py-0.5 rounded-full">Cerrado</span>
          )}
        </div>

        {/* Info rows */}
        <div className="flex flex-col gap-1.5">
          {address && (
            <div className="flex items-start gap-2">
              <MapPin className="w-3.5 h-3.5 text-gray-400 shrink-0 mt-0.5" />
              <a href={googleMapsUrl || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`} target="_blank" rel="noopener noreferrer" className="text-base text-gray-600 hover:text-gray-900 transition">{address}</a>
            </div>
          )}

          {/* Today's hours */}
          {todayHours && (
            <div className="flex items-center gap-2">
              <Clock className="w-3.5 h-3.5 text-gray-400 shrink-0" />
              {todayHours.open ? (
                <span className="text-base text-gray-600">Hoy {todayHours.from} – {todayHours.to === "00:00" ? "00:00" : todayHours.to}</span>
              ) : (
                <span className="text-base text-gray-500">Cerrado hoy{opensAt ? ` · Abre a las ${opensAt}` : ""}</span>
              )}
              {onViewHours && weeklyHours && (
                <button onClick={onViewHours} className="text-sm font-medium underline underline-offset-2 text-gray-400 hover:text-gray-600 transition">
                  Ver todos
                </button>
              )}
            </div>
          )}
          {!todayHours && !open && opensAt && (
            <div className="flex items-center gap-2">
              <Clock className="w-3.5 h-3.5 text-gray-400 shrink-0" />
              <span className="text-base text-gray-500">Abre a las {opensAt}</span>
            </div>
          )}

          {whatsapp && (
            <div className="flex items-center gap-2">
              <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="#25D366"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>
              <a href={`https://wa.me/${whatsapp.replace(/[^0-9]/g, "")}`} target="_blank" rel="noopener noreferrer" className="text-base text-gray-600 hover:text-gray-900 transition">{whatsapp}</a>
            </div>
          )}
          {!whatsapp && phone && (
            <div className="flex items-center gap-2">
              <svg className="w-3.5 h-3.5 text-gray-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>
              <a href={`tel:${phone}`} className="text-base text-gray-600 hover:text-gray-900 transition">{phone}</a>
            </div>
          )}
          {instagram && (() => {
            const ig = instagram.trim();
            const igUrl = ig.startsWith("http") ? ig : `https://instagram.com/${ig.replace(/^@/, "")}`;
            const igHandle = ig.startsWith("http") ? ig.replace(/^https?:\/\/(www\.)?instagram\.com\//, "@").replace(/\/.*/, "") : (ig.startsWith("@") ? ig : `@${ig}`);
            return (
              <div className="flex items-center gap-2">
                <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="#E1306C"><path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 100 12.324 6.162 6.162 0 000-12.324zM12 16a4 4 0 110-8 4 4 0 010 8zm6.406-11.845a1.44 1.44 0 100 2.881 1.44 1.44 0 000-2.881z"/></svg>
                <a href={igUrl} target="_blank" rel="noopener noreferrer" className="text-base text-gray-600 hover:text-gray-900 transition">{igHandle}</a>
              </div>
            );
          })()}
        </div>

        {/* Pedir aquí */}
        {(slug || onSelect) && (
          <div className="mt-3 pt-3 border-t border-gray-100">
            {slug ? (
              <a href={`/ecommerce/${slug}`} onClick={onSelect ? (e) => { e.preventDefault(); onSelect() } : undefined}
                className="flex items-center justify-center gap-2 w-full py-2.5 rounded-lg text-sm font-bold transition"
                style={{ background: `${primaryColor}10`, color: primaryColor, border: `1px solid ${primaryColor}25` }}
              >
                Pedir aquí
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
              </a>
            ) : onSelect ? (
              <button onClick={onSelect}
                className="flex items-center justify-center gap-2 w-full py-2.5 rounded-lg text-sm font-bold transition cursor-pointer"
                style={{ background: `${primaryColor}10`, color: primaryColor, border: `1px solid ${primaryColor}25` }}
              >
                Pedir aquí
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
              </button>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}

function HoursModal({ weeklyHours, primaryColor, branchName, onClose, currentlyClosed, opensAt }: { weeklyHours: import("@/lib/ecommerce/hours").DayHours[]; primaryColor: string; branchName?: string | null; onClose: () => void; currentlyClosed?: boolean; opensAt?: string | null }) {
  const DISPLAY = [1, 2, 3, 4, 5, 6, 0];
  const LABELS: Record<number, string> = { 0: "Domingo", 1: "Lunes", 2: "Martes", 3: "Miércoles", 4: "Jueves", 5: "Viernes", 6: "Sábado" };
  const today = (() => { try { return new Date(new Date().toLocaleString("en-US", { timeZone: "America/Santiago" })).getDay(); } catch { return -1; } })();
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, []);
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center px-5" onClick={onClose}>
      <div className="absolute inset-0 bg-black/40" />
      <div onClick={(e) => e.stopPropagation()} className="relative w-full max-w-sm bg-white rounded-2xl shadow-2xl overflow-hidden">
        {/* Header with background */}
        <div className="relative px-6 pt-6 pb-5 flex items-center gap-3" style={{ background: `linear-gradient(135deg, ${primaryColor}12, ${primaryColor}06)` }}>
          <div className="w-11 h-11 rounded-full flex items-center justify-center shrink-0 bg-white shadow-sm">
            <Clock className="w-5 h-5" style={{ color: primaryColor }} />
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-widest text-gray-400 leading-none mb-1">Horarios</p>
            <h2 className="text-lg font-bold text-gray-900 leading-tight">{branchName || "Atención"}</h2>
          </div>
          <button onClick={onClose} aria-label="Cerrar" className="absolute top-4 right-4 w-9 h-9 flex items-center justify-center rounded-full bg-white shadow-sm text-gray-500 hover:text-gray-700 hover:shadow transition z-10">
            <X className="w-4.5 h-4.5" strokeWidth={2.5} />
          </button>
        </div>

        {/* Schedule */}
        <div className="px-6 pb-2">
          {DISPLAY.map((idx) => {
            const d = weeklyHours[idx];
            const isToday = idx === today;
            return (
              <div key={idx} className={`flex items-center justify-between py-2.5 rounded-lg ${isToday ? "bg-gray-50" : ""}`} style={{ marginLeft: -8, marginRight: -8, paddingLeft: 8, paddingRight: 8 }}>
                <div className="flex items-center gap-2">
                  <span className={`text-[13px] ${isToday ? "font-bold text-gray-900" : "text-gray-500"}`}>
                    {LABELS[idx]}
                    {isToday && <span className="ml-1.5 text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full" style={{ background: `${primaryColor}20`, color: primaryColor }}>Hoy</span>}
                  </span>
                </div>
                {d?.open ? (
                  <span className={`text-[13px] tabular-nums ${isToday ? "font-bold" : "text-gray-500"}`} style={isToday ? { color: primaryColor } : {}}>
                    {d.from} – {d.to === "00:00" ? "00:00" : d.to}
                  </span>
                ) : (
                  <span className="text-[13px] font-medium text-red-400">Cerrado</span>
                )}
              </div>
            );
          })}
        </div>

        <div className="h-4" />
      </div>
    </div>
  );
}

// ── Branch Detail View (ficha de sucursal dentro del storefront) ──────────
const DAY_NAMES = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

function BranchDetailView({ tenant, primaryColor, storeUrl, onGoToMenu }: {
  tenant: StoreTenant; primaryColor: string; storeUrl: string; onGoToMenu: () => void;
}) {
  const fullName = tenant.branchName ? `${tenant.name} ${tenant.branchName}` : tenant.name;
  const mapsUrl = tenant.googleMapsUrl || (tenant.address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(tenant.address)}` : null);
  const mapsEmbed = tenant.address ? `https://www.google.com/maps?q=${encodeURIComponent(tenant.address)}&output=embed` : null;
  const today = (() => { try { return new Date(new Date().toLocaleString("en-US", { timeZone: "America/Santiago" })).getDay(); } catch { return -1; } })();

  return (
    <div className="px-4 sm:px-8 py-8 max-w-3xl mx-auto">
      {/* Info del local */}
      <div className="mb-6">
        <div className="flex items-center gap-3.5 mb-4">
          {(tenant.faviconUrl || tenant.logoUrl) ? (
            <img src={tenant.faviconUrl || tenant.logoUrl!} alt={fullName} className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl object-cover shrink-0 border border-gray-100" />
          ) : (
            <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl grid place-items-center text-white text-xl font-black shrink-0" style={{ background: primaryColor }}>
              {fullName.charAt(0)}
            </div>
          )}
          <div className="min-w-0">
            <h2 className="text-lg sm:text-xl font-black text-gray-900 leading-tight">{fullName}</h2>
            {tenant.primaryCategory && <p className="text-xs text-gray-400 font-medium mt-0.5">{tenant.primaryCategory}</p>}
          </div>
        </div>

        {/* Estado + badges de modalidad */}
        <div className="flex items-center flex-wrap gap-2">
            <span className={`inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-full ${tenant.openStatus.open ? "bg-green-50 text-green-700" : "bg-red-50 text-red-600"}`}>
              <span className={`w-2 h-2 rounded-full ${tenant.openStatus.open ? "bg-green-500" : "bg-red-500"}`} />
              {tenant.openStatus.open ? "Abierto" : tenant.openStatus.opensAt ? `Abre ${tenant.openStatus.opensAt}` : "Cerrado"}
            </span>
            {tenant.deliveryEnabled && (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-full bg-blue-50 text-blue-700">
                <Motorbike className="w-3.5 h-3.5" /> Delivery{tenant.waitTimeDelivery ? ` · ${tenant.waitTimeDelivery} min` : ""}
              </span>
            )}
            {tenant.pickupEnabled && (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-full bg-purple-50 text-purple-700">
                <Store className="w-3.5 h-3.5" /> Retiro{tenant.waitTimePickup ? ` · ${tenant.waitTimePickup} min` : ""}
              </span>
            )}
            {tenant.showTableMenu && (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-full bg-amber-50 text-amber-700">
                <UtensilsCrossed className="w-3.5 h-3.5" /> Mesa
              </span>
            )}
          </div>

        {/* CTA */}
        <button onClick={onGoToMenu} className="mt-5 w-full sm:w-auto text-white font-bold text-[15px] px-8 py-3 rounded-xl shadow-md active:scale-[0.98] transition hover:shadow-lg" style={{ background: primaryColor }}>
          Ver carta y pedir →
        </button>
      </div>

      {/* Grid 2 columnas en desktop, 1 en mobile */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* Dirección + Mapa */}
        {tenant.address && (
          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden sm:col-span-2">
            {mapsEmbed && (
              <iframe src={mapsEmbed} className="w-full h-48 sm:h-56 border-0" loading="lazy" allowFullScreen referrerPolicy="no-referrer-when-downgrade" title="Mapa" />
            )}
            <div className="p-5">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl grid place-items-center shrink-0" style={{ background: `${primaryColor}15` }}>
                  <MapPin className="w-4.5 h-4.5" style={{ color: primaryColor }} />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-gray-900 mb-1">Dirección</h3>
                  <p className="text-sm text-gray-600 leading-relaxed">{tenant.address}</p>
                  {mapsUrl && (
                    <a href={mapsUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 mt-2 text-xs font-bold hover:underline" style={{ color: primaryColor }}>
                      Abrir en Google Maps →
                    </a>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Horarios */}
        {tenant.weeklyHours && (
          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-9 h-9 rounded-xl grid place-items-center shrink-0" style={{ background: `${primaryColor}15` }}>
                <Clock className="w-4.5 h-4.5" style={{ color: primaryColor }} />
              </div>
              <h3 className="text-sm font-bold text-gray-900">Horarios</h3>
            </div>
            <div className="flex flex-col gap-0.5">
              {tenant.weeklyHours.map((d, i) => (
                <div key={i} className={`flex justify-between text-[13px] py-1.5 px-3 rounded-lg ${i === today ? "font-bold" : "font-medium"}`}
                  style={i === today ? { background: `${primaryColor}12`, color: primaryColor } : { color: d.open ? "#4b5563" : "#d1d5db" }}>
                  <span>{DAY_NAMES[i]}{i === today ? " (hoy)" : ""}</span>
                  <span>{d.open ? `${d.from} – ${d.to}` : "Cerrado"}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Contacto + Medios de pago */}
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
          {(tenant.whatsapp || tenant.phone || tenant.instagram) && (
            <>
              <div className="flex items-center gap-3 mb-4">
                <div className="w-9 h-9 rounded-xl grid place-items-center shrink-0" style={{ background: `${primaryColor}15` }}>
                  <MessageCircle className="w-4.5 h-4.5" style={{ color: primaryColor }} />
                </div>
                <h3 className="text-sm font-bold text-gray-900">Contacto</h3>
              </div>
              <div className="flex flex-col gap-3 mb-5">
                {tenant.whatsapp && (
                  <a href={`https://wa.me/${tenant.whatsapp.replace(/[^0-9]/g, "")}`} target="_blank" rel="noopener noreferrer"
                    className="flex items-center gap-3 text-sm text-gray-700 no-underline hover:text-gray-900 transition px-3 py-2.5 rounded-xl bg-green-50/60 hover:bg-green-50">
                    <span className="w-8 h-8 rounded-lg bg-green-500 grid place-items-center shrink-0"><MessageCircle className="w-4 h-4 text-white" /></span>
                    <div><span className="font-semibold">WhatsApp</span><br /><span className="text-xs text-gray-500">{tenant.whatsapp}</span></div>
                  </a>
                )}
                {tenant.phone && tenant.phone !== tenant.whatsapp && (
                  <a href={`tel:${tenant.phone}`} className="flex items-center gap-3 text-sm text-gray-700 no-underline hover:text-gray-900 transition px-3 py-2.5 rounded-xl hover:bg-gray-50">
                    <span className="w-8 h-8 rounded-lg bg-gray-100 grid place-items-center shrink-0"><Phone className="w-4 h-4 text-gray-500" /></span>
                    <div><span className="font-semibold">Teléfono</span><br /><span className="text-xs text-gray-500">{tenant.phone}</span></div>
                  </a>
                )}
                {tenant.instagram && (
                  <a href={`https://www.instagram.com/${tenant.instagram.replace(/^@/, "")}`} target="_blank" rel="noopener noreferrer"
                    className="flex items-center gap-3 text-sm text-gray-700 no-underline hover:text-gray-900 transition px-3 py-2.5 rounded-xl hover:bg-gray-50">
                    <span className="w-8 h-8 rounded-lg bg-gradient-to-br from-purple-500 to-pink-500 grid place-items-center shrink-0">
                      <svg className="w-4 h-4 text-white" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 100 12.324 6.162 6.162 0 000-12.324zM12 16a4 4 0 110-8 4 4 0 010 8zm6.406-11.845a1.44 1.44 0 100 2.881 1.44 1.44 0 000-2.881z"/></svg>
                    </span>
                    <div><span className="font-semibold">Instagram</span><br /><span className="text-xs text-gray-500">@{tenant.instagram.replace(/^@/, "")}</span></div>
                  </a>
                )}
              </div>
            </>
          )}
          {tenant.paymentMethods.length > 0 && (
            <div>
              <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-2">Medios de pago</h4>
              <div className="flex flex-wrap gap-1.5">
                {tenant.paymentMethods.map(m => (
                  <span key={m} className="text-xs font-medium text-gray-600 bg-gray-50 px-2.5 py-1 rounded-lg capitalize">{m}</span>
                ))}
              </div>
            </div>
          )}
          {tenant.minOrderDelivery > 0 && (
            <p className="text-xs text-gray-400 mt-3">Pedido mínimo delivery: ${tenant.minOrderDelivery.toLocaleString("es-CL")}</p>
          )}
        </div>
      </div>

      {/* CTA bottom */}
      <button onClick={onGoToMenu} className="w-full sm:w-auto sm:mx-auto sm:flex text-white font-bold text-[15px] px-10 py-3.5 rounded-xl mt-8 shadow-md active:scale-[0.98] transition hover:shadow-lg" style={{ background: primaryColor, display: "block", textAlign: "center" }}>
        Pedir ahora →
      </button>
    </div>
  );
}
