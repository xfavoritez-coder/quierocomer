"use client";
// Inicio (diseño nuevo, 004 «Inicio, primer ingreso, login y lanzamiento»).
// Dos modos: cuenta recién creada (primeros pasos + ejemplo) y local con ventas.
// Ventas: reporte existente /api/panel/ecommerce/pos-orders/report (hoy hasta esta hora
// vs el mismo día de la semana pasada hasta la misma hora). Avisos: /api/panel/inicio.
import { useEffect, useMemo, useState } from "react";
import { ExternalLink, Check, MessageCircle, Play, ChevronRight } from "lucide-react";
import { useSessionContext } from "@/lib/admin/SessionContext";
import { Box, Btn, V2Styles, fmt } from "@/components/v2/ui";

type Rep = { productSales: number; ordersCount: number; hourly: { hour: number; sales: number; orders: number }[]; channels: { name: string; sales: number; orders: number }[]; products: { name: string; qty: number }[]; dineInStats?: { totalOrders: number } };
type Ini = { atencion: { porAceptar: number; garzon: number; mesasLargas: number; stockBajo: number }; pasos: { datos: boolean; productos: boolean; horarios: boolean; pedidoPrueba: boolean }; conVentas: boolean; slug: string | null };

const TZ = "America/Santiago";
const ymd = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
const hourCl = () => { const h = parseInt(new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "2-digit", hour12: false }).format(new Date()), 10); return h === 24 ? 0 : h; };
const CANAL: Record<string, string> = { Mesa: "Mesas", "Venta rapida": "Venta rápida", Web: "Tienda online", App: "App", Delivery: "Delivery", Retiro: "Retiro" };
const pct = (a: number, b: number) => (b > 0 ? Math.round(((a - b) / b) * 100) : null);

function Delta({ v, unit = "%", vs }: { v: number | null; unit?: string; vs?: string }) {
  if (v === null) return <em className="q-kd">Sin datos de la semana pasada</em>;
  const up = v >= 0;
  return <em className={`q-kd ${up ? "q-up" : "q-dn"}`}>{up ? "▲" : "▼"} {Math.abs(v)}{unit}{vs && <span className="q-kdv"> {vs}</span>}</em>;
}

function Kpis({ items }: { items: { label: string; value: React.ReactNode; d: React.ReactNode; c: string }[] }) {
  return <div className="q-kc">{items.map((k) => <div key={k.label} className="q-k" style={{ ["--c" as string]: k.c }}><small>{k.label}</small><b>{k.value}</b>{k.d}</div>)}</div>;
}

function HourChart({ today, last, dia, nowH }: { today: number[]; last: number[]; dia: string; nowH: number | null }) {
  const hours = useMemo(() => {
    const has = (h: number) => today[h] > 0 || last[h] > 0;
    let a = 11, b = Math.max(nowH ?? 22, 15);
    for (let h = 0; h < 24; h++) if (has(h)) { a = Math.min(a, h); b = Math.max(b, h); }
    return Array.from({ length: b - a + 1 }, (_, i) => a + i);
  }, [today, last, nowH]);
  const max = Math.max(1, ...hours.map((h) => Math.max(today[h], last[h])));
  const step = max > 400000 ? 100000 : max > 200000 ? 50000 : max > 80000 ? 20000 : 10000;
  const top = Math.ceil(max / step) * step;
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step).reverse();
  return (
    <div className="q-bch" role="img" aria-label="Ventas por hora de hoy">
      <div className="q-bgrid">{ticks.map((t) => <div key={t} style={{ bottom: `${(t / top) * 100}%` }}><span>{Math.round(t / 1000)}</span></div>)}</div>
      <div className="q-bcols" style={{ gridTemplateColumns: `repeat(${hours.length},1fr)` }}>
        {hours.map((h) => (
          <div key={h} className="q-bcol" tabIndex={today[h] || last[h] ? 0 : -1}>
            {(today[h] > 0 || last[h] > 0) && <div className="q-btip"><b>{h}:00 · {fmt(today[h])}</b><br />{dia} pasado {fmt(last[h])}</div>}
            {today[h] > 0 ? <i style={{ height: `${(today[h] / top) * 100}%` }} /> : <span className="q-bnd">·</span>}
            <em>{h}{h === nowH && <><br /><b>ahora</b></>}</em>
          </div>
        ))}
      </div>
    </div>
  );
}

function Bars({ rows }: { rows: [string, number][] }) {
  const m = Math.max(1, ...rows.map((r) => r[1]));
  return <div className="q-chb">{rows.map(([n, v]) => <div key={n}><span>{n}</span><span className="q-tr"><i style={{ width: `${(v / m) * 100}%` }} /></span><span className="q-v">{fmt(v)}</span></div>)}</div>;
}
function Top({ rows }: { rows: [string, number][] }) {
  return <>{rows.map(([n, q], i) => <div key={n} className="q-tp"><span className="q-n">{i + 1}</span><span className="q-tn">{n}</span><b>{q}</b></div>)}</>;
}

const PASOS = [
  { k: "datos", t: "Datos de tu restaurante", s: "Nombre, dirección, teléfono e Instagram.", min: "2 min", href: "/panel/mi-restaurante" },
  { k: "productos", t: "Cambia los productos de ejemplo por los tuyos", s: "Sube tu carta o edítala aquí mismo.", min: "10 min", href: "/panel/menus" },
  { k: "horarios", t: "Define tus horarios", s: "Cuándo abres y cuándo recibes pedidos.", min: "2 min", href: "/panel/mi-restaurante" },
  { k: "pedidoPrueba", t: "Haz un pedido de prueba", s: "Para ver cómo le llega a tu cocina.", min: "3 min", href: "/pos" },
] as const;
function avance(ini: Ini) { const done = PASOS.filter((p) => ini.pasos[p.k]).length; return { done, total: PASOS.length, pc: Math.round((done / PASOS.length) * 100) }; }
function Pasos({ ini }: { ini: Ini }) {
  const { done, total } = avance(ini);
  const nx = PASOS.findIndex((p) => !ini.pasos[p.k]);
  return (
    <Box title={`Primeros pasos · ${done} de ${total}`}>
      {PASOS.map((p, i) => {
        const ok = ini.pasos[p.k];
        return (
          <div key={p.k} className={`q-st${ok ? " ok" : ""}`}>
            <span className="q-sc">{ok ? <Check /> : i + 1}</span>
            <span className="q-row-t"><b>{p.t}</b><small>{p.s} · {p.min}</small></span>
            {!ok && <a href={p.href} className={`q-btn ${i === nx ? "q-pri" : "q-ghost"}`}>{i === nx ? "Empezar" : "Ir"}</a>}
          </div>
        );
      })}
    </Box>
  );
}

export default function InicioV2() {
  const session = useSessionContext();
  const rid = session?.selectedRestaurantId;
  const rest = session?.restaurants?.find((r) => r.id === rid);
  const [hoy, setHoy] = useState<Rep | null>(null);
  const [ant, setAnt] = useState<Rep | null>(null);
  const [ini, setIni] = useState<Ini | null>(null);
  const [caja, setCaja] = useState<boolean | null>(null);
  const [nowH, setNowH] = useState<number | null>(null);
  const [fecha, setFecha] = useState({ larga: "", dia: "" });
  const [verPasos, setVerPasos] = useState(false);

  useEffect(() => {
    const now = new Date();
    setNowH(hourCl());
    const larga = now.toLocaleDateString("es-CL", { timeZone: TZ, weekday: "long", day: "numeric", month: "long" });
    setFecha({ larga: larga[0].toUpperCase() + larga.slice(1), dia: now.toLocaleDateString("es-CL", { timeZone: TZ, weekday: "long" }) });
  }, []);

  useEffect(() => {
    if (!rid) return;
    const j = (u: string) => fetch(u).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    const h = hourCl(), t = ymd(new Date()), lw = ymd(new Date(Date.now() - 7 * 864e5));
    setHoy(null); setAnt(null); setIni(null);
    j(`/api/panel/inicio?restaurantId=${rid}`).then((d) => setIni(d && !d.error ? d : { atencion: { porAceptar: 0, garzon: 0, mesasLargas: 0, stockBajo: 0 }, pasos: { datos: false, productos: false, horarios: false, pedidoPrueba: false }, conVentas: true, slug: null }));
    j(`/api/panel/ecommerce/pos-orders/report?restaurantId=${rid}&from=${t}&to=${t}`).then((d) => setHoy(d && !d.error ? d : { productSales: 0, ordersCount: 0, hourly: [], channels: [], products: [] }));
    j(`/api/panel/ecommerce/pos-orders/report?restaurantId=${rid}&from=${lw}&to=${lw}&untilHour=${h}`).then((d) => setAnt(d && !d.error ? d : null));
    if (rest?.posEnabled) j(`/api/pos/cash-status?restaurantId=${rid}`).then((d) => setCaja(typeof d?.open === "boolean" ? d.open : null));
  }, [rid, rest?.posEnabled]);

  const h = new Date().getHours();
  const saludo = h < 12 ? "Buenos días" : h < 20 ? "Buenas tardes" : "Buenas noches";
  const nombre = (session?.name || "").split(" ")[0];
  const slug = ini?.slug || rest?.slug;
  const links: [string, string][] = slug ? [
    ["Tu página", `quierocomer.com/${slug}`],
    ...(rest?.ecommerceEnabled ? [["Tienda online", `quierocomer.com/ecommerce/${slug}`] as [string, string]] : []),
    ["Menú digital", `quierocomer.com/qr/${slug}`],
  ] : [];

  if (session && !rid) return <div className="q"><V2Styles /><h1 className="q-h1">Inicio</h1><p className="q-lead">Elige un local en el selector de arriba para ver su resumen.</p></div>;
  if (!ini || !hoy) return <div className="q"><V2Styles /><Styles /><div className="q-skel" style={{ height: 70, width: 320 }} /><div className="q-kc">{[0, 1, 2, 3].map((i) => <div key={i} className="q-skel" style={{ height: 96 }} />)}</div><div className="q-skel" style={{ height: 260 }} /></div>;

  // ── Cuenta recién creada ──
  if (!ini.conVentas) {
    const { done, pc, total } = avance(ini);
    return (
      <div className="q"><V2Styles /><Styles />
        <div className="q-wel">
          <div className="q-ring" style={{ ["--p" as string]: pc }}><span>{pc}%<small>listo</small></span></div>
          <div style={{ minWidth: 0 }}>
            <span className="q-okp">✓ Cuenta activada</span>
            <h1>¡Bienvenido{nombre ? `, ${nombre}` : ""}!</h1>
            <p className="q-lead">Te faltan {total - done} pasos para empezar a vender con {rest?.name || "tu restaurante"}.</p>
          </div>
        </div>
        <a className="q-tour" href="/panel?recorrido=1"><span className="q-tpl"><Play /></span><span><b>¿Primera vez? Haz el recorrido</b><small>2 minutos, paso a paso, sobre tu propia app</small></span><ChevronRight className="q-tch" /></a>
        <Pasos ini={ini} />
        <div className="q-i2">
          <Box title="Así te ven tus clientes">
            <div className="q-lnk">{links.map(([n, u]) => <a key={n} href={`https://${u}`} target="_blank" rel="noopener noreferrer"><span><b>{n}</b><small>{u}</small></span><ExternalLink /></a>)}</div>
          </Box>
          <Box title="Te ayudamos">
            <p className="q-note" style={{ margin: "0 18px 12px" }}>¿Dudas para partir? Te ayudamos por WhatsApp o en una llamada.</p>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", padding: "0 18px 16px" }}>
              <a className="q-btn q-ghost" href="/panel/ayuda"><MessageCircle />Escríbenos</a>
              <a className="q-btn q-ghost" href="/panel/ayuda">Agendar una llamada</a>
            </div>
          </Box>
        </div>
        <div className="q-ej">
          <div className="q-ejh"><span className="q-ejt">Ejemplo</span><b>Tu negocio de un vistazo</b><small>Así se verá tu Inicio cuando empieces a vender</small></div>
          <Kpis items={[
            { label: "Ventas de hoy", value: fmt(1284500), d: <Delta v={12} vs="vs la semana pasada" />, c: "#16a34a" },
            { label: "Pedidos", value: 86, d: <Delta v={8} unit=" pedidos" />, c: "#DE7C00" },
            { label: "Ticket promedio", value: fmt(14935), d: <Delta v={-3} />, c: "#3b82f6" },
            { label: "Mesas atendidas", value: 31, d: <em className="q-kd">hoy</em>, c: "#8b5cf6" },
          ]} />
          <div className="q-i2">
            <Box title="Ventas por canal"><Bars rows={[["Mesas", 742000], ["Tienda online", 318500], ["Pedidos WhatsApp", 148000], ["Venta rápida", 76000]]} /></Box>
            <Box title="Lo más vendido hoy"><Top rows={[["Tu plato estrella", 24], ["Hamburguesa de la casa", 19], ["Limonada de menta", 12], ["Brownie", 9]]} /></Box>
          </div>
        </div>
      </div>
    );
  }

  // ── Local con ventas ──
  const today = Array.from({ length: 24 }, (_, i) => hoy.hourly?.find((x) => x.hour === i)?.sales || 0);
  const last = Array.from({ length: 24 }, (_, i) => ant?.hourly?.find((x) => x.hour === i)?.sales || 0);
  const tk = hoy.ordersCount ? Math.round(hoy.productSales / hoy.ordersCount) : 0;
  const tkA = ant?.ordersCount ? Math.round(ant.productSales / ant.ordersCount) : 0;
  const dia = fecha.dia ? fecha.dia[0].toUpperCase() + fecha.dia.slice(1) : "Mismo día";
  const a = ini.atencion;
  const att: [string, string, string, string][] = [
    ...(a.porAceptar ? [["#DE7C00", `${a.porAceptar} ${a.porAceptar === 1 ? "pedido online por aceptar" : "pedidos online por aceptar"}`, "/pos", "Ir al POS"] as [string, string, string, string]] : []),
    ...(a.garzon ? [["#DC2626", `${a.garzon} ${a.garzon === 1 ? "mesa llamó al garzón" : "mesas llamaron al garzón"}`, "/panel/garzon", "Ver"] as [string, string, string, string]] : []),
    ...(caja === false ? [["#DC2626", "La caja de hoy no está abierta", "/pos", "Abrir caja"] as [string, string, string, string]] : []),
    ...(a.stockBajo && rest?.bodegaEnabled ? [["#DC2626", `${a.stockBajo} ${a.stockBajo === 1 ? "insumo llegó" : "insumos llegaron"} al mínimo`, "/panel/bodega/por-comprar", "Ver"] as [string, string, string, string]] : []),
    ...(a.mesasLargas ? [["#9A968D", `${a.mesasLargas} ${a.mesasLargas === 1 ? "mesa abierta" : "mesas abiertas"} hace más de 6 h`, "/pos", "Revisar"] as [string, string, string, string]] : []),
  ];
  const faltan = Object.values(ini.pasos).filter((v) => !v).length;
  const canales = (hoy.channels || []).filter((c) => c.sales > 0).map((c) => [CANAL[c.name] || c.name, c.sales] as [string, number]).sort((x, y) => y[1] - x[1]);
  const top = (hoy.products || []).slice(0, 5).map((p) => [p.name, p.qty] as [string, number]);
  const attBox = (
    <Box title="Requiere tu atención" className="q-att">
      {att.length ? att.map(([c, t, href, b]) => <div key={t} className="q-ar"><i style={{ background: c }} /><span>{t}</span><a className="q-btn q-ghost q-sm" href={href}>{b}</a></div>)
        : <div className="q-ar"><i style={{ background: "#16a34a" }} /><span>Todo en orden por ahora</span></div>}
    </Box>
  );

  return (
    <div className="q"><V2Styles /><Styles />
      <h1 className="q-h1">{saludo}{nombre ? `, ${nombre}` : ""}</h1>
      <p className="q-lead">{fecha.larga}{rest?.name ? ` · ${rest.name}` : ""}</p>
      {faltan > 0 && <button type="button" className="q-fal" onClick={() => setVerPasos(!verPasos)}>Te {faltan === 1 ? "falta 1 paso" : `faltan ${faltan} pasos`} para terminar de configurar tu local <ChevronRight style={{ transform: verPasos ? "rotate(90deg)" : undefined }} /></button>}
      {verPasos && <div style={{ marginTop: 12 }}><Pasos ini={ini} /></div>}
      <Kpis items={[
        { label: "Ventas de hoy", value: fmt(hoy.productSales), d: <Delta v={ant ? pct(hoy.productSales, ant.productSales) : null} vs={`vs el ${fecha.dia} pasado`} />, c: "#16a34a" },
        { label: "Pedidos", value: hoy.ordersCount, d: ant ? <Delta v={hoy.ordersCount - ant.ordersCount} unit={Math.abs(hoy.ordersCount - ant.ordersCount) === 1 ? " pedido" : " pedidos"} /> : <Delta v={null} />, c: "#DE7C00" },
        { label: "Ticket promedio", value: fmt(tk), d: <Delta v={ant ? pct(tk, tkA) : null} />, c: "#3b82f6" },
        { label: "Mesas atendidas", value: hoy.dineInStats?.totalOrders ?? 0, d: <em className="q-kd">hoy</em>, c: "#8b5cf6" },
      ]} />
      <div className="q-mo">{attBox}</div>
      <div className="q-i2 q-i2w">
        <Box>
          <div className="q-chh"><div><b>Ventas por hora</b><small>Hoy, en miles de pesos<span className="q-dsk"> · pasa el mouse para comparar con el {fecha.dia} pasado</span></small></div>
            <Btn onClick={() => (window.location.href = "/panel/ecommerce/reportes")}>Ver reporte</Btn></div>
          <HourChart today={today} last={last} dia={dia} nowH={nowH} />
        </Box>
        <div className="q-dk">{attBox}</div>
      </div>
      <div className="q-i2">
        <Box title="Ventas por canal">{canales.length ? <Bars rows={canales} /> : <p className="q-note" style={{ margin: "0 18px 16px" }}>Aún no hay ventas hoy.</p>}</Box>
        <Box title="Lo más vendido hoy">{top.length ? <Top rows={top} /> : <p className="q-note" style={{ margin: "0 18px 16px" }}>Aún no hay ventas hoy.</p>}</Box>
      </div>
      {links.length > 0 && <><div className="q-eb2">Tus links</div>
        <div className="q-lnk q-lnkr">{links.map(([n, u]) => <a key={n} href={`https://${u}`} target="_blank" rel="noopener noreferrer"><span><b>{n}</b><small>{u}</small></span><ExternalLink /></a>)}</div></>}
    </div>
  );
}

function Styles() {
  return <style>{`
    .q-h1{font-size:26px;font-weight:700;letter-spacing:-.02em;margin:0 0 4px;color:var(--ink)}
    .q-skel{background:#F3F1EC;border-radius:14px;margin-bottom:14px;animation:qsk 1.2s ease-in-out infinite}@keyframes qsk{50%{opacity:.55}}
    .q-kc{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin:18px 0 14px}
    .q-k{background:#fff;border:1px solid var(--line);border-radius:14px;padding:14px 16px;position:relative;overflow:hidden;min-width:0}
    .q-k:before{content:"";position:absolute;left:0;top:14px;bottom:14px;width:3px;border-radius:0 3px 3px 0;background:var(--c)}
    .q-k small{display:block;color:var(--ink3);font-size:12.5px;font-weight:600}.q-k b{display:block;font-size:24px;font-weight:700;letter-spacing:-.02em;margin:4px 0 2px;font-variant-numeric:tabular-nums;color:var(--ink)}
    .q-kd{font-style:normal;font-size:12.5px;font-weight:600;color:var(--ink3)}.q-kd.q-up{color:#15803d}.q-kd.q-dn{color:#DC2626}.q-kdv{color:var(--ink3);font-weight:500}
    .q-i2{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:14px;margin-bottom:14px}.q-i2 .q-box{margin:0}
    .q-i2w{grid-template-columns:minmax(0,1.7fr) minmax(0,1fr)}
    .q-chh{display:flex;align-items:flex-start;gap:12px;padding:16px 18px 6px}.q-chh>div{flex:1;min-width:0}.q-chh b{display:block}.q-chh small{color:var(--ink3);font-size:12.5px}
    .q-bch{position:relative;height:220px;margin:8px 18px 34px 46px}
    .q-bgrid>div{position:absolute;left:0;right:0;border-top:1px solid #F3F1EC}.q-bgrid span{position:absolute;left:-40px;top:-8px;width:32px;text-align:right;font-size:11px;color:var(--ink3);font-variant-numeric:tabular-nums}
    .q-bcols{position:absolute;inset:0;display:grid;gap:4px}
    .q-bcol{position:relative;display:flex;align-items:flex-end;justify-content:center;outline:none}
    .q-bcol i{display:block;width:70%;max-width:26px;background:#E8A03D;border-radius:4px 4px 0 0;min-height:2px}
    .q-bcol:hover i,.q-bcol:focus i{background:#DE7C00}
    .q-bnd{color:#D6D3CD;font-size:12px;line-height:1}
    .q-bcol em{position:absolute;top:100%;left:0;right:0;text-align:center;font-style:normal;font-size:11px;color:var(--ink3);margin-top:6px;line-height:1.2}.q-bcol em b{color:#9A5200;font-weight:700}
    .q-btip{display:none;position:absolute;bottom:calc(100% + 6px);left:50%;transform:translateX(-50%);background:#57534E;color:#fff;font-size:12px;padding:7px 10px;border-radius:8px;white-space:nowrap;z-index:3;pointer-events:none}
    .q-bcol:hover .q-btip,.q-bcol:focus .q-btip{display:block}.q-bcol .q-btip{bottom:auto;top:-10px;transform:translate(-50%,-100%)}
    .q-ar{display:flex;align-items:center;gap:10px;padding:10px 18px;border-top:1px solid #F3F1EC;font-size:13.5px}.q-ar:first-of-type{border-top:0}
    .q-ar i{width:8px;height:8px;border-radius:50%;flex:none}.q-ar span{flex:1;min-width:0}.q-sm{padding:6px 11px;font-size:12.5px}
    .q-att{padding-bottom:6px}
    .q-chb{padding:0 18px 14px}.q-chb>div{display:grid;grid-template-columns:140px 1fr 96px;align-items:center;gap:12px;padding:6px 0;font-size:13.5px}
    .q-tr{height:10px;background:#F3F1EC;border-radius:9px;overflow:hidden}.q-tr i{display:block;height:100%;background:#E8A03D;border-radius:0 4px 4px 0}
    .q-v{text-align:right;font-weight:600;font-variant-numeric:tabular-nums}
    .q-tp{display:flex;align-items:center;gap:10px;padding:8px 18px;border-top:1px solid #F3F1EC;font-size:13.5px}.q-eb+.q-tp{border-top:0}
    .q-n{width:22px;height:22px;border-radius:50%;background:var(--amber-tint);color:#9A5200;font-size:12px;font-weight:700;display:grid;place-items:center;flex:none}
    .q-tn{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.q-tp b{font-variant-numeric:tabular-nums}
    .q-eb2{font-size:13px;font-weight:700;color:var(--ink2);margin:18px 2px 8px}
    .q-lnk{display:grid;gap:8px;padding:0 18px 16px}.q-lnkr{grid-template-columns:repeat(auto-fill,minmax(240px,1fr));padding:0}
    .q-lnk a{display:flex;align-items:center;gap:10px;padding:11px 14px;border:1px solid var(--line);border-radius:12px;background:#fff;color:var(--ink);text-decoration:none}
    .q-lnk a span{flex:1;min-width:0}.q-lnk b{display:block;font-size:13.5px}.q-lnk small{display:block;font-size:12px;color:var(--ink3);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.q-lnk svg{width:16px;height:16px;color:var(--ink3);flex:none}
    .q .q-fal{border:0;cursor:pointer;font-family:inherit;display:inline-flex;align-items:center;gap:4px;margin-top:10px;padding:7px 12px;border-radius:999px;background:var(--amber-tint);color:#9A5200;font-size:13px;font-weight:600;text-decoration:none}.q .q-fal svg{width:15px;height:15px;transition:transform .15s}
    .q-mo{display:none}.q-dk{display:block}.q-dk .q-box{height:100%}
    .q-wel{display:flex;align-items:center;gap:18px;margin-bottom:14px}.q-wel h1{font-size:26px;font-weight:700;margin:6px 0 2px;letter-spacing:-.02em}
    .q-okp{display:inline-block;padding:4px 10px;border-radius:999px;background:#DCFCE7;color:#15803d;font-size:12px;font-weight:700}
    .q-ring{--p:0;width:84px;height:84px;border-radius:50%;flex:none;background:conic-gradient(#E8A03D calc(var(--p)*1%),#F3F1EC 0);display:grid;place-items:center}
    .q-ring span{width:66px;height:66px;border-radius:50%;background:#fff;display:grid;place-items:center;align-content:center;font-weight:700;font-size:18px;line-height:1}.q-ring small{display:block;font-size:11px;color:var(--ink3);font-weight:600;margin-top:2px}
    .q-tour{display:flex;align-items:center;gap:12px;padding:12px 16px;margin-bottom:14px;background:#fff;border:1px solid #F0C37C;border-radius:14px;color:var(--ink);text-decoration:none;max-width:520px}
    .q-tpl{width:36px;height:36px;border-radius:50%;background:#DE7C00;display:grid;place-items:center;flex:none}.q-tpl svg{width:16px;height:16px;color:#fff;fill:#fff}
    .q-tour>span:nth-child(2){flex:1;min-width:0}.q-tour b{display:block;font-size:14px}.q-tour small{color:var(--ink3);font-size:12.5px}.q-tch{width:18px;height:18px;color:var(--ink3);flex:none}
    .q-st{display:flex;align-items:center;gap:12px;padding:12px 18px;border-top:1px solid #F3F1EC}.q-eb+.q-st{border-top:0}
    .q-sc{width:26px;height:26px;border-radius:50%;box-shadow:inset 0 0 0 1.5px var(--pline);display:grid;place-items:center;font-size:12.5px;font-weight:700;color:var(--ink3);flex:none}
    .q-st.ok .q-sc{background:#16a34a;box-shadow:none;color:#fff}.q-st.ok .q-sc svg{width:14px;height:14px}.q-st.ok b{color:var(--ink3);text-decoration:line-through}
    .q-st .q-btn{flex:none;text-decoration:none}
    .q-ej{border:1.5px dashed #D6D3CD;border-radius:16px;padding:16px;margin-top:18px}
    .q-ejh{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap}.q-ejh small{color:var(--ink3);font-size:12.5px}
    .q-ejt{padding:3px 9px;border-radius:999px;background:#F3F1EC;color:var(--ink2);font-size:11.5px;font-weight:700}
    a.q-btn{text-decoration:none}
    @media(max-width:900px){.q-kc{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.q-k b{font-size:20px}.q-kdv{display:none}
      .q-i2,.q-i2w{grid-template-columns:minmax(0,1fr)}.q-mo{display:block;margin-bottom:14px}.q-dk{display:none}.q-dsk{display:none}
      .q-bch{height:180px;margin-left:40px;margin-right:12px}.q-bcol em{font-size:10px}.q-bcols{gap:2px}
      .q-chb>div{grid-template-columns:96px 1fr 80px;font-size:12.5px}
      .q-wel{gap:14px}.q-ring{width:68px;height:68px}.q-ring span{width:54px;height:54px;font-size:15px}.q-wel h1{font-size:22px}}
  `}</style>;
}
