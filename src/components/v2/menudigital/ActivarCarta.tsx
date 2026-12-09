"use client";
// Activar la Carta inteligente (dueño, dic 2026). En el diseño nuevo reemplaza al bloqueo morado «Activar Premium»
// en las funciones del menú digital que no trae la Carta gratis (Anuncios, Ofertas, Llamar al garzón…).
// Mismo diseño de las vitrinas (VITRINA_CSS). Prueba gratis de 7 días con el sistema de pruebas por módulo
// (/api/panel/pruebas · src/lib/pruebas.ts) y activación por Mi suscripción (?agregar=mod:carta-inteligente),
// el mismo cobro de siempre.
import { useState } from "react";
import { Check, QrCode } from "lucide-react";
import { V2Styles } from "@/components/v2/ui";
import { VITRINA_CSS } from "@/components/v2/modulos/Vitrina";
import { useSessionContext } from "@/lib/admin/SessionContext";
import { puedeActivar } from "@/components/v2/modulos/useModulos";
import { producto } from "@/lib/precios/catalogo";
import type { Feature } from "@/lib/plans";
import type { Local } from "@/components/v2/modulos/catalogo";

/** Funciones de la carta que trae la Carta inteligente (las demás siguen con el bloqueo de siempre). */
/** «export_pdf» no es una función de los planes antiguos: la Carta inteligente la trae (dueño, dic 2026). */
export type FuncionCarta = Feature | "export_pdf";
export const FUNCIONES_CARTA: Partial<Record<FuncionCarta, { t: string; d: string; fila: string }>> = {
  announcements: { t: "Anuncios en tu carta", d: "Lo primero que ven tus clientes al abrir la carta: novedades, eventos y horarios.", fila: "anuncios" },
  promotions: { t: "Ofertas en tu carta", d: "Crea ofertas por tiempo limitado que se ven destacadas en tu carta.", fila: "anuncios" },
  waiter: { t: "Llamar al garzón", d: "Tu cliente toca un botón en la carta y el garzón lo sabe al instante.", fila: "garzon" },
  multilang: { t: "Tu carta en varios idiomas", d: "Los turistas leen tu carta en inglés o portugués, traducida sola.", fila: "idiomas" },
  stats_basic: { t: "Estadísticas de tu carta", d: "Qué platos miran, cuáles ignoran y a qué hora llega más gente.", fila: "stats" },
  stats_advanced: { t: "Estadísticas de tu carta", d: "Cada visita y cada plato visto, por horario y dispositivo.", fila: "stats" },
  suggestions: { t: "Sugerencias en tu carta", d: "Sugiere acompañamientos y bebidas para subir el ticket de cada mesa.", fila: "anuncios" },
  export_pdf: { t: "Tu carta en PDF", d: "Descárgala lista para imprimir, con tus platos, precios y fotos, en el diseño que elijas.", fila: "pdf" },
  multi_menu: { t: "Multi-carta", d: "Un solo QR con varias cartas: almuerzo, noche, bar o cada concepto de tu local.", fila: "disenos" },
};

const FILAS: { k: string; t: string; gratis: string | boolean; intel: string | boolean }[] = [
  { k: "qr", t: "Carta QR digital", gratis: true, intel: true },
  { k: "edita", t: "Edita platos, fotos y precios", gratis: true, intel: true },
  { k: "disenos", t: "Diseños de carta", gratis: "1", intel: "Todos" },
  { k: "anuncios", t: "Destacados, ofertas y anuncios", gratis: false, intel: true },
  { k: "idiomas", t: "Multilenguaje (inglés y portugués)", gratis: false, intel: true },
  { k: "garzon", t: "Llamar al garzón", gratis: false, intel: true },
  { k: "stats", t: "Valoraciones y estadísticas", gratis: false, intel: true },
  { k: "pdf", t: "Carta en PDF para imprimir", gratis: false, intel: true },
];

export default function ActivarCarta({ feature }: { feature: FuncionCarta }) {
  const session = useSessionContext();
  const rid = session?.selectedRestaurantId || null;
  const local = session?.restaurants.find((r) => r.id === rid) as (Local & { menuSections?: string[] | null }) | undefined;
  const canAct = puedeActivar(session?.role, local?.menuSections);
  const f = FUNCIONES_CARTA[feature];
  const plan = producto("carta").planes.find((p) => p.id === "carta-inteligente");
  const precioTxt = plan ? `$${plan.p.toLocaleString("es-CL")}/mes + IVA` : null;
  const prueba = local?.pruebas?.["carta-inteligente"];
  const ofrecePrueba = !!local && canAct && !prueba;
  const [probando, setProbando] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const probar = async () => {
    if (!local || probando) return;
    setProbando(true); setErr(null);
    const r = await fetch("/api/panel/pruebas", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: local.id, modulo: "carta-inteligente" }) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    if (!r?.ok) { setProbando(false); setErr(j.error || "No se pudo empezar la prueba. Intenta de nuevo."); return; }
    // Recarga completa: el panel vuelve a leer el plan con la carta encendida.
    window.location.reload();
  };
  const activar = "/panel/suscripcion?agregar=mod:carta-inteligente";

  const cta = !canAct
    ? <p className="vt-ask">Pídele al dueño del local que la active desde Mi suscripción.</p>
    : ofrecePrueba
      ? <><button type="button" className="q-btn q-pri vt-xl" disabled={probando} onClick={probar}>{probando ? "Activando prueba…" : "Probar 7 días gratis"}</button>
          <a className="q-btn q-ghost vt-xl" href={activar}>Activar Carta inteligente</a></>
      : <a className="q-btn q-pri vt-xl" href={activar}>Activar Carta inteligente</a>;

  return (
    <div className="q">
      <V2Styles />
      <style>{VITRINA_CSS + AC_CSS}</style>
      <div className="vt ac">
        <section className="vt-hero">
          <div className="vt-badge"><QrCode />Carta inteligente</div>
          <h1 className="vt-h">{f?.t || "Carta inteligente"}</h1>
          <p className="vt-sub">{f?.d ? `${f.d} ` : ""}Viene con la Carta inteligente: tu misma carta y tu mismo QR, hechos para vender más.</p>
          <div className="vt-cta">{cta}</div>
          {err && <p className="vt-enplan" style={{ color: "#B91C1C" }}>{err}</p>}
          {prueba?.estado === "terminada" && <p className="vt-enplan">Tu prueba gratis terminó. Todo lo que configuraste quedó guardado: actívala y sigue donde quedaste.</p>}
          {canAct && <p className="vt-fine">{ofrecePrueba
            ? <><b>7 días gratis</b> · sin tarjeta · si la activas durante la prueba, <b>20% de descuento el primer mes</b></>
            : <>{precioTxt && <><b>{precioTxt}</b> · </>}<span className="vt-nw">se suma a tu plan · sin permanencia</span></>}</p>}
        </section>

        <h2 className="vt-st">Carta gratis o Carta inteligente</h2>
        <p className="vt-sd">Tus platos, tus fotos y tu QR siguen iguales. La Carta inteligente suma todo lo que vende más.</p>
        <div className="ac-cmp" role="table" aria-label="Qué trae cada carta">
          <div className="ac-row ac-hd" role="row">
            <span role="columnheader" />
            <span role="columnheader">Carta gratis<small>$0</small></span>
            <span role="columnheader" className="ac-in">Carta inteligente<small>{precioTxt || ""}</small></span>
          </div>
          {FILAS.map((x) => (
            <div key={x.k} role="row" className={`ac-row${f?.fila === x.k ? " ac-on" : ""}`}>
              <span role="cell">{x.t}</span>
              <span role="cell">{celda(x.gratis)}</span>
              <span role="cell" className="ac-in">{celda(x.intel)}</span>
            </div>
          ))}
        </div>

        {canAct && <section className="vt-end">
          <div className="vt-badge"><QrCode />Carta inteligente</div>
          <h2>Activa la Carta inteligente hoy.</h2>
          <p>La usas con tu carta de siempre y la quitas cuando quieras desde Mi suscripción.</p>
          <div className="vt-cta">{cta}</div>
        </section>}
      </div>
    </div>
  );
}

const celda = (v: string | boolean) => v === true ? <Check className="ac-ok" aria-label="Incluido" /> : v === false ? <span className="ac-no" aria-label="No incluido">—</span> : <b>{v}</b>;

const AC_CSS = `
.ac-cmp{max-width:760px;margin:0 auto 48px;background:#fff;border:1px solid var(--line);border-radius:18px;overflow:hidden}
.ac-row{display:grid;grid-template-columns:1fr 130px 170px;align-items:center;border-top:1px solid #F3F1EC}
.ac-row:first-child{border-top:0}
.ac-row>span{padding:13px 16px;font-size:14px}
.ac-row>span:not(:first-child){text-align:center;display:flex;flex-direction:column;align-items:center;justify-content:center}
.ac-hd>span{font-weight:700;font-size:13.5px;padding-top:16px;padding-bottom:14px}
.ac-hd small{display:block;font-weight:500;font-size:12px;color:var(--ink3);margin-top:2px;white-space:nowrap}
.ac-in{background:#FFFBF0}
.ac-hd .ac-in{color:#A86E00}
.ac-on{background:#FFF8E6}.ac-on>span:first-child{font-weight:600}
.ac-ok{width:18px;height:18px;color:#16A34A}
.ac-no{color:#C9C5BD;font-weight:600}
@media(max-width:640px){
 .ac-row{grid-template-columns:1fr 74px 96px}
 .ac-row>span{padding:11px 10px;font-size:13px}
 .ac-hd>span{font-size:12px}
 .ac-hd small{white-space:normal}
}
`;
