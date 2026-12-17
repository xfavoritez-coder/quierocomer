"use client";
// Vista previa en vivo de la tienda online (Configuración › Diseño): un celular con el
// header, banner, categorías, productos y botón del carrito usando los colores, el tema,
// la tipografía y la foto de fondo que el local está eligiendo. No guarda nada.
import type { EcommerceStoreConfig } from "@/lib/ecommerce/store-config";
import { storeFontById, bgPhotoLayer } from "@/lib/ecommerce/storeFonts";

function oscuro(hex: string): boolean {
  const h = hex.replace("#", "");
  const f = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  const r = parseInt(f.slice(0, 2), 16), g = parseInt(f.slice(2, 4), 16), b = parseInt(f.slice(4, 6), 16);
  if ([r, g, b].some((n) => Number.isNaN(n))) return false;
  return (r * 299 + g * 587 + b * 114) / 1000 < 140;
}

const PLATOS = [
  { n: "Gyozas de cerdo", d: "6 unidades, salsa ponzu de la casa", p: "$5.900", c: "#E8D5B5" },
  { n: "Ramen tonkotsu", d: "Caldo de 12 horas, chashu y huevo", p: "$10.900", c: "#D9B98C" },
];

export default function StoreDesignPreview({ cfg, nombre, logoUrl }: { cfg: EcommerceStoreConfig; nombre: string; logoUrl?: string | null }) {
  const impact = cfg.theme === "impact";
  const fuente = storeFontById(cfg.storeFont);
  const fam = fuente?.family ?? (cfg.theme === "modern" ? "'DM Sans', Inter, system-ui, sans-serif" : impact ? "'DM Sans', Inter, system-ui, sans-serif" : "Inter, system-ui, sans-serif");
  const pageBg = impact ? "#0b0b0b" : cfg.pageBgColor;
  const fondo = !impact && cfg.pageBgImageUrl ? bgPhotoLayer(cfg.pageBgImageUrl, pageBg, cfg.pageBgImageVeil) : pageBg;
  const headInk = oscuro(cfg.headerBgColor) ? "#fff" : "#1C1917";
  const ink = impact || oscuro(pageBg) ? "#F5F5F4" : "#1C1917";
  const sub = impact || oscuro(pageBg) ? "rgba(245,245,244,.62)" : "#78716C";
  const tarjeta = impact ? "#161616" : cfg.theme === "modern" ? "rgba(255,255,255,.86)" : "#fff";
  const banner = !impact && cfg.bannerUrl;

  return (
    <div style={{ display: "flex", justifyContent: "center" }}>
      {fuente && <link rel="stylesheet" href={`https://fonts.googleapis.com/css2?family=${fuente.google}&display=swap`} />}
      <div style={{ width: 268, borderRadius: 34, padding: 9, background: "#1f1f1f", boxShadow: "0 18px 40px rgba(23,22,15,.18)" }}>
        <div style={{ height: 520, borderRadius: 26, overflow: "hidden", display: "flex", flexDirection: "column", background: fondo, fontFamily: fam, position: "relative" }}>
          {/* Header */}
          <div style={{ background: cfg.headerBgColor, padding: "26px 14px 11px", display: "flex", alignItems: "center", gap: 9, flex: "none" }}>
            {logoUrl
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={logoUrl} alt="" style={{ width: 30, height: 30, borderRadius: 999, objectFit: "cover", background: "#fff" }} />
              : <span style={{ width: 30, height: 30, borderRadius: 999, background: cfg.primaryColor, color: "#fff", display: "grid", placeItems: "center", fontWeight: 800, fontSize: 13 }}>{(nombre || "T").trim().charAt(0).toUpperCase()}</span>}
            <span style={{ flex: 1, minWidth: 0, fontWeight: 800, fontSize: 14, color: headInk, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{nombre || "Tu local"}</span>
            <span style={{ width: 28, height: 28, borderRadius: 999, border: `1.5px solid ${headInk}33`, display: "grid", placeItems: "center" }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={headInk} strokeWidth="2"><path d="M6 6h15l-1.5 9h-12z" /><circle cx="9" cy="20" r="1.4" /><circle cx="18" cy="20" r="1.4" /><path d="M6 6 5 3H2" /></svg>
            </span>
          </div>

          <div style={{ flex: 1, overflow: "hidden", padding: "10px 12px 0" }}>
            {banner && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={cfg.bannerUrl!} alt="" style={{ width: "100%", height: 78, objectFit: "cover", borderRadius: 12, display: "block", marginBottom: 10 }} />
            )}
            {/* Categorías */}
            <div style={{ display: "flex", gap: 6, marginBottom: 12, overflow: "hidden" }}>
              {["Entradas", "Ramen", "Bebidas"].map((c, i) => (
                <span key={c} style={{ flex: "none", padding: "5px 11px", borderRadius: 999, fontSize: 11.5, fontWeight: 700, background: i === 0 ? cfg.primaryColor : impact ? "#1f1f1f" : "rgba(255,255,255,.9)", color: i === 0 ? "#fff" : ink, border: i === 0 ? "none" : `1px solid ${impact ? "#2a2a2a" : "rgba(0,0,0,.07)"}` }}>{c}</span>
              ))}
            </div>
            <p style={{ margin: "0 0 8px", fontSize: 11, fontWeight: 800, letterSpacing: ".14em", textTransform: "uppercase", color: cfg.categoryColor }}>Entradas</p>
            {PLATOS.map((pl) => (
              <div key={pl.n} style={{ display: "flex", gap: 10, alignItems: "center", padding: 9, borderRadius: 14, background: tarjeta, border: `1px solid ${impact ? "#222" : "rgba(0,0,0,.05)"}`, marginBottom: 8 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <p style={{ margin: 0, fontSize: 13.5, fontWeight: 700, color: ink, lineHeight: 1.25 }}>{pl.n}</p>
                  <p style={{ margin: "3px 0 5px", fontSize: 11.5, color: sub, lineHeight: 1.35 }}>{pl.d}</p>
                  <p style={{ margin: 0, fontSize: 13, fontWeight: 800, color: cfg.primaryColor }}>{pl.p}</p>
                </div>
                <div style={{ width: 62, height: 62, borderRadius: 11, flex: "none", background: `radial-gradient(circle at 38% 35%, #fff6 0 18%, transparent 19%), ${pl.c}` }} />
              </div>
            ))}
          </div>

          {/* Carrito */}
          <div style={{ padding: "10px 12px 14px", flex: "none" }}>
            <div style={{ borderRadius: 14, background: cfg.primaryColor, color: "#fff", padding: "11px 14px", display: "flex", justifyContent: "space-between", fontSize: 13, fontWeight: 800 }}>
              <span>Ver carrito · 2</span><span>$16.800</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
