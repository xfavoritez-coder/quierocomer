"use client";
// Tienda online › Recuperación · Resultados (dic 2026). Fusiona lo que antes era la pestaña «Recuperación» de
// Reportes: KPIs, clientes que volvieron por día, embudo del correo al pedido, motivos y por dónde volvieron,
// todo cortado por el período elegido (?periodo=7d|30d|mes|mes-pasado; sin nada = desde siempre).
// Mismos datos que la lista (/api/panel/recuperacion-v2), así los números nunca chocan.
//   · Contactados = primer correo (encuesta o cupón) dentro del período.
//   · Volvieron / venta recuperada = el pedido con que volvieron cayó dentro del período.
import { fmt } from "@/components/v2/ui";
import { Barras, BarrasH, addD, diaCorto, diasEntre, hoyCL, num } from "@/components/v2/reportes/comun";
import { Embudo, RpOtrosStyles } from "@/components/v2/reportes/Pestanas";
import { RpStyles } from "@/components/v2/reportes/Reportes";
import { Kpis, Seg } from "./crm";

export type FilaRes = {
  estado: "recuperada" | "en-espera" | "no-volvio" | "proximo";
  contacto?: string | null;
  encuesta: { paso: "enviada" | "abierta" | "respondida" | "cola"; fecha: string | null; motivo: string | null } | null;
  cupon: { paso: "enviado" | "abierto" | "usado" | "cola"; fecha: string | null } | null;
  volvio: { fecha: string; canal: string; monto: number; descuento: number; despues: { n: number; monto: number } } | null;
};

export const PERIODOS_REC: [string, string][] = [["todo", "Siempre"], ["7d", "7 días"], ["30d", "30 días"], ["mes", "Este mes"], ["mes-pasado", "Mes pasado"]];

const ymdCL = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
const pc = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);

function rangoDe(periodo: string, filas: FilaRes[]): { from: string; to: string } {
  const hoy = hoyCL();
  if (periodo === "7d") return { from: addD(hoy, -6), to: hoy };
  if (periodo === "30d") return { from: addD(hoy, -29), to: hoy };
  if (periodo === "mes") return { from: hoy.slice(0, 8) + "01", to: hoy };
  if (periodo === "mes-pasado") { const fin = addD(hoy.slice(0, 8) + "01", -1); return { from: fin.slice(0, 8) + "01", to: fin }; }
  // Desde siempre: desde el primer correo (o la primera vuelta) registrado.
  let min = hoy;
  for (const f of filas) for (const d of [f.contacto, f.volvio?.fecha]) if (d) { const y = ymdCL(d); if (y < min) min = y; }
  return { from: min, to: hoy };
}

export function RecuperacionResultados({ filas, periodo, onPeriodo, cupon }: { filas: FilaRes[]; periodo: string; onPeriodo: (p: string) => void; cupon: number }) {
  const { from, to } = rangoDe(periodo, filas);
  const en = (iso?: string | null) => { if (!iso) return false; const d = ymdCL(iso); return d >= from && d <= to; };
  const hechas = filas.filter((f) => f.estado !== "proximo");
  const contactados = hechas.filter((f) => en(f.contacto));
  const volvieron = hechas.filter((f) => f.volvio && en(f.volvio.fecha));
  const venta = volvieron.reduce((s, f) => s + f.volvio!.monto, 0);
  const descuento = volvieron.reduce((s, f) => s + (f.volvio!.descuento || 0), 0);
  const conCupon = volvieron.filter((f) => f.cupon?.paso === "usado").length;
  const siguieron = volvieron.filter((f) => f.volvio!.despues.n > 0);
  const despuesMonto = siguieron.reduce((s, f) => s + f.volvio!.despues.monto, 0);
  const abrieron = contactados.filter((f) => f.encuesta && (f.encuesta.paso === "abierta" || f.encuesta.paso === "respondida")).length;
  const respondieron = contactados.filter((f) => f.encuesta?.paso === "respondida").length;
  const cupones = contactados.filter((f) => f.cupon && f.cupon.paso !== "cola").length;
  const volvContactados = contactados.filter((f) => f.estado === "recuperada").length;

  // Clientes que volvieron, por día (o por semana si el período es largo).
  const dias = diasEntre(from, to) + 1;
  const semanal = dias > 45;
  const cada = semanal || dias <= 16 ? 1 : dias <= 31 ? 5 : 7;
  const barras: { k: string; label: string; v: number; tip: React.ReactNode }[] = [];
  for (let d = from, i = 0; d <= to; d = addD(d, semanal ? 7 : 1), i++) {
    const hasta = semanal ? (addD(d, 6) < to ? addD(d, 6) : to) : d;
    const fs = volvieron.filter((f) => { const y = ymdCL(f.volvio!.fecha); return y >= d && y <= hasta; });
    const m = fs.reduce((s, f) => s + f.volvio!.monto, 0);
    barras.push({ k: d, label: i % cada === 0 ? diaCorto(d) : "", v: fs.length, tip: <><b>{semanal ? `Semana del ${diaCorto(d)}` : diaCorto(d)}</b><br />{fs.length} {fs.length === 1 ? "cliente volvió" : "clientes volvieron"}{m ? <> · {fmt(m)}</> : null}</> });
  }

  const motivos = new Map<string, number>();
  for (const f of hechas) if (f.encuesta?.paso === "respondida" && f.encuesta.motivo && en(f.encuesta.fecha)) motivos.set(f.encuesta.motivo, (motivos.get(f.encuesta.motivo) || 0) + 1);
  const mot = [...motivos].sort((a, b) => b[1] - a[1]);
  const totMot = mot.reduce((s, [, n]) => s + n, 0);
  const canales = new Map<string, number>();
  for (const f of volvieron) canales.set(f.volvio!.canal, (canales.get(f.volvio!.canal) || 0) + 1);

  return (
    <div className="crr">
      <RpStyles /><RpOtrosStyles />
      <style>{CSS}</style>
      <div className="crr-hd">
        <div><h2>Resultados</h2><small>{periodo === "todo" ? "Desde el primer correo" : `${diaCorto(from)} – ${diaCorto(to)}`}</small></div>
        <div className="crr-per"><Seg value={periodo} options={PERIODOS_REC} onChange={onPeriodo} /></div>
      </div>

      <Kpis items={[
        { c: "#3B6FB0", label: "Contactados", value: num(contactados.length), sub: "recibieron el primer correo" },
        { c: "#16a34a", label: "Volvieron", value: num(volvieron.length), sub: conCupon ? `${num(conCupon)} con el cupón de ${cupon}%` : "volvieron a comprar" },
        { c: "#FEAC01", label: "Tasa de recuperación", value: contactados.length ? `${pc(volvContactados, contactados.length)}%` : "—", sub: contactados.length ? `${num(volvContactados)} de ${num(contactados.length)} contactados` : "sin contactados" },
        { c: "#7c3aed", label: "Venta recuperada", value: fmt(venta), sub: descuento ? `${fmt(descuento)} en descuentos` : "en su pedido de vuelta" },
      ]} />

      <div className="crr-g2">
        <div className="cr-box">
          <h3>{semanal ? "Clientes que volvieron, por semana" : "Clientes que volvieron, por día"}</h3>
          {volvieron.length ? <Barras data={barras} aria={`Clientes recuperados: ${volvieron.length} en el período`} alto={170} />
            : <p className="crr-vacio">Nadie volvió en este período. El cupón no vence: muchos vuelven semanas después.</p>}
        </div>
        <div className="cr-box">
          <h3>Del correo al pedido</h3>
          {contactados.length ? <Embudo pasos={[{ l: "Contactados", n: contactados.length }, { l: "Recibieron el cupón", n: cupones }, { l: "Volvieron", n: volvContactados }]}
            nota={`${num(abrieron)} abrieron la encuesta y ${num(respondieron)} la respondieron. Algunos vuelven sin abrir el correo; igual cuentan.`} />
            : <p className="crr-vacio">Sin correos en este período. Salen cada mañana a los clientes que dejaron de venir.</p>}
        </div>
      </div>

      <div className="crr-g2">
        <div className="cr-box cr-why">
          <div className="cr-why-h">
            <div><h2>¿Por qué se van?</h2><small>{totMot.toLocaleString("es-CL")} {totMot === 1 ? "respuesta" : "respuestas"} a la encuesta</small></div>
            {mot[0] && <span className="cr-why-top">Principal: <b>{mot[0][0]}</b> · {pc(mot[0][1], totMot)}%</span>}
          </div>
          {mot.length ? mot.map(([m, n]) => (
            <div key={m} className="cr-mb" title={`${m}: ${n} ${n === 1 ? "respuesta" : "respuestas"}`}>
              <span>{m}</span><b>{n} <em>· {pc(n, totMot)}%</em></b><i><u style={{ width: `${(n / mot[0][1]) * 100}%` }} /></i>
            </div>
          )) : <p className="crr-vacio">Cuando respondan la encuesta, aquí ves los motivos.</p>}
        </div>
        <div className="cr-box">
          <h3>Por dónde volvieron</h3>
          <BarrasH fmtV={num} rows={[...canales].sort((a, b) => b[1] - a[1]).map(([m, n]) => ({ k: m, label: m, v: n }))} vacio="Nadie volvió en este período" />
          {volvieron.length > 0 && <p className="crr-sig"><b>{num(siguieron.length)} de {num(volvieron.length)}</b> siguieron comprando después{despuesMonto ? <>: {fmt(despuesMonto)} más</> : null}.</p>}
        </div>
      </div>
    </div>
  );
}

const CSS = `
.crr{margin:4px 0 18px}
.cr-lt{margin:18px 0 10px;font-size:19px;font-weight:800;letter-spacing:-.02em;color:var(--ink)}
.crr-hd{display:flex;align-items:flex-end;justify-content:space-between;gap:10px 16px;flex-wrap:wrap;margin:6px 0 2px}
.crr-hd h2{margin:0;font-size:19px;font-weight:800;letter-spacing:-.02em;color:var(--ink)}
.crr-hd small{display:block;font-size:12.5px;color:var(--ink3);margin-top:2px}
.crr-per{max-width:100%;overflow-x:auto;scrollbar-width:none}.crr-per::-webkit-scrollbar{display:none}
.crr-per .cr-seg button{white-space:nowrap;padding-left:12px;padding-right:12px}
.crr .cr-kc{grid-template-columns:repeat(4,minmax(0,1fr))}
.crr-g2{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:12px}
.crr-g2>.cr-box{min-width:0;margin:0}
.crr h3{margin:0 0 12px;font-size:15px;font-weight:700;color:var(--ink);letter-spacing:-.01em}
.crr .cr-why{padding:16px}
.crr-vacio{margin:6px 0 0;font-size:13px;color:var(--ink3);line-height:1.5}
.crr-sig{margin:12px 0 0;padding-top:12px;border-top:1px solid #F3F1EC;font-size:13px;color:var(--ink3)}
.crr-sig b{color:var(--ink)}
@media (max-width:760px){.crr-per{width:100%}.crr-per .cr-seg{grid-auto-columns:max-content;width:max-content}.crr .cr-kc{grid-template-columns:1fr 1fr}.crr-g2{grid-template-columns:1fr}}
`;
