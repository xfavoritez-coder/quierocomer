"use client";
import { useState, useEffect, useRef } from "react";
import { SALDO_DELIVERY_VISIBLE } from "@/lib/saldoDelivery";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { Home, UtensilsCrossed, Tag, ChevronDown, ChevronRight, X, LogOut, BarChart3, Bell, ContactRound, UsersRound, Store, UserCog, Megaphone, Settings, Sun, Moon, Printer, Calculator, HelpCircle, ShoppingCart, Gift, Menu as MenuIcon, CreditCard, Scan, Star, QrCode, ClipboardList, Users, TrendingUp, Landmark, Rocket, ShoppingBag, ConciergeBell, Warehouse, Truck, ClipboardCheck, ListChecks, Bike, Navigation, Receipt, MonitorPlay, Wallet, Activity, Smartphone, Layers, LayoutGrid } from "lucide-react";
import { canAccess } from "@/lib/plans";
import { usePanelLang } from "@/lib/i18n/panel";

const F = "var(--font-display)";
const FB = "var(--font-body)";
const GOLD = "#F4A623";

interface Restaurant { id: string; name: string; slug: string; logoUrl?: string | null; plan?: string; hasToteat?: boolean; profileType?: string; }

interface Props {
  name: string;
  restaurants: Restaurant[];
  selectedRestaurantId: string | null;
  setSelectedRestaurant: (id: string) => void;
  logout: () => void;
  basePath?: string;
  activePlan?: string;
  isDemo?: boolean;
  hasLoyalty?: boolean;
  seenFeatures?: string[];
  markFeatureSeen?: (feature: string) => void;
  role?: string; // "OWNER" | "ADMIN" | "VIEWER" | "SUPERADMIN"
  children: React.ReactNode;
}

function LiveIcon({ size = 18 }: { size?: number }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: size, height: size, position: "relative" }}>
      <span style={{ width: size * 0.45, height: size * 0.45, borderRadius: "50%", background: "#16a34a", boxShadow: "0 0 6px rgba(22,163,74,0.6)", animation: "navLivePulse 2s infinite" }} />
      <style>{`@keyframes navLivePulse { 0%,100%{opacity:1;transform:scale(1)}50%{opacity:.55;transform:scale(1.25)} }`}</style>
    </span>
  );
}

const LIVE_HIDDEN = ["horusvegan"];
const CONTROL_HIDDEN = ["horusvegan"];
const FINANCIAL_ALLOWED = ["horusvegan"];
const ORDERING_EXCEPTIONS = ["el-menu-de-la-esquina"];

export type NavItem = { icon: any; labelKey: string; href: string; badge?: string };
export type NavSection = { key: string; label: string; icon: any; badge?: string; items: NavItem[] };

export function buildNav(base: string, opts: { hasToteat?: boolean; plan?: string | null; hasControl?: boolean; hasFinancial?: boolean; slug?: string; hasLoyalty?: boolean; profileType?: string; hasEcommerce?: boolean; hasBodega?: boolean; hasCentroPedidos?: boolean; hasPos?: boolean; hasApp?: boolean; orderingHidden?: boolean; isSuperAdmin?: boolean; finanzas?: boolean } = {}) {
  const showLive = opts.hasToteat && opts.plan === "PREMIUM" && !LIVE_HIDDEN.includes(opts.slug ?? "");
  const isStore = opts.profileType === "STORE";

  const SECTIONS: NavSection[] = [
    {
      key: "dashboard",
      label: "Dashboard",
      icon: Home,
      items: [
        { icon: Home, labelKey: "nav_home", href: base },
      ],
    },
    ...(!isStore ? [{
      key: "mi-carta",
      label: "Productos",
      icon: UtensilsCrossed,
      items: [
        { icon: UtensilsCrossed, labelKey: "nav_menu", href: `${base}/menus` },
      ],
    }] : []),
    ...(!isStore ? [{
      key: "carta",
      label: "Carta QR",
      icon: QrCode,
      items: [
        { icon: BarChart3, labelKey: "nav_analytics", href: `${base}/analytics` },
        { icon: ContactRound, labelKey: "nav_clients", href: `${base}/clientes` },
        // Multi-Menú (un QR, múltiples cartas): antes era un tab dentro de Mi Carta, ahora vive aquí.
        ...(canAccess(opts.plan, "multi_menu") ? [{ icon: Layers, labelKey: "nav_multimenu", href: `${base}/menus?tab=multimenu` }] : []),
        // "Ofertas" se movió a un tab dentro de MI CARTA (/panel/menus?tab=ofertas); la ruta /promociones sigue viva.
        { icon: Megaphone, labelKey: "nav_announcements", href: `${base}/anuncios` },
        ...(opts.hasControl && !CONTROL_HIDDEN.includes(opts.slug ?? "") ? [{ icon: Calculator, labelKey: "nav_control", href: `${base}/control` }] : []),
        { icon: Printer, labelKey: "nav_export", href: `${base}/exportar` },
        { icon: Bell, labelKey: "nav_waiter", href: `${base}/garzon` },
        { icon: ListChecks, labelKey: "nav_queue", href: `${base}/gestion-fila` },
        { icon: Star, labelKey: "nav_reviews", href: `${base}/valoraciones` },
        { icon: QrCode, labelKey: "nav_generate_qr", href: `${base}/qr` },
        { icon: Settings, labelKey: "nav_settings", href: `${base}/ajustes` },
      ],
    }] : []),
    ...(!isStore && !opts.orderingHidden ? [{
      key: "ordering",
      label: "Pedidos Wsp",
      icon: ShoppingCart,
      items: [
        { icon: ClipboardList, labelKey: "nav_orders", href: `${base}/pedir-online/pedidos` },
        { icon: Users, labelKey: "nav_clients_orders", href: `${base}/pedir-online/clientes` },
        { icon: Star, labelKey: "nav_ordering_reviews", href: `${base}/pedir-online/valoraciones` },
        { icon: ShoppingCart, labelKey: "nav_ordering", href: `${base}/pedir-online` },
        ...(showLive ? [{ icon: LiveIcon, labelKey: "nav_live", href: `${base}/live` }] : []),
      ],
    }] : []),
    ...(opts.hasEcommerce ? [{
      key: "ecommerce",
      label: "Tienda Online",
      icon: Rocket,
      items: [
        { icon: ClipboardList, labelKey: "nav_ecommerce_orders", href: `${base}/ecommerce/pedidos` },
        { icon: Tag, labelKey: "nav_ecommerce_coupons", href: `${base}/ecommerce/cupones` },
        { icon: Star, labelKey: "nav_ecommerce_surveys", href: `${base}/ecommerce/encuestas` },
        { icon: ContactRound, labelKey: "nav_ecommerce_customers", href: `${base}/ecommerce/clientes` },
        { icon: BarChart3, labelKey: "nav_ecommerce_reports", href: `${base}/ecommerce/reportes` },
        { icon: Layers, labelKey: "nav_ecommerce_pages", href: `${base}/ecommerce/paginas` },
        { icon: Settings, labelKey: "nav_ecommerce_settings", href: `${base}/ecommerce/configuracion` },
      ],
    }] : []),
    ...(opts.hasApp ? [{
      key: "app",
      label: "APP",
      icon: Smartphone,
      items: [
        { icon: Activity, labelKey: "nav_app_summary", href: `${base}/app` },
        { icon: Bell, labelKey: "nav_ecommerce_notifications", href: `${base}/app/notificaciones` },
        { icon: LayoutGrid, labelKey: "nav_app_widget", href: `${base}/app/widget` },
      ],
    }] : []),
    ...(opts.hasPos ? [{
      key: "pos",
      label: "Punto de venta",
      icon: Receipt,
      items: [
        { icon: Receipt, labelKey: "nav_pos_open", href: "/pos" },
      ],
    }] : []),
    {
      key: "loyalty",
      label: "Loyalty",
      icon: Gift,
      badge: "Nuevo",
      items: [
        ...(!isStore ? [{ icon: HelpCircle, labelKey: "nav_loyalty_how", href: `${base}/loyalty` }] : []),
        { icon: CreditCard, labelKey: "nav_loyalty_card", href: `${base}/loyalty/tarjeta` },
        { icon: UsersRound, labelKey: "nav_loyalty_members", href: `${base}/loyalty/miembros` },
        { icon: Bell, labelKey: "nav_loyalty_notif", href: `${base}/loyalty/notificaciones` },
        { icon: Scan, labelKey: "nav_loyalty_scan", href: `${base}/loyalty/escanear` },
      ],
    },
    ...(opts.hasBodega ? [{
      key: "bodega",
      label: "Bodega",
      icon: Warehouse,
      items: [
        { icon: Warehouse, labelKey: "nav_bodega_home", href: `${base}/bodega` },
        { icon: ShoppingCart, labelKey: "nav_bodega_compras", href: `${base}/bodega/compras` },
        { icon: Truck, labelKey: "nav_bodega_proveedores", href: `${base}/bodega/proveedores` },
        { icon: ClipboardList, labelKey: "nav_bodega_porcomprar", href: `${base}/bodega/por-comprar` },
        { icon: ClipboardCheck, labelKey: "nav_bodega_conteo", href: `${base}/bodega/conteo` },
        { icon: Settings, labelKey: "nav_bodega_config", href: `${base}/bodega/configuracion` },
      ],
    }] : []),
    ...(opts.hasCentroPedidos ? [{
      key: "motoristas",
      label: "Motoristas",
      icon: Bike,
      items: [
        { icon: Navigation, labelKey: "nav_centro_tracking", href: `${base}/repartidores/seguimiento` },
        { icon: Bike, labelKey: "nav_centro_drivers", href: `${base}/repartidores` },
        { icon: BarChart3, labelKey: "nav_centro_driver_reports", href: `${base}/repartidores/reportes-motoristas` },
        // Saldo para delivery: escondida por ahora (ver src/lib/saldoDelivery.ts).
        ...(SALDO_DELIVERY_VISIBLE ? [{ icon: Wallet, labelKey: "nav_centro_wallet", href: `${base}/repartidores/saldo` }] : []),
      ],
    }] : []),
    // `finanzas` (Restaurant.financialEnabled) solo lo pasa el menú nuevo; el menú actual sigue con la lista FINANCIAL_ALLOWED.
    ...(FINANCIAL_ALLOWED.includes(opts.slug ?? "") || opts.finanzas ? [{
      key: "administracion",
      label: "Administración",
      icon: TrendingUp,
      items: [
        { icon: TrendingUp, labelKey: "nav_flujo_financiero", href: `${base}/administracion/flujo` },
        { icon: Landmark, labelKey: "nav_conciliacion", href: `${base}/administracion/conciliacion` },
        { icon: Settings, labelKey: "nav_configuracion_financiera", href: `${base}/administracion/configuracion` },
      ],
    }] : []),
    ...(opts.isSuperAdmin ? [{
      key: "super-ecommerce",
      label: "Ecommerce",
      icon: TrendingUp,
      items: [
        { icon: BarChart3, labelKey: "nav_analytics", href: `${base}/ecommerce/dashboard` },
        { icon: ClipboardList, labelKey: "nav_ecommerce_orders", href: `${base}/ecommerce/pedidos` },
        { icon: UsersRound, labelKey: "nav_users", href: `${base}/ecommerce/usuarios` },
        { icon: Star, labelKey: "nav_ecommerce_surveys", href: `${base}/ecommerce/encuestas` },
        { icon: Activity, labelKey: "nav_ecommerce_events", href: `${base}/ecommerce/eventos` },
      ],
    }] : []),
    ...(opts.isSuperAdmin ? [{
      key: "super-carta-qr",
      label: "Carta QR",
      icon: QrCode,
      items: [
        { icon: BarChart3, labelKey: "nav_analytics", href: `${base}/carta-qr/dashboard` },
        { icon: UsersRound, labelKey: "nav_users", href: `${base}/carta-qr/usuarios` },
      ],
    }] : []),
    {
      key: "config",
      label: "Configuración",
      icon: Settings,
      items: [
        { icon: Settings, labelKey: "nav_config_general", href: `${base}/configuracion/general` },
        ...(!opts.isSuperAdmin ? [{ icon: UsersRound, labelKey: "nav_users", href: `${base}/usuarios` }] : []),
      ],
    },
    {
      key: "subscription",
      label: "Mi Suscripción",
      icon: Store,
      items: [
        { icon: Store, labelKey: "nav_restaurant", href: `${base}/suscripcion` },
      ],
    },
    {
      key: "support",
      label: "Soporte",
      icon: HelpCircle,
      items: [
        { icon: HelpCircle, labelKey: "nav_support", href: `${base}/ayuda` },
      ],
    },
  ];

  return { SECTIONS };
}

function getActiveSectionKeys(pathname: string, sections: NavSection[], base: string): Set<string> {
  const keys = new Set<string>();
  for (const section of sections) {
    if (section.items.some(item => item.href === base ? pathname === base : pathname.startsWith(item.href + "/") || pathname === item.href)) {
      keys.add(section.key);
    }
  }
  if (keys.size === 0) keys.add(sections[0]?.key ?? "dashboard");
  return keys;
}

// Selector de local a dos líneas (marca arriba, sucursal destacada). Reemplaza
// al <select> nativo para no cortar nombres largos de marca+sucursal.
function BranchSwitcher({ restaurants, selectedRestaurantId, setSelectedRestaurant }: { restaurants: any[]; selectedRestaurantId: string | null; setSelectedRestaurant: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [open]);
  const active = restaurants.find((r: any) => r.id === selectedRestaurantId) || restaurants[0];
  const ell = { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" as const };

  const BranchLogo = ({ r, size = 26 }: { r: any; size?: number }) => {
    const initials = r.name?.split(" ").map((w: string) => w[0]).join("").slice(0, 2).toUpperCase() || "?";
    return r.logoUrl
      ? <img src={r.logoUrl} alt="" style={{ width: size, height: size, borderRadius: "50%", objectFit: "cover", flexShrink: 0 }} />
      : <div style={{ width: size, height: size, borderRadius: "50%", background: "#1a5f3f", display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", fontSize: size * 0.38, fontWeight: 700, fontFamily: F, flexShrink: 0 }}>{initials}</div>;
  };

  // Agrupar restaurantes por marca (brandSlug). Sin brandSlug = marca independiente.
  const brands: { slug: string | null; name: string; logo: any; items: any[] }[] = [];
  const seen = new Set<string>();
  for (const r of restaurants) {
    const key = r.brandSlug || `__solo_${r.id}`;
    if (seen.has(key)) {
      brands.find(b => (b.slug || `__solo_${b.items[0]?.id}`) === key)?.items.push(r);
    } else {
      seen.add(key);
      brands.push({ slug: r.brandSlug, name: r.name, logo: r, items: [r] });
    }
  }
  const hasMultipleBrands = brands.length > 1;

  return (
    <div ref={ref} style={{ position: "relative", flex: 1, minWidth: 0 }}>
      <button
        onClick={() => setOpen(o => !o)}
        style={{ width: "100%", display: "flex", alignItems: "center", gap: 7, background: "var(--adm-card)", border: "1px solid var(--adm-card-border)", borderRadius: 8, padding: "5px 8px", cursor: "pointer", textAlign: "left" }}
      >
        <BranchLogo r={active} size={26} />
        <div style={{ flex: 1, minWidth: 0 }}>
          {active?.branchName && <p style={{ fontFamily: F, fontSize: "10.5px", fontWeight: 600, color: "var(--adm-text3)", margin: 0, lineHeight: 1.1, ...ell }}>{active.name}</p>}
          <p style={{ fontFamily: F, fontSize: "14px", fontWeight: 700, color: "var(--adm-text)", margin: 0, lineHeight: 1.2, ...ell }}>{active?.branchName || active?.name || "Local"}</p>
        </div>
        <ChevronDown size={15} style={{ flexShrink: 0, color: "var(--adm-text3)", transform: open ? "rotate(180deg)" : "none", transition: "transform 0.15s" }} />
      </button>
      {open && (
        <div style={{ position: "absolute", top: "calc(100% + 4px)", left: 0, right: 0, background: "var(--adm-card)", border: "1px solid var(--adm-card-border)", borderRadius: 8, boxShadow: "0 8px 24px rgba(0,0,0,0.18)", zIndex: 60, maxHeight: 400, overflowY: "auto", padding: 4 }}>
          {brands.map((brand, bi) => (
            <div key={brand.slug || brand.items[0]?.id}>
              {/* Separador entre marcas */}
              {hasMultipleBrands && bi > 0 && <div style={{ height: 1, background: "var(--adm-card-border)", margin: "4px 8px" }} />}
              {/* Label de marca si hay múltiples marcas */}
              {hasMultipleBrands && (
                <div style={{ padding: "6px 10px 2px", display: "flex", alignItems: "center", gap: 6 }}>
                  <BranchLogo r={brand.logo} size={16} />
                  <span style={{ fontFamily: F, fontSize: "10px", fontWeight: 700, color: "var(--adm-text3)", textTransform: "uppercase", letterSpacing: "0.5px" }}>{brand.name}</span>
                </div>
              )}
              {brand.items.map((r: any) => (
                <button
                  key={r.id}
                  onClick={() => { setSelectedRestaurant(r.id); setOpen(false); }}
                  style={{ width: "100%", display: "flex", alignItems: "center", gap: 8, textAlign: "left", padding: "7px 9px", paddingLeft: hasMultipleBrands && brand.items.length > 1 ? 16 : 9, borderRadius: 6, border: "none", cursor: "pointer", background: r.id === active?.id ? "var(--adm-hover)" : "transparent" }}
                >
                  {!hasMultipleBrands && <BranchLogo r={r} size={24} />}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    {!hasMultipleBrands && r.branchName && <span style={{ fontFamily: F, fontSize: "10.5px", fontWeight: 600, color: "var(--adm-text3)", lineHeight: 1.1, ...ell, display: "block" }}>{r.name}</span>}
                    <span style={{ fontFamily: F, fontSize: "13.5px", fontWeight: 700, color: "var(--adm-text)", lineHeight: 1.25, ...ell, display: "block" }}>{r.branchName || r.name}</span>
                  </div>
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function AdminLayoutOwner({ name, restaurants, selectedRestaurantId, setSelectedRestaurant, logout, basePath = "/admin", activePlan, isDemo, hasLoyalty, seenFeatures = [], markFeatureSeen, role, children }: Props) {
  const pathname = usePathname();
  const router = useRouter();
  const { t } = usePanelLang();
  const selected = restaurants.find((r: any) => r.id === selectedRestaurantId);
  // Etiqueta del local: si pertenece a una marca, agrega el nombre de sucursal.
  const restLabel = (r: any) => (r?.branchName ? `${r.name} · ${r.branchName}` : r?.name);
  const hasToteat = !!(selected as any)?.hasToteat;
  const plan = (selected as any)?.plan || activePlan;
  const hasControl = !!(selected as any)?.hasControl;
  const hasFinancial = !!(selected as any)?.hasFinancial;
  const profileType = (selected as any)?.profileType || "RESTAURANT";
  const hasEcommerce = !!(selected as any)?.ecommerceEnabled;
  const hasBodega = !!(selected as any)?.bodegaEnabled;
  const hasCentroPedidos = !!(selected as any)?.centroPedidosEnabled;
  const hasPos = !!(selected as any)?.posEnabled;
  const hasApp = !!(selected as any)?.appEnabled;
  const orderingHidden = !!(selected as any)?.orderingNavHidden;
  const nav = buildNav(basePath, { hasToteat, plan, hasControl, hasFinancial, slug: selected?.slug, hasLoyalty, profileType, hasEcommerce, hasBodega, hasCentroPedidos, hasPos, hasApp, orderingHidden, isSuperAdmin: role === "SUPERADMIN" });

  // Permisos de menú POR USUARIO: el dueño decide qué secciones ve cada miembro
  // (Admin o Visor por igual). `menuSections` viene de /api/panel/me ya resuelto
  // para el usuario+local actual (null/undefined = ve todas). El OWNER y el
  // superadmin siempre ven todo.
  const memberSections = (selected as any)?.menuSections as string[] | null | undefined;
  const restrictMenu = role !== "OWNER" && role !== "SUPERADMIN" && Array.isArray(memberSections);
  const SECTIONS = restrictMenu
    ? nav.SECTIONS.filter((s) => memberSections!.includes(s.key))
    : nav.SECTIONS;

  // Accordion state
  const [openSections, setOpenSections] = useState<Set<string>>(() => getActiveSectionKeys(pathname, SECTIONS, basePath));

  useEffect(() => {
    const active = getActiveSectionKeys(pathname, SECTIONS, basePath);
    setOpenSections(prev => {
      const next = new Set(prev);
      active.forEach(k => next.add(k));
      return next;
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  const sectionRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  const toggleSection = (key: string) => {
    setOpenSections(prev => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
        setTimeout(() => {
          sectionRefs.current.get(key)?.scrollIntoView({ behavior: "smooth", block: "start" });
        }, 50);
      }
      return next;
    });
  };

  // Mobile left drawer
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarVisible, setSidebarVisible] = useState(false);
  const openSidebar = () => { setSidebarOpen(true); requestAnimationFrame(() => setSidebarVisible(true)); };
  const closeSidebar = () => { setSidebarVisible(false); setTimeout(() => setSidebarOpen(false), 250); };

  // Auto-close on desktop
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 768px)");
    const handler = () => { setSidebarOpen(false); setSidebarVisible(false); };
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);

  // Mark section as seen when user navigates to it
  useEffect(() => {
    if (pathname.includes("/loyalty") && !seenFeatures.includes("loyalty")) {
      markFeatureSeen?.("loyalty");
    }
    if (pathname.includes("/valoraciones") && !seenFeatures.includes("valoraciones")) {
      markFeatureSeen?.("valoraciones");
    }
    if (pathname.includes("/administracion") && !seenFeatures.includes("administracion")) {
      markFeatureSeen?.("administracion");
    }
  }, [pathname, seenFeatures, markFeatureSeen]);

  // Theme
  const [theme, setTheme] = useState<"dark" | "light">("light");
  useEffect(() => {
    const saved = localStorage.getItem("qc_panel_theme");
    if (saved === "light" || saved === "dark") setTheme(saved);
  }, []);
  const toggleTheme = () => {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    localStorage.setItem("qc_panel_theme", next);
  };

  const isActive = (href: string) => {
    if (href === basePath) return pathname === basePath;
    // Si hay items hermanos que empiezan con este href, usar exact match (evita falso activo en index de sección)
    const hasSiblings = SECTIONS.some(s => s.items.length > 1 && s.items.some(i => i.href !== href && i.href.startsWith(href + "/")));
    return hasSiblings ? pathname === href : pathname.startsWith(href);
  };
  const isSectionActive = (section: NavSection) => section.items.some(item => isActive(item.href));
  const initial = name?.charAt(0)?.toUpperCase() || "?";
  const activeRest = restaurants.find(r => r.id === selectedRestaurantId) || restaurants[0];
  const restInitials = activeRest?.name?.split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase() || "?";

  const RestLogo = ({ size = 36 }: { size?: number }) => (
    activeRest?.logoUrl
      ? <img src={activeRest.logoUrl} alt="" style={{ width: size, height: size, borderRadius: "50%", objectFit: "cover", flexShrink: 0 }} />
      : <div style={{ width: size, height: size, borderRadius: "50%", background: "#1a5f3f", display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", fontSize: size * 0.39, fontWeight: 700, fontFamily: F, flexShrink: 0 }}>{restInitials}</div>
  );

  // Shared accordion nav content
  const AccordionNav = ({ onNavClick }: { onNavClick?: () => void }) => (
    <nav style={{ flex: 1, overflowY: "auto" }}>
      {SECTIONS.map((section, si) => {
        const isOpen = openSections.has(section.key);
        const sectionActive = isSectionActive(section);
        const isSingle = section.items.length === 1;
        const singleHref = isSingle ? section.items[0].href : "";
        const singleActive = isSingle && isActive(singleHref);

        const SectionIcon = section.icon;
        return (
          <div key={section.key} ref={(el) => { if (el) sectionRefs.current.set(section.key, el); else sectionRefs.current.delete(section.key); }}>
            {/* Section header */}
            {isSingle ? (
              // Single-item: header IS the link, navigates directly
              <Link
                href={singleHref}
                onClick={() => {
                  if (singleActive) window.dispatchEvent(new CustomEvent("nav-same-page"));
                  onNavClick?.();
                }}
                style={{
                  display: "flex", alignItems: "center", gap: 7,
                  padding: "0 16px", height: 44, textDecoration: "none",
                  borderTop: si === 0 ? "none" : "1px solid var(--adm-card-border)",
                  background: singleActive ? "var(--adm-hover)" : "none",
                  borderLeft: singleActive ? `3px solid ${GOLD}` : "3px solid transparent",
                }}
              >
                <SectionIcon size={13} color={singleActive ? GOLD : "var(--adm-text3)"} strokeWidth={2.2} style={{ flexShrink: 0 }} />
                <span style={{
                  fontFamily: FB, fontSize: "0.72rem", fontWeight: 800, flex: 1,
                  color: singleActive ? GOLD : "var(--adm-text2)",
                  textTransform: "uppercase", letterSpacing: "0.08em", whiteSpace: "nowrap",
                }}>{section.label}</span>
                {section.badge && !seenFeatures.includes(section.key) && (
                  <span style={{ fontSize: "0.58rem", fontWeight: 700, fontFamily: F, background: "#ef4444", color: "#fff", borderRadius: 999, padding: "1px 5px", letterSpacing: ".03em", lineHeight: 1.6 }}>
                    {section.badge}
                  </span>
                )}
                <ChevronRight size={13} color={singleActive ? GOLD : "var(--adm-text3)"} />
              </Link>
            ) : (
              // Multi-item: toggles accordion
              <button
                onClick={() => toggleSection(section.key)}
                style={{
                  width: "100%", display: "flex", alignItems: "center", gap: 7,
                  padding: "0 16px", height: 44, background: "none", border: "none", cursor: "pointer",
                  borderTop: si === 0 ? "none" : "1px solid var(--adm-card-border)",
                  borderLeft: "3px solid transparent",
                }}
              >
                <SectionIcon size={13} color={sectionActive ? GOLD : "var(--adm-text3)"} strokeWidth={2.2} style={{ flexShrink: 0 }} />
                <span style={{
                  fontFamily: FB, fontSize: "0.72rem", fontWeight: 800, flex: 1, textAlign: "left",
                  color: sectionActive ? GOLD : "var(--adm-text2)",
                  textTransform: "uppercase", letterSpacing: "0.08em", whiteSpace: "nowrap",
                }}>{section.label}</span>
                {section.badge && !seenFeatures.includes(section.key) && (
                  <span style={{ fontSize: "0.58rem", fontWeight: 700, fontFamily: F, background: "#ef4444", color: "#fff", borderRadius: 999, padding: "1px 5px", letterSpacing: ".03em", lineHeight: 1.6, flexShrink: 0 }}>
                    {section.badge}
                  </span>
                )}
                <ChevronDown
                  size={13}
                  color={sectionActive ? GOLD : "var(--adm-text3)"}
                  style={{ transition: "transform 0.2s ease", transform: isOpen ? "rotate(0deg)" : "rotate(-90deg)", flexShrink: 0 }}
                />
              </button>
            )}

            {/* Sub-items (only for multi-item sections) */}
            {!isSingle && (
              <div style={{ overflow: "hidden", maxHeight: isOpen ? "800px" : "0", transition: "max-height 0.22s ease" }}>
                {section.items.map(item => {
                  const active = isActive(item.href);
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => {
                        if (active) window.dispatchEvent(new CustomEvent("nav-same-page"));
                        onNavClick?.();
                      }}
                      style={{
                        display: "flex", alignItems: "center", gap: 10,
                        padding: "0 16px 0 24px", height: 38, textDecoration: "none",
                        background: active ? "var(--adm-hover)" : "transparent",
                        color: active ? GOLD : "var(--adm-text2)",
                        fontFamily: FB, fontSize: "0.83rem", fontWeight: 500,
                        borderLeft: active ? `3px solid ${GOLD}` : "3px solid transparent",
                      }}
                    >
                      <Icon size={15} strokeWidth={active ? 2.2 : 1.6} />
                      <span style={{ flex: 1 }}>{t(item.labelKey)}</span>
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </nav>
  );

  // Footer with theme toggle + user info + logout
  const SidebarFooter = ({ onClose }: { onClose?: () => void }) => (
    <div style={{ borderTop: "1px solid var(--adm-card-border)", flexShrink: 0 }}>
      <div style={{ display: "flex", alignItems: "center", padding: "10px 16px", gap: 10 }}>
        <div style={{ width: 28, height: 28, borderRadius: "50%", background: "rgba(244,166,35,0.15)", display: "flex", alignItems: "center", justifyContent: "center", color: GOLD, fontFamily: F, fontSize: "0.72rem", fontWeight: 700, flexShrink: 0 }}>{initial}</div>
        <Link
          href="/panel/perfil"
          onClick={onClose}
          style={{ flex: 1, fontFamily: FB, fontSize: "0.78rem", color: "var(--adm-text)", textDecoration: "none", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
        >
          {name}
        </Link>
        {/* Lanzamiento (dic 2026): quien volvió al diseño anterior puede regresar al nuevo. */}
        <a href="/panel?diseno=nuevo" title="Ir al diseño nuevo" style={{ fontFamily: FB, fontSize: "0.7rem", fontWeight: 700, color: GOLD, textDecoration: "none", whiteSpace: "nowrap", flexShrink: 0 }}>Diseño nuevo</a>
        <button onClick={() => { onClose?.(); logout(); }} style={{ background: "none", border: "none", cursor: "pointer", padding: 4, flexShrink: 0 }}>
          <LogOut size={15} color="#ef4444" />
        </button>
      </div>
    </div>
  );

  return (
    <div className={theme === "dark" ? "theme-dark" : "theme-light"} style={{ minHeight: "100vh", background: "var(--adm-bg)" }}>

      {/* ── Desktop Sidebar (≥768px) ── */}
      <aside className="owl-sidebar">
        {/* Header — no borderBottom, first section provides the separator */}
        <div style={{ padding: "14px 16px 12px", flexShrink: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {restaurants.length > 1 ? (
              <BranchSwitcher restaurants={restaurants} selectedRestaurantId={selectedRestaurantId} setSelectedRestaurant={setSelectedRestaurant} />
            ) : (
              <Link href={basePath} style={{ textDecoration: "none", display: "flex", alignItems: "center", gap: 10, flex: 1, minWidth: 0 }}>
                <RestLogo size={28} />
                <p style={{ fontFamily: F, fontSize: "15px", fontWeight: 700, color: "var(--adm-text)", margin: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: 1, minWidth: 0 }}>{restLabel(activeRest) || "Local"}</p>
              </Link>
            )}
            {activeRest?.slug && (
              <a
                href={`https://quierocomer.com/${activeRest.slug}`}
                target="_blank"
                rel="noopener noreferrer"
                style={{ flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", width: 28, height: 28, borderRadius: 7, background: "var(--adm-hover)", border: "1px solid var(--adm-card-border)", color: "var(--adm-text3)", textDecoration: "none" }}
                title="Ver mi página"
              >
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
              </a>
            )}
          </div>
        </div>
        <AccordionNav />
        <SidebarFooter />
      </aside>

      {/* ── Mobile Header (<768px) ── */}
      <header className="owl-mobile-header">
        <button onClick={openSidebar} style={{ width: 40, height: 40, borderRadius: 10, background: "var(--adm-hover)", border: "1px solid var(--adm-card-border)", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
          <MenuIcon size={18} color="var(--adm-text2)" />
        </button>
        {restaurants.length > 1 ? (
          <div style={{ flex: 1, minWidth: 0, margin: "0 12px", display: "flex" }}>
            <BranchSwitcher restaurants={restaurants} selectedRestaurantId={selectedRestaurantId} setSelectedRestaurant={setSelectedRestaurant} />
          </div>
        ) : (
          <Link href={basePath} style={{ textDecoration: "none", display: "flex", alignItems: "center", gap: 9, flex: 1, minWidth: 0, margin: "0 12px" }}>
            <RestLogo size={26} />
            <div style={{ minWidth: 0 }}>
              <p style={{ fontFamily: F, fontSize: "15px", fontWeight: 700, color: "var(--adm-text)", lineHeight: 1.2, margin: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{restLabel(activeRest) || "Local"}</p>
            </div>
          </Link>
        )}
        {activeRest?.slug && (
          <a
            href={`https://quierocomer.com/${activeRest.slug}`}
            target="_blank"
            rel="noopener noreferrer"
            style={{ flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", width: 36, height: 36, borderRadius: 9, background: "var(--adm-hover)", border: "1px solid var(--adm-card-border)", color: "var(--adm-text2)", textDecoration: "none" }}
            title="Ver mi página"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
          </a>
        )}
      </header>

      {/* ── Content ── */}
      <main className="owl-main" style={{ animation: "panelFadeIn 0.4s ease-out", position: "relative" }}>
        {children}
      </main>
      <style>{`@keyframes panelFadeIn { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: translateY(0); } }`}</style>

      {/* ── Mobile Left Drawer ── */}
      {sidebarOpen && (<>
        <div onClick={closeSidebar} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", zIndex: 200, opacity: sidebarVisible ? 1 : 0, transition: "opacity 0.25s ease" }} />
        <div style={{
          position: "fixed", top: 0, left: 0, bottom: 0, width: "min(280px, 85vw)",
          zIndex: 201, background: "var(--adm-card)", display: "flex", flexDirection: "column",
          boxShadow: "4px 0 24px rgba(0,0,0,0.2)",
          transform: sidebarVisible ? "translateX(0)" : "translateX(-100%)",
          transition: "transform 0.25s ease-out",
        }}>
          {/* Drawer header */}
          <div style={{ display: "flex", alignItems: "center", padding: "12px 14px", flexShrink: 0 }}>
            <Link href={basePath} onClick={closeSidebar} style={{ textDecoration: "none", display: "flex", alignItems: "center", gap: 9, flex: 1, minWidth: 0 }}>
              <RestLogo size={26} />
              <p style={{ fontFamily: F, fontSize: "14px", fontWeight: 700, color: "var(--adm-text)", margin: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{restLabel(activeRest) || "Local"}</p>
            </Link>
            <button onClick={closeSidebar} style={{ background: "none", border: "none", cursor: "pointer", padding: 4, flexShrink: 0 }}>
              <X size={18} color="var(--adm-text3)" />
            </button>
          </div>
          <AccordionNav onNavClick={closeSidebar} />
          <SidebarFooter onClose={closeSidebar} />
        </div>
      </>)}

      {/* ── Responsive CSS ── */}
      <style>{`
        .owl-sidebar {
          display: flex; flex-direction: column;
          position: fixed; top: 0; left: 0; bottom: 0; width: 224px; z-index: 50;
          background: var(--adm-card); border-right: 1px solid var(--adm-card-border);
          overflow: hidden;
        }
        .owl-sidebar a:hover { background: var(--adm-hover); }
        .owl-mobile-header { display: none; }
        .owl-main {
          margin-left: 224px; padding: 24px 32px; min-height: 100vh;
          zoom: 1.03;
        }
        @media (max-width: 767px) {
          .owl-sidebar { display: none; }
          .owl-mobile-header {
            display: flex; position: sticky; top: 0; z-index: 100;
            height: 58px; align-items: center;
            padding: 0 12px; background: var(--adm-card); border-bottom: 1px solid var(--adm-card-border);
          }
          .owl-main {
            margin-left: 0; padding: 20px 16px 36px; min-height: calc(100vh - 58px);
            zoom: 1.03;
          }
        }
      `}</style>
    </div>
  );
}
