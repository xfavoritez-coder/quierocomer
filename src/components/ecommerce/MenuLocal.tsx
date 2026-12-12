"use client";
// Menú del local (dueño, dic 2026: «es horrible que todo el menú esté metido en el perfil»). Se abre con el ☰ de arriba
// a la izquierda y trae solo lo del LOCAL: secciones de la tienda (Carta, Locales, páginas), Carta mesa, redes con sus
// logos reales y la app para Android/iPhone. Lo del cliente (pedidos, cupones, datos…) queda en «Mi cuenta».
// Lo usan los temas Clásico (claro) e Impact (oscuro); el Moderno usa sus piezas (RedesLocal, BotonesApp) en su cajón.
import { useEffect, useState } from "react";
import { ChevronRight, Globe, QrCode, X } from "lucide-react";
import type { StoreTenant } from "@/lib/ecommerce/storefront-data";
import { useCloseAnimation } from "@/lib/ecommerce/useCloseAnimation";
import type { MenuSeccion } from "./CustomerMenu";

// ── Logos reales (simple-icons) ─────────────────────────────────────────────────────────────────────
const P_IG = "M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 100 12.324 6.162 6.162 0 000-12.324zM12 16a4 4 0 110-8 4 4 0 010 8zm6.406-11.845a1.44 1.44 0 100 2.881 1.44 1.44 0 000-2.881z";
const P_FB = "M9.101 23.691v-7.98H6.627v-3.667h2.474v-1.58c0-4.085 1.848-5.978 5.858-5.978.401 0 .955.042 1.468.103a8.68 8.68 0 0 1 1.141.195v3.325a8.623 8.623 0 0 0-.653-.036 26.805 26.805 0 0 0-.733-.009c-.707 0-1.259.096-1.675.309a1.686 1.686 0 0 0-.679.622c-.258.42-.374.995-.374 1.752v1.297h3.919l-.386 2.103-.287 1.564h-3.246v8.245C19.396 23.238 24 18.179 24 12.044c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.628 3.874 10.35 9.101 11.647Z";
const P_TT = "M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z";
const P_WA = "M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z";
const P_YT = "M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z";
const P_APPLE = "M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701";

const Svg = ({ d, size = 20 }: { d: string; size?: number }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d={d} /></svg>;
/** Logo de Google Play con sus 4 colores. */
const PlayLogo = ({ size = 22 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
    <path d="M3.6 1.2 13.4 11 3.6 20.8c-.3-.2-.5-.6-.5-1.1V2.3c0-.5.2-.9.5-1.1z" fill="#00D7FE" />
    <path d="M16.7 7.7 13.4 11 3.6 1.2c.4-.3.9-.3 1.4 0l11.7 6.5z" fill="#00F076" />
    <path d="M16.7 14.3 5 20.8c-.5.3-1 .3-1.4 0L13.4 11l3.3 3.3z" fill="#FF3A44" />
    <path d="M20.4 12.3 16.7 14.3 13.4 11l3.3-3.3 3.7 2c.9.5.9 2.1 0 2.6z" fill="#FFD400" />
  </svg>
);

const url = (v: string, base: string) => (v.trim().startsWith("http") ? v.trim() : `${base}${v.trim().replace(/^@/, "")}`);

type Red = { k: string; label: string; href: string; bg: string; icon: React.ReactNode };
/** Redes y contacto del local con su logo y color reales. */
export function redesDe(t: StoreTenant): Red[] {
  const r: Red[] = [];
  if (t.instagram) r.push({ k: "ig", label: "Instagram", href: url(t.instagram, "https://instagram.com/"), bg: "radial-gradient(circle at 30% 107%, #fdf497 0%, #fdf497 5%, #fd5949 45%, #d6249f 60%, #285AEB 90%)", icon: <Svg d={P_IG} /> });
  if (t.whatsapp) r.push({ k: "wa", label: "WhatsApp", href: `https://wa.me/${t.whatsapp.replace(/[^0-9]/g, "")}`, bg: "#25D366", icon: <Svg d={P_WA} size={21} /> });
  if (t.facebook) r.push({ k: "fb", label: "Facebook", href: url(t.facebook, "https://facebook.com/"), bg: "#1877F2", icon: <Svg d={P_FB} size={21} /> });
  if (t.tiktok) r.push({ k: "tt", label: "TikTok", href: url(t.tiktok, "https://tiktok.com/@"), bg: "#111111", icon: <Svg d={P_TT} size={19} /> });
  if (t.youtube) r.push({ k: "yt", label: "YouTube", href: url(t.youtube, "https://youtube.com/@"), bg: "#FF0000", icon: <Svg d={P_YT} size={21} /> });
  if (t.website) r.push({ k: "web", label: "Sitio web", href: url(t.website, "https://"), bg: "#57534E", icon: <Globe size={20} strokeWidth={2} /> });
  return r;
}

/** Fila de redes: círculos con el logo real y el nombre debajo. */
export function RedesLocal({ tenant, oscuro = false, compacto = false }: { tenant: StoreTenant; oscuro?: boolean; compacto?: boolean }) {
  const redes = redesDe(tenant);
  if (!redes.length) return null;
  const s = compacto ? 38 : 46;
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: compacto ? 10 : 8, justifyContent: compacto ? "center" : "flex-start" }}>
      {redes.map((r) => (
        <a key={r.k} href={r.href} target="_blank" rel="noopener noreferrer" aria-label={r.label} title={r.label}
          style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6, width: compacto ? s : 54, textDecoration: "none" }}>
          <span style={{ width: s, height: s, borderRadius: "50%", background: r.bg, color: "#fff", display: "grid", placeItems: "center", boxShadow: oscuro ? "0 0 0 1px rgba(255,255,255,.12)" : "0 2px 6px rgba(0,0,0,.12)" }}>{r.icon}</span>
          {!compacto && <span style={{ fontSize: 11, fontWeight: 600, color: oscuro ? "#bdbdbd" : "#78716C", whiteSpace: "nowrap" }}>{r.label}</span>}
        </a>
      ))}
    </div>
  );
}

/** ¿Estamos dentro de la app nativa? Ahí no tiene sentido ofrecer descargarla. */
function useEnLaWeb() {
  const [web, setWeb] = useState(false);
  useEffect(() => { try { if (!(window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.()) setWeb(true); } catch { /* noop */ } }, []);
  return web;
}

/** Botones de descarga estilo tienda (App Store / Google Play). Solo en la web y si el local tiene los links. */
export function BotonesApp({ tenant, oscuro = false, columna = false }: { tenant: StoreTenant; oscuro?: boolean; /** Uno bajo el otro (cajones angostos). */ columna?: boolean }) {
  const web = useEnLaWeb();
  if (!web || (!tenant.appIosUrl && !tenant.appAndroidUrl)) return null;
  const badge: React.CSSProperties = {
    flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: 9, padding: "8px 12px", borderRadius: 12, textDecoration: "none",
    background: oscuro ? "#fff" : "#111", color: oscuro ? "#111" : "#fff", boxShadow: "0 2px 8px rgba(0,0,0,.15)",
  };
  const txt = (a: string, b: string) => (
    <span style={{ display: "flex", flexDirection: "column", lineHeight: 1.1, minWidth: 0 }}>
      <span style={{ fontSize: 9.5, fontWeight: 500, opacity: 0.85, whiteSpace: "nowrap" }}>{a}</span>
      <span style={{ fontSize: 15, fontWeight: 700, letterSpacing: "-.2px", whiteSpace: "nowrap" }}>{b}</span>
    </span>
  );
  return (
    <div style={{ display: "flex", flexDirection: columna ? "column" : "row", gap: 8 }}>
      {tenant.appIosUrl && <a href={tenant.appIosUrl} target="_blank" rel="noopener noreferrer" style={badge} aria-label="Descargar la app para iPhone"><Svg d={P_APPLE} size={22} />{txt("Descárgala en", "App Store")}</a>}
      {tenant.appAndroidUrl && <a href={tenant.appAndroidUrl} target="_blank" rel="noopener noreferrer" style={badge} aria-label="Descargar la app para Android"><PlayLogo />{txt("Disponible en", "Google Play")}</a>}
    </div>
  );
}

/** Cajón del local, desde la izquierda. */
export default function MenuLocal({ tenant, primaryColor, onClose, secciones = [], oscuro = false }: {
  tenant: StoreTenant; primaryColor: string; onClose: () => void; secciones?: MenuSeccion[]; oscuro?: boolean;
}) {
  const { closing, requestClose } = useCloseAnimation(onClose);
  const web = useEnLaWeb();
  useEffect(() => { const prev = document.body.style.overflow; document.body.style.overflow = "hidden"; return () => { document.body.style.overflow = prev; }; }, []);
  useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key === "Escape") requestClose(); }; window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h); }, [requestClose]);

  const c = oscuro
    ? { bg: "#141414", ink: "#f5f5f5", ink2: "#a3a3a3", line: "rgba(255,255,255,.08)", hover: "rgba(255,255,255,.06)", sec: "#8a8a8a", head: "rgba(255,255,255,.04)" }
    : { bg: "#ffffff", ink: "#292524", ink2: "#78716C", line: "#F1EEE8", hover: "#FAF9F7", sec: "#A8A29E", head: `color-mix(in srgb, ${primaryColor} 7%, #fff)` };
  const st = tenant.openStatus;
  const estado = st?.closedByClosure ? { on: false, t: "Cerrado por hoy" }
    : st?.open ? { on: true, t: st.closesAt ? `Abierto · hasta ${st.closesAt}` : "Abierto" }
    : st ? { on: false, t: st.opensAt ? `Cerrado · abre a las ${st.opensAt}` : "Cerrado" } : null;
  const hayApp = web && !!(tenant.appIosUrl || tenant.appAndroidUrl);
  const redes = redesDe(tenant);
  const fila: React.CSSProperties = { width: "100%", display: "flex", alignItems: "center", gap: 14, padding: "13px 20px", background: "none", border: 0, cursor: "pointer", textAlign: "left", color: c.ink, fontSize: 15, fontWeight: 600, textDecoration: "none" };
  const titulo = (t: string) => <p style={{ padding: "18px 20px 8px", fontSize: 11, fontWeight: 700, letterSpacing: ".08em", textTransform: "uppercase", color: c.sec }}>{t}</p>;

  return (
    <div className="fixed inset-0 z-[60]" role="dialog" aria-modal="true" aria-label={`Menú de ${tenant.name}`}>
      <div className={`absolute inset-0 ${closing ? "qc-fade-out" : "qc-fade-in"}`} onClick={requestClose} style={{ background: "rgba(0,0,0,.5)" }} />
      <div className={closing ? "qc-drawer-left-out" : "qc-drawer-left-in"}
        style={{ position: "absolute", top: 0, left: 0, bottom: 0, width: "min(86%, 360px)", background: c.bg, display: "flex", flexDirection: "column", boxShadow: "0 10px 40px rgba(0,0,0,.3)", fontFamily: "inherit" }}>
        {/* Cabecera: el local */}
        <div style={{ background: c.head, padding: "calc(20px + env(safe-area-inset-top)) 18px 18px", position: "relative", borderBottom: `1px solid ${c.line}` }}>
          <button onClick={requestClose} aria-label="Cerrar" style={{ position: "absolute", top: "calc(12px + env(safe-area-inset-top))", right: 12, width: 34, height: 34, borderRadius: "50%", border: 0, background: oscuro ? "rgba(255,255,255,.08)" : "rgba(0,0,0,.05)", color: c.ink2, display: "grid", placeItems: "center", cursor: "pointer" }}><X size={17} /></button>
          <div style={{ display: "flex", alignItems: "center", gap: 13, paddingRight: 36 }}>
            {tenant.logoUrl
              ? <img src={tenant.logoUrl} alt="" style={{ width: 56, height: 56, borderRadius: 16, objectFit: "contain", background: oscuro ? "#000" : (tenant.headerBgColor || "#fff"), boxShadow: "0 2px 8px rgba(0,0,0,.12)", flexShrink: 0 }} />
              : <span style={{ width: 56, height: 56, borderRadius: 16, background: primaryColor, color: "#fff", display: "grid", placeItems: "center", fontWeight: 800, fontSize: 22, flexShrink: 0 }}>{tenant.name.charAt(0).toUpperCase()}</span>}
            <div style={{ minWidth: 0 }}>
              <p style={{ fontSize: 17, fontWeight: 800, color: c.ink, lineHeight: 1.2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{tenant.name}</p>
              {tenant.address && <p style={{ fontSize: 12.5, color: c.ink2, marginTop: 2, lineHeight: 1.35, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{tenant.address}</p>}
              {estado && (
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6, marginTop: 6, fontSize: 12, fontWeight: 700, color: estado.on ? (oscuro ? "#4ADE80" : "#15803D") : (oscuro ? "#fca5a5" : "#B91C1C") }}>
                  <i style={{ width: 7, height: 7, borderRadius: "50%", background: estado.on ? "#22C55E" : "#EF4444", boxShadow: `0 0 0 3px ${estado.on ? "rgba(34,197,94,.18)" : "rgba(239,68,68,.15)"}` }} />{estado.t}
                </span>
              )}
            </div>
          </div>
        </div>

        <div style={{ flex: 1, overflowY: "auto", paddingBottom: 8 }}>
          {(secciones.length > 0 || tenant.showTableMenu) && <>
            {titulo("La tienda")}
            {secciones.map((sc) => {
              const activo = !!sc.activo;
              const st2: React.CSSProperties = { ...fila, ...(activo ? { background: `color-mix(in srgb, ${primaryColor} 10%, transparent)`, boxShadow: `inset 3px 0 0 ${primaryColor}` } : {}) };
              const inner = <><span style={{ color: primaryColor, display: "flex" }}>{sc.icon}</span><span style={{ flex: 1, color: activo ? primaryColor : c.ink }}>{sc.label}</span>{!activo && <ChevronRight size={16} color={c.sec} />}</>;
              return sc.href
                ? <a key={sc.key} href={sc.href} target="_blank" rel="noopener noreferrer" style={st2}>{inner}</a>
                : <button key={sc.key} type="button" style={st2} onClick={() => { requestClose(); sc.onClick?.(); }}>{inner}</button>;
            })}
            {tenant.showTableMenu && (
              <a href={`https://quierocomer.com/qr/${tenant.slug}`} target="_blank" rel="noopener noreferrer" style={fila}>
                <span style={{ color: primaryColor, display: "flex" }}><QrCode size={20} /></span><span style={{ flex: 1 }}>Carta mesa</span><ChevronRight size={16} color={c.sec} />
              </a>
            )}
          </>}

          {redes.length > 0 && <>
            {titulo("Síguenos y contáctanos")}
            <div style={{ padding: "2px 20px 4px" }}><RedesLocal tenant={tenant} oscuro={oscuro} /></div>
          </>}

          {hayApp && <>
            {titulo("Nuestra app")}
            <div style={{ margin: "0 16px", padding: 14, borderRadius: 16, background: oscuro ? "rgba(255,255,255,.05)" : `color-mix(in srgb, ${primaryColor} 6%, #FAF9F7)`, border: `1px solid ${c.line}` }}>
              <p style={{ fontSize: 14, fontWeight: 700, color: c.ink }}>Pide más rápido desde la app</p>
              <p style={{ fontSize: 12.5, color: c.ink2, margin: "2px 0 12px" }}>Tus pedidos, cupones y favoritos siempre a mano.</p>
              <BotonesApp tenant={tenant} oscuro={oscuro} />
            </div>
          </>}
        </div>

        <a href="https://quierocomer.com" target="_blank" rel="noopener noreferrer" style={{ padding: "12px 20px calc(12px + env(safe-area-inset-bottom))", borderTop: `1px solid ${c.line}`, fontSize: 11, color: c.sec, textAlign: "center", textDecoration: "none" }}>
          Creado por <b style={{ fontWeight: 600 }}>QuieroComer.com</b>
        </a>
      </div>
    </div>
  );
}
