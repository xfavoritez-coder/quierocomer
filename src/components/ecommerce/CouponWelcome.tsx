"use client";

import { useEffect, useState } from "react";
import { capturePendingCouponFromUrl, clearPendingCoupon } from "@/lib/ecommerce/pendingCoupon";

type State =
  | { kind: "ok"; code: string; label: string | null }
  | { kind: "error"; code: string; error: string };

// Errores definitivos: el cupón no se podrá usar en esta tienda aunque agregue más productos.
const FINAL = /no encontrado|ya fue utilizado|no es válido en esta tienda|límite de usos|expir|vencid|inactiv/i;

/**
 * Bienvenida al entrar con un link con cupón (?coupon=CODE, p. ej. el email de "te extrañamos").
 * Guarda el cupón para que el checkout lo aplique solo y le cuenta al cliente que ya está listo.
 * Va en todas las tiendas (todos los temas y la página de marca).
 */
export default function CouponWelcome({ restaurantSlug, color }: { restaurantSlug: string; color?: string | null }) {
  const [state, setState] = useState<State | null>(null);
  const accent = color && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(color) ? color : "#111";
  // Texto sobre el color del local: negro si el color es claro (ej. amarillo), blanco si es oscuro.
  const hex = accent.length === 4 ? accent.replace(/^#(.)(.)(.)$/, "#$1$1$2$2$3$3") : accent;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const onAccent = 0.2126 * r + 0.7152 * g + 0.0722 * b > 165 ? "#111" : "#fff";

  useEffect(() => {
    const code = capturePendingCouponFromUrl();
    if (!code) return;
    // Se saca el cupón de la URL: si recarga o comparte el link, no vuelve a aparecer el aviso.
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete("coupon");
      window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    } catch {}
    let alive = true;
    fetch("/api/ecommerce/coupons/validate", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ restaurantSlug, code, subtotal: 0, deliveryFee: 0, orderType: "PICKUP" }),
    })
      .then((r) => r.json())
      .then((d) => {
        if (!alive) return;
        if (d.valid) setState({ kind: "ok", code, label: d.coupon?.label ?? null });
        else if (d.error && FINAL.test(d.error)) { clearPendingCoupon(); setState({ kind: "error", code, error: d.error }); }
        else setState({ kind: "ok", code, label: null }); // p. ej. monto mínimo: se valida al pagar
      })
      .catch(() => { if (alive) setState({ kind: "ok", code, label: null }); });
    return () => { alive = false; };
  }, [restaurantSlug]);

  useEffect(() => {
    if (!state) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setState(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [state]);

  if (!state) return null;
  const ok = state.kind === "ok";
  const pct = ok && state.label ? state.label.match(/(\d{1,3})\s*%/)?.[1] : null;

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="qc-coupon-title" onClick={() => setState(null)}
      style={{ position: "fixed", inset: 0, zIndex: 9999, display: "grid", placeItems: "center", padding: 20, background: "rgba(0,0,0,.55)", backdropFilter: "blur(6px)", animation: "qcCouponFade .25s ease-out" }}>
      <style>{`@keyframes qcCouponFade{from{opacity:0}to{opacity:1}}@keyframes qcCouponPop{from{opacity:0;transform:translateY(16px) scale(.96)}to{opacity:1;transform:none}}`}</style>
      <div onClick={(e) => e.stopPropagation()}
        style={{ width: "100%", maxWidth: 380, borderRadius: 26, background: "#fff", color: "#111", textAlign: "center", overflow: "hidden", boxShadow: "0 30px 80px -20px rgba(0,0,0,.5)", animation: "qcCouponPop .35s cubic-bezier(.2,.8,.2,1)", fontFamily: "var(--font-sans, ui-sans-serif), -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" }}>
        <div style={{ padding: "26px 24px 22px", background: ok ? accent : "#f4f4f5", color: ok ? onAccent : "#111" }}>
          <div style={{ fontSize: 40, lineHeight: 1 }}>{ok ? "🎁" : "😕"}</div>
          {ok && pct && <div style={{ fontSize: 46, fontWeight: 900, letterSpacing: "-.03em", marginTop: 10, lineHeight: 1 }}>{pct}% OFF</div>}
          <div id="qc-coupon-title" style={{ fontSize: 20, fontWeight: 800, marginTop: 10, letterSpacing: "-.01em" }}>
            {ok ? "¡Tu descuento está listo!" : "Este cupón no se puede usar"}
          </div>
        </div>
        <div style={{ padding: "20px 24px 24px" }}>
          <div style={{ fontSize: 15, color: "#555", lineHeight: 1.5 }}>
            {ok
              ? <>Ya quedó guardado y <b style={{ color: "#111" }}>se aplica solo al pagar</b>. Pide lo que quieras de la carta.</>
              : <>{state.error}. Igual puedes pedir lo que quieras de la carta.</>}
          </div>
          <div style={{ display: "inline-block", marginTop: 14, padding: "7px 14px", borderRadius: 10, border: `1.5px dashed ${ok ? accent : "#bbb"}`, fontFamily: "ui-monospace, monospace", fontWeight: 700, fontSize: 14, letterSpacing: ".04em", color: ok ? (onAccent === "#111" ? "#111" : accent) : "#888", textDecoration: ok ? "none" : "line-through" }}>
            {state.code}
          </div>
          <button onClick={() => setState(null)} autoFocus
            style={{ display: "block", width: "100%", marginTop: 20, padding: "14px 0", border: "none", borderRadius: 14, background: ok ? accent : "#111", color: ok ? onAccent : "#fff", fontWeight: 800, fontSize: 16, cursor: "pointer", fontFamily: "inherit", outline: "none" }}>
            Ver la carta
          </button>
        </div>
      </div>
    </div>
  );
}
