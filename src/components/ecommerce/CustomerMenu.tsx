"use client";
import { useEffect, useState, useCallback, useRef } from "react";
import { alSaltarConGid } from "@/lib/guestId";
import { X, ChevronRight, ChevronDown, ArrowLeft, User, ClipboardList, Heart, MessageCircle, MapPin, LogOut, Camera, Globe, Mail, RotateCcw, QrCode, Download, Ticket, Cake, Trash2, Pencil, Check, LayoutGrid } from "lucide-react";
import { cuentaCompleta, reordenar, resumenItems, haceCuanto, olvidarCuenta, type Cuenta, type DireccionCliente, type ItemPedido } from "@/lib/ecommerce/cuentaCliente";
import { guardarCuponPendiente } from "@/lib/ecommerce/pendingCoupon";
import { registrarActividad } from "@/lib/ecommerce/actividadCliente";
import { toast } from "sonner";
import type { StoreTenant, StoreProduct } from "@/lib/ecommerce/storefront-data";
import { useCartStore, type CartItemOption } from "@/lib/ecommerce/cart-store";
import { clp } from "@/lib/ecommerce/format";
import { useCloseAnimation } from "@/lib/ecommerce/useCloseAnimation";
import CodigoCasillas from "./CodigoCasillas";

interface QrUser { id: string; name: string | null; email: string; savedAddresses?: { address: string; lat?: number | null; lng?: number | null }[] | null }
interface OrderItemStored { name?: string; dishName?: string; product_id?: string; unit_price?: number; unitTotal?: number; quantity: number; toteat_code?: string | null; options?: CartItemOption[] }
interface MyOrder { id: string; orderNumber: number | null; total: number; status: string; orderType: string; createdAt: string; paymentMethod: string; paymentStatus: string; items: OrderItemStored[] }

const STATUS_LABEL: Record<string, string> = { PENDING: "Nuevo", ACCEPTED: "Aceptado", PREPARING: "Preparando", IN_DELIVERY: "En reparto", READY: "Listo", DONE: "Entregado", CANCELLED: "Cancelado" };

/** Secciones de la tienda (Carta, Locales, páginas) que el tema muestra arriba en el menú. */
export type MenuSeccion = { key: string; label: string; icon: React.ReactNode; activo?: boolean; onClick?: () => void; href?: string };

export type CustomerMenuView = "root" | "profile" | "orders" | "favorites" | "contact" | "social" | "coupons" | "addresses";
type View = CustomerMenuView;

export default function CustomerMenu({ tenant, primaryColor, onClose, side = "right", products = [], initialView = "root", variant = "drawer", initialLoginExpanded = false, secciones = [], soloCuenta = false }: { secciones?: MenuSeccion[]; /** Solo lo del cliente (dic 2026): lo del local va en MenuLocal. */ soloCuenta?: boolean; tenant: StoreTenant; primaryColor: string; onClose: () => void; side?: "left" | "right"; products?: StoreProduct[]; initialView?: CustomerMenuView; variant?: "drawer" | "sheet" | "modern"; initialLoginExpanded?: boolean }) {
  const [view, setView] = useState<View>(initialView);
  // Enlaces de descarga de la app: solo en la WEB (dentro de la app no tiene sentido).
  const [showAppLinks, setShowAppLinks] = useState(false);
  useEffect(() => { try { if (!(window as any).Capacitor?.isNativePlatform?.()) setShowAppLinks(true); } catch { /* noop */ } }, []);
  // Dentro de la app nativa: ofrecer agregar el widget a la pantalla de inicio.
  const [enApp, setEnApp] = useState(false);
  useEffect(() => { try { if ((window as any).Capacitor?.isNativePlatform?.()) setEnApp(true); } catch { /* noop */ } }, []);
  const sheet = variant === "sheet" || variant === "modern";
  const { closing, requestClose } = useCloseAnimation(onClose);
  const panelAnim = sheet
    ? (closing ? "qc-sheet-out" : "qc-sheet-in")
    : side === "left"
      ? (closing ? "qc-drawer-left-out" : "qc-drawer-left-in")
      : (closing ? "qc-drawer-right-out" : "qc-drawer-right-in");
  const [user, setUser] = useState<QrUser | null>(null);
  const [loadingUser, setLoadingUser] = useState(true);
  const [loginExpanded, setLoginExpanded] = useState(initialLoginExpanded);

  useEffect(() => { const prev = document.body.style.overflow; document.body.style.overflow = "hidden"; return () => { document.body.style.overflow = prev; }; }, []);

  const loadUser = useCallback(() => {
    fetch("/api/qr/user/me").then((r) => (r.ok ? r.json() : null)).then((d) => setUser(d?.user ?? null)).catch(() => {}).finally(() => setLoadingUser(false));
  }, []);
  useEffect(() => { loadUser(); }, [loadUser]);
  // Resumen de la cuenta (pedidos, cupones, direcciones…): una consulta, después de saber que hay sesión.
  const [cuenta, setCuenta] = useState<Cuenta | null>(null);
  const cargarCuenta = useCallback(() => { cuentaCompleta(tenant.id).then((c) => setCuenta(c?.user ? c : null)); }, [tenant.id]);
  useEffect(() => { if (user) cargarCuenta(); else setCuenta(null); }, [user, cargarCuenta]);
  const addItem = useCartStore((s) => s.addItem);
  const repetir = (items: ItemPedido[]) => {
    registrarActividad(tenant.id, "repetir_pedido", { desde: "mi_cuenta" });
    const r = reordenar(items, products, addItem);
    if (r.agregados) { toast.success(r.omitidos ? `Productos agregados (${r.omitidos} ya no disponibles)` : "Productos agregados al carrito"); requestClose(); }
    else toast.error("Esos productos ya no están disponibles");
  };

  async function logout() {
    await fetch("/api/qr/user/logout", { method: "DELETE" }).catch(() => {});
    olvidarCuenta();
    setUser(null); setView("root"); toast.success("Sesión cerrada");
  }

  const needsLogin = (v: View) => (v === "profile" || v === "orders" || v === "favorites" || v === "coupons" || v === "addresses") && !user;
  const go = (v: View) => { if (needsLogin(v)) { setLoginExpanded(true); return; } setView(v); };

  // ── Arrastrar hacia abajo para cerrar (el panel sigue al dedo) ────────
  // El arrastre vive en un wrapper, aparte de las animaciones CSS del panel, para
  // no re-dispararlas. Solo se arma si el contenido está arriba del todo
  // (scrollTop <= 0) y el gesto es claramente vertical hacia abajo.
  const panelRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ startX: number; startY: number; active: boolean; moved: boolean }>({ startX: 0, startY: 0, active: false, moved: false });
  const [dragY, setDragY] = useState(0);
  const [snapTransition, setSnapTransition] = useState(false);

  const onTouchStart = (e: React.TouchEvent) => {
    const atTop = (scrollRef.current?.scrollTop ?? 0) <= 0;
    const t = e.touches[0];
    drag.current = { startX: t.clientX, startY: t.clientY, active: atTop, moved: false };
    setSnapTransition(false);
  };
  const onTouchMove = (e: React.TouchEvent) => {
    if (!drag.current.active) return;
    const t = e.touches[0];
    const dy = t.clientY - drag.current.startY;
    const dx = Math.abs(t.clientX - drag.current.startX);
    if (!drag.current.moved) {
      if (dy > 6 && dy > dx) drag.current.moved = true;       // arrastre vertical hacia abajo
      else if (dx > 8 || dy < -6) { drag.current.active = false; return; } // horizontal / hacia arriba → cancelar
      else return;
    }
    setDragY(Math.max(0, dy));
  };
  const onTouchEnd = () => {
    if (!drag.current.active || !drag.current.moved) { drag.current.active = false; return; }
    drag.current.active = false;
    const h = panelRef.current?.offsetHeight ?? 600;
    setSnapTransition(true);
    if (dragY > Math.min(130, h * 0.22)) {
      setDragY(h);                              // desliza fuera y cierra
      window.setTimeout(onClose, 240);
    } else {
      setDragY(0);                              // no alcanzó el umbral: vuelve
      window.setTimeout(() => setSnapTransition(false), 240);
    }
  };

  return (
    <div className={`fixed inset-0 z-50 flex ${sheet ? "justify-center items-end sm:items-center" : side === "left" ? "justify-start" : "justify-end"}`}>
      {/* Overlay oscuro SIN backdrop-blur: animar la opacidad de un overlay con
          blur(18px) saturaba la GPU y trababa la animación de cierre del drawer en
          escritorio. Un overlay sólido se desvanece de forma fluida. */}
      <div className={`absolute inset-0 ${closing ? "qc-fade-out" : "qc-fade-in"}`} onClick={requestClose} style={{ background: variant === "modern" ? "rgba(0,0,0,0.4)" : "rgba(0,0,0,0.5)" }} />
      <div
        ref={panelRef}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        className={sheet
          ? "relative w-full max-w-md h-[75vh] sm:h-[80vh] sm:max-h-[640px]"
          : "relative w-[85%] max-w-sm h-full"}
        style={{ transform: dragY > 0 || snapTransition ? `translateY(${dragY}px)` : undefined, transition: snapTransition ? "transform .24s cubic-bezier(.4,0,.2,1)" : "none", willChange: "transform" }}>
      <div className={`${sheet
        ? `${variant === "modern" ? "bg-white" : "bg-gray-50"} w-full h-full ${variant === "modern" ? "rounded-t-2xl sm:rounded-2xl" : "rounded-t-3xl sm:rounded-3xl"} shadow-2xl flex flex-col overflow-hidden`
        : "bg-gray-50 w-full h-full shadow-2xl flex flex-col"} ${panelAnim}`}
        style={{ willChange: "transform" }}>
        {sheet && variant !== "modern" && <div className="pt-2.5 pb-1 flex justify-center shrink-0 bg-white"><span className="w-10 h-1.5 rounded-full bg-gray-300" /></div>}
        {/* Header */}
        <div className={`flex items-center gap-2 px-4 ${variant === "modern" ? "h-16 px-5" : "h-14"} bg-white border-b border-gray-100 shrink-0`}>
          {view !== "root" ? (
            <button onClick={() => setView("root")} className="w-9 h-9 flex items-center justify-center rounded-xl text-gray-500 hover:bg-gray-50"><ArrowLeft className="w-5 h-5" /></button>
          ) : <div className="w-9" />}
          <h2 className={`flex-1 text-center ${variant === "modern" ? "font-bold" : "font-black"} text-gray-900`}>
            {view === "root" ? (variant === "modern" || soloCuenta ? "Mi cuenta" : "Menú") : view === "profile" ? "Mis datos" : view === "orders" ? "Mis pedidos" : view === "favorites" ? "Mis favoritos" : view === "coupons" ? "Mis cupones" : view === "addresses" ? "Mis direcciones" : view === "contact" ? "Contáctanos" : "Redes sociales"}
          </h2>
          <button onClick={requestClose} className={`w-9 h-9 flex items-center justify-center rounded-full transition active:scale-90 ${variant === "modern" ? "border border-gray-200 text-gray-400 hover:text-gray-600 hover:border-gray-300" : "qc-glass-x text-gray-500 hover:bg-gray-50"}`}><X className={variant === "modern" ? "w-4 h-4" : "w-5 h-5"} /></button>
        </div>

        <div ref={scrollRef} className="flex-1 overflow-y-auto p-4">
          {view === "root" && (
            <>
              {/* Usuario / login */}
              {loadingUser ? (
                <div className="bg-white rounded-2xl border border-gray-100 p-4 mb-4 flex items-center gap-3">
                  <div className="w-11 h-11 rounded-full flex items-center justify-center text-white font-black shrink-0" style={{ background: primaryColor }}><User className="w-5 h-5" /></div>
                  <p className="text-sm text-gray-400">Cargando…</p>
                </div>
              ) : user ? (
                <div className="bg-white rounded-2xl border border-gray-100 p-4 mb-4">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-full flex items-center justify-center text-white font-black text-lg shrink-0" style={{ background: primaryColor }}>
                      {user.name ? user.name.charAt(0).toUpperCase() : <User className="w-5 h-5" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-base font-black text-gray-900 truncate">{user.name ? `Hola, ${user.name.split(" ")[0]}` : "Hola 👋"}</p>
                      <p className="text-xs text-gray-400 truncate">{user.email}</p>
                    </div>
                  </div>
                  {/* Resumen: cada número lleva a su sección */}
                  <div className="grid grid-cols-3 gap-2 mt-3">
                    {([["orders", cuenta?.pedidos, "pedidos"], ["coupons", cuenta?.cupones.length, "cupones"], ["favorites", cuenta?.favoritos, "favoritos"]] as const)
                      .filter(([k]) => k !== "favorites" || tenant.favoritesEnabled)
                      .map(([k, n, t]) => (
                        <button key={k} onClick={() => go(k)} className="rounded-xl border border-gray-100 py-2 text-center hover:bg-gray-50 transition">
                          <span className="block text-lg font-black text-gray-900 leading-tight">{cuenta ? n ?? 0 : "·"}</span>
                          <span className="text-[11px] text-gray-500">{t}</span>
                        </button>
                      ))}
                  </div>
                  {/* Último pedido con «Repetir» */}
                  {cuenta?.ultimo && (
                    <div className="mt-3 flex items-center gap-3 rounded-xl p-3" style={{ background: `${primaryColor}10` }}>
                      <RotateCcw className="w-5 h-5 shrink-0" style={{ color: primaryColor }} />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold text-gray-900">Tu último pedido</p>
                        <p className="text-xs text-gray-500 truncate">{haceCuanto(cuenta.ultimo.createdAt)} · {resumenItems(cuenta.ultimo.items)}</p>
                      </div>
                      <button onClick={() => repetir(cuenta.ultimo!.items)} className="text-xs font-bold px-3 py-2 rounded-lg text-white whitespace-nowrap shrink-0" style={{ background: primaryColor }}>Repetir</button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="bg-white rounded-2xl border border-gray-100 mb-4 overflow-hidden">
                  <button onClick={() => setLoginExpanded((v) => !v)} className="w-full p-4 flex items-center gap-3 text-left hover:bg-gray-50 transition">
                    <div className="w-11 h-11 rounded-full flex items-center justify-center text-white font-black shrink-0" style={{ background: primaryColor }}><User className="w-5 h-5" /></div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-black text-gray-900">Iniciar sesión</p>
                      <p className="text-xs text-gray-400">Repite pedidos, guarda direcciones y cupones</p>
                    </div>
                    <ChevronDown className={`w-4 h-4 text-gray-300 shrink-0 transition-transform ${loginExpanded ? "rotate-180" : ""}`} />
                  </button>
                  {/* Panel desplegable (grid 0fr → 1fr = expansión suave) */}
                  <div className="grid transition-[grid-template-rows] duration-300 ease-out" style={{ gridTemplateRows: loginExpanded ? "1fr" : "0fr" }}>
                    <div className="overflow-hidden">
                      <InlineLogin primaryColor={primaryColor} tenant={tenant} onLogged={() => { setLoginExpanded(false); loadUser(); }} />
                    </div>
                  </div>
                </div>
              )}

              {!soloCuenta && secciones.length > 0 && (
                <div className="bg-white rounded-2xl border border-gray-100 divide-y divide-gray-100 overflow-hidden mb-4">
                  {secciones.map((sc) => sc.href ? (
                    <a key={sc.key} href={sc.href} target="_blank" rel="noopener noreferrer" className="w-full flex items-center gap-3 px-4 py-3.5 hover:bg-gray-50 transition text-left">
                      <span style={{ color: primaryColor }}>{sc.icon}</span>
                      <span className="flex-1 text-sm font-bold text-gray-800">{sc.label}</span>
                      <ChevronRight className="w-4 h-4 text-gray-300" />
                    </a>
                  ) : (
                    <button key={sc.key} onClick={() => { requestClose(); sc.onClick?.(); }} className="w-full flex items-center gap-3 px-4 py-3.5 hover:bg-gray-50 transition text-left" style={sc.activo ? { background: `${primaryColor}12` } : undefined}>
                      <span style={{ color: primaryColor }}>{sc.icon}</span>
                      <span className="flex-1 text-sm font-bold text-gray-800">{sc.label}</span>
                      {sc.activo ? <span className="w-2 h-2 rounded-full" style={{ background: primaryColor }} /> : <ChevronRight className="w-4 h-4 text-gray-300" />}
                    </button>
                  ))}
                </div>
              )}

              <div className="bg-white rounded-2xl border border-gray-100 divide-y divide-gray-100 overflow-hidden">
                <MenuRow icon={<ClipboardList className="w-5 h-5" />} label="Mis pedidos" onClick={() => go("orders")} color={primaryColor} />
                {user && <MenuRow icon={<Ticket className="w-5 h-5" />} label="Mis cupones" onClick={() => go("coupons")} color={primaryColor} extra={cuenta?.cupones.length ? cuenta.cupones.length : undefined} />}
                {user && <MenuRow icon={<MapPin className="w-5 h-5" />} label="Mis direcciones" onClick={() => go("addresses")} color={primaryColor} />}
                {tenant.favoritesEnabled && user && <MenuRow icon={<Heart className="w-5 h-5" />} label="Mis favoritos" onClick={() => go("favorites")} color={primaryColor} />}
                <MenuRow icon={<User className="w-5 h-5" />} label={user ? "Mis datos" : "Mi perfil"} onClick={() => go("profile")} color={primaryColor} />
                {enApp && <MenuRow icon={<LayoutGrid className="w-5 h-5" />} label="Agregar widget" onClick={() => { requestClose(); window.location.href = "/agregar-widget"; }} color={primaryColor} />}
                {user && <MenuRow icon={<LogOut className="w-5 h-5" />} label="Cerrar sesión" onClick={logout} color="#9CA3AF" />}
              </div>

              {/* Redes sociales y contacto */}
              {!soloCuenta && (tenant.instagram || tenant.website || tenant.whatsapp || tenant.phone) && (
                <div className="bg-white rounded-2xl border border-gray-100 divide-y divide-gray-100 overflow-hidden">
                  {tenant.instagram && (() => {
                    const ig = tenant.instagram.trim();
                    const igUrl = ig.startsWith("http") ? ig : `https://instagram.com/${ig.replace(/^@/, "")}`;
                    const igHandle = ig.startsWith("http") ? ig.replace(/^https?:\/\/(www\.)?instagram\.com\//, "@").replace(/\/.*/, "") : (ig.startsWith("@") ? ig : `@${ig}`);
                    return (
                      <a href={igUrl} target="_blank" rel="noopener noreferrer" className="w-full flex items-center gap-3 px-4 py-3.5 hover:bg-gray-50 transition text-left">
                        <span style={{ color: "#E1306C" }}>
                          <svg className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 100 12.324 6.162 6.162 0 000-12.324zM12 16a4 4 0 110-8 4 4 0 010 8zm6.406-11.845a1.44 1.44 0 100 2.881 1.44 1.44 0 000-2.881z"/></svg>
                        </span>
                        <span className="flex-1 text-sm font-bold text-gray-800">{igHandle}</span>
                        <ChevronRight className="w-4 h-4 text-gray-300" />
                      </a>
                    );
                  })()}
                  {tenant.website && (
                    <a href={tenant.website.startsWith("http") ? tenant.website : `https://${tenant.website}`} target="_blank" rel="noopener noreferrer" className="w-full flex items-center gap-3 px-4 py-3.5 hover:bg-gray-50 transition text-left">
                      <span style={{ color: primaryColor }}><Globe className="w-5 h-5" /></span>
                      <span className="flex-1 text-sm font-bold text-gray-800">Sitio web</span>
                      <ChevronRight className="w-4 h-4 text-gray-300" />
                    </a>
                  )}
                  {tenant.whatsapp && (
                    <a href={`https://wa.me/${tenant.whatsapp.replace(/[^0-9]/g, "")}`} target="_blank" rel="noopener noreferrer" className="w-full flex items-center gap-3 px-4 py-3.5 hover:bg-gray-50 transition text-left">
                      <span style={{ color: "#25D366" }}>
                        <svg className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>
                      </span>
                      <span className="flex-1 text-sm font-bold text-gray-800">{tenant.whatsapp}</span>
                      <ChevronRight className="w-4 h-4 text-gray-300" />
                    </a>
                  )}
                </div>
              )}

              {!soloCuenta && <div className="bg-white rounded-2xl border border-gray-100 divide-y divide-gray-100 overflow-hidden">
                {tenant.showTableMenu && (
                  <a href={`https://quierocomer.com/qr/${tenant.slug}`} target="_blank" rel="noopener noreferrer" className="w-full flex items-center gap-3 px-4 py-3.5 hover:bg-gray-50 transition text-left">
                    <span style={{ color: primaryColor }}><QrCode className="w-5 h-5" /></span>
                    <span className="flex-1 text-sm font-bold text-gray-800">Carta mesa</span>
                    <ChevronRight className="w-4 h-4 text-gray-300" />
                  </a>
                )}
                {showAppLinks && tenant.appAndroidUrl && (
                  <a href={tenant.appAndroidUrl} target="_blank" rel="noopener noreferrer" className="w-full flex items-center gap-3 px-4 py-3.5 hover:bg-gray-50 transition text-left">
                    <span style={{ color: primaryColor }}><Download className="w-5 h-5" /></span>
                    <span className="flex-1 text-sm font-bold text-gray-800">Descargar app para Android</span>
                    <ChevronRight className="w-4 h-4 text-gray-300" />
                  </a>
                )}
                {showAppLinks && tenant.appIosUrl && (
                  <a href={tenant.appIosUrl} target="_blank" rel="noopener noreferrer" className="w-full flex items-center gap-3 px-4 py-3.5 hover:bg-gray-50 transition text-left">
                    <span style={{ color: primaryColor }}><Download className="w-5 h-5" /></span>
                    <span className="flex-1 text-sm font-bold text-gray-800">Descargar app para iPhone</span>
                    <ChevronRight className="w-4 h-4 text-gray-300" />
                  </a>
                )}
              </div>}
            </>
          )}

          {view === "profile" && user && <ProfileView user={user} cuenta={cuenta} primaryColor={primaryColor} restaurantId={tenant.id} local={tenant.name} onUpdate={() => { loadUser(); cargarCuenta(); olvidarCuenta(); }} />}
          {view === "coupons" && user && <CouponsView cuenta={cuenta} primaryColor={primaryColor} onUsar={requestClose} />}
          {view === "addresses" && user && <AddressesView cuenta={cuenta} primaryColor={primaryColor} onSaved={cargarCuenta} />}
          {view === "orders" && user && <OrdersView tenant={tenant} primaryColor={primaryColor} onClose={requestClose} products={products} />}
          {view === "favorites" && user && <FavoritesView tenant={tenant} primaryColor={primaryColor} />}
          {view === "contact" && <ContactView tenant={tenant} primaryColor={primaryColor} />}
          {view === "social" && <SocialView tenant={tenant} primaryColor={primaryColor} />}
        </div>
      </div>
      </div>
    </div>
  );
}

function MenuRow({ icon, label, onClick, color, extra }: { icon: React.ReactNode; label: string; onClick: () => void; color: string; extra?: number }) {
  return (
    <button onClick={onClick} className="w-full flex items-center gap-3 px-4 py-3.5 hover:bg-gray-50 transition text-left">
      <span style={{ color }}>{icon}</span>
      <span className="flex-1 text-sm font-bold text-gray-800">{label}</span>
      {extra ? <span className="text-[11px] font-black text-white rounded-full px-2 py-0.5" style={{ background: color }}>{extra}</span> : null}
      <ChevronRight className="w-4 h-4 text-gray-300" />
    </button>
  );
}

// ── Login por código (OTP), en línea ────────────────────────────
/** Por qué crear cuenta: tres beneficios cortos (Mi cuenta y el modal de inicio de sesión del diseño Modern). */
export function BeneficiosLogin({ color, className = "" }: { color: string; className?: string }) {
  const items = [
    { Icon: RotateCcw, t: "Repite tu pedido de siempre con un toque" },
    { Icon: MapPin, t: "Tus direcciones y favoritos, guardados" },
    { Icon: Ticket, t: "Tus cupones y descuentos en un solo lugar" },
  ];
  return (
    <ul className={`flex flex-col gap-1.5 ${className}`}>
      {items.map(({ Icon, t }) => (
        <li key={t} className="flex items-center gap-2 text-[13px] text-gray-600">
          <span className="w-6 h-6 rounded-full flex items-center justify-center shrink-0" style={{ background: `${color}1A`, color }}><Icon className="w-3.5 h-3.5" /></span>
          {t}
        </li>
      ))}
    </ul>
  );
}

function InlineLogin({ primaryColor, tenant, onLogged }: { primaryColor: string; tenant: StoreTenant; onLogged: () => void }) {
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const emailOk = /\S+@\S+\.\S+/.test(email.trim());
  // inputs a 16px para que iOS no haga zoom al enfocar
  const inputStyle = { fontSize: "16px" } as const;

  async function send() {
    if (!emailOk || busy) return;
    setBusy(true); setMsg(null);
    try {
      const res = await fetch("/api/qr/user/send-otp", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: email.trim(), storeName: tenant.name, logoUrl: tenant.logoUrl ?? null, primaryColor }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setMsg(d.error || "No se pudo enviar"); setBusy(false); return; }
      setStep("code"); setMsg(d.devCode ? `Código (dev): ${d.devCode}` : "Te enviamos un código a tu correo.");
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
      toast.success("¡Sesión iniciada!"); onLogged();
    } catch { setMsg("Error de conexión"); }
    setBusy(false);
  }

  return (
    <div className="px-4 pb-4 pt-3 border-t border-gray-100 flex flex-col gap-2.5">
      {step === "email" && <BeneficiosLogin color={primaryColor} className="mb-1" />}
      <input
        value={email}
        autoComplete="email"
        onChange={(e) => setEmail(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && step === "email") send(); }}
        inputMode="email" type="email" style={inputStyle}
        placeholder="tu@email.com"
        className="w-full rounded-xl border border-gray-200 px-3 py-2.5 outline-none focus:border-gray-400"
      />
      {step === "email" ? (
        <button onClick={send} disabled={!emailOk || busy} className="w-full py-3 rounded-xl text-white font-black text-sm disabled:opacity-40" style={{ background: primaryColor }}>{busy ? "Enviando…" : "Enviar código"}</button>
      ) : (
        <>
          <CodigoCasillas value={code} onChange={setCode} onCompleto={(v) => verify(v)} color={primaryColor} />
          <button onClick={() => verify()} disabled={code.length !== 6 || busy} className="w-full py-3 rounded-xl text-white font-black text-sm disabled:opacity-40" style={{ background: primaryColor }}>{busy ? "Verificando…" : "Entrar"}</button>
          <button onClick={send} disabled={busy} className="text-xs text-gray-400 self-center">Reenviar código</button>
        </>
      )}
      {msg && <p className={`text-xs ${msg.includes("incorrecto") || msg.includes("No se pudo") || msg.includes("Error") ? "text-red-500" : "text-gray-500"}`}>{msg}</p>}
    </div>
  );
}

// ── Mis datos (nombre, cumpleaños, teléfono y correos del local) ─────
/** «912345678» → «9 1234 5678» (lo que se ve en el campo, siempre con +56 delante). */
const verTel = (d: string) => (d.length === 9 ? `${d[0]} ${d.slice(1, 5)} ${d.slice(5)}` : d);
function ProfileView({ user, cuenta, primaryColor, restaurantId, local, onUpdate }: { user: QrUser; cuenta: Cuenta | null; primaryColor: string; restaurantId: string; local: string; onUpdate: () => void }) {
  const [name, setName] = useState(user.name || "");
  const cumpleIni = cuenta?.user?.birthDate || "";
  const [cumple, setCumple] = useState(cumpleIni);
  useEffect(() => { setCumple(cumpleIni); }, [cumpleIni]);
  const telIni = cuenta?.user?.telefono || "";
  const [tel, setTel] = useState(verTel(telIni));
  useEffect(() => { setTel(verTel(telIni)); }, [telIni]);
  const [correos, setCorreos] = useState<boolean | null>(cuenta?.correos ?? null);
  useEffect(() => { setCorreos(cuenta?.correos ?? null); }, [cuenta?.correos]);
  const [saving, setSaving] = useState(false);
  const telDigitos = tel.replace(/\D/g, "");
  const telOk = !telDigitos || (telDigitos.length >= 8 && telDigitos.length <= 12);
  const cambio = name.trim() !== (user.name || "") || cumple !== cumpleIni || telDigitos !== telIni;
  const hoy = new Date().toISOString().slice(0, 10);

  async function save() {
    setSaving(true);
    try {
      const body: Record<string, string | null> = { name: name.trim() };
      if (cumple !== cumpleIni) body.birthDate = cumple || null;
      const [res, rt] = await Promise.all([
        fetch("/api/qr/user/update", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
        telDigitos !== telIni ? fetch("/api/ecommerce/mi-cuenta", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ telefono: telDigitos || null }) }) : Promise.resolve(null),
      ]);
      if (!res.ok || (rt && !rt.ok)) { toast.error(rt && !rt.ok ? "Revisa el teléfono" : "No se pudo guardar"); setSaving(false); return; }
      toast.success("Datos guardados"); onUpdate();
    } catch { toast.error("Error de conexión"); }
    setSaving(false);
  }

  async function cambiarCorreos(v: boolean) {
    const antes = correos;
    setCorreos(v);
    const r = await fetch("/api/ecommerce/mi-cuenta", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId, correos: v }) }).catch(() => null);
    if (!r?.ok) { setCorreos(antes); toast.error("No se pudo guardar"); return; }
    toast.success(v ? `Vas a recibir los correos de ${local}` : `Listo, ${local} no te va a enviar más correos`);
  }

  const lbl = "text-xs font-bold text-gray-500 uppercase tracking-wide";
  const inp = "rounded-xl border border-gray-200 px-3 py-2.5 outline-none focus:border-gray-400";
  return (
    <div className="flex flex-col gap-4">
      <div className="bg-white rounded-2xl border border-gray-100 p-4 flex flex-col gap-3">
        <label className="flex flex-col gap-1"><span className={lbl}>Nombre</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Tu nombre" autoComplete="name" style={{ fontSize: 16 }} className={inp} /></label>
        <label className="flex flex-col gap-1"><span className={lbl}>Teléfono</span>
          <span className="flex items-center rounded-xl border border-gray-200 focus-within:border-gray-400 overflow-hidden">
            <span className="pl-3 pr-1 text-gray-400" style={{ fontSize: 16 }}>+56</span>
            <input value={tel} onChange={(e) => { let v = e.target.value; if (v.startsWith("+56")) v = v.slice(3); setTel(v.replace(/[^\d ]/g, "").trimStart()); }}
              inputMode="tel" autoComplete="tel-national" placeholder="9 1234 5678" style={{ fontSize: 16 }} className="flex-1 min-w-0 px-1 py-2.5 outline-none" />
          </span>
          <span className="text-[11px] text-gray-400">Lo usamos para rellenar tus pedidos y avisarte si pasa algo.</span>
          {!telOk && <span className="text-[11px] text-red-500">Revisa el número.</span>}</label>
        <label className="flex flex-col gap-1"><span className={`${lbl} flex items-center gap-1.5`}><Cake className="w-3.5 h-3.5" /> Cumpleaños</span>
          <input type="date" value={cumple} max={hoy} min="1920-01-01" onChange={(e) => setCumple(e.target.value)} style={{ fontSize: 16 }} className={`${inp} bg-white`} />
          <span className="text-[11px] text-gray-400">Para saludarte en tu día (y a veces regalarte algo).</span></label>
        <label className="flex flex-col gap-1"><span className={lbl}>Correo</span>
          <input value={user.email} disabled className="rounded-xl border border-gray-100 bg-gray-50 px-3 py-2.5 text-sm text-gray-500" /></label>
        <button onClick={save} disabled={saving || !cambio || !name.trim() || !telOk} className="self-start px-4 py-2 rounded-xl text-white font-bold text-sm disabled:opacity-40" style={{ background: primaryColor }}>{saving ? "Guardando…" : "Guardar"}</button>
      </div>
      {correos !== null && (
        <div className="bg-white rounded-2xl border border-gray-100 p-4 flex items-start gap-3">
          <Mail className="w-5 h-5 text-gray-400 shrink-0 mt-0.5" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-gray-900">Correos de {local}</p>
            <p className="text-xs text-gray-400 mt-0.5">Novedades, descuentos y tu regalo de cumpleaños. Los avisos de tus pedidos te llegan igual.</p>
          </div>
          <button type="button" role="switch" aria-checked={correos} aria-label={`Recibir correos de ${local}`} onClick={() => cambiarCorreos(!correos)}
            className="relative w-11 h-6 rounded-full shrink-0 transition-colors" style={{ background: correos ? primaryColor : "#D6D3D1" }}>
            <span className="absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all" style={{ left: correos ? 22 : 2 }} />
          </button>
        </div>
      )}
    </div>
  );
}

// ── Mis cupones ─────────────────────────────────────────────────
function CouponsView({ cuenta, primaryColor, onUsar }: { cuenta: Cuenta | null; primaryColor: string; onUsar: () => void }) {
  if (!cuenta) return <p className="text-sm text-gray-400">Cargando…</p>;
  if (!cuenta.cupones.length) return <p className="text-sm text-gray-400 text-center py-8">No tienes cupones por ahora. Cuando el local te regale uno, lo vas a ver aquí.</p>;
  return (
    <div className="flex flex-col gap-3">
      {cuenta.cupones.map((c) => (
        <div key={c.codigo} className="bg-white rounded-2xl border border-gray-100 p-4 flex items-center gap-3">
          <div className="w-12 h-12 rounded-xl flex items-center justify-center text-white font-black text-sm shrink-0" style={{ background: primaryColor }}>{c.pct}%</div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-black text-gray-900">{c.pct}% de descuento</p>
            <p className="text-xs text-gray-400 truncate"><span className="font-mono tracking-wide">{c.codigo}</span>{c.vence ? ` · vence el ${new Date(c.vence).toLocaleDateString("es-CL", { day: "numeric", month: "short" })}` : ""}</p>
          </div>
          <button onClick={() => { guardarCuponPendiente(c.codigo); toast.success("Listo: se aplica solo al pagar"); onUsar(); }} className="text-xs font-bold px-3 py-2 rounded-lg text-white whitespace-nowrap shrink-0" style={{ background: primaryColor }}>Usar</button>
        </div>
      ))}
      <p className="text-[11px] text-gray-400 text-center">Cada cupón es de un solo uso.</p>
    </div>
  );
}

// ── Mis direcciones (con nombre: Casa, Trabajo…) ─────────────────
const ETIQUETAS = ["Casa", "Trabajo"];
const iconoDir = (l?: string | null) => (l === "Casa" ? "🏠" : l === "Trabajo" ? "💼" : l ? "📍" : "📍");
function AddressesView({ cuenta, primaryColor, onSaved }: { cuenta: Cuenta | null; primaryColor: string; onSaved: () => void }) {
  const [dirs, setDirs] = useState<DireccionCliente[] | null>(null);
  const [editando, setEditando] = useState<string | null>(null);
  const [texto, setTexto] = useState("");
  useEffect(() => { if (cuenta) setDirs(cuenta.direcciones); }, [cuenta]);
  async function guardar(next: DireccionCliente[]) {
    const prev = dirs;
    setDirs(next);
    const r = await fetch("/api/ecommerce/mi-cuenta", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ direcciones: next }) }).catch(() => null);
    if (!r?.ok) { setDirs(prev); toast.error("No se pudo guardar"); return; }
    onSaved();
  }
  const ponerNombre = (address: string, label: string | null) => { setEditando(null); guardar((dirs || []).map((d) => (d.address === address ? { ...d, label } : d))); };
  if (!dirs) return <p className="text-sm text-gray-400">Cargando…</p>;
  if (!dirs.length) return <p className="text-sm text-gray-400 text-center py-8">Aún no tienes direcciones. Se guardan solas cuando haces un pedido con delivery.</p>;
  return (
    <div className="flex flex-col gap-3">
      {dirs.map((d) => (
        <div key={d.address} className="bg-white rounded-2xl border border-gray-100 p-3.5">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-gray-50 flex items-center justify-center text-lg shrink-0">{iconoDir(d.label)}</div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-black text-gray-900">{d.label || "Sin nombre"}</p>
              <p className="text-xs text-gray-500 leading-snug">{d.address}</p>
            </div>
            <button onClick={() => { setEditando(editando === d.address ? null : d.address); setTexto(d.label && !ETIQUETAS.includes(d.label) ? d.label : ""); }} title="Ponerle nombre" className="w-8 h-8 rounded-lg flex items-center justify-center text-gray-400 hover:bg-gray-50 shrink-0"><Pencil className="w-4 h-4" /></button>
            <button onClick={() => { if (confirm("¿Borrar esta dirección?")) guardar(dirs.filter((x) => x.address !== d.address)); }} title="Borrar" className="w-8 h-8 rounded-lg flex items-center justify-center text-gray-400 hover:text-red-500 hover:bg-gray-50 shrink-0"><Trash2 className="w-4 h-4" /></button>
          </div>
          {editando === d.address && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {ETIQUETAS.map((l) => (
                <button key={l} onClick={() => ponerNombre(d.address, l)} className="text-xs font-bold px-3 py-1.5 rounded-full border whitespace-nowrap" style={d.label === l ? { background: `${primaryColor}14`, borderColor: primaryColor, color: primaryColor } : { borderColor: "#E5E7EB", color: "#4B5563" }}>{iconoDir(l)} {l}</button>
              ))}
              <div className="flex items-center gap-1.5 flex-1 min-w-[160px]">
                <input value={texto} onChange={(e) => setTexto(e.target.value.slice(0, 30))} placeholder="Otro nombre…" style={{ fontSize: 16 }} className="flex-1 min-w-0 rounded-lg border border-gray-200 px-2.5 py-1.5 outline-none focus:border-gray-400" />
                <button onClick={() => ponerNombre(d.address, texto.trim() || null)} className="w-8 h-8 rounded-lg flex items-center justify-center text-white shrink-0" style={{ background: primaryColor }} title="Guardar"><Check className="w-4 h-4" /></button>
              </div>
            </div>
          )}
        </div>
      ))}
      <p className="text-[11px] text-gray-400 text-center">Las direcciones nuevas se guardan solas al pedir con delivery. Al pagar las eliges con un toque.</p>
    </div>
  );
}

// ── Mis pedidos ─────────────────────────────────────────────────
function OrdersView({ tenant, primaryColor, onClose, products }: { tenant: StoreTenant; primaryColor: string; onClose: () => void; products: StoreProduct[] }) {
  const [orders, setOrders] = useState<MyOrder[] | null>(null);
  const addItem = useCartStore((s) => s.addItem);

  useEffect(() => {
    fetch(`/api/ecommerce/my-orders?restaurantId=${tenant.id}&limit=50`).then((r) => (r.ok ? r.json() : null)).then((d) => setOrders(d?.orders ?? [])).catch(() => setOrders([]));
  }, [tenant.id]);

  function reorder(o: MyOrder) {
    // "Volver a pedir" re-agrega usando SIEMPRE los precios ACTUALES de la carta (ver reordenar).
    registrarActividad(tenant.id, "repetir_pedido", { desde: "mis_pedidos" });
    const r = reordenar(o.items, products, addItem);
    if (r.agregados) { toast.success(r.omitidos ? `Productos agregados (${r.omitidos} ya no disponibles)` : "Productos agregados al carrito"); onClose(); }
    else toast.error("Esos productos ya no están disponibles");
  }

  if (orders === null) return <p className="text-sm text-gray-400">Cargando…</p>;
  if (orders.length === 0) return <p className="text-sm text-gray-400 text-center py-8">Aún no tienes pedidos en este local.</p>;

  return (
    <div className="flex flex-col gap-3">
      {orders.map((o) => (
        <div
          key={o.id}
          role="button"
          tabIndex={0}
          onClick={() => { window.location.href = `/pedido/${o.id}`; }}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); window.location.href = `/pedido/${o.id}`; } }}
          className="bg-white rounded-2xl border border-gray-100 p-4 text-left w-full cursor-pointer hover:border-gray-200 hover:shadow-sm transition active:scale-[0.99]"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-black text-gray-900 text-sm">#{o.orderNumber ?? o.id.slice(-5)}</span>
            <span className="text-[11px] font-bold text-white px-2 py-0.5 rounded-full" style={{ background: o.status === "CANCELLED" ? "#ef4444" : primaryColor }}>{STATUS_LABEL[o.status] || o.status}</span>
          </div>
          <p className="text-xs text-gray-400 mt-1">{new Date(o.createdAt).toLocaleString("es-CL", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })} · {o.orderType === "DELIVERY" ? "Delivery" : "Retiro"}</p>
          <div className="mt-2 text-sm text-gray-600">
            {(Array.isArray(o.items) ? o.items : []).slice(0, 4).map((it, i) => <p key={i} className="truncate">{it.quantity}× {it.name || it.dishName}</p>)}
          </div>
          <div className="flex items-center justify-between mt-3 pt-3 border-t border-gray-100">
            <span className="font-black text-gray-900">{clp(o.total)}</span>
            <button onClick={(e) => { e.stopPropagation(); reorder(o); }} className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1.5 rounded-lg text-white whitespace-nowrap" style={{ background: primaryColor }}><RotateCcw className="w-3.5 h-3.5" /> Volver a pedir</button>
          </div>
        </div>
      ))}
    </div>
  );
}

// ── Mis favoritos ───────────────────────────────────────────────
function FavoritesView({ tenant, primaryColor }: { tenant: StoreTenant; primaryColor: string }) {
  const [favs, setFavs] = useState<{ id: string; name: string; price: number; photos: string[]; restaurantId: string }[] | null>(null);

  useEffect(() => {
    registrarActividad(tenant.id, "favoritos_ver");
    fetch("/api/qr/favorites").then((r) => (r.ok ? r.json() : null)).then((d) => {
      const list = (d?.favorites ?? []).map((f: { dish: any }) => f.dish).filter((x: any) => x && x.restaurantId === tenant.id);
      setFavs(list);
    }).catch(() => setFavs([]));
  }, [tenant.id]);

  async function unfav(dishId: string) {
    await fetch(`/api/qr/favorites?dishId=${encodeURIComponent(dishId)}`, { method: "DELETE" }).catch(() => {});
    setFavs((f) => (f ? f.filter((d) => d.id !== dishId) : f));
  }

  if (favs === null) return <p className="text-sm text-gray-400">Cargando…</p>;
  if (favs.length === 0) return <p className="text-sm text-gray-400 text-center py-8">Aún no tienes favoritos. Toca el <Heart size={14} className="inline align-middle" /> en un producto para guardarlo.</p>;

  return (
    <div className="flex flex-col gap-3">
      {favs.map((d) => (
        <div key={d.id} className="bg-white rounded-2xl border border-gray-100 p-3 flex items-center gap-3">
          {d.photos?.[0] ? <img src={d.photos[0]} alt={d.name} className="w-14 h-14 rounded-xl object-cover shrink-0" /> : <div className="w-14 h-14 rounded-xl bg-gray-100 shrink-0" />}
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-gray-900 truncate">{d.name}</p>
            <p className="text-sm font-black" style={{ color: primaryColor }}>{clp(d.price)}</p>
          </div>
          <button onClick={() => unfav(d.id)} title="Quitar de favoritos" className="shrink-0"><Heart className="w-5 h-5" fill={primaryColor} color={primaryColor} /></button>
        </div>
      ))}
    </div>
  );
}

// ── Contáctanos (incluye redes sociales) ────────────────────────
function ContactView({ tenant, primaryColor }: { tenant: StoreTenant; primaryColor: string }) {
  const wa = (tenant.whatsapp || tenant.phone || "").replace(/\D/g, "");
  const email = tenant.contactEmail;
  const ig = tenant.instagram?.trim();
  const igUrl = ig ? (ig.startsWith("http") ? ig : `https://instagram.com/${ig.replace(/^@/, "")}`) : null;
  const web = tenant.website?.trim();
  const webUrl = web ? (web.startsWith("http") ? web : `https://${web}`) : null;
  const nothing = !wa && !email && !igUrl && !webUrl;
  return (
    <div className="flex flex-col gap-3">
      {wa ? (
        <a href={`https://wa.me/${wa}`} target="_blank" rel="noopener noreferrer" className="bg-white rounded-2xl border border-gray-100 p-4 flex items-center gap-3 hover:bg-gray-50">
          <MessageCircle className="w-6 h-6 text-green-500 shrink-0" />
          <div className="min-w-0"><p className="text-sm font-black text-gray-900">WhatsApp</p><p className="text-xs text-gray-400">{tenant.whatsapp || tenant.phone}</p></div>
        </a>
      ) : null}
      {email ? (
        <a href={`mailto:${email}`} className="bg-white rounded-2xl border border-gray-100 p-4 flex items-center gap-3 hover:bg-gray-50">
          <Mail className="w-6 h-6 shrink-0" style={{ color: primaryColor }} />
          <div className="min-w-0"><p className="text-sm font-black text-gray-900">Correo</p><p className="text-xs text-gray-400 truncate">{email}</p></div>
        </a>
      ) : null}
      {igUrl ? (
        <a href={igUrl} target="_blank" rel="noopener noreferrer" className="bg-white rounded-2xl border border-gray-100 p-4 flex items-center gap-3 hover:bg-gray-50">
          <Camera className="w-6 h-6 text-pink-500 shrink-0" />
          <div className="min-w-0"><p className="text-sm font-black text-gray-900">Instagram</p><p className="text-xs text-gray-400 truncate">{ig}</p></div>
        </a>
      ) : null}
      {webUrl ? (
        <a href={webUrl} onClick={alSaltarConGid} target="_blank" rel="noopener noreferrer" className="bg-white rounded-2xl border border-gray-100 p-4 flex items-center gap-3 hover:bg-gray-50">
          <Globe className="w-6 h-6 shrink-0" style={{ color: primaryColor }} />
          <div className="min-w-0"><p className="text-sm font-black text-gray-900">Sitio web</p><p className="text-xs text-gray-400 truncate">{web}</p></div>
        </a>
      ) : null}
      {nothing && <p className="text-sm text-gray-400 text-center py-8">El local aún no cargó sus datos de contacto.</p>}
    </div>
  );
}

// ── Redes sociales ──────────────────────────────────────────────
function SocialView({ tenant, primaryColor }: { tenant: StoreTenant; primaryColor: string }) {
  const ig = tenant.instagram?.trim();
  const igUrl = ig ? (ig.startsWith("http") ? ig : `https://instagram.com/${ig.replace(/^@/, "")}`) : null;
  const web = tenant.website?.trim();
  const webUrl = web ? (web.startsWith("http") ? web : `https://${web}`) : null;
  return (
    <div className="flex flex-col gap-3">
      {igUrl && (
        <a href={igUrl} target="_blank" rel="noopener noreferrer" className="bg-white rounded-2xl border border-gray-100 p-4 flex items-center gap-3 hover:bg-gray-50">
          <Camera className="w-6 h-6 text-pink-500 shrink-0" />
          <div className="min-w-0"><p className="text-sm font-black text-gray-900">Instagram</p><p className="text-xs text-gray-400 truncate">{ig}</p></div>
        </a>
      )}
      {webUrl && (
        <a href={webUrl} onClick={alSaltarConGid} target="_blank" rel="noopener noreferrer" className="bg-white rounded-2xl border border-gray-100 p-4 flex items-center gap-3 hover:bg-gray-50">
          <Globe className="w-6 h-6 shrink-0" style={{ color: primaryColor }} />
          <div className="min-w-0"><p className="text-sm font-black text-gray-900">Sitio web</p><p className="text-xs text-gray-400 truncate">{web}</p></div>
        </a>
      )}
      {!igUrl && !webUrl && <p className="text-sm text-gray-400 text-center py-8">El local aún no cargó sus redes sociales.</p>}
    </div>
  );
}
