"use client";
// Configuración › Integraciones: contraseña de Delifast (dueño, 4 dic 2026).
// Solo aparece cuando Delifast rechazó el último inicio de sesión (authErrorAt), para que el local la
// actualice y no se corte el seguimiento del repartidor ni el cierre automático. Más adelante pasa al
// superadmin (004: las credenciales de Delifast solo ahí). Misma API de siempre: PUT /api/panel/delifast-credentials.

import { useEffect, useState } from "react";
import { Btn } from "@/components/v2/ui";

type Df = { email: string; plataforma: string; hasPass: boolean };

export default function DelifastClave({ rid, onListo }: { rid: string; onListo: (t: string) => void }) {
  const [df, setDf] = useState<Df | null>(null);
  const [pass, setPass] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setDf(null);
    let vivo = true;
    fetch(`/api/admin/locales/${rid}`).then((r) => (r.ok ? r.json() : null)).then((j) => {
      const f = j?.ecommerceConfig?.delifast;
      if (vivo && f?.enabled === true && f.authErrorAt) setDf({ email: f.email || "", plataforma: f.plataforma || "", hasPass: !!f.password });
    }).catch(() => {});
    return () => { vivo = false; };
  }, [rid]);

  if (!df) return null;
  async function guardar() {
    if (!df) return;
    setGuardando(true); setError(null);
    const body: Record<string, unknown> = { restaurantId: rid, email: df.email.trim(), plataforma: df.plataforma.trim() };
    if (pass) body.password = pass;
    const r = await fetch("/api/panel/delifast-credentials", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    setGuardando(false);
    if (r?.ok) { setDf(null); setPass(""); onListo("Contraseña de Delifast actualizada"); }
    else setError("No se pudo guardar. Revisa los datos e inténtalo de nuevo.");
  }
  return (
    <div className="q-box" style={{ marginTop: 10, borderColor: "#FECACA" }}>
      <div className="q-eb">Delifast · contraseña rechazada</div>
      <p className="q-err" style={{ margin: "0 0 10px" }}>Delifast rechazó el último inicio de sesión. Si te cambiaron la contraseña, actualízala aquí para que el seguimiento del repartidor y el cierre automático sigan funcionando.</p>
      <div className="q-f"><label>Correo</label><input value={df.email} onChange={(e) => setDf({ ...df, email: e.target.value })} /></div>
      <div className="q-f"><label>Plataforma</label><input value={df.plataforma} onChange={(e) => setDf({ ...df, plataforma: e.target.value })} /></div>
      <div className="q-f"><label>Contraseña nueva</label><input type="password" value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="new-password" /></div>
      {error && <p className="q-err">{error}</p>}
      <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 8 }}><Btn kind="pri" disabled={guardando || !pass} onClick={guardar}>Guardar contraseña</Btn></div>
    </div>
  );
}
