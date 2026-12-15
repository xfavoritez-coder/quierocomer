"use client";
import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

// Registro de actividad del vendedor (dueño, dic 2026): páginas que abre, botones que toca, llamadas, WhatsApp,
// correos y links que abre. Se junta en el navegador y se manda en lote cada pocos segundos (o al salir), así no
// pone más lento /ventas. Lo ve solo el administrador en Equipo › Actividad.
type Ev = { t: "vista" | "clic" | "link" | "fin"; p: string; q?: string; l?: string; h?: string; k?: string; ms?: number; at: number };

const cola: Ev[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

function enviar(beacon = false) {
  if (timer) { clearTimeout(timer); timer = null; }
  if (!cola.length) return;
  const body = JSON.stringify({ ev: cola.splice(0, 40) });
  try {
    if (beacon && navigator.sendBeacon) navigator.sendBeacon("/api/ventas/actividad", new Blob([body], { type: "application/json" }));
    else fetch("/api/ventas/actividad", { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true }).catch(() => {});
  } catch { /* nada */ }
  if (cola.length) programar();
}
function programar() { if (!timer) timer = setTimeout(() => enviar(), 5000); }
function poner(e: Ev) { cola.push(e); if (cola.length >= 30) enviar(); else programar(); }

const etiqueta = (el: Element) => {
  const a = el.getAttribute("aria-label") || el.getAttribute("title") || (el as HTMLElement).innerText || "";
  return a.replace(/\s+/g, " ").trim().slice(0, 60);
};

export default function RastreoVentas() {
  const path = usePathname();
  const desde = useRef<{ p: string; t: number } | null>(null);

  // Página vista (con el tiempo que estuvo en la anterior).
  useEffect(() => {
    const now = Date.now();
    const prev = desde.current;
    poner({ t: "vista", p: path, q: window.location.search.slice(1) || undefined, ms: prev ? now - prev.t : undefined, at: now });
    desde.current = { p: path, t: now };
  }, [path]);

  useEffect(() => {
    let ultimo = { l: "", t: 0 };
    const onClick = (ev: MouseEvent) => {
      const el = (ev.target as Element | null)?.closest?.("a,button,[role=button],summary,label");
      if (!el) return;
      const p = window.location.pathname;
      if (el.tagName === "A") {
        const href = (el as HTMLAnchorElement).getAttribute("href") || "";
        let k: string | null = null;
        if (href.startsWith("tel:")) k = "llamada";
        else if (/wa\.me\/|api\.whatsapp\.com|whatsapp:\/\//.test(href)) k = "whatsapp";
        else if (href.startsWith("mailto:")) k = "correo";
        else {
          try {
            const u = new URL(href, window.location.href);
            if (u.origin !== window.location.origin || !u.pathname.startsWith("/ventas")) k = "link";
          } catch { /* nada */ }
        }
        if (k) { poner({ t: "link", p, k, h: href.slice(0, 300), l: etiqueta(el) || undefined, at: Date.now() }); enviar(); }
        return; // los links internos de /ventas ya quedan como página vista
      }
      const l = etiqueta(el);
      if (!l) return;
      const now = Date.now();
      if (l === ultimo.l && now - ultimo.t < 1500) return;
      ultimo = { l, t: now };
      poner({ t: "clic", p, l, at: now });
    };
    const onHide = () => {
      if (document.visibilityState !== "hidden") return;
      const d = desde.current;
      poner({ t: "fin", p: window.location.pathname, ms: d ? Date.now() - d.t : undefined, at: Date.now() });
      enviar(true);
    };
    const onShow = () => { if (document.visibilityState === "visible" && desde.current) desde.current = { ...desde.current, t: Date.now() }; };
    document.addEventListener("click", onClick, true);
    document.addEventListener("visibilitychange", onHide);
    document.addEventListener("visibilitychange", onShow);
    return () => {
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("visibilitychange", onHide);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, []);

  return null;
}
