"use client";
// Configuración › Notificaciones v2 (004). Junta los avisos que hoy están repartidos:
// - correo por cada pedido de la tienda (ecommerceStoreConfig.orderNotifyEmail, vía /api/panel/ecommerce/settings),
// - notificaciones en este dispositivo (push, /api/panel/push/subscribe, igual que Tienda › Configuración),
// - resumen semanal por correo (Restaurant.weeklyEmailEnabled, vía /api/admin/locales/[id]).

import { useEffect, useState } from "react";
import { useSessionContext } from "@/lib/admin/SessionContext";
import { Btn, Toast, V2Styles } from "@/components/v2/ui";

function b64(base64String: string) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const raw = atob((base64String + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

export default function Notificaciones() {
  const session = useSessionContext();
  const rid = session?.selectedRestaurantId || null;
  const tienda = !!session?.restaurants.find((r) => r.id === rid)?.ecommerceEnabled;
  const [cfg, setCfg] = useState<Record<string, unknown> | null>(null);
  const [correo, setCorreo] = useState("");
  const [semanal, setSemanal] = useState<boolean | null>(null);
  const [push, setPush] = useState<"cargando" | "activo" | "inactivo" | "bloqueado" | "no">("cargando");
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const avisar = (t: string) => { setToast(t); setTimeout(() => setToast(null), 2600); };

  useEffect(() => {
    if (!rid) return;
    fetch(`/api/admin/locales/${rid}`).then((r) => (r.ok ? r.json() : null)).then((d) => { if (d && typeof d.weeklyEmailEnabled === "boolean") setSemanal(d.weeklyEmailEnabled); }).catch(() => {});
    if (tienda) fetch(`/api/panel/ecommerce/settings?restaurantId=${rid}`).then((r) => (r.ok ? r.json() : null)).then((d) => { if (d?.config) { setCfg(d.config); setCorreo((d.config.orderNotifyEmail as string) || ""); } }).catch(() => {});
  }, [rid, tienda]);
  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator) || !("PushManager" in window)) { setPush("no"); return; }
    if (typeof Notification !== "undefined" && Notification.permission === "denied") { setPush("bloqueado"); return; }
    navigator.serviceWorker.getRegistration("/sw-orders.js").then((reg) => reg?.pushManager.getSubscription()).then((s) => setPush(s ? "activo" : "inactivo")).catch(() => setPush("inactivo"));
  }, []);

  async function guardarCorreo() {
    if (!rid || !cfg) return;
    setError(null);
    const v = correo.trim();
    if (v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return setError("Escribe un correo válido");
    const r = await fetch("/api/panel/ecommerce/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: rid, config: { ...cfg, orderNotifyEmail: v || null } }) }).catch(() => null);
    if (r?.ok) { const d = await r.json(); setCfg(d.config); avisar(v ? `Los avisos llegan a ${v}` : "Ya no te llegarán correos por pedido"); }
    else setError("No se pudo guardar el correo");
  }
  async function togglePush() {
    if (!rid) return;
    try {
      if (push === "activo") {
        const reg = await navigator.serviceWorker.getRegistration("/sw-orders.js");
        const s = await reg?.pushManager.getSubscription();
        if (s) { await fetch("/api/panel/push/subscribe", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: s.endpoint }) }); await s.unsubscribe(); }
        setPush("inactivo"); avisar("Notificaciones desactivadas en este dispositivo"); return;
      }
      const reg = await navigator.serviceWorker.register("/sw-orders.js");
      await navigator.serviceWorker.ready;
      const perm = await Notification.requestPermission();
      if (perm !== "granted") { setPush("bloqueado"); return; }
      let s = await reg.pushManager.getSubscription();
      if (!s) s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!) });
      await fetch("/api/panel/push/subscribe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: rid, subscription: s.toJSON() }) });
      setPush("activo"); avisar("Te avisaremos en este dispositivo");
    } catch { setError("No se pudieron cambiar las notificaciones de este dispositivo"); }
  }
  async function toggleSemanal() {
    if (!rid || semanal === null) return;
    const r = await fetch(`/api/admin/locales/${rid}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ weeklyEmailEnabled: !semanal }) }).catch(() => null);
    if (r?.ok) { setSemanal(!semanal); avisar(!semanal ? "Recibirás el resumen cada lunes" : "Ya no te llegará el resumen semanal"); }
  }

  const sw = (on: boolean, fn: () => void, label: string, dis = false) => <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={dis} className={`q-swb${on ? " on" : ""}`} onClick={fn} />;
  return (
    <div className="q">
      <V2Styles />
      <style>{`.nt-b{padding:16px;max-width:720px}.nt-b>.q-eb{padding:0 0 6px}.nt-r{display:flex;align-items:center;gap:14px;padding:12px 0;border-top:1px solid #F3F1EC}.nt-r:first-of-type{border-top:0}
        .nt-r>div{flex:1;min-width:0}.nt-r b{display:block;font-weight:600;font-size:14px}.nt-r small{display:block;color:var(--ink3);font-size:12.5px;line-height:1.45}
        .nt-in{display:flex;gap:8px;margin-top:8px}.q .nt-in input{flex:1;min-width:0;border:1px solid var(--pline);border-radius:10px;padding:9px 12px;font:inherit;font-size:14px;background:#fff}`}</style>
      <h1 style={{ margin: "0 0 4px" }}>Notificaciones</h1>
      <p className="q-lead" style={{ margin: "0 0 16px" }}>Cómo te avisamos de lo que pasa en tu local.</p>
      <div className="q-box nt-b">
        <div className="q-eb">Avisos</div>
        {tienda && <div className="nt-r"><div><b>Correo cuando llega un pedido de la tienda</b><small>Te llega un correo por cada pedido nuevo. Déjalo vacío si no lo quieres.</small>
          <div className="nt-in"><input type="email" value={correo} placeholder="pedidos@tulocal.cl" disabled={!cfg} onChange={(e) => setCorreo(e.target.value)} /><Btn kind="pri" disabled={!cfg || correo.trim() === ((cfg?.orderNotifyEmail as string) || "")} onClick={guardarCorreo}>Guardar</Btn></div></div></div>}
        <div className="nt-r"><div><b>Notificaciones en este dispositivo</b><small>{push === "no" ? "Este navegador no permite notificaciones." : push === "bloqueado" ? "Las bloqueaste en el navegador. Permítelas en los ajustes del sitio y vuelve a intentar." : "Un aviso en este computador o celular cuando entra un pedido online, aunque no tengas la pestaña abierta."}</small></div>
          {sw(push === "activo", togglePush, "Notificaciones en este dispositivo", push === "no" || push === "bloqueado" || push === "cargando")}</div>
        {semanal !== null && <div className="nt-r"><div><b>Resumen semanal por correo</b><small>Cada lunes, cómo le fue a tu local la semana anterior.</small></div>{sw(semanal, toggleSemanal, "Resumen semanal")}</div>}
      </div>
      {error && <p className="q-err">{error}</p>}
      <Toast text={toast} />
    </div>
  );
}
