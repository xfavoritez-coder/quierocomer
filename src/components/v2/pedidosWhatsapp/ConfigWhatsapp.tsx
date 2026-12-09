"use client";
// Pedidos Wsp › Configuración con el diseño nuevo (dueño, dic 2026: «está muy anticuado»).
// Mismos datos y mismas API que la pantalla anterior (components/admin/pages/pedirOnlinePage.tsx):
// - Activar/desactivar: PATCH /api/panel/ordering-enabled (con la misma revisión de plan que antes).
// - Datos del pedido: PUT /api/admin/locales/[id] (orderingPhone, orderingDelivery, orderingMinAmount, orderingWaitTime,
//   orderingNote, orderingPaymentMethods). Banner de destacados y barra de filtros se guardan al tocarlos.
// - El horario ya no se edita aquí: vive en Configuración › Horarios («Igual al local» o «Propio» para WhatsApp).
import { useEffect, useMemo, useState } from "react";
import { Check, Copy, Download, ExternalLink, Clock, ArrowRight } from "lucide-react";
import { useAdminSession } from "@/lib/admin/useAdminSession";
import { usePanelSession } from "@/lib/admin/usePanelSession";
import { V2Styles, Btn, Switch, Seg, Pill, Toast } from "@/components/v2/ui";
import CargaQC from "@/components/v2/CargaQC";

type Pais = "CL" | "US";
const PAISES: Record<Pais, { dial: string; ph: string; max: number; flag: string }> = {
  CL: { dial: "+56", ph: "9 1234 5678", max: 9, flag: "🇨🇱" },
  US: { dial: "+1", ph: "555 123 4567", max: 10, flag: "🇺🇸" },
};
function formatear(v: string, p: Pais) {
  const d = v.replace(/\D/g, "").slice(0, PAISES[p].max);
  if (p === "US") return d.length <= 3 ? d : d.length <= 6 ? `${d.slice(0, 3)} ${d.slice(3)}` : `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}`;
  return d.length <= 1 ? d : d.length <= 5 ? `${d[0]} ${d.slice(1)}` : `${d[0]} ${d.slice(1, 5)} ${d.slice(5)}`;
}
function leerTelefono(s: string | null | undefined): { pais: Pais; local: string } {
  if (!s) return { pais: "CL", local: "" };
  if (s.startsWith("+1")) return { pais: "US", local: s.slice(2) };
  if (s.startsWith("+56")) return { pais: "CL", local: s.slice(3) };
  return { pais: "CL", local: s.replace(/\D/g, "") };
}

type Entrega = "BOTH" | "PICKUP" | "DELIVERY";
const PAGOS: [string, string][] = [["efectivo", "Efectivo"], ["transferencia", "Transferencia"], ["tarjeta", "Tarjeta"]];
type Dia = { open?: boolean; from?: string; to?: string };
const DIAS: [string, string][] = [["1", "Lun"], ["2", "Mar"], ["3", "Mié"], ["4", "Jue"], ["5", "Vie"], ["6", "Sáb"], ["0", "Dom"]];

/** «Lun a Vie 12:00–22:00 · Sáb 13:00–23:00» agrupando días seguidos con el mismo horario. */
function resumenHorario(h: Record<string, Dia> | null | undefined): string {
  if (!h || typeof h !== "object" || !Object.keys(h).length) return "Aún no defines el horario del local.";
  const tramos: { de: string; a: string; txt: string }[] = [];
  for (const [k, n] of DIAS) {
    const d = h[k];
    const txt = d?.open ? `${d.from || "09:00"}–${d.to || "22:00"}` : "";
    const ult = tramos[tramos.length - 1];
    if (ult && ult.txt === txt) ult.a = n; else tramos.push({ de: n, a: n, txt });
  }
  const abiertos = tramos.filter((t) => t.txt);
  if (!abiertos.length) return "Cerrado todos los días";
  return abiertos.map((t) => `${t.de === t.a ? t.de : `${t.de} a ${t.a}`} ${t.txt}`).join(" · ");
}

type Datos = { tel: string; pais: Pais; entrega: Entrega; minimo: string; espera: string; nota: string; pagos: string[] };

export default function ConfigWhatsapp() {
  const { selectedRestaurantId: rid } = useAdminSession();
  const { activePlan } = usePanelSession();
  const [loc, setLoc] = useState<any>(null);
  const [error, setError] = useState("");
  const [activo, setActivo] = useState(false);
  const [cambiando, setCambiando] = useState(false);
  const [d, setD] = useState<Datos | null>(null);
  const [orig, setOrig] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [destacados, setDestacados] = useState(true);
  const [filtros, setFiltros] = useState(true);
  const [qr, setQr] = useState("");
  const [copiado, setCopiado] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const avisar = (t: string) => { setToast(t); setTimeout(() => setToast(null), 2200); };

  useEffect(() => {
    if (!rid) return;
    setLoc(null); setError("");
    fetch(`/api/admin/locales/${rid}`).then((r) => r.json()).then((x) => {
      setLoc(x);
      setActivo(!!x.orderingEnabled);
      const t = leerTelefono(x.orderingPhone || x.whatsapp || x.owner?.whatsapp || "");
      const nd: Datos = {
        tel: t.local ? formatear(t.local, t.pais) : "", pais: t.pais,
        entrega: (x.orderingDelivery as Entrega) || "BOTH",
        minimo: x.orderingMinAmount != null ? String(x.orderingMinAmount) : "",
        espera: x.orderingWaitTime || "", nota: x.orderingNote || "",
        pagos: (x.orderingPaymentMethods || "efectivo,transferencia,tarjeta").split(",").filter(Boolean),
      };
      setD(nd); setOrig(JSON.stringify(nd));
      setDestacados(x.orderingShowFeatured ?? true); setFiltros(x.filterBarEnabled ?? true);
      fetch("/api/panel/activity", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: rid, action: "pedidos_online_visit", details: { orderingEnabled: !!x.orderingEnabled } }) }).catch(() => {});
    }).catch(() => setError("No se pudo cargar la configuración."));
  }, [rid]);

  const link = loc?.slug ? `https://quierocomer.com/pedir/${loc.slug}` : "";
  useEffect(() => {
    if (!link) return;
    import("qrcode").then((m) => m.default.toDataURL(link, { width: 480, margin: 1, errorCorrectionLevel: "H", color: { dark: "#292524", light: "#ffffff" } }).then(setQr)).catch(() => {});
  }, [link]);

  const isPremium = loc?.plan === "PREMIUM" || activePlan === "PREMIUM" || loc?.subscriptionStatus === "TRIALING";
  async function cambiarActivo(v: boolean) {
    if (!rid || cambiando) return;
    if (!isPremium) { window.dispatchEvent(new CustomEvent("show-plan-modal", { detail: { initialTab: "PREMIUM", source: "pedidos_online" } })); return; }
    setActivo(v); setCambiando(true);
    try {
      const r = await fetch("/api/panel/ordering-enabled", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: rid, orderingEnabled: v }) });
      if (r.ok) {
        avisar(v ? "Pedidos por WhatsApp activados" : "Pedidos por WhatsApp desactivados");
        fetch("/api/panel/activity", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: rid, action: v ? "pedidos_online_activated" : "pedidos_online_deactivated" }) }).catch(() => {});
      } else { setActivo(!v); avisar((await r.json().catch(() => ({}))).error || "No se pudo guardar"); }
    } catch { setActivo(!v); avisar("Error de conexión"); }
    setCambiando(false);
  }

  const sucio = !!d && JSON.stringify(d) !== orig;
  async function guardar() {
    if (!rid || !d) return;
    setGuardando(true);
    try {
      const dig = d.tel.replace(/\D/g, "");
      const r = await fetch(`/api/admin/locales/${rid}`, {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderingPhone: dig ? `${PAISES[d.pais].dial}${dig}` : null,
          orderingDelivery: d.entrega,
          orderingMinAmount: d.minimo ? parseInt(d.minimo, 10) : null,
          orderingWaitTime: d.espera.trim() || null,
          orderingNote: d.nota.trim() || null,
          orderingPaymentMethods: d.pagos.join(",") || "efectivo,transferencia,tarjeta",
        }),
      });
      if (r.ok) { setOrig(JSON.stringify(d)); avisar("Cambios guardados"); }
      else avisar((await r.json().catch(() => ({}))).error || "No se pudo guardar");
    } catch { avisar("Error de conexión"); }
    setGuardando(false);
  }

  async function guardarAlTiro(campo: "orderingShowFeatured" | "filterBarEnabled", v: boolean, revertir: () => void, ok: string) {
    if (!rid) return;
    try {
      const r = await fetch(`/api/admin/locales/${rid}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ [campo]: v }) });
      if (r.ok) avisar(ok); else { revertir(); avisar("No se pudo guardar"); }
    } catch { revertir(); avisar("Error de conexión"); }
  }

  const copiar = () => { navigator.clipboard?.writeText(link).then(() => { setCopiado(true); setTimeout(() => setCopiado(false), 1800); }).catch(() => {}); };
  const set = <K extends keyof Datos>(k: K, v: Datos[K]) => setD((x) => (x ? { ...x, [k]: v } : x));

  const horario = useMemo(() => {
    if (!loc) return null;
    const sj = loc.scheduleJson as { dias?: Record<string, Dia>; propio?: { whatsapp?: boolean } } | null;
    const propio = !!sj?.propio?.whatsapp;
    const dias = propio ? loc.orderingBusinessHours : (sj?.dias || loc.orderingBusinessHours);
    return { propio, texto: resumenHorario(dias) };
  }, [loc]);

  if (!rid) return <div className="q"><V2Styles /><p>Elige una sucursal.</p></div>;

  return (
    <div className="q wa">
      <V2Styles /><style>{CSS}</style>
      <div className="wa-hd">
        <div>
          <h1>Pedidos WhatsApp</h1>
          <p className="q-lead">Tus clientes arman el pedido en tu link y te llega listo a tu WhatsApp. Sin apps ni comisiones.</p>
        </div>
      </div>
      {!loc && !error && <CargaQC enPagina />}
      {error && <p className="q-err">{error}</p>}

      {loc && d && <>
        <div className={`q-box wa-est${activo ? " on" : ""}`}>
          <span className={`wa-dot${activo ? " on" : ""}`} aria-hidden="true" />
          <div className="wa-est-t">
            <b>{activo ? "Recibiendo pedidos" : "Pedidos desactivados"}</b>
            <small>{activo ? "Tus clientes ya pueden pedirte por el link." : "Actívalo para que tus clientes puedan pedirte por el link."}</small>
          </div>
          <button type="button" role="switch" aria-checked={activo} aria-label="Recibir pedidos por WhatsApp" disabled={cambiando} className={`q-swb${activo ? " on" : ""}`} onClick={() => cambiarActivo(!activo)} />
        </div>

        <div className="wa-g">
          <div className="wa-col">
            <div className="q-box wa-b">
              <div className="q-eb">Tu link de pedidos</div>
              <div className={`wa-link${activo ? "" : " off"}`}>
                <div className="wa-qr">{qr ? <img src={qr} alt="QR del link de pedidos" /> : <span className="wa-qr-ph" />}</div>
                <div className="wa-link-d">
                  <code>{link.replace(/^https?:\/\//, "")}</code>
                  <div className="wa-acc">
                    <button type="button" className={`q-btn wa-sm ${copiado ? "wa-ok" : "q-ghost"}`} onClick={copiar}>{copiado ? <><Check />Copiado</> : <><Copy />Copiar</>}</button>
                    <a className="q-btn q-ghost wa-sm" href={link} target="_blank" rel="noopener noreferrer"><ExternalLink />Abrir</a>
                    {qr && <a className="q-btn q-ghost wa-sm" href={qr} download={`qr-pedidos-${loc.slug}.png`}><Download />QR</a>}
                  </div>
                  <small>Compártelo en tu Instagram, por WhatsApp o imprime el QR para el mostrador.</small>
                </div>
              </div>
              {!activo && <p className="wa-av">El link muestra «cerrado» mientras los pedidos estén desactivados.</p>}
            </div>

            <div className="q-box wa-b">
              <div className="q-eb">Dónde te llegan</div>
              <div className="q-f"><label>WhatsApp que recibe los pedidos</label>
                <div className="wa-tel">
                  <select value={d.pais} onChange={(e) => setD({ ...d, pais: e.target.value as Pais, tel: "" })} aria-label="País">
                    {(Object.keys(PAISES) as Pais[]).map((p) => <option key={p} value={p}>{PAISES[p].flag} {PAISES[p].dial}</option>)}
                  </select>
                  <input type="tel" inputMode="tel" value={d.tel} placeholder={PAISES[d.pais].ph} onChange={(e) => set("tel", formatear(e.target.value, d.pais))} />
                </div>
                <small className="q-hint">El pedido llega como mensaje a este número.</small>
              </div>
            </div>

            <div className="q-box wa-b">
              <div className="q-eb">Horario</div>
              <div className="wa-hor">
                <Clock />
                <div><b>{horario?.propio ? "Horario propio" : "Igual al horario del local"}</b><small>{horario?.texto}</small></div>
              </div>
              <a className="wa-lk" href="/panel/configuracion/horarios?canal=whatsapp">Cambiar en Configuración › Horarios <ArrowRight /></a>
            </div>
          </div>

          <div className="wa-col">
            <div className="q-box wa-b">
              <div className="q-eb">El pedido</div>
              <div className="q-f"><label>Cómo entregas</label>
                <Seg<Entrega> value={d.entrega} onChange={(v) => set("entrega", v)} options={[["BOTH", "Retiro y delivery"], ["PICKUP", "Solo retiro"], ["DELIVERY", "Solo delivery"]]} />
              </div>
              <div className="q-f"><label>Medios de pago</label>
                <div className="wa-chips">
                  {PAGOS.map(([k, l]) => {
                    const on = d.pagos.includes(k);
                    return <button type="button" key={k} className={`wa-chip${on ? " on" : ""}`} aria-pressed={on} onClick={() => set("pagos", on ? d.pagos.filter((x) => x !== k) : [...d.pagos, k])}>{on && <Check />}{l}</button>;
                  })}
                </div>
                <small className="q-hint">El cliente elige uno al pedir.</small>
              </div>
              <div className="wa-2">
                {d.entrega !== "PICKUP" && <div className="q-f"><label>Pedido mínimo delivery <small>opcional</small></label>
                  <div className="wa-pre"><span>$</span><input inputMode="numeric" value={d.minimo ? Number(d.minimo).toLocaleString("es-CL") : ""} placeholder="5.000" onChange={(e) => set("minimo", e.target.value.replace(/\D/g, ""))} /></div>
                </div>}
                <div className="q-f"><label>Tiempo de espera <small>opcional</small></label>
                  <input value={d.espera} placeholder="Ej: 30-45 min" onChange={(e) => set("espera", e.target.value)} />
                </div>
              </div>
              <div className="q-f"><label>Nota para el cliente <small>opcional</small></label>
                <textarea rows={3} value={d.nota} placeholder="Ej: Solo hacemos delivery dentro de Providencia y Las Condes." onChange={(e) => set("nota", e.target.value)} />
                <small className="q-hint">Aparece al final, justo antes de enviar el pedido.</small>
              </div>
              <div className="wa-a">
                {sucio && <Pill tone="amber">Sin guardar</Pill>}
                <Btn kind="pri" disabled={!sucio || guardando} onClick={guardar}>{guardando ? "Guardando…" : "Guardar"}</Btn>
              </div>
            </div>

            <div className="q-box wa-b">
              <div className="q-eb">Cómo se ve tu página</div>
              <Switch on={destacados} label="Platos destacados arriba" hint="Carrusel con tus platos destacados al inicio de la página."
                onChange={(v) => { setDestacados(v); guardarAlTiro("orderingShowFeatured", v, () => setDestacados(!v), v ? "Destacados visibles" : "Destacados ocultos"); }} />
              <Switch on={filtros} label="Filtros rápidos" hint="Popular, Vegano, Sin gluten, Picante… sobre los productos."
                onChange={(v) => { setFiltros(v); guardarAlTiro("filterBarEnabled", v, () => setFiltros(!v), v ? "Filtros visibles" : "Filtros ocultos"); }} />
            </div>
          </div>
        </div>
      </>}
      <Toast text={toast} />
    </div>
  );
}

const CSS = `
  .wa h1{margin:0 0 4px}.wa .q-lead{margin:0 0 16px}
  .wa-est{display:flex;align-items:center;gap:14px;padding:16px 18px;max-width:1040px;margin-bottom:12px;border-left:4px solid var(--pline)}
  .wa-est.on{border-left-color:#16a34a}
  .wa-dot{width:10px;height:10px;border-radius:50%;background:#A8A29E;flex:none}
  .wa-dot.on{background:#16a34a;box-shadow:0 0 0 4px rgba(22,163,74,.15)}
  .wa-est-t{flex:1;min-width:0}.wa-est-t b{display:block;font-size:15px}.wa-est-t small{display:block;color:var(--ink2);font-size:13px;margin-top:2px}
  .wa-g{display:grid;grid-template-columns:1fr 1fr;gap:12px;align-items:start;max-width:1040px}
  .wa-col{display:grid;gap:12px;min-width:0}
  .wa-b{padding:16px}.wa-b>.q-eb{padding:0 0 10px!important}
  .wa-link{display:flex;gap:16px;align-items:center}
  .wa-link.off .wa-qr{opacity:.45}
  .wa-qr{width:116px;height:116px;flex:none;border:1px solid var(--pline);border-radius:14px;padding:8px;background:#fff;box-sizing:border-box}
  .wa-qr img{width:100%;height:100%;display:block}.wa-qr-ph{display:block;width:100%;height:100%;background:#F3F1EC;border-radius:8px}
  .wa-link-d{flex:1;min-width:0}
  .wa-link-d code{display:block;font-size:14px;font-weight:600;color:var(--ink);background:#F7F5F0;border:1px solid var(--pline);border-radius:10px;padding:9px 12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .wa-acc{display:flex;gap:6px;flex-wrap:wrap;margin:8px 0 6px}
  .q .wa-sm{padding:6px 11px;font-size:13px;display:inline-flex;align-items:center;gap:6px;white-space:nowrap;text-decoration:none}
  .wa-sm svg{width:14px;height:14px}
  .q .wa-ok{background:#16a34a;color:#fff;border-color:#16a34a}
  .wa-link-d small{display:block;color:var(--ink3);font-size:12.5px;line-height:1.45}
  .wa-av{margin:12px 0 0;font-size:12.5px;color:#B45309;background:#FFF8E6;border-radius:10px;padding:8px 11px}
  .wa-tel{display:flex;gap:8px}
  .q .wa-tel select{flex:none;width:auto;border:1px solid var(--pline);border-radius:10px;padding:0 10px;font:inherit;font-size:14px;background:#fff;height:40px}
  .q .wa-tel input{flex:1;min-width:0}
  .wa-hor{display:flex;gap:10px;align-items:flex-start}
  .wa-hor svg{width:18px;height:18px;color:var(--ink3);flex:none;margin-top:2px}
  .wa-hor b{display:block;font-size:14px}.wa-hor small{display:block;color:var(--ink2);font-size:13px;line-height:1.45;margin-top:2px}
  .q .wa-lk{display:inline-flex;align-items:center;gap:5px;margin-top:12px;color:#B45309;font-weight:600;font-size:13px;text-decoration:none}
  .wa-lk svg{width:14px;height:14px}
  .wa-chips{display:flex;gap:6px;flex-wrap:wrap}
  .q .wa-chip{display:inline-flex;align-items:center;gap:5px;padding:7px 13px;border-radius:999px;border:1px solid var(--pline);background:#fff;font:inherit;font-size:13.5px;font-weight:600;color:var(--ink2);cursor:pointer;white-space:nowrap;box-shadow:none}
  .q .wa-chip.on{background:#FFF4D6;border-color:#FEAC01;color:#92400E}
  .wa-chip svg{width:14px;height:14px}
  .wa-2{display:grid;grid-template-columns:1fr 1fr;gap:10px}
  .wa-pre{display:flex;align-items:center;border:1px solid var(--pline);border-radius:10px;background:#fff;overflow:hidden}
  .wa-pre span{padding:0 0 0 12px;color:var(--ink3);font-size:14px}
  .q .wa-pre input{border:0!important;box-shadow:none!important;margin:0;padding-left:6px}
  .q .wa-b textarea{width:100%;box-sizing:border-box;border:1px solid var(--pline);border-radius:10px;padding:10px 12px;font:inherit;font-size:14px;resize:vertical}
  .wa-a{display:flex;justify-content:flex-end;gap:10px;align-items:center;margin-top:4px}
  .wa .q-seg{flex-wrap:nowrap}.wa .q-seg button{white-space:nowrap}
  .wa-b .q-sw+.q-sw{margin-top:10px}
  @media(max-width:860px){.wa-g{grid-template-columns:1fr}}
  @media(max-width:520px){.wa-2{grid-template-columns:1fr}.wa-link{flex-direction:column;align-items:stretch}.wa-qr{align-self:center}
    .wa .q-seg{display:flex;width:100%}.wa .q-seg button{flex:1;padding-left:6px;padding-right:6px;font-size:12.5px}}
`;
