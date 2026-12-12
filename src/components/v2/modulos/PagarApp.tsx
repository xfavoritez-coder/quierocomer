"use client";
// Mi App › «Quiero mi app» (dueño, dic 2026: «muestra un modal en la misma página, impactante, con el resumen, el
// precio, la implementación y pagar de inmediato; después vuelve a Mi App con "estamos trabajando en tu app"»).
// · Si la app no está en su plan: se suma el módulo App a lo que ya tiene y se paga con el cobro de siempre
//   (POST /api/billing/plan/pagar, modo «cambio»; mismos números que Mi suscripción con calcularHoy). Flow vuelve a
//   Mi suscripción; esa página ve la marca `qc_pago_app` y nos trae de vuelta a Mi App (?pago=ok|pendiente|error).
// · Si ya viene en su plan (p. ej. Tienda ilimitada) y está al día: «Pedir mi app» sin cobro (POST /api/panel/app/solicitud).
// · Si viene en su plan pero el plan venció: se paga el mes del plan (modo «pagar») y al volver se pide la app.
import { useEffect, useMemo, useState } from "react";
import { Check, CreditCard, Lock, Palette, Rocket, Smartphone, X } from "lucide-react";
import { fmt } from "@/components/v2/ui";
import { aplicarPrecios, calcular, modulo, seleccionDe, type Promo, type Seleccion } from "@/lib/precios/catalogo";
import type { SubData } from "./catalogo";

const IVA = 0.19;
const ANTIGUO: Record<string, string> = { "pos-inicial": "basico", "pos-evolucion": "avanzado", "pos-expande": "premium", "apps-delivery": "apps" };
export const MARCA_PAGO_APP = "qc_pago_app";

/** Lo que cobraría /api/billing/plan/pagar (modo «cotizar»): el modal muestra exactamente eso, línea por línea. */
type Cotizacion = {
  action: "pay" | "trial" | "saved"; tipo?: "anual" | "mes" | "prorrateo"; chargeNet: number; chargeGross: number; mensualNet: number;
  actualNet: number; quedan?: number | null; multiPct?: number; dif?: number; unicos: { id: string; n?: string; monto: number }[];
  lineas: { n: string; p: number }[]; mods: { n: string; p: number }[]; combo: number; promo: number; bono: number;
};

export default function PagarApp({ rid, sub, onClose, onPedida }: { rid: string; sub: SubData; onClose: () => void; onPedida: () => void }) {
  // Precios de /admin/planes (sin esto quedaban los del código: $29.900 de implementación aunque no estuviera configurada).
  try { aplicarPrecios(sub.catalog as never); } catch { /* precios base */ }
  const promo = ((sub as unknown as { promo?: Promo | null }).promo) || null;
  const r = sub.restaurant as SubData["restaurant"] & { billingCustomPrice?: number | null };
  const actual: Seleccion = useMemo(() => seleccionDe(sub.subscriptions.filter((x) => !["CANCELED", "canceled"].includes(x.status)).map((x) => ({ itemId: ANTIGUO[x.itemId] || x.itemId }))), [sub]);
  const incluida = actual.modulos.includes("app") || calcular(actual, promo).incluidos.has("app");
  const sel: Seleccion = incluida ? actual : { ...actual, modulos: [...actual.modulos, "app"] };
  const c = calcular(sel, promo);
  const app = modulo("app");
  const fin = r.currentPeriodEnd ? new Date(r.currentPeriodEnd) : null;
  const vigente = r.subscriptionStatus === "ACTIVE" && !!fin && fin.getTime() > Date.now();
  const alDia = r.billingExempt || vigente;
  const quedan = fin ? Math.max(1, Math.ceil((fin.getTime() - Date.now()) / 864e5)) : null;
  void quedan; void c;
  const gratis = incluida && alDia; // ya la tiene en su plan y está al día: no paga nada
  const especial = r.billingExempt || r.billingCustomPrice != null;
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  // El monto lo calcula el servidor con la misma cuenta con que cobra (antes el modal sumaba por su lado y no cuadraba).
  const [cot, setCot] = useState<Cotizacion | null>(null);
  const [cotErr, setCotErr] = useState(false);
  useEffect(() => {
    if (gratis || especial) return;
    let vivo = true;
    fetch("/api/billing/plan/pagar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: rid, seleccion: sel, modo: incluida ? "pagar" : "cambio", cotizar: true }) })
      .then(async (res) => { const d = await res.json().catch(() => null); if (!vivo) return; if (res.ok && d?.cotizacion) setCot(d); else { setCotErr(true); if (d?.error) setErr(d.error); } })
      .catch(() => { if (vivo) setCotErr(true); });
    return () => { vivo = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rid, gratis, especial, incluida]);
  const impl = cot ? cot.unicos.filter((u) => u.id === "app").reduce((a, u) => a + u.monto, 0) : 0;
  const otrosUnicos = cot ? cot.unicos.filter((u) => u.id !== "app").reduce((a, u) => a + u.monto, 0) : 0;
  const mensualHoy = cot ? Math.max(0, cot.chargeNet - impl - otrosUnicos) : 0;
  const total = cot?.chargeGross || 0;
  const neto = cot?.chargeNet || 0;
  // Qué cubre la mensualidad de hoy: todo lo que queda en su plan, con la app.
  const cubre = cot ? [...cot.lineas.filter((l) => l.p > 0).map((l) => l.n), ...cot.mods.map((m) => m.n.replace(/ \(iPhone y Android\)/, ""))].join(" + ") : "";
  const desglose: [string, string, number][] = !cot ? [] : [
    ...(mensualHoy > 0 ? [[
      cot.tipo === "prorrateo" ? `La app por los ${cot.quedan} días que quedan de tu mes` : "Tu mensualidad desde hoy",
      cot.tipo === "prorrateo" ? `Diferencia de ${fmt(Math.max(0, cot.dif || 0))}/mes, proporcional` : `${cubre}${cot.multiPct ? ` · −${cot.multiPct}% multisucursal` : ""}`,
      mensualHoy,
    ] as [string, string, number]] : []),
    ...(impl > 0 ? [["Implementación de la app", "Pago único", impl] as [string, string, number]] : []),
    ...(otrosUnicos > 0 ? [["Otros pagos únicos", "Al contratar", otrosUnicos] as [string, string, number]] : []),
  ];

  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === "Escape" && !busy) onClose(); };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h);
  }, [onClose, busy]);

  const pedir = async () => {
    setBusy(true); setErr(null);
    const res = await fetch("/api/panel/app/solicitud", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: rid }) }).catch(() => null);
    const d = res ? await res.json().catch(() => ({})) : {};
    if (!res?.ok) { setBusy(false); setErr(d.error || "No se pudo enviar. Intenta de nuevo."); return; }
    onPedida();
  };
  const pagar = async () => {
    setBusy(true); setErr(null);
    try {
      const res = await fetch("/api/billing/plan/pagar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: rid, seleccion: sel, modo: incluida ? "pagar" : "cambio" }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setBusy(false); setErr(d.error || "No se pudo iniciar el pago."); return; }
      try { localStorage.setItem(MARCA_PAGO_APP, JSON.stringify({ rid, at: Date.now() })); } catch { /* sin storage: vuelve a Mi suscripción */ }
      if (d.action === "pay" && d.url) { window.location.href = d.url; return; }
      // Sin cobro (prueba o guardado): igual queda pedida si ya está en su plan.
      try { localStorage.removeItem(MARCA_PAGO_APP); } catch { /* nada */ }
      window.location.href = "/panel/mas-modulos/app?pago=ok";
    } catch { setBusy(false); setErr("Error de conexión. Intenta de nuevo."); }
  };

  const lineas: [string, React.ReactNode, string?][] = [];
  if (!incluida) {
    lineas.push(["App propia con tu marca", <>{fmt(app?.p || 0)} <small>/mes</small></>, "iPhone y Android, en App Store y Google Play"]);
    if (app?.unico) lineas.push(["Implementación", <>{fmt(app.unico)} <small>una vez</small></>, "La armamos contigo, con tu logo y tus colores"]);
  } else {
    lineas.push(["App propia con tu marca", <span className="pa-inc">Incluida en tu plan</span>, "iPhone y Android, en App Store y Google Play"]);
    if (app?.unico) lineas.push(["Implementación", <><s>{fmt(app.unico)}</s> <span className="pa-inc">Gratis</span></>, "Viene con tu plan"]);
  }

  return (
    <div className="pa-ov" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div className="pa" role="dialog" aria-modal="true" aria-label="Quiero mi app">
        <button type="button" className="pa-x" onClick={onClose} aria-label="Cerrar" disabled={busy}><X /></button>
        <div className="pa-hero">
          <div className="pa-ph"><div className="pa-ph-n" /><Smartphone /></div>
          <div>
            <span className="pa-eb">{r.name}</span>
            <h3>Tu app, con tu marca</h3>
            <p>Tus clientes te descargan desde App Store y Google Play, piden directo y vuelven más.</p>
          </div>
        </div>

        <div className="pa-b">
          <div className="pa-ls">{lineas.map(([a, b, s]) => (
            <div key={a} className="pa-l"><span><b>{a}</b>{s && <small>{s}</small>}</span><span className="pa-v">{b}</span></div>
          ))}</div>

          {especial && !gratis ? <p className="pa-n">Tu cuenta tiene un precio acordado con QuieroComer. Escríbenos y la dejamos lista.</p> : gratis ? (
            <div className="pa-tot pa-free"><span><b>Hoy no pagas nada</b><small>Tu plan ya trae la app. Solo confírmanos y empezamos.</small></span><strong>$0</strong></div>
          ) : (
            !cot ? (
              <div className="pa-tot">{cotErr ? <small>No pudimos calcular el total. Cierra y vuelve a intentar.</small> : <div className="pa-sk" />}</div>
            ) : cot.action === "trial" ? (
              <div className="pa-tot pa-free"><span><b>Empiezas con 7 días gratis</b><small>Después se cobra tu mensualidad.</small></span><strong>$0</strong></div>
            ) : (
            <div className="pa-tot">
              <p className="pa-h">Lo que pagas hoy</p>
              {desglose.map(([a, s2, v]) => <div key={a} className="pa-tl pa-d"><span><b>{a}</b>{s2 && <small>{s2}</small>}</span><span>{fmt(v)}</span></div>)}
              <div className="pa-tl pa-sep"><span>Neto</span><span>{fmt(neto)}</span></div>
              <div className="pa-tl"><span>IVA (19%)</span><span>{fmt(total - neto)}</span></div>
              <div className="pa-tt"><span>Total a pagar hoy</span><strong>{fmt(total)}</strong></div>
              {incluida && <small>Tu plan venció: pagas el mes de tu plan (la app viene incluida).</small>}
            </div>
            )
          )}

          <ol className="pa-steps">
            <li><i>{gratis ? <Check /> : <CreditCard />}</i><b>{gratis ? "Confirmas" : "Pagas hoy"}</b><small>{gratis ? "En un clic" : "Con Webpay"}</small></li>
            <li><i><Palette /></i><b>La armamos</b><small>Con tu logo y colores</small></li>
            <li><i><Rocket /></i><b>Publicada</b><small>App Store y Google Play</small></li>
          </ol>

          {err && <p className="pa-err">{err}</p>}
          {!(especial && !gratis) && (
            <button type="button" className="pa-go" disabled={busy || (!gratis && !cot)} onClick={gratis ? pedir : pagar}>
              {gratis ? (busy ? "Enviando…" : "Quiero mi app") : busy ? "Te llevamos a pagar…" : !cot ? "Calculando…" : cot.action === "pay" ? <><Lock />Pagar {fmt(total)}</> : cot.action === "trial" ? "Empezar 7 días gratis" : "Confirmar"}
            </button>
          )}
          {!gratis && !especial && <p className="pa-f"><Lock />Pago con Webpay · tus datos de tarjeta nunca pasan por QuieroComer</p>}
        </div>
      </div>
      <style>{CSS}</style>
    </div>
  );
}

const CSS = `
.pa-ov{position:fixed;inset:0;z-index:80;background:rgba(41,37,36,.45);backdrop-filter:blur(6px);display:grid;place-items:center;padding:20px;animation:pafade .18s ease-out}
.pa{position:relative;width:min(500px,100%);max-height:94vh;overflow:auto;background:#fff;border-radius:24px;box-shadow:0 40px 100px -20px rgba(41,37,36,.45);animation:paup .25s cubic-bezier(.2,.8,.2,1)}
@keyframes pafade{from{opacity:0}}@keyframes paup{from{opacity:0;transform:translateY(16px) scale(.98)}}
.pa-x{position:absolute;top:14px;right:14px;z-index:2;width:34px;height:34px;border-radius:50%!important;border:0!important;background:rgba(255,255,255,.7)!important;display:grid;place-items:center;cursor:pointer;color:#57534E;padding:0!important;box-shadow:none!important}
.pa-x svg{width:18px;height:18px}
.pa-hero{display:flex;gap:18px;align-items:center;padding:26px 24px 22px;background:radial-gradient(120% 140% at 0% 0%,#FFF1C2 0%,#FFF8E6 45%,#fff 100%);border-bottom:1px solid #F3EEE2}
.pa-ph{position:relative;flex:none;width:62px;height:104px;border-radius:16px;background:linear-gradient(160deg,#fff,#FFF6DF);box-shadow:0 14px 28px -14px rgba(168,110,0,.45),inset 0 0 0 2px #F7DD9A;display:grid;place-items:center;color:#C98500;transform:rotate(-6deg)}
.pa-ph svg{width:26px;height:26px}.pa-ph-n{position:absolute;top:7px;left:50%;transform:translateX(-50%);width:18px;height:4px;border-radius:4px;background:#F7DD9A}
.pa-eb{font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#A86E00}
.pa-hero h3{margin:3px 0 6px;font-size:23px;font-weight:800;letter-spacing:-.02em;color:#292524}
.pa-hero p{margin:0;font-size:13.5px;color:#78716C;line-height:1.45}
.pa-b{padding:18px 24px 22px}
.pa-ls{display:grid}
.pa-l{display:flex;justify-content:space-between;gap:12px;align-items:flex-start;padding:11px 0;border-top:1px solid #F3F1EC}.pa-l:first-child{border-top:0;padding-top:2px}
.pa-l b{display:block;font-size:14.5px;color:#292524}.pa-l small{display:block;font-size:12.5px;color:#A8A29E;margin-top:1px}
.pa-v{white-space:nowrap;font-weight:700;font-size:14.5px;color:#292524}.pa-v small{display:inline!important;margin:0!important;font-weight:500;font-size:12px;color:#A8A29E}.pa-v s{color:#A8A29E;font-weight:500;margin-right:4px}
.pa-inc{display:inline-block;font-size:12px;font-weight:700;color:#15803D;background:#ECFDF3;border-radius:999px;padding:3px 9px}
.pa-tot{margin:12px 0 0;padding:14px 16px;border-radius:16px;background:#FAF8F4;box-shadow:inset 0 0 0 1px #F0ECE3}
.pa-tl{display:flex;justify-content:space-between;font-size:13.5px;color:#78716C;padding:2px 0}
.pa-h{margin:0 0 6px;font-size:11.5px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#A8A29E}
.pa-d{align-items:flex-start;gap:12px;padding:5px 0}.pa-d b{display:block;font-size:13.5px;font-weight:700;color:#44403C}.pa-d small{display:block;font-size:12px;color:#A8A29E;margin-top:1px;line-height:1.4}.pa-d>span:last-child{white-space:nowrap;font-weight:700;color:#44403C}
.pa-sep{margin-top:6px;padding-top:8px;border-top:1px dashed #E7E1D6}
.pa-sk{height:118px;border-radius:12px;background:linear-gradient(90deg,#F3EFE7 25%,#FBF9F5 50%,#F3EFE7 75%);background-size:200% 100%;animation:pask 1.2s linear infinite}@keyframes pask{to{background-position:-200% 0}}
.pa-tt{display:flex;justify-content:space-between;align-items:baseline;margin-top:8px;padding-top:10px;border-top:1px solid #ECE7DD}
.pa-tt span{font-weight:700;color:#292524}.pa-tt strong{font-size:28px;font-weight:800;letter-spacing:-.02em;color:#292524}
.pa-tot>small{display:block;margin-top:6px;font-size:12.5px;color:#A8A29E;line-height:1.45}
.pa-free{display:flex;justify-content:space-between;align-items:center;gap:12px;background:#ECFDF3;box-shadow:inset 0 0 0 1px #BBF7D0}
.pa-free b{display:block;color:#15803D}.pa-free small{display:block;font-size:12.5px;color:#57534E;margin-top:2px}.pa-free strong{font-size:26px;font-weight:800;color:#15803D}
.pa-steps{list-style:none;margin:16px 0 0;padding:16px 6px 14px;display:grid;grid-template-columns:repeat(3,1fr);border-radius:18px;background:linear-gradient(180deg,#FFFBF0,#fff);box-shadow:inset 0 0 0 1px #F5EAD0}
.pa-steps li{position:relative;display:flex;flex-direction:column;align-items:center;text-align:center;padding:0 4px}
.pa-steps li+li::before{content:"";position:absolute;top:19px;right:calc(50% + 26px);width:calc(100% - 52px);height:2px;border-radius:2px;background:repeating-linear-gradient(90deg,#F5C451 0 6px,transparent 6px 11px)}
.pa-steps i{width:40px;height:40px;border-radius:14px;display:grid;place-items:center;font-style:normal;color:#A86E00;background:#fff;box-shadow:inset 0 0 0 1.5px #F7DD9A,0 6px 14px -8px rgba(168,110,0,.35)}
.pa-steps i svg{width:19px;height:19px;stroke-width:2}
.pa-steps li:first-child i{background:#FFF6DF}
.pa-steps b{display:block;margin-top:9px;font-size:13px;font-weight:800;color:#292524;white-space:nowrap}
.pa-steps small{display:block;margin-top:2px;font-size:11.5px;color:#A8A29E;line-height:1.3}
.pa-err{margin:12px 0 0;font-size:13px;color:#B91C1C}
.pa-n{margin:12px 0 0;font-size:13.5px;color:#57534E}
.pa-go{margin-top:18px;width:100%;display:flex!important;align-items:center;justify-content:center;gap:8px;border:0!important;border-radius:14px!important;padding:15px!important;font:inherit;font-size:16px!important;font-weight:800;color:#fff!important;background:linear-gradient(180deg,#FEBE2E,#FEAC01)!important;box-shadow:0 12px 24px -10px rgba(254,172,1,.8)!important;cursor:pointer;transition:transform .12s}
.pa-go:hover{transform:translateY(-1px)}.pa-go:disabled{opacity:.7;cursor:wait;transform:none}.pa-go svg{width:17px;height:17px}
.pa-f{display:flex;align-items:center;justify-content:center;gap:6px;margin:10px 0 0;font-size:12px;color:#A8A29E}.pa-f svg{width:13px;height:13px}
@media(max-width:560px){.pa-ov{place-items:end center;padding:0}.pa{border-radius:24px 24px 0 0;max-height:calc(100vh - 64px);max-height:calc(100dvh - 64px)}.pa-hero{padding:22px 18px 18px;gap:14px}.pa-ph{width:52px;height:88px}.pa-hero h3{font-size:20px}.pa-b{padding:16px 18px 20px}.pa-steps{padding:14px 2px 12px}}
`;
