"use client";
// Mi perfil v2 (004 · «Usuarios y Mi perfil»). Mismas APIs que /panel/perfil:
// GET/PUT /api/panel/profile y el resumen semanal en PUT /api/admin/locales/[id].
// Sin «Cambiar foto» ni «Cambiada hace…»: hoy no existen esos datos (ver 005).

import { useEffect, useState } from "react";
import { LogOut } from "lucide-react";
import { useSessionContext } from "@/lib/admin/SessionContext";
import { usePanelLang } from "@/lib/i18n/panel";
import { Btn, Toast, V2Styles, initials } from "@/components/v2/ui";

import CargaQC from "@/components/v2/CargaQC";
const passOk = (s: string) => s.length >= 8 && /\d/.test(s);

export default function MiPerfil() {
  const session = useSessionContext();
  const { lang, setLang } = usePanelLang();
  const rid = session?.selectedRestaurantId || null;
  const esDueno = session?.role === "OWNER";
  const [cargado, setCargado] = useState(false);
  const [propio, setPropio] = useState(true); // false = miembro del equipo (su perfil lo administra el dueño)
  const [nombre, setNombre] = useState("");
  const [correo, setCorreo] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [semanal, setSemanal] = useState<boolean | null>(null);
  const [pwAbierto, setPwAbierto] = useState(false);
  const [pw1, setPw1] = useState("");
  const [pw2, setPw2] = useState("");
  const [guardando, setGuardando] = useState<"" | "datos" | "pw">("");
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const avisar = (t: string) => { setToast(t); setTimeout(() => setToast(null), 2600); };

  useEffect(() => {
    if (!session || session.loading) return;
    fetch("/api/panel/profile").then((r) => r.json()).then((d) => {
      if (d.error) { setPropio(false); setNombre(session.name || ""); return; }
      setNombre(d.name || ""); setCorreo(d.email || ""); setWhatsapp(d.whatsapp || "");
    }).catch(() => setPropio(false)).finally(() => setCargado(true));
    if (rid && esDueno) fetch(`/api/admin/locales/${rid}`).then((r) => r.json()).then((d) => { if (typeof d.weeklyEmailEnabled === "boolean") setSemanal(d.weeklyEmailEnabled); }).catch(() => {});
  }, [session, rid, esDueno]);

  async function guardarDatos() {
    setError(null);
    if (!nombre.trim()) return setError("Escribe tu nombre");
    setGuardando("datos");
    try {
      const r = await fetch("/api/panel/profile", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: nombre.trim(), email: correo.trim(), whatsapp: whatsapp.trim() || null }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "No se pudo guardar");
      avisar("Tus datos quedaron guardados");
    } catch (e) { setError((e as Error).message); }
    setGuardando("");
  }
  async function cambiarClave() {
    setError(null);
    setGuardando("pw");
    try {
      const r = await fetch("/api/panel/profile", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ newPassword: pw1 }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "No se pudo cambiar la contraseña");
      setPwAbierto(false); setPw1(""); setPw2(""); avisar("Contraseña cambiada");
    } catch (e) { setError((e as Error).message); }
    setGuardando("");
  }
  async function toggleSemanal() {
    if (!rid || semanal === null) return;
    const next = !semanal;
    const r = await fetch(`/api/admin/locales/${rid}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ weeklyEmailEnabled: next }) });
    if (r.ok) { setSemanal(next); avisar(next ? "Recibirás el resumen cada lunes" : "Ya no te llegará el resumen semanal"); }
  }

  const reglas: [string, boolean][] = [["Al menos 8 caracteres", pw1.length >= 8], ["Un número", /\d/.test(pw1)], ["Las dos coinciden", !!pw1 && pw1 === pw2]];
  const rolTxt = esDueno ? "Dueña" : session?.role === "ADMIN" ? "Administrador" : "Equipo";
  const sucTxt = (session?.restaurants.length || 0) > 1 && esDueno ? "Todas las sucursales" : session?.restaurants.find((r) => r.id === rid)?.name || "";

  return (
    <div className="q">
      <V2Styles /><Estilos />
      <div className="mp-h">
        <span className="mp-av">{initials(nombre || session?.name)}</span>
        <div style={{ flex: 1, minWidth: 0 }}><h1>{nombre || session?.name || "Mi perfil"}</h1><div className="mp-m">{rolTxt}{sucTxt ? ` · ${sucTxt}` : ""}</div></div>
      </div>

      <div className="mp-g">
        <div className="q-box mp-b">
          <div className="q-eb">Tus datos</div>
          {!cargado ? <CargaQC enPagina /> : propio ? <>
            <div className="q-f"><label>Nombre</label><input value={nombre} onChange={(e) => setNombre(e.target.value)} /></div>
            <div className="q-f"><label>Correo</label><input type="email" value={correo} onChange={(e) => setCorreo(e.target.value)} /><small className="q-hint">Con este correo entras a QuieroComer.</small></div>
            <div className="q-f"><label>WhatsApp</label><input value={whatsapp} placeholder="+56 9 1234 5678" onChange={(e) => setWhatsapp(e.target.value)} /></div>
            <div className="mp-a"><Btn kind="pri" disabled={guardando === "datos"} onClick={guardarDatos}>{guardando === "datos" ? "Guardando…" : "Guardar"}</Btn></div>
          </> : <p className="mp-mut">Tu nombre, correo y contraseña los administra el dueño de la cuenta en Usuarios. Pídele que los cambie si lo necesitas.</p>}
        </div>

        <div className="q-box mp-b">
          {propio && <>
            <div className="q-eb">Contraseña</div>
            {pwAbierto ? <>
              <div className="q-f"><label>Contraseña nueva</label><input type="password" value={pw1} placeholder="Escribe tu nueva contraseña" onChange={(e) => setPw1(e.target.value)} autoComplete="new-password" /></div>
              <div className="q-f"><label>Repítela</label><input type="password" value={pw2} placeholder="La misma otra vez" onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" /></div>
              <div className="mp-pwr">{reglas.map(([t, ok]) => <span key={t} className={ok ? "ok" : ""}>{ok ? "✓" : "○"} {t}</span>)}</div>
              <div className="mp-a"><Btn onClick={() => { setPwAbierto(false); setPw1(""); setPw2(""); }}>Cancelar</Btn><Btn kind="pri" disabled={!reglas.every((x) => x[1]) || !passOk(pw1) || guardando === "pw"} onClick={cambiarClave}>Cambiar contraseña</Btn></div>
            </> : <>
              <div className="mp-r"><span className="mp-dots">••••••••••</span></div>
              <div className="mp-a"><Btn onClick={() => setPwAbierto(true)}>Cambiar contraseña</Btn></div>
            </>}
          </>}
          {esDueno && semanal !== null && <>
            <div className="q-eb">Correos que recibes</div>
            <div className="mp-r mp-sw"><div><b>Resumen semanal</b><small>Cada lunes, cómo le fue a tu local la semana anterior</small></div>
              <button type="button" role="switch" aria-checked={semanal} aria-label="Resumen semanal" className={`q-swb${semanal ? " on" : ""}`} onClick={toggleSemanal} /></div>
          </>}
          <div className="q-eb">Preferencias</div>
          <div className="mp-r" style={{ borderBottom: 0 }}><b>Idioma</b>
            <select className="mp-sel" value={lang} onChange={(e) => setLang(e.target.value as "es" | "en")}><option value="es">Español</option><option value="en">English</option></select></div>
        </div>
      </div>
      {error && <p className="q-err" style={{ maxWidth: 980 }}>{error}</p>}
      <div className="mp-out"><button type="button" className="mp-logout" onClick={() => session?.logout()}><LogOut />Cerrar sesión</button></div>
      <Toast text={toast} />
    </div>
  );
}

function Estilos() {
  return <style>{`
    .mp-h{display:flex;align-items:center;gap:16px;margin-bottom:18px;max-width:980px}.mp-h h1{margin:0;font-size:26px}.mp-m{color:var(--ink2);font-size:14px;margin-top:2px}
    .mp-av{width:64px;height:64px;border-radius:50%;background:#57534E;color:#fff;display:grid;place-items:center;font-weight:700;font-size:21px;flex:none}
    .mp-g{display:grid;grid-template-columns:1fr 1fr;gap:12px;align-items:start;max-width:980px}
    .mp-b{padding:16px}.mp-b .q-eb{margin-top:18px;padding-left:0;padding-right:0}.mp-b .q-eb:first-child{margin-top:0}
    .mp-a{display:flex;justify-content:flex-end;gap:8px;margin-top:12px}
    .mp-r{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:8px 0;border-bottom:1px solid #F3F1EC;font-size:14px}.mp-r b{font-weight:600}
    .mp-sw small{display:block;color:var(--ink3);font-size:12.5px}.mp-dots{letter-spacing:2px}
    .mp-pwr{display:grid;gap:4px;margin-top:4px;font-size:12.5px;color:var(--ink3)}.mp-pwr .ok{color:#15803D;font-weight:600}
    .q .mp-sel{width:auto;padding:7px 10px;border:1px solid var(--pline);border-radius:10px;background:#fff;font:inherit;font-size:14px}
    .mp-mut{color:var(--ink2);font-size:14px;line-height:1.5;margin:0}
    .mp-out{margin-top:16px;max-width:980px}
    .q .mp-logout{display:inline-flex;align-items:center;gap:6px;padding:7px 12px;border:1px solid var(--pline);border-radius:10px;background:#fff;box-shadow:none;color:#B91C1C;font:inherit;font-size:13.5px;font-weight:600;cursor:pointer}
    .mp-logout svg{width:15px;height:15px}
    @media(max-width:760px){.mp-g{grid-template-columns:1fr}.mp-h h1{font-size:22px}}
  `}</style>;
}
