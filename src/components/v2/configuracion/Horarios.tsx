"use client";
// Configuración › Horarios v2 (004 · «Configuración (general)»): un solo horario del local + horario propio por
// canal si hace falta + cierres programados. Sin migración: hoy hay 3 fuentes y se usan así:
// - Restaurant.scheduleJson (sin pantalla hoy) guarda el horario del local y qué canal tiene horario propio:
//   { v: 2, dias: { "0".."6": { open, from, to } }, propio: { tienda, whatsapp } }.
// - Al guardar, el horario del local se copia a la tienda (ecommerceHours, vía /api/panel/ecommerce/hours) y a
//   Pedidos WhatsApp (orderingBusinessHours, vía /api/admin/locales/[id]), salvo que ese canal tenga el suyo.
// - Los cierres programados son los de la tienda (ecommerceHours.closures), los únicos que hoy se respetan.

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSessionContext } from "@/lib/admin/SessionContext";
import { Btn, Field, Panel, Toast, V2Styles } from "@/components/v2/ui";

import CargaQC from "@/components/v2/CargaQC";
type Dia = { open: boolean; from: string; to: string };
type Dias = Record<string, Dia>;
type Canal = "tienda" | "whatsapp";
type Cierre = { id: string; from: string; to: string; reason: string; affectsDelivery: boolean; affectsPickup: boolean };

const ORDEN = ["1", "2", "3", "4", "5", "6", "0"];
const NOMBRE: Record<string, string> = { "0": "Domingo", "1": "Lunes", "2": "Martes", "3": "Miércoles", "4": "Jueves", "5": "Viernes", "6": "Sábado" };
const CORTO: Record<string, string> = { "0": "Dom", "1": "Lun", "2": "Mar", "3": "Mié", "4": "Jue", "5": "Vie", "6": "Sáb" };
const CANAL: Record<Canal, [string, string]> = {
  tienda: ["Tienda online", "Pedidos para delivery y retiro desde tu tienda"],
  whatsapp: ["Pedidos Wsp", "Pedidos que llegan por el link de WhatsApp"],
};

const hhmm = (v: unknown, d: string) => (typeof v === "string" && /^\d{1,2}:\d{2}$/.test(v) ? v.padStart(5, "0") : d);
function limpiar(raw: unknown, porDefecto = true): Dias {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const src = (o.days && typeof o.days === "object" ? o.days : o) as Record<string, unknown>;
  const out: Dias = {};
  for (const k of ORDEN) {
    const d = src[k] as Record<string, unknown> | undefined;
    out[k] = d ? { open: d.open !== false, from: hhmm(d.from, "12:00"), to: hhmm(d.to, "23:00") } : { open: porDefecto, from: "12:00", to: "23:00" };
  }
  return out;
}
const iguales = (a: Dias, b: Dias) => ORDEN.every((k) => a[k].open === b[k].open && (!a[k].open || (a[k].from === b[k].from && a[k].to === b[k].to)));
const algunoAbierto = (raw: unknown) => !!raw && typeof raw === "object" && Object.values(raw as Record<string, { open?: boolean }>).some((d) => d?.open === true);
const hora = (s: string) => (s === "00:00" ? "00:00" : s.replace(/^0/, ""));

/** «Lun a vie 12:00 – 23:00 · Sáb …» agrupando días seguidos con el mismo horario. */
function resumen(d: Dias): string {
  const partes: string[] = [];
  let i = 0;
  while (i < ORDEN.length) {
    const k = ORDEN[i];
    const clave = d[k].open ? `${d[k].from}-${d[k].to}` : "x";
    let j = i;
    while (j + 1 < ORDEN.length) {
      const n = d[ORDEN[j + 1]];
      if ((n.open ? `${n.from}-${n.to}` : "x") !== clave) break;
      j++;
    }
    const dias = i === j ? CORTO[k] : `${CORTO[k]} a ${CORTO[ORDEN[j]].toLowerCase()}`;
    partes.push(`${dias} ${d[k].open ? `${hora(d[k].from)} – ${hora(d[k].to)}` : "cerrado"}`);
    i = j + 1;
  }
  return partes.length === 1 && d["1"].open ? `Todos los días ${hora(d["1"].from)} – ${hora(d["1"].to)}` : partes.join(" · ");
}

function fechaCierre(c: Cierre): string {
  const f = (s: string) => {
    const [d, t] = s.split("T");
    const [y, m, dd] = d.split("-").map(Number);
    return { dia: new Date(y, m - 1, dd).toLocaleDateString("es-CL", { day: "numeric", month: "short" }), t };
  };
  const a = f(c.from), b = f(c.to);
  if (a.t === "00:00" && b.t === "23:59") return a.dia === b.dia ? `${a.dia} · todo el día` : `${a.dia} al ${b.dia}`;
  return a.dia === b.dia ? `${a.dia} · ${a.t} a ${b.t}` : `${a.dia} ${a.t} al ${b.dia} ${b.t}`;
}
const afecta = (c: Cierre) => (c.affectsDelivery && c.affectsPickup ? "Delivery y retiro" : c.affectsDelivery ? "Solo delivery" : "Solo retiro");

function leerUrl() {
  if (typeof window === "undefined") return { canal: null as Canal | null, cierre: null as string | null };
  const p = new URLSearchParams(window.location.search);
  const c = p.get("canal");
  return { canal: c === "tienda" || c === "whatsapp" ? (c as Canal) : null, cierre: p.get("cierre") };
}

function EditorDias({ dias, onChange }: { dias: Dias; onChange: (d: Dias) => void }) {
  const set = (k: string, v: Partial<Dia>) => onChange({ ...dias, [k]: { ...dias[k], ...v } });
  const copiar = () => {
    const base = ORDEN.map((k) => dias[k]).find((d) => d.open);
    if (!base) return;
    const n: Dias = {};
    for (const k of ORDEN) n[k] = dias[k].open ? { ...base } : { ...dias[k] };
    onChange(n);
  };
  return (
    <div className="hr-dias">
      {ORDEN.map((k) => (
        <div className="hr-dia" key={k}>
          <button type="button" role="switch" aria-checked={dias[k].open} aria-label={`Abre el ${NOMBRE[k]}`} className={`q-swb${dias[k].open ? " on" : ""}`} onClick={() => set(k, { open: !dias[k].open })} />
          <b>{NOMBRE[k]}</b>
          {dias[k].open ? (
            <span className="hr-h">
              <input type="time" aria-label={`${NOMBRE[k]} desde`} value={dias[k].from} onChange={(e) => set(k, { from: e.target.value || "00:00" })} />
              <i>a</i>
              <input type="time" aria-label={`${NOMBRE[k]} hasta`} value={dias[k].to} onChange={(e) => set(k, { to: e.target.value || "00:00" })} />
            </span>
          ) : <span className="hr-cer">Cerrado</span>}
        </div>
      ))}
      <button type="button" className="hr-link" onClick={copiar}>Copiar el primer horario a todos los días abiertos</button>
    </div>
  );
}

export default function Horarios() {
  const session = useSessionContext();
  const rid = session?.selectedRestaurantId || null;
  const tiendaActiva = !!session?.restaurants.find((r) => r.id === rid)?.ecommerceEnabled;

  const [cargado, setCargado] = useState(false);
  const [waActivo, setWaActivo] = useState(false);
  const [local, setLocal] = useState<Dias | null>(null);
  const [propio, setPropio] = useState<Record<Canal, boolean>>({ tienda: false, whatsapp: false });
  const [canalDias, setCanalDias] = useState<Record<Canal, Dias> | null>(null);
  const [cierres, setCierres] = useState<Cierre[]>([]);
  // Tienda online «siempre abierta» (horario sin aplicar, ecommerceHours.enabled = false): así están la mayoría
  // de las tiendas. Se respeta al guardar; antes esta pantalla activaba el horario de la tienda a la fuerza.
  const [siempre, setSiempre] = useState(false);
  const [orig, setOrig] = useState<string>("");
  const [guardando, setGuardando] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [url, setUrl] = useState(leerUrl);
  const [borrador, setBorrador] = useState<Dias | null>(null);
  const [cierreEd, setCierreEd] = useState<Cierre | null>(null);
  const [confirmar, setConfirmar] = useState(false);
  const avisar = (t: string) => { setToast(t); setTimeout(() => setToast(null), 2600); };

  const irA = useCallback((cambios: Record<string, string | null>, push = true) => {
    const p = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(cambios)) { if (v) p.set(k, v); else p.delete(k); }
    const q = p.toString();
    const href = `${window.location.pathname}${q ? `?${q}` : ""}`;
    if (push) window.history.pushState(null, "", href); else window.history.replaceState(null, "", href);
    setUrl(leerUrl());
  }, []);
  useEffect(() => { const f = () => setUrl(leerUrl()); window.addEventListener("popstate", f); return () => window.removeEventListener("popstate", f); }, []);

  useEffect(() => {
    if (!rid) return;
    setCargado(false);
    Promise.all([
      fetch(`/api/admin/locales/${rid}`).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetch(`/api/panel/ecommerce/hours?restaurantId=${rid}`).then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ]).then(([loc, eco]) => {
      const wa = loc?.orderingBusinessHours;
      const ecoH = eco?.hours as { enabled?: boolean; days?: unknown; closures?: Cierre[] } | undefined;
      const sj = loc?.scheduleJson as { v?: number; dias?: unknown; propio?: Partial<Record<Canal, boolean>> } | null;
      const waDias = limpiar(wa, false);
      const tDias = limpiar(ecoH?.days);
      let base: Dias;
      let pr: Record<Canal, boolean>;
      if (sj && sj.v === 2) {
        base = limpiar(sj.dias);
        pr = { tienda: !!sj.propio?.tienda, whatsapp: !!sj.propio?.whatsapp };
      } else {
        base = algunoAbierto(wa) ? waDias : ecoH?.enabled ? tDias : limpiar(null);
        pr = { tienda: !!ecoH?.enabled && !iguales(tDias, base), whatsapp: algunoAbierto(wa) && !iguales(waDias, base) };
      }
      setWaActivo(!!loc?.orderingEnabled);
      setLocal(base);
      setPropio(pr);
      setCanalDias({ tienda: pr.tienda ? tDias : base, whatsapp: pr.whatsapp ? waDias : base });
      setCierres(Array.isArray(ecoH?.closures) ? ecoH!.closures! : []);
      const sa = !ecoH?.enabled;
      if (sa) pr.tienda = false;
      setSiempre(sa);
      setPropio(pr);
      setOrig(JSON.stringify({ base, pr, t: pr.tienda ? tDias : null, w: pr.whatsapp ? waDias : null, sa }));
      setCargado(true);
    });
  }, [rid]);

  const sucio = useMemo(() => !!local && !!canalDias && orig !== JSON.stringify({ base: local, pr: propio, t: propio.tienda ? canalDias.tienda : null, w: propio.whatsapp ? canalDias.whatsapp : null, sa: siempre }), [local, canalDias, propio, orig, siempre]);

  // Panel del canal: se edita un borrador y se aplica al cerrar con «Listo».
  useEffect(() => {
    if (url.canal && canalDias) setBorrador({ ...canalDias[url.canal] });
    else setBorrador(null);
  }, [url.canal, canalDias]);
  useEffect(() => {
    setConfirmar(false);
    if (!url.cierre) { setCierreEd(null); return; }
    if (url.cierre === "nuevo") {
      const hoy = new Date();
      const d = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, "0")}-${String(hoy.getDate()).padStart(2, "0")}`;
      setCierreEd({ id: "", from: `${d}T00:00`, to: `${d}T23:59`, reason: "", affectsDelivery: true, affectsPickup: true });
    } else {
      const c = cierres.find((x) => x.id === url.cierre);
      setCierreEd(c ? { ...c } : null);
    }
  }, [url.cierre, cierres]);

  async function guardar() {
    if (!rid || !local || !canalDias) return;
    setError(null);
    for (const d of [local, ...(propio.tienda ? [canalDias.tienda] : []), ...(propio.whatsapp ? [canalDias.whatsapp] : [])])
      if (ORDEN.some((k) => d[k].open && d[k].from === d[k].to)) return setError("Un día abierto tiene la misma hora de inicio y de término.");
    setGuardando(true);
    const t = propio.tienda ? canalDias.tienda : local;
    const w = propio.whatsapp ? canalDias.whatsapp : local;
    const r1 = await fetch(`/api/admin/locales/${rid}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ scheduleJson: { v: 2, dias: local, propio }, orderingBusinessHours: w }) }).catch(() => null);
    const r2 = await fetch("/api/panel/ecommerce/hours", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: rid, hours: { enabled: !siempre, days: t } }) }).catch(() => null);
    setGuardando(false);
    if (r1?.ok && r2?.ok) {
      setOrig(JSON.stringify({ base: local, pr: propio, t: propio.tienda ? canalDias.tienda : null, w: propio.whatsapp ? canalDias.whatsapp : null, sa: siempre }));
      avisar("Horarios guardados");
    } else setError("No se pudieron guardar los horarios. Intenta de nuevo.");
  }

  async function guardarCierres(lista: Cierre[], msg: string) {
    if (!rid) return false;
    const r = await fetch("/api/panel/ecommerce/hours", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: rid, closures: lista }) }).catch(() => null);
    if (!r?.ok) { setError("No se pudo guardar el cierre"); return false; }
    const d = await r.json();
    setCierres(Array.isArray(d?.hours?.closures) ? d.hours.closures : lista);
    avisar(msg);
    return true;
  }
  async function guardarCierre() {
    if (!cierreEd) return;
    setError(null);
    if (cierreEd.to <= cierreEd.from) return setError("El cierre tiene que terminar después de empezar.");
    if (!cierreEd.affectsDelivery && !cierreEd.affectsPickup) return setError("Elige si afecta al delivery, al retiro o a ambos.");
    const lista = cierreEd.id ? cierres.map((c) => (c.id === cierreEd.id ? cierreEd : c)) : [...cierres, { ...cierreEd, id: `cl_${Math.random().toString(36).slice(2, 10)}` }];
    if (await guardarCierres(lista, cierreEd.id ? "Cierre actualizado" : "Cierre programado")) irA({ cierre: null });
  }
  async function borrarCierre() {
    if (!cierreEd?.id) return;
    if (await guardarCierres(cierres.filter((c) => c.id !== cierreEd.id), "Cierre eliminado")) irA({ cierre: null });
  }

  const canales = (["tienda", "whatsapp"] as Canal[]).filter((c) => (c === "tienda" ? tiendaActiva : waActivo) || propio[c]);
  const ahora = new Date();
  const ahoraStr = `${ahora.getFullYear()}-${String(ahora.getMonth() + 1).padStart(2, "0")}-${String(ahora.getDate()).padStart(2, "0")}T${String(ahora.getHours()).padStart(2, "0")}:${String(ahora.getMinutes()).padStart(2, "0")}`;
  const proximos = cierres.filter((c) => c.to > ahoraStr).sort((a, b) => a.from.localeCompare(b.from));
  const pasados = cierres.length - proximos.length;

  return (
    <div className="q">
      <V2Styles />
      <style>{`
.hr-b{max-width:760px}.hr-b .q-eb{padding:14px 18px 4px}
.hr-dias{padding:4px 18px 14px}
.hr-dia{display:flex;align-items:center;gap:12px;padding:9px 0;border-top:1px solid #F3F1EC;min-height:52px}.hr-dia:first-child{border-top:0}
.hr-dia b{font-weight:600;font-size:14px;width:96px;flex:none}
.hr-h{display:flex;align-items:center;gap:8px;margin-left:auto}.hr-h i{font-style:normal;color:var(--ink3);font-size:13px}
.q .hr-h input{border:1px solid var(--pline);border-radius:10px;padding:8px 10px;font:inherit;font-size:14px;background:#fff;width:118px;color:var(--ink)}
.hr-cer{margin-left:auto;color:var(--mute);font-size:13.5px}
.q .hr-link{background:none!important;border:0!important;padding:10px 0 0!important;color:var(--ink2)!important;font-size:13px;text-decoration:underline;text-underline-offset:3px;cursor:pointer}
.hr-r{display:flex;align-items:center;gap:14px;padding:13px 18px;border-top:1px solid #F3F1EC}.hr-b .q-eb+.hr-r{border-top:0}
.hr-r>div{flex:1;min-width:0}.hr-r b{display:block;font-weight:600;font-size:14px}.hr-r small{display:block;color:var(--ink3);font-size:12.5px;line-height:1.45;margin-top:2px}
.q .hr-r .hr-ed{padding:6px 12px!important;font-size:13px}
.q button.hr-ci{display:flex;width:100%;text-align:left;align-items:center;gap:14px;padding:13px 18px;border:0;border-top:1px solid #F3F1EC;background:#fff;cursor:pointer;font:inherit;color:var(--ink)}
.q button.hr-ci:hover{background:#FAF9F7}.hr-b .q-eb+button.hr-ci{border-top:0}
.hr-ci>div{flex:1;min-width:0}.hr-ci b{display:block;font-weight:600;font-size:14px}.hr-ci small{display:block;color:var(--ink3);font-size:12.5px;margin-top:2px}
.hr-ci .hr-fe{font-size:13px;color:var(--ink2);white-space:nowrap}
.hr-rt .hr-seg{flex:none}.hr-seg button{white-space:nowrap;font-size:13px;padding:6px 11px}
@media(max-width:640px){.hr-rt{flex-wrap:wrap}.hr-rt .hr-seg{width:100%;display:grid;grid-template-columns:repeat(3,1fr)}.hr-rt .hr-seg button{padding:7px 4px}}
.hr-add{padding:12px 18px 16px}.hr-add .q-btn{width:auto}
.hr-pie{color:var(--ink3);font-size:12.5px;margin:4px 2px 80px;max-width:760px;line-height:1.5}
.hr-bar{position:sticky;bottom:0;display:flex;align-items:center;justify-content:flex-end;gap:10px;padding:12px 0;background:linear-gradient(transparent,var(--bg) 30%);max-width:760px}
.hr-bar span{margin-right:auto;font-size:13px;color:var(--ink2)}
.hr-f{display:grid;grid-template-columns:1fr 1fr;gap:12px}.hr-f>*{min-width:0}
.q .hr-p input[type=datetime-local],.q .hr-p input[type=text]{width:100%;border:1px solid var(--pline);border-radius:10px;padding:9px 12px;font:inherit;font-size:14px;background:#fff;color:var(--ink);box-sizing:border-box}
.hr-chk{display:flex;gap:18px;flex-wrap:wrap;font-size:14px}.hr-chk label{display:flex;align-items:center;gap:8px;cursor:pointer}
.hr-chk input{accent-color:#D97706;width:16px;height:16px}
.hr-p .hr-dias{padding:0}.hr-ay{margin:0 0 14px;color:var(--ink3);font-size:13.5px;line-height:1.5}
.hr-del{border-top:1px solid #F3F1EC;margin-top:18px;padding-top:16px}
.hr-del p{margin:0 0 10px;font-size:13.5px;color:var(--ink2)}
@media(max-width:640px){.hr-dia{flex-wrap:wrap;gap:8px 12px}.hr-dia b{width:auto;flex:1}.hr-h{width:100%;margin-left:50px}.q .hr-h input{flex:1;width:auto;min-width:0}.hr-cer{margin-left:0}.hr-f{grid-template-columns:1fr}.hr-ci .hr-fe{display:none}}
`}</style>
      <h1 style={{ margin: "0 0 4px" }}>Horarios</h1>
      <p className="q-lead" style={{ margin: "0 0 16px", maxWidth: 640 }}>El único lugar para los horarios: el del local, el de cada canal (si es distinto) y los cierres programados.</p>

      {!cargado || !local || !canalDias ? <CargaQC enPagina /> : (
        <>
          <div className="q-box hr-b">
            <div className="q-eb">Horario del local</div>
            <EditorDias dias={local} onChange={(d) => { setLocal(d); setCanalDias((c) => c && ({ tienda: propio.tienda ? c.tienda : d, whatsapp: propio.whatsapp ? c.whatsapp : d })); }} />
          </div>

          {canales.length > 0 && (
            <div className="q-box hr-b">
              <div className="q-eb">Horario de cada canal</div>
              {canales.map((c) => c === "tienda" ? (
                <div className="hr-r hr-rt" key={c}>
                  <div>
                    <b>{CANAL[c][0]}</b>
                    <small>{siempre ? "Siempre abierta: recibe pedidos a cualquier hora (los cierres programados sí se respetan)." : propio.tienda ? resumen(canalDias.tienda) : `Usa el horario del local. ${CANAL[c][1]}.`}</small>
                  </div>
                  {propio.tienda && !siempre && <Btn className="q-btn hr-ed" onClick={() => irA({ canal: c, cierre: null })}>Editar</Btn>}
                  <div className="q-seg hr-seg" role="radiogroup" aria-label="Horario de la tienda online">
                    {([["local", "Igual al local"], ["propio", "Propio"], ["siempre", "Siempre abierta"]] as const).map(([k, l]) => {
                      const on = k === "siempre" ? siempre : k === "propio" ? !siempre && propio.tienda : !siempre && !propio.tienda;
                      return <button key={k} type="button" role="radio" aria-checked={on} className={on ? "on" : ""} onClick={() => {
                        setSiempre(k === "siempre");
                        if (k === "propio") { setPropio({ ...propio, tienda: true }); if (!propio.tienda) irA({ canal: "tienda", cierre: null }); }
                        else { setPropio({ ...propio, tienda: false }); setCanalDias({ ...canalDias, tienda: local }); }
                      }}>{l}</button>;
                    })}
                  </div>
                </div>
              ) : (
                <div className="hr-r" key={c}>
                  <div>
                    <b>{CANAL[c][0]}</b>
                    <small>{propio[c] ? resumen(canalDias[c]) : `Usa el horario del local. ${CANAL[c][1]}.`}</small>
                  </div>
                  {propio[c] && <Btn className="q-btn hr-ed" onClick={() => irA({ canal: c, cierre: null })}>Editar</Btn>}
                  <button type="button" role="switch" aria-checked={propio[c]} aria-label={`${CANAL[c][0]} con horario propio`} className={`q-swb${propio[c] ? " on" : ""}`}
                    onClick={() => {
                      const v = !propio[c];
                      setPropio({ ...propio, [c]: v });
                      if (!v) setCanalDias({ ...canalDias, [c]: local });
                      else irA({ canal: c, cierre: null });
                    }} />
                </div>
              ))}
            </div>
          )}

          <div className="q-box hr-b">
            <div className="q-eb">Cierres programados</div>
            {proximos.length === 0 && <div className="hr-r"><div><small style={{ marginTop: 0 }}>No tienes cierres programados. Úsalos para feriados, vacaciones o un evento privado: la tienda no recibe pedidos en ese rango.</small></div></div>}
            {proximos.map((c) => (
              <button type="button" className="hr-ci" key={c.id} onClick={() => irA({ cierre: c.id, canal: null })}>
                <div><b>{c.reason || "Cierre"}</b><small>{fechaCierre(c)} · {afecta(c)}</small></div>
                <span aria-hidden="true">›</span>
              </button>
            ))}
            <div className="hr-add"><Btn className="q-btn" onClick={() => irA({ cierre: "nuevo", canal: null })}>+ Nuevo cierre</Btn></div>
          </div>
          {pasados > 0 && <p className="hr-pie" style={{ marginBottom: 8 }}>{pasados === 1 ? "Hay 1 cierre que ya pasó." : `Hay ${pasados} cierres que ya pasaron.`}</p>}
          <p className="hr-pie">Usa la hora de Chile. Si un día cierra después de medianoche, pon la hora de cierre del día siguiente (por ejemplo, de 19:00 a 02:00).</p>

          {(sucio || error) && (
            <div className="hr-bar">
              {error ? <span className="q-err" style={{ margin: 0, color: "#B91C1C" }}>{error}</span> : <span>Tienes cambios sin guardar</span>}
              {sucio && <Btn kind="pri" disabled={guardando} onClick={guardar}>{guardando ? "Guardando…" : "Guardar cambios"}</Btn>}
            </div>
          )}
        </>
      )}

      <Panel open={!!url.canal && !!borrador} onClose={() => irA({ canal: null })} title={url.canal ? `Horario de ${CANAL[url.canal][0]}` : ""}
        footer={<><Btn onClick={() => irA({ canal: null })}>Cancelar</Btn><Btn kind="pri" onClick={() => { if (url.canal && borrador) { setCanalDias({ ...canalDias!, [url.canal]: borrador }); setPropio({ ...propio, [url.canal]: true }); } irA({ canal: null }); }}>Listo</Btn></>}>
        <div className="hr-p"><p className="hr-ay">Solo para este canal. Los demás siguen con el horario del local.</p>{borrador && <EditorDias dias={borrador} onChange={setBorrador} />}</div>
      </Panel>

      <Panel open={!!cierreEd} onClose={() => irA({ cierre: null })} title={cierreEd?.id ? "Editar cierre" : "Nuevo cierre"}
        footer={<><Btn onClick={() => irA({ cierre: null })}>Cancelar</Btn><Btn kind="pri" onClick={guardarCierre}>{cierreEd?.id ? "Guardar" : "Programar cierre"}</Btn></>}>
        {cierreEd && (
          <div className="hr-p">
            <p className="hr-ay">La tienda no recibe pedidos en este rango. Fuera de él, vuelve tu horario normal.</p>
            <Field label="Motivo" hint="Lo ve el cliente en la tienda."><input type="text" maxLength={200} placeholder="Feriado, vacaciones, evento privado…" value={cierreEd.reason} onChange={(e) => setCierreEd({ ...cierreEd, reason: e.target.value })} /></Field>
            <div className="hr-f">
              <Field label="Desde"><input type="datetime-local" value={cierreEd.from} onChange={(e) => setCierreEd({ ...cierreEd, from: e.target.value })} /></Field>
              <Field label="Hasta"><input type="datetime-local" value={cierreEd.to} onChange={(e) => setCierreEd({ ...cierreEd, to: e.target.value })} /></Field>
            </div>
            <Field label="¿Qué se cierra?">
              <div className="hr-chk">
                <label><input type="checkbox" checked={cierreEd.affectsDelivery} onChange={(e) => setCierreEd({ ...cierreEd, affectsDelivery: e.target.checked })} /> Delivery</label>
                <label><input type="checkbox" checked={cierreEd.affectsPickup} onChange={(e) => setCierreEd({ ...cierreEd, affectsPickup: e.target.checked })} /> Retiro en el local</label>
              </div>
            </Field>
            {error && <p className="q-err">{error}</p>}
            {cierreEd.id && (
              <div className="hr-del">
                {confirmar ? <><p>¿Eliminar este cierre? La tienda vuelve a su horario normal en esas fechas.</p><div style={{ display: "flex", gap: 8 }}><Btn onClick={() => setConfirmar(false)}>No</Btn><Btn kind="danger" onClick={borrarCierre}>Sí, eliminar</Btn></div></>
                  : <Btn kind="danger" onClick={() => setConfirmar(true)}>Eliminar cierre…</Btn>}
              </div>
            )}
          </div>
        )}
      </Panel>
      <Toast text={toast} />
    </div>
  );
}
