"use client";
// Usuarios v2 (004 · «Usuarios y Mi perfil»). Mismo comportamiento que usuariosPage.tsx
// con las mismas APIs de escritura (/api/panel/team). La lista viene de /api/panel/equipo,
// que junta en una sola persona los registros de varias sucursales.
// Dirección: ?buscar= ?sucursal= ?rol= y el panel en ?persona=<id>|duena|invitar.

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Plus, Search, ChevronRight, ChevronDown, Mail, Copy, KeyRound } from "lucide-react";
import { useSessionContext } from "@/lib/admin/SessionContext";
import { Box, Btn, Empty, Panel, Toast, V2Styles, initials, Girando } from "@/components/v2/ui";
import { MENU_SECCIONES, POS_SECCIONES, PRESET, RESUMEN, ROL, rolDe, type Permisos, type RolId } from "./roles";

type Persona = {
  email: string; name: string; role: "ADMIN" | "VIEWER"; status: "ACTIVE" | "PENDING" | "SUSPENDED"; weeklyEmailEnabled: boolean;
  lastLoginAt: string | null; createdAt: string; invitadoEl: string | null;
  menuSections: string[] | null; posSections: string[] | null; isGarzon: boolean; inviteToken: string | null;
  registros: { id: string; restaurantId: string; status: string }[];
};
type Datos = {
  sucursales: { id: string; name: string }[];
  dueno: { id: string; name: string; email: string; lastLoginAt: string | null; weeklyEmailEnabled: boolean } | null;
  personas: Persona[];
};
type Fila = {
  key: string; nombre: string; email: string; rol: RolId; propio: boolean; sucursales: string[];
  ultimo: string | null; estado: "ACTIVE" | "PENDING" | "SUSPENDED"; duena?: boolean; p?: Persona;
};

const tiempo = (iso: string | null) => {
  if (!iso) return "Nunca";
  const d = new Date(iso), ahora = new Date(), min = (ahora.getTime() - d.getTime()) / 6e4;
  if (min < 5) return "Ahora";
  const hm = d.toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "America/Santiago" });
  const dia = (x: Date) => x.toLocaleDateString("es-CL", { timeZone: "America/Santiago" });
  if (dia(d) === dia(ahora)) return `Hoy ${hm}`;
  if (dia(d) === dia(new Date(ahora.getTime() - 864e5))) return `Ayer ${hm}`;
  return d.toLocaleDateString("es-CL", { day: "numeric", month: "short", timeZone: "America/Santiago" }).replace(".", "");
};
const hace = (iso: string | null) => {
  if (!iso) return "";
  const dias = Math.floor((Date.now() - new Date(iso).getTime()) / 864e5);
  return dias <= 0 ? "hoy" : dias === 1 ? "ayer" : `hace ${dias} días`;
};
const passOk = (s: string) => s.length >= 8 && /\d/.test(s);

function irA(params: Record<string, string | null>, push = false) {
  const u = new URL(window.location.href);
  for (const [k, v] of Object.entries(params)) v ? u.searchParams.set(k, v) : u.searchParams.delete(k);
  (push ? window.history.pushState : window.history.replaceState).call(window.history, null, "", u.pathname + u.search);
}

export default function Usuarios() {
  const session = useSessionContext();
  const rid = session?.selectedRestaurantId || null, miRol = session?.role, miNombre = session?.name;
  const [d, setD] = useState<Datos | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [buscar, setBuscar] = useState("");
  const [suc, setSuc] = useState("");
  const [rolF, setRolF] = useState("todos");
  const [abierto, setAbierto] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const avisar = (t: string) => { setToast(t); setTimeout(() => setToast(null), 2600); };

  const cargar = useCallback(async () => {
    if (!rid) return;
    try {
      const r = await fetch(`/api/panel/equipo?restaurantId=${rid}`);
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "No se pudo cargar tu equipo");
      setD(j); setErr(null);
    } catch (e) { setErr((e as Error).message); }
  }, [rid]);
  useEffect(() => { cargar(); }, [cargar]);

  const leerUrl = useCallback(() => {
    const q = new URLSearchParams(window.location.search);
    setBuscar(q.get("buscar") || ""); setSuc(q.get("sucursal") || ""); setRolF(q.get("rol") || "todos"); setAbierto(q.get("persona"));
  }, []);
  useEffect(() => { leerUrl(); window.addEventListener("popstate", leerUrl); return () => window.removeEventListener("popstate", leerUrl); }, [leerUrl]);

  const nombreSuc = useMemo(() => new Map((d?.sucursales || []).map((s) => [s.id, s.name])), [d]);
  const filas: Fila[] = useMemo(() => {
    if (!d) return [];
    const out: Fila[] = [];
    if (d.dueno) out.push({ key: "duena", nombre: d.dueno.name || "Dueña", email: d.dueno.email, rol: "duena", propio: false, sucursales: d.sucursales.map((s) => s.id), ultimo: d.dueno.lastLoginAt, estado: "ACTIVE", duena: true });
    for (const p of d.personas) {
      const { rol, propio } = rolDe(p);
      out.push({ key: p.registros[0].id, nombre: p.name, email: p.email, rol, propio, sucursales: p.registros.map((r) => r.restaurantId), ultimo: p.lastLoginAt, estado: p.status, p });
    }
    return out;
  }, [d]);
  const esYo = (f: Fila) => (miRol === "OWNER" ? !!f.duena : !f.duena && f.nombre === miNombre);

  const base = filas.filter((f) => (!suc || f.sucursales.includes(suc)) && (!buscar || (f.nombre + " " + f.email).toLowerCase().includes(buscar.toLowerCase())));
  const cuenta = (k: string) => base.filter((f) => (k === "pend" ? f.estado === "PENDING" : f.rol === k)).length;
  const tabs: [string, string, number][] = [["todos", "Todos", base.length],
    ...(Object.keys(ROL) as RolId[]).filter((k) => cuenta(k)).map((k) => [k, cuenta(k) > 1 ? ROL[k].plural : ROL[k].nombre, cuenta(k)] as [string, string, number]),
    ...(cuenta("pend") ? [["pend", "Pendientes", cuenta("pend")] as [string, string, number]] : [])];
  const lista = base.filter((f) => rolF === "todos" || (rolF === "pend" ? f.estado === "PENDING" : f.rol === rolF));
  const textoSuc = (ids: string[]) => (d && ids.length === d.sucursales.length && d.sucursales.length > 1 ? "Todas las sucursales" : ids.map((i) => nombreSuc.get(i) || "—").join(", "));

  const abrir = (k: string | null) => { setAbierto(k); irA({ persona: k }, true); };
  const reenviar = async (f: Fila) => {
    const reg = f.p?.registros.find((r) => r.status === "PENDING") || f.p?.registros[0];
    if (!reg) return;
    const r = await fetch("/api/panel/team?action=resend-invite", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ memberId: reg.id }) });
    avisar(r.ok ? `Invitación reenviada a ${f.email}` : "No se pudo reenviar la invitación");
  };

  const fila = abierto === "invitar" ? null : filas.find((f) => f.key === abierto) || null;

  if (!rid) return <div className="q"><V2Styles /><Empty title="Elige una sucursal" /></div>;
  return (
    <div className="q">
      <V2Styles /><Estilos />
      <div className="u-hd">
        <div style={{ flex: 1, minWidth: 0 }}>
          <h1>Usuarios</h1>
          <p className="q-lead">Tu equipo: quién entra a QuieroComer y qué puede ver. Cada persona entra con su propio correo y contraseña.</p>
        </div>
        <Btn kind="pri" onClick={() => abrir("invitar")}><Plus /><span className="u-d">Invitar persona</span><span className="u-m">Invitar</span></Btn>
      </div>

      <div className="u-bar">
        <label className="u-srch"><Search /><input value={buscar} placeholder="Buscar por nombre o correo" onChange={(e) => { setBuscar(e.target.value); irA({ buscar: e.target.value || null }); }} /></label>
        {(d?.sucursales.length || 0) > 1 && (
          <span className="u-fsel u-d"><span>Sucursal:&nbsp;</span>
            <select value={suc} onChange={(e) => { setSuc(e.target.value); irA({ sucursal: e.target.value || null }); }}>
              <option value="">Todas</option>{d!.sucursales.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select><ChevronDown /></span>
        )}
        <Link className="u-lnk u-d" href="/panel/roles">Ver qué puede hacer cada rol →</Link>
      </div>

      <div className="u-cats">
        {tabs.map(([k, l, n]) => <button key={k} className={rolF === k ? "is-on" : ""} onClick={() => { setRolF(k); irA({ rol: k === "todos" ? null : k }); }}>{l}<span>{n}</span></button>)}
      </div>

      {err && <Box className="pad"><p className="q-err" style={{ margin: 0 }}>{err}</p></Box>}
      {!d && !err && <Girando texto="Cargando tu equipo…" />}
      {d && !lista.length && <Empty title="No hay nadie con ese filtro" text="Prueba con otro rol o sucursal." />}

      {d && !!lista.length && <>
        <Box className="u-d u-tbl">
          <table>
            <thead><tr><th>Persona</th><th>Rol</th><th>Sucursales</th><th className="c">Último ingreso</th><th className="c">Estado</th><th /></tr></thead>
            <tbody>{lista.map((f) => (
              <tr key={f.key} onClick={() => abrir(f.key)}>
                <td><div className="u-pn"><Avatar f={f} /><span><b>{f.nombre}{esYo(f) && <small className="u-tu">Tú</small>}</b><small>{f.email}</small></span></div></td>
                <td><RolPill rol={f.rol} />{f.propio && <small className="u-cus">Personalizado</small>}</td>
                <td className="u-suc">{textoSuc(f.sucursales)}</td>
                <td className="c">{f.estado === "PENDING" ? <button className="u-lnk" onClick={(e) => { e.stopPropagation(); reenviar(f); }}>Reenviar invitación</button> : tiempo(f.ultimo)}</td>
                <td className="c"><Estado e={f.estado} /></td>
                <td className="c"><ChevronRight className="u-chev" /></td>
              </tr>))}
            </tbody>
          </table>
        </Box>
        <Box className="u-m u-cards">
          {lista.map((f) => (
            <button key={f.key} className="u-card" onClick={() => abrir(f.key)}>
              <Avatar f={f} size={44} />
              <span className="u-cb"><span className="u-ct"><b>{f.nombre}</b>{f.estado !== "ACTIVE" && <Estado e={f.estado} />}</span>
                <small>{ROL[f.rol].nombre} · {textoSuc(f.sucursales)}</small>
                <small className="u-mut">{f.estado === "PENDING" ? `Invitada ${hace(f.p?.invitadoEl || null)}` : `Último ingreso: ${tiempo(f.ultimo)}`}</small></span>
              <ChevronRight className="u-chev" />
            </button>))}
        </Box>
      </>}

      <Box className="u-help"><span className="u-bulb">💡</span><div><b>¿Alguien se fue del local?</b> Suspende su acceso en vez de eliminarlo: sus ventas y movimientos de caja quedan guardados con su nombre.</div></Box>

      {d && (abierto === "invitar" || fila) && (
        <PanelPersona key={abierto!} fila={fila} datos={d} rid={rid} esDueno={miRol === "OWNER"} onClose={() => abrir(null)} onListo={(t) => { avisar(t); cargar(); }} onReenviar={reenviar} />
      )}
      <Toast text={toast} />
    </div>
  );
}

function Avatar({ f, size }: { f: Fila; size?: number }) {
  const bg = f.estado === "PENDING" ? "#B5B0A6" : ROL[f.rol].color;
  return <span className="u-av" style={{ background: bg, ...(size ? { width: size, height: size, fontSize: Math.round(size / 3) } : {}) }}>{initials(f.nombre)}</span>;
}
const RolPill = ({ rol }: { rol: RolId }) => <span className="u-rol"><i style={{ background: ROL[rol].color }} />{ROL[rol].nombre}</span>;
const Estado = ({ e }: { e: Fila["estado"] }) =>
  e === "PENDING" ? <span className="u-st u-st-p">Invitación pendiente</span> : e === "SUSPENDED" ? <span className="u-st u-st-s">Suspendido</span> : <span className="u-st u-st-a">Activo</span>;

// ───────────────────────── Panel de una persona / Invitar ─────────────────────────
function PanelPersona({ fila, datos, rid, esDueno, onClose, onListo, onReenviar }: {
  fila: Fila | null; datos: Datos; rid: string; esDueno: boolean; onClose: () => void; onListo: (t: string) => void; onReenviar: (f: Fila) => void;
}) {
  const nuevo = !fila, duena = !!fila?.duena, p = fila?.p;
  const ini = fila && !duena ? rolDe(p!) : { rol: "cajero" as const, propio: false };
  const [nombre, setNombre] = useState(fila?.nombre || "");
  const [correo, setCorreo] = useState(fila?.email || "");
  const [rol, setRol] = useState<Exclude<RolId, "duena">>(ini.rol);
  const [sucs, setSucs] = useState<string[]>(fila ? fila.sucursales : [rid]);
  const [propio, setPropio] = useState(ini.propio);
  const [menu, setMenu] = useState<string[] | null>(p ? p.menuSections : PRESET.cajero.menuSections);
  const [pos, setPos] = useState<string[] | null>(p ? p.posSections : PRESET.cajero.posSections);
  const [semanal, setSemanal] = useState(p ? p.weeklyEmailEnabled : true);
  const [como, setComo] = useState<"mail" | "pw">("mail");
  const [clave, setClave] = useState("");
  const [nuevaClave, setNuevaClave] = useState<string | null>(null);
  const [confirmar, setConfirmar] = useState<null | "eliminar" | "correo">(null);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const elegirRol = (r: Exclude<RolId, "duena">) => { setRol(r); setPropio(false); setMenu(PRESET[r].menuSections); setPos(PRESET[r].posSections); };
  const permisos = (): Permisos => (propio
    ? { role: PRESET[rol].role, menuSections: menu, posSections: pos, isGarzon: rol === "garzon" }
    : PRESET[rol]);
  const toggle = (lista: string[] | null, todas: [string, string][], k: string) => {
    const b = lista === null ? todas.map((x) => x[0]) : [...lista];
    return b.includes(k) ? b.filter((x) => x !== k) : [...b, k];
  };
  const put = (memberId: string, body: Record<string, unknown>, q = "") =>
    fetch(`/api/panel/team${q}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ memberId, ...body }) });

  async function guardar() {
    setError(null);
    if (!nombre.trim()) return setError("Escribe su nombre");
    if (!sucs.length) return setError("Elige al menos una sucursal");
    const perm = permisos();
    if (Array.isArray(perm.menuSections) && perm.menuSections.length === 0) return setError("Deja al menos una sección del menú activa");
    setGuardando(true);
    try {
      if (nuevo) {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo.trim())) throw new Error("Escribe un correo válido");
        if (como === "pw" && !passOk(clave)) throw new Error("La contraseña necesita al menos 8 caracteres y un número");
        const r = await fetch("/api/panel/team", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantIds: sucs, name: nombre.trim(), email: correo.trim().toLowerCase(), role: perm.role, ...(como === "pw" ? { password: clave } : {}) }) });
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || "No se pudo invitar");
        await aplicarPermisos(correo.trim().toLowerCase(), perm);
        onListo(j.activated ? `Usuario creado: ${correo.trim()}` : `Invitación enviada a ${correo.trim()}`);
      } else if (duena) {
        onClose(); return;
      } else {
        const regs = p!.registros;
        const quitar = regs.filter((r) => !sucs.includes(r.restaurantId));
        const agregar = sucs.filter((s) => !regs.some((r) => r.restaurantId === s));
        // Solo es inválido si se quitan TODAS las actuales y no se agrega ninguna (quedaría en
        // cero). Si se mueve de sucursal (quita todas pero agrega otra) es válido: el alta de la
        // nueva ocurre ANTES de borrar las viejas, así nunca queda sin registros.
        if (quitar.length === regs.length && agregar.length === 0) throw new Error("Debe quedar en al menos una sucursal");
        for (const r of regs.filter((r) => sucs.includes(r.restaurantId))) {
          const x = await put(r.id, { name: nombre.trim(), ...perm, weeklyEmailEnabled: semanal });
          if (!x.ok) throw new Error((await x.json().catch(() => ({}))).error || "No se pudo guardar");
        }
        if (agregar.length) {
          const r = await fetch("/api/panel/team", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantIds: agregar, name: nombre.trim(), email: p!.email, role: perm.role }) });
          if (!r.ok) throw new Error((await r.json()).error || "No se pudo sumar la sucursal");
          await aplicarPermisos(p!.email, perm);
        }
        for (const r of quitar) await fetch("/api/panel/team", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ memberId: r.id }) });
        onListo("Cambios guardados");
      }
      onClose();
    } catch (e) { setError((e as Error).message); }
    setGuardando(false);
  }
  // Tras crear registros nuevos, les pone las secciones del rol (el POST solo sabe de ADMIN/VIEWER).
  async function aplicarPermisos(email: string, perm: Permisos) {
    const r = await fetch(`/api/panel/equipo?restaurantId=${rid}`);
    if (!r.ok) return;
    const j: Datos = await r.json();
    const per = j.personas.find((x) => x.email.toLowerCase() === email);
    for (const reg of per?.registros || []) await put(reg.id, { ...perm });
  }
  async function estado(st: "ACTIVE" | "SUSPENDED") {
    setGuardando(true);
    for (const r of p!.registros) await put(r.id, { status: st });
    setGuardando(false);
    onListo(st === "SUSPENDED" ? `${fila!.nombre} ya no puede entrar` : `${fila!.nombre} puede volver a entrar`); onClose();
  }
  async function eliminar() {
    setGuardando(true);
    for (const r of p!.registros) await fetch("/api/panel/team", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ memberId: r.id }) });
    setGuardando(false);
    onListo(`${fila!.nombre} salió de tu equipo`); onClose();
  }
  async function correoClave() {
    const r = await put(p!.registros[0].id, { resetPassword: true });
    setConfirmar(null);
    onListo(r.ok ? `Le enviamos el correo a ${fila!.email}` : "No se pudo enviar el correo");
    onClose();
  }
  async function ponerClave() {
    if (!nuevaClave || !passOk(nuevaClave)) return;
    const r = await put(p!.registros[0].id, { newPassword: nuevaClave });
    if (r.ok) { setNuevaClave(null); onListo("Contraseña cambiada. Entrégasela tú."); } else setError("No se pudo cambiar la contraseña");
  }
  async function entrarComo() {
    if (!p) return;
    setGuardando(true);
    setError(null);
    const reg = p.registros.find((r) => r.status === "ACTIVE") || p.registros[0];
    try {
      const r = await fetch("/api/panel/impersonate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ memberId: reg.id }) });
      if (!r.ok) { setError((await r.json().catch(() => ({}))).error || "No se pudo entrar como este usuario"); setGuardando(false); return; }
      window.location.href = "/panel";
    } catch { setError("No se pudo entrar como este usuario"); setGuardando(false); }
  }
  const link = p?.inviteToken ? `${window.location.origin}/panel/invite?token=${p.inviteToken}` : null;

  const lead = fila ? <span className="u-av" style={{ background: fila.estado === "PENDING" ? "#B5B0A6" : ROL[fila.rol].color, width: 36, height: 36, fontSize: 12 }}>{initials(fila.nombre)}</span> : undefined;
  return (
    <Panel open onClose={onClose} lead={lead} title={nuevo ? "Invitar persona" : fila!.nombre}
      footer={<><Btn onClick={onClose}>Cancelar</Btn><Btn kind="pri" disabled={guardando} onClick={guardar}>{guardando ? "Guardando…" : nuevo ? (como === "pw" ? "Crear usuario" : "Enviar invitación") : "Guardar cambios"}</Btn></>}>
      <div className="q-sec">
        <div className="q-f"><label>Nombre</label><input value={nombre} placeholder="Ej: Daniela Soto" disabled={duena} onChange={(e) => setNombre(e.target.value)} /></div>
        <div className="q-f"><label>Correo</label><input type="email" value={correo} placeholder="nombre@correo.cl" disabled={!nuevo} onChange={(e) => setCorreo(e.target.value)} />
          <small className="q-hint">{nuevo ? "Con este correo entra a QuieroComer." : duena ? "Lo cambias en Mi perfil." : "Es su usuario para entrar; no se puede cambiar. Si cambió de correo, invítala de nuevo."}</small></div>
      </div>

      <div className="q-sec"><h4>Rol</h4>
        {duena ? <div className="u-own">👑 Es la dueña de la cuenta. Su rol no se puede cambiar.</div> : (
          <div className="u-rlcs">{(Object.keys(PRESET) as Exclude<RolId, "duena">[]).map((k) => (
            <button key={k} type="button" className={`u-rlc${rol === k ? " is-on" : ""}`} onClick={() => elegirRol(k)}>
              <i style={{ background: ROL[k].color }} /><span><b>{ROL[k].nombre}</b><small>{ROL[k].desc}</small></span></button>))}
          </div>)}
      </div>

      {!duena && <>
        <div className="q-sec"><h4>Sucursales donde trabaja</h4>
          <div className="u-tgs">{datos.sucursales.map((s) => { const on = sucs.includes(s.id); return (
            <button key={s.id} type="button" className={`u-tg${on ? " is-on" : ""}`} onClick={() => setSucs(on ? sucs.filter((x) => x !== s.id) : [...sucs, s.id])}>{on ? "✓ " : ""}{s.name}</button>); })}</div>
          <small className="q-hint">Solo ve los pedidos, la caja y los datos de estas sucursales.</small>
        </div>

        <div className="q-sec"><h4>Qué puede ver {propio && <small className="u-cus">Personalizado</small>}</h4>
          {propio ? <>
            <div className="q-eb">En el menú</div>
            <div className="u-chk">{MENU_SECCIONES.map(([k, l]) => <label key={k}><input type="checkbox" checked={menu === null || menu.includes(k)} onChange={() => setMenu(toggle(menu, MENU_SECCIONES, k))} /> {l}</label>)}</div>
            <div className="q-eb" style={{ marginTop: 14 }}>Dentro del punto de venta</div>
            <p className="q-hint" style={{ margin: "0 0 6px" }}>Todos, Pedidos y Mesas los ve siempre que tenga el punto de venta.</p>
            <div className="u-chk">{POS_SECCIONES.map(([k, l]) => <label key={k}><input type="checkbox" checked={pos === null || pos.includes(k)} onChange={() => setPos(toggle(pos, POS_SECCIONES, k))} /> {l}</label>)}</div>
            <button type="button" className="u-lnk" style={{ marginTop: 12 }} onClick={() => elegirRol(rol)}>Volver a lo que trae el rol</button>
          </> : <>
            <div className="u-usec">{RESUMEN[rol].map((x) => <span key={x}>✓ {x}</span>)}</div>
            <div className="u-row"><button type="button" className="u-lnk" onClick={() => { setPropio(true); setMenu(PRESET[rol].menuSections); setPos(PRESET[rol].posSections); }}>Ajustar solo para esta persona</button>
              <Link className="u-lnk" href="/panel/roles">Ver permisos del rol →</Link></div>
          </>}
        </div>
      </>}

      {nuevo ? (
        <div className="q-sec"><h4>¿Cómo entra?</h4>
          <div className="u-rlcs">
            <button type="button" className={`u-rlc${como === "mail" ? " is-on" : ""}`} onClick={() => setComo("mail")}><i style={{ background: "#FEAC01" }} /><span><b>Le enviamos una invitación al correo</b><small>Recomendado. Crea su propia contraseña.</small></span></button>
            <button type="button" className={`u-rlc${como === "pw" ? " is-on" : ""}`} onClick={() => setComo("pw")}><i style={{ background: "#78716C" }} /><span><b>Le creo una contraseña yo</b><small>Para quien no revisa su correo. Se la entregas tú.</small></span></button>
          </div>
          {como === "pw" && <div className="q-f" style={{ marginTop: 12 }}><label>Contraseña</label><input type="text" value={clave} placeholder="Al menos 8 caracteres y un número" onChange={(e) => setClave(e.target.value)} /></div>}
        </div>
      ) : (
        <div className="q-sec"><h4>Acceso</h4>
          {fila!.estado === "PENDING" ? <>
            <div className="u-pr"><span>Invitación enviada a {fila!.email}</span><small>{hace(p?.invitadoEl || null)}</small></div>
            <div className="u-row"><Btn onClick={() => onReenviar(fila!)}><Mail />Reenviar invitación</Btn>
              {link && <Btn onClick={() => { navigator.clipboard?.writeText(link); onListo("Link copiado"); }}><Copy />Copiar link de invitación</Btn>}</div>
          </> : <>
            <div className="u-pr"><span>Último ingreso</span><small>{tiempo(fila!.ultimo)}</small></div>
            {!duena && <div className="u-row"><Btn onClick={() => setConfirmar("correo")}><Mail />Enviarle correo para cambiar contraseña</Btn><Btn onClick={() => setNuevaClave(nuevaClave === null ? "" : null)}><KeyRound />Establecer nueva contraseña</Btn></div>}
            {nuevaClave !== null && <div className="u-npw"><input type="text" value={nuevaClave} placeholder="Nueva contraseña: 8 caracteres y un número" onChange={(e) => setNuevaClave(e.target.value)} /><Btn kind="pri" disabled={!passOk(nuevaClave)} onClick={ponerClave}>Guardar contraseña</Btn></div>}
          </>}
          {/* Resumen semanal por correo: ya no se envía, se quitó el interruptor. */}
        </div>
      )}

      {esDueno && !nuevo && !duena && fila!.estado === "ACTIVE" && (
        <div className="q-sec"><h4>Entrar como {fila!.nombre}</h4>
          <p className="q-hint" style={{ margin: "0 0 10px" }}>Abre el panel tal como lo ve {fila!.nombre}, con sus permisos, para revisar o ayudarle. Podrás volver a tu cuenta cuando quieras.</p>
          <Btn disabled={guardando} onClick={entrarComo}>Ver el panel como {fila!.nombre}</Btn>
        </div>
      )}

      {!nuevo && !duena && (
        <div className="q-sec"><h4>Si deja de trabajar contigo</h4>
          <p className="q-hint" style={{ margin: "0 0 10px" }}>Suspender le quita el acceso al tiro, pero guarda sus ventas y movimientos de caja con su nombre. Lo puedes reactivar cuando quieras.</p>
          <div className="u-row">
            {fila!.estado === "SUSPENDED" ? <Btn disabled={guardando} onClick={() => estado("ACTIVE")}>Reactivar acceso</Btn> : <Btn disabled={guardando} onClick={() => estado("SUSPENDED")}>Suspender acceso</Btn>}
            <Btn kind="danger" onClick={() => setConfirmar("eliminar")}>Eliminar de tu equipo</Btn>
          </div>
        </div>
      )}
      {error && <p className="q-err">{error}</p>}

      {confirmar && (
        <div className="u-mod" onMouseDown={(e) => { if (e.target === e.currentTarget) setConfirmar(null); }}>
          <div className="u-modb" role="dialog" aria-modal="true">
            {confirmar === "eliminar" ? <>
              <h3>¿Eliminar a {fila!.nombre}?</h3>
              <p>Deja de aparecer en tu equipo y no puede entrar. Si solo dejó de trabajar contigo, mejor <b>suspende su acceso</b>: así sus ventas y movimientos de caja quedan con su nombre.</p>
              <div className="u-row" style={{ justifyContent: "flex-end" }}><Btn onClick={() => { setConfirmar(null); estado("SUSPENDED"); }}>Suspender en vez</Btn><Btn kind="danger" disabled={guardando} onClick={eliminar}>Eliminar</Btn></div>
            </> : <>
              <h3>¿Enviarle el correo?</h3>
              <p>Le llega un link a {fila!.email} para crear una contraseña nueva. Hasta que lo haga, su contraseña actual deja de funcionar.</p>
              <div className="u-row" style={{ justifyContent: "flex-end" }}><Btn onClick={() => setConfirmar(null)}>Cancelar</Btn><Btn kind="pri" onClick={correoClave}>Enviar correo</Btn></div>
            </>}
          </div>
        </div>
      )}
    </Panel>
  );
}

function Estilos() {
  return <style>{`
    .q .u-d{display:revert}.q .u-m{display:none}
    .u-hd{display:flex;align-items:flex-end;gap:16px;margin-bottom:16px}.u-hd h1{margin:0 0 4px}.u-hd .q-lead{margin:0}
    .u-bar{display:flex;gap:8px;align-items:center;background:#fff;border:1px solid var(--line);border-radius:14px;padding:8px;margin-bottom:12px}
    .u-srch{flex:1;display:flex;align-items:center;gap:8px;border:1px solid var(--pline);border-radius:10px;padding:0 12px;min-width:0;margin:0}
    .u-srch svg{width:16px;height:16px;color:var(--ink3);flex:none}.q .u-srch input{border:0;outline:0;padding:9px 0;width:100%;font:inherit;font-size:14px;background:none;box-shadow:none;margin:0}
    .u-fsel{position:relative;display:inline-flex;align-items:center;gap:5px;border:1px solid var(--pline);border-radius:999px;padding:0 28px 0 12px;font-size:13.5px;color:var(--ink);font-weight:600;white-space:nowrap}
    .q .u-fsel select{appearance:none;border:0!important;background:none!important;box-shadow:none!important;width:auto!important;min-width:0;height:auto;display:inline;font:inherit;padding:8px 0;margin:0;outline:0;cursor:pointer}
    .u-fsel svg{position:absolute;right:10px;top:50%;transform:translateY(-50%);width:14px;height:14px;pointer-events:none;color:var(--ink3)}
    .q .u-lnk{background:none;border:0;padding:0;color:#B45309;font:inherit;font-weight:600;cursor:pointer;text-decoration:underline;text-underline-offset:2px;white-space:nowrap;box-shadow:none}
    .u-bar .u-lnk{margin-left:auto;padding:0 6px}
    .u-cats{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px}
    .q .u-cats button{padding:7px 13px;border-radius:999px;background:none;box-shadow:none;border:1px solid transparent;font:inherit;font-size:13.5px;font-weight:600;color:var(--ink2);cursor:pointer}
    .u-cats button span{color:var(--ink3);font-weight:500;margin-left:5px;font-size:12px}.q .u-cats button.is-on{border-color:var(--amber);color:#B45309;background:#fff}.u-cats button.is-on span{color:#B45309}
    .u-tbl{padding:0;overflow:hidden}.u-tbl table{width:100%;border-collapse:collapse;font-size:13.5px}
    .u-tbl th{text-align:left;font:600 11px var(--mono,ui-monospace,monospace);letter-spacing:.06em;text-transform:uppercase;color:var(--ink3);padding:12px 16px;border-bottom:1px solid var(--line)}
    .u-tbl td{padding:11px 16px;border-top:1px solid #F3F1EC;vertical-align:middle}.u-tbl .c{text-align:center}
    .u-tbl tbody tr{cursor:pointer}.u-tbl tbody tr:hover td{background:#FCFBF9}
    .u-pn{display:flex;align-items:center;gap:11px;min-width:0}.u-pn b{display:block;font-weight:600}.u-pn small{display:block;color:var(--ink3);font-size:12.5px}
    .u-av{width:36px;height:36px;border-radius:50%;display:inline-grid;place-items:center;color:#fff;font-weight:700;font-size:12px;flex:none}
    .u-pn small.u-tu{display:inline;font:600 11px Inter,sans-serif;color:var(--ink3);background:#F1EFEA;padding:1px 6px;border-radius:6px;margin-left:6px}
    .u-rol{display:inline-flex;align-items:center;gap:7px;font-weight:600;white-space:nowrap}.u-rol i{width:8px;height:8px;border-radius:50%}
    .u-cus{display:inline-block;margin-left:6px;font:600 10.5px var(--mono,ui-monospace,monospace);letter-spacing:.04em;text-transform:uppercase;color:#6D28D9;background:#F3E8FF;padding:2px 6px;border-radius:6px;vertical-align:middle}
    .u-suc{color:var(--ink2);font-size:13px}
    .u-st{display:inline-block;font:600 10.5px var(--mono,ui-monospace,monospace);letter-spacing:.05em;text-transform:uppercase;padding:2px 8px;border-radius:999px;white-space:nowrap}
    .u-st-a{background:#ECFDF3;color:#15803D}.u-st-p{background:#FFF7ED;color:#B45309;box-shadow:inset 0 0 0 1px #FBD786}.u-st-s{background:#FEF2F2;color:#B91C1C;box-shadow:inset 0 0 0 1px #FECACA}
    .u-chev{width:16px;height:16px;color:var(--ink3)}
    .u-cards{padding:0}.q .u-card{display:flex;align-items:center;gap:12px;width:100%;padding:12px 14px;background:none;border:0;box-shadow:none;border-top:1px solid #F3F1EC;text-align:left;font:inherit;color:var(--ink);cursor:pointer}
    .u-card:first-child{border-top:0}.u-cb{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}.u-ct{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.u-ct b{font-weight:600}
    .u-cb small{color:var(--ink2);font-size:12.5px}.u-cb .u-mut{color:var(--ink3)}
    .u-help{display:flex;gap:12px;align-items:center;margin-top:14px;padding:14px 16px;font-size:13.5px;color:var(--ink2)}.u-help b{color:var(--ink)}
    .u-bulb{width:28px;height:28px;border-radius:8px;background:#FEF9C3;display:grid;place-items:center;flex:none}
    .u-rlcs{display:grid;gap:8px}
    .q .u-rlc{display:flex;align-items:flex-start;gap:10px;width:100%;text-align:left;padding:10px 12px;border:1px solid var(--pline);border-radius:12px;background:#fff;box-shadow:none;font:inherit;color:var(--ink);cursor:pointer}
    .u-rlc i{width:10px;height:10px;border-radius:50%;margin-top:5px;flex:none}.u-rlc b{display:block;font-size:14px}.u-rlc small{display:block;color:var(--ink3);font-size:12.5px}
    .q .u-rlc.is-on{border-color:var(--amber);box-shadow:0 0 0 3px var(--amber-tint2);background:#FFFDF8}
    .u-own{background:#FAF9F7;border-radius:10px;padding:10px 12px;font-size:13.5px;color:var(--ink2)}
    .u-tgs{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px}
    .q .u-tg{padding:6px 12px;border-radius:999px;border:1px solid var(--pline);background:#fff;box-shadow:none;font:inherit;font-size:13px;font-weight:600;color:var(--ink2);cursor:pointer}
    .q .u-tg.is-on{border-color:#FBD786;background:#FFF1D1;color:#B45309}
    .u-usec{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:13.5px;color:var(--ink2)}.u-usec span{white-space:nowrap}
    .u-row{display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center;margin-top:10px}
    .u-chk+.q-eb,.q-sec>.q-eb{padding-left:0;padding-right:0}
    .u-chk{display:grid;grid-template-columns:1fr 1fr;gap:6px 12px;font-size:13.5px}.u-chk label{display:flex;align-items:center;gap:7px;cursor:pointer}
    .u-chk input{width:16px;height:16px;accent-color:#FEAC01;margin:0}
    .u-pr{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:8px 0;font-size:13.5px}.u-pr small{color:var(--ink3)}
    .u-npw{display:flex;gap:8px;margin-top:10px}.u-npw input{flex:1}
    .u-mod{position:fixed;inset:0;z-index:80;background:rgba(28,25,23,.4);display:grid;place-items:center;padding:16px}
    .u-modb{background:#fff;border-radius:16px;max-width:440px;width:100%;padding:20px}.u-modb h3{margin:0 0 8px;font-size:17px}.u-modb p{margin:0 0 6px;color:var(--ink2);font-size:14px;line-height:1.5}
    @media(max-width:760px){.u-cats{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none;margin-right:-16px;padding-right:16px}.q .u-cats button{flex:none}.q .u-d{display:none}.q .u-m{display:revert}.q .u-cards.u-m{display:block}.u-hd{align-items:flex-start}.u-hd h1{font-size:24px}.u-chk{grid-template-columns:1fr}}
  `}</style>;
}
