"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";

// Equipo › Actividad (solo ADMIN): todo lo que hizo cada vendedor en el día — ingresos, páginas, locales que abrió,
// estados, notas, demos (guión), calculadora, llamadas, WhatsApp, correos, links y botones que tocó.
type Seller = { id: string; name: string; role: "ADMIN" | "SELLER"; active: boolean; lastLoginAt: string | null };
type Item = { at: string; sellerId: string; tipo: string; texto: string; leadId?: string; lead?: string; extra?: string };

const chipOn = { background: "#FFF4D6", color: "#A86E00", boxShadow: "0 0 0 1px #F7DD9A" };
const hoyCl = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago" }).format(new Date());
const masDia = (d: string, n: number) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const hora = (iso: string) => new Date(iso).toLocaleTimeString("es-CL", { timeZone: "America/Santiago", hour: "2-digit", minute: "2-digit" });
const fechaCorta = (iso: string) => new Date(iso).toLocaleString("es-CL", { timeZone: "America/Santiago", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

const ICONO: Record<string, string> = {
  login: "🔑", vista: "📄", crm: "📇", calculadora: "🧮", demo: "▶️", clic: "👆", llamada: "📞", whatsapp: "💬",
  correo: "✉️", link: "↗️", estado: "🔄", nota: "📝", nuevo: "➕", fin: "⏸", otro: "•",
};
const IMPORTANTES = new Set(["login", "crm", "calculadora", "demo", "llamada", "whatsapp", "correo", "link", "estado", "nota", "nuevo", "vista", "otro"]);

export default function ActividadVentas() {
  const [dia, setDia] = useState(hoyCl());
  const [data, setData] = useState<{ sellers: Seller[]; items: Item[] } | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(false);
  const [quien, setQuien] = useState<string>("todos");
  const [todo, setTodo] = useState(true);
  const [mostrar, setMostrar] = useState(150);

  useEffect(() => {
    let vivo = true;
    setCargando(true); setError(false); setMostrar(150);
    fetch(`/api/ventas/actividad?dia=${dia}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => { if (vivo) setData(d); })
      .catch(() => { if (vivo) setError(true); })
      .finally(() => { if (vivo) setCargando(false); });
    return () => { vivo = false; };
  }, [dia]);

  const resumen = useMemo(() => {
    if (!data) return [];
    const orden = [...data.sellers].sort((a, b) => (a.role === b.role ? 0 : a.role === "SELLER" ? -1 : 1));
    return orden.filter((s) => s.active || data.items.some((i) => i.sellerId === s.id)).map((s) => {
      const its = data.items.filter((i) => i.sellerId === s.id).sort((a, b) => (a.at < b.at ? -1 : 1));
      // Tiempo activo: suma de los ratos entre acciones seguidas (pausas de más de 10 min no cuentan).
      let ms = 0;
      for (let i = 1; i < its.length; i++) { const g = new Date(its[i].at).getTime() - new Date(its[i - 1].at).getTime(); if (g <= 10 * 60000) ms += g; }
      const c = (t: string) => its.filter((i) => i.tipo === t).length;
      const locales = new Set(its.filter((i) => i.leadId).map((i) => i.leadId)).size;
      return {
        s, n: its.length, primera: its[0]?.at, ultima: its[its.length - 1]?.at, min: Math.round(ms / 60000), locales,
        estados: c("estado"), notas: c("nota"), llamadas: c("llamada"), wsp: c("whatsapp"), nuevos: c("nuevo"),
        demos: new Set(its.filter((i) => i.tipo === "demo" && i.leadId).map((i) => i.leadId)).size + (its.some((i) => i.tipo === "demo" && !i.leadId) ? 1 : 0),
        calc: its.some((i) => i.tipo === "calculadora"), crm: c("crm"),
      };
    });
  }, [data]);

  const nombre = useMemo(() => new Map((data?.sellers || []).map((s) => [s.id, s.name])), [data]);
  const lista = useMemo(() => (data?.items || []).filter((i) => (quien === "todos" || i.sellerId === quien) && (todo || IMPORTANTES.has(i.tipo))), [data, quien, todo]);
  const hoy = hoyCl();

  return (
    <div className="ventas-card" style={{ padding: 18, display: "grid", gap: 14 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <div style={{ fontWeight: 800, fontSize: 17, flex: "1 1 auto" }}>Actividad del equipo</div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
          {[{ d: hoy, l: "Hoy" }, { d: masDia(hoy, -1), l: "Ayer" }].map((x) => (
            <button key={x.l} className="vc-chip ghost" style={{ padding: "6px 13px", fontSize: 13, whiteSpace: "nowrap", ...(dia === x.d ? chipOn : {}) }} onClick={() => setDia(x.d)}>{x.l}</button>
          ))}
          <input type="date" className="ventas-input" value={dia} max={hoy} onChange={(e) => e.target.value && setDia(e.target.value)} style={{ padding: "6px 10px", fontSize: 13, width: "auto" }} />
        </div>
      </div>

      {cargando && !data && <div style={{ color: "var(--ink-3)", fontSize: 14 }}>Cargando actividad…</div>}
      {error && <div style={{ color: "#dc2626", fontSize: 14 }}>No se pudo cargar la actividad.</div>}

      {data && (
        <>
          <div style={{ display: "grid", gap: 10, gridTemplateColumns: "repeat(auto-fill,minmax(260px,1fr))", opacity: cargando ? 0.5 : 1 }}>
            {resumen.map((r) => (
              <button key={r.s.id} onClick={() => setQuien(quien === r.s.id ? "todos" : r.s.id)}
                style={{ textAlign: "left", font: "inherit", cursor: "pointer", border: "none", borderRadius: 14, padding: 14, background: quien === r.s.id ? "#FFF4D6" : "var(--sunk)", boxShadow: quien === r.s.id ? "0 0 0 1px #F7DD9A" : "0 0 0 1px var(--line)", color: "var(--ink)", display: "grid", gap: 6 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ width: 9, height: 9, borderRadius: 9, background: r.n ? "#16a34a" : "#D6D3D1", flex: "none" }} />
                  <span style={{ fontWeight: 800, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.s.name}</span>
                  {r.s.role === "ADMIN" && <span style={{ fontSize: 10.5, fontWeight: 800, color: "#A86E00" }}>ADMIN</span>}
                </div>
                <div style={{ fontSize: 13, color: "var(--ink-2)" }}>
                  {r.n ? <>Activo de <b className="ventas-mono">{hora(r.primera!)}</b> a <b className="ventas-mono">{hora(r.ultima!)}</b> · ~{r.min} min en uso</> : <span style={{ color: "#B91C1C" }}>Sin actividad {dia === hoy ? "hoy" : "este día"}</span>}
                </div>
                <div style={{ fontSize: 12, color: "var(--ink-3)" }}>Último ingreso con enlace: {r.s.lastLoginAt ? fechaCorta(r.s.lastLoginAt) : "nunca"}</div>
                {r.n > 0 && (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 12px", fontSize: 12.5, color: "var(--ink-2)", marginTop: 2 }}>
                    <span><b className="ventas-mono">{r.locales}</b> locales</span>
                    <span><b className="ventas-mono">{r.estados}</b> estados</span>
                    <span><b className="ventas-mono">{r.notas}</b> notas</span>
                    <span><b className="ventas-mono">{r.llamadas}</b> llamadas</span>
                    <span><b className="ventas-mono">{r.wsp}</b> WhatsApp</span>
                    <span><b className="ventas-mono">{r.demos}</b> demos</span>
                    <span><b className="ventas-mono">{r.nuevos}</b> nuevos</span>
                    <span>Calculadora: <b>{r.calc ? "sí" : "no"}</b></span>
                  </div>
                )}
              </button>
            ))}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 13 }}>
            <span style={{ color: "var(--ink-3)" }}>{quien === "todos" ? "Todo el equipo" : nombre.get(quien)} · <span className="ventas-mono">{lista.length}</span> registros</span>
            <span style={{ flex: 1 }} />
            {quien !== "todos" && <button className="vc-chip ghost" style={{ padding: "5px 12px", fontSize: 12.5 }} onClick={() => setQuien("todos")}>Ver todos</button>}
            <button className="vc-chip ghost" style={{ padding: "5px 12px", fontSize: 12.5, whiteSpace: "nowrap", ...(todo ? {} : chipOn) }} onClick={() => setTodo(!todo)}>{todo ? "Ocultar botones tocados" : "Mostrar botones tocados"}</button>
          </div>

          <div style={{ borderTop: "1px solid var(--line)" }}>
            {lista.length === 0 && <div style={{ padding: "16px 2px", fontSize: 14, color: "var(--ink-3)" }}>No hay actividad registrada.</div>}
            {lista.slice(0, mostrar).map((i, k) => (
              <div key={k} style={{ display: "flex", gap: 10, padding: "9px 2px", borderBottom: "1px solid var(--line)", alignItems: "flex-start" }}>
                <span className="ventas-mono" style={{ fontSize: 12.5, color: "var(--ink-3)", minWidth: 42, paddingTop: 1 }}>{hora(i.at)}</span>
                <span aria-hidden="true" style={{ width: 20, textAlign: "center", flex: "none" }}>{ICONO[i.tipo] || "•"}</span>
                <div style={{ minWidth: 0, flex: 1, fontSize: 14, lineHeight: 1.4 }}>
                  {quien === "todos" && <b style={{ marginRight: 6 }}>{nombre.get(i.sellerId) || "Vendedor"}</b>}
                  <span>{i.texto}</span>
                  {i.leadId && i.lead && !i.texto.includes(`«${i.lead}»`) && <> · <Link href={`/ventas/crm/${i.leadId}`} style={{ color: "#A86E00", fontWeight: 600 }}>{i.lead}</Link></>}
                  {i.leadId && i.lead && i.texto.includes(`«${i.lead}»`) && <> · <Link href={`/ventas/crm/${i.leadId}`} style={{ color: "#A86E00", fontSize: 12.5 }}>ver ficha</Link></>}
                  {i.extra && <div style={{ fontSize: 12.5, color: "var(--ink-3)", marginTop: 2, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{i.extra}</div>}
                </div>
              </div>
            ))}
            {lista.length > mostrar && (
              <div style={{ paddingTop: 12, textAlign: "center" }}>
                <button className="ventas-btn ghost" style={{ padding: "7px 16px", fontSize: 13 }} onClick={() => setMostrar(mostrar + 200)}>Ver más</button>
              </div>
            )}
          </div>
          <p style={{ margin: 0, fontSize: 12, color: "var(--ink-3)", lineHeight: 1.5 }}>
            Páginas, botones, llamadas, WhatsApp y links se registran desde el 15 de diciembre. Estados, notas, demos y locales nuevos
            vienen del CRM y se ven también en días anteriores.
          </p>
        </>
      )}
    </div>
  );
}
