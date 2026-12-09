"use client";
// Reportes v2 › Resumen (dueño, dic 2026: «está fome, puro número»). Un resumen de todos los reportes, con gráficos:
//   · Hero: ventas del período con su curva (por hora si es un día, por día si son varios) contra el período comparado,
//     y 4 indicadores con su variación.
//   · «Lo que tienes que saber»: 3 o 4 conclusiones escritas a partir de los números (mejor día, hora fuerte, producto…).
//   · Una sucursal: cuándo vendes (horas), por canal (dona), cómo te pagaron, lo más vendido.
//   · Varias sucursales: cuánto aporta cada una (barra de participación) y una tarjeta por sucursal con su variación,
//     y destacadas «la que más vende», «la que más creció» y «mejor ticket». Después, lo mismo de arriba sumado.
//   · Al final, accesos a cada reporte con su dato clave.
import { useMemo, useState } from "react";
import { ArrowRight, BookOpen, RotateCcw, Clock, CreditCard, Gift, Heart, Lightbulb, MessageSquare, Package, Star, ShoppingBag, Store, Trophy, TrendingUp, Users, Utensils, Wallet, Bike } from "lucide-react";
import { fmt } from "@/components/v2/ui";
import { Barras, Delta, diaSem, diaCorto, miles, num, pct, useJson, type Agg, type LoyRep, type Reporte, type TiendaRep } from "./comun";
import { Cargando, qSuc, totales, useMenuRep, useReporte, type Ctx } from "./Reportes";

/** Colores categóricos (validados para daltonismo, en este orden fijo); el 6.º y siguientes van en «Otras». */
const CAT = ["#F5A300", "#2E90FA", "#E04F5F", "#0E9384", "#7A5AF8"];
const OTRAS = "#C9C4BC";
const pc = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);
const pc1 = (a: number, b: number) => (b > 0 ? (Math.round((a / b) * 1000) / 10).toLocaleString("es-CL") : "0");
const HORA = (h: number) => `${String(h).padStart(2, "0")}:00`;

// ── Curva de ventas (área) con la comparación punteada y tooltip ─────────────────────────────────────
export type Punto = { k: string; label: string; v: number; c: number | null; tip: React.ReactNode };
export function Curva({ puntos, aria, etiquetas }: { puntos: Punto[]; aria: string; etiquetas?: boolean }) {
  const [sel, setSel] = useState<number | null>(null);
  const W = 600, H = 170;
  const max = Math.max(1, ...puntos.map((p) => Math.max(p.v, p.c || 0))) * 1.12;
  const n = puntos.length;
  const x = (i: number) => (n === 1 ? W / 2 : (i / (n - 1)) * W);
  const y = (v: number) => H - (v / max) * H;
  const linea = (vals: (number | null)[]) => vals.map((v, i) => (v == null ? "" : `${i && vals[i - 1] != null ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`)).join("");
  const lv = linea(puntos.map((p) => p.v));
  const area = n ? `${lv}L${x(n - 1)},${H}L${x(0)},${H}Z` : "";
  const hayC = puntos.some((p) => p.c != null);
  const paso = Math.max(1, Math.ceil(n / 8));
  if (!n) return null;
  return (
    <div className="rs-cv" role="img" aria-label={aria} onMouseLeave={() => setSel(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden>
        <defs><linearGradient id="rsg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#FEAC01" stopOpacity=".28" /><stop offset="1" stopColor="#FEAC01" stopOpacity="0" /></linearGradient></defs>
        {[0.25, 0.5, 0.75].map((g) => <line key={g} x1="0" x2={W} y1={H * g} y2={H * g} stroke="#EFECE6" vectorEffect="non-scaling-stroke" />)}
        <path d={area} fill="url(#rsg)" />
        {hayC && <path d={linea(puntos.map((p) => p.c))} fill="none" stroke="#A8A29E" strokeWidth="1.6" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />}
        <path d={lv} fill="none" stroke="#F5A300" strokeWidth="2.4" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      </svg>
      {sel != null && <>
        <i className="rs-cv-x" style={{ left: `${(x(sel) / W) * 100}%` }} />
        <i className="rs-cv-p" style={{ left: `${(x(sel) / W) * 100}%`, top: `${(y(puntos[sel].v) / H) * 100}%` }} />
        <div className={`rs-cv-tip${sel > n * 0.66 ? " fin" : sel < n * 0.33 ? " ini" : ""}`} style={{ left: `${(x(sel) / W) * 100}%`, top: `${(y(puntos[sel].v) / H) * 100}%` }}>{puntos[sel].tip}</div>
      </>}
      {/* Un solo área para el mouse o el dedo (con un año son 365 puntos: se elige el más cercano). */}
      <div className="rs-cv-hit" onPointerMove={(e) => { const b = e.currentTarget.getBoundingClientRect(); setSel(Math.max(0, Math.min(n - 1, Math.round(((e.clientX - b.left) / b.width) * (n - 1))))); }}
        onPointerDown={(e) => { const b = e.currentTarget.getBoundingClientRect(); setSel(Math.max(0, Math.min(n - 1, Math.round(((e.clientX - b.left) / b.width) * (n - 1))))); }} />
      <div className="rs-cv-ax">{puntos.map((p, i) => <em key={p.k} style={{ left: `${(x(i) / W) * 100}%` }}>{etiquetas ? p.label : i % paso === 0 || i === n - 1 ? p.label : ""}</em>)}</div>
    </div>
  );
}

// ── Dona (participación) ─────────────────────────────────────────────────────────────────────────────
type Parte = { k: string; label: string; v: number; color: string; sub?: string };
function Dona({ partes, centro, sub }: { partes: Parte[]; centro: string; sub: string }) {
  const total = partes.reduce((s, p) => s + p.v, 0) || 1;
  const R = 52, C = 2 * Math.PI * R;
  let acc = 0;
  return (
    <div className="rs-dn">
      <div className="rs-dn-g">
        <svg viewBox="0 0 140 140" aria-hidden>
          <circle cx="70" cy="70" r={R} fill="none" stroke="#F3F1EC" strokeWidth="18" />
          {partes.map((p) => {
            const l = (p.v / total) * C, gap = partes.length > 1 ? Math.min(3, l / 3) : 0;
            const el = <circle key={p.k} cx="70" cy="70" r={R} fill="none" stroke={p.color} strokeWidth="18" strokeDasharray={`${Math.max(0, l - gap)} ${C}`} strokeDashoffset={-acc} transform="rotate(-90 70 70)" />;
            acc += l; return el;
          })}
        </svg>
        <div className="rs-dn-c"><b>{centro}</b><small>{sub}</small></div>
      </div>
      <ul className="rs-lg">{partes.map((p) => (
        <li key={p.k}><i style={{ background: p.color }} /><span>{p.label}{p.sub && <small>{p.sub}</small>}</span><b>{pc(p.v, total)}%</b></li>
      ))}</ul>
    </div>
  );
}

/** Barra 100 % segmentada con su leyenda (medios de pago, participación de sucursales). */
function Segmentos({ partes, fmtV = fmt }: { partes: Parte[]; fmtV?: (n: number) => string }) {
  const total = partes.reduce((s, p) => s + p.v, 0) || 1;
  return (<>
    <div className="rs-seg">{partes.map((p) => <i key={p.k} style={{ width: `${(p.v / total) * 100}%`, background: p.color }} title={`${p.label}: ${fmtV(p.v)} (${pc(p.v, total)}%)`} />)}</div>
    <ul className="rs-lg rs-lg2">{partes.map((p) => (
      <li key={p.k}><i style={{ background: p.color }} /><span>{p.label}{p.sub && <small>{p.sub}</small>}</span><b>{fmtV(p.v)}</b><em>{pc(p.v, total)}%</em></li>
    ))}</ul>
  </>);
}

/** Agrupa en los 5 primeros + «Otros» (los colores siguen a cada elemento, no a su lugar). */
function top5<T>(xs: T[], v: (x: T) => number, label: (x: T) => string, key: (x: T) => string, otros = "Otros"): Parte[] {
  const orden = xs.filter((x) => v(x) > 0).sort((a, b) => v(b) - v(a));
  const partes: Parte[] = orden.slice(0, 5).map((x, i) => ({ k: key(x), label: label(x), v: v(x), color: CAT[i] }));
  const resto = orden.slice(5).reduce((s, x) => s + v(x), 0);
  if (resto > 0) partes.push({ k: "_otros", label: otros, v: resto, color: OTRAS });
  return partes;
}

// ── Conclusiones automáticas ─────────────────────────────────────────────────────────────────────────
// Cada idea: etiqueta corta (k), el dato grande (v) y una línea de contexto (s). Diseño A (dueño, dic 2026).
type Idea = { i: React.ReactNode; k: string; v: React.ReactNode; s: React.ReactNode; tono?: "up" | "dn" };
function ideas(c: Ctx, data: Reporte): Idea[] {
  const a = data.actual, b = data.comparar, out: Idea[] = [];
  const dias = a.dias.filter((d) => d.ymd <= c.hoy && d.ventas > 0);
  if (dias.length > 1) {
    const m = dias.reduce((x, y) => (y.ventas > x.ventas ? y : x));
    out.push({ i: <Trophy />, k: "Mejor día", v: diaSem(m.ymd), s: <>{fmt(m.ventas)} en {num(m.pedidos)} pedidos</> });
  }
  const hs = a.horas.filter((h) => h.ventas > 0);
  if (hs.length > 2 && a.ventas > 0) {
    const h = hs.reduce((x, y) => (y.ventas > x.ventas ? y : x));
    out.push({ i: <Clock />, k: "Hora fuerte", v: `${HORA(h.hora)}–${HORA((h.hora + 1) % 24)}`, s: <>ahí entra el {pc(h.ventas, a.ventas)}% de la venta</> });
  }
  if (data.sucursales && data.sucursales.length > 1) {
    const s = [...data.sucursales].sort((x, y) => y.ventas - x.ventas)[0];
    if (s && a.ventas > 0) out.push({ i: <Store />, k: "Sucursal que más vende", v: c.nombres[s.id] || "Una sucursal", s: <>aporta el {pc(s.ventas, a.ventas)}% de la venta total</> });
    const cre = data.sucursales.filter((x) => x.comparar && x.comparar.ventas > 0).map((x) => ({ x, p: pct(x.ventas, x.comparar!.ventas) as number })).sort((p, q) => p.p - q.p);
    const peor = cre[0];
    if (peor && peor.p <= -10) out.push({ i: <TrendingUp />, tono: "dn", k: "Para revisar", v: c.nombres[peor.x.id] || "Una sucursal", s: <><span className="rs-dn">▼ {Math.abs(peor.p)}%</span> vs. {c.cmpNombre?.toLowerCase() || "antes"}</> });
  }
  const top = [...a.platos].sort((x, y) => y.venta - x.venta)[0];
  if (top && top.venta > 0) out.push({ i: <Utensils />, k: "Producto estrella", v: top.name, s: <>{fmt(top.venta)} · {num(Math.round(top.qty))} vendidos</> });
  const tk = a.pedidos ? a.ventas / a.pedidos : 0, tkb = b && b.pedidos ? b.ventas / b.pedidos : 0;
  const ptk = tkb ? (pct(tk, tkb) as number) : null;
  if (ptk != null && Math.abs(ptk) >= 5) out.push({ i: <Wallet />, tono: ptk > 0 ? "up" : "dn", k: "Ticket promedio", v: fmt(tk), s: <><span className={ptk > 0 ? "rs-up" : "rs-dn"}>{ptk > 0 ? "▲" : "▼"} {Math.abs(ptk)}%</span> vs. {c.cmpNombre?.toLowerCase() || "antes"}</> });
  const cl = data.clientes;
  if (cl && cl.compradores > 4) out.push({ i: <Heart />, k: "Clientes que vuelven", v: `${pc(cl.vuelven, cl.compradores)}%`, s: <>ya habían comprado antes · {num(cl.nuevos)} nuevos</> });
  return out.slice(0, 4);
}

// ── Resumen ──────────────────────────────────────────────────────────────────────────────────────────
type Tiempo = { mostrar: boolean; pedidos?: number; promedio?: number | null; prometido?: number | null; pctATiempo?: number | null; despacho?: { monto: number; pedidos: number } };

/** Tiempo total de entrega: desde que entra el pedido de delivery hasta que se marca entregado. */
function TiempoEntrega({ t, ir }: { t: Tiempo; ir: () => void }) {
  const p = t.pctATiempo;
  const color = p == null ? "#A8A29E" : p >= 80 ? "#0E9384" : p >= 60 ? "#D97706" : "#DC2626";
  const dif = t.promedio != null && t.prometido != null ? t.promedio - t.prometido : null;
  const des = t.despacho; // lo que pagaron los clientes por el despacho en el período
  return (
    <div className="q-box rs-b rs-te">
      <div className="rs-bt"><b><Bike />Delivery</b><button className="rs-ver" onClick={ir}>Tiempos <ArrowRight /></button></div>
      {!t.pedidos ? <p className="rs-vac">Sin repartos entregados en este período. Se mide desde que entra el pedido hasta que se marca entregado.{des && des.monto > 0 ? <> Cobrado en despacho: <b>{fmt(des.monto)}</b> en {num(des.pedidos)} pedidos.</> : null}</p> : (
        <div className="rs-te-g">
          <div className="rs-te-big"><small>Promedio, de que entra a que se entrega</small><b>{t.promedio} <span>min</span></b>
            {dif != null && <em style={{ color: dif > 0 ? "#DC2626" : "#0E9384" }}>{dif > 0 ? `${dif} min sobre lo prometido` : dif < 0 ? `${-dif} min bajo lo prometido` : "justo lo prometido"}</em>}</div>
          <div><small>Prometido al cliente</small><b>{t.prometido != null ? `${t.prometido} min` : "—"}</b></div>
          <div><small>Deliveries medidos</small><b>{num(t.pedidos)}</b></div>
          <div className="rs-te-des"><small>Cobrado en despacho</small><b>{fmt(des?.monto || 0)}</b>
            {des && des.pedidos > 0 && <em>{num(des.pedidos)} pedidos · {fmt(Math.round(des.monto / des.pedidos))} c/u</em>}</div>
          <div className="rs-te-pct"><small>Llegaron a tiempo</small><b style={{ color }}>{p != null ? `${p}%` : "—"}</b>
            <span className="rs-te-bar"><i style={{ width: `${p ?? 0}%`, background: color }} /></span></div>
        </div>
      )}
    </div>
  );
}

export function ResumenTab({ c }: { c: Ctx }) {
  const { data, error } = useReporte(c, true);
  const menu = useMenuRep(c);
  const tienda = useJson<TiendaRep>(c.mods.tienda ? `/api/panel/reportes-v2/modulos?${qSuc(c)}&que=tienda&from=${c.r.from}&to=${c.r.to}` : null);
  // Tiempo de entrega (dic 2026): una o varias sucursales; la API dice si se muestra (repartidores propios o Delifast).
  const tiempo = useJson<Tiempo>(`/api/panel/inicio/tiempo?${c.ids ? `ids=${c.ids.join(",")}` : `restaurantId=${c.rid}`}&from=${c.r.from}&to=${c.r.to}`);
  const loy = useJson<LoyRep>(c.mods.loyalty && !c.ids ? `/api/panel/reportes-v2/modulos?restaurantId=${c.rid}&que=loyalty&from=${c.r.from}&to=${c.r.to}` : null);
  const lista = useMemo(() => (data ? ideas(c, data) : []), [data]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!data) return <Cargando error={error} />;
  const a = data.actual, b = data.comparar, tb = totales(b), ca = data.compararAhora || null;
  const base = ca ? { ventas: ca.ventas, pedidos: ca.pedidos } : tb ? { ventas: tb.ventas, pedidos: tb.pedidos } : null;
  const unDia = c.r.from === c.r.to;
  const cn = c.cmpNombre?.toLowerCase();
  const multi = !!(c.ids && data.sucursales && data.sucursales.length > 1);
  const ticket = a.pedidos ? a.ventas / a.pedidos : 0;
  const faltan = a.dias.filter((d) => d.ymd > c.hoy).length;

  // Curva: por hora (un día) o por día.
  const puntos: Punto[] = unDia ? (() => {
    const con = a.horas.filter((h) => h.ventas > 0 || (b?.horas.find((x) => x.hora === h.hora)?.ventas || 0) > 0).map((h) => h.hora);
    if (!con.length) return [];
    const ini = Math.min(...con), fin = Math.max(...con);
    return Array.from({ length: fin - ini + 1 }, (_, i) => {
      const hh = ini + i, h = a.horas.find((x) => x.hora === hh), hb = b?.horas.find((x) => x.hora === hh);
      return { k: String(hh), label: `${hh}h`, v: h?.ventas || 0, c: b ? hb?.ventas || 0 : null,
        tip: <><b>{HORA(hh)} · {fmt(h?.ventas || 0)}</b><span>{num(h?.pedidos || 0)} pedidos{b ? ` · ${cn} ${fmt(hb?.ventas || 0)}` : ""}</span></> };
    });
  })() : a.dias.map((d, i) => ({ d, i })).filter(({ d }) => d.ymd <= c.hoy).map(({ d, i }) => {
    const cd = b?.dias[i];
    return { k: d.ymd, label: a.dias.length > 7 ? diaCorto(d.ymd).replace(/ \w+$/, (m) => m) : diaSem(d.ymd), v: d.ventas, c: cd ? cd.ventas : null,
      tip: <><b>{diaSem(d.ymd)} · {fmt(d.ventas)}</b><span>{num(d.pedidos)} pedidos{cd ? ` · ${cn} ${fmt(cd.ventas)}` : ""}</span></> };
  });

  const kpis = [
    { l: "Pedidos", v: num(a.pedidos), d: <Delta a={a.pedidos} b={base?.pedidos} /> },
    { l: "Ticket promedio", v: a.pedidos ? fmt(ticket) : "—", d: <Delta a={ticket} b={tb?.ticket} /> },
    { l: "Clientes nuevos", v: data.clientes ? num(data.clientes.nuevos) : "—", d: data.clientes && data.clientes.compradores ? <span className="rs-mu">{pc(data.clientes.vuelven, data.clientes.compradores)}% vuelve</span> : null },
    { l: "Propinas", v: fmt(a.propinas), d: <Delta a={a.propinas} b={b?.propinas} /> },
  ];

  const canales = top5(a.canales, (x) => x.ventas, (x) => x.label, (x) => x.key).map((p) => {
    const ch = a.canales.find((x) => x.key === p.k); return { ...p, sub: ch ? `${num(ch.pedidos)} pedidos` : undefined };
  });
  const pagos = top5(a.pagos, (x) => x.monto, (x) => x.label, (x) => x.label).map((p) => {
    const pg = a.pagos.find((x) => x.label === p.k); return { ...p, sub: pg ? `${num(pg.pedidos)} pedidos` : undefined };
  });
  const platos = [...a.platos].sort((x, y) => y.venta - x.venta).slice(0, 5);
  const maxPl = Math.max(1, ...platos.map((p) => p.venta));
  const vacio = a.pedidos === 0;

  return (<>
    <RsStyles />
    {/* Hero */}
    <div className="q-box rs-hero">
      <div className="rs-hh">
        <div>
          <small>{c.r.to >= c.hoy ? `Ventas ${c.r.nombre.toLowerCase()} · hasta ahora` : `Vendiste ${c.r.nombre.toLowerCase()}`}{c.canalTxt}{multi ? ` · ${data.sucursales!.length} sucursales` : ""}</small>
          <b>{fmt(a.ventas)}</b>
          <p><Delta a={a.ventas} b={base?.ventas} />{base && cn ? <span className="rs-mu"> {fmt(base.ventas)} {cn}{ca ? " a esta hora" : ""}</span> : null}{faltan > 0 && <span className="rs-mu"> · faltan {faltan} {faltan === 1 ? "día" : "días"}</span>}</p>
        </div>
        {puntos.length > 1 && (
          <div className="rs-lgh"><span><i className="a" />{c.r.nombre}</span>{b && cn && <span><i className="b" />{c.cmpNombre}</span>}</div>
        )}
      </div>
      {puntos.length > 1 ? <Curva puntos={puntos} aria={unDia ? "Ventas por hora" : "Ventas por día"} /> : <div className="rs-sp" />}
      <div className="rs-k4">{kpis.map((k) => <div key={k.l}><small>{k.l}</small><b>{k.v}</b>{k.d || <span className="rs-mu">&nbsp;</span>}</div>)}</div>
    </div>

    {tiempo.data?.mostrar && <TiempoEntrega t={tiempo.data} ir={() => c.ir("tiempos")} />}

    {lista.length > 0 && (
      <div className="q-box rs-ideas">
        <div className="rs-ti"><Lightbulb /><b>Lo que tienes que saber</b></div>
        <ul>{lista.map((x, i) => <li key={i} className={x.tono || ""}><span className="rs-ik"><span className="rs-ic">{x.i}</span>{x.k}</span><b title={typeof x.v === "string" ? x.v : undefined}>{x.v}</b><small>{x.s}</small></li>)}</ul>
      </div>
    )}

    {multi && <Sucursales c={c} data={data} />}

    {!vacio && (<>
      <div className="rs-g2">
        <div className="q-box rs-b">
          <div className="rs-bt"><b>{unDia ? "Cuándo vendiste" : "A qué hora vendes"}</b><button className="rs-ver" onClick={() => c.ir("ventas")}>Ventas <ArrowRight /></button></div>
          <HorasMini a={a} />
        </div>
        <div className="q-box rs-b">
          <div className="rs-bt"><b>Por canal</b><button className="rs-ver" onClick={() => c.ir("ventas")}>Ventas <ArrowRight /></button></div>
          {canales.length ? <Dona partes={canales} centro={num(a.pedidos)} sub="pedidos" /> : <p className="rs-vac">Sin ventas por canal.</p>}
        </div>
      </div>
      <div className="rs-g2">
        <div className="q-box rs-b">
          <div className="rs-bt"><b>Lo más vendido</b><button className="rs-ver" onClick={() => c.ir("platos")}>Productos <ArrowRight /></button></div>
          {platos.length ? <ol className="rs-top">{platos.map((p, i) => (
            <li key={p.name}><div><span className="rs-tn"><b>{p.name}</b><em>{fmt(p.venta)}</em></span><span className="rs-tb"><i style={{ width: `${(p.venta / maxPl) * 100}%` }} /></span><small>{num(Math.round(p.qty))} vendidos · {pc(p.venta, a.ventas)}% de la venta</small></div></li>
          ))}</ol> : <p className="rs-vac">Sin productos vendidos.</p>}
        </div>
        <div className="q-box rs-b">
          <div className="rs-bt"><b>Cómo te pagaron</b></div>
          {pagos.length ? <Segmentos partes={pagos} /> : <p className="rs-vac">Sin pagos registrados.</p>}
        </div>
      </div>
    </>)}

    <Modulos c={c} data={data} menu={menu.data} tienda={tienda.data} loy={loy.data} />
  </>);
}

/** Ventas por hora del período (suma de todos los días), con la hora fuerte marcada. */
function HorasMini({ a }: { a: Agg }) {
  const con = a.horas.filter((h) => h.ventas > 0);
  if (!con.length) return <p className="rs-vac">Sin ventas con hora registrada.</p>;
  const ini = Math.min(...con.map((h) => h.hora)), fin = Math.max(...con.map((h) => h.hora));
  const max = Math.max(...con.map((h) => h.ventas));
  return <Barras aria="Ventas por hora" alto={150} fmtEje={miles} data={Array.from({ length: fin - ini + 1 }, (_, i) => {
    const hh = ini + i, h = a.horas.find((x) => x.hora === hh);
    const v = h?.ventas || 0;
    return { k: String(hh), label: `${hh}`, v, valor: v === max ? miles(v) : "", tip: <><b>{HORA(hh)} · {fmt(v)}</b><br />{num(h?.pedidos || 0)} pedidos · {pc(v, a.ventas)}% del total</> };
  })} />;
}

// ── Varias sucursales ────────────────────────────────────────────────────────────────────────────────
function Sucursales({ c, data }: { c: Ctx; data: Reporte }) {
  const ss = [...(data.sucursales || [])].sort((x, y) => y.ventas - x.ventas);
  const total = ss.reduce((s, x) => s + x.ventas, 0);
  const color = new Map(ss.map((s, i) => [s.id, i < 5 ? CAT[i] : OTRAS]));
  const partes: Parte[] = ss.map((s) => ({ k: s.id, label: c.nombres[s.id] || "Sucursal", v: s.ventas, color: color.get(s.id)! }));
  const crec = ss.filter((s) => s.comparar && s.comparar.ventas > 0).map((s) => ({ id: s.id, p: pct(s.ventas, s.comparar!.ventas) as number })).sort((x, y) => y.p - x.p)[0];
  const tk = ss.filter((s) => s.pedidos > 0).map((s) => ({ id: s.id, t: s.ventas / s.pedidos })).sort((x, y) => y.t - x.t)[0];
  const premios = new Map<string, string[]>();
  const dar = (id: string | undefined, t: string) => { if (id) premios.set(id, [...(premios.get(id) || []), t]); };
  if (ss[0]?.ventas > 0) dar(ss[0].id, "🏆 La que más vende");
  if (crec && crec.p > 0) dar(crec.id, "📈 La que más creció");
  if (tk && ss.length > 2) dar(tk.id, "💰 Mejor ticket");
  return (
    <div className="q-box rs-suc">
      <div className="rs-bt"><b>Tus sucursales</b><span className="rs-mu">cuánto aporta cada una</span></div>
      {total > 0 && <div className="rs-seg rs-seg-l">{partes.map((p) => <i key={p.k} style={{ width: `${(p.v / total) * 100}%`, background: p.color }} title={`${p.label}: ${fmt(p.v)}`}>{p.v / total >= 0.12 && <span>{pc(p.v, total)}%</span>}</i>)}</div>}
      <div className="rs-scs">{ss.map((s) => {
        const tkt = s.pedidos ? s.ventas / s.pedidos : 0;
        return (
          <div key={s.id} className="rs-sc">
            <div className="rs-sc-h"><i style={{ background: color.get(s.id) }} /><b>{c.nombres[s.id] || "Sucursal"}</b><em>{pc1(s.ventas, total)}%</em></div>
            <strong>{fmt(s.ventas)}</strong>
            <span className="rs-sc-d">{s.comparar && s.comparar.ventas > 0 ? <><Delta a={s.ventas} b={s.comparar.ventas} /> <span className="rs-mu">vs {c.cmpNombre?.toLowerCase()}</span></> : <span className="rs-mu">sin comparación</span>}</span>
            <div className="rs-sc-m"><span><small>Pedidos</small>{num(s.pedidos)}</span><span><small>Ticket</small>{s.pedidos ? fmt(tkt) : "—"}</span></div>
            {premios.get(s.id)?.map((t) => <span key={t} className="rs-pr">{t}</span>)}
          </div>
        );
      })}</div>
    </div>
  );
}

// ── Accesos a cada reporte con su dato clave ─────────────────────────────────────────────────────────
function Modulos({ c, data, menu, tienda, loy }: { c: Ctx; data: Reporte; menu: { visitas: number; miraron: number; resenas?: { promedio: number; n: number } | null } | null; tienda: TiendaRep | null; loy: LoyRep | null }) {
  const a = data.actual, b = data.comparar, cl = data.clientes;
  const top = [...a.platos].sort((x, y) => y.qty - x.qty)[0];
  const minTxt = (n: number | null) => (n == null ? "—" : `${n} min`);
  const t = tienda, l = loy;
  const nota = (x: { promedio: number; n: number } | null | undefined, uno: string, varios: string, nada: string) => x
    ? { v: `★ ${x.promedio.toFixed(1).replace(".", ",")}`, s: `${num(x.n)} ${x.n === 1 ? uno : varios} en el período` }
    : { v: "Sin notas", s: nada };
  const enc = nota(t?.satisfaccion, "respuesta", "respuestas", "nadie respondió en este período");
  const res = nota(menu?.resenas, "reseña", "reseñas", "sin reseñas en este período");
  const tarjetas: { k: string; t: string; i: React.ReactNode; v: string; s: string; tone?: "up" | "dn"; show: boolean; href?: string }[] = [
    { k: "platos", t: "Productos", i: <Package />, v: top?.name || "Sin ventas", s: top ? `el más pedido · ${num(Math.round(top.qty))}` : "en este período", show: true },
    { k: "clientes", t: "Clientes", i: <Users />, v: cl ? `${num(cl.nuevos)} nuevos` : "…", s: cl && cl.compradores ? `${pc(cl.vuelven, cl.compradores)}% vuelve` : "sin compradores identificados", show: true },
    { k: "delivery", t: "Delivery", i: <Bike />, v: minTxt(a.delivery.prom), s: a.delivery.prom == null ? "sin entregas registradas" : b?.delivery.prom != null ? `promedio · ${Math.abs(a.delivery.prom - b.delivery.prom)} min más ${a.delivery.prom > b.delivery.prom ? "lento" : "rápido"}` : "tiempo promedio", tone: a.delivery.prom != null && b?.delivery.prom != null && a.delivery.prom > b.delivery.prom ? "dn" : undefined, show: c.mods.delivery },
    { k: "mesas", t: "Mesas", i: <Utensils />, v: `${num(a.mesa.mesas)} mesas`, s: a.mesa.porPersona ? `${fmt(a.mesa.porPersona)} por persona` : "sin comensales registrados", show: c.mods.pos },
    { k: "menu", t: "Menú digital", i: <BookOpen />, v: menu ? `${num(menu.visitas)} escaneos` : "…", s: menu && menu.visitas ? `${pc(menu.miraron, menu.visitas)}% abre un plato` : "sin visitas", show: true },
    { k: "tienda", t: "Tienda online", i: <ShoppingBag />, v: t ? `${t.embudo[0].n ? (Math.round((t.embudo[4].n / t.embudo[0].n) * 1000) / 10).toLocaleString("es-CL") : 0}% compra` : "…", s: "de cada 100 visitas", show: c.mods.tienda },
    // Recuperación (dic 2026): ya no es pestaña de Reportes; la tarjeta lleva a Tienda online › Recuperación.
    { k: "recuperacion", href: "/panel/ecommerce/recuperacion", t: "Recuperación", i: <RotateCcw />, v: t?.recuperacion ? `${num(t!.recuperacion!.volvieron)} volvieron` : "Ver resultados", s: t?.recuperacion ? `de ${num(t!.recuperacion!.enviados)} contactados` : "clientes que dejaron de venir", show: c.mods.tienda && !c.ids },
    // Notas de la Encuesta de satisfacción (Tienda online) y de las Reseñas de la carta (Menú digital), dic 2026.
    // Llevan a sus páginas, que son de la sucursal elegida: por eso no salen al ver varias juntas.
    { k: "encuesta", t: "Encuesta de satisfacción", i: <Star />, v: t ? enc.v : "…", s: t ? enc.s : "", show: c.mods.tienda && !c.ids, href: "/panel/ecommerce/encuesta" },
    { k: "resenas", t: "Reseñas de la carta", i: <MessageSquare />, v: menu ? res.v : "…", s: menu ? res.s : "", show: !c.ids, href: "/panel/pagina-links/resenas" },
    { k: "loyalty", t: "Loyalty", i: <Gift />, v: l ? `${num(l.miembros || 0)} miembros` : "…", s: l?.miembro && l.noMiembro && l.noMiembro.gasto ? `gastan ${Math.abs(pct(l.miembro.gasto, l.noMiembro.gasto) || 0)}% ${l.miembro.gasto >= l.noMiembro.gasto ? "más" : "menos"}` : "sin compras de miembros", tone: l?.miembro && l.noMiembro && l.miembro.gasto > l.noMiembro.gasto ? "up" : undefined, show: c.mods.loyalty },
    { k: "finanzas", t: "Finanzas", i: <CreditCard />, v: "Sin costos", s: "falta cargar recetas y gastos", show: !c.ids },
  ];
  return (<>
    <div className="rs-eb">Explora cada reporte</div>
    <div className="rs-mods">{tarjetas.filter((x) => x.show).map((x) => (
      <button key={x.k} className="rs-mod" onClick={() => (x.href ? (window.location.href = x.href) : c.ir(x.k))}>
        <span className="rs-mi">{x.i}</span>
        <span className="rs-mt"><small>{x.t}</small><b>{x.v}</b><span className={x.tone ? `q-rp-dl ${x.tone}` : ""}>{x.s}</span></span>
        <ArrowRight className="rs-ma" />
      </button>
    ))}</div>
  </>);
}

/** CSS de la curva (también la usa Reportes › Ventas con rangos largos). */
export const CURVA_CSS = `
    .rs-cv{position:relative;height:170px;margin:16px 0 26px}
    .rs-cv svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
    .rs-cv-hit{position:absolute;inset:0;cursor:crosshair;touch-action:pan-y}
    .rs-cv-x{position:absolute;top:0;bottom:0;width:1px;background:#D6D3CE;pointer-events:none}
    .rs-cv-p{position:absolute;width:10px;height:10px;margin:-5px 0 0 -5px;border-radius:50%;background:#F5A300;box-shadow:0 0 0 3px #fff,0 1px 4px rgba(41,37,36,.3);pointer-events:none}
    .rs-cv-tip{position:absolute;transform:translate(-50%,14px);background:#fff;border:1px solid var(--line);border-radius:10px;padding:7px 10px;font-size:12px;white-space:nowrap;box-shadow:0 8px 24px rgba(41,37,36,.14);pointer-events:none;z-index:3}
    .rs-cv-tip.ini{transform:translate(-12px,14px)}.rs-cv-tip.fin{transform:translate(calc(-100% + 12px),14px)}
    .rs-cv-tip b{display:block;color:#292524}.rs-cv-tip span{color:var(--ink3)}
    .rs-cv-ax{position:absolute;left:0;right:0;bottom:-22px;height:16px}.rs-cv-ax em{position:absolute;transform:translateX(-50%);font:500 11px var(--mono,inherit);color:var(--mute);font-style:normal;white-space:nowrap}
    @media(max-width:700px){.rs-cv{height:140px}}
`;
function RsStyles() {
  return <style>{CURVA_CSS + `
    .rs-mu{color:var(--ink3);font-weight:500}
    .rs-hero{padding:22px 22px 0;margin-bottom:12px;overflow:hidden}
    .rs-hh{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;flex-wrap:wrap}
    .rs-hh small{display:block;font-size:13px;color:var(--ink3);font-weight:500}
    .rs-hh>div>b{display:block;font-size:40px;line-height:1.1;font-weight:800;letter-spacing:-1px;color:#292524;margin:4px 0 6px}
    .rs-hh p{margin:0;font-size:13.5px}
    .rs-lgh{display:flex;gap:14px;font-size:12px;color:var(--ink3);padding-top:4px}.rs-lgh span{display:inline-flex;align-items:center;gap:6px}
    .rs-lgh i{display:inline-block;width:16px;height:0;border-top:2.5px solid #F5A300}.rs-lgh i.b{border-top:2px dashed #A8A29E}
    .rs-sp{height:14px}
    .rs-te{margin-bottom:16px}.rs-te .rs-bt b{display:inline-flex;align-items:center;gap:7px}.rs-te .rs-bt b svg{width:17px;height:17px;color:#0E9384}
    .rs-te-g{display:grid;grid-template-columns:1.3fr 1fr 1fr 1.1fr 1.1fr;gap:0;margin-top:6px}.rs-te-des em{display:block;font-style:normal;font-size:12px;color:var(--ink3)}
    .rs-te-g>div{padding:4px 18px;border-left:1px solid var(--line);min-width:0}.rs-te-g>div:first-child{border-left:0;padding-left:0}
    .rs-te-g small{display:block;font-size:12px;color:var(--ink3)}.rs-te-g b{display:block;font-size:22px;font-weight:700;color:#292524;margin:3px 0 2px}
    .rs-te-big b{font-size:30px;letter-spacing:-.02em}.rs-te-big b span{font-size:16px;font-weight:600;color:var(--ink3)}.rs-te-big em{font-style:normal;font-size:12.5px;font-weight:600}
    .rs-te-bar{display:block;height:7px;border-radius:99px;background:#F1EFEA;overflow:hidden;margin-top:6px}.rs-te-bar i{display:block;height:100%;border-radius:99px}
    .rs-k4{display:grid;grid-template-columns:repeat(4,1fr);margin:0 -22px;border-top:1px solid var(--line)}
    .rs-k4>div{padding:14px 22px;border-left:1px solid var(--line)}.rs-k4>div:first-child{border-left:0}
    .rs-k4 small{display:block;font-size:12px;color:var(--ink3)}.rs-k4 b{display:block;font-size:20px;font-weight:700;color:#292524;margin:2px 0}
    .rs-k4 .q-rp-dl,.rs-k4 .rs-mu{font-size:12px}
    .rs-ideas{padding:16px 18px 18px;margin-bottom:12px}
    .rs-ti{display:flex;align-items:center;gap:8px;margin-bottom:12px}.rs-ti svg{width:17px;height:17px;color:#A86E00}.rs-ti b{font-size:14.5px;color:#292524}
    .rs-ideas ul{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px}
    .rs-ideas li{display:flex;flex-direction:column;gap:6px;min-width:0;background:#FCFBF9;border:1px solid var(--line);border-radius:14px;padding:14px}
    .rs-ik{display:flex;align-items:center;gap:7px;font-size:11.5px;font-weight:600;color:var(--ink3);text-transform:uppercase;letter-spacing:.05em}
    .rs-ideas li>b{font-size:21px;font-weight:800;letter-spacing:-.02em;color:var(--ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .rs-ideas li>small{font-size:12.5px;color:var(--ink3);line-height:1.4}
    .rs-ic{width:24px;height:24px;border-radius:8px;background:#FFF1D1;color:#A86E00;display:grid;place-items:center;flex:none}.rs-ic svg{width:13px;height:13px}
    .rs-ideas li.up .rs-ic{background:#ECFDF3;color:#15803D}.rs-ideas li.dn .rs-ic{background:#FEF2F2;color:#B91C1C}
    .rs-up{color:#15803D;font-weight:700}.rs-dn{color:#B91C1C;font-weight:700}
    .rs-g2{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:12px}
    .rs-b{padding:16px 18px;min-width:0}.rs-b .q-rp-ch{margin-bottom:30px}
    .rs-bt{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px}.rs-bt b{font-size:14.5px;color:#292524}.rs-bt .rs-mu{font-size:12.5px}
    .rs-ver{display:inline-flex;align-items:center;gap:4px;border:0;background:none;color:#B45309;font:600 12.5px inherit;cursor:pointer;padding:0}.rs-ver svg{width:13px;height:13px}
    .rs-vac{color:var(--ink3);font-size:13px;margin:8px 0}
    .rs-dn{display:flex;align-items:center;gap:20px}
    .rs-dn-g{position:relative;width:140px;height:140px;flex:none}.rs-dn-g svg{width:100%;height:100%}
    .rs-dn-c{position:absolute;inset:0;display:grid;place-content:center;text-align:center}.rs-dn-c b{font-size:22px;color:#292524;line-height:1}.rs-dn-c small{font-size:11.5px;color:var(--ink3)}
    .rs-lg{list-style:none;margin:0;padding:0;flex:1;min-width:0;display:grid;gap:9px}
    .rs-lg li{display:flex;align-items:center;gap:9px;font-size:13px}
    .rs-lg i{width:10px;height:10px;border-radius:3px;flex:none}
    .rs-lg span{flex:1;min-width:0;color:var(--ink2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.rs-lg small{display:block;font-size:11.5px;color:var(--mute)}
    .rs-lg b{color:#292524;font-weight:700}.rs-lg em{font-style:normal;color:var(--ink3);font-size:12px;width:38px;text-align:right}
    .rs-lg2{margin-top:14px}
    .rs-seg{display:flex;height:14px;border-radius:999px;overflow:hidden;gap:2px;background:#fff}.rs-seg i{display:block;height:100%;min-width:3px}
    .rs-seg-l{height:30px;border-radius:10px;margin-bottom:14px}.rs-seg-l i{display:grid;place-items:center}.rs-seg-l span{font-size:11.5px;font-weight:700;color:#fff;text-shadow:0 1px 2px rgba(0,0,0,.2)}
    .rs-top{list-style:none;margin:0;padding:0;display:grid;gap:12px}
    .rs-top li{display:flex;gap:12px;align-items:flex-start}.rs-top li>div{flex:1;min-width:0}
    .rs-tn{display:flex;justify-content:space-between;gap:10px;font-size:13.5px}.rs-tn b{font-weight:600;color:#292524;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.rs-tn em{font-style:normal;font-weight:700;color:#292524;white-space:nowrap}
    .rs-tb{display:block;height:6px;border-radius:9px;background:#F3F1EC;margin:6px 0 4px;overflow:hidden}.rs-tb i{display:block;height:100%;border-radius:9px;background:#FEAC01}
    .rs-top small{font-size:11.5px;color:var(--mute)}
    .rs-suc{padding:16px 18px;margin-bottom:12px}
    .rs-scs{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:10px}
    .rs-sc{border:1px solid var(--line);border-radius:12px;padding:12px 14px;background:#FCFBF9;display:flex;flex-direction:column;gap:2px}
    .rs-sc-h{display:flex;align-items:center;gap:8px;font-size:13px}.rs-sc-h i{width:10px;height:10px;border-radius:3px;flex:none}
    .rs-sc-h b{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#292524;font-weight:600}.rs-sc-h em{font-style:normal;font-size:12px;color:var(--ink3);font-weight:600}
    .rs-sc strong{font-size:22px;font-weight:800;color:#292524;margin-top:6px;letter-spacing:-.3px}
    .rs-sc-d{font-size:12px}
    .rs-sc-m{display:flex;gap:16px;margin-top:8px;padding-top:8px;border-top:1px dashed var(--line);font-size:13px;font-weight:600;color:#292524}.rs-sc-m small{display:block;font-size:11px;color:var(--mute);font-weight:500}
    .rs-pr{align-self:flex-start;margin-top:8px;font-size:11.5px;font-weight:600;color:#92400E;background:#FFF4D6;border-radius:999px;padding:3px 9px}
    .rs-eb{font:600 11px var(--mono,inherit);letter-spacing:.06em;text-transform:uppercase;color:var(--mute);margin:20px 2px 10px}
    .rs-mods{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:10px}
    .rs-mod{display:flex;align-items:center;gap:12px;text-align:left;background:#fff!important;border:1px solid var(--line)!important;border-radius:14px!important;padding:14px;cursor:pointer;font:inherit;color:inherit;transition:border-color .15s,box-shadow .15s}
    .rs-mod:hover{border-color:#FEAC01;box-shadow:0 6px 18px -10px rgba(180,83,9,.4)}
    .rs-mi{width:38px;height:38px;border-radius:11px;background:#FFF4D6;color:#B45309;display:grid;place-items:center;flex:none}.rs-mi svg{width:18px;height:18px}
    .rs-mt{flex:1;min-width:0}.rs-mt small{display:block;font-size:12px;color:var(--ink3)}.rs-mt b{display:block;font-size:15px;color:#292524;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .rs-mt>span{display:block;font-size:12px;color:var(--mute)}
    .rs-ma{width:16px;height:16px;color:#D6D3CE;flex:none}.rs-mod:hover .rs-ma{color:#B45309}
    @media(max-width:760px){
      .rs-hero{padding:18px 16px 0}.rs-hh>div>b{font-size:32px}
      .rs-te-g{grid-template-columns:1fr 1fr;gap:14px 0}.rs-te-g>div{padding:4px 14px}.rs-te-big{grid-column:1/-1;border-left:0!important;padding-left:0!important}.rs-te-g>div:nth-child(2),.rs-te-g>div:nth-child(4){border-left:0;padding-left:0}.rs-te-g>div:nth-child(3),.rs-te-g>div:nth-child(5){border-left:1px solid var(--line);padding-left:14px}
      .rs-k4{grid-template-columns:1fr 1fr;margin:0 -16px}.rs-k4>div{padding:12px 16px}.rs-k4>div:nth-child(3){border-left:0}.rs-k4>div:nth-child(n+3){border-top:1px solid var(--line)}
      .rs-ideas ul{grid-template-columns:1fr 1fr}.rs-ideas li>b{font-size:18px}
      .rs-g2{grid-template-columns:1fr}
      .rs-dn{flex-direction:column;align-items:stretch}.rs-dn-g{align-self:center}
      .rs-cv{height:140px}
    }
  `}</style>;
}
