"use client";
// Inventario › Resumen (dic 2026). Datos de /api/panel/bodega/resumen (solo lee):
// consumo según ventas (ventas × recetas), recetas por completar, nivel de la bodega y alertas.
// Direcciones: ?periodo=hoy|semana|mes · ?local=<restaurantId> · ?por=plata · ?insumo=<id>.
import { useCallback, useEffect, useState } from "react";
import { Plus, TrendingUp, TrendingDown, AlertTriangle, ChefHat, PackageX, ClipboardCheck, Tag, Zap, ShoppingCart } from "lucide-react";
import { useSessionContext } from "@/lib/admin/SessionContext";
import { Box, Btn, Empty, PageHead, Panel, Pill, Seg, Stats, V2Styles, fmt, qty } from "@/components/v2/ui";
import { UNIDAD_LABEL } from "@/lib/bodega/labels";
import CargaQC from "@/components/v2/CargaQC";

type Periodo = "hoy" | "semana" | "mes";
type Insumo = {
  id: string; nombre: string; unidad: string; familia: string | null; cantidad: number; antes: number; costoUnit: number; costo: number; sinPrecio: boolean;
  porDia: { d: string; q: number }[]; platos: { nombre: string; pct: number }[]; diario: number; stock: number; valor: number; dias: number | null;
  precio: { ultimo: number; anterior: number | null; fecha: string; proveedor: string | null } | null;
};
type Alerta = { tono: "dn" | "warn" | "mute"; tipo: string; titulo: string; texto: string; href?: string; accion?: string; insumoId?: string };
type Data = {
  locales: { id: string; nombre: string }[]; descuentoAuto: boolean; conStock: boolean; sinCompras: number;
  kpis: { consumo: number; consumoAntes: number; ventas: number; ventasConReceta: number; cobertura: number | null; foodCost: number | null; metaFoodCost: number; pedidos: number };
  insumos: Insumo[]; sinReceta: { nombre: string; dishId: string | null; unidades: number; monto: number; local: string | null }[]; alertas: Alerta[];
};

const PER: Record<Periodo, { txt: string; cmp: string }> = {
  hoy: { txt: "hoy", cmp: "vs el mismo día la semana pasada" },
  semana: { txt: "en los últimos 7 días", cmp: "vs los 7 días anteriores" },
  mes: { txt: "en los últimos 30 días", cmp: "vs los 30 días anteriores" },
};
const u = (x: string) => UNIDAD_LABEL[x] || x.toLowerCase();
const DIAS_C = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const ICO: Record<string, React.ReactNode> = { acaba: <AlertTriangle />, precio: <Tag />, sube: <TrendingUp />, receta: <ChefHat />, conteo: <ClipboardCheck />, descuento: <Zap />, compras: <ShoppingCart />, "precio-falta": <Tag /> };

function useParams() {
  const [sp, setSp] = useState<URLSearchParams>(() => new URLSearchParams());
  useEffect(() => {
    const r = () => setSp(new URLSearchParams(window.location.search));
    r(); window.addEventListener("popstate", r); return () => window.removeEventListener("popstate", r);
  }, []);
  const set = useCallback((patch: Record<string, string | null>) => {
    const url = new URL(window.location.href);
    for (const [k, v] of Object.entries(patch)) { if (v) url.searchParams.set(k, v); else url.searchParams.delete(k); }
    window.history.replaceState(null, "", url.pathname + url.search);
    setSp(new URLSearchParams(url.search));
  }, []);
  return [sp, set] as const;
}

const pct = (a: number, b: number) => (b > 0 ? Math.round(((a - b) / b) * 100) : null);
const q1 = (n: number) => qty(Math.round(n * 10) / 10);
const pctTxt = (n: number) => (Math.round(n * 1000) / 10).toLocaleString("es-CL") + "%";

function Trend({ v }: { v: number | null }) {
  if (v == null) return <span className="q-rtr">nuevo</span>;
  if (Math.abs(v) < 3) return <span className="q-rtr">= igual</span>;
  return <span className={`q-rtr ${v > 0 ? "up" : "dn"}`}>{v > 0 ? <TrendingUp /> : <TrendingDown />}{v > 0 ? "+" : ""}{v}%</span>;
}

export default function ResumenInventario() {
  const session = useSessionContext();
  const restaurantId = session?.selectedRestaurantId;
  const [sp, setSp] = useParams();
  const periodo = (["hoy", "mes"].includes(sp.get("periodo") || "") ? sp.get("periodo") : "semana") as Periodo;
  const local = sp.get("local") || "";
  const por = sp.get("por") === "plata" ? "plata" : "cantidad";
  const sel = sp.get("insumo");
  const [verTodos, setVerTodos] = useState(false);
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState(false);
  const P = PER[periodo];

  useEffect(() => {
    if (!restaurantId) return;
    setData(null); setError(false);
    const q = new URLSearchParams({ restaurantId, periodo, ...(local ? { local } : {}) });
    fetch(`/api/panel/bodega/resumen?${q}`).then((r) => (r.ok ? r.json() : Promise.reject())).then(setData).catch(() => setError(true));
  }, [restaurantId, periodo, local]);

  const head = (
    <PageHead title="Resumen" lead="Tu inventario: lo que gastaron tus ventas, lo que queda en bodega y lo que necesita tu atención."
      actions={<Btn kind="pri" onClick={() => (window.location.href = "/panel/bodega/compras/nueva")}><Plus />Registrar compra</Btn>} />
  );
  const filtros = (
    <div className="q-rfil">
      <Seg value={periodo} onChange={(v) => setSp({ periodo: v === "semana" ? null : v })} options={[["hoy", "Hoy"], ["semana", "7 días"], ["mes", "30 días"]]} />
      {data && data.locales.length > 1 && <Seg value={local} onChange={(v) => setSp({ local: v || null })} options={[["", data.locales.length === 2 ? "Ambos locales" : "Todos"], ...data.locales.map((l) => [l.id, l.nombre] as [string, string])]} />}
    </div>
  );
  if (error) return <div className="q"><V2Styles /><style>{CSS}</style>{head}<Box><Empty title="No se pudo cargar el resumen" text="Vuelve a intentarlo en un momento." /></Box></div>;
  if (!data) return <div className="q"><V2Styles /><style>{CSS}</style>{head}{filtros}<CargaQC enPagina /></div>;

  const K = data.kpis;
  const usados = data.insumos.filter((i) => i.cantidad > 0);
  const lista = verTodos ? usados : usados.slice(0, 12);
  const maxV = Math.max(1, ...usados.map((r) => r.costo));
  const bodega = data.conStock ? data.insumos.filter((i) => i.dias != null).sort((a, b) => (a.dias as number) - (b.dias as number)) : [];
  const current = data.insumos.find((x) => x.id === sel) || null;
  const nAlertas = data.alertas.filter((a) => a.tono !== "mute").length;
  const cob = K.cobertura;
  const fcTone = K.foodCost == null ? undefined : K.foodCost > K.metaFoodCost + 0.02 ? "dn" : K.foodCost > K.metaFoodCost ? "warn" : "up";

  return (
    <div className="q">
      <V2Styles /><style>{CSS}</style>
      {head}
      {filtros}

      <Stats items={[
        { label: "Consumo según ventas", value: fmt(K.consumo), sub: <><Trend v={pct(K.consumo, K.consumoAntes)} /> {P.cmp} · sin IVA</> },
        { label: "Costo de lo vendido", value: K.foodCost == null ? "—" : pctTxt(K.foodCost), tone: fcTone as any, sub: K.foodCost == null ? "sin ventas con receta" : `de lo vendido con receta · meta ${Math.round(K.metaFoodCost * 100)}%` },
        { label: "Ventas con receta", value: cob == null ? "—" : `${Math.round(cob * 100)}%`, tone: cob == null ? undefined : cob < 0.6 ? "dn" : cob < 0.9 ? "warn" : "up", sub: data.sinReceta.length ? `${data.sinReceta.length} productos sin receta` : "todo lo vendido tiene receta" },
        { label: "Alertas", value: nAlertas, tone: nAlertas ? "dn" : undefined, sub: nAlertas ? "revisa abajo" : "todo en orden" },
      ]} />

      <div className="q-r2">
        <Box title="Necesita tu atención">
          {!data.alertas.length && <p className="q-rnone">Nada pendiente. 🎉</p>}
          {data.alertas.map((a, i) => (
            <div key={i} className={`q-ral ${a.tono}`}>
              <span className="q-rai">{ICO[a.tipo] || <AlertTriangle />}</span>
              <span className="q-rat"><b>{a.titulo}</b><small>{a.texto}</small></span>
              {a.href ? <Btn className="q-sm" onClick={() => (window.location.href = a.href!)}>{a.accion || "Ver"}</Btn>
                : a.insumoId ? <Btn className="q-sm" onClick={() => setSp({ insumo: a.insumoId! })}>Ver</Btn> : null}
            </div>
          ))}
        </Box>
        <Box title="Recetas por completar">
          <div className="q-rcov">
            <div className="q-rcovh"><b className={cob != null && cob >= 0.9 ? "ok" : ""}>{cob == null ? "—" : `${Math.round(cob * 100)}%`}</b><span>de lo que vendiste {P.txt} tiene receta</span></div>
            <div className="q-rcovb"><i style={{ width: `${Math.round((cob || 0) * 100)}%` }} /></div>
            <small>Sin receta, esas ventas no descuentan bodega ni cuentan en el costo.</small>
          </div>
          {data.sinReceta.slice(0, 6).map((p) => (
            <div key={(p.dishId || "") + p.nombre} className="q-rsr">
              <PackageX />
              <span><b>{p.nombre}</b><small>{q1(p.unidades)} vendidos · {fmt(p.monto)}{p.local && data.locales.length > 1 ? ` · ${p.local}` : ""}</small></span>
              {p.dishId && <a className="q-link" href={`/panel/bodega/recetas?plato=${p.dishId}`}>Crear receta</a>}
            </div>
          ))}
          {data.sinReceta.length > 6 && <a className="q-rmas" href="/panel/bodega/recetas">Ver los {data.sinReceta.length} productos sin receta →</a>}
        </Box>
      </div>

      <Box>
        <div className="q-rbh">
          <div><div className="q-eb">Consumo por insumo</div><p>Lo que se gastó {P.txt} según lo vendido ({K.pedidos.toLocaleString("es-CL")} pedidos). Montos y precios sin IVA. Toca un insumo para ver el detalle.</p></div>
          <Seg value={por} onChange={(v) => setSp({ por: v === "cantidad" ? null : v })} options={[["cantidad", "Cantidad"], ["plata", "En $"]]} />
        </div>
        {!usados.length ? <Empty title="Sin consumo en este período" text="Cuando vendas productos con receta, aquí verás cuánto se usó de cada insumo." /> : (
          <div className="q-rlist">
            {lista.map((it) => (
              <button key={it.id} className="q-rrow" onClick={() => setSp({ insumo: it.id })}>
                <span className="q-rn"><b>{it.nombre}</b><small>{it.sinPrecio ? "sin precio" : `${fmt(it.costoUnit)} / ${u(it.unidad)}`}</small></span>
                <span className="q-tr"><i style={{ width: `${(Math.max(it.costo, 0) / maxV) * 100}%` }} /></span>
                <span className="q-rv"><b>{por === "plata" ? (it.sinPrecio ? "—" : fmt(it.costo)) : `${q1(it.cantidad)} ${u(it.unidad)}`}</b><Trend v={pct(it.cantidad, it.antes)} /></span>
              </button>
            ))}
            {usados.length > 12 && <button className="q-rmas" onClick={() => setVerTodos(!verTodos)}>{verTodos ? "Ver menos" : `Ver los ${usados.length} insumos →`}</button>}
          </div>
        )}
      </Box>

      <Box>
        <div className="q-rbh"><div><div className="q-eb">Tu bodega</div><p>Cuánto queda de cada insumo y para cuántos días alcanza al ritmo de venta de las últimas 2 semanas.</p></div></div>
        {!data.conStock ? (
          <Empty title="Registra tus compras para ver tu bodega" text="Con cada compra sube el stock y, con cada venta, baja solo. Aquí verás para cuántos días te alcanza cada insumo."
            action={<Btn kind="pri" onClick={() => (window.location.href = "/panel/bodega/compras/nueva")}><Plus />Registrar compra</Btn>} />
        ) : (<>
          <div className="q-rlist">
            {bodega.map((it) => {
              const d = it.dias as number;
              const tone = d < 2 ? "dn" : d < 5 ? "warn" : "ok";
              return (
                <button key={it.id} className="q-rrow q-rbo" onClick={() => setSp({ insumo: it.id })}>
                  <span className="q-rn"><b>{it.nombre}</b><small>Quedan {q1(Math.max(0, it.stock))} {u(it.unidad)} · {fmt(it.valor)}</small></span>
                  <span className={`q-rlev ${tone}`}>{Array.from({ length: 14 }, (_, i) => <i key={i} className={i < Math.min(14, Math.round(d)) ? "on" : ""} />)}</span>
                  <span className="q-rv"><Pill tone={tone as "dn" | "warn" | "ok"}>{d < 1 ? "menos de 1 día" : d >= 30 ? "30+ días" : `${Math.floor(d)} ${Math.floor(d) === 1 ? "día" : "días"}`}</Pill></span>
                </button>
              );
            })}
          </div>
          <p className="q-note" style={{ padding: "0 18px 14px" }}>Cada cuadrito es un día. Rojo: se acaba en menos de 2 días · Ámbar: menos de 5.{data.sinCompras > 0 && <> {data.sinCompras} {data.sinCompras === 1 ? "insumo que se usa no tiene" : "insumos que se usan no tienen"} compras registradas, así que aún no sabemos cuánto queda.</>}</p>
        </>)}
      </Box>

      {current && (
        <Panel open onClose={() => setSp({ insumo: null })} title={current.nombre} lead={null}>
          <Stats items={[
            { label: `Usado ${periodo === "hoy" ? "hoy" : periodo === "semana" ? "en 7 días" : "en 30 días"}`, value: `${q1(current.cantidad)} ${u(current.unidad)}`, sub: <Trend v={pct(current.cantidad, current.antes)} /> },
            { label: "Costo", value: current.sinPrecio ? "—" : fmt(current.costo), sub: current.sinPrecio ? "sin precio" : `${fmt(current.costoUnit)} / ${u(current.unidad)}` },
            data.conStock && current.dias != null
              ? { label: "Queda", value: `${q1(Math.max(0, current.stock))} ${u(current.unidad)}`, sub: current.dias < 1 ? "se acaba hoy" : `alcanza ${Math.floor(current.dias)} ${Math.floor(current.dias) === 1 ? "día" : "días"}` }
              : { label: "Al día", value: `${q1(current.diario)} ${u(current.unidad)}`, sub: "promedio 2 semanas" },
          ]} />
          <div className="q-sec">
            <h4>Uso por día · últimos 7 días</h4>
            <div className="q-rday">
              {current.porDia.map((p) => {
                const m = Math.max(1e-9, ...current.porDia.map((x) => x.q));
                return <div key={p.d}><span>{p.q > 0 ? q1(p.q) : ""}</span><i style={{ height: `${(p.q / m) * 100}%` }} /><em>{DIAS_C[new Date(p.d + "T12:00:00Z").getUTCDay()]}</em></div>;
              })}
            </div>
          </div>
          {current.platos.length > 0 && (
            <div className="q-sec">
              <h4>Se usa en</h4>
              {current.platos.map((p) => (
                <div key={p.nombre} className="q-rpl"><span>{p.nombre}</span><span className="q-tr"><i style={{ width: `${p.pct}%` }} /></span><b>{p.pct}%</b></div>
              ))}
            </div>
          )}
          <div className="q-sec">
            <h4>Precio de compra</h4>
            <p className="q-note" style={{ margin: 0 }}>
              {current.precio
                ? <>Última compra {fmt(current.precio.ultimo)} / {u(current.unidad)} neto{current.precio.proveedor ? ` (${current.precio.proveedor}, ` : " ("}{new Date(current.precio.fecha).toLocaleDateString("es-CL", { day: "numeric", month: "short" })}).{current.precio.anterior ? <> Antes: {fmt(current.precio.anterior)}.</> : null}</>
                : current.sinPrecio ? "Este insumo no tiene precio. Ponle uno en Bodega o registra una compra." : `Aún no hay compras registradas. Precio cargado: ${fmt(current.costoUnit)} / ${u(current.unidad)}.`}
            </p>
          </div>
        </Panel>
      )}
    </div>
  );
}

const CSS = `
.q-rnone{padding:6px 18px 16px;color:var(--ink3);margin:0}
.q-rmas{display:block;width:100%;text-align:center;padding:11px 18px;border-top:1px solid #F3F1EC;font-weight:600;font-size:13px;color:var(--amber-ink)!important}
.q-rcovh b.ok{color:#15803D}
.q-rproto{background:var(--amber-tint2);color:#8A5A00;border:1px dashed #F1CF85;border-radius:10px;padding:8px 12px;font-size:12.5px;font-weight:600;margin-bottom:14px}
.q-rfil{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:14px}
.q-rtr{display:inline-flex;align-items:center;gap:3px;font-size:12px;font-weight:600;color:var(--ink3);white-space:nowrap}
.q-rtr svg{width:13px;height:13px}.q-rtr.up{color:#B45309}.q-rtr.dn{color:#15803D}
.q-r2{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(0,1fr);gap:14px;margin-bottom:12px}.q-r2 .q-box{margin:0}
.q-ral{display:flex;align-items:center;gap:12px;padding:10px 18px;border-top:1px solid #F3F1EC}.q-eb+.q-ral{border-top:0}
.q-rai{width:30px;height:30px;border-radius:9px;display:grid;place-items:center;flex:none;background:#F5F5F4;color:var(--dark)}.q-rai svg{width:16px;height:16px}
.q-ral.dn .q-rai{background:#FEF2F2;color:#B91C1C}.q-ral.warn .q-rai{background:#FFF1D1;color:#B45309}
.q-rat{flex:1;min-width:0;display:flex;flex-direction:column;font-size:13.5px}.q-rat b{font-weight:700}.q-rat small{color:var(--ink3);font-size:12px;margin-top:1px}
.q-sm{padding:6px 11px;font-size:12.5px}
.q-rcov{padding:4px 18px 12px}.q-rcovh{display:flex;align-items:baseline;gap:8px}.q-rcovh b{font-size:28px;font-weight:800;color:#B91C1C;letter-spacing:-.02em}.q-rcovh span{color:var(--ink3);font-size:13px}
.q-rcovb{height:10px;background:#F3F1EC;border-radius:9px;overflow:hidden;margin:8px 0 6px}.q-rcovb i{display:block;height:100%;background:#FEAC01;border-radius:0 4px 4px 0}
.q-rcov small{color:var(--ink3);font-size:12px}
.q-rsr{display:flex;align-items:center;gap:10px;padding:9px 18px;border-top:1px solid #F3F1EC;font-size:13.5px}.q-rsr>svg{width:16px;height:16px;color:var(--mute);flex:none}
.q-rsr>span{flex:1;min-width:0;display:flex;flex-direction:column}.q-rsr b{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.q-rsr small{color:var(--ink3);font-size:12px}.q-rsr .q-link{font-size:12.5px;font-weight:600;white-space:nowrap}
.q-rbh{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding-right:16px}.q-rbh>div{min-width:0}.q-rbh .q-seg{margin-top:12px;flex:none}
.q-rbh p{margin:0 18px 6px;color:var(--ink3);font-size:12.5px}
.q-rlist{padding:4px 0 8px}
.q-rrow{display:grid;grid-template-columns:170px minmax(0,1fr) 130px;align-items:center;gap:14px;width:100%;padding:9px 18px;text-align:left}.q-rrow:hover{background:#FCFBF9}
.q-rn{display:flex;flex-direction:column;min-width:0}.q-rn b{font-weight:600;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.q-rn small{color:var(--ink3);font-size:12px}
.q-tr{height:10px;background:#F3F1EC;border-radius:9px;overflow:hidden}.q-tr i{display:block;height:100%;background:#FEAC01;border-radius:0 4px 4px 0}
.q-rv{display:flex;flex-direction:column;align-items:flex-end;gap:1px}.q-rv b{font-variant-numeric:tabular-nums;font-size:14px;white-space:nowrap}
.q-rlev{display:grid;grid-template-columns:repeat(14,1fr);gap:3px}.q-rlev i{height:14px;border-radius:3px;background:#F3F1EC}
.q-rlev.ok i.on{background:#86C99A}.q-rlev.warn i.on{background:#FEAC01}.q-rlev.dn i.on{background:#E8836F}
.q-rday{display:grid;grid-template-columns:repeat(7,1fr);gap:8px;height:170px;align-items:end;padding-top:18px}
.q-rday>div{position:relative;height:100%;display:flex;flex-direction:column;justify-content:flex-end;align-items:center}
.q-rday i{display:block;width:70%;max-width:30px;background:#FEAC01;border-radius:4px 4px 0 0;min-height:2px}
.q-rday span{font-size:11px;color:var(--ink3);margin-bottom:4px;font-variant-numeric:tabular-nums}.q-rday em{font-style:normal;font-size:11.5px;color:var(--ink3);margin-top:6px}
.q-rpl{display:grid;grid-template-columns:minmax(0,1fr) 120px 44px;gap:12px;align-items:center;padding:6px 0;font-size:13.5px}.q-rpl b{text-align:right;font-variant-numeric:tabular-nums}
@media(max-width:900px){.q-r2{grid-template-columns:1fr}}
@media(max-width:700px){
 .q-rfil .q-seg{width:100%;overflow-x:auto}.q-rfil .q-seg button{flex:1;white-space:nowrap;padding:7px 8px;font-size:13px}
 .q-rrow{grid-template-columns:minmax(0,1fr) 96px;row-gap:6px;padding:10px 16px}.q-rrow .q-tr,.q-rrow .q-rlev{grid-column:1/-1;grid-row:2}
 .q-rbh{flex-direction:column;gap:0;padding-right:0}.q-rbh .q-seg{margin:4px 18px 4px}
 .q-ral{padding:10px 14px;gap:10px}.q-rsr{padding:9px 14px}
 .q-rpl{grid-template-columns:minmax(0,1fr) 80px 40px}
}
`;
