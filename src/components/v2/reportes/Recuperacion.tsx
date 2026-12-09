"use client";
// Reportes v2 › Recuperación (dueño, dic 2026: «informes detallados de recuperación, lo que está pasando»).
// Lee /api/panel/recuperacion-v2 (la misma de Clientes › Recuperación) y lo corta por el período elegido:
//   · Contactados = primer correo (encuesta o cupón) dentro del período; el embudo sigue a esos clientes.
//   · Volvieron / venta recuperada = el pedido con que volvieron cayó dentro del período.
// Tabla de recuperados ordenable (?orden=…&dir=…), por defecto lo más nuevo arriba.
import Link from "next/link";
import { Stats, fmt } from "@/components/v2/ui";
import { Barras, BarrasH, Caja, SinDatos, addD, diaCorto, diasEntre, num, ordenTabla, useJson } from "./comun";
import { Embudo } from "./Pestanas";
import { Cargando, qSuc, type Ctx } from "./Reportes";

type Fila = {
  id: string; nombre: string; email: string; estado: "recuperada" | "en-espera" | "no-volvio" | "proximo";
  sinVenir: number | null; contacto?: string | null;
  encuesta: { paso: "enviada" | "abierta" | "respondida" | "cola"; fecha: string | null; motivo: string | null } | null;
  cupon: { codigo: string | null; paso: "enviado" | "abierto" | "usado" | "cola"; fecha: string | null; enviado?: string | null } | null;
  volvio: { fecha: string; canal: string; detalle: string; monto: number; descuento: number; despues: { n: number; monto: number } } | null;
};
type Datos = { config: { activa: boolean; cupon: number }; filas: Fila[]; totalProximos: number };

const ymdCL = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
const pc = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);

export function RecuperacionTab({ c }: { c: Ctx }) {
  const { data, error } = useJson<Datos>(`/api/panel/recuperacion-v2?${qSuc(c)}`);
  if (!data) return <Cargando error={error} />;
  const { from, to } = c.r;
  const en = (iso?: string | null) => { if (!iso) return false; const d = ymdCL(iso); return d >= from && d <= to; };
  const hechas = data.filas.filter((f) => f.estado !== "proximo");
  const contactados = hechas.filter((f) => en(f.contacto));
  const volvieron = hechas.filter((f) => f.volvio && en(f.volvio.fecha));
  const venta = volvieron.reduce((s, f) => s + f.volvio!.monto, 0);
  const descuento = volvieron.reduce((s, f) => s + (f.volvio!.descuento || 0), 0);
  const conCupon = volvieron.filter((f) => f.cupon?.paso === "usado").length;
  const siguieron = volvieron.filter((f) => f.volvio!.despues.n > 0);
  const despuesMonto = siguieron.reduce((s, f) => s + f.volvio!.despues.monto, 0);

  // Embudo de los contactados en el período.
  const abrieron = contactados.filter((f) => f.encuesta && (f.encuesta.paso === "abierta" || f.encuesta.paso === "respondida")).length;
  const respondieron = contactados.filter((f) => f.encuesta?.paso === "respondida").length;
  const cupones = contactados.filter((f) => f.cupon && f.cupon.paso !== "cola").length;
  const volvContactados = contactados.filter((f) => f.estado === "recuperada").length;

  // Recuperados por día (o por semana si el período es largo).
  const dias = diasEntre(from, to) + 1;
  const semanal = dias > 45;
  const barras: { k: string; label: string; v: number; tip: React.ReactNode }[] = [];
  const cada = semanal || dias <= 16 ? 1 : dias <= 31 ? 5 : 7;
  for (let d = from, i = 0; d <= to; d = addD(d, semanal ? 7 : 1), i++) {
    const hasta = semanal ? (addD(d, 6) < to ? addD(d, 6) : to) : d;
    const fs = volvieron.filter((f) => { const y = ymdCL(f.volvio!.fecha); return y >= d && y <= hasta; });
    const m = fs.reduce((s, f) => s + f.volvio!.monto, 0);
    barras.push({ k: d, label: i % cada === 0 ? diaCorto(d) : "", v: fs.length, tip: <><b>{semanal ? `Semana del ${diaCorto(d)}` : diaCorto(d)}</b><br />{fs.length} {fs.length === 1 ? "cliente volvió" : "clientes volvieron"}{m ? <> · {fmt(m)}</> : null}</> });
  }

  const motivos = new Map<string, number>();
  for (const f of hechas) if (f.encuesta?.paso === "respondida" && f.encuesta.motivo && en(f.encuesta.fecha)) motivos.set(f.encuesta.motivo, (motivos.get(f.encuesta.motivo) || 0) + 1);
  const canales = new Map<string, number>();
  for (const f of volvieron) canales.set(f.volvio!.canal, (canales.get(f.volvio!.canal) || 0) + 1);

  const o = ordenTabla(c, volvieron, {
    cliente: { v: (x) => x.nombre, txt: true }, volvio: { v: (x) => new Date(x.volvio!.fecha).getTime() }, cupon: { v: (x) => (x.cupon?.paso === "usado" ? x.cupon.codigo : null), txt: true },
    canal: { v: (x) => x.volvio!.canal, txt: true }, monto: { v: (x) => x.volvio!.monto }, sin: { v: (x) => x.sinVenir }, despues: { v: (x) => x.volvio!.despues.n },
  }, "volvio");

  if (!hechas.length) return (
    <SinDatos t={data.config.activa ? "Todavía no le escribimos a nadie" : "La recuperación automática está apagada"}
      txt={data.config.activa ? "Cada mañana revisamos quién dejó de venir. Cuando salgan los primeros correos, aquí ves cuántos vuelven y cuánto venden." : "Actívala y les escribimos solos a los clientes que dejaron de venir: una encuesta y después un cupón."}
      accion={<Link className="q-rp-ver" href="/panel/ecommerce/recuperacion">Ir a Recuperación →</Link>} />
  );

  return (<>
    <p className="q-rp-nota" style={{ marginTop: 0 }}>Clientes que dejaron de venir y a los que les escribimos solos (encuesta y cupón de {data.config.cupon}%). <b>Contactados</b> cuenta a quienes recibieron su primer correo en el período; <b>volvieron</b>, a quienes hicieron su pedido de vuelta en el período.</p>
    <div className="q-rp-k4"><Stats items={[
      { label: "Contactados", value: num(contactados.length), sub: "recibieron el primer correo" },
      { label: "Volvieron", value: num(volvieron.length), tone: volvieron.length ? "up" : undefined, sub: conCupon ? `${num(conCupon)} con el cupón` : "en este período" },
      { label: "Tasa de recuperación", value: contactados.length ? `${pc(volvContactados, contactados.length)}%` : "—", sub: contactados.length ? `${num(volvContactados)} de ${num(contactados.length)} contactados` : "sin contactados en el período" },
      { label: "Venta recuperada", value: fmt(venta), sub: descuento ? `${fmt(descuento)} en descuentos` : "en su pedido de vuelta" },
    ]} /></div>

    <div className="q-rp-g2">
      <Caja t={semanal ? "Clientes que volvieron, por semana" : "Clientes que volvieron, por día"}>
        {volvieron.length ? <Barras data={barras} aria={`Clientes recuperados: ${volvieron.length} en el período`} alto={180} />
          : <SinDatos t="Nadie volvió en este período" txt="Prueba con un período más largo: el cupón no vence y muchos vuelven semanas después." />}
      </Caja>
      <Caja t="Del correo al pedido">
        {contactados.length ? <Embudo pasos={[
          { l: "Contactados", n: contactados.length }, { l: "Recibieron el cupón", n: cupones }, { l: "Volvieron", n: volvContactados },
        ]} nota={`De los contactados en el período: ${num(abrieron)} abrieron la encuesta y ${num(respondieron)} la respondieron. Algunos vuelven sin abrir el correo; igual cuentan como recuperados.`} />
          : <SinDatos t="Sin correos en este período" txt="Los correos salen cada mañana a los clientes que dejaron de venir." />}
      </Caja>
    </div>

    <div className="q-rp-g2">
      <Caja t="¿Por qué se fueron?">
        <BarrasH fmtV={num} rows={[...motivos].sort((a, b) => b[1] - a[1]).map(([m, n]) => ({ k: m, label: m, v: n }))} vacio="Nadie respondió la encuesta en este período" />
      </Caja>
      <Caja t="Por dónde volvieron">
        <BarrasH fmtV={num} rows={[...canales].sort((a, b) => b[1] - a[1]).map(([m, n]) => ({ k: m, label: m, v: n }))} vacio="Nadie volvió en este período" />
        {volvieron.length > 0 && <p className="q-rp-sub" style={{ margin: "10px 18px 0", padding: "12px 0 0", borderTop: "1px solid var(--pline, #F3F1EC)" }}>
          <b>{num(siguieron.length)} de {num(volvieron.length)}</b> siguieron comprando después{despuesMonto ? <>: {fmt(despuesMonto)} más</> : null}.
        </p>}
      </Caja>
    </div>

    <Caja t="Clientes recuperados" className="q-rp-tw" extra={<Link className="q-rp-ver" href="/panel/ecommerce/recuperacion?ver=recuperados">Ver en Clientes →</Link>}>
      {!volvieron.length ? <SinDatos t="Nadie volvió en este período" txt="Cuando un cliente vuelve a comprar, aparece aquí con la fecha, el cupón que usó y cuánto gastó." /> : (
        <div className="q-rp-sc"><table className="q-rp-t">
          <thead><tr>{o.th("cliente", "Cliente", "fx")}{o.th("volvio", "Volvió")}{o.th("cupon", "Cupón")}{o.th("canal", "Por dónde")}{o.th("monto", "Monto")}{o.th("sin", "Estuvo sin venir")}{o.th("despues", "Pedidos después")}</tr></thead>
          <tbody>{o.filas.map((x) => {
            const v = x.volvio!;
            return (
              <tr key={x.id}>
                <td className="fx"><b>{x.nombre}</b></td>
                <td>{diaCorto(ymdCL(v.fecha))}</td>
                <td>{x.cupon?.paso === "usado" && x.cupon.codigo ? <code className="q-rp-cod">{x.cupon.codigo}</code> : <span className="q-rp-sub">Sin cupón</span>}</td>
                <td>{v.canal}</td>
                <td>{fmt(v.monto)}{v.descuento ? <small className="q-rp-sub" style={{ display: "block" }}>−{fmt(v.descuento)} dcto.</small> : null}</td>
                <td>{x.sinVenir != null ? `${x.sinVenir} días` : "—"}</td>
                <td>{v.despues.n ? `${v.despues.n} · ${fmt(v.despues.monto)}` : "—"}</td>
              </tr>
            );
          })}</tbody>
        </table></div>
      )}
    </Caja>
    <style>{`.q-rp-cod{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;font-weight:600;background:#FFF4D6;color:#7A5200;border-radius:4px;padding:2px 6px}`}</style>
  </>);
}
