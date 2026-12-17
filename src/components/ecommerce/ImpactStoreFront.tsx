"use client";
// ═══════════════════════════════════════════════════════════
//  Tema "Impact" del storefront del Ecommerce — calco fiel del
//  tema impact de /pedir (OrderMenuPage): fondo ambiental
//  difuminado, header glass, banner de destacados, tiles de
//  categorías, tarjetas glass y botones "+" con glow. Reutiliza
//  el cart-store y los flujos (ProductModal, CartDrawer,
//  DeliveryModal, CustomerMenu) tematizados en oscuro por ImpactSkin.
// ═══════════════════════════════════════════════════════════
import { useState, useMemo, useEffect, useRef, useCallback } from "react";
import { ShoppingCart, Search, X, Menu as MenuIcon, Plus, MapPin, ChevronRight, ChevronLeft, Lock, UtensilsCrossed, User, Heart } from "lucide-react";
import { toast } from "sonner";
import { conSesion } from "@/lib/ecommerce/cuentaCliente";
import type { StoreTenant, StoreCategory, StoreProduct, BrandBranch } from "@/lib/ecommerce/storefront-data";
import { useCartStore } from "@/lib/ecommerce/cart-store";
import { clp, slugify } from "@/lib/ecommerce/format";
import { useFavicon } from "@/lib/ecommerce/useFavicon";
import ProductModal from "./ProductModal";
import CustomerMenu, { type CustomerMenuView } from "./CustomerMenu";
import MenuLocal from "./MenuLocal";
import BienvenidaCliente from "./BienvenidaCliente";
import ParaTiCliente from "./ParaTiCliente";
import StoreStyles from "./StoreStyles";
import ImpactSkin from "./ImpactSkin";
import { DeliveryModal } from "./StoreFront";
import CartDrawer from "./CartDrawer";
import { AvisoImpact } from "@/components/ecommerce/CintaAnuncios";
import { registrarActividad } from "@/lib/ecommerce/actividadCliente";

interface Props {
  tenant: StoreTenant;
  categories: StoreCategory[];
  products: StoreProduct[];
  basePath?: string; // ruta base de la tienda ("" en dominio propio, /ecommerce/<slug> en el principal)
  siblings?: BrandBranch[];
  initialProductSlug?: string;
  pages?: import("@/lib/ecommerce/page-blocks").EcommercePageData[];
  initialPageSlug?: string;
}

const FB = "-apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
// Misma letra que la carta Impact (chips de categorías y nombre del local).
const FD = "'DM Sans', -apple-system, 'Segoe UI', Roboto, sans-serif";
const DISPLAY = "'Bebas Neue', Impact, sans-serif";

export default function ImpactStoreFront({ tenant, categories, products, basePath, siblings, initialProductSlug }: Props) {
  const accent = tenant.primaryColor;
  const storeBase = basePath ?? `/ecommerce/${tenant.slug}`;
  const communeSlug = tenant.commune ? slugify(tenant.commune) : "";
  const openCart = () => setCartDrawerOpen(true);
  useFavicon(tenant.faviconUrl || tenant.logoUrl);

  const [selectedProduct, setSelectedProduct] = useState<StoreProduct | null>(null);
  const [deliveryModalOpen, setDeliveryModalOpen] = useState(false);
  const [cartDrawerOpen, setCartDrawerOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  // Cuenta y favoritos (como en Modern): el botón de la persona abre «Mi cuenta»; el corazón guarda el plato.
  // Sin sesión no se consulta nada; tocar el corazón abre el inicio de sesión y guarda el plato al entrar.
  const [menuView, setMenuView] = useState<CustomerMenuView>("root");
  const [menuLogin, setMenuLogin] = useState(false);
  const [favIds, setFavIds] = useState<Set<string>>(new Set());
  const [logueado, setLogueado] = useState(false);
  const favPendiente = useRef<string | null>(null);
  const cargarFavs = useCallback(async () => {
    const ok = conSesion();
    setLogueado(ok);
    if (!ok || !tenant.favoritesEnabled) return;
    const pend = favPendiente.current;
    if (pend) {
      favPendiente.current = null;
      await fetch("/api/qr/favorites", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dishId: pend, restaurantId: tenant.id }) }).catch(() => {});
    }
    const f = await fetch("/api/qr/favorites").then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (Array.isArray(f?.dishIds)) setFavIds(new Set(f.dishIds));
  }, [tenant.favoritesEnabled, tenant.id]);
  useEffect(() => { cargarFavs(); }, [cargarFavs]);
  // Actividad del cliente (ficha › Actividad): entró a la tienda (a los 3 s, como en Modern y Clásico, para no contar rebotes).
  useEffect(() => { const t = setTimeout(() => registrarActividad(tenant.id, "tienda_visita"), 3000); return () => clearTimeout(t); }, [tenant.id]);
  // ☰ = menú del local (redes, app, carta mesa); la persona = Mi cuenta (dueño, dic 2026).
  const [localOpen, setLocalOpen] = useState(false);
  const abrirCuenta = (vista: CustomerMenuView = "root", login = false) => { setMenuView(vista); setMenuLogin(login); setMenuOpen(true); };
  const tocarFav = useCallback((dishId: string) => {
    if (!conSesion()) {
      favPendiente.current = dishId;
      setMenuView("root"); setMenuLogin(true); setMenuOpen(true);
      toast("Inicia sesión para guardar tus favoritos");
      return;
    }
    setFavIds((prev) => {
      const next = new Set(prev);
      if (next.has(dishId)) { next.delete(dishId); fetch(`/api/qr/favorites?dishId=${encodeURIComponent(dishId)}`, { method: "DELETE" }).catch(() => {}); }
      else { next.add(dishId); fetch("/api/qr/favorites", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dishId, restaurantId: tenant.id }) }).catch(() => {}); }
      return next;
    });
  }, [tenant.id]);
  const [activeCat, setActiveCat] = useState<string>("");
  const [search, setSearch] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  // Diagnóstico: /ecommerce/<slug>?nobanner=1 desactiva el carrusel de destacados
  // para aislar si el parpadeo viene del banner.
  const [noBanner, setNoBanner] = useState(false);
  useEffect(() => {
    try { setNoBanner(new URLSearchParams(window.location.search).has("nobanner")); } catch {}
  }, []);
  // Si se llega con ?menu=<vista> (p.ej. desde el widget nativo "Volver a pedir"),
  // abrir el menú de cuenta en esa vista y limpiar la URL.
  useEffect(() => {
    try {
      const sp = new URLSearchParams(window.location.search);
      const m = sp.get("menu");
      if (!m) return;
      const view: CustomerMenuView = m === "favorites" ? "favorites" : m === "contact" ? "contact" : m === "orders" ? "orders" : "root";
      abrirCuenta(view);
      sp.delete("menu");
      const qs = sp.toString();
      window.history.replaceState(null, "", window.location.pathname + (qs ? `?${qs}` : "") + window.location.hash);
    } catch { /* noop */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Abrir producto directamente si se llega con link de producto compartido.
  useEffect(() => {
    if (!initialProductSlug) return;
    const product = products.find((p) => slugify(p.name) === initialProductSlug);
    if (product && !product.is_sold_out) openProduct(product);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setRestaurantId = useCartStore((s) => s.setRestaurantId);
  const repriceItems = useCartStore((s) => s.repriceItems);
  const addItem = useCartStore((s) => s.addItem);
  const itemCount = useCartStore((s) => s.itemCount());
  const subtotal = useCartStore((s) => s.subtotal());
  const deliveryType = useCartStore((s) => s.deliveryType);
  const deliverySelected = useCartStore((s) => s.deliverySelected);
  const deliveryAddress = useCartStore((s) => s.deliveryAddress);

  useEffect(() => { setMounted(true); }, []);
  useEffect(() => { setRestaurantId(tenant.id); repriceItems(products); }, [tenant.id, products, setRestaurantId, repriceItems]);

  // Altura del header (para dejar los chips de categoría sticky justo debajo).
  const headerRef = useRef<HTMLDivElement>(null);
  const chipsRef = useRef<HTMLDivElement>(null);
  const fixedChipsRef = useRef<HTMLDivElement>(null);
  const anclaRef = useRef<HTMLDivElement>(null);
  const [fija, setFija] = useState(false); // los chips ya subieron: se muestran dentro del header
  const [headerH, setHeaderH] = useState(62);
  useEffect(() => {
    const el = headerRef.current;
    if (!el) return;
    const update = () => setHeaderH(el.offsetHeight);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    let raf = 0;
    const calc = () => { raf = 0; const a = anclaRef.current; setFija(!!a && a.getBoundingClientRect().bottom < headerH + 4); };
    const on = () => { if (!raf) raf = requestAnimationFrame(calc); };
    calc();
    window.addEventListener("scroll", on, { passive: true });
    return () => { window.removeEventListener("scroll", on); if (raf) cancelAnimationFrame(raf); };
  }, [headerH, searchOpen]);

  const byCategory = useMemo(() => {
    const m = new Map<string, StoreProduct[]>();
    for (const p of products) { const arr = m.get(p.category_id) ?? []; arr.push(p); m.set(p.category_id, arr); }
    return m;
  }, [products]);

  const q = search.trim().toLowerCase();
  const grouped = useMemo(() => {
    return categories
      .map((c) => {
        let items = byCategory.get(c.id) ?? [];
        if (q) items = items.filter((p) => p.name.toLowerCase().includes(q) || (p.description ?? "").toLowerCase().includes(q));
        return { cat: c, items };
      })
      .filter((g) => g.items.length > 0);
  }, [categories, byCategory, q]);

  const heroProducts = useMemo(() => {
    if (noBanner) return [];
    // 1) Selección explícita del local (Catálogo → banner), respetando el orden.
    const ids = tenant.bannerProductIds ?? [];
    if (ids.length) {
      const byId = new Map(products.map((p) => [p.id, p]));
      const picked = ids.map((id) => byId.get(id)).filter((p): p is StoreProduct => !!p);
      if (picked.length) return picked.slice(0, 5);
    }
    // 2) Fallback: destacados (isHero) o, si no hay, productos con foto.
    const withImg = products.filter((p) => p.image_url && !p.is_sold_out);
    const hero = withImg.filter((p) => p.is_hero);
    return (hero.length ? hero : withImg).slice(0, 5);
  }, [products, tenant.bannerProductIds, noBanner]);

  const isOpen = tenant.openStatus.open;

  // Scroll-spy: marca la categoría activa según la sección visible al hacer scroll.
  useEffect(() => {
    const ids = grouped.map((g) => g.cat.id);
    if (ids.length === 0) return;
    const obs = new IntersectionObserver(
      (entries) => {
        const vis = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (vis[0]) setActiveCat(vis[0].target.id.replace("impact-cat-", ""));
      },
      { rootMargin: `-${headerH + 56}px 0px -55% 0px`, threshold: 0 },
    );
    ids.forEach((id) => { const el = document.getElementById(`impact-cat-${id}`); if (el) obs.observe(el); });
    return () => obs.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [grouped, headerH]);

  // Auto-desplazar el chip activo para que quede a la vista en la barra.
  useEffect(() => {
    if (!activeCat) return;
    for (const cont of [chipsRef.current, fixedChipsRef.current]) {
      if (!cont) continue;
      const el = cont.querySelector(`[data-cat="${activeCat}"]`) as HTMLElement | null;
      if (el) {
        // Relativo al borde visible del contenedor (offsetLeft daba valores
        // erróneos al agregar los chevrons y cortaba la 1ª categoría).
        const delta = el.getBoundingClientRect().left - cont.getBoundingClientRect().left;
        cont.scrollTo({ left: Math.max(0, cont.scrollLeft + delta - 16), behavior: "smooth" });
      }
    }
  }, [activeCat, fija]);

  // Flechas < > para desplazar los chips de categoría cuando no caben.
  const [chipScroll, setChipScroll] = useState({ left: false, right: false });
  const updateChipScroll = useCallback(() => {
    const el = chipsRef.current;
    if (!el) { setChipScroll({ left: false, right: false }); return; }
    const maxScroll = el.scrollWidth - el.clientWidth;
    setChipScroll({ left: el.scrollLeft > 4, right: el.scrollLeft < maxScroll - 4 });
  }, []);
  const scrollChips = (dir: 1 | -1) => {
    for (const el of [chipsRef.current, fixedChipsRef.current]) if (el) el.scrollBy({ left: dir * el.clientWidth * 0.7, behavior: "smooth" });
  };
  useEffect(() => {
    updateChipScroll();
    const el = chipsRef.current;
    if (!el) return;
    el.addEventListener("scroll", updateChipScroll, { passive: true });
    window.addEventListener("resize", updateChipScroll);
    return () => { el.removeEventListener("scroll", updateChipScroll); window.removeEventListener("resize", updateChipScroll); };
  }, [updateChipScroll, grouped.length, searchOpen]);

  // Si el cliente aún no ha definido entrega/retiro, cualquier intento de abrir o
  // agregar un producto abre PRIMERO el modal de entrega; el producto queda "pendiente"
  // y se abre solo cuando el cliente completa la selección.
  const [pendingProduct, setPendingProduct] = useState<StoreProduct | null>(null);

  const catById = useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories]);
  const openProduct = useCallback((p: StoreProduct) => {
    if (p.is_sold_out) return;
    if (!deliverySelected) { setPendingProduct(p); setDeliveryModalOpen(true); return; }
    setSelectedProduct(p);
    registrarActividad(tenant.id, "producto_ver", { id: p.id, n: p.name });
    // Actualizar URL con slug amigable: /commune/categoria/producto
    try {
      const catSlug = slugify(catById.get(p.category_id) ?? "");
      const productSlug = slugify(p.name);
      const segments = [communeSlug, catSlug, productSlug].filter(Boolean);
      window.history.replaceState(null, "", `${storeBase}/${segments.join("/")}`);
    } catch { /* noop */ }
  }, [deliverySelected, communeSlug, storeBase, catById]);

  const canOrderNow = isOpen || tenant.scheduledOrdersEnabled;
  const directAdd = useCallback((p: StoreProduct) => {
    if (p.is_sold_out || !canOrderNow) return;
    if (!deliverySelected) { setPendingProduct(p); setDeliveryModalOpen(true); return; }
    if (p.option_groups && p.option_groups.length > 0) { setSelectedProduct(p); return; }
    addItem({ product_id: p.id, name: p.name, unit_price: p.price, base_price: p.price, quantity: 1, image_url: p.image_url, toteat_code: p.toteat_code, options: [] });
  }, [addItem, canOrderNow, deliverySelected]);

  // Al cerrarse el modal de entrega con un producto pendiente: si el cliente eligió
  // entrega/retiro, abrimos el producto; si canceló, simplemente descartamos el pendiente.
  useEffect(() => {
    if (deliveryModalOpen || !pendingProduct) return;
    if (deliverySelected) setSelectedProduct(pendingProduct);
    setPendingProduct(null);
  }, [deliveryModalOpen, deliverySelected, pendingProduct]);

  function scrollToCategory(id: string) {
    setActiveCat(id);
    document.getElementById(`impact-cat-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const deliveryLabel = !mounted
    ? "Delivery o Retiro"
    : deliverySelected
      ? (deliveryType === "delivery" ? (deliveryAddress?.address ? deliveryAddress.address.split(",")[0] : "Envío a domicilio") : "Listo para retirar")
      : "Elige Delivery o Retiro";
  const deliveryEyebrow = !mounted
    ? " "
    : deliverySelected
      ? (deliveryType === "delivery" ? "Delivery a domicilio" : "Retiro en el local")
      : "Empieza tu pedido aquí";

  // Tokens oscuros del tema impact (idénticos a OrderMenuPage dark).
  const themeVars = {
    "--carta-bg": "#0e0e0e", "--carta-surface": "#1a1a1a",
    "--carta-text": "#f0f0f0", "--carta-text2": "#aaa", "--carta-text3": "#555",
    "--carta-border": "#262626", "--carta-accent": accent,
    "--carta-plus-icon": "#fff", "--carta-btn-text": "#fff",
    fontFamily: FB,
  } as React.CSSProperties;

  // Fila de categorías (misma en la página y en el header fijo). `fijo`: la copia del header.
  const filaChips = (ref: React.RefObject<HTMLDivElement | null>, fijo: boolean) => (
        <div style={{ display: "flex", alignItems: "center" }}>
      {chipScroll.left && (
        <button onClick={() => scrollChips(-1)} aria-label="Anterior" style={{ flexShrink: 0, display: "flex", alignItems: "center", padding: "0 4px 0 10px", border: "none", background: "transparent", cursor: "pointer", color: "#fff" }}>
          <ChevronLeft size={22} />
        </button>
      )}
      <div ref={ref} className="imp-scroll imp-menu-grid" style={{ flex: 1, minWidth: 0, display: "flex", gap: 8, overflowX: "auto", padding: fijo ? "2px 14px 10px" : "8px 14px 10px", scrollbarWidth: "none", background: "transparent", maskImage: "linear-gradient(to right, transparent, black 14px, black calc(100% - 20px), transparent)", WebkitMaskImage: "linear-gradient(to right, transparent, black 14px, black calc(100% - 20px), transparent)" }}>
      {grouped.map(({ cat }) => {
        const on = cat.id === activeCat;
        return (
          <button key={cat.id} data-cat={cat.id} tabIndex={fija === fijo ? 0 : -1} onClick={() => scrollToCategory(cat.id)} style={{
            // Mismo chip que la carta Impact oscura: activo con el color de la tienda (borde + tinte suave), el resto discreto.
            whiteSpace: "nowrap", flexShrink: 0, padding: "10px 18px", fontSize: 15, fontWeight: 700, fontFamily: FD, cursor: "pointer", borderRadius: 999,
            border: on ? `1px solid color-mix(in srgb, ${accent} 55%, transparent)` : "1px solid rgba(255,255,255,0.13)",
            background: on ? `color-mix(in srgb, ${accent} 10%, transparent)` : "rgba(255,255,255,0.055)",
            color: on ? "#fff" : "#777",
            transition: "all 0.2s ease",
          }}>{cat.name}</button>
        );
      })}
      </div>
      {chipScroll.right && (
        <button onClick={() => scrollChips(1)} aria-label="Siguiente" style={{ flexShrink: 0, display: "flex", alignItems: "center", padding: "0 10px 0 4px", border: "none", background: "transparent", cursor: "pointer", color: "#fff" }}>
          <ChevronRight size={22} />
        </button>
      )}
    </div>
  );

  return (
    <div className="qc-storefront qc-impact" style={{ minHeight: "100dvh", color: "var(--carta-text)", position: "relative", background: "#0b0b0b", ...themeVars }}>
      <StoreStyles />
      <ImpactSkin />
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Bebas+Neue&family=DM+Sans:wght@400;500;600;700&display=swap');
        .imp-scroll::-webkit-scrollbar{display:none}
        .imp-menu-grid{max-width:1200px;margin:0 auto}
        .imp-plato-grid{display:grid;grid-template-columns:1fr;gap:11px}
        @media (min-width:1024px){.imp-plato-grid{grid-template-columns:repeat(3,1fr);gap:16px}}
        @keyframes imp-bump{0%{transform:scale(1)}30%{transform:scale(1.16)}100%{transform:scale(1)}}
      `}</style>

      {/* Degradado del color de la tienda, FIJO (una sola capa de gradiente puro,
          sin blur ni backdrop-filter) — visible arriba y al hacer scroll. */}
      <div aria-hidden style={{ position: "fixed", inset: 0, zIndex: 0, pointerEvents: "none", background: `radial-gradient(120% 55% at 50% -8%, color-mix(in srgb, ${accent} 42%, transparent), transparent 62%), radial-gradient(90% 45% at 100% 28%, color-mix(in srgb, ${accent} 20%, transparent), transparent 58%), radial-gradient(95% 48% at 0% 66%, color-mix(in srgb, ${accent} 18%, transparent), transparent 58%), radial-gradient(120% 50% at 50% 108%, color-mix(in srgb, ${accent} 22%, transparent), transparent 62%)` }} />

      {/* ── Header glass ── */}
      <div style={{ position: "sticky", top: 0, zIndex: 40, background: "rgba(16,16,16,0.45)", backdropFilter: "blur(22px) saturate(180%)", WebkitBackdropFilter: "blur(22px) saturate(180%)"}}>
        <div ref={headerRef} className="imp-menu-grid" style={{ display: "flex", alignItems: "center", gap: 10, padding: "calc(10px + env(safe-area-inset-top)) 16px 10px" }}>
          <button onClick={() => setLocalOpen(true)} aria-label="Menú del local" style={glassBtn}><MenuIcon size={18} color="#eaeaea" /></button>
          {tenant.logoUrl
            ? <img src={tenant.logoUrl} alt={tenant.name} style={{ width: 36, height: 36, borderRadius: 10, objectFit: "cover" }} />
            : <div style={{ width: 36, height: 36, borderRadius: 10, background: accent, display: "grid", placeItems: "center", fontWeight: 800, color: "#0e0e0e" }}>{tenant.name.charAt(0).toUpperCase()}</div>}
          <span style={{ flex: 1, minWidth: 0, fontFamily: FD, fontWeight: 700, fontSize: 19, color: "#fff", letterSpacing: "-0.3px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{tenant.name}</span>
          <button onClick={() => abrirCuenta("root", !logueado)} aria-label={logueado ? "Mi cuenta" : "Iniciar sesión"} style={{ ...glassBtn, position: "relative" }}>
            <User size={18} color="#eaeaea" />
            {logueado && <span style={{ position: "absolute", top: 2, right: 2, width: 9, height: 9, borderRadius: 999, background: accent, border: "2px solid #151515" }} />}
          </button>
          <button onClick={openCart} aria-label="Carrito" style={{
            position: "relative", width: 40, height: 40, borderRadius: "50%", display: "grid", placeItems: "center", cursor: "pointer", flexShrink: 0,
            background: mounted && itemCount > 0 ? `color-mix(in srgb, ${accent} 55%, rgba(255,255,255,0.10))` : "rgba(255,255,255,0.12)",
            border: mounted && itemCount > 0 ? `1px solid color-mix(in srgb, ${accent} 38%, rgba(255,255,255,0.24))` : "1px solid rgba(255,255,255,0.16)",
            boxShadow: "inset 0 1px 0 rgba(255,255,255,0.32), 0 2px 8px rgba(0,0,0,0.28)",
          }}>
            <ShoppingCart size={17} color="#fff" />
            {mounted && itemCount > 0 && <span style={{ position: "absolute", top: -3, right: -3, minWidth: 18, height: 18, padding: "0 4px", borderRadius: 999, background: "rgba(255,255,255,0.28)", boxShadow: "inset 0 1px 0 rgba(255,255,255,0.55)", color: "#fff", fontSize: "0.62rem", fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center" }}>{itemCount}</span>}
          </button>
        </div>
        {!searchOpen && grouped.length > 0 && (
          <div aria-hidden={!fija} style={{ overflow: "hidden", maxHeight: fija ? 64 : 0, opacity: fija ? 1 : 0, transition: "max-height 0.25s ease, opacity 0.2s ease" }}>
            {filaChips(fixedChipsRef, true)}
          </div>
        )}
      </div>

      {/* ── Selector de entrega — DISTINTIVO, arriba del banner (puerta de entrada al pedido) ── */}
      <div className="imp-menu-grid" style={{ position: "relative", zIndex: 1, padding: "14px 14px 0" }}>
        {/* Mismo lenguaje que el anuncio de abajo: vidrio oscuro con borde del color de la tienda,
            sin bloques sólidos (lo único sólido en Impact son los botones de acción). */}
        <button onClick={() => setDeliveryModalOpen(true)} style={{
          width: "100%", display: "flex", alignItems: "center", gap: 12, borderRadius: 16,
          padding: "12px 14px", color: "#fff", cursor: "pointer", textAlign: "left",
          background: "rgba(8,8,8,0.32)",
          backdropFilter: "blur(12px)",
          WebkitBackdropFilter: "blur(12px)",
          border: deliverySelected
            ? "1px solid rgba(255,255,255,0.14)"
            : `1px solid color-mix(in srgb, ${accent} 45%, transparent)`,
          boxShadow: "inset 0 0 12px rgba(255,255,255,0.03)",
        }}>
          <span style={{ flexShrink: 0, width: 40, height: 40, borderRadius: 12, display: "grid", placeItems: "center", background: `color-mix(in srgb, ${accent} 14%, transparent)`, border: `1px solid color-mix(in srgb, ${accent} 35%, transparent)` }}>
            <MapPin size={19} color={`color-mix(in srgb, ${accent} 60%, #ffffff)`} strokeWidth={2.2} />
          </span>
          <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 1 }}>
            <span style={{ fontSize: "0.66rem", fontWeight: 700, letterSpacing: "0.6px", textTransform: "uppercase", color: "rgba(255,255,255,0.55)" }}>{deliveryEyebrow}</span>
            <span style={{ fontSize: "1rem", fontWeight: 800, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", lineHeight: 1.15 }}>{deliveryLabel}</span>
          </span>
          <span style={{ flexShrink: 0, display: "flex", alignItems: "center", gap: 2, fontSize: "0.8rem", fontWeight: 700, color: `color-mix(in srgb, ${accent} 60%, #ffffff)` }}>
            {deliverySelected ? "Cambiar" : "Elegir"}<ChevronRight size={16} />
          </span>
        </button>
      </div>

      {/* ── Anuncio (Tienda online › Anuncios): en Impact va como tarjeta, no como cinta arriba ── */}
      {tenant.anuncios?.length ? (
        <div className="imp-menu-grid" style={{ position: "relative", zIndex: 1, padding: "14px 14px 0" }}>
          <AvisoImpact anuncios={tenant.anuncios} tenantId={tenant.id} accent={accent} />
        </div>
      ) : null}

      {/* ── Aviso de cierre (programado / horario) ── */}
      {!isOpen && (
        <div className="imp-menu-grid" style={{ position: "relative", zIndex: 1, padding: "12px 14px 0" }}>
          <div style={{ borderRadius: 14, padding: "11px 14px", background: "rgba(0,0,0,0.35)", border: "1px solid rgba(255,255,255,0.14)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", gap: 6, fontSize: "0.86rem", fontWeight: 700 }}>
            <Lock size={14} style={{ flexShrink: 0 }} /> <span>{tenant.openStatus.closedByClosure && tenant.openStatus.closure ? `Cerrado · ${tenant.openStatus.closure.reason}` : "Estamos cerrados ahora"}</span>
          </div>
        </div>
      )}
      {isOpen && tenant.openStatus.closure && (tenant.openStatus.closure.affectsDelivery !== tenant.openStatus.closure.affectsPickup) && (
        <div className="imp-menu-grid" style={{ position: "relative", zIndex: 1, padding: "12px 14px 0" }}>
          <div style={{ borderRadius: 14, padding: "10px 14px", background: "color-mix(in srgb, #f59e0b 22%, rgba(0,0,0,0.35))", border: "1px solid rgba(245,158,11,0.5)", color: "#fff", textAlign: "center", fontSize: "0.82rem", fontWeight: 700 }}>
            {tenant.openStatus.closure.affectsDelivery ? "Delivery no disponible" : "Retiro no disponible"} · {tenant.openStatus.closure.reason}
          </div>
        </div>
      )}

      {/* ── Banner de destacados ── */}
      {heroProducts.length > 0 && (
        <div className="imp-menu-grid" style={{ position: "relative", zIndex: 1, padding: "14px 14px 0" }}>
          <ImpactHero heroProducts={heroProducts} accent={accent} onSelect={openProduct} onAdd={directAdd} />
        </div>
      )}

      {/* ── Lo del cliente (dueño, dic 2026): saludo + «Repetir pedido» y «Pidieron lo mismo que tú», en vidrio, ARRIBA de
          las categorías y del menú. «Tu año» se quitó de la tienda. ── */}
      {!q && (
        <div className="imp-menu-grid flex flex-col gap-7 empty:hidden" style={{ position: "relative", zIndex: 1, padding: "22px 14px 6px", ["--qc-gut" as string]: "14px" } as React.CSSProperties}>
          <BienvenidaCliente restaurantId={tenant.id} products={products} color={accent} tema="oscuro" className="md:max-w-[720px]" onAgregado={openCart} />
          <ParaTiCliente restaurantId={tenant.id} products={products} color={accent} tema="oscuro" onAbrir={openProduct} onAgregar={(p) => directAdd(p)} />
        </div>
      )}

      {/* ── Categorías (tiles) ── */}
      {grouped.length >= 3 && (
        <CategoriesSection grouped={grouped} accent={accent} activeId={activeCat} onTap={scrollToCategory} />
      )}

      {/* ── Título MENÚ + búsqueda ── */}
      <div className="imp-menu-grid" style={{ position: "relative", zIndex: 1, padding: "22px 14px 12px", display: "flex", alignItems: "center", gap: 8 }}>
        <h2 style={{ fontFamily: DISPLAY, fontSize: 24, letterSpacing: "0.8px", margin: 0, lineHeight: 0.9, color: "rgba(255,255,255,0.55)", flex: searchOpen ? "0 0 0" : 1, overflow: "hidden", opacity: searchOpen ? 0 : 1, transition: "flex .22s ease, opacity .15s ease", whiteSpace: "nowrap" }}>MENÚ</h2>
        <div style={{ flex: searchOpen ? 1 : "0 0 0", overflow: "hidden", opacity: searchOpen ? 1 : 0, transition: "flex .22s ease, opacity .18s ease", display: "flex", alignItems: "center", minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, height: 38, background: "rgba(255,255,255,0.1)", borderRadius: 999, padding: "0 12px", border: "1px solid rgba(255,255,255,0.18)", width: "100%" }}>
            <Search size={14} color="rgba(255,255,255,0.5)" style={{ flexShrink: 0 }} />
            <input id="imp-search" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar..." style={{ flex: 1, border: "none", outline: "none", fontSize: "16px", color: "#fff", background: "transparent", minWidth: 0 }} />
          </div>
        </div>
        <button onClick={() => { if (searchOpen) { setSearchOpen(false); setSearch(""); } else { setSearchOpen(true); setTimeout(() => document.getElementById("imp-search")?.focus(), 250); } }} style={{ ...glassBtn, width: 38, height: 38 }}>
          {searchOpen ? <X size={16} color="#fff" /> : <Search size={16} color="#fff" />}
        </button>
      </div>

      {/* ── Chips de categorías (como la carta Impact): aquí en la página y, al bajar, una copia dentro del
          mismo header de vidrio → todo conectado, sin franja divisoria. ── */}
      {!searchOpen && grouped.length > 0 && (
        <div ref={anclaRef} style={{ position: "relative", zIndex: 1, opacity: fija ? 0 : 1, pointerEvents: fija ? "none" : "auto", transition: "opacity 0.2s ease" }}>
          {filaChips(chipsRef, false)}
        </div>
      )}

      {/* ── Platos (cards glass) ── */}
      <div className="imp-menu-grid" style={{ position: "relative", zIndex: 1, padding: `4px 14px ${mounted && itemCount > 0 ? 120 : 48}px` }}>
        {grouped.length === 0 ? (
          <div style={{ padding: "64px 20px", textAlign: "center", color: "#888" }}>
            <div style={{ marginBottom: 10, display: "flex", justifyContent: "center" }}><Search size={34} strokeWidth={1.5} style={{ opacity: 0.4 }} /></div>
            <p style={{ fontSize: "0.95rem" }}>No encontramos productos{q ? ` para “${search}”` : ""}</p>
          </div>
        ) : <>
          {grouped.map((g) => (
          <div key={g.cat.id} id={`impact-cat-${g.cat.id}`} style={{ marginBottom: 18, scrollMarginTop: headerH + 60 }}>
            <h3 style={{ fontFamily: DISPLAY, fontSize: 22, color: "rgba(255,255,255,0.6)", margin: "30px 0 14px", letterSpacing: "0.6px", lineHeight: 0.9 }}>{g.cat.name}</h3>
            <div className="imp-plato-grid">
              {g.items.map((p) => (
                <ImpactCard key={p.id} product={p} accent={accent} onClick={() => openProduct(p)} onAdd={(e) => { e.stopPropagation(); directAdd(p); }} fav={tenant.favoritesEnabled ? favIds.has(p.id) : undefined} onFav={() => tocarFav(p.id)} />
              ))}
            </div>
          </div>
        ))}
        </>}
      </div>

      {/* ── Barra de carrito glass ── */}
      {mounted && itemCount > 0 && (
        <div style={{ position: "fixed", bottom: 0, left: 0, right: 0, zIndex: 45, padding: "12px 16px", paddingBottom: "max(16px, env(safe-area-inset-bottom, 16px))", background: "transparent", pointerEvents: "none", display: "flex", justifyContent: "center" }}>
          {/* Botón flotante liquid glass (sin recuadro de fondo) */}
          <button onClick={openCart} style={{
            pointerEvents: "auto", width: "auto", maxWidth: "96%", padding: "15px 34px", borderRadius: 999,
            display: "flex", justifyContent: "center", gap: 38, alignItems: "center", cursor: "pointer", color: "#fff", fontFamily: FB,
            background: `color-mix(in srgb, ${accent} 26%, rgba(255,255,255,0.10))`,
            backdropFilter: "blur(18px) saturate(185%) brightness(1.06)", WebkitBackdropFilter: "blur(18px) saturate(185%) brightness(1.06)",
            border: `1px solid color-mix(in srgb, ${accent} 30%, rgba(255,255,255,0.22))`,
            boxShadow: `inset 0 1px 0 rgba(255,255,255,0.32), 0 10px 28px color-mix(in srgb, ${accent} 30%, rgba(0,0,0,0.4))`,
            transform: "translateZ(0)",
          }}>
            <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span style={{ fontWeight: 800, fontSize: "1.05rem", textShadow: "0 1px 6px rgba(0,0,0,0.35)" }}>{itemCount}&nbsp;&nbsp;Ver carrito</span>
            </span>
            <span style={{ fontWeight: 800, fontSize: "1.05rem", textShadow: "0 1px 6px rgba(0,0,0,0.35)" }}>{clp(subtotal)}</span>
          </button>
        </div>
      )}

      {/* ── Flujos reutilizados (oscuros por ImpactSkin) ── */}
      {selectedProduct && <ProductModal key={selectedProduct.id} product={selectedProduct} primaryColor={accent} crossSell={{ products, restaurantId: tenant.id, onOpen: openProduct, catNombre: (id) => catById.get(id) ?? "" }} scrollJunto itemNotes={tenant.itemNotesEnabled === true} onClose={() => {
        setSelectedProduct(null);
        // Restaurar URL base al cerrar
        try {
          window.history.replaceState(null, "", storeBase || "/");
        } catch { /* noop */ }
      }} />}
      <CartDrawer open={cartDrawerOpen} onClose={() => setCartDrawerOpen(false)} tenant={tenant} primaryColor={accent} onOpenDeliveryModal={() => { setCartDrawerOpen(false); setDeliveryModalOpen(true); }} mobileOnly={false} basePath={storeBase} products={products} categories={categories} onOpenProduct={(p) => { setCartDrawerOpen(false); setTimeout(() => setSelectedProduct(p), 150); }} />
      {deliveryModalOpen && <DeliveryModal tenant={tenant} primaryColor={accent} onClose={() => setDeliveryModalOpen(false)} siblings={siblings} />}
      {menuOpen && <CustomerMenu tenant={tenant} primaryColor={accent} onClose={() => { setMenuOpen(false); cargarFavs(); }} side="left" products={products} initialView={menuView} initialLoginExpanded={menuLogin} soloCuenta />}
      {localOpen && <MenuLocal tenant={tenant} primaryColor={accent} oscuro onClose={() => setLocalOpen(false)} secciones={[{ key: "carta", label: "Carta", icon: <UtensilsCrossed size={20} />, activo: true, onClick: () => window.scrollTo({ top: 0, behavior: "smooth" }) }]} />}
    </div>
  );
}

const glassBtn: React.CSSProperties = {
  width: 40, height: 40, borderRadius: "50%",
  border: "1px solid rgba(255,255,255,0.16)",
  background: "rgba(255,255,255,0.12)",
  boxShadow: "inset 0 1px 0 rgba(255,255,255,0.30), 0 2px 8px rgba(0,0,0,0.28)",
  display: "grid", placeItems: "center", cursor: "pointer", flexShrink: 0,
};

// ── Banner de destacados (carrusel) ──
function ImpactHero({ heroProducts, accent, onSelect, onAdd }: {
  heroProducts: StoreProduct[]; accent: string; onSelect: (p: StoreProduct) => void; onAdd: (p: StoreProduct) => void;
}) {
  const [current, setCurrent] = useState(0);
  const [visible, setVisible] = useState(true);
  const sectionRef = useRef<HTMLElement>(null);
  const timer = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const touchX = useRef(0);
  const wasSwipe = useRef(false);
  const reset = useCallback(() => {
    if (timer.current) clearInterval(timer.current);
    timer.current = setInterval(() => setCurrent((c) => (c + 1) % heroProducts.length), 5000);
  }, [heroProducts.length]);

  // Solo auto-avanzar cuando el banner está a la vista (y la pestaña visible).
  // Al bajar al menú el carrusel se detiene → sin repintados = sin parpadeo.
  useEffect(() => {
    const el = sectionRef.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.25 });
    io.observe(el);
    const onVis = () => { const r = el.getBoundingClientRect(); setVisible(!document.hidden && r.bottom > 0 && r.top < window.innerHeight); };
    document.addEventListener("visibilitychange", onVis);
    return () => { io.disconnect(); document.removeEventListener("visibilitychange", onVis); };
  }, []);
  useEffect(() => {
    if (heroProducts.length <= 1 || !visible || document.hidden) return;
    reset();
    return () => { if (timer.current) clearInterval(timer.current); };
  }, [heroProducts.length, reset, visible]);

  const d = heroProducts[current];
  if (!d) return null;
  const discountPct = d.original_price && d.original_price > d.price ? Math.round(((d.original_price - d.price) / d.original_price) * 100) : 0;
  const hasOpts = (d.option_groups?.length ?? 0) > 0;

  return (
    <section
      ref={sectionRef}
      style={{ minHeight: "54vh", position: "relative", display: "flex", alignItems: "flex-end", padding: "72px 18px 16px", borderRadius: 26, overflow: "hidden", boxShadow: "0 8px 32px rgba(0,0,0,0.3)", cursor: "pointer" }}
      onClick={() => { if (!wasSwipe.current) onSelect(d); wasSwipe.current = false; }}
      onTouchStart={(e) => { touchX.current = e.touches[0].clientX; wasSwipe.current = false; }}
      onTouchEnd={(e) => { const diff = e.changedTouches[0].clientX - touchX.current; if (Math.abs(diff) > 50) { wasSwipe.current = true; setCurrent((c) => diff < 0 ? (c + 1) % heroProducts.length : (c - 1 + heroProducts.length) % heroProducts.length); reset(); } }}
    >
      {heroProducts.map((p, i) => (
        <div key={p.id} style={{ position: "absolute", inset: 0, zIndex: 1, opacity: i === current ? 1 : 0, transition: "opacity .8s ease" }}>
          {p.image_url
            ? <img src={p.image_url} alt={p.name} loading={i === 0 ? "eager" : "lazy"} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />
            : <div style={{ position: "absolute", inset: 0, background: `linear-gradient(135deg, color-mix(in srgb, ${accent} 18%, #1a1a2e), color-mix(in srgb, ${accent} 6%, #0f3460))` }} />}
        </div>
      ))}
      <div style={{ position: "absolute", inset: 0, zIndex: 2, background: "linear-gradient(to bottom, rgba(0,0,0,0.1), rgba(0,0,0,0.25) 36%, rgba(0,0,0,0.72) 78%, #030303 100%)" }} />
      <div style={{ position: "absolute", left: 0, right: 0, bottom: -1, height: "50%", zIndex: 3, background: "linear-gradient(to top, #030303 0%, #030303 8%, rgba(3,3,3,0.85) 38%, rgba(3,3,3,0.4) 72%, transparent 100%)" }} />
      <div style={{ width: "100%", padding: "0 0 8px", position: "relative", zIndex: 4 }}>
        {/* fontSize responsivo (clamp+vw) y resplandor en em → el glow escala con el
            titulo y su proporcion respecto a la pantalla es constante en cualquier
            tamaño (antes: 52px y 20px fijos se veian mas fuertes en pantallas chicas). */}
        <h1 style={{ margin: 0, fontFamily: DISPLAY, fontSize: "clamp(2.9rem, 12.5vw, 3.35rem)", lineHeight: 0.82, letterSpacing: "0.5px", textShadow: "0 0.1em 0.55em rgba(0,0,0,0.9)", color: "#fff" }}>
          {d.name.split(" ").map((w, i, arr) => i === arr.length - 1
            ? <span key={i} style={{ display: "inline-block", color: accent, fontWeight: 900, textShadow: `0 0 0.32em color-mix(in srgb, ${accent} 46%, transparent)` }}>{w}</span>
            : <span key={i}>{w} </span>)}
        </h1>
        {d.description && <p style={{ maxWidth: 320, margin: "14px 0 16px", color: "#b0a89e", fontSize: 15, lineHeight: 1.5, textShadow: "0 1px 8px rgba(0,0,0,0.6)", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{d.description}</p>}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            {discountPct > 0 && <span style={{ fontSize: 13, fontWeight: 800, color: "#fff", background: accent, padding: "4px 11px", borderRadius: 50 }}>-{discountPct}%</span>}
            <span style={{ fontSize: 22, fontWeight: 800, color: accent, letterSpacing: "-0.8px" }}>{clp(d.price)}</span>
            {discountPct > 0 && <span style={{ fontSize: 14, color: "rgba(255,255,255,0.4)", textDecoration: "line-through" }}>{clp(d.original_price!)}</span>}
          </div>
          <button onClick={(e) => { e.stopPropagation(); if (hasOpts) onSelect(d); else onAdd(d); }} style={{
            width: 46, height: 46, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", flexShrink: 0,
            background: "transparent", border: "none", padding: 0,
          }}>
            <Plus size={30} color="#fff" strokeWidth={2} style={{ filter: "drop-shadow(0 1px 3px rgba(0,0,0,0.8))" }} />
          </button>
        </div>
        {heroProducts.length > 1 && (
          <div style={{ display: "flex", gap: 7, marginTop: 17 }}>
            {heroProducts.map((_, i) => (
              <button key={i} onClick={(e) => { e.stopPropagation(); setCurrent(i); reset(); }} style={{ width: i === current ? 22 : 7, height: 7, borderRadius: 50, background: i === current ? accent : "rgba(255,255,255,0.38)", border: "none", cursor: "pointer", transition: "all .3s ease", padding: 0 }} />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

// ── Tiles de categorías ──
function CategoriesSection({ grouped, accent, activeId, onTap }: {
  grouped: { cat: StoreCategory; items: StoreProduct[] }[]; accent: string; activeId: string; onTap: (id: string) => void;
}) {
  return (
    <section className="imp-menu-grid" style={{ padding: "24px 14px 0", position: "relative", zIndex: 1 }}>
      <h2 style={{ fontFamily: DISPLAY, fontSize: 22, letterSpacing: "0.8px", margin: "0 0 12px", lineHeight: 0.9, color: "rgba(255,255,255,0.55)" }}>CATEGORÍAS</h2>
      <div className="imp-scroll" style={{ display: "flex", gap: 10, overflowX: "auto", padding: "4px 0 16px", scrollbarWidth: "none" }}>
        {grouped.map(({ cat, items }) => {
          const photo = items.find((p) => p.image_url)?.image_url ?? null;
          return (
            <button key={cat.id} onClick={() => onTap(cat.id)} style={{ width: 128, minWidth: 128, height: 148, borderRadius: 28, position: "relative", overflow: "hidden", padding: 13, display: "flex", flexDirection: "column", justifyContent: "flex-end", cursor: "pointer", flexShrink: 0, background: "var(--carta-surface)", border: "1px solid rgba(255,255,255,0.14)", boxShadow: "0 4px 16px rgba(0,0,0,0.10)" }}>
              {photo
                ? <img src={photo} alt={cat.name} loading="lazy" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />
                : <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", background: `linear-gradient(145deg, color-mix(in srgb, ${accent} 15%, var(--carta-surface)), color-mix(in srgb, ${accent} 5%, var(--carta-surface)))` }}><UtensilsCrossed size={30} strokeWidth={1.5} style={{ opacity: 0.35 }} /></div>}
              <div style={{ position: "absolute", inset: 0, background: photo ? "linear-gradient(to bottom, transparent 20%, rgba(0,0,0,0.72))" : "linear-gradient(to bottom, transparent 30%, rgba(0,0,0,0.52))" }} />
              <b style={{ position: "relative", zIndex: 1, fontSize: 14, lineHeight: 1.15, textShadow: "0 2px 14px #000", color: "#fff", textAlign: "left", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", display: "block", width: "100%" }}>{cat.name}</b>
            </button>
          );
        })}
      </div>
    </section>
  );
}

// ── Card glass (foto izquierda, texto derecha) ──
function ImpactCard({ product, accent, onClick, onAdd, fav, onFav }: {
  product: StoreProduct; accent: string; onClick: () => void; onAdd: (e: React.MouseEvent) => void;
  /** undefined = la tienda no usa favoritos (no se muestra el corazón) */
  fav?: boolean; onFav?: () => void;
}) {
  const soldOut = product.is_sold_out;
  const discountPct = product.original_price && product.original_price > product.price ? Math.round(((product.original_price - product.price) / product.original_price) * 100) : 0;
  const hasOpts = (product.option_groups?.length ?? 0) > 0;
  return (
    <button onClick={soldOut ? undefined : onClick} style={{
      width: "100%", display: "grid", gridTemplateColumns: "152px 1fr", gap: 14, padding: 8, borderRadius: 26, minHeight: 164, alignItems: "center",
      background: "linear-gradient(135deg, color-mix(in srgb, var(--carta-text) 7.5%, transparent), color-mix(in srgb, var(--carta-text) 2.5%, transparent))",
      border: "1px solid color-mix(in srgb, var(--carta-text) 10%, transparent)",
      position: "relative", overflow: "hidden", textAlign: "left", cursor: soldOut ? "not-allowed" : "pointer", opacity: soldOut ? 0.55 : 1, fontFamily: "inherit",
    }}>
      {/* Foto SIEMPRE cuadrada (se recorta con object-cover, sin importar la imagen). */}
      <div style={{ position: "relative", width: "100%", aspectRatio: "1 / 1", borderRadius: 20, overflow: "hidden", flexShrink: 0, alignSelf: "center", background: product.image_url ? "#222" : `linear-gradient(145deg, color-mix(in srgb, ${accent} 15%, var(--carta-surface)), color-mix(in srgb, ${accent} 5%, var(--carta-surface)))` }}>
        {product.image_url
          ? <img src={product.image_url} alt={product.name} loading="lazy" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />
          : <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center" }}><UtensilsCrossed size={34} strokeWidth={1.5} style={{ opacity: 0.35 }} /></div>}
        {soldOut && (
          <div style={{ position: "absolute", inset: 0, background: "rgba(255,255,255,0.5)", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <span style={{ fontFamily: "inherit", fontSize: 11, fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.05em", color: "#fff", background: "rgba(17,17,17,0.82)", borderRadius: 999, padding: "3px 10px" }}>Agotado</span>
          </div>
        )}
        {!soldOut && product.daily_badge && (
          <div style={{ position: "absolute", top: 0, left: 0, overflow: "hidden", width: 84, height: 84 }}>
            <div style={{ position: "absolute", top: 19, left: -18, width: 100, textAlign: "center", background: "linear-gradient(90deg,#f97316,#ef4444)", color: "#fff", fontSize: 10, fontWeight: 900, letterSpacing: "0.05em", textTransform: "uppercase", padding: "4px 0", transform: "rotate(-45deg)", boxShadow: "0 2px 8px rgba(0,0,0,.25)" }}>
              Solo hoy
            </div>
          </div>
        )}
        {!soldOut && !product.daily_badge && product.new_badge && (
          <div style={{ position: "absolute", top: 0, left: 0, overflow: "hidden", width: 84, height: 84 }}>
            <div style={{ position: "absolute", top: 19, left: -18, width: 100, textAlign: "center", background: "linear-gradient(90deg,#f59e0b,#d97706)", color: "#fff", fontSize: 10, fontWeight: 900, letterSpacing: "0.05em", textTransform: "uppercase", padding: "4px 0", transform: "rotate(-45deg)", boxShadow: "0 2px 8px rgba(0,0,0,.25)" }}>
              Nuevo
            </div>
          </div>
        )}
      </div>
      <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", minWidth: 0, paddingRight: 38 }}>
        <h4 style={{ margin: "0 0 4px", fontSize: 18, fontWeight: 700, color: "var(--carta-text)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", display: "flex", alignItems: "center", gap: 6 }}>
          {product.name}
          {product.diet === "VEGAN" && <span title="Vegano" style={{ fontSize: 15, flexShrink: 0 }}>🍃</span>}
          {product.diet === "VEGETARIAN" && <span title="Vegetariano" style={{ fontSize: 15, flexShrink: 0 }}>🌱</span>}
        </h4>
        {product.description && <p style={{ margin: "0 0 8px", color: "var(--carta-text2)", fontSize: 13, lineHeight: 1.42, overflow: "hidden", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" }}>{product.description}</p>}
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          {soldOut ? <span style={{ fontSize: 12, fontWeight: 800, textTransform: "uppercase", color: "#888" }}>Agotado</span> : (<>
            {discountPct > 0 && <span style={{ fontSize: 12, fontWeight: 800, color: "#fff", background: accent, padding: "3px 10px", borderRadius: 50 }}>-{discountPct}%</span>}
            <b style={{ color: accent, fontSize: 16 }}>{clp(product.price)}</b>
            {discountPct > 0 && <span style={{ fontSize: "0.78rem", color: "var(--carta-text3)", textDecoration: "line-through" }}>{clp(product.original_price!)}</span>}
          </>)}
        </div>
      </div>
      {fav !== undefined && (
        <span role="button" aria-label={fav ? "Quitar de favoritos" : "Agregar a favoritos"} onClick={(e) => { e.stopPropagation(); onFav?.(); }} style={{
          position: "absolute", top: 6, right: 8, width: 34, height: 34, display: "flex", alignItems: "center", justifyContent: "center",
        }}>
          <Heart size={18} strokeWidth={2} color={fav ? accent : "rgba(255,255,255,0.55)"} fill={fav ? accent : "none"} />
        </span>
      )}
      {!soldOut && (
        <span role="button" onClick={hasOpts ? undefined : onAdd} style={{
          position: "absolute", bottom: 6, right: 8, width: 34, height: 34,
          display: "flex", alignItems: "center", justifyContent: "center", pointerEvents: hasOpts ? "none" : "auto",
        }}>
          <Plus size={24} color="#fff" strokeWidth={2} style={{ filter: "drop-shadow(0 1px 3px rgba(0,0,0,0.8))" }} />
        </span>
      )}
    </button>
  );
}
