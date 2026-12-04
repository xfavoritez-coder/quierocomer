"use client";
// Caja y turnos › Historial de cierres v2: un turno por fila (plegable) con sus cajas.
// Dirección: ?vista=historial&periodo=7d|30d|este-mes|mes-pasado&solo=diferencias&turno=<id>&caja=<id>.
// Lee de /api/panel/caja-v2 (solo lectura). Eliminar usa la misma acción del POS (/api/pos/cash · caja_delete).

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Clock, ChevronDown, FileText, Check } from "lucide-react";
import { useSessionContext } from "@/lib/admin/SessionContext";
import { printCashClose } from "@/lib/pos/bridge";
import { Btn, Panel, fmt } from "@/components/v2/ui";
import { hoyCL, addD, addM, rangoTxt } from "@/components/v2/reportes/comun";
import { Modal, PillDif, dia, hora, metodo, quien, reciboGuardado, useAviso, type CajaH } from "./comun";

type Turno = { id: string; openedAt: string; closedAt: string | null; openedBy: string | null; closedBy: string | null; isOpen: boolean; cajas: CajaH[] };
const PERIODOS: [string, string][] = [["7d", "Últimos 7 días"], ["30d", "Últimos 30 días"], ["este-mes", "Este mes"], ["mes-pasado", "Mes pasado"]];

function rango(p: string) {
  const hoy = hoyCL(), mes1 = hoy.slice(0, 8) + "01";
  if (p === "30d") return { from: addD(hoy, -29), to: hoy };
  if (p === "este-mes") return { from: mes1, to: hoy };
  if (p === "mes-pasado") { const a = addM(mes1, -1); return { from: a, to: addD(mes1, -1) }; }
  return { from: addD(hoy, -6), to: hoy };
}
const difTurno = (t: Turno) => (t.isOpen ? null : t.cajas.reduce((s, c) => s + (c.difference || 0), 0));
const conDif = (c: CajaH) => !c.isOpen && !!c.difference;

export default function Historial({ rid, sp, ir }: { rid: string; sp: URLSearchParams; ir: (p: Record<string, string | null>, push?: boolean) => void }) {
  const session = useSessionContext();
  const rol = session?.role || "";
  const puedeEliminar = rol === "OWNER" || rol === "ADMIN" || rol === "SUPERADMIN" || !!session?.isSuper;
  const local = session?.restaurants.find((r) => r.id === rid);
  const periodo = PERIODOS.some((p) => p[0] === sp.get("periodo")) ? (sp.get("periodo") as string) : "7d";
  const solo = sp.get("solo") === "diferencias";
  const abierto = sp.get("turno");
  const cajaId = sp.get("caja");
  const r = rango(periodo);
  const { avisar, aviso } = useAviso();

  const [turnos, setTurnos] = useState<Turno[] | null>(null);
  const [err, setErr] = useState(false);
  const cargar = useCallback(() => {
    setErr(false);
    fetch(`/api/panel/caja-v2?restaurantId=${rid}&vista=historial&desde=${r.from}&hasta=${r.to}`, { cache: "no-store" })
      .then((x) => (x.ok ? x.json() : Promise.reject())).then((d) => setTurnos(Array.isArray(d?.turnos) ? d.turnos : [])).catch(() => { setErr(true); setTurnos([]); });
  }, [rid, r.from, r.to]);
  useEffect(() => { setTurnos(null); cargar(); }, [cargar]);

  const [menu, setMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const h = (e: MouseEvent) => { if (!menuRef.current?.contains(e.target as Node)) setMenu(false); };
    document.addEventListener("mousedown", h); return () => document.removeEventListener("mousedown", h);
  }, [menu]);

  const todas = useMemo(() => (turnos || []).flatMap((t) => t.cajas), [turnos]);
  const cerradas = todas.filter((c) => !c.isOpen);
  const vendido = todas.reduce((s, c) => s + (c.totalSales || 0), 0);
  const cuadraron = cerradas.filter((c) => !c.difference).length;
  const falto = cerradas.reduce((s, c) => s + Math.min(0, c.difference || 0), 0);
  const sobro = cerradas.reduce((s, c) => s + Math.max(0, c.difference || 0), 0);
  const lista = (turnos || []).filter((t) => !solo || t.cajas.some(conDif));
  const cajaSel = cajaId ? todas.find((c) => c.id === cajaId) || null : null;
  const turnoDeSel = cajaSel ? (turnos || []).find((t) => t.cajas.some((c) => c.id === cajaSel.id)) : null;

  const [borrar, setBorrar] = useState<CajaH | null>(null);
  async function eliminar() {
    if (!borrar) return;
    const x = await fetch("/api/pos/cash", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: rid, action: "caja_delete", sessionId: borrar.id }) }).catch(() => null);
    setBorrar(null);
    if (!x?.ok) { avisar("No se pudo eliminar"); return; }
    avisar("Cierre eliminado del historial"); if (cajaId === borrar.id) ir({ caja: null }, false); cargar();
  }
  async function reimprimir(c: CajaH) {
    const x = await printCashClose(reciboGuardado(c, local?.name));
    avisar(x.ok ? "Enviado a la impresora de caja" : `No se pudo imprimir: ${x.error || "revisa el agente de impresión"}`);
  }
  function exportar() {
    const filas = [["Turno", "Caja", "Abrió", "Cerró", "Persona", "Partió con", "Ventas", "Cuentas", "Propinas", "Efectivo esperado", "Efectivo contado", "Diferencia", "Nota"]];
    for (const t of lista) t.cajas.forEach((c, i) => filas.push([dia(t.openedAt), String(i + 1), hora(c.openedAt), c.isOpen ? "en curso" : hora(c.closedAt), quien(c.closedBy) || quien(c.openedBy) || "",
      String(c.initialAmount || 0), String(c.totalSales ?? ""), String(c.closedAccounts ?? ""), String(c.totalTips ?? ""), String(c.expectedAmounts?.efectivo ?? ""), String(c.countedAmounts?.efectivo ?? ""), String(c.difference ?? ""), c.note || ""]));
    const csv = filas.map((f) => f.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
    a.download = `cierres-de-caja-${r.from}-a-${r.to}.csv`; a.click(); URL.revokeObjectURL(a.href);
  }

  return (
    <>
      <div className="cj-fbar" ref={menuRef}>
        <button className="cj-fp is-on cj-per" onClick={() => setMenu((v) => !v)} aria-expanded={menu}><Clock /><b>{PERIODOS.find((p) => p[0] === periodo)![1]}</b><span className="cj-rdt">{rangoTxt(r.from, r.to)}</span><ChevronDown /></button>
        {menu && <div className="cj-menu" role="menu">{PERIODOS.map(([k, l]) => <button key={k} role="menuitemradio" aria-checked={k === periodo} className={k === periodo ? "is-on" : ""} onClick={() => { setMenu(false); ir({ periodo: k === "7d" ? null : k, turno: null, caja: null }); }}>{l}{k === periodo && <Check width={15} height={15} />}</button>)}</div>}
        <button className={`cj-fp cj-sol${solo ? " is-on" : ""}`} aria-pressed={solo} onClick={() => ir({ solo: solo ? null : "diferencias" })}>{solo ? "✓ " : ""}Solo con diferencias</button>
        <span className="cj-sp" />
        <Btn className="cj-sm cj-exp-b" onClick={exportar} disabled={!lista.length}><FileText />Exportar</Btn>
      </div>

      <div className="cj-kc">
        <div className="cj-k" style={{ "--c": "#7c3aed" } as React.CSSProperties}><small>{periodo === "7d" ? "Vendido en la semana" : "Vendido en el período"}</small><b>{fmt(vendido)}</b></div>
        <div className="cj-k" style={{ "--c": "#16a34a" } as React.CSSProperties}><small>Cajas que cuadraron</small><b>{cuadraron} de {cerradas.length}</b></div>
        <div className="cj-k" style={{ "--c": "#dc2626" } as React.CSSProperties}><small>Diferencia total</small><b>{fmt(falto + sobro)}</b>{(falto || sobro) ? <em>{[falto ? `faltó ${(-falto).toLocaleString("es-CL")}` : "", sobro ? `sobró ${sobro.toLocaleString("es-CL")}` : ""].filter(Boolean).join(" · ")}</em> : null}</div>
      </div>

      {!turnos ? <div className="cj-b2 cj-load">Cargando cierres…</div> : err ? <div className="cj-b2">No pudimos cargar el historial. <button className="cj-lnk" onClick={cargar}>Reintentar</button></div> : (
        <div className="cj-hl">
          {lista.map((t) => {
            const total = t.cajas.reduce((s, c) => s + (c.totalSales || 0), 0), op = abierto === t.id;
            const persona = quien(t.openedBy) || quien(t.closedBy);
            return (
              <div key={t.id} className={`cj-b2 cj-ht${op ? " is-open" : ""}`}>
                <button className="cj-hr" aria-expanded={op} onClick={() => ir({ turno: op ? null : t.id })}>
                  <div style={{ flex: 1, minWidth: 0 }}><b>{dia(t.openedAt)}</b><small className="cj-mu">{hora(t.openedAt)} – {t.isOpen ? "en curso" : hora(t.closedAt)} · {t.cajas.length} caja{t.cajas.length === 1 ? "" : "s"}{persona ? ` · ${persona}` : ""}</small></div>
                  <span className="cj-hm">{(!t.isOpen || total > 0) && <b className="mono">{fmt(total)}</b>}<PillDif d={difTurno(t)} /></span>
                  <ChevronDown className="cj-chev" />
                </button>
                {op && <div className="cj-hb">
                  {!t.cajas.length && <p className="cj-mu" style={{ margin: "12px 0 0" }}>Este turno no tuvo cajas.</p>}
                  {t.cajas.map((c, i) => {
                    const p = quien(c.closedBy) || quien(c.openedBy);
                    return (
                      <div key={c.id} className="cj-xc">
                        <div className="cj-xch"><b>Caja {i + 1}</b><small className="cj-mu">{hora(c.openedAt)} – {c.isOpen ? "en curso" : hora(c.closedAt)}{p ? ` · ${p}` : ""} · partió con {fmt(c.initialAmount)}</small><PillDif d={c.isOpen ? null : c.difference ?? 0} /></div>
                        <div className="cj-hg">
                          <div><small>Ventas</small><b>{c.isOpen ? "—" : fmt(c.totalSales ?? 0)}</b></div>
                          <div><small>Cuentas</small><b>{c.isOpen ? "—" : c.closedAccounts ?? 0}</b></div>
                          <div><small>Propinas</small><b>{c.isOpen ? "—" : fmt(c.totalTips ?? 0)}</b></div>
                          <div><small>Efectivo contado</small><b>{c.isOpen || c.countedAmounts?.efectivo == null ? "—" : fmt(c.countedAmounts.efectivo)}</b></div>
                        </div>
                        {c.note && <div className="cj-note">📝 {c.note}</div>}
                        {!c.isOpen && <div className="cj-acts" style={{ marginTop: 8 }}>
                          <Btn className="cj-sm" onClick={() => reimprimir(c)}><FileText />Reimprimir</Btn>
                          <Btn className="cj-sm" onClick={() => ir({ caja: c.id })}>Ver detalle por pago</Btn>
                          <span className="cj-sp" />
                          {puedeEliminar && <button className="cj-lnk cj-gris" onClick={() => setBorrar(c)}>Eliminar</button>}
                        </div>}
                      </div>
                    );
                  })}
                </div>}
              </div>
            );
          })}
          {!lista.length && <div className="cj-b2 cj-mu" style={{ fontSize: 14 }}>{solo ? "No hay cierres con diferencias en este período. 🎉" : "No hay cierres de caja en este período."}</div>}
        </div>
      )}

      <Panel open={!!cajaSel} onClose={() => ir({ caja: null })} title={cajaSel && turnoDeSel ? `Caja ${turnoDeSel.cajas.indexOf(cajaSel) + 1} · ${dia(cajaSel.openedAt)}` : "Detalle por pago"}>
        {cajaSel && <Detalle c={cajaSel} />}
      </Panel>

      {borrar && <Modal title="¿Eliminar este cierre?" onClose={() => setBorrar(null)}>
        <p>Se borra del historial y de los reportes. Úsalo solo si fue un cierre de prueba o un error. <b>No se puede deshacer.</b></p>
        <div className="cj-acts"><Btn onClick={() => setBorrar(null)}>Volver</Btn><Btn style={{ color: "#B91C1C" }} onClick={eliminar}>Sí, eliminar</Btn></div>
      </Modal>}
      {aviso}
    </>
  );
}

/** Detalle por forma de pago de una caja cerrada (panel lateral, con dirección &caja=<id>). */
function Detalle({ c }: { c: CajaH }) {
  const exp = c.expectedAmounts || {}, cnt = c.countedAmounts || {}, ini = c.initialAmount || 0;
  const movs = c.movimientos || [];
  const neto = movs.reduce((s, m) => s + (m.tipo === "ingreso" ? m.monto : -m.monto), 0);
  const ventaEf = Math.max(0, (exp.efectivo || 0) - ini - neto);
  const otros = Object.keys(exp).filter((m) => m !== "efectivo" && (exp[m] || 0) > 0).sort((a, b) => (exp[b] || 0) - (exp[a] || 0));
  const p = quien(c.closedBy) || quien(c.openedBy);
  return (
    <>
      <p className="cj-mu" style={{ fontSize: 13.5, margin: "12px 0 0" }}>{hora(c.openedAt)} – {hora(c.closedAt)}{p ? ` · ${p}` : ""} · {c.closedAccounts ?? 0} cuenta{c.closedAccounts === 1 ? "" : "s"}</p>
      <div className="q-sec"><h4>Cómo te pagaron</h4>
        <div className="cj-ln"><span>Efectivo</span><b>{fmt(ventaEf)}</b></div>
        {otros.map((m) => <div key={m} className="cj-ln"><span>{metodo(m)}</span><b>{fmt(exp[m])}</b></div>)}
        <div className="cj-ln cj-tot"><span>Total<small>+ {fmt(c.totalTips ?? 0)} en propinas</small></span><b>{fmt(c.totalSales ?? ventaEf + otros.reduce((s, m) => s + (exp[m] || 0), 0))}</b></div>
      </div>
      <div className="q-sec"><h4>Arqueo del efectivo</h4>
        <div className="cj-ln"><span>Partió con</span><b>{fmt(ini)}</b></div>
        <div className="cj-ln"><span>Ventas en efectivo</span><b>+{fmt(ventaEf)}</b></div>
        {movs.map((m) => <div key={m.id} className="cj-ln"><span>{m.tipo === "retiro" ? "Retiro" : "Ingreso"}{m.motivo ? ` · ${m.motivo}` : ""}<small>{hora(m.at)}{quien(m.por) ? ` · ${quien(m.por)}` : ""}</small></span><b>{m.tipo === "retiro" ? "−" : "+"}{fmt(m.monto)}</b></div>)}
        <div className="cj-ln cj-tot"><span>Debería haber</span><b>{fmt(exp.efectivo ?? ini)}</b></div>
        <div className="cj-ln"><span>Contaron</span><b>{fmt(cnt.efectivo ?? exp.efectivo ?? ini)}</b></div>
        <div className="cj-ln"><span>Diferencia</span><PillDif d={c.difference ?? 0} /></div>
      </div>
      {c.note && <div className="cj-note">📝 {c.note}</div>}
    </>
  );
}
