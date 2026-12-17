"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowUpRight, Settings, Save, Palette, CreditCard, StickyNote, ConciergeBell, Truck, UtensilsCrossed, Store, Package, Bike, Bell, Heart, Globe, BarChart3, Mail, Image as ImageIcon, Upload, X as XIcon, Clock, CalendarClock, Search, ShieldCheck, Star } from "lucide-react";
import { toast } from "sonner";
import { useSessionContext } from "@/lib/admin/SessionContext";
import { parseStoreConfig, type EcommerceStoreConfig } from "@/lib/ecommerce/store-config";
import MetaCapiToken from "@/components/ecommerce/MetaCapiToken";
import StoreDesignPreview from "@/components/ecommerce/StoreDesignPreview";
import { STORE_FONTS, BG_VEILS } from "@/lib/ecommerce/storeFonts";
import ImpresionConfig from "@/components/ecommerce/ImpresionConfig";
import HorarioEditor from "@/components/ecommerce/HorarioEditor";
import CierresEditor from "@/components/ecommerce/CierresEditor";
import EncuestaSatisfaccion from "@/components/ecommerce/EncuestaSatisfaccion";
import { useUiVersion } from "@/lib/admin/uiVersion";
import { V2Styles } from "@/components/v2/ui";
import CargaQC from "@/components/v2/CargaQC";

const F = "var(--font-display)";
const FB = "var(--font-body)";
const ACCENT = "#FEAC01";

// Bloques de 5 minutos para los tiempos de entrega. Mismos valores que el
// selector inline del POS (PosTiemposInline). Delifast lee este dato, así que
// debe ser un número de minutos, no texto libre ni un rango.
const WAIT_PRESETS = ["", "5", "10", "15", "20", "25", "30", "35", "40", "45", "50", "55", "60", "65", "70", "75", "80", "85", "90"];

const PAY_LABELS: Record<string, { label: string; hint: string }> = {
  webpay: { label: "Webpay", hint: "Pago online con tarjeta" },
  flow: { label: "Flow", hint: "Pago online (tarjetas, transferencia)" },
  mercadopago: { label: "MercadoPago", hint: "Pago online con MercadoPago" },
  tuu: { label: "TUU", hint: "Pago online con tarjeta" },
  efectivo: { label: "Efectivo", hint: "Paga al recibir/retirar" },
  transferencia: { label: "Transferencia", hint: "Coordina la transferencia" },
  tarjeta: { label: "Tarjeta", hint: "Con tarjeta al recibir" },
};

export default function EcommerceConfiguracionPage() {
  const session = useSessionContext();
  const restaurantId = session?.selectedRestaurantId;
  const [cfg, setCfg] = useState<EcommerceStoreConfig>(() => parseStoreConfig(null));
  const [allMethods, setAllMethods] = useState<string[]>(["webpay", "efectivo", "transferencia", "tarjeta"]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  type TabId = "tienda" | "horario" | "pagos" | "pedidos" | "avisos" | "web" | "tiempos" | "encuesta" | "diseno";
  const TABS_OK: TabId[] = ["tienda", "horario", "pagos", "pedidos", "avisos", "web", "tiempos", "encuesta"];
  // Diseño nuevo (dic 2026): 4 pestañas (Tienda, Diseño, Pedidos, Web) + Delivery y Acompañamientos. Horario, pagos,
  // avisos y encuesta viven en su propio lugar (Configuración › Horarios / Métodos de pago / Notificaciones y
  // Tienda online › Encuesta); la marca y quién prepara, en Configuración › Sucursales y marcas.
  // Las direcciones viejas (?tab=…) llevan a su nuevo lugar.
  const V2_IR: Partial<Record<string, string>> = { horario: "/panel/configuracion/horarios", pagos: "/panel/configuracion/pagos", avisos: "/panel/notificaciones", encuesta: "/panel/ecommerce/encuesta" };
  const V2_TAB: Partial<Record<string, TabId>> = { tienda: "tienda", tiempos: "tienda", diseno: "diseno", pedidos: "pedidos", web: "web" };
  const ui = useUiVersion();
  const [tab, setTabSt] = useState<TabId>("tienda");
  // Cada pestaña con su dirección (?tab=). «Encuesta de satisfacción» solo existe en el diseño nuevo.
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("tab") as TabId | null;
    if (ui === "v2") {
      if (t && V2_IR[t]) { window.location.replace(V2_IR[t]!); return; }
      const n = t ? V2_TAB[t] : undefined;
      if (n) { setTabSt(n); if (n !== t) setTab(n); }
      return;
    }
    if (t && TABS_OK.includes(t) && t !== "encuesta") setTabSt(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ui]);
  const setTab = (t: TabId) => {
    setTabSt(t);
    const u = new URL(window.location.href);
    if (t === "tienda") u.searchParams.delete("tab"); else u.searchParams.set("tab", t);
    window.history.replaceState(null, "", u);
  };
  /** ¿Se ve esta sección? `v1`: su pestaña en el diseño anterior (igual que siempre); `v2`: en el nuevo (null = vive en otro lugar). */
  const en = (v1: TabId, v2: TabId | null) => (ui === "v2" ? v2 !== null && tab === v2 : tab === v1);
  const surveyGuardada = useCallback((survey: EcommerceStoreConfig["survey"]) => setCfg((c) => ({ ...c, survey })), []);
  const [pushState, setPushState] = useState<"unknown" | "unsupported" | "denied" | "inactive" | "active">("unknown");
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [uploadingFav, setUploadingFav] = useState(false);
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const [uploadingBg, setUploadingBg] = useState(false);
  // Locales del dueño (para elegir qué POS prepara los pedidos de esta marca).
  const [ownerRestaurants, setOwnerRestaurants] = useState<{ id: string; name: string; branchName?: string | null }[]>([]);
  useEffect(() => {
    let alive = true;
    fetch("/api/panel/me").then((r) => (r.ok ? r.json() : null)).then((d) => {
      if (alive && Array.isArray(d?.restaurants)) setOwnerRestaurants(d.restaurants.map((r: { id: string; name: string; branchName?: string | null }) => ({ id: r.id, name: r.name, branchName: r.branchName })));
    }).catch(() => {});
    return () => { alive = false; };
  }, []);

  // Estado inicial de las notificaciones push (suscripción del dispositivo).
  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator) || !("PushManager" in window)) { setPushState("unsupported"); return; }
    navigator.serviceWorker.getRegistration("/sw-orders.js")
      .then((reg) => reg?.pushManager.getSubscription())
      .then((sub) => setPushState(sub ? "active" : "inactive"))
      .catch(() => setPushState("inactive"));
  }, []);

  async function subscribePush() {
    if (!restaurantId) return;
    try {
      const reg = await navigator.serviceWorker.register("/sw-orders.js");
      await navigator.serviceWorker.ready;
      const perm = await Notification.requestPermission();
      if (perm !== "granted") { setPushState("denied"); return; }
      let sub = await reg.pushManager.getSubscription();
      if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!) });
      await fetch("/api/panel/push/subscribe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId, subscription: sub.toJSON() }) });
      setPushState("active");
      toast.success("Notificaciones activadas");
    } catch { setPushState("inactive"); toast.error("No se pudieron activar las notificaciones"); }
  }
  async function unsubscribePush() {
    try {
      const reg = await navigator.serviceWorker.getRegistration("/sw-orders.js");
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await fetch("/api/panel/push/subscribe", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) });
        await sub.unsubscribe();
      }
      setPushState("inactive");
      toast.success("Notificaciones desactivadas");
    } catch { setPushState("inactive"); }
  }

  useEffect(() => {
    if (!restaurantId) return;
    setLoading(true);
    fetch(`/api/panel/ecommerce/settings?restaurantId=${restaurantId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d) { setCfg(d.config); if (d.allMethods) setAllMethods(d.allMethods); } })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [restaurantId]);

  const patch = (p: Partial<EcommerceStoreConfig>) => setCfg((c) => ({ ...c, ...p }));

  async function uploadStoreLogo(file: File) {
    setUploadingLogo(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("folder", "logos");
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d.url) { toast.error(d.error || "No se pudo subir el logo"); setUploadingLogo(false); return; }
      patch({ storeLogoUrl: d.url });
      toast.success("Logo subido — recuerda Guardar");
    } catch { toast.error("Error de conexión"); }
    setUploadingLogo(false);
  }

  async function uploadFavicon(file: File) {
    setUploadingFav(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("folder", "favicons");
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d.url) { toast.error(d.error || "No se pudo subir el favicon"); setUploadingFav(false); return; }
      patch({ faviconUrl: d.url });
      toast.success("Favicon subido — recuerda Guardar");
    } catch { toast.error("Error de conexión"); }
    setUploadingFav(false);
  }

  async function uploadBanner(file: File) {
    setUploadingBanner(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("folder", "banners");
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d.url) { toast.error(d.error || "No se pudo subir el banner"); setUploadingBanner(false); return; }
      patch({ bannerUrl: d.url });
      toast.success("Banner subido — recuerda Guardar");
    } catch { toast.error("Error de conexión"); }
    setUploadingBanner(false);
  }
  async function uploadBg(file: File) {
    setUploadingBg(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("folder", "banners");
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d.url) { toast.error(d.error || "No se pudo subir la foto"); setUploadingBg(false); return; }
      patch({ pageBgImageUrl: d.url });
      toast.success("Foto subida — recuerda Guardar");
    } catch { toast.error("Error de conexión"); }
    setUploadingBg(false);
  }
  const togglePay = (m: string) => setCfg((c) => ({ ...c, paymentMethods: c.paymentMethods.includes(m) ? c.paymentMethods.filter((x) => x !== m) : [...c.paymentMethods, m] }));

  async function save() {
    if (!restaurantId) return;
    setSaving(true);
    try {
      const res = await fetch("/api/panel/ecommerce/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId, config: cfg }) });
      const data = await res.json();
      if (!res.ok) { toast.error(data.error || "Error al guardar"); setSaving(false); return; }
      setCfg(data.config);
      toast.success("Configuración guardada");
    } catch { toast.error("Error de conexión"); }
    setSaving(false);
  }

  return (
    <div className="q qcfg">
      <V2Styles />
      <style>{CFG_CSS}</style>
      <Link href="/panel/ecommerce" className="qcfg-back"><ArrowLeft size={14} /> Tienda online</Link>
      <div className="q-hd" style={{ marginBottom: 14 }}>
        <div>
          <h1>Configuración de la tienda</h1>
          <p className="q-lead">Cómo se ve tu tienda, cómo te pagan y cómo recibes los pedidos.</p>
        </div>
      </div>

      {/* Tabs */}
      {!loading && (
        <div className="qcfg-tabs">
          {ui === "v2" ? (<>
          <TabChip active={tab === "tienda"} onClick={() => setTab("tienda")} icon={Store} label="Tienda" />
          <TabChip active={tab === "diseno"} onClick={() => setTab("diseno")} icon={Palette} label="Diseño" />
          <TabChip active={tab === "pedidos"} onClick={() => setTab("pedidos")} icon={ConciergeBell} label="Pedidos" />
          <TabChip active={tab === "web"} onClick={() => setTab("web")} icon={Globe} label="Web" />
          </>) : (<>
          <TabChip active={tab === "tienda"} onClick={() => setTab("tienda")} icon={Store} label="Tienda" />
          <TabChip active={tab === "horario"} onClick={() => setTab("horario")} icon={Clock} label="Horario" />
          <TabChip active={tab === "tiempos"} onClick={() => setTab("tiempos")} icon={Truck} label="Tiempos" />
          <TabChip active={tab === "pagos"} onClick={() => setTab("pagos")} icon={CreditCard} label="Pagos" />
          <TabChip active={tab === "pedidos"} onClick={() => setTab("pedidos")} icon={ConciergeBell} label="Pedidos" />
          <TabChip active={tab === "avisos"} onClick={() => setTab("avisos")} icon={Bell} label="Avisos" />
          <TabChip active={tab === "web"} onClick={() => setTab("web")} icon={Globe} label="Web y marca" />
          </>)}
          <TabLink href="/panel/ecommerce/delivery" icon={Truck} label="Delivery" />
          {/* Acompañamientos pasó a Mi carta en el diseño nuevo (dueño, dic 2026). */}
          {ui !== "v2" && <TabLink href="/panel/ecommerce/acompanamientos" icon={UtensilsCrossed} label="Acompañamientos" />}
        </div>
      )}

      {loading ? (
        <CargaQC enLinea />
      ) : (
        <div className={en("tienda", "diseno") ? "qcfg-grid" : undefined} style={{ display: "flex", flexDirection: "column", gap: 14, marginTop: 16 }}>
          {/* Vista previa en vivo (en computador queda fija a la derecha mientras se ajusta) */}
          {en("tienda", "diseno") && (
          <section className="qcfg-prev" style={{ ...card, padding: "16px 14px 18px" }}>
            <p style={{ fontFamily: F, fontSize: "0.82rem", fontWeight: 700, color: "var(--adm-text)", margin: "0 0 2px", textAlign: "center" }}>Así se ve tu tienda</p>
            <p style={{ fontFamily: FB, fontSize: "0.72rem", color: "var(--adm-text3)", margin: "0 0 12px", textAlign: "center" }}>Cambia en vivo. Recuerda Guardar.</p>
            <StoreDesignPreview
              cfg={cfg}
              nombre={(session as any)?.restaurant?.name ?? "Tu local"}
              logoUrl={cfg.storeLogoUrl ?? (session as any)?.restaurant?.logoUrl ?? null}
            />
          </section>
          )}
          {/* Tipos de entrega */}
          {en("tienda", "tienda") && (
          <section style={card}>
            <SectionTitle icon={Store} title="Tipos de entrega" sub="Elige qué formas de recibir el pedido aceptas en tu tienda online." />
            <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 12 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 14px", borderRadius: 12, background: "var(--adm-hover)", border: "1px solid var(--adm-card-border)" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <Package size={18} color={ACCENT} />
                  <div>
                    <p style={{ fontFamily: F, fontSize: "0.85rem", fontWeight: 700, color: "var(--adm-text)", margin: 0 }}>Retiro en local</p>
                    <p style={{ fontFamily: FB, fontSize: "0.72rem", color: "var(--adm-text3)", margin: "1px 0 0" }}>El cliente pasa a retirar el pedido.</p>
                  </div>
                </div>
                <Toggle on={cfg.pickupEnabled} onClick={() => patch({ pickupEnabled: !cfg.pickupEnabled })} />
              </div>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 14px", borderRadius: 12, background: "var(--adm-hover)", border: "1px solid var(--adm-card-border)" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <Bike size={18} color={ACCENT} />
                  <div>
                    <p style={{ fontFamily: F, fontSize: "0.85rem", fontWeight: 700, color: "var(--adm-text)", margin: 0 }}>Delivery</p>
                    <p style={{ fontFamily: FB, fontSize: "0.72rem", color: "var(--adm-text3)", margin: "1px 0 0" }}>Envío a domicilio según tus zonas.</p>
                  </div>
                </div>
                <Toggle on={cfg.deliveryEnabled} onClick={() => patch({ deliveryEnabled: !cfg.deliveryEnabled })} />
              </div>
              {!cfg.pickupEnabled && !cfg.deliveryEnabled && <p style={{ fontFamily: FB, fontSize: "0.76rem", color: "#ef4444", margin: 0 }}>Debes aceptar al menos retiro o delivery.</p>}
            </div>

            {(cfg.pickupEnabled || cfg.deliveryEnabled) && (
              <div style={{ marginTop: 14, paddingTop: 14, borderTop: "1px solid var(--adm-card-border)", display: "flex", flexDirection: "column", gap: 10 }}>
                <p style={{ fontFamily: F, fontSize: "0.8rem", fontWeight: 800, color: "var(--adm-text)", margin: 0 }}>Mínimo de compra</p>
                {cfg.pickupEnabled && <MinField label="Retiro" value={cfg.minOrderPickup} onChange={(n) => patch({ minOrderPickup: n })} />}
                {cfg.deliveryEnabled && <MinField label="Delivery" value={cfg.minOrderDelivery} onChange={(n) => patch({ minOrderDelivery: n })} />}
                <p style={{ fontFamily: FB, fontSize: "0.72rem", color: "var(--adm-text3)", margin: 0 }}>Deja en 0 para no exigir mínimo. En delivery, la zona puede tener su propio mínimo (se aplica el mayor).</p>
              </div>
            )}
          </section>
          )}

          {/* Dominio propio */}
          {en("web", "web") && (
          <section style={card}>
            <SectionTitle icon={Globe} title="Dominio propio" sub="Conecta tu propio dominio para que tu tienda se vea en él con URLs limpias (ej: haruna.cl/checkout)." />
            <div style={{ marginTop: 12 }}>
              <input
                value={cfg.customDomain ?? ""}
                onChange={(e) => patch({ customDomain: e.target.value.trim() || null })}
                placeholder="haruna.cl"
                autoCapitalize="off" autoCorrect="off" spellCheck={false}
                style={{ width: "100%", padding: "10px 12px", background: "var(--adm-input, var(--adm-card))", border: "1px solid var(--adm-input-border, var(--adm-card-border))", borderRadius: 8, color: "var(--adm-text)", fontFamily: "monospace", fontSize: "0.86rem", outline: "none", boxSizing: "border-box" }}
              />
              <p style={{ fontFamily: FB, fontSize: "0.72rem", color: "var(--adm-text3)", margin: "8px 0 0", lineHeight: 1.5 }}>
                Escribe solo el dominio, sin "https://" ni "www" (ej: <b>haruna.cl</b>). Además debes: (1) agregar el dominio a este proyecto en Vercel y (2) en tu proveedor DNS apuntarlo a Vercel — registro <b>A</b> <code>@</code> → <code>76.76.21.21</code> y <b>CNAME</b> <code>www</code> → <code>cname.vercel-dns.com</code>. Déjalo vacío para usar el dominio de quierocomer.
              </p>
            </div>
          </section>
          )}

          {/* Marca multisucursal */}
          {en("web", null) && (
          <section style={card}>
            <SectionTitle icon={Store} title="Marca multisucursal" sub="Si tienes varias sucursales, usa el MISMO identificador de marca en todas. Tus clientes entran a una página de marca y se les asigna la sucursal más cercana." />
            <div style={{ marginTop: 12, display: "grid", gap: 12 }}>
              <div>
                <label style={{ fontFamily: FB, fontSize: "0.72rem", fontWeight: 700, color: "var(--adm-text3)" }}>Identificador de marca (igual en todas las sucursales)</label>
                <input
                  value={cfg.brandSlug ?? ""}
                  onChange={(e) => patch({ brandSlug: e.target.value.trim().toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "") || null })}
                  placeholder="hand-roll"
                  autoCapitalize="off" autoCorrect="off" spellCheck={false}
                  style={{ width: "100%", padding: "10px 12px", marginTop: 4, background: "var(--adm-input, var(--adm-card))", border: "1px solid var(--adm-input-border, var(--adm-card-border))", borderRadius: 8, color: "var(--adm-text)", fontFamily: "monospace", fontSize: "0.86rem", outline: "none", boxSizing: "border-box" }}
                />
                {cfg.brandSlug && <p style={{ fontFamily: FB, fontSize: "0.72rem", color: "var(--adm-text3)", margin: "6px 0 0" }}>Página de marca: <b>quierocomer.com/ecommerce/marca/{cfg.brandSlug}</b></p>}
              </div>
              <div>
                <label style={{ fontFamily: FB, fontSize: "0.72rem", fontWeight: 700, color: "var(--adm-text3)" }}>Nombre de esta sucursal</label>
                <input
                  value={cfg.branchName ?? ""}
                  onChange={(e) => patch({ branchName: e.target.value || null })}
                  placeholder="Ej: Providencia"
                  style={{ width: "100%", padding: "10px 12px", marginTop: 4, background: "var(--adm-input, var(--adm-card))", border: "1px solid var(--adm-input-border, var(--adm-card-border))", borderRadius: 8, color: "var(--adm-text)", fontSize: "0.86rem", outline: "none", boxSizing: "border-box" }}
                />
              </div>
              <p style={{ fontFamily: FB, fontSize: "0.72rem", color: "var(--adm-text3)", margin: 0, lineHeight: 1.5 }}>
                Déjalo vacío si tienes un solo local. La asignación por cercanía usa la ubicación del local (configúrala en <b>Delivery → origen</b>).
              </p>

              {/* Sucursal oculta */}
              {cfg.brandSlug && (
                <div style={{ marginTop: 14, padding: "12px 14px", borderRadius: 10, background: "var(--adm-hover)", border: "1px solid var(--adm-card-border)" }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
                    <div>
                      <div style={{ fontFamily: F, fontSize: "0.84rem", fontWeight: 700, color: "var(--adm-text)" }}>Sucursal oculta</div>
                      <div style={{ fontFamily: FB, fontSize: "0.72rem", color: "var(--adm-text3)", marginTop: 2, lineHeight: 1.45 }}>
                        No aparece en el selector de sucursales, mapa ni buscador. Sigue funcionando por URL directa y recibe pedidos normalmente.
                      </div>
                    </div>
                    <Toggle on={cfg.hiddenBranch} onClick={() => patch({ hiddenBranch: !cfg.hiddenBranch })} />
                  </div>
                </div>
              )}
            </div>
          </section>
          )}

          {/* Punto de venta que prepara los pedidos (ruteo por marca) */}
          {en("web", null) && ownerRestaurants.length > 1 && (
          <section style={card}>
            <SectionTitle icon={Store} title="Punto de venta que prepara los pedidos" sub="Elige en qué local se cocinan y despachan los pedidos de ecommerce de esta marca. Si eliges otro local, sus pedidos aparecerán en el POS de ese local con un distintivo de esta marca. No afecta las mesas." />
            <div style={{ marginTop: 12 }}>
              <select
                value={cfg.fulfillmentRestaurantId ?? (restaurantId ?? "")}
                onChange={(e) => patch({ fulfillmentRestaurantId: (!e.target.value || e.target.value === restaurantId) ? null : e.target.value })}
                style={{ width: "100%", padding: "10px 12px", background: "var(--adm-input)", border: "1px solid var(--adm-input-border)", borderRadius: 8, fontFamily: FB, fontSize: "0.85rem", color: "var(--adm-text)", outline: "none", boxSizing: "border-box", cursor: "pointer" }}
              >
                <option value={restaurantId ?? ""}>Este local (por defecto)</option>
                {ownerRestaurants.filter((r) => r.id !== restaurantId).map((r) => (
                  <option key={r.id} value={r.id}>{r.branchName || r.name}</option>
                ))}
              </select>
            </div>
          </section>
          )}

          {/* Google Tag Manager */}
          {en("web", "web") && (
          <section style={card}>
            <SectionTitle icon={BarChart3} title="Google Tag Manager" sub="Mide el tráfico de tu tienda online. Pega el ID de tu contenedor (formato GTM-XXXXXX)." />
            <div style={{ marginTop: 12 }}>
              <input
                value={cfg.gtmId ?? ""}
                onChange={(e) => patch({ gtmId: e.target.value.trim() ? e.target.value.trim().toUpperCase() : null })}
                placeholder="GTM-XXXXXX"
                autoCapitalize="off" autoCorrect="off" spellCheck={false}
                style={{ width: "100%", padding: "10px 12px", background: "var(--adm-input, var(--adm-card))", border: "1px solid var(--adm-input-border, var(--adm-card-border))", borderRadius: 8, color: "var(--adm-text)", fontFamily: "monospace", fontSize: "0.86rem", outline: "none", boxSizing: "border-box" }}
              />
              <p style={{ fontFamily: FB, fontSize: "0.72rem", color: "var(--adm-text3)", margin: "8px 0 0", lineHeight: 1.5 }}>
                Lo encuentras en tu cuenta de Google Tag Manager (Espacio de trabajo → arriba, junto al nombre del contenedor). El script se carga solo en tu tienda y checkout. Déjalo vacío para desactivarlo.
              </p>
            </div>
          </section>
          )}

          {/* Meta Pixel */}
          {en("web", "web") && (
          <section style={card}>
            <SectionTitle icon={BarChart3} title="Meta Pixel" sub="Conecta tu tienda con Facebook/Instagram Ads. Pega el ID de tu Pixel (solo números, ej: 1234567890123)." />
            <div style={{ display: "grid", gap: 14, marginTop: 12 }}>
              <div>
                <label style={{ fontFamily: FB, fontSize: "0.72rem", fontWeight: 700, color: "var(--adm-text3)", display: "block", marginBottom: 4 }}>ID del Pixel de Meta</label>
                <input
                  value={cfg.metaPixelId ?? ""}
                  onChange={(e) => patch({ metaPixelId: e.target.value.replace(/\D/g, "").slice(0, 20) || null })}
                  placeholder="1234567890123456"
                  maxLength={20}
                  inputMode="numeric"
                  autoCapitalize="off" autoCorrect="off" spellCheck={false}
                  style={{ width: "100%", padding: "10px 12px", background: "var(--adm-input, var(--adm-card))", border: "1px solid var(--adm-input-border, var(--adm-card-border))", borderRadius: 8, color: "var(--adm-text)", fontFamily: "monospace", fontSize: "0.86rem", outline: "none", boxSizing: "border-box" }}
                />
                <p style={{ fontFamily: FB, fontSize: "0.72rem", color: "var(--adm-text3)", margin: "8px 0 0", lineHeight: 1.5 }}>
                  Solo el número del Pixel, sin texto extra. Lo encuentras en Meta Business Suite → Administrador de eventos → tu Pixel. Activa el seguimiento de visitas, agregar al carrito, checkout y compras. Déjalo vacío para desactivarlo.
                </p>
              </div>
              {restaurantId && <MetaCapiToken restaurantId={restaurantId} />}
            </div>
          </section>
          )}

          {/* Colores de marca */}
          {en("tienda", "diseno") && (
          <section style={card}>
            <SectionTitle icon={Palette} title="Colores de marca" sub="Se aplican en tu tienda online (botones, precios, header y categorías)." />
            <div style={{ display: "flex", flexDirection: "column", gap: 12, marginTop: 12 }}>
              <ColorField label="Color principal" value={cfg.primaryColor} onChange={(v) => patch({ primaryColor: v })} />
              <ColorField label="Color del header (fondo del logo)" value={cfg.headerBgColor} onChange={(v) => patch({ headerBgColor: v })} />
              {cfg.theme !== "impact" && (
                <ColorField label="Color de fondo de la tienda" value={cfg.pageBgColor} onChange={(v) => patch({ pageBgColor: v })} />
              )}
              <ColorField label="Color de las categorías" value={cfg.categoryColor} onChange={(v) => patch({ categoryColor: v })} />
            </div>
          </section>
          )}

          {/* Tema de la tienda */}
          {en("tienda", "diseno") && (
          <section style={card}>
            <SectionTitle icon={Palette} title="Tema de la tienda" sub="El diseño con el que se ve tu tienda online." />
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10, marginTop: 12 }}>
              <ThemeOption
                active={cfg.theme === "base"}
                onClick={() => patch({ theme: "base" })}
                title="Base"
                desc="Claro y limpio."
                swatch={<div style={{ display: "flex", height: "100%" }}><div style={{ flex: 1, background: "#f7f7f8" }} /><div style={{ width: 26, background: cfg.primaryColor }} /></div>}
                accent={cfg.primaryColor}
              />
              <ThemeOption
                active={cfg.theme === "impact"}
                onClick={() => patch({ theme: "impact" })}
                title="Impact"
                desc="Oscuro, con fotos y acento de marca."
                swatch={<div style={{ display: "flex", height: "100%", background: "#111" }}><div style={{ flex: 1 }} /><div style={{ width: 26, background: cfg.primaryColor }} /></div>}
                accent={cfg.primaryColor}
              />
              <ThemeOption
                active={(cfg.theme ?? "modern") === "modern"}
                onClick={() => patch({ theme: "modern" })}
                title="Modern"
                desc="Premium, elegante y minimalista."
                swatch={<div style={{ display: "flex", height: "100%", background: "#f5f3ee" }}><div style={{ flex: 1 }} /><div style={{ width: 26, background: cfg.primaryColor }} /></div>}
                accent={cfg.primaryColor}
              />
            </div>
          </section>
          )}

          {/* Tipografía */}
          {en("tienda", "diseno") && (
          <section style={card}>
            <SectionTitle icon={Palette} title="Tipografía" sub={cfg.theme === "impact" ? "El tema Impact usa su propia letra. Cambia a Base o Modern para elegir otra." : "La letra de toda tu tienda: nombres, descripciones, precios y botones."} />
            {cfg.theme !== "impact" && (
              <>
                {/* eslint-disable-next-line @next/next/no-page-custom-font */}
                <link rel="stylesheet" href={`https://fonts.googleapis.com/css2?${STORE_FONTS.map((f) => "family=" + f.google).join("&")}&display=swap`} />
                <div className="qcfg-fonts">
                  {[{ id: null as string | null, label: "La del tema", desc: cfg.theme === "modern" ? "DM Sans" : "Inter", family: cfg.theme === "modern" ? "'DM Sans', Inter, sans-serif" : "Inter, sans-serif" }, ...STORE_FONTS].map((f) => {
                    const on = (cfg.storeFont ?? null) === f.id;
                    return (
                      <button key={f.id ?? "tema"} type="button" onClick={() => patch({ storeFont: f.id })} className={`qcfg-font${on ? " on" : ""}`} aria-pressed={on}>
                        <span style={{ fontFamily: f.family }} className="qcfg-font-aa">Gyozas $5.900</span>
                        <span className="qcfg-font-n">{f.label}</span>
                        <span className="qcfg-font-d">{f.desc}</span>
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </section>
          )}

          {/* Foto de fondo */}
          {en("tienda", "diseno") && (
          <section style={card}>
            <SectionTitle icon={ImageIcon} title="Foto de fondo" sub={cfg.theme === "impact" ? "El tema Impact tiene fondo oscuro fijo. Cambia a Base o Modern para usar una foto de fondo." : "Una foto detrás de tu carta (tu local, una textura, tu comida). Se cubre con un velo de tu color de fondo para que todo se lea bien."} />
            {cfg.theme !== "impact" && (
              <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 12 }}>
                <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
                  <div style={{ width: 96, height: 64, borderRadius: 10, border: "1px solid var(--adm-card-border)", background: cfg.pageBgImageUrl ? `center/cover url("${cfg.pageBgImageUrl}")` : "var(--adm-hover)", display: "grid", placeItems: "center", flex: "none" }}>
                    {!cfg.pageBgImageUrl && <ImageIcon size={18} color="var(--adm-text3)" />}
                  </div>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <label style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "9px 14px", borderRadius: 10, border: "1px solid var(--adm-card-border)", background: "var(--adm-card)", color: "var(--adm-text)", fontFamily: F, fontSize: "0.82rem", fontWeight: 700, cursor: uploadingBg ? "wait" : "pointer" }}>
                      <Upload size={15} /> {uploadingBg ? "Subiendo…" : cfg.pageBgImageUrl ? "Cambiar foto" : "Subir foto"}
                      <input type="file" accept="image/png,image/jpeg,image/webp" style={{ display: "none" }} disabled={uploadingBg}
                        onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadBg(f); e.currentTarget.value = ""; }} />
                    </label>
                    {cfg.pageBgImageUrl && (
                      <button type="button" onClick={() => patch({ pageBgImageUrl: null })} style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "9px 14px", borderRadius: 10, border: "1px solid var(--adm-card-border)", background: "transparent", color: "var(--adm-text2)", fontFamily: F, fontSize: "0.82rem", fontWeight: 700, cursor: "pointer" }}>
                        <XIcon size={15} /> Quitar
                      </button>
                    )}
                  </div>
                </div>
                {cfg.pageBgImageUrl && (
                  <div>
                    <p style={{ fontFamily: FB, fontSize: "0.72rem", fontWeight: 700, color: "var(--adm-text3)", margin: "0 0 6px" }}>Cuánto se ve la foto</p>
                    <div style={{ display: "inline-flex", gap: 6, flexWrap: "wrap" }}>
                      {BG_VEILS.map((v) => {
                        const on = Math.abs((cfg.pageBgImageVeil ?? 0.9) - v.value) < 0.01;
                        return <button key={v.id} type="button" onClick={() => patch({ pageBgImageVeil: v.value })} className={`qcfg-chip${on ? " on" : ""}`} aria-pressed={on}>{v.label}</button>;
                      })}
                    </div>
                  </div>
                )}
                <p style={{ fontFamily: FB, fontSize: "0.72rem", color: "var(--adm-text3)", margin: 0, lineHeight: 1.5 }}>Ideal: foto horizontal de unos 2000 px (JPG o WebP). Con «Suave» casi no compite con tus platos.</p>
              </div>
            )}
          </section>
          )}

          {/* Notificaciones de pedidos */}
          {en("avisos", null) && (
          <section style={card}>
            <SectionTitle icon={Bell} title="Notificaciones de pedidos" sub="Recibe un aviso en este dispositivo cuando llegue un pedido nuevo." />
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginTop: 12 }}>
              <span style={{ fontFamily: FB, fontSize: "0.82rem", color: pushState === "denied" ? "#ef4444" : "var(--adm-text2)" }}>
                {pushState === "active" ? "🔔 Activas en este dispositivo" : pushState === "denied" ? "🔕 Bloqueadas en el navegador" : pushState === "unsupported" ? "No compatible en este navegador" : "Desactivadas"}
              </span>
              {pushState !== "unsupported" && (
                <button
                  onClick={pushState === "active" ? unsubscribePush : subscribePush}
                  disabled={pushState === "denied"}
                  style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "9px 16px", borderRadius: 10, border: `1px solid ${pushState === "active" ? "#22c55e" : ACCENT}`, background: pushState === "active" ? "rgba(34,197,94,0.12)" : ACCENT, color: pushState === "active" ? "#22c55e" : "#fff", fontFamily: F, fontSize: "0.82rem", fontWeight: 800, cursor: pushState === "denied" ? "not-allowed" : "pointer", opacity: pushState === "denied" ? 0.5 : 1, flexShrink: 0 }}
                >
                  <Bell size={15} /> {pushState === "active" ? "Desactivar" : "Activar notificaciones"}
                </button>
              )}
            </div>
            {pushState === "denied" && <p style={{ fontFamily: FB, fontSize: "0.72rem", color: "var(--adm-text3)", margin: "8px 0 0" }}>Habilita las notificaciones para este sitio en la configuración del navegador y vuelve a intentar.</p>}
          </section>
          )}

          {/* Aviso de pedidos por correo */}
          {en("avisos", null) && (
          <section style={card}>
            <SectionTitle icon={Mail} title="Aviso de pedidos por correo" sub="Te enviamos un correo con los datos de cada pedido nuevo (cliente, monto, medio de pago, entrega)." />
            <div style={{ marginTop: 12 }}>
              <input
                value={cfg.orderNotifyEmail ?? ""}
                onChange={(e) => patch({ orderNotifyEmail: e.target.value.trim() || null })}
                placeholder="pedidos@tulocal.cl"
                inputMode="email" autoCapitalize="off" autoCorrect="off" spellCheck={false}
                style={{ width: "100%", padding: "10px 12px", background: "var(--adm-input, var(--adm-card))", border: "1px solid var(--adm-input-border, var(--adm-card-border))", borderRadius: 8, color: "var(--adm-text)", fontFamily: FB, fontSize: "0.86rem", outline: "none", boxSizing: "border-box" }}
              />
              <p style={{ fontFamily: FB, fontSize: "0.72rem", color: "var(--adm-text3)", margin: "8px 0 0", lineHeight: 1.5 }}>Déjalo vacío para no recibir correos. Es independiente de las notificaciones push de arriba.</p>
            </div>
          </section>
          )}

          {/* Logo de la tienda */}
          {en("web", "diseno") && (
          <section style={card}>
            <SectionTitle icon={ImageIcon} title="Logo de la tienda" sub="Logo que se muestra en tu tienda online. Si no subes uno, se usa el logo del local (el de Configuración general). Ideal: imagen cuadrada con fondo transparente (PNG)." />
            <div style={{ display: "flex", alignItems: "center", gap: 14, marginTop: 12 }}>
              <div style={{ width: 72, height: 72, borderRadius: 14, border: "1px solid var(--adm-card-border)", background: "var(--adm-card)", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden", flexShrink: 0 }}>
                {cfg.storeLogoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={cfg.storeLogoUrl} alt="Logo" style={{ width: "100%", height: "100%", objectFit: "contain" }} />
                ) : (
                  <ImageIcon size={26} color="var(--adm-text3)" />
                )}
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <label style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "9px 14px", borderRadius: 10, border: "1px solid var(--adm-card-border)", background: "var(--adm-card)", color: "var(--adm-text)", fontFamily: F, fontSize: "0.82rem", fontWeight: 700, cursor: uploadingLogo ? "wait" : "pointer" }}>
                  <Upload size={15} /> {uploadingLogo ? "Subiendo…" : cfg.storeLogoUrl ? "Cambiar" : "Subir logo"}
                  <input type="file" accept="image/png,image/jpeg,image/webp" style={{ display: "none" }} disabled={uploadingLogo}
                    onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadStoreLogo(f); e.currentTarget.value = ""; }} />
                </label>
                {cfg.storeLogoUrl && (
                  <button onClick={() => patch({ storeLogoUrl: null })} style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "9px 14px", borderRadius: 10, border: "1px solid var(--adm-card-border)", background: "transparent", color: "var(--adm-text2)", fontFamily: F, fontSize: "0.82rem", fontWeight: 700, cursor: "pointer" }}>
                    <XIcon size={15} /> Quitar
                  </button>
                )}
              </div>
            </div>
            {!cfg.storeLogoUrl && <p style={{ fontFamily: FB, fontSize: "0.72rem", color: "var(--adm-text3)", margin: "10px 0 0", lineHeight: 1.5 }}>Usando el logo del local por defecto.</p>}
          </section>
          )}

          {/* SEO en Google */}
          {en("web", "web") && (
          <section style={card}>
            <SectionTitle icon={Search} title="SEO en Google" sub="Lo que aparece en los resultados de búsqueda (título, descripción y favicon del sitio)." />
            <div style={{ display: "grid", gap: 14, marginTop: 12 }}>
              <div>
                <label style={{ fontFamily: FB, fontSize: "0.72rem", fontWeight: 700, color: "var(--adm-text3)", display: "block", marginBottom: 4 }}>Título de la página</label>
                <input
                  value={cfg.pageTitle ?? ""}
                  onChange={(e) => patch({ pageTitle: e.target.value || null })}
                  placeholder={`${(session as any)?.restaurant?.name ?? "Tu Local"} · Pedir online`}
                  maxLength={120}
                  style={{ width: "100%", padding: "10px 12px", background: "var(--adm-input, var(--adm-card))", border: "1px solid var(--adm-input-border, var(--adm-card-border))", borderRadius: 8, color: "var(--adm-text)", fontFamily: FB, fontSize: "0.86rem", outline: "none", boxSizing: "border-box" }}
                />
                <p style={{ fontFamily: FB, fontSize: "0.72rem", color: "var(--adm-text3)", margin: "5px 0 0", lineHeight: 1.5 }}>
                  Máx. 60 caracteres para que no se corte en Google. Déjalo vacío para usar el valor por defecto.
                </p>
              </div>
              <div>
                <label style={{ fontFamily: FB, fontSize: "0.72rem", fontWeight: 700, color: "var(--adm-text3)", display: "block", marginBottom: 4 }}>Meta descripción</label>
                <textarea
                  value={cfg.metaDescription ?? ""}
                  onChange={(e) => patch({ metaDescription: e.target.value || null })}
                  placeholder={`Haz tu pedido en ${(session as any)?.restaurant?.name ?? "tu local"}. Rápido y fácil.`}
                  maxLength={300}
                  rows={3}
                  style={{ width: "100%", padding: "10px 12px", background: "var(--adm-input, var(--adm-card))", border: "1px solid var(--adm-input-border, var(--adm-card-border))", borderRadius: 8, color: "var(--adm-text)", fontFamily: FB, fontSize: "0.86rem", outline: "none", boxSizing: "border-box", resize: "vertical" }}
                />
                <p style={{ fontFamily: FB, fontSize: "0.72rem", color: "var(--adm-text3)", margin: "5px 0 0", lineHeight: 1.5 }}>
                  Máx. 160 caracteres recomendados. Aparece bajo el título en Google. Déjalo vacío para usar el valor por defecto.
                </p>
              </div>
              {/* Preview Google */}
              <div style={{ borderRadius: 10, border: "1px solid var(--adm-card-border)", padding: "12px 14px", background: "var(--adm-hover)" }}>
                <p style={{ fontFamily: FB, fontSize: "0.68rem", color: "var(--adm-text3)", margin: "0 0 6px", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5 }}>Preview Google</p>
                <p style={{ fontFamily: FB, fontSize: "0.9rem", fontWeight: 700, color: "#1a0dab", margin: "0 0 2px", lineHeight: 1.3 }}>
                  {cfg.pageTitle || `${(session as any)?.restaurant?.name ?? "Tu Local"} · Pedir online`}
                </p>
                <p style={{ fontFamily: FB, fontSize: "0.75rem", color: "#006621", margin: "0 0 3px" }}>quierocomer.com/ecommerce/tu-local</p>
                <p style={{ fontFamily: FB, fontSize: "0.78rem", color: "#545454", margin: 0, lineHeight: 1.5 }}>
                  {cfg.metaDescription || `Haz tu pedido en ${(session as any)?.restaurant?.name ?? "tu local"}. Rápido y fácil.`}
                </p>
              </div>
            </div>
          </section>
          )}

          {/* Favicon */}
          {en("web", "diseno") && (
          <section style={card}>
            <SectionTitle icon={ImageIcon} title="Favicon" sub="El ícono que se ve en la pestaña del navegador, en tu tienda y en la web de seguimiento del pedido. Si no subes uno, se usa tu logo. Ideal: imagen cuadrada (PNG)." />
            <div style={{ display: "flex", alignItems: "center", gap: 14, marginTop: 12 }}>
              <div style={{ width: 56, height: 56, borderRadius: 12, border: "1px solid var(--adm-card-border)", background: "var(--adm-card)", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden", flexShrink: 0 }}>
                {cfg.faviconUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={cfg.faviconUrl} alt="Favicon" style={{ width: "100%", height: "100%", objectFit: "contain" }} />
                ) : (
                  <ImageIcon size={22} color="var(--adm-text3)" />
                )}
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <label style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "9px 14px", borderRadius: 10, border: "1px solid var(--adm-card-border)", background: "var(--adm-card)", color: "var(--adm-text)", fontFamily: F, fontSize: "0.82rem", fontWeight: 700, cursor: uploadingFav ? "wait" : "pointer" }}>
                  <Upload size={15} /> {uploadingFav ? "Subiendo…" : cfg.faviconUrl ? "Cambiar" : "Subir favicon"}
                  <input type="file" accept="image/png,image/jpeg,image/webp" style={{ display: "none" }} disabled={uploadingFav}
                    onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadFavicon(f); e.currentTarget.value = ""; }} />
                </label>
                {cfg.faviconUrl && (
                  <button onClick={() => patch({ faviconUrl: null })} style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "9px 14px", borderRadius: 10, border: "1px solid var(--adm-card-border)", background: "transparent", color: "var(--adm-text2)", fontFamily: F, fontSize: "0.82rem", fontWeight: 700, cursor: "pointer" }}>
                    <XIcon size={15} /> Quitar
                  </button>
                )}
              </div>
            </div>
          </section>
          )}

          {/* Banner de la tienda (tema base) */}
          {en("web", "diseno") && (
          <section style={card}>
            <SectionTitle icon={ImageIcon} title="Banner de la tienda" sub="Imagen grande (hero) que se muestra COMPLETA arriba en tu tienda con el tema Base (no se recorta). Ideal: imagen horizontal/panorámica, ancho ~2000px (JPG, PNG o WebP). Para que se vea nítida en escritorio, súbela lo más ancha posible." />
            <div style={{ marginTop: 12 }}>
              <div style={{ width: "100%", height: 96, borderRadius: 12, border: "1px solid var(--adm-card-border)", background: "var(--adm-hover)", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
                {cfg.bannerUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={cfg.bannerUrl} alt="Banner" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                ) : (
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 8, color: "var(--adm-text3)", fontFamily: FB, fontSize: "0.8rem" }}><ImageIcon size={20} /> Sin banner</span>
                )}
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
                <label style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "9px 14px", borderRadius: 10, border: "1px solid var(--adm-card-border)", background: "var(--adm-card)", color: "var(--adm-text)", fontFamily: F, fontSize: "0.82rem", fontWeight: 700, cursor: uploadingBanner ? "wait" : "pointer" }}>
                  <Upload size={15} /> {uploadingBanner ? "Subiendo…" : cfg.bannerUrl ? "Cambiar banner" : "Subir banner"}
                  <input type="file" accept="image/png,image/jpeg,image/webp" style={{ display: "none" }} disabled={uploadingBanner}
                    onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadBanner(f); e.currentTarget.value = ""; }} />
                </label>
                {cfg.bannerUrl && (
                  <button onClick={() => patch({ bannerUrl: null })} style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "9px 14px", borderRadius: 10, border: "1px solid var(--adm-card-border)", background: "transparent", color: "var(--adm-text2)", fontFamily: F, fontSize: "0.82rem", fontWeight: 700, cursor: "pointer" }}>
                    <XIcon size={15} /> Quitar
                  </button>
                )}
              </div>
              <p style={{ fontFamily: FB, fontSize: "0.72rem", color: "var(--adm-text3)", margin: "8px 0 0", lineHeight: 1.5 }}>
                Se muestra con el tema <b>Base</b>. En el tema <b>Impact</b> el banner son los productos destacados (los eliges en <b>Carta</b> con la ⭐). Recuerda <b>Guardar</b>.
              </p>
            </div>
          </section>
          )}

          {/* Política de privacidad */}
          {en("web", "web") && (
          <section style={card}>
            <SectionTitle icon={Globe} title="Política de privacidad" sub="Datos de contacto que aparecen en la página de privacidad de tu tienda (tudominio/privacidad). Si los dejas vacíos, se usan los del local." />
            <div style={{ display: "flex", flexDirection: "column", gap: 12, marginTop: 12 }}>
              <label style={{ display: "block" }}>
                <span style={{ display: "block", fontFamily: F, fontSize: "0.8rem", fontWeight: 700, color: "var(--adm-text)", marginBottom: 6 }}>Correo de contacto</span>
                <input type="email" value={cfg.privacyEmail || ""} onChange={(e) => patch({ privacyEmail: e.target.value || null })} placeholder="correo@tulocal.cl (opcional)"
                  style={{ width: "100%", padding: "10px 12px", background: "var(--adm-input, var(--adm-card))", border: "1px solid var(--adm-input-border, var(--adm-card-border))", borderRadius: 8, color: "var(--adm-text)", fontFamily: FB, fontSize: "0.86rem", outline: "none", boxSizing: "border-box" }} />
              </label>
              <label style={{ display: "block" }}>
                <span style={{ display: "block", fontFamily: F, fontSize: "0.8rem", fontWeight: 700, color: "var(--adm-text)", marginBottom: 6 }}>Teléfono / WhatsApp</span>
                <input type="text" value={cfg.privacyPhone || ""} onChange={(e) => patch({ privacyPhone: e.target.value || null })} placeholder="+56 9 1234 5678 (opcional)"
                  style={{ width: "100%", padding: "10px 12px", background: "var(--adm-input, var(--adm-card))", border: "1px solid var(--adm-input-border, var(--adm-card-border))", borderRadius: 8, color: "var(--adm-text)", fontFamily: FB, fontSize: "0.86rem", outline: "none", boxSizing: "border-box" }} />
              </label>
              <label style={{ display: "block" }}>
                <span style={{ display: "block", fontFamily: F, fontSize: "0.8rem", fontWeight: 700, color: "var(--adm-text)", marginBottom: 6 }}>Dirección</span>
                <input type="text" value={cfg.privacyAddress || ""} onChange={(e) => patch({ privacyAddress: e.target.value || null })} placeholder="Dirección del local (opcional)"
                  style={{ width: "100%", padding: "10px 12px", background: "var(--adm-input, var(--adm-card))", border: "1px solid var(--adm-input-border, var(--adm-card-border))", borderRadius: 8, color: "var(--adm-text)", fontFamily: FB, fontSize: "0.86rem", outline: "none", boxSizing: "border-box" }} />
              </label>
              <p style={{ fontFamily: FB, fontSize: "0.72rem", color: "var(--adm-text3)", margin: 0, lineHeight: 1.5 }}>
                Tras guardar, revisa tu página en <strong>{cfg.customDomain ? `${cfg.customDomain}/privacidad` : "quierocomer.com/ecommerce/<tu-tienda>/privacidad"}</strong>.
              </p>
            </div>
          </section>
          )}

          {/* Horario de atención */}
          {tab === "horario" && (
          <section style={card}>
            <HorarioEditor restaurantId={restaurantId} showHeader />
          </section>
          )}

          {/* Cierres programados */}
          {tab === "horario" && (
          <section style={card}>
            <CierresEditor restaurantId={restaurantId} />
          </section>
          )}

          {/* Tiempos de entrega estimados */}
          {en("tiempos", "tienda") && (
          <section style={card}>
            <SectionTitle icon={Truck} title="Tiempo de entrega estimado" sub="Lo que ve el cliente al pedir, en bloques de 5 minutos. Este dato lo lee Delifast." />
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 14 }}>
              {[
                { icon: <Package size={13} />, label: "Retiro", value: cfg.waitTimePickup, onChange: (v: string) => patch({ waitTimePickup: v }) },
                { icon: <Bike size={13} />, label: "Delivery", value: cfg.waitTimeDelivery, onChange: (v: string) => patch({ waitTimeDelivery: v }) },
                { icon: <Bike size={13} />, label: "Repartidor propio", value: cfg.waitTimeDriver, onChange: (v: string) => patch({ waitTimeDriver: v }) },
              ].map(({ icon, label, value, onChange }) => (
                <div key={label} style={{ flex: 1, minWidth: 150 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, fontFamily: F, fontSize: "0.74rem", fontWeight: 700, color: "var(--adm-text2)", marginBottom: 5 }}>
                    {icon} {label}
                  </div>
                  <select
                    value={value ?? ""}
                    onChange={(e) => onChange(e.target.value)}
                    style={{ width: "100%", padding: "8px 10px", background: "var(--adm-input, var(--adm-card))", border: "1px solid var(--adm-input-border, var(--adm-card-border))", borderRadius: 8, color: "var(--adm-text)", fontFamily: FB, fontSize: "0.84rem", outline: "none", cursor: "pointer", appearance: "auto" }}
                  >
                    {value && !WAIT_PRESETS.includes(value) && <option value={value}>{value} min</option>}
                    {WAIT_PRESETS.map((p) => (
                      <option key={p} value={p}>{p ? `${p} min` : "—"}</option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          </section>
          )}

          {/* Menú del cliente */}
          {en("tienda", "diseno") && (
          <section style={card}>
            <SectionTitle icon={Heart} title="Menú del cliente" sub="Opciones que ve el cliente en el menú de la tienda." />
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 12 }}>
              <div>
                <p style={{ fontFamily: F, fontSize: "0.85rem", fontWeight: 700, color: "var(--adm-text)", margin: 0 }}>Favoritos</p>
                <p style={{ fontFamily: FB, fontSize: "0.72rem", color: "var(--adm-text3)", margin: "1px 0 0" }}>Permite al cliente marcar productos con ♥ y verlos en "Mis favoritos".</p>
              </div>
              <Toggle on={cfg.favoritesEnabled} onClick={() => patch({ favoritesEnabled: !cfg.favoritesEnabled })} />
            </div>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 14, paddingTop: 14, borderTop: "1px solid var(--adm-card-border)" }}>
              <div>
                <p style={{ fontFamily: F, fontSize: "0.85rem", fontWeight: 700, color: "var(--adm-text)", margin: 0 }}>Mostrar carta mesa</p>
                <p style={{ fontFamily: FB, fontSize: "0.72rem", color: "var(--adm-text3)", margin: "1px 0 0" }}>Agrega "Carta mesa" en el menú de la tienda, con el link de tu carta QR del local.</p>
              </div>
              <Toggle on={cfg.showTableMenu} onClick={() => patch({ showTableMenu: !cfg.showTableMenu })} />
            </div>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 14, paddingTop: 14, borderTop: "1px solid var(--adm-card-border)" }}>
              <div>
                <p style={{ fontFamily: F, fontSize: "0.85rem", fontWeight: 700, color: "var(--adm-text)", margin: 0 }}>Botón de WhatsApp</p>
                <p style={{ fontFamily: FB, fontSize: "0.72rem", color: "var(--adm-text3)", margin: "1px 0 0" }}>Muestra un botón flotante de WhatsApp en la tienda para que el cliente te contacte.</p>
              </div>
              <Toggle on={cfg.showWhatsApp} onClick={() => patch({ showWhatsApp: !cfg.showWhatsApp })} />
            </div>
          </section>
          )}

          {/* Métodos de pago */}
          {en("pagos", null) && (
          <section style={card}>
            <SectionTitle icon={CreditCard} title="Métodos de pago" sub="Elige qué medios de pago ve el cliente en el checkout." />
            <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 12 }}>
              {allMethods.map((m) => {
                const meta = PAY_LABELS[m] || { label: m, hint: "" };
                const on = cfg.paymentMethods.includes(m);
                return (
                  <div key={m} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 14px", borderRadius: 12, background: "var(--adm-hover)", border: "1px solid var(--adm-card-border)" }}>
                    <div>
                      <p style={{ fontFamily: F, fontSize: "0.85rem", fontWeight: 700, color: "var(--adm-text)", margin: 0 }}>{meta.label}</p>
                      <p style={{ fontFamily: FB, fontSize: "0.72rem", color: "var(--adm-text3)", margin: "1px 0 0" }}>{meta.hint}</p>
                    </div>
                    <Toggle on={on} onClick={() => togglePay(m)} />
                  </div>
                );
              })}
              {cfg.paymentMethods.length === 0 && <p style={{ fontFamily: FB, fontSize: "0.76rem", color: "#ef4444", margin: 0 }}>Debes dejar al menos un método de pago activo.</p>}
            </div>
          </section>
          )}

          {/* Notas */}
          {en("pedidos", "pedidos") && (
          <section style={card}>
            <SectionTitle icon={CalendarClock} title="Pedidos programados" sub="Permite que el cliente pida con anticipación (incluso con el local cerrado). El pedido se envía a la cocina automáticamente a la hora justa, según tu tiempo de entrega estimado." />
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 12 }}>
              <span style={{ fontFamily: FB, fontSize: "0.85rem", color: "var(--adm-text2)" }}>Aceptar pedidos programados</span>
              <Toggle on={cfg.scheduledOrdersEnabled} onClick={() => patch({ scheduledOrdersEnabled: !cfg.scheduledOrdersEnabled })} />
            </div>
            {cfg.scheduledOrdersEnabled && (
              <div style={{ marginTop: 14 }}>
                <div style={{ fontFamily: F, fontSize: "0.74rem", fontWeight: 700, color: "var(--adm-text2)", marginBottom: 6 }}>¿Con cuánta anticipación pueden programar?</div>
                <select
                  value={cfg.scheduleMaxDaysAhead}
                  onChange={(e) => patch({ scheduleMaxDaysAhead: Number(e.target.value) })}
                  style={{ width: "100%", maxWidth: 320, padding: "9px 10px", background: "var(--adm-input, var(--adm-card))", border: "1px solid var(--adm-input-border, var(--adm-card-border))", borderRadius: 8, color: "var(--adm-text)", fontFamily: FB, fontSize: "0.84rem", outline: "none", cursor: "pointer" }}
                >
                  {[{ v: 0, label: "Solo el mismo día" }, { v: 1, label: "Hasta el día siguiente" }, { v: 2, label: "Hasta 2 días antes" }, { v: 3, label: "Hasta 3 días antes" }, { v: 7, label: "Hasta 7 días antes" }, { v: 14, label: "Hasta 14 días antes" }, { v: 30, label: "Hasta 30 días antes" }].map((o) => <option key={o.v} value={o.v}>{o.label}</option>)}
                </select>
              </div>
            )}
          </section>
          )}

          {en("pedidos", "pedidos") && (
          <section style={card}>
            <SectionTitle icon={Clock} title="Anular pedidos fuera de horario" sub="Si un pago con Webpay se confirma cuando el local ya está cerrado (según tu horario), el pedido se anula automáticamente y se le reembolsa el total al cliente a su tarjeta. El cliente recibe un correo avisando, y el pedido solo aparece en el historial del POS marcado como anulado y reembolsado." />
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 12 }}>
              <div style={{ maxWidth: 380 }}>
                <p style={{ fontFamily: F, fontSize: "0.85rem", fontWeight: 700, color: "var(--adm-text)", margin: 0 }}>Anular y reembolsar automáticamente</p>
                <p style={{ fontFamily: FB, fontSize: "0.72rem", color: "var(--adm-text3)", margin: "1px 0 0" }}>Solo aplica a pagos con Webpay y requiere tener configurado tu horario de atención. Si el reembolso no se puede hacer, el pedido sigue el flujo normal para que lo resuelvas a mano.</p>
              </div>
              <Toggle on={cfg.autoCancelAfterHours} onClick={() => patch({ autoCancelAfterHours: !cfg.autoCancelAfterHours })} />
            </div>
          </section>
          )}

          {en("pedidos", "pedidos") && (
          <section style={card}>
            <SectionTitle icon={StickyNote} title="Notas del cliente" sub="Campo opcional en el checkout para instrucciones (ej: sin cebolla)." />
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 12 }}>
              <span style={{ fontFamily: FB, fontSize: "0.85rem", color: "var(--adm-text2)" }}>Recibir notas del cliente</span>
              <Toggle on={cfg.notesEnabled} onClick={() => patch({ notesEnabled: !cfg.notesEnabled })} />
            </div>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginTop: 12 }}>
              <div style={{ maxWidth: 380 }}>
                <p style={{ fontFamily: F, fontSize: "0.85rem", fontWeight: 700, color: "var(--adm-text)", margin: 0 }}>Notas por producto</p>
                <p style={{ fontFamily: FB, fontSize: "0.72rem", color: "var(--adm-text3)", margin: "1px 0 0" }}>El cliente puede escribir una nota en cada producto (ej: «sin cebolla»). Sale en la comanda de cocina y caja, en el POS y en Pedidos.</p>
              </div>
              <Toggle on={cfg.itemNotesEnabled} onClick={() => patch({ itemNotesEnabled: !cfg.itemNotesEnabled })} />
            </div>
          </section>
          )}

          {/* Seguimiento del pedido — auto avanzar a Preparando */}
          {en("pedidos", "pedidos") && (
          <section style={card}>
            <SectionTitle icon={Clock} title="Seguimiento del pedido" sub="Lo que ve el cliente en el enlace de seguimiento de su pedido." />
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 12 }}>
              <div style={{ maxWidth: 380 }}>
                <p style={{ fontFamily: F, fontSize: "0.85rem", fontWeight: 700, color: "var(--adm-text)", margin: 0 }}>Pasar a &quot;Preparando&quot; automáticamente</p>
                <p style={{ fontFamily: FB, fontSize: "0.72rem", color: "var(--adm-text3)", margin: "1px 0 0" }}>Cuando el cliente abre el seguimiento de su pedido, pasa solo de &quot;Aceptado&quot; a &quot;Preparando&quot; (así no queda en Aceptado esperando que lo muevas a mano).</p>
              </div>
              <Toggle on={cfg.autoPreparingOnTrack} onClick={() => patch({ autoPreparingOnTrack: !cfg.autoPreparingOnTrack })} />
            </div>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 14, paddingTop: 14, borderTop: "1px solid var(--adm-card-border)" }}>
              <div style={{ maxWidth: 380 }}>
                <p style={{ fontFamily: F, fontSize: "0.85rem", fontWeight: 700, color: "var(--adm-text)", margin: 0 }}>Correo de seguimiento al cliente</p>
                <p style={{ fontFamily: FB, fontSize: "0.72rem", color: "var(--adm-text3)", margin: "1px 0 0" }}>Enviar al cliente un correo con el enlace de seguimiento de su pedido. Si lo desactivas, no se envía ningún correo al cliente.</p>
              </div>
              <Toggle on={cfg.trackingEmailEnabled} onClick={() => patch({ trackingEmailEnabled: !cfg.trackingEmailEnabled })} />
            </div>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 14, paddingTop: 14, borderTop: "1px solid var(--adm-card-border)" }}>
              <div style={{ maxWidth: 380 }}>
                <p style={{ fontFamily: F, fontSize: "0.85rem", fontWeight: 700, color: "var(--adm-text)", margin: 0 }}>Ocultar dirección del local</p>
                <p style={{ fontFamily: FB, fontSize: "0.72rem", color: "var(--adm-text3)", margin: "1px 0 0" }}>No mostrar la dirección del local en el enlace de seguimiento del pedido. Útil para locales sin atención al público o cocinas ocultas.</p>
              </div>
              <Toggle on={cfg.hideTrackingAddress} onClick={() => patch({ hideTrackingAddress: !cfg.hideTrackingAddress })} />
            </div>
          </section>
          )}

          {/* Envío al POS (Toteat) — reintento automático */}
          {en("pedidos", "pedidos") && (
          <section style={card}>
            <SectionTitle icon={Package} title="Envío al POS (Toteat)" sub="Qué hacer cuando un pedido del ecommerce no logra enviarse a Toteat (p. ej. la caja está cerrada en ese momento)." />
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 12 }}>
              <div style={{ maxWidth: 380 }}>
                <p style={{ fontFamily: F, fontSize: "0.85rem", fontWeight: 700, color: "var(--adm-text)", margin: 0 }}>Reintentar envío automáticamente</p>
                <p style={{ fontFamily: FB, fontSize: "0.72rem", color: "var(--adm-text3)", margin: "1px 0 0" }}>Si un pedido falla al enviarse a Toteat, el sistema lo reintenta solo cada minuto hasta que entre (hasta ~1 h). Igual puedes reenviarlo manualmente desde el pedido.</p>
              </div>
              <Toggle on={cfg.posRetryEnabled} onClick={() => patch({ posRetryEnabled: !cfg.posRetryEnabled })} />
            </div>
          </section>
          )}

          {/* Candado anti-doble-pedido */}
          {en("pedidos", "pedidos") && (
          <section style={card}>
            <SectionTitle icon={ShieldCheck} title="Candado anti-doble-pedido" sub="Evita que un cliente pague el mismo pedido dos veces por error. Si vuelve a enviar un carrito idéntico a los pocos minutos, le avisamos y debe confirmar antes de pagar de nuevo." />
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 12 }}>
              <div style={{ maxWidth: 380 }}>
                <p style={{ fontFamily: F, fontSize: "0.85rem", fontWeight: 700, color: "var(--adm-text)", margin: 0 }}>Bloquear pedidos duplicados</p>
                <p style={{ fontFamily: FB, fontSize: "0.72rem", color: "var(--adm-text3)", margin: "1px 0 0" }}>No afecta a reintentos tras un pago fallido ni a pedidos programados; el cliente siempre puede confirmar que quiere pedir otro igual.</p>
              </div>
              <Toggle on={cfg.duplicateGuardMinutes > 0} onClick={() => patch({ duplicateGuardMinutes: cfg.duplicateGuardMinutes > 0 ? 0 : 10 })} />
            </div>
            {cfg.duplicateGuardMinutes > 0 && (
              <div style={{ marginTop: 14 }}>
                <div style={{ fontFamily: F, fontSize: "0.74rem", fontWeight: 700, color: "var(--adm-text2)", marginBottom: 6 }}>Ventana de bloqueo</div>
                <select
                  value={cfg.duplicateGuardMinutes}
                  onChange={(e) => patch({ duplicateGuardMinutes: Number(e.target.value) })}
                  style={{ width: "100%", maxWidth: 320, padding: "9px 10px", background: "var(--adm-input, var(--adm-card))", border: "1px solid var(--adm-input-border, var(--adm-card-border))", borderRadius: 8, color: "var(--adm-text)", fontFamily: FB, fontSize: "0.84rem", outline: "none", cursor: "pointer" }}
                >
                  {[{ v: 3, label: "3 minutos" }, { v: 5, label: "5 minutos" }, { v: 10, label: "10 minutos" }, { v: 15, label: "15 minutos" }, { v: 30, label: "30 minutos" }, { v: 60, label: "1 hora" }].map((o) => <option key={o.v} value={o.v}>{o.label}</option>)}
                </select>
              </div>
            )}
          </section>
          )}

          {en("pedidos", "pedidos") && (
            <ImpresionConfig restaurantId={restaurantId ?? undefined} storeName={ownerRestaurants.find((r) => r.id === restaurantId)?.name} />
          )}

          {tab === "encuesta" && <EncuestaSatisfaccion embebido onSaved={surveyGuardada} />}

          {/* Diseño nuevo: lo que antes eran pestañas aquí y ahora vive en su propio lugar. */}
          {ui === "v2" && tab === "tienda" && (
            <div className="qcfg-at">
              <Atajo href="/panel/configuracion/horarios" icon={Clock} t="Horario de la tienda" s="Igual al local, propio o siempre abierta. Se configura en Configuración › Horarios." />
              <Atajo href="/panel/configuracion/pagos" icon={CreditCard} t="Métodos de pago" s={`Qué medios de pago ve el cliente (${cfg.paymentMethods.length} activos). En Configuración › Métodos de pago.`} />
            </div>
          )}
          {ui === "v2" && tab === "pedidos" && (
            <div className="qcfg-at">
              <Atajo href="/panel/notificaciones" icon={Bell} t="Avisos de pedidos nuevos" s="En este dispositivo y por correo. En Configuración › Notificaciones." />
              <Atajo href="/panel/ecommerce/encuesta" icon={Star} t="Encuesta de satisfacción" s={cfg.survey?.enabled ? "Activada. Se configura en Tienda online › Encuesta de satisfacción." : "Apagada. Se activa en Tienda online › Encuesta de satisfacción."} />
            </div>
          )}
          {ui === "v2" && tab === "web" && (
            <div className="qcfg-at">
              <Atajo href="/panel/configuracion/sucursales" icon={Store} t="Marca y sucursales" s="Nombre de la sucursal, link de la marca y quién prepara los pedidos. En Configuración › Sucursales y marcas." />
            </div>
          )}

          {tab !== "horario" && tab !== "encuesta" && (
          <div className="qcfg-save">
            <span>Los cambios se aplican en tu tienda al guardar.</span>
            <button onClick={save} disabled={saving || cfg.paymentMethods.length === 0 || (!cfg.pickupEnabled && !cfg.deliveryEnabled)} className="q-btn q-pri">
              <Save size={16} /> {saving ? "Guardando…" : "Guardar cambios"}
            </button>
          </div>
          )}
        </div>
      )}
    </div>
  );
}

const card: React.CSSProperties = { background: "#fff", border: "1px solid var(--line)", borderRadius: 16, padding: "20px 22px", boxShadow: "0 1px 2px rgba(23,22,15,.03)" };

// Diseño nuevo (v2): las variables --adm-* de las secciones se apuntan a los tonos del panel nuevo,
// así cada bloque toma la tipografía Inter, bordes suaves y campos con foco ámbar.
const CFG_CSS = `
.qcfg{max-width:980px;margin:0 auto;padding:4px 0 0;--adm-card:#fff;--adm-card-border:#ECEAE5;--adm-text:#17160F;--adm-text2:#4C4A44;--adm-text3:#6B675F;--adm-hover:#FAF9F7;--adm-input:#fff;--adm-input-border:#E2DFD8;--adm-toggle-off:#D6D3CD;--font-display:Inter,system-ui,sans-serif;--font-body:Inter,system-ui,sans-serif}
.qcfg-back{display:inline-flex;align-items:center;gap:6px;font-size:13px;font-weight:600;color:var(--ink3);text-decoration:none;margin-bottom:12px}
.qcfg-back:hover{color:var(--ink)}
.qcfg-tabs{display:flex;gap:4px;overflow-x:auto;scrollbar-width:none;border-bottom:1px solid var(--line);margin:4px 0 2px}
.qcfg-tabs::-webkit-scrollbar{display:none}
.qcfg-tab{display:inline-flex;align-items:center;gap:4px;padding:10px 11px 11px;font-size:14px;font-weight:600;color:var(--ink3)!important;white-space:nowrap;border-bottom:2px solid transparent!important;margin-bottom:-1px;text-decoration:none;flex:none}
.qcfg-tab>svg:first-child{display:none}.qcfg-tab svg{width:13px;height:13px}
.qcfg-tab:hover{color:var(--ink)!important}
.qcfg-tab.on{color:var(--ink)!important;border-bottom-color:var(--amber)!important}
.qcfg-tab.on svg{color:var(--amber)}
.qcfg-tab.ext{color:var(--mute)!important}
.qcfg section h2{font-size:16px!important;font-weight:700!important;letter-spacing:-.01em}
.qcfg section p{line-height:1.5}
.qcfg input:not([type=color]):not([type=checkbox]):not([type=radio]):not([type=file]),.qcfg select,.qcfg textarea{border-radius:10px!important;font-size:14px!important;border:1px solid var(--pline)!important;background:#fff!important;transition:border-color .12s,box-shadow .12s}
.qcfg input:not([type=color]):not([type=checkbox]):not([type=radio]):not([type=file]):focus,.qcfg select:focus,.qcfg textarea:focus{border-color:var(--amber)!important;box-shadow:0 0 0 4px var(--amber-tint2)!important;outline:none}
.qcfg-at{background:#fff;border:1px solid var(--line);border-radius:16px;overflow:hidden}
.qcfg-atr{display:flex;align-items:center;gap:12px;padding:14px 18px;text-decoration:none;color:var(--ink)}
.qcfg-atr+.qcfg-atr{border-top:1px solid #F3F1EC}
.qcfg-atr:hover{background:#FAF9F7}
.qcfg-ati{width:34px;height:34px;border-radius:10px;background:#F5F4F1;display:grid;place-items:center;flex:none;color:#57534E}
.qcfg-att{flex:1;min-width:0}.qcfg-att b{display:block;font-size:14px;font-weight:600}.qcfg-att small{display:block;font-size:12.5px;color:var(--ink3);margin-top:2px;line-height:1.4}
.qcfg-atx{color:var(--mute);flex:none}
.qcfg-save{position:sticky;bottom:0;z-index:5;display:flex;align-items:center;justify-content:space-between;gap:12px;margin:4px -6px 0;padding:12px 14px calc(12px + env(safe-area-inset-bottom,0px));background:rgba(255,255,255,.92);backdrop-filter:blur(8px);border:1px solid var(--line);border-radius:14px;box-shadow:0 -6px 20px rgba(23,22,15,.06)}
.qcfg-save span{font-size:13px;color:var(--ink3)}
@media (min-width:960px){.qcfg-grid{display:grid!important;grid-template-columns:minmax(0,1fr) 300px;align-items:start;column-gap:16px;row-gap:0!important}.qcfg-grid>*{grid-column:1;margin-bottom:14px}.qcfg-grid>.qcfg-prev{grid-column:2;grid-row:1/span 40;position:sticky;top:12px}}
.qcfg-fonts{display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:8px;margin-top:12px}
.qcfg-font{display:flex;flex-direction:column;align-items:flex-start;gap:2px;text-align:left;padding:11px 12px;border-radius:12px;border:1px solid var(--adm-card-border)!important;background:#fff!important;cursor:pointer;min-width:0}
.qcfg-font:hover{border-color:#D6D3CD!important}
.qcfg-font.on{background:#FFF4D6!important;border-color:#F7DD9A!important}
.qcfg-font-aa{font-size:16px;font-weight:700;color:var(--adm-text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%;margin-bottom:4px}
.qcfg-font-n{font-size:12.5px;font-weight:700;color:var(--adm-text2)}.qcfg-font.on .qcfg-font-n{color:#A86E00}
.qcfg-font-d{font-size:11.5px;color:var(--adm-text3)}
.qcfg-chip{padding:7px 14px;border-radius:999px;border:1px solid var(--adm-card-border)!important;background:#fff!important;font-size:13px;font-weight:600;color:var(--adm-text2);cursor:pointer}
.qcfg-chip.on{background:#FFF4D6!important;border-color:#F7DD9A!important;color:#A86E00}
.qcfg-save .q-btn{padding:11px 18px}
@media (max-width:640px){.qcfg-tabs{-webkit-mask-image:linear-gradient(90deg,#000 82%,transparent);mask-image:linear-gradient(90deg,#000 82%,transparent);padding-right:28px}.qcfg-save span{display:none}.qcfg-save .q-btn{width:100%;justify-content:center}.qcfg section{padding:16px!important}}
`;

function SectionTitle({ icon: Icon, title, sub }: { icon: any; title: string; sub: string }) {
  return (
    <div style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
      <span style={{ width: 36, height: 36, borderRadius: 10, background: "#FFF8E8", display: "grid", placeItems: "center", flexShrink: 0 }}><Icon size={18} color="#A86E00" /></span>
      <div>
        <h2 style={{ fontFamily: F, fontSize: "1rem", fontWeight: 700, color: "var(--adm-text)", margin: "1px 0 0" }}>{title}</h2>
        <p style={{ fontFamily: FB, fontSize: "0.8rem", color: "var(--adm-text3)", margin: "3px 0 0", lineHeight: 1.45 }}>{sub}</p>
      </div>
    </div>
  );
}

function MinField({ label, value, onChange }: { label: string; value: number; onChange: (n: number) => void }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
      <span style={{ fontFamily: F, fontSize: "0.82rem", fontWeight: 700, color: "var(--adm-text2)", width: 74, flexShrink: 0 }}>{label}</span>
      <div style={{ position: "relative", flex: 1 }}>
        <span style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", fontFamily: FB, fontSize: "0.82rem", color: "var(--adm-text3)" }}>$</span>
        <input type="number" min={0} step={100} value={value || ""} placeholder="0"
          onChange={(e) => onChange(Math.max(0, Math.round(Number(e.target.value) || 0)))}
          style={{ width: "100%", padding: "8px 10px 8px 20px", background: "var(--adm-input, var(--adm-card))", border: "1px solid var(--adm-input-border, var(--adm-card-border))", borderRadius: 8, color: "var(--adm-text)", fontFamily: FB, fontSize: "0.84rem", outline: "none", boxSizing: "border-box" }} />
      </div>
    </div>
  );
}

function urlBase64ToUint8Array(base64String: string) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

function TabChip({ active, onClick, icon: Icon, label }: { active: boolean; onClick: () => void; icon: any; label: string }) {
  return <button type="button" onClick={onClick} className={`qcfg-tab${active ? " on" : ""}`}><Icon /> {label}</button>;
}

// Fila que lleva a la pantalla donde ahora vive algo (diseño nuevo).
function Atajo({ href, icon: Icon, t, s }: { href: string; icon: any; t: string; s: string }) {
  return (
    <Link href={href} className="qcfg-atr">
      <span className="qcfg-ati"><Icon size={17} /></span>
      <span className="qcfg-att"><b>{t}</b><small>{s}</small></span>
      <ArrowUpRight size={16} className="qcfg-atx" />
    </Link>
  );
}

// Pestaña que navega a una página propia (Delivery, Acompañamientos).
function TabLink({ href, icon: Icon, label }: { href: string; icon: any; label: string }) {
  return <Link href={href} className="qcfg-tab ext"><Icon /> {label} <ArrowUpRight size={13} /></Link>;
}

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
      <input type="color" value={value} onChange={(e) => onChange(e.target.value)} style={{ width: 42, height: 38, borderRadius: 9, border: "1px solid var(--adm-card-border)", background: "transparent", cursor: "pointer", padding: 2, flexShrink: 0 }} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <label style={{ fontFamily: FB, fontSize: "0.7rem", fontWeight: 700, color: "var(--adm-text3)", display: "block", marginBottom: 3 }}>{label}</label>
        <input value={value} onChange={(e) => onChange(e.target.value)} style={{ width: "100%", padding: "7px 10px", background: "var(--adm-input, var(--adm-card))", border: "1px solid var(--adm-input-border, var(--adm-card-border))", borderRadius: 8, color: "var(--adm-text)", fontFamily: "monospace", fontSize: "0.82rem", outline: "none" }} />
      </div>
    </div>
  );
}

function ThemeOption({ active, onClick, title, desc, swatch, accent }: { active: boolean; onClick: () => void; title: string; desc: string; swatch: React.ReactNode; accent: string }) {
  return (
    <button onClick={onClick} style={{ textAlign: "left", borderRadius: 12, overflow: "hidden", cursor: "pointer", padding: 0, background: "var(--adm-card)", border: `2px solid ${active ? accent : "var(--adm-card-border)"}` }}>
      <div style={{ height: 64 }}>{swatch}</div>
      <div style={{ padding: "8px 10px 10px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <span style={{ fontFamily: F, fontSize: "0.85rem", fontWeight: 800, color: "var(--adm-text)" }}>{title}</span>
          {active && <span style={{ fontSize: "0.62rem", fontWeight: 800, color: "#fff", background: accent, borderRadius: 999, padding: "1px 7px" }}>Activo</span>}
        </div>
        <p style={{ fontFamily: FB, fontSize: "0.72rem", color: "var(--adm-text3)", margin: "2px 0 0" }}>{desc}</p>
      </div>
    </button>
  );
}

function Toggle({ on, onClick }: { on: boolean; onClick: () => void }) {
  return <button type="button" role="switch" aria-checked={on} onClick={onClick} className={`q-swb${on ? " on" : ""}`} />;
}
