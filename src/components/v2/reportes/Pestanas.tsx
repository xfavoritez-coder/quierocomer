"use client";
// Reportes v2: pestañas Resumen, Clientes, Delivery, Mesas, Menú digital, Tienda online, Loyalty, Finanzas y Sugerencias.
// Regla del dueño: 3 o 4 números, un gráfico principal y como mucho una tabla o dos cuadros. Sin datos reales → estado vacío.
import Link from "next/link";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Stats, fmt } from "@/components/v2/ui";
import { useAdminSession } from "@/lib/admin/useAdminSession";
import { Barras, BarrasH, Caja, Delta, SinDatos, diaSem, hoyCL, plata, num, pct, rango, rangoComparar, useJson, ordenTabla, type LoyRep, type MesaFila, type Reporte, type TiendaRep } from "./comun";
import { Cargando, PorSucursal, qSuc, totales, useMenuRep, useReporte, type Ctx } from "./Reportes";

const pc = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);
const VerLink = ({ onClick, children = "Ver →" }: { onClick: () => void; children?: React.ReactNode }) => <button className="q-rp-ver" onClick={onClick}>{children}</button>;
const minTxt = (n: number | null) => (n == null ? "—" : `${n} min`);

// ── Resumen ─────────────────────────────────────────────────────────────
export function ResumenTab({ c }: { c: Ctx }) {
  const { data, error } = useReporte(c, true);
  const menu = useMenuRep(c);
  const tienda = useJson<TiendaRep>(c.mods.tienda ? `/api/panel/reportes-v2/modulos?${qSuc(c)}&que=tienda&from=${c.r.from}&to=${c.r.to}` : null);
  const loy = useJson<LoyRep>(c.mods.loyalty && !c.ids ? `/api/panel/reportes-v2/modulos?restaurantId=${c.rid}&que=loyalty&from=${c.r.from}&to=${c.r.to}` : null);
  if (!data) return <Cargando error={error} />;
  const a = data.actual, b = data.comparar, tb = totales(b), ca = data.compararAhora || null;
  const base = ca ? { ventas: ca.ventas, pedidos: ca.pedidos } : tb ? { ventas: tb.ventas, pedidos: tb.pedidos } : null;
  const faltan = a.dias.filter((d) => d.ymd > c.hoy).length;
  const top = [...a.platos].sort((x, y) => y.qty - x.qty)[0];
  const cl = data.clientes;
  const m = menu.data, t = tienda.data, l = loy.data;
  const tarjetas: { k: string; t: string; v: string; s: string; tone?: "up" | "dn"; show: boolean }[] = [
    { k: "platos", t: "Productos", v: top?.name || "Sin ventas", s: top ? `el más vendido · ${num(Math.round(top.qty))}` : "en este período", show: true },
    { k: "clientes", t: "Clientes", v: cl ? `${num(cl.nuevos)} nuevos` : "…", s: cl && cl.compradores ? `${pc(cl.vuelven, cl.compradores)}% vuelve` : "sin compradores identificados", show: true },
    { k: "delivery", t: "Delivery", v: minTxt(a.delivery.prom), s: a.delivery.prom == null ? "sin entregas registradas" : b?.delivery.prom != null ? `promedio · ${Math.abs(a.delivery.prom - b.delivery.prom)} min más ${a.delivery.prom > b.delivery.prom ? "lento" : "rápido"}` : "promedio", tone: a.delivery.prom != null && b?.delivery.prom != null && a.delivery.prom > b.delivery.prom ? "dn" : undefined, show: c.mods.delivery },
    { k: "mesas", t: "Mesas", v: `${num(a.mesa.mesas)} mesas`, s: a.mesa.porPersona ? `${fmt(a.mesa.porPersona)} por persona` : "sin comensales registrados", show: c.mods.pos },
    { k: "menu", t: "Menú digital", v: m ? `${num(m.visitas)} escaneos` : "…", s: m && m.visitas ? `${pc(m.miraron, m.visitas)}% abre un plato` : "sin visitas", show: true },
    { k: "tienda", t: "Tienda online", v: t ? `${t.embudo[0].n ? Math.round((t.embudo[4].n / t.embudo[0].n) * 1000) / 10 : 0}% compra`.replace(".", ",") : "…", s: "de cada 100 visitas", show: c.mods.tienda },
    { k: "loyalty", t: "Loyalty", v: l ? `${num(l.miembros || 0)} miembros` : "…", s: l?.miembro && l.noMiembro && l.noMiembro.gasto ? `gastan ${Math.abs(pct(l.miembro.gasto, l.noMiembro.gasto) || 0)}% ${l.miembro.gasto >= l.noMiembro.gasto ? "más" : "menos"}` : "sin compras de miembros", tone: l?.miembro && l.noMiembro && l.miembro.gasto > l.noMiembro.gasto ? "up" : undefined, show: c.mods.loyalty },
    { k: "finanzas", t: "Finanzas", v: "Sin costos", s: "falta cargar recetas y gastos", show: !c.ids },
  ];
  return (<>
    <div className="q-box q-rp-hero">
      <div>
        {/* Si el período incluye hoy, el día no ha terminado: «Ventas hoy · hasta ahora», no «Vendiste». */}
        <small>{c.r.to >= c.hoy ? `Ventas ${c.r.nombre.toLowerCase()} · hasta ahora` : `Vendiste ${c.r.nombre.toLowerCase()}`}{c.canalTxt}</small>
        <b>{fmt(a.ventas)}</b>
        {/* Lo justo: % contra el período pasado (a esta hora si va en curso) con su monto, y los pedidos de ambos. */}
        <div className="q-rp-hs">
          <span className="q-rp-cmp"><Delta a={a.ventas} b={base?.ventas} />{base && c.cmpNombre ? <>{base.ventas > 0 ? " · " : ""}{fmt(base.ventas)} {c.cmpNombre.toLowerCase()}{ca ? " a esta hora" : ""}</> : null}</span>
        </div>
        <div className="q-rp-hs">
          <span>{num(a.pedidos)} pedidos{base ? ` vs ${num(base.pedidos)}` : ""}</span>
          {faltan > 0 && <span>Faltan {faltan} {faltan === 1 ? "día" : "días"}</span>}
        </div>
      </div>
      <VerLink onClick={() => c.ir("ventas")}>Ver ventas →</VerLink>
    </div>
    {/* Con varias sucursales, cada una justo debajo de las ventas. */}
    <PorSucursal c={c} data={data} />
    <div className="q-rp-cards">
      {tarjetas.filter((x) => x.show).map((x) => (
        <button key={x.k} className="q-rp-card" onClick={() => c.ir(x.k)}>
          <small>{x.t}</small><b>{x.v}</b><span className={x.tone ? `q-rp-dl ${x.tone}` : ""}>{x.s}</span><em>Ver →</em>
        </button>
      ))}
    </div>
  </>);
}

// ── Clientes ────────────────────────────────────────────────────────────
type CliV2 = { clientes: { estado: "activo" | "nuevo" | "riesgo" | "perdido" }[] };
// Clientes (dic 2026): con ventas, los compradores y debajo los visitantes de la carta; sin ventas (solo carta
// digital, caso Alleria) solo los visitantes, para que no salga todo en cero.
export function ClientesTab({ c }: { c: Ctx }) {
  if (c.vende === false) return <VisitantesCarta c={c} />;
  return <><ClientesVentas c={c} /><h2 className="q-rp-h2">Visitantes de tu menú digital</h2><VisitantesCarta c={c} /></>;
}

type VisRep = {
  gran: "day" | "week" | "month"; recortado: boolean; personas: number; nuevas: number; volvieron: number; repitieron: number; visitas: number; registrados: number; duracionMs: number | null;
  porDia: { date: string; label: string; nuevos: number; vuelven: number }[]; origen: { k: string; label: string; n: number }[];
  idiomaCelular: { label: string; n: number }[]; idiomaCarta: { label: string; n: number }[];
  horas: { h: number; nuevos: number; vuelven: number }[]; platosNuevos: { name: string; n: number }[]; platosVuelven: { name: string; n: number }[];
};
const minutos = (ms: number) => { const m = ms / 60000; return m < 1 ? `${Math.round(ms / 1000)} s` : `${m < 10 ? m.toFixed(1).replace(".", ",") : Math.round(m)} min`; };

/** Visitantes del menú digital: quiénes abren la carta, si son nuevos o vuelven, por dónde llegan, su idioma y qué miran. */
function VisitantesCarta({ c }: { c: Ctx }) {
  const { data: d, error } = useJson<VisRep>(`/api/panel/reportes-v2/modulos?${qSuc(c)}&que=visitantes&from=${c.r.from}&to=${c.r.to}`);
  if (!d) return <Cargando error={error} />;
  if (!d.personas) return <Caja t="Visitantes de tu menú digital"><SinDatos t="Nadie abrió tu menú digital en este período" txt="Cuando escaneen tu QR o abran el link de tu carta, aquí ves quiénes son nuevos, quiénes vuelven y qué miran." /></Caja>;
  const bs = d.porDia, max = Math.max(1, ...bs.map((b) => b.nuevos + b.vuelven));
  const cada = bs.length <= 12 ? 1 : bs.length <= 31 ? 5 : 4;
  const conHoras = d.horas.filter((h) => h.nuevos + h.vuelven > 0).map((h) => h.h);
  const ini = conHoras.length ? Math.min(...conHoras) : 0, fin = conHoras.length ? Math.max(...conHoras) : 23;
  const totO = d.origen.reduce((s, o) => s + o.n, 0);
  const totCel = d.idiomaCelular.reduce((s, x) => s + x.n, 0), totCar = d.idiomaCarta.reduce((s, x) => s + x.n, 0);
  return (<>
    <p className="q-rp-nota" style={{ marginTop: 0 }}>Personas que abrieron tu <b>menú digital</b> en el período (cada celular cuenta una vez). <b>Nueva</b> = abrió tu carta por primera vez en este período; <b>volvió</b> = ya la había abierto antes.</p>
    <div className="q-rp-k4"><Stats items={[
      { label: "Vieron tu carta", value: num(d.personas), sub: `personas · ${num(d.visitas)} visitas` },
      { label: "Nuevas", value: num(d.nuevas), sub: `${pc(d.nuevas, d.personas)}% · primera vez en tu carta` },
      { label: "Volvieron", value: `${pc(d.volvieron, d.personas)}%`, sub: `${num(d.volvieron)} personas que ya habían venido` },
      { label: "Se quedan", value: d.duracionMs ? minutos(d.duracionMs) : "—", sub: d.repitieron ? `${num(d.repitieron)} la abrieron más de una vez` : "tiempo típico mirando la carta" },
    ]} /></div>
    <Caja t="Primera vez vs los que ya habían venido">
      <p className="q-rp-sub">{c.r.fechas}{d.gran === "week" ? " · por semana" : d.gran === "month" ? " · por mes" : " · por día"}</p>
      {/* Por día cada persona cuenta en el día que vino (si vino dos días, en los dos): por eso no se suman totales aquí. */}
      <div className="q-rp-nrl">
        <span><i className="n" />Primera vez</span>
        <span><i className="r" />Ya habían venido</span>
        <small>Personas por {d.gran === "week" ? "semana" : d.gran === "month" ? "mes" : "día"}</small>
      </div>
      <div className="q-rp-nr" role="img" aria-label="Personas por día: primera vez y las que ya habían venido">
        {bs.map((b, i) => {
          const t = b.nuevos + b.vuelven;
          return (
            <div key={b.date} className="q-rp-nrc" tabIndex={t ? 0 : undefined}>
              {t > 0 && <div className="q-rp-tip"><b>{b.label}</b><br />{b.nuevos} primera vez · {b.vuelven} ya habían venido</div>}
              <div className="q-rp-nrs" style={{ height: `${(t / max) * 100}%` }}>
                {b.nuevos > 0 && <i className="n" style={{ flexGrow: b.nuevos }} />}
                {b.vuelven > 0 && <i className="r" style={{ flexGrow: b.vuelven }} />}
              </div>
              <em>{i % cada === 0 ? b.label : ""}</em>
            </div>
          );
        })}
      </div>
    </Caja>
    <div className="q-rp-g2">
      <Caja t="Por dónde entran"><BarrasH fmtV={num} rows={d.origen.map((o) => ({ k: o.k, label: o.label, v: o.n, sub: `${pc(o.n, totO)}%` }))} /></Caja>
      <Caja t="A qué hora llegan">
        <Barras aria="Visitas por hora" alto={170} data={Array.from({ length: fin - ini + 1 }, (_, i) => {
          const h = d.horas[ini + i];
          return { k: String(h.h), label: fin - ini + 1 > 12 && h.h % 3 !== 0 ? "" : `${h.h}h`, v: h.nuevos + h.vuelven, tip: <><b>{h.h}:00 · {num(h.nuevos + h.vuelven)} visitas</b><span>{num(h.nuevos)} primera vez · {num(h.vuelven)} ya habían venido</span></> };
        })} />
      </Caja>
    </div>
    <div className="q-rp-g2">
      <Caja t="Idioma de su celular"><BarrasH fmtV={num} rows={d.idiomaCelular.slice(0, 6).map((x) => ({ k: x.label, label: x.label, v: x.n, sub: `${pc(x.n, totCel)}%` }))} /></Caja>
      <Caja t="Idioma que eligen en la carta"><BarrasH fmtV={num} rows={d.idiomaCarta.slice(0, 6).map((x) => ({ k: x.label, label: x.label, v: x.n, sub: `${pc(x.n, totCar)}%` }))} /></Caja>
    </div>
    <div className="q-rp-g2">
      <Caja t="Qué miran los que vienen por primera vez"><BarrasH fmtV={num} rows={d.platosNuevos.map((x) => ({ k: x.name, label: x.name, v: x.n, sub: "personas" }))} vacio="Ninguna persona nueva abrió un plato" /></Caja>
      <Caja t="Qué miran los que ya habían venido"><BarrasH fmtV={num} rows={d.platosVuelven.map((x) => ({ k: x.name, label: x.name, v: x.n, sub: "personas" }))} vacio="Nadie que volvió abrió un plato" /></Caja>
    </div>
    {d.recortado && <p className="q-rp-nota">Período muy largo: se usaron las primeras 30.000 visitas. Elige un rango más corto para el detalle exacto.</p>}
  </>);
}

function ClientesVentas({ c }: { c: Ctx }) {
  const { data, error } = useReporte(c, true);
  const router = useRouter();
  // Estado de cada cliente (activo, en riesgo…) y nuevos vs recurrentes: por sucursal; con varias no se muestran.
  const est = useJson<CliV2>(c.ids ? null : `/api/panel/clientes-v2?restaurantId=${c.rid}`);
  if (!data || !data.clientes) return <Cargando error={error} />;
  const cl = data.clientes;
  const cuenta = (e: string) => (est.data ? est.data.clientes.filter((x) => x.estado === e).length : null);
  const o = ordenTabla(c, cl.top, {
    cliente: { v: (x) => x.nombre, txt: true }, pedidos: { v: (x) => x.pedidos }, gastado: { v: (x) => x.gastado },
    ultima: { v: (x) => x.ultima }, canal: { v: (x) => x.canal, txt: true },
  }, "gastado");
  return (<>
    <div className="q-rp-k4"><Stats items={[
      { label: "Compraron", value: num(cl.compradores), sub: cl.sinIdentificar ? `+ ${num(cl.sinIdentificar)} ventas sin datos` : "clientes identificados" },
      { label: "Nuevos", value: num(cl.nuevos), sub: cl.compradores ? `${pc(cl.nuevos, cl.compradores)}% del total` : "—" },
      { label: "Vuelven", value: cl.compradores ? `${pc(cl.vuelven, cl.compradores)}%` : "—", sub: "ya habían comprado o repitieron" },
      c.ids ? { label: "Sin identificar", value: num(cl.sinIdentificar), sub: "ventas sin correo ni teléfono" }
        : { label: "En riesgo", value: cuenta("riesgo") == null ? "…" : num(cuenta("riesgo") as number), tone: cuenta("riesgo") ? "warn" : undefined, sub: "no vuelven hace rato" },
    ]} /></div>
    {!c.ids && <NuevosRecurrentes c={c} />}
    <div className={c.ids ? undefined : "q-rp-g2"}>
      <Caja t="Por dónde compraron los nuevos"><BarrasH fmtV={(n) => num(n)} rows={cl.nuevosPorCanal.map((x) => ({ k: x.key, label: x.label, v: x.n }))} vacio="No hubo clientes nuevos identificados" /></Caja>
      {!c.ids && <Caja t="Cómo están tus clientes" extra={<Link className="q-rp-ver" href="/panel/clientes">Ver la lista →</Link>}>
        <div className="q-rp-kv">
          {([["activo", "Activos", "Vuelven a su ritmo de siempre"], ["riesgo", "En riesgo", "Se están demorando más de lo normal"], ["perdido", "Perdidos", "No vuelven hace más de 3 meses"]] as const).map(([k, l, d]) => (
            <Link key={k} href={`/panel/clientes?estado=${k}`}><span><b>{l}</b><small>{d}</small></span><strong className={k === "riesgo" ? "q-warn" : k === "perdido" ? "q-dn" : ""}>{cuenta(k) == null ? "…" : num(cuenta(k) as number)}</strong></Link>
          ))}
        </div>
      </Caja>}
    </div>
    <Caja t="Los que más compran" className="q-rp-tw" extra={<span className="q-rp-sw">Desliza →</span>}>
      {!cl.top.length ? <SinDatos t="Sin compradores identificados" txt="Aparecen cuando el pedido tiene correo o teléfono." /> : (
        <div className="q-rp-sc"><table className="q-rp-t">
          <thead><tr>{o.th("cliente", "Cliente", "fx")}{o.th("pedidos", "Pedidos")}{o.th("gastado", "Gastado")}{o.th("ultima", "Última vez")}{o.th("canal", "Por dónde")}</tr></thead>
          <tbody>{o.filas.map((x, i) => {
            const ficha = x.id ? () => router.push(`/panel/clientes?cliente=${encodeURIComponent(x.id!)}`) : undefined;
            return <tr key={x.id || i} className={ficha ? "q-rp-clic" : undefined} tabIndex={ficha ? 0 : undefined} role={ficha ? "button" : undefined} aria-label={ficha ? `Ver la ficha de ${x.nombre}` : undefined}
              onClick={ficha} onKeyDown={ficha ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); ficha(); } } : undefined}>
              <td className="fx"><b>{x.nombre}</b></td><td>{x.pedidos}</td><td>{fmt(x.gastado)}</td><td>{diaSem(x.ultima.slice(0, 10))}</td><td>{x.canal}</td></tr>;
          })}</tbody>
        </table></div>
      )}
    </Caja>
  </>);
}

// Nuevos vs recurrentes (venía de POS › Reportes › Clientes). API /api/panel/ecommerce/pos-orders/clients/chart con
// from/to: sigue el selector de fechas principal de Reportes (dueño, dic 2026; antes tenía su propio 7/30/90 días/1 año).
type Bucket = { date: string; label: string; newClients: number; recurringClients: number };
function NuevosRecurrentes({ c }: { c: Ctx }) {
  // Respetar la sucursal seleccionada: sin branchIds la API auto-expande a toda la marca (brandSlug).
  // Con «Todas» se pasan los ids explícitos; con una sola sucursal se pasa solo esa.
  const branchParam = c.ids ? `&branchIds=${c.ids.join(",")}` : "";
  const { data, error } = useJson<{ buckets: Bucket[]; gran: string }>(`/api/panel/ecommerce/pos-orders/clients/chart?restaurantId=${c.rid}&from=${c.r.from}&to=${c.r.to}${branchParam}`);
  // Si el rango incluye días que aún no llegan («Este mes»), el gráfico termina hoy: sin barras vacías al final.
  const bs = (data?.buckets || []).filter((b) => !c.hoy || b.date <= c.hoy);
  const nuevos = bs.reduce((s, b) => s + b.newClients, 0), rec = bs.reduce((s, b) => s + b.recurringClients, 0);
  const max = Math.max(1, ...bs.map((b) => b.newClients + b.recurringClients));
  const cada = bs.length <= 12 ? 1 : bs.length <= 31 ? 5 : 4;
  return (
    <Caja t="Nuevos vs recurrentes">
      <p className="q-rp-sub">{c.r.fechas}{data?.gran === "week" ? " · por semana" : data?.gran === "month" ? " · por mes" : ""}</p>
      <div className="q-rp-nrl">
        <span><i className="n" />Nuevos <b>{data ? num(nuevos) : "…"}</b></span>
        <span><i className="r" />Recurrentes <b>{data ? num(rec) : "…"}</b></span>
        <small>{data && nuevos + rec ? `${Math.round((rec / (nuevos + rec)) * 100)}% ya te había comprado` : ""}</small>
      </div>
      {error ? <SinDatos t="No se pudo cargar" txt={error} /> : !data ? <div className="q-rp-nr q-rp-nrv" /> : !(nuevos + rec) ? (
        <SinDatos t="Sin clientes identificados en este rango" txt="Se cuentan los pedidos con correo o teléfono. Nuevo = su primer pedido cayó en esa barra; recurrente = ya había comprado antes." />
      ) : (
        <div className="q-rp-nr" role="img" aria-label={`Nuevos vs recurrentes: ${nuevos} nuevos y ${rec} recurrentes`}>
          {bs.map((b, i) => {
            const t = b.newClients + b.recurringClients;
            return (
              <div key={b.date} className="q-rp-nrc" tabIndex={t ? 0 : undefined}>
                {t > 0 && <div className="q-rp-tip"><b>{b.label}</b><br />{b.newClients} nuevos · {b.recurringClients} recurrentes</div>}
                <div className="q-rp-nrs" style={{ height: `${(t / max) * 100}%` }}>
                  {b.newClients > 0 && <i className="n" style={{ flexGrow: b.newClients }} />}
                  {b.recurringClients > 0 && <i className="r" style={{ flexGrow: b.recurringClients }} />}
                </div>
                <em>{i % cada === 0 ? b.label : ""}</em>
              </div>
            );
          })}
        </div>
      )}
    </Caja>
  );
}

// ── Delivery ───────────────────────────────────────────────────────────
export function DeliveryTab({ c }: { c: Ctx }) {
  const { data, error } = useReporte(c);
  if (!data) return <Cargando error={error} />;
  const d = data.actual.delivery, b = data.comparar?.delivery;
  return (<>
    <div className="q-rp-k4"><Stats items={[
      { label: "Tiempo promedio de entrega", value: minTxt(d.prom), sub: `${num(d.n)} deliveries entregados` },
      { label: "Preparación", value: minTxt(d.prep), sub: b?.prep != null && d.prep != null ? <Delta a={d.prep} b={b.prep} inverso /> : undefined },
      { label: "En camino", value: minTxt(d.transito), sub: b?.transito != null && d.transito != null ? <Delta a={d.transito} b={b.transito} inverso /> : undefined },
      { label: "Dentro de 45 min", value: d.dentro45 == null ? "—" : `${d.dentro45}%`, sub: "de los entregados" },
    ]} /></div>
    <Caja t="Tiempo de entrega promedio por día" extra={d.prom != null ? <span className="q-rp-lg"><span><i className="ln" />Promedio del período: <b>{d.prom} min</b></span></span> : undefined}>
      <p className="q-rp-sub">{c.r.fechas} · desde que se recibe el pedido hasta que se entrega</p>
      {!d.n ? <SinDatos t="Sin entregas registradas" txt="Los tiempos salen de los deliveries del punto de venta marcados como despachados y entregados." /> : (
        <Barras aria="Tiempo de entrega promedio por día, en minutos" promedio={d.prom} data={d.dias.map((x) => ({
          k: x.ymd, label: d.dias.length > 7 ? String(Number(x.ymd.slice(8))) : diaSem(x.ymd), sub: x.ymd === c.hoy ? "hoy" : undefined,
          v: x.ymd > c.hoy || x.prom == null ? null : x.prom, valor: x.prom != null ? String(x.prom) : undefined,
          tip: <><b>{diaSem(x.ymd)} · {x.prom} min promedio</b><br />Preparación {minTxt(x.prep)} · En camino {minTxt(x.transito)}<br />{x.n} deliveries</>,
        }))} />
      )}
    </Caja>
    {/* Pedido por pedido y el mapa: de una sucursal. */}
    {!c.ids && <><PedidosDelivery c={c} /><MapaDelivery c={c} /></>}
    <Caja t="Más detalle de delivery">
      <div className="q-rp-kv">
        <Link href="/panel/repartidores/reportes-motoristas"><span><b>Reportes de repartidores</b><small>Entregas por día, resumen por repartidor y reenvíos</small></span><strong>→</strong></Link>
      </div>
    </Caja>
  </>);
}

// Pedido por pedido (venía de POS › Reportes › Delivery). Misma API de solo lectura que usa el POS
// (/api/panel/ecommerce/pos-orders/report → deliveryTimes), con el período y la sucursal de Reportes.
// Orden por columna en la dirección (?orden=&dir=) y página en ?pag= (25 por página).
type FilaDelivery = {
  orderId: string; ref: string; name: string; phone?: string; addressLine?: string; createdAt: string; deliveryFee: number;
  totalAmount?: number; paidAmount?: number; tipAmount?: number; vendorName?: string; items?: unknown;
  readyAt?: string | null; dispatchedAt?: string | null; deliveredAt?: string | null;
  prepMin: number | null; transitMin: number | null; totalMin: number | null;
};
const dirCorta = (a?: string) => (a || "").replace(/,?\s*chile\b/gi, "").replace(/\s{2,}/g, " ").replace(/,\s*$/, "").trim();
const POR_PAG = 25;
const horaCL = (iso: string) => new Date(iso).toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "America/Santiago" });
const ymdCL = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
function PedidosDelivery({ c }: { c: Ctx }) {
  const { data, error } = useJson<{ deliveryTimes?: { orders: FilaDelivery[] } }>(`/api/panel/ecommerce/pos-orders/report?restaurantId=${c.rid}&from=${c.r.from}&to=${c.r.to}`);
  const filas = data?.deliveryTimes?.orders || [];
  // Al cambiar el orden se vuelve a la primera página.
  const o = ordenTabla({ sp: c.sp, setSp: (p) => c.setSp({ ...p, pag: null }) }, filas, {
    pedido: { v: (x) => Date.parse(x.createdAt) || null }, prep: { v: (x) => x.prepMin }, transito: { v: (x) => x.transitMin },
    total: { v: (x) => x.totalMin }, costo: { v: (x) => x.deliveryFee || null },
  }, "pedido");
  const paginas = Math.max(1, Math.ceil(filas.length / POR_PAG));
  const pag = Math.min(paginas, Math.max(1, Number(c.sp.get("pag")) || 1));
  const vista = o.filas.slice((pag - 1) * POR_PAG, pag * POR_PAG);
  const costo = filas.reduce((s, x) => s + (x.deliveryFee || 0), 0);
  const entregados = filas.filter((x) => x.totalMin != null).length;
  const variosDias = c.r.from !== c.r.to;
  const ir = (n: number) => c.setSp({ pag: n <= 1 ? null : String(n) });
  // Clic en un pedido: su detalle completo (el mismo modal del POS: lo que pidió, cliente, pago y línea de tiempo).
  const [abierto, setAbierto] = useState<FilaDelivery | null>(null);
  return (<>
    <Caja t="Pedido por pedido" className="q-rp-tw" extra={filas.length ? <span className="q-rp-sw">Desliza →</span> : undefined}>
      {error ? <SinDatos t="No se pudo cargar" txt={error} /> : !data ? <div className="q-rp-sd"><div className="q-rp-nr q-rp-nrv" style={{ height: 120, margin: 0 }} /></div> : !filas.length ? (
        <SinDatos t="Sin deliveries en este período" txt="Aquí aparece cada delivery con sus tiempos y lo que se cobró de envío." />
      ) : (<>
        <p className="q-rp-sub">{num(filas.length)} {filas.length === 1 ? "delivery" : "deliveries"} · {num(entregados)} con la entrega marcada{costo > 0 ? ` · ${fmt(costo)} cobrados de envío` : ""}</p>
        <div className="q-rp-sc"><table className="q-rp-t q-rp-dlt">
          <thead><tr>{o.th("pedido", "Pedido", "fx")}<th className="q-rp-dir">Dirección</th>{o.th("prep", "Preparación")}{o.th("transito", "En camino")}{o.th("total", "Total")}{o.th("costo", "Costo delivery")}</tr></thead>
          <tbody>{vista.map((x) => (
            <tr key={x.orderId} className="q-rp-clic" tabIndex={0} role="button" aria-label={`Ver el detalle del pedido ${x.ref ? `#${x.ref}` : ""}`}
              onClick={() => setAbierto(x)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setAbierto(x); } }}>
              <td className="fx"><b>{x.ref ? `#${x.ref}` : "Sin número"}</b><small>{variosDias ? `${diaSem(ymdCL(x.createdAt))} · ` : ""}{horaCL(x.createdAt)}</small>{x.name && <span>{x.name}</span>}</td>
              <td className="q-rp-dir" title={dirCorta(x.addressLine) || undefined}>{dirCorta(x.addressLine) || <span className="q-rp-dir0">Sin dirección</span>}</td>
              <td>{minTxt(x.prepMin)}</td><td>{minTxt(x.transitMin)}</td>
              <td className={x.totalMin != null && x.totalMin > 45 ? "q-warn" : undefined}><b>{minTxt(x.totalMin)}</b></td>
              <td>{x.deliveryFee > 0 ? fmt(x.deliveryFee) : "—"}</td>
            </tr>
          ))}</tbody>
          <tfoot><tr className="tot"><td className="fx">Total · {num(filas.length)}</td><td /><td /><td /><td /><td>{costo > 0 ? fmt(costo) : "—"}</td></tr></tfoot>
        </table></div>
        <div className="q-rp-pgf">
          <small>Toca un pedido para ver su detalle. Preparación: de recibido a despachado. En camino: de despachado a entregado. «—»: no quedó marcado. Total sobre 45 min en ámbar.</small>
          {paginas > 1 && (
            <div className="q-rp-ser">
              <button disabled={pag <= 1} onClick={() => ir(pag - 1)}>‹ Anterior</button>
              <span>{num((pag - 1) * POR_PAG + 1)}–{num(Math.min(pag * POR_PAG, filas.length))} de {num(filas.length)}</span>
              <button disabled={pag >= paginas} onClick={() => ir(pag + 1)}>Siguiente ›</button>
            </div>
          )}
        </div>
      </>)}
    </Caja>
    {abierto && <DetalleDelivery rid={c.rid} fila={abierto} onClose={() => setAbierto(null)} />}
  </>);
}

// Detalle de un delivery: el MISMO modal del POS (PastOrderDetail), con el pedido completo leído en
// /api/panel/reportes-v2/pedido (solo lectura). Si no es un pedido del POS (online sin espejo), se arma con la fila.
const PastOrderDetail = dynamic(() => import("@/app/pos/components/PastOrderDetail"), { ssr: false, loading: () => <div className="q-rp-pod0" /> });
type PedidoPos = React.ComponentProps<typeof import("@/app/pos/components/PastOrderDetail").default>["order"];
function filaAPedido(f: FilaDelivery): PedidoPos {
  return {
    id: f.orderId, orderReference: f.ref, customerName: f.name, customerPhone: f.phone || null, addressLine: f.addressLine || null,
    saleType: "delivery", isDelivery: true, vendorName: f.vendorName || null, posStatus: "done",
    totalAmount: f.totalAmount || 0, paidAmount: f.paidAmount || 0, deliveryFee: f.deliveryFee || 0, tipAmount: f.tipAmount || 0,
    items: f.items ?? [], createdAt: f.createdAt, opsReadyForDeliveryAt: f.readyAt ?? null, opsDispatchedAt: f.dispatchedAt ?? null,
    opsDeliveredAt: f.deliveredAt ?? null, prepMin: f.prepMin, transitMin: f.transitMin, totalMin: f.totalMin,
  };
}
function DetalleDelivery({ rid, fila, onClose }: { rid: string; fila: FilaDelivery; onClose: () => void }) {
  const [pedido, setPedido] = useState<PedidoPos | null>(null);
  const cerrar = useRef(onClose); cerrar.current = onClose;
  useEffect(() => {
    let vivo = true;
    fetch(`/api/panel/reportes-v2/pedido?restaurantId=${rid}&id=${encodeURIComponent(fila.orderId)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null)).catch(() => null)
      .then((d) => { if (vivo) setPedido(d?.order ? ({ ...d.order, prepMin: fila.prepMin, transitMin: fila.transitMin, totalMin: fila.totalMin } as PedidoPos) : filaAPedido(fila)); });
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") cerrar.current(); };
    window.addEventListener("keydown", esc);
    const prev = document.body.style.overflow; document.body.style.overflow = "hidden";
    return () => { vivo = false; window.removeEventListener("keydown", esc); document.body.style.overflow = prev; };
  }, [rid, fila]); // eslint-disable-line react-hooks/exhaustive-deps
  return createPortal(
    <div className="q-rp-podb" onClick={onClose}>
      <div className="q-rp-pod" role="dialog" aria-modal="true" aria-label="Detalle del pedido" onClick={(e) => e.stopPropagation()}>
        {pedido ? <PastOrderDetail order={pedido} restaurantId={rid} onClose={onClose} mobileClose soloLectura /> : <div className="q-rp-pod0" />}
      </div>
    </div>,
    document.body,
  );
}

// Mapa de calor de los deliveries con ubicación: el mismo componente del POS (Leaflet, solo en el navegador).
const DeliveryHeatmap = dynamic(() => import("@/app/pos/components/DeliveryHeatmap"), { ssr: false, loading: () => <div className="q-rp-map0" /> });
function MapaDelivery({ c }: { c: Ctx }) {
  const { data, error } = useJson<{ points: { lat: number; lng: number; net?: number }[] }>(`/api/panel/ecommerce/pos-orders/delivery-locations?restaurantId=${c.rid}&from=${c.r.from}&to=${c.r.to}`);
  const pts = data?.points || [];
  return (
    <Caja t="Dónde salen los pedidos" extra={pts.length ? <span className="q-rp-lg"><span>{num(pts.length)} {pts.length === 1 ? "pedido" : "pedidos"} con ubicación</span></span> : undefined}>
      {error ? <SinDatos t="No se pudo cargar" txt={error} /> : !data ? <div className="q-rp-map"><div className="q-rp-map0" /></div> : !pts.length ? (
        <SinDatos t="Sin deliveries con ubicación en este período" txt="El mapa usa los deliveries cuya dirección quedó ubicada en el mapa al tomar el pedido." />
      ) : (
        <div className="q-rp-map">
          <p className="q-rp-sub" style={{ padding: 0, margin: "0 0 10px" }}>Calor: dónde se concentran. Sectores: cuántos pedidos y ticket promedio por zona. Clientes: quién pide desde cada punto.</p>
          <DeliveryHeatmap key={`${c.rid}-${c.r.from}-${c.r.to}`} points={pts} restaurantId={c.rid} fromDate={c.r.from} toDate={c.r.to} acento="#FEAC01" alto={380} fondoPantallaCompleta="#57534E" />
        </div>
      )}
    </Caja>
  );
}

// ── Mesas ───────────────────────────────────────────────────────────────
export function MesasTab({ c }: { c: Ctx }) {
  const { data, error } = useReporte(c);
  if (!data) return <Cargando error={error} />;
  const m = data.actual.mesa, b = data.comparar?.mesa;
  const horas = data.actual.horas.filter((h) => h.hora >= 12 && h.hora <= 23);
  const top = [...horas].sort((x, y) => y.mesas - x.mesas).filter((h) => h.mesas > 0).slice(0, 2).sort((x, y) => x.hora - y.hora);
  const ticket = m.mesas ? m.ventas / m.mesas : 0, ticketB = b && b.mesas ? b.ventas / b.mesas : null;
  const pctProp = m.ventas ? Math.round((data.actual.propinaMesa / m.ventas) * 1000) / 10 : null;
  const NG: Record<string, string> = { "1": "1 persona", "2": "2 personas", "3-4": "3 a 4", "5-6": "5 a 6", "7+": "7 o más" };
  const ND: Record<string, string> = { "<30": "Menos de 30 min", "30-60": "30 a 60 min", "60-90": "1 h a 1 h 30", "90+": "Más de 1 h 30" };
  const grupos = (m.grupos || []).filter((g) => g.n > 0), durs = (m.duraciones || []).filter((g) => g.n > 0);
  return (<>
    <div className="q-rp-k5"><Stats items={[
      { label: "Venta en mesa", value: fmt(m.ventas), sub: <Delta a={m.ventas} b={b?.ventas} /> },
      { label: "Mesas atendidas", value: num(m.mesas), sub: <Delta a={m.mesas} b={b?.mesas} /> },
      { label: "Ticket por mesa", value: m.mesas ? fmt(ticket) : "—", sub: <Delta a={ticket} b={ticketB} /> },
      { label: "Gasto por persona", value: m.porPersona ? fmt(m.porPersona) : "—", sub: m.comensales ? `${num(m.comensales)} comensales` : "sin comensales registrados" },
      { label: "Propinas", value: fmt(data.actual.propinaMesa), sub: pctProp != null ? `${pctProp.toLocaleString("es-CL")}% de la venta en mesa` : <Delta a={data.actual.propinaMesa} b={data.comparar?.propinaMesa} /> },
    ]} /></div>
    {!m.mesas ? <Caja t="Mesas"><SinDatos t="Sin mesas en este período" txt="Las mesas salen del punto de venta: cada cuenta cobrada en una mesa suma acá." /></Caja> : (<>
      <PorSector c={c} m={m} b={b} />
      <TablaMesas c={c} filas={m.porMesa || []} />
      <div className="q-rp-g2">
        <Caja t="Las mesas que más venden"><BarrasH rows={(m.porMesa || []).slice(0, 8).map((x) => ({ k: x.label, label: x.label, v: x.venta, sub: `${x.cuentas} ${x.cuentas === 1 ? "cuenta" : "cuentas"}` }))} vacio="Sin mesas" /></Caja>
        <Caja t="Mesas abiertas por hora">
          <p className="q-rp-sub">{top.length ? `Lo más lleno: ${top.map((h) => `${h.hora} a ${h.hora + 1} h`).join(" y ")}` : "De 12 a 23 h"}</p>
          <Barras aria="Mesas abiertas por hora" data={horas.map((h) => ({ k: String(h.hora), label: `${h.hora}h`, v: h.mesas, tip: <><b>{h.hora}:00 a {h.hora + 1}:00</b><br />{h.mesas} mesas{h.ventaMesa ? ` · ${fmt(h.ventaMesa)}` : ""}</> }))} />
        </Caja>
      </div>
      <div className="q-rp-g2">
        <Caja t="Tamaño de los grupos">
          <p className="q-rp-sub">Cuántas personas se sientan por mesa</p>
          <BarrasH fmtV={(n) => `${num(n)} ${n === 1 ? "mesa" : "mesas"}`} rows={grupos.map((g) => ({ k: g.k, label: NG[g.k] || g.k, v: g.n }))} vacio="Registra los comensales al abrir la mesa en el punto de venta" />
        </Caja>
        <Caja t="Cuánto se quedan">
          <p className="q-rp-sub">De abrir la mesa a cobrarla · promedio {minTxt(m.duracion)}</p>
          <BarrasH fmtV={(n) => `${num(n)} ${n === 1 ? "mesa" : "mesas"}`} rows={durs.map((g) => ({ k: g.k, label: ND[g.k] || g.k, v: g.n }))} vacio="Sin duración registrada" />
        </Caja>
      </div>
    </>)}
    <TablaGarzones c={c} g={m.garzones} />
  </>);
}

function PorSector({ c, m, b }: { c: Ctx; m: Reporte["actual"]["mesa"]; b?: Reporte["actual"]["mesa"] }) {
  const filas = m.porSector || [];
  const tieneSectores = filas.some((x) => x.nombre !== "Sin sector");
  const total = filas.reduce((s, x) => s + x.venta, 0);
  const antes = new Map((b?.porSector || []).map((x) => [x.nombre, x.venta]));
  const o = ordenTabla(c, filas, {
    sector: { v: (x) => x.nombre, txt: true }, cuentas: { v: (x) => x.cuentas }, venta: { v: (x) => x.venta }, ticket: { v: (x) => x.venta / x.cuentas },
    persona: { v: (x) => (x.comensales ? x.venta / x.comensales : null) }, propina: { v: (x) => (x.venta ? x.propinas / x.venta : null) },
  }, "venta");
  return (
    <Caja t="Cuánto vende cada sector" className="q-rp-tw" extra={tieneSectores ? <span className="q-rp-sw">Desliza →</span> : undefined}>
      {!tieneSectores ? <SinDatos t="Tus mesas no tienen sector" txt="Asigna un sector a cada mesa (Salón, Terraza, Barra…) en la configuración de mesas del punto de venta y verás acá cuánto vende cada uno." /> : (<>
        <div style={{ padding: "0 18px 6px" }}><BarrasH rows={filas.map((x) => ({ k: x.nombre, label: x.nombre, v: x.venta, sub: `${total ? Math.round((x.venta / total) * 100) : 0}% · ${x.mesas} ${x.mesas === 1 ? "mesa" : "mesas"}` }))} /></div>
        <div className="q-rp-sc"><table className="q-rp-t">
          <thead><tr>{o.th("sector", "Sector", "fx")}{o.th("cuentas", "Cuentas")}{o.th("venta", "Venta")}{o.th("ticket", "Ticket")}{o.th("persona", "Por persona")}{o.th("propina", "% propina")}</tr></thead>
          <tbody>{o.filas.map((x) => <tr key={x.nombre}>
            <td className="fx"><b>{x.nombre}</b></td><td>{num(x.cuentas)}</td>
            <td>{fmt(x.venta)} <Delta a={x.venta} b={antes.get(x.nombre)} /></td><td>{fmt(x.venta / x.cuentas)}</td>
            <td>{x.comensales ? fmt(x.venta / x.comensales) : "—"}</td>
            <td>{x.venta ? `${(Math.round((x.propinas / x.venta) * 1000) / 10).toLocaleString("es-CL")}%` : "—"}</td>
          </tr>)}</tbody>
        </table></div>
      </>)}
    </Caja>
  );
}

function TablaMesas({ c, filas }: { c: Ctx; filas: MesaFila[] }) {
  const o = ordenTabla(c, filas, {
    mesa: { v: (x) => x.label, txt: true }, cuentas: { v: (x) => x.cuentas }, venta: { v: (x) => x.venta }, ticket: { v: (x) => x.venta / x.cuentas },
    persona: { v: (x) => (x.comensales ? x.venta / x.comensales : null) }, dur: { v: (x) => x.duracion }, propina: { v: (x) => (x.venta ? x.propinas / x.venta : null) },
  }, "venta");
  const total = filas.reduce((s, x) => s + x.venta, 0);
  return (
    <Caja t="Cuánto vende cada mesa" className="q-rp-tw" extra={<span className="q-rp-sw">Desliza →</span>}>
      <div className="q-rp-sc"><table className="q-rp-t">
        <thead><tr>{o.th("mesa", "Mesa", "fx")}{o.th("cuentas", "Cuentas")}{o.th("venta", "Venta")}{o.th("ticket", "Ticket")}{o.th("persona", "Por persona")}{o.th("dur", "Duración")}{o.th("propina", "% propina")}</tr></thead>
        <tbody>{o.filas.map((x) => <tr key={x.label}>
          <td className="fx"><b>{x.label}</b>{total ? <small style={{ display: "block", color: "var(--ink3)", fontWeight: 500 }}>{(Math.round((x.venta / total) * 1000) / 10).toLocaleString("es-CL")}% de la venta en mesa</small> : null}</td>
          <td>{x.cuentas}</td><td>{fmt(x.venta)}</td><td>{fmt(x.venta / x.cuentas)}</td><td>{x.comensales ? fmt(x.venta / x.comensales) : "—"}</td><td>{minTxt(x.duracion)}</td>
          <td>{x.venta ? `${(Math.round((x.propinas / x.venta) * 1000) / 10).toLocaleString("es-CL")}%` : "—"}</td>
        </tr>)}</tbody>
      </table></div>
    </Caja>
  );
}

function TablaGarzones({ c, g: lista }: { c: Ctx; g: { nombre: string; mesas: number; venta: number; comensales: number; propinas: number }[] }) {
  const o = ordenTabla(c, lista, {
    garzon: { v: (g) => g.nombre, txt: true }, mesas: { v: (g) => g.mesas }, venta: { v: (g) => g.venta },
    persona: { v: (g) => (g.comensales ? g.venta / g.comensales : null) }, propina: { v: (g) => (g.venta ? g.propinas / g.venta : null) },
  }, "venta");
  const m = { garzones: o.filas };
  return (
    <Caja t="Garzones" className="q-rp-tw" extra={<span className="q-rp-sw">Desliza →</span>}>
      {!m.garzones.length ? <SinDatos t="Sin garzón en las mesas" txt="Aparece cuando la mesa se abre con garzón en el punto de venta." /> : (
        <div className="q-rp-sc"><table className="q-rp-t">
          <thead><tr>{o.th("garzon", "Garzón", "fx")}{o.th("mesas", "Mesas")}{o.th("venta", "Venta")}{o.th("persona", "Por persona")}{o.th("propina", "% propina")}</tr></thead>
          <tbody>{m.garzones.map((g) => <tr key={g.nombre}><td className="fx"><b>{g.nombre}</b></td><td>{g.mesas}</td><td>{fmt(g.venta)}</td><td>{g.comensales ? fmt(g.venta / g.comensales) : "—"}</td><td>{g.venta ? `${(Math.round((g.propinas / g.venta) * 1000) / 10).toLocaleString("es-CL")}%` : "—"}</td></tr>)}</tbody>
        </table></div>
      )}
    </Caja>
  );
}

// ── Menú digital ────────────────────────────────────────────────────────
export function Embudo({ pasos, nota }: { pasos: { l: string; n: number }[]; nota?: string }) {
  const max = Math.max(1, pasos[0]?.n || 0);
  return (<div className="q-rp-fun">
    {pasos.map((p, i) => (
      <div key={p.l}>
        <span className="l">{p.l}</span>
        <span className="b"><i style={{ width: `${Math.max(1, (p.n / max) * 100)}%` }} /></span>
        <span className="v">{num(p.n)}{i > 0 && <small>{pasos[i - 1].n ? `${pc(p.n, pasos[i - 1].n)}% pasa` : "—"}</small>}</span>
      </div>
    ))}
    {nota && <p className="q-rp-sub" style={{ margin: "8px 0 0" }}>{nota}</p>}
  </div>);
}
export function MenuTab({ c }: { c: Ctx }) {
  const { data, error } = useMenuRep(c);
  if (!data) return <Cargando error={error} />;
  return (<>
    <div className="q-rp-k3"><Stats items={[
      { label: "Escaneos del QR", value: num(data.visitas), sub: "visitas al menú digital" },
      { label: "Pidieron en la mesa", value: num(data.conCuenta), sub: data.visitas ? `${pc(data.conCuenta, data.visitas)}% · visitas ligadas a su cuenta` : "visitas ligadas a su cuenta" },
      { label: "Llamadas al garzón", value: num(data.llamadas) },
    ]} /></div>
    <Caja t="De la visita al pedido">
      {!data.visitas ? <SinDatos t="Sin visitas en este período" txt="Las visitas se cuentan cuando alguien escanea el QR de tu menú digital." /> :
        <Embudo pasos={[{ l: "Escanearon", n: data.visitas }, { l: "Miraron un plato", n: data.miraron }, { l: "Pidieron en la mesa", n: data.conCuenta }]}
          nota="«Pidieron en la mesa» cuenta las visitas que quedaron ligadas a la cuenta cobrada (Menú digital › Carta vs caja)." />}
    </Caja>
    <div className="q-rp-g2">
      <Caja t="Lo más mirado"><BarrasH fmtV={(n) => `${num(n)} vistas`} rows={data.vistas.slice(0, 8).map((v) => ({ k: v.name, label: v.name, v: v.vistas }))} vacio="Nadie abrió un plato en este período" /></Caja>
      <Caja t="Lo que buscan y no encuentran">
        {data.sinResultado.length ? (<>
          <div className="q-rp-pills">{data.sinResultado.map((s) => <span key={s.query}>«{s.query}» <b>{s.n}</b></span>)}</div>
          <p className="q-rp-sub" style={{ marginTop: 10 }}>Ideas para agregar a la carta o a los filtros.</p>
        </>) : <p className="q-rp-vac">Todas las búsquedas encontraron algo.</p>}
      </Caja>
    </div>
  </>);
}

// ── Tienda online ───────────────────────────────────────────────────────
export function TiendaTab({ c }: { c: Ctx }) {
  const { data, error } = useJson<TiendaRep>(`/api/panel/reportes-v2/modulos?${qSuc(c)}&que=tienda&from=${c.r.from}&to=${c.r.to}`);
  if (!data) return <Cargando error={error} />;
  const e = data.embudo.map((x) => x.n);
  const nombres = ["Entraron", "Miraron un plato", "Agregaron al carrito", "Llegaron a pagar", "Compraron"];
  let peor = -1, peorP = 101;
  for (let i = 1; i < e.length; i++) if (e[i - 1] > 0) { const p = pc(e[i], e[i - 1]); if (p < peorP) { peorP = p; peor = i; } }
  const v = data.ventas;
  const ticket = v && v.pedidos ? v.total / v.pedidos : 0;
  const conv = e[0] ? `${(Math.round((e[4] / e[0]) * 1000) / 10).toLocaleString("es-CL")}%` : "—";
  const rc = data.recuperacion;
  const horas = v ? v.porHora.filter((h) => h.hora >= 10 && h.hora <= 23) : [];
  const pico = [...horas].sort((a, b) => b.pedidos - a.pedidos).filter((h) => h.pedidos > 0).slice(0, 2).sort((a, b) => a.hora - b.hora);
  const variosDias = c.r.from !== c.r.to;
  return (<>
    <div className="q-rp-k4"><Stats items={[
      { label: "Ventas tienda online", value: v ? fmt(v.total) : "—", sub: v ? `${num(v.pedidos)} ${v.pedidos === 1 ? "pedido" : "pedidos"}${v.app.pedidos ? ` · ${num(v.app.pedidos)} por la app` : ""}` : "" },
      { label: "Ticket promedio", value: v && v.pedidos ? fmt(ticket) : "—", sub: v && v.descuentos ? `${fmt(v.descuentos)} en descuentos` : "sin descuentos" },
      { label: "Conversión", value: conv, sub: `${num(e[0])} visitas → ${num(e[4])} compras` },
      { label: "Carritos abandonados", value: num(data.abandonos), sub: data.montoAbandonado ? `${fmt(data.montoAbandonado)} quedaron sin comprar` : "agregaron al carrito y no compraron" },
    ]} /></div>

    {v && v.pedidos > 0 && (
      <div className="q-rp-g2">
        {variosDias ? (
          <Caja t="Ventas por día">
            <p className="q-rp-sub">Tienda online y app</p>
            <Barras aria="Ventas de la tienda por día" fmtEje={plata} data={v.porDia.map((d) => ({ k: d.ymd, label: v.porDia.length > 7 ? String(Number(d.ymd.slice(8))) : diaSem(d.ymd), v: d.ventas, tip: <><b>{diaSem(d.ymd)} · {fmt(d.ventas)}</b><br />{d.pedidos} pedidos</> }))} />
          </Caja>
        ) : null}
        <Caja t="A qué hora te compran">
          <p className="q-rp-sub">{pico.length ? `Más pedidos: ${pico.map((h) => `${h.hora} a ${h.hora + 1} h`).join(" y ")}` : "De 10 a 23 h"}</p>
          <Barras aria="Pedidos de la tienda por hora" data={horas.map((h) => ({ k: String(h.hora), label: `${h.hora}h`, v: h.pedidos, tip: <><b>{h.hora}:00 a {h.hora + 1}:00</b><br />{h.pedidos} pedidos · {fmt(h.ventas)}</> }))} />
        </Caja>
        {!variosDias && (
          <Caja t="Clientes">
            <div className="q-rp-kv">
              <div><span><b>Compraron</b><small>con correo o teléfono</small></span><strong>{num(v.clientes)}</strong></div>
              <div><span><b>Compraron más de una vez</b><small>en este período</small></span><strong>{num(v.recurrentes)}</strong></div>
            </div>
          </Caja>
        )}
      </div>
    )}

    <Caja t="Cómo compran">
      {!e[0] ? <SinDatos t="Sin visitas en este período" txt="Las visitas se cuentan cuando alguien entra a tu tienda online." /> :
        <Embudo pasos={nombres.map((l, i) => ({ l, n: e[i] }))} nota={peor > 0 ? `Donde más se pierden: ${nombres[peor - 1].toLowerCase()} → ${nombres[peor].toLowerCase()}.` : undefined} />}
    </Caja>

    {v && v.pedidos > 0 && (
      <div className="q-rp-g2">
        <Caja t="Lo más vendido en la tienda"><BarrasH rows={v.top.map((x) => ({ k: x.name, label: x.name, v: x.venta, sub: `${num(x.qty)} vendidos` }))} vacio="Sin productos vendidos" /></Caja>
        <Caja t="Cómo te pagaron"><BarrasH rows={v.pagos.map((p) => ({ k: p.label, label: p.label, v: p.monto, sub: `${p.pedidos} ${p.pedidos === 1 ? "pedido" : "pedidos"}` }))} /></Caja>
      </div>
    )}

    <div className="q-rp-g2">
      <Caja t="Carritos abandonados" extra={<Link className="q-rp-ver" href="/panel/automatizaciones">Ver recuperación →</Link>}>
        <div className="q-rp-kv">
          <div><span><b>Agregaron al carrito y no compraron</b><small>{data.montoAbandonado ? `${fmt(data.montoAbandonado)} en carritos que llegaron a pagar` : "visitas de este período"}</small></span><strong>{num(data.abandonos)}</strong></div>
          <div><span><b>Llegaron a pagar y se fueron</b><small>abrieron el pago y no terminaron</small></span><strong>{num(data.abandonosEnPago ?? 0)}</strong></div>
          {rc && rc.enviados > 0 ? (<>
            <div><span><b>Correos de recuperación</b><small>{num(rc.abiertos)} abiertos · {num(rc.clics)} con clic</small></span><strong>{num(rc.enviados)}</strong></div>
            <div><span><b>Volvieron a comprar</b><small>después del correo</small></span><strong>{num(rc.volvieron)}{rc.enviados ? <small> · {pc(rc.volvieron, rc.enviados)}%</small> : null}</strong></div>
          </>) : (
            <div><span><b>Correos de recuperación</b><small>no se enviaron en este período</small></span><strong>0</strong></div>
          )}
        </div>
        {rc && rc.motivos.length > 0 && <div className="q-rp-pills" style={{ marginTop: 10 }}>{rc.motivos.map((m) => <span key={m.motivo}>{m.motivo} <b>{m.n}</b></span>)}</div>}
      </Caja>
      <Caja t="Para revisar">
        <div className="q-rp-kv">
          {v && variosDias && <div><span><b>Clientes que compraron</b><small>{num(v.recurrentes)} compraron más de una vez</small></span><strong>{num(v.clientes)}</strong></div>}
          {v && <div><span><b>Pedidos con descuento</b><small>{v.descuentos ? `${fmt(v.descuentos)} descontados` : "Ninguno"}</small></span><strong>{num(v.conDescuento)}</strong></div>}
          <div><span><b>Cupones que fallaron</b><small>{data.cuponesFallidos.length ? data.cuponesFallidos.map((x) => `${x.codigo} (${x.n})`).join(" · ") : "Ninguno"}{data.cuponesOk ? ` · ${num(data.cuponesOk)} funcionaron` : ""}</small></span><strong>{num(data.cuponesFallidos.reduce((s, x) => s + x.n, 0))}</strong></div>
          <div><span><b>Satisfacción</b><small>{data.satisfaccion ? `${data.satisfaccion.n} ${data.satisfaccion.n === 1 ? "encuesta" : "encuestas"}` : "Sin encuestas respondidas"}</small></span><strong>{data.satisfaccion ? `★ ${data.satisfaccion.promedio.toFixed(1).replace(".", ",")}` : "—"}</strong></div>
        </div>
      </Caja>
    </div>
  </>);
}

// ── Loyalty ─────────────────────────────────────────────────────────────
export function LoyaltyTab({ c }: { c: Ctx }) {
  const { data, error } = useJson<LoyRep>(`/api/panel/reportes-v2/modulos?restaurantId=${c.rid}&que=loyalty&from=${c.r.from}&to=${c.r.to}`);
  if (!data) return <Cargando error={error} />;
  const m = data.miembro, n = data.noMiembro;
  const max = Math.max(1, m?.gasto || 0, n?.gasto || 0);
  return (<>
    <div className="q-rp-k3"><Stats items={[
      { label: "Miembros", value: num(data.miembros || 0), sub: data.nuevos ? `+${num(data.nuevos)} en el período` : "sin nuevos en el período" },
      { label: "Sellos dados", value: num(data.sellos || 0) },
      { label: "Premios canjeados", value: num(data.canjes || 0) },
    ]} /></div>
    <Caja t="¿Vale la pena?">
      {!m || !n ? <SinDatos t="Aún no hay cómo comparar" txt="Se compara cuando hay compras de miembros y de no miembros con correo o teléfono en el período." /> : (<>
        <div className="q-rp-bh">
          {[["Miembro", m], ["No miembro", n]].map(([l, x]) => {
            const v = x as { gasto: number; clientes: number; visitas: number };
            return <div key={l as string}><span className="l">{l as string}<small>{num(v.clientes)} clientes · {v.visitas.toFixed(1).replace(".", ",")} compras</small></span><span className="b"><i style={{ width: `${(v.gasto / max) * 100}%` }} /></span><span className="v">{fmt(v.gasto)}</span></div>;
          })}
        </div>
        <p className="q-rp-sub" style={{ marginTop: 10 }}>Gasto por cliente en el período. Tus miembros gastan <b>{Math.abs(pct(m.gasto, n.gasto) || 0)}% {m.gasto >= n.gasto ? "más" : "menos"}</b> y compran {m.visitas.toFixed(1).replace(".", ",")} veces en el período.</p>
        <p className="q-rp-nota" style={{ margin: "6px 0 0" }}>Cómo se calcula: tomamos todas las ventas del período que traen correo o teléfono del cliente (tienda online, Pedidos Wsp, app y mesas donde se pidió el dato) y las cruzamos con los miembros de tu loyalty por ese correo o teléfono. «Miembro» es quien está inscrito; «No miembro», el resto. Las ventas sin correo ni teléfono no cuentan.</p>
      </>)}
    </Caja>
    <p className="q-rp-nota">«Premios más canjeados» aparece cuando loyalty guarde qué premio se canjeó (hoy solo guarda que hubo un canje).</p>
  </>);
}

// ── Finanzas e inventario ───────────────────────────────────────────────
type Compras = { compras: { fecha: string; totalDeclarado: number | null }[] };
export function FinanzasTab({ c }: { c: Ctx }) {
  const { restaurants } = useAdminSession();
  const bodega = !!restaurants?.find((x) => x.id === c.rid)?.bodegaEnabled;
  const { data, error } = useReporte(c);
  const comp = useJson<Compras>(bodega ? `/api/panel/bodega/compras?restaurantId=${c.rid}` : null);
  if (!data) return <Cargando error={error} />;
  const compras = comp.data ? comp.data.compras.filter((x) => x.fecha.slice(0, 10) >= c.r.from && x.fecha.slice(0, 10) <= c.r.to).reduce((s, x) => s + (x.totalDeclarado || 0), 0) : null;
  return (<>
    <div className="q-rp-k3"><Stats items={[
      { label: "Vendiste", value: fmt(data.actual.ventas), sub: <Delta a={data.actual.ventas} b={data.comparar?.ventas} /> },
      { label: "Ingredientes (food cost)", value: "—", sub: "falta el costo de las recetas" },
      { label: "Te queda", value: "—", sub: "falta costos y gastos" },
    ]} /></div>
    <Caja t="De lo que vendiste, ¿cuánto te queda?">
      <SinDatos t="Todavía no podemos calcularlo" txt="Para restar ingredientes, gastos del local y comisiones necesitamos las recetas con costo (Bodega), los gastos (Finanzas) y las comisiones de apps y tarjetas. No mostramos números inventados." accion={<div className="q-rp-acts"><Link className="q-btn q-ghost" href="/panel/bodega">Ir a Inventario</Link></div>} />
    </Caja>
    <div className="q-rp-g2">
      <Caja t="Tarjetas: lo vendido vs lo depositado"><SinDatos t="Sin conciliación" txt="Aparece cuando Finanzas tenga los depósitos de Transbank conectados." /></Caja>
      <Caja t="Compras vs ventas">
        {compras == null ? <SinDatos t="Sin compras registradas" txt={bodega ? "Cargando compras…" : "Activa Bodega para registrar compras a proveedores."} /> : (
          <div className="q-rp-kv">
            <div><span><b>Compraste a proveedores</b><small>{c.r.fechas}</small></span><strong>{fmt(compras)}</strong></div>
            <div><span><b>Vendiste</b><small>{c.r.fechas}</small></span><strong>{fmt(data.actual.ventas)}</strong></div>
            <div><span><b>Usaste en recetas</b><small>Falta el costo de las recetas</small></span><strong>—</strong></div>
          </div>
        )}
      </Caja>
    </div>
    {error && <div className="q-err">{error}</div>}{comp.error && <div className="q-err">{comp.error}</div>}
  </>);
}

// ── Sugerencias (fase 1: reglas simples sobre los datos de esta semana) ──
type Sug = { p: "Urgente" | "Plata" | "Oportunidad" | "Clientes" | "Ventas" | "Inventario"; t: string; txt: string; src: string[]; ir?: string; href?: string };
const COLOR: Record<Sug["p"], string> = { Urgente: "#DC2626", Plata: "#FEAC01", Oportunidad: "#16A34A", Clientes: "#FEAC01", Ventas: "#16A34A", Inventario: "#DC2626" };
export function SugerenciasTab({ c }: { c: Ctx }) {
  const r = rango("esta-semana", null, null);
  const cmp = rangoComparar(r, "semana-pasada");
  const sc: Ctx = { ...c, r, cmp, canal: null, canalTxt: "", cmpNombre: "Semana pasada" };
  const { data, error } = useReporte(sc);
  const menu = useMenuRep(sc);
  const cli = useJson<CliV2>(`/api/panel/clientes-v2?restaurantId=${c.rid}`);
  if (!data) return <Cargando error={error} />;
  const a = data.actual, b = data.comparar;
  const sugs: Sug[] = [];
  const dv = b && b.ventas > 0 ? pct(a.ventas, b.ventas) : null;
  if (dv != null && dv <= -10) sugs.push({ p: "Ventas", t: `Esta semana vendes ${Math.abs(dv)}% menos que la pasada`, txt: `Llevas ${fmt(a.ventas)} contra ${fmt(b!.ventas)} a esta misma altura de la semana pasada. Revisa qué canal bajó.`, src: ["Ventas"], ir: "ventas" });
  if (dv != null && dv >= 10) sugs.push({ p: "Ventas", t: `Vas ${dv}% arriba de la semana pasada`, txt: `Llevas ${fmt(a.ventas)} contra ${fmt(b!.ventas)} a esta misma altura. Mira qué platos y canales empujan.`, src: ["Ventas"], ir: "ventas" });
  if (a.delivery.prom != null && b?.delivery.prom != null && a.delivery.prom - b.delivery.prom >= 5)
    sugs.push({ p: "Urgente", t: `El delivery está ${a.delivery.prom - b.delivery.prom} min más lento`, txt: `Promedio de ${a.delivery.prom} min esta semana contra ${b.delivery.prom} min la pasada. Revisa preparación (${minTxt(a.delivery.prep)}) y tiempo en camino (${minTxt(a.delivery.transito)}).`, src: ["Delivery"], ir: "delivery" });
  if (menu.data) {
    const vend = new Map(a.platos.map((p) => [p.name.toLowerCase().trim(), p.qty]));
    const x = menu.data.vistas.filter((v) => v.vistas >= 30).map((v) => ({ ...v, q: vend.get(v.name.toLowerCase().trim()) || 0 })).filter((v) => v.q / v.vistas < 0.05).sort((p, q) => q.vistas - p.vistas)[0];
    if (x) sugs.push({ p: "Oportunidad", t: `${x.name} se mira mucho y se pide poco`, txt: `${num(x.vistas)} vistas en el menú digital y ${num(Math.round(x.q))} vendidos esta semana. Prueba una mejor foto, otra descripción o un combo.`, src: ["Menú digital", "Platos"], ir: "platos" });
    const s = menu.data.sinResultado[0];
    if (s && s.n >= 5) sugs.push({ p: "Oportunidad", t: `Buscan «${s.query}» y no lo encuentran`, txt: `${s.n} búsquedas sin resultado esta semana en el menú digital. Agrégalo a la carta o como filtro.`, src: ["Menú digital"], ir: "menu" });
  }
  const riesgo = cli.data ? cli.data.clientes.filter((x) => x.estado === "riesgo").length : 0;
  if (riesgo > 0) sugs.push({ p: "Clientes", t: `${num(riesgo)} ${riesgo === 1 ? "cliente en riesgo" : "clientes en riesgo"}`, txt: "Se están demorando más de lo normal en volver. Mándales un cupón o un mensaje antes de que se pierdan.", src: ["Clientes"], href: "/panel/clientes?estado=riesgo" });
  const cargando = menu.loading || cli.loading;
  return (<>
    <div className="q-box q-rp-sban">✨ <div><b>Tu local, interpretado.</b> Revisamos tus ventas, clientes, carta y menú digital de esta semana y te decimos qué hacer. <span>Por ahora con reglas simples; después con IA.</span></div></div>
    {!sugs.length ? (cargando ? <Cargando /> : <div className="q-box"><SinDatos t="Todo en orden esta semana" txt="No encontramos nada que requiera tu atención. Volvemos a revisar con los datos de mañana." /></div>) : (
      <div className="q-rp-sugs">{sugs.map((s, i) => (
        <div key={i} className="q-rp-sug" style={{ ["--sc" as string]: COLOR[s.p] }}>
          <div className="q-rp-sgt"><i />{s.p}</div>
          <b>{s.t}</b><p>{s.txt}</p>
          <div className="q-rp-sgf"><span>{s.src.map((x) => <em key={x}>{x}</em>)}</span>
            {s.href ? <Link className="q-rp-ver" href={s.href}>Ver →</Link> : s.ir ? <VerLink onClick={() => c.ir(s.ir!)} /> : null}</div>
        </div>
      ))}</div>
    )}
    <p className="q-rp-nota">Datos de esta semana ({r.fechas}) comparados con la misma altura de la semana pasada. Hoy: {hoyCL().split("-").reverse().join("-")}.</p>
  </>);
}

export function RpOtrosStyles() {
  return <style>{`
    .q-rp-ser{display:flex;gap:4px;flex-wrap:wrap}
    .q-rp-ser button{padding:5px 11px;border-radius:999px;box-shadow:inset 0 0 0 1px var(--pline);background:#fff;font-weight:600;font-size:12.5px;color:var(--ink2);white-space:nowrap}
    .q-rp-ser button.on{box-shadow:inset 0 0 0 1.5px var(--amber);color:var(--ink)}
    .q-rp-ser button:disabled{opacity:.45;cursor:default}
    .q-rp-dlt th.q-rp-dir,.q-rp-dlt td.q-rp-dir{text-align:left}.q-rp-dlt td.q-rp-dir{max-width:300px;overflow:hidden;text-overflow:ellipsis;color:var(--ink2)}.q-rp-dir0{color:var(--mute)}.q-rp-clic{cursor:pointer}.q-rp-clic:hover td{background:#FAF9F6}.q-rp-clic:focus-visible{outline:2px solid #FEAC01;outline-offset:-2px}
    .q-rp-podb{position:fixed;inset:0;z-index:2000;background:rgba(23,22,15,.5);display:flex;align-items:center;justify-content:center;padding:16px}
    .q-rp-pod{--bg:#F5F4F1;--surface:#fff;--sunk:#FAF9F7;--ink:#17160F;--ink-2:#4C4A44;--ink-3:#6B675F;--ink-4:#9a968d;--line:#D8D4CB;--line-strong:#C4BFB4;--amber:#DE7C00;--amber-press:#B86500;--amber-tint:#FBEED6;--amber-tint-2:#FDF7EC;--jade:#2F8F6B;--jade-tint:#E7F1EC;--slate:#3B6FB0;--slate-tint:#EAF0F8;--r-card:16px;--r-btn:12px;--r-chip:999px;--sans:'Inter',system-ui,sans-serif;--mono:'JetBrains Mono',ui-monospace,monospace;width:100%;max-width:520px;max-height:min(88dvh,820px);background:var(--surface);color:var(--ink);font-family:var(--sans);border-radius:20px;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 20px 60px rgba(23,22,15,.25)}
    .q-rp-pod0{height:320px;margin:18px;border-radius:12px;background:linear-gradient(90deg,#F3F1EC,#FAF9F6,#F3F1EC);background-size:200% 100%;animation:qRpPod 1.2s linear infinite}@keyframes qRpPod{to{background-position:-200% 0}}
    .q-rp-dlt td.fx b{font-weight:700}.q-rp-dlt td.fx span{display:block;color:var(--ink3);font-size:12.5px;max-width:260px;overflow:hidden;text-overflow:ellipsis}
    .q-rp-pgf{display:flex;align-items:center;justify-content:space-between;gap:10px 16px;flex-wrap:wrap;padding:12px 18px 14px;border-top:1px solid var(--line)}
    .q-rp-pgf small{color:var(--ink3);font-size:12px;line-height:1.45;flex:1;min-width:220px}
    .q-rp-pgf .q-rp-ser{align-items:center}.q-rp-pgf .q-rp-ser span{font-size:12.5px;color:var(--ink3);padding:0 6px;font-variant-numeric:tabular-nums}
    .q-rp-map{padding:0 18px 4px}
    .q-rp-map0{height:380px;border-radius:14px;background:linear-gradient(90deg,#F3F1EC,#FAF9F7,#F3F1EC);background-size:200% 100%;animation:qrpl 1.2s infinite}
    .q-rp-map .leaflet-container{font-family:inherit}
    .q-rp-h2{font-size:18px;font-weight:700;margin:26px 0 10px}
    .q-rp-nrl{display:flex;flex-wrap:wrap;align-items:center;gap:6px 16px;padding:0 18px 12px;font-size:13px;color:var(--ink3)}
    .q-rp-nrl span{display:inline-flex;align-items:center;gap:6px}.q-rp-nrl b{color:var(--ink);font-variant-numeric:tabular-nums}
    .q-rp-nrl small{font-size:12.5px}
    .q-rp-nrl i,.q-rp-nrs i{display:block;background:#FEAC01}.q-rp-nrl i{width:10px;height:10px;border-radius:3px}
    .q-rp-nrl i.r,.q-rp-nrs i.r{background:#0D9488}
    .q-rp-nr{display:flex;align-items:flex-end;gap:3px;height:170px;margin:0 18px 34px;border-bottom:1px solid var(--line)}
    .q-rp-nrv{background:linear-gradient(90deg,#F3F1EC,#FAF9F7,#F3F1EC);background-size:200% 100%;animation:qrpl 1.2s infinite;border-radius:10px;border:0}
    .q-rp-nrc{position:relative;flex:1;min-width:0;height:100%;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;outline:none}
    .q-rp-nrs{display:flex;flex-direction:column;gap:2px;width:min(26px,80%);min-height:0}
    .q-rp-nrs i{flex-basis:0;min-height:2px}.q-rp-nrs i:first-child{border-radius:4px 4px 0 0}
    .q-rp-nrc em{position:absolute;top:calc(100% + 6px);font-style:normal;font-size:11px;color:var(--ink3);white-space:nowrap}
    .q-rp-nrc:hover .q-rp-tip,.q-rp-nrc:focus .q-rp-tip{display:block}
    .q-rp-nrc:hover .q-rp-nrs{opacity:.85}
    .q .q-rp-ver{color:var(--amber-ink);font-weight:600;font-size:13px;text-decoration:none;white-space:nowrap}
    .q-rp-hero{display:flex;align-items:flex-end;justify-content:space-between;gap:16px;padding:18px 20px}
    .q-rp-hero small{display:block;font-size:13px;font-weight:600;color:var(--ink3)}
    .q-rp-hero>div>b{display:block;font-size:34px;font-weight:800;letter-spacing:-.03em;margin:2px 0 6px;font-variant-numeric:tabular-nums}
    .q-rp-hs{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:13.5px;color:var(--ink3)}
    .q-rp-cmp{color:var(--ink3)}.q-rp-hs+.q-rp-hs{margin-top:4px}
    .q-rp-cards{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-bottom:12px}
    .q-rp-card{display:flex;flex-direction:column;gap:3px;text-align:left;background:#fff!important;border:1px solid var(--line)!important;border-radius:14px;padding:14px 16px;min-width:0}
    .q-rp-card:hover{background:#FCFBF9!important}
    .q-rp-card small{font-size:12px;font-weight:600;color:var(--ink3)}
    .q-rp-card b{font-size:18px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .q-rp-card span{font-size:12.5px;color:var(--ink3)}
    .q-rp-card em{font-style:normal;font-size:12.5px;font-weight:600;color:var(--amber-ink);margin-top:6px}
    .q-rp-kv{display:flex;flex-direction:column;padding:0 18px}
    .q-rp-kv>a,.q-rp-kv>div{display:flex;align-items:center;gap:12px;padding:10px 0;border-top:1px solid #F3F1EC;color:inherit;text-decoration:none}
    .q-rp-kv>:first-child{border-top:0}
    .q-rp-kv>a:hover b{text-decoration:underline;text-underline-offset:3px}
    .q-rp-kv span{flex:1;min-width:0;display:flex;flex-direction:column}.q-rp-kv span b{font-weight:600;font-size:13.5px}.q-rp-kv span small{color:var(--ink3);font-size:12.5px}
    .q-rp-kv strong{font-weight:700;font-variant-numeric:tabular-nums}
    .q-rp-fun{display:flex;flex-direction:column;gap:8px;padding:4px 18px 0}
    .q-rp-fun>div{display:grid;grid-template-columns:160px 1fr 110px;gap:12px;align-items:center;font-size:13.5px}
    .q-rp-fun .b{height:26px;border-radius:7px;background:#F5F3EF;overflow:hidden}.q-rp-fun .b i{display:block;height:100%;background:var(--amber);border-radius:7px}
    .q-rp-fun .v{display:flex;flex-direction:column;align-items:flex-end;font-weight:700;font-variant-numeric:tabular-nums}.q-rp-fun .v small{font-weight:500;color:var(--ink3);font-size:11.5px}
    .q-rp-pills{display:flex;flex-wrap:wrap;gap:6px;padding:2px 18px 0}
    .q-rp-pills span{padding:5px 11px;border-radius:999px;background:#F5F3EF;font-size:13px;color:var(--ink2)}.q-rp-pills b{color:var(--ink);margin-left:3px}
    .q-rp-acts{display:flex;gap:8px;flex-wrap:wrap}.q-rp-acts a{text-decoration:none}
    .q-rp-sban{display:flex;gap:10px;align-items:flex-start;padding:14px 18px;background:var(--amber-tint2)!important;border-color:#F3DDB4!important;font-size:14px;line-height:1.5}
    .q-rp-sban span{color:var(--ink3)}
    .q-rp-sugs{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-bottom:12px}
    .q-rp-sug{background:#fff;border:1px solid var(--line);border-radius:14px;padding:14px 16px;display:flex;flex-direction:column;gap:6px}
    .q-rp-sgt{display:flex;align-items:center;gap:7px;font:600 11px var(--mono);letter-spacing:.08em;text-transform:uppercase;color:var(--ink3)}
    .q-rp-sgt i{width:9px;height:9px;border-radius:50%;background:var(--sc)}
    .q-rp-sug>b{font-size:15.5px;font-weight:700}.q-rp-sug p{margin:0;color:var(--ink2);font-size:13.5px;line-height:1.5}
    .q-rp-sgf{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:4px}
    .q-rp-sgf span{display:flex;gap:5px;flex-wrap:wrap}.q-rp-sgf em{font-style:normal;font-size:11.5px;font-weight:600;padding:2px 8px;border-radius:999px;background:#F5F5F4;color:var(--ink3)}
    @media(max-width:700px){
      .q-rp-hero{flex-direction:column;align-items:flex-start}.q-rp-hero>div>b{font-size:30px}
      .q-rp-cards{grid-template-columns:1fr 1fr}
      .q-rp-fun>div{grid-template-columns:96px 1fr 74px;gap:8px;font-size:12.5px}
      .q-rp-sugs{grid-template-columns:1fr}
      .q-rp-map{padding:0 12px 4px}.q-rp-map0{height:300px}
      .q-rp-pgf{padding:12px 14px 14px}.q-rp-pgf .q-rp-ser{width:100%;justify-content:space-between}
    }
  `}</style>;
}
