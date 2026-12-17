"use client";
// Página pública de reservas (dic 2026): el comensal reserva en 4 pasos — personas, día, hora y datos — con el logo
// y el color del local. Si la marca tiene varias sucursales con Reservas, primero elige la sucursal.
// Se usa en quierocomer.com/reservar/<slug> y en el dominio propio (horusvegan.com/reservas).
// API: /api/reservas/publico. Sin cuenta ni contraseña.
import { useEffect, useMemo, useRef, useState } from "react";
import { EstilosReserva, Cabecera, fechaLarga, linkCalendario, IcoCheck } from "./comun";
import type { VistaReserva } from "@/lib/reservas/vista";

export type LocalPagina = {
  id: string; nombre: string; sucursal: string | null; logoUrl: string | null; color: string; direccion: string | null;
  whatsapp: string | null; telefono: string | null; maxOnline: number; aviso: string; abierta: boolean; duracion: { chica: number; grande: number };
};

type Dias = Record<string, "libre" | "lleno" | "cerrado">;
type Hora = { hora: string; libre: boolean };
const SEM = ["lu", "ma", "mi", "ju", "vi", "sá", "do"];
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const ymd = (y: number, m: number, d: number) => `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const hoyChile = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago" }).format(new Date());
const finDeMes = (y: number, m: number) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
const CLAVE = "qc-reserva-datos";

/** Modo «cambiar mi reserva» (desde /reserva/<token>): mismos pasos, sin pedir datos; confirma el cambio al final. */
export type ModoCambio = { token: string; personas: number; onListo: (v: VistaReserva) => void; onVolver: () => void };

export default function ReservarApp({ locales, marca, base, cambio }: { locales: LocalPagina[]; marca: string | null; base: string; cambio?: ModoCambio }) {
  const [li, setLi] = useState<number | null>(locales.length === 1 ? 0 : null);
  const l = li != null ? locales[li] : null;
  const [paso, setPaso] = useState(0); // 0 personas, 1 día, 2 hora, 3 datos, 4 listo
  const [p, setP] = useState<number | null>(cambio?.personas ?? null);
  const [fecha, setFecha] = useState<string | null>(null);
  const [hora, setHora] = useState<string | null>(null);
  const hoy = useMemo(hoyChile, []);
  const [mes, setMes] = useState(() => { const [y, m] = hoy.split("-").map(Number); return { y, m: m - 1 }; });
  const [dias, setDias] = useState<Dias>({});
  const [ultimoDia, setUltimoDia] = useState<string | null>(null);
  const [horas, setHoras] = useState<Hora[] | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState("");
  const [d, setD] = useState({ nombre: "", email: "", telefono: "", comentario: "", marketing: true, web: "" });
  const [conocido, setConocido] = useState("");
  const [listo, setListo] = useState<{ token: string; codigo: string; estado: string } | null>(null);
  const [enviando, setEnviando] = useState(false);
  const arriba = useRef<HTMLDivElement>(null);

  // Datos de una reserva anterior en este teléfono: se rellenan solos y se saluda por el nombre.
  useEffect(() => {
    try {
      const g = JSON.parse(localStorage.getItem(CLAVE) || "null");
      if (g && typeof g === "object") { setD((x) => ({ ...x, nombre: g.nombre || "", email: g.email || "", telefono: g.telefono || "" })); if (g.nombre) setConocido(String(g.nombre).split(" ")[0]); }
    } catch { /* sin almacenamiento */ }
  }, []);

  useEffect(() => { arriba.current?.scrollIntoView({ block: "nearest" }); }, [paso, li]);

  // Días del mes visible (desde hoy).
  useEffect(() => {
    if (!l || !p || paso !== 1) return;
    const desde = ymd(mes.y, mes.m, 1) < hoy ? hoy : ymd(mes.y, mes.m, 1), hasta = ymd(mes.y, mes.m, finDeMes(mes.y, mes.m));
    if (hasta < hoy) return;
    let vivo = true;
    setCargando(true);
    fetch(`/api/reservas/publico?local=${l.id}&personas=${p}&desde=${desde}&hasta=${hasta}`, { cache: "no-store" })
      .then((r) => r.json()).then((j) => { if (!vivo) return; setDias((x) => ({ ...x, ...(j.dias || {}) })); if (j.ultimoDia) setUltimoDia(j.ultimoDia); })
      .catch(() => {}).finally(() => vivo && setCargando(false));
    return () => { vivo = false; };
  }, [l, p, paso, mes, hoy]);

  // Horas del día elegido.
  useEffect(() => {
    if (!l || !p || !fecha || paso !== 2) return;
    let vivo = true;
    setHoras(null);
    fetch(`/api/reservas/publico?local=${l.id}&personas=${p}&fecha=${fecha}${cambio ? `&cambio=${encodeURIComponent(cambio.token)}` : ""}`, { cache: "no-store" })
      .then((r) => r.json()).then((j) => vivo && setHoras(j.horas || [])).catch(() => vivo && setHoras([]));
    return () => { vivo = false; };
  }, [l, p, fecha, paso, cambio]);

  const elegirPersonas = (n: number) => { setP(n); setDias({}); setFecha(null); setHora(null); setPaso(1); };
  const elegirDia = (f: string) => { setFecha(f); setHora(null); setPaso(2); };
  const elegirHora = (h: string) => { setHora(h); setError(""); setPaso(3); };

  async function confirmarCambio() {
    if (!cambio || !p || !fecha || !hora || enviando) return;
    setEnviando(true); setError("");
    try {
      const r = await fetch(`/api/reservas/gestion/${encodeURIComponent(cambio.token)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ accion: "cambiar", personas: p, fecha, hora }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setError(j.error || "No pudimos cambiar la reserva."); if (/lugar|libre|disponible/i.test(j.error || "")) { setHora(null); setPaso(2); } return; }
      cambio.onListo(j as VistaReserva);
    } catch { setError("Sin conexión. Revisa tu internet e intenta de nuevo."); } finally { setEnviando(false); }
  }

  async function reservar(e: React.FormEvent) {
    e.preventDefault();
    if (!l || !p || !fecha || !hora || enviando) return;
    setEnviando(true); setError("");
    try {
      const r = await fetch("/api/reservas/publico", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ local: l.id, personas: p, fecha, hora, ...d }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        setError(j.error || "No pudimos guardar la reserva. Intenta de nuevo.");
        if (/ocup|disponible/i.test(j.error || "")) { setHora(null); setPaso(2); }
        return;
      }
      try { localStorage.setItem(CLAVE, JSON.stringify({ nombre: d.nombre, email: d.email, telefono: d.telefono })); } catch { /* nada */ }
      setListo({ token: j.token, codigo: j.codigo, estado: j.estado });
      setPaso(4);
    } catch {
      setError("Sin conexión. Revisa tu internet e intenta de nuevo.");
    } finally { setEnviando(false); }
  }

  const color = l?.color || locales[0]?.color || "#57534E";
  const titulo = l ? l.nombre : marca || locales[0]?.nombre || "";
  const resumen = [p && `${p} ${p === 1 ? "persona" : "personas"}`, fecha && fechaLarga(fecha, true), hora].filter(Boolean).join(" · ");
  const contacto = l?.whatsapp ? `https://wa.me/${l.whatsapp.replace(/\D/g, "")}` : l?.telefono ? `tel:${l.telefono.replace(/[^\d+]/g, "")}` : null;

  // Calendario del mes.
  const celdas = useMemo(() => {
    const pri = (new Date(Date.UTC(mes.y, mes.m, 1)).getUTCDay() + 6) % 7, n = finDeMes(mes.y, mes.m);
    return { pri, n };
  }, [mes]);
  const mesHoy = (() => { const [y, m] = hoy.split("-").map(Number); return { y, m: m - 1 }; })();
  const puedeAtras = mes.y > mesHoy.y || (mes.y === mesHoy.y && mes.m > mesHoy.m);
  const puedeAdelante = !ultimoDia || ymd(mes.y, mes.m, finDeMes(mes.y, mes.m)) < ultimoDia;
  const moverMes = (k: number) => setMes((x) => { const t = new Date(Date.UTC(x.y, x.m + k, 1)); return { y: t.getUTCFullYear(), m: t.getUTCMonth() }; });

  const grupos = useMemo(() => {
    if (!horas) return [];
    const alm = horas.filter((h) => h.hora < "17:00"), cen = horas.filter((h) => h.hora >= "17:00");
    if (!alm.length || !cen.length) return [{ t: "", hs: horas }];
    return [{ t: "Almuerzo", hs: alm }, { t: "Cena", hs: cen }];
  }, [horas]);
  const hayLibre = !!horas?.some((h) => h.libre);
  const siguienteLibre = useMemo(() => Object.keys(dias).sort().find((f) => fecha && f > fecha && dias[f] === "libre") || null, [dias, fecha]);

  return (
    <div className="rv" style={{ ["--c" as string]: color }}>
      <EstilosReserva />
      <div className="rv-caja" ref={arriba}>
        <Cabecera nombre={titulo} sub={l ? [l.sucursal, l.direccion].filter(Boolean).join(" · ") : `${locales.length} sucursales`} logoUrl={l?.logoUrl || locales[0]?.logoUrl || null} />

        {li == null ? (
          <div className="rv-paso">
            <h1 className="rv-h">¿En qué sucursal?</h1>
            <div className="rv-lista">
              {locales.map((x, i) => (
                <button key={x.id} className="rv-suc" onClick={() => { setLi(i); setPaso(0); setP(null); setFecha(null); setHora(null); }}>
                  <b>{x.sucursal || x.nombre}</b>
                  {x.direccion && <small>{x.direccion}</small>}
                </button>
              ))}
            </div>
          </div>
        ) : l && !l.abierta ? (
          <div className="rv-paso">
            <h1 className="rv-h">Por ahora no estamos recibiendo reservas online</h1>
            <p className="rv-nota">{contacto ? "Escríbenos y te ayudamos." : "Vuelve a intentarlo más tarde."}</p>
            {contacto && <a className="rv-btn" href={contacto} target="_blank" rel="noreferrer">Escribir al local</a>}
          </div>
        ) : l && (
          <>
            {paso < 4 && <div className="rv-pasos" aria-hidden>{[0, 1, 2, 3].map((i) => <i key={i} className={i <= paso ? "on" : ""} />)}</div>}
            <div className="rv-paso">
              {l.aviso && paso === 0 && <div className="rv-aviso">{l.aviso}</div>}
              {paso > 0 && paso < 4 && (
                <div className="rv-res"><span>{resumen}</span><button onClick={() => setPaso(paso - 1)}>Cambiar</button></div>
              )}
              {locales.length > 1 && paso === 0 && !cambio && <button className="rv-link" onClick={() => setLi(null)}>‹ Otra sucursal</button>}
              {cambio && paso === 0 && <button className="rv-link" onClick={cambio.onVolver}>‹ Volver a mi reserva</button>}

              {paso === 0 && (
                <>
                  <h1 className="rv-h">{cambio ? "Cambiar tu reserva: ¿cuántas personas?" : conocido ? `Hola ${conocido}, ¿cuántas personas?` : "¿Cuántas personas?"}</h1>
                  <div className="rv-pp">
                    {Array.from({ length: Math.min(l.maxOnline, 12) }, (_, i) => i + 1).map((n) => (
                      <button key={n} className={p === n ? "on" : ""} onClick={() => elegirPersonas(n)}>{n}</button>
                    ))}
                  </div>
                  <p className="rv-nota">
                    ¿Más de {l.maxOnline}? {contacto ? <a href={contacto} target="_blank" rel="noreferrer">Escríbenos</a> : "Escríbenos"} y te armamos la mesa.
                  </p>
                </>
              )}

              {paso === 1 && (
                <>
                  <h1 className="rv-h">¿Qué día?</h1>
                  <div className="rv-mes">
                    <button onClick={() => moverMes(-1)} disabled={!puedeAtras} aria-label="Mes anterior">‹</button>
                    <span>{MESES[mes.m][0].toUpperCase() + MESES[mes.m].slice(1)} {mes.y}</span>
                    <button onClick={() => moverMes(1)} disabled={!puedeAdelante} aria-label="Mes siguiente">›</button>
                  </div>
                  <div className={`rv-dd${cargando ? " cargando" : ""}`}>
                    {SEM.map((s) => <span key={s}>{s}</span>)}
                    {Array.from({ length: celdas.pri }, (_, i) => <span key={`v${i}`} />)}
                    {Array.from({ length: celdas.n }, (_, i) => {
                      const f = ymd(mes.y, mes.m, i + 1), e = dias[f];
                      const off = f < hoy || e !== "libre";
                      return (
                        <button key={f} disabled={off} onClick={() => elegirDia(f)} className={`${f === hoy ? "hoy" : ""} ${fecha === f ? "on" : ""}`} title={e === "lleno" ? "Sin mesas" : e === "cerrado" ? "Cerrado" : ""}>
                          {i + 1}
                        </button>
                      );
                    })}
                  </div>
                  <p className="rv-nota">Los días tachados están cerrados o sin mesas.</p>
                </>
              )}

              {paso === 2 && (
                <>
                  <h1 className="rv-h">¿A qué hora?</h1>
                  {!horas ? <div className="rv-cargando">Buscando mesas…</div> : !hayLibre ? (
                    <div>
                      <p className="rv-nota" style={{ marginTop: 0 }}>Ese día ya no quedan mesas para {p} {p === 1 ? "persona" : "personas"}.</p>
                      {siguienteLibre && <button className="rv-btn g" onClick={() => elegirDia(siguienteLibre)}>Ver el {fechaLarga(siguienteLibre, true)}</button>}
                      <button className="rv-btn g" onClick={() => setPaso(1)}>Elegir otro día</button>
                    </div>
                  ) : grupos.map((g) => (
                    <div key={g.t || "todo"}>
                      {g.t && <div className="rv-turno">{g.t}</div>}
                      <div className="rv-hh">
                        {g.hs.map((h) => <button key={h.hora} disabled={!h.libre} className={hora === h.hora ? "on" : ""} onClick={() => elegirHora(h.hora)}>{h.hora}</button>)}
                      </div>
                    </div>
                  ))}
                  {error && <p className="rv-error">{error}</p>}
                </>
              )}

              {paso === 3 && cambio && (
                <div>
                  <h1 className="rv-h">¿Confirmas el cambio?</h1>
                  <div className="rv-ficha" style={{ marginTop: 0 }}>
                    <b>{fecha && fechaLarga(fecha)} · {hora}</b>
                    <span>{p} {p === 1 ? "persona" : "personas"}</span>
                  </div>
                  {error && <p className="rv-error">{error}</p>}
                  <button className="rv-btn" disabled={enviando} onClick={confirmarCambio}>{enviando ? "Cambiando…" : "Confirmar cambio"}</button>
                  <button className="rv-btn g" onClick={cambio.onVolver}>No cambiar nada</button>
                </div>
              )}

              {paso === 3 && !cambio && (
                <form onSubmit={reservar}>
                  <h1 className="rv-h">Tus datos</h1>
                  <label className="rv-f" htmlFor="rv-n">Nombre</label>
                  <input className="rv-i" id="rv-n" required autoComplete="name" value={d.nombre} onChange={(e) => setD({ ...d, nombre: e.target.value })} />
                  <label className="rv-f" htmlFor="rv-e">Correo</label>
                  <input className="rv-i" id="rv-e" type="email" required autoComplete="email" inputMode="email" value={d.email} onChange={(e) => setD({ ...d, email: e.target.value })} />
                  <label className="rv-f" htmlFor="rv-t">WhatsApp</label>
                  <input className="rv-i" id="rv-t" type="tel" autoComplete="tel" inputMode="tel" placeholder="+56 9" value={d.telefono} onChange={(e) => setD({ ...d, telefono: e.target.value })} />
                  <label className="rv-f" htmlFor="rv-c">Comentario <small>(opcional)</small></label>
                  <textarea className="rv-i" id="rv-c" rows={2} maxLength={500} placeholder="Cumpleaños, alergias, silla de bebé…" value={d.comentario} onChange={(e) => setD({ ...d, comentario: e.target.value })} />
                  <input className="rv-trampa" tabIndex={-1} autoComplete="off" aria-hidden value={d.web} onChange={(e) => setD({ ...d, web: e.target.value })} />
                  <label className="rv-ck"><input type="checkbox" checked={d.marketing} onChange={(e) => setD({ ...d, marketing: e.target.checked })} /> Quiero recibir novedades de {l.nombre}</label>
                  {error && <p className="rv-error">{error}</p>}
                  <button className="rv-btn" disabled={enviando}>{enviando ? "Reservando…" : "Reservar"}</button>
                </form>
              )}

              {paso === 4 && listo && fecha && hora && p && (
                <div className="rv-ok">
                  <div className="rv-ok-c"><IcoCheck /></div>
                  <h1 className="rv-h" style={{ margin: 0 }}>
                    {listo.estado === "solicitada" ? "¡Recibimos tu solicitud!" : `¡Listo${d.nombre ? `, ${d.nombre.split(" ")[0]}` : ""}! Te esperamos`}
                  </h1>
                  <div className="rv-ficha">
                    <b>{fechaLarga(fecha)} · {hora}</b>
                    <span>{p} {p === 1 ? "persona" : "personas"} · {l.nombre}{l.sucursal ? ` ${l.sucursal}` : ""}</span>
                    {l.direccion && <span>{l.direccion}</span>}
                    <small>Código {listo.codigo}</small>
                  </div>
                  <p className="rv-nota">
                    {listo.estado === "solicitada" ? "El local revisará tu solicitud y te avisaremos por correo." : "Te enviamos la confirmación a tu correo."}
                  </p>
                  <div className="rv-acc">
                    {listo.estado !== "solicitada" && <a className="rv-btn g" href={linkCalendario({ fecha, hora, duracionMin: p <= 2 ? l.duracion.chica : l.duracion.grande, personas: p }, l)} target="_blank" rel="noreferrer">Agregar a mi calendario</a>}
                    <a className="rv-btn g" href={`${base}/reserva/${listo.token}`}>Ver, cambiar o cancelar</a>
                  </div>
                </div>
              )}
            </div>
          </>
        )}
        <div className="rv-powered">Reservas con QuieroComer</div>
      </div>
    </div>
  );
}
