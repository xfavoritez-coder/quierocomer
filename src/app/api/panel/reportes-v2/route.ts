import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { phoneKey } from "@/lib/ecommerce/phoneCL";
import { chileDayRangeUtc } from "@/lib/driver/serialize";
import { CANALES, cargarVentas, type Canal, type Venta } from "./ventas";
import { idsDe, puedeTodas } from "./sucursales";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const YMD = /^\d{4}-\d{2}-\d{2}$/;
const DIA = 864e5;

function dias(from: string, to: string): string[] {
  const out: string[] = [];
  let t = Date.parse(from + "T12:00:00Z");
  const end = Date.parse(to + "T12:00:00Z");
  while (t <= end && out.length < 400) { out.push(new Date(t).toISOString().slice(0, 10)); t += DIA; }
  return out;
}
const clave = (v: { email: string; phone: string }) => (v.email ? "e:" + v.email : phoneKey(v.phone).length >= 8 ? "t:" + phoneKey(v.phone) : "");

const normMod = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();

/** Mapa valor-de-opción → modificador(es) de la carta al que pertenece, por el NOMBRE del
 *  ModifierTemplate (ej. "Envolturas Special"), no la etiqueta que ve el cliente (group.name).
 *  Sirve para etiquetar modificadores de pedidos que NO guardaron el grupo (ej. ingesta de
 *  Toteat, que solo guarda el nombre de la opción). Un mismo nombre puede estar en varios. */
async function gruposModificadores(ids: string[]): Promise<Map<string, string[]>> {
  const templates = await prisma.modifierTemplate.findMany({
    where: { restaurantId: ids.length === 1 ? ids[0] : { in: ids } },
    select: { name: true, groups: { select: { options: { select: { name: true } } } } },
  });
  const m = new Map<string, Set<string>>();
  for (const t of templates) {
    const tn = (t.name || "").trim(); if (!tn) continue;
    for (const g of t.groups) for (const o of g.options) {
      const k = normMod(o.name || ""); if (!k) continue;
      let set = m.get(k); if (!set) { set = new Set(); m.set(k, set); }
      set.add(tn);
    }
  }
  const out = new Map<string, string[]>();
  for (const [k, s] of m) out.set(k, [...s]);
  return out;
}
/** Etiqueta para el grupo de un modificador sin grupo guardado: 1 grupo → su nombre; varios → los primeros + "+N". */
function etiquetaGrupo(gs: string[]): string {
  if (!gs.length) return "";
  if (gs.length === 1) return gs[0];
  const base = gs.slice(0, 2).join(" · ");
  return gs.length > 2 ? `${base} +${gs.length - 2}` : base;
}

/** Clave de mesa para cruzar la etiqueta del pedido («Mesa 9», «9», «T1») con la mesa del plano. */
const claveMesa = (s: string) => s.trim().toLowerCase().replace(/^mesa\s+/, "");

/** Sector del plano (PosSector) de cada mesa, por clave de mesa. */
async function sectoresDeMesas(ids: string[]): Promise<Map<string, string>> {
  const [mesas, sectores] = await Promise.all([
    prisma.posTable.findMany({ where: { restaurantId: { in: ids }, sectorId: { not: null } }, select: { label: true, number: true, sectorId: true } }),
    prisma.posSector.findMany({ where: { restaurantId: { in: ids } }, select: { id: true, name: true } }),
  ]);
  const nombre = new Map(sectores.map((x) => [x.id, x.name]));
  const out = new Map<string, string>();
  for (const m of mesas) {
    const n = m.sectorId ? nombre.get(m.sectorId) : null;
    if (!n) continue;
    const k = claveMesa(m.label || String(m.number));
    if (!out.has(k)) out.set(k, n);
  }
  return out;
}

function agregar(vs: Venta[], from: string, to: string, catalogoGrupos?: Map<string, string[]>, sectorDe?: Map<string, string>) {
  const porDia = new Map(dias(from, to).map((d) => [d, { ymd: d, ventas: 0, pedidos: 0, propinas: 0 }]));
  const pagos = new Map<string, { label: string; monto: number; pedidos: number }>();
  const canales = new Map<Canal, { key: Canal; label: string; ventas: number; pedidos: number }>();
  // Por plato también lo vendido en cada canal (Reportes › Platos, dueño dic 2026): { canal: [cantidad, venta] }.
  const platos = new Map<string, { name: string; qty: number; venta: number; canales: Partial<Record<Canal, [number, number]>> }>();
  const modificadores = new Map<string, { name: string; grupo: string; qty: number }>();
  const horas = Array.from({ length: 24 }, (_, h) => ({ hora: h, ventas: 0, pedidos: 0, mesas: 0, ventaMesa: 0 }));
  // Por mesa (etiqueta del POS: «Mesa 4», «Terraza 2»…), tamaño del grupo y duración.
  const porMesa = new Map<string, { label: string; cuentas: number; venta: number; comensales: number; propinas: number; durSum: number; durN: number }>();
  const porSector = new Map<string, { nombre: string; cuentas: number; venta: number; comensales: number; propinas: number; mesas: Set<string> }>();
  const grupos = { "1": 0, "2": 0, "3-4": 0, "5-6": 0, "7+": 0 };
  const duraciones = { "<30": 0, "30-60": 0, "60-90": 0, "90+": 0 };
  const garz = new Map<string, { nombre: string; mesas: number; venta: number; comensales: number; propinas: number }>();
  let ventas = 0, propinas = 0, descuentos = 0, ventaMesa = 0, propinaMesa = 0, mesas = 0, comensales = 0, ventaConComensales = 0, durSum = 0, durN = 0;
  const dl = { n: 0, sum: 0, prep: 0, prepN: 0, tr: 0, trN: 0, ok45: 0, dias: new Map<string, { ymd: string; n: number; sum: number; prep: number; prepN: number; tr: number; trN: number }>() };
  for (const v of vs) {
    ventas += v.neto; propinas += v.propina; descuentos += v.descuento;
    const d = porDia.get(v.ymd); if (d) { d.ventas += v.neto; d.pedidos++; d.propinas += v.propina; }
    const p = pagos.get(v.pago) || { label: v.pago, monto: 0, pedidos: 0 }; p.monto += v.neto; p.pedidos++; pagos.set(v.pago, p);
    const c = canales.get(v.canal) || { key: v.canal, label: CANALES.find((x) => x[0] === v.canal)![1], ventas: 0, pedidos: 0 }; c.ventas += v.neto; c.pedidos++; canales.set(v.canal, c);
    horas[v.hora].ventas += v.neto; horas[v.hora].pedidos++;
    for (const it of v.items) {
      const x = platos.get(it.name) || { name: it.name, qty: 0, venta: 0, canales: {} }; x.qty += it.qty; x.venta += it.rev; platos.set(it.name, x);
      const pc = x.canales[v.canal] || (x.canales[v.canal] = [0, 0]); pc[0] += it.qty; pc[1] += it.rev;
      for (const op of it.opciones) { const k = op.g + "\u0000" + op.v; const m = modificadores.get(k) || { name: op.v, grupo: op.g, qty: 0 }; m.qty += it.qty; modificadores.set(k, m); }
    }
    if (v.mesa) {
      mesas++; ventaMesa += v.neto; propinaMesa += v.propina; horas[v.hora].mesas++; horas[v.hora].ventaMesa += v.neto;
      const pm = porMesa.get(v.mesa.label) || { label: v.mesa.label, cuentas: 0, venta: 0, comensales: 0, propinas: 0, durSum: 0, durN: 0 };
      pm.cuentas++; pm.venta += v.neto; pm.comensales += v.mesa.covers || 0; pm.propinas += v.propina;
      if (v.mesa.minutos != null && v.mesa.minutos < 600) { pm.durSum += v.mesa.minutos; pm.durN++; const mi = v.mesa.minutos; duraciones[mi < 30 ? "<30" : mi < 60 ? "30-60" : mi < 90 ? "60-90" : "90+"]++; }
      porMesa.set(v.mesa.label, pm);
      if (sectorDe) {
        const sn = sectorDe.get(claveMesa(v.mesa.label)) || "Sin sector";
        const ps = porSector.get(sn) || { nombre: sn, cuentas: 0, venta: 0, comensales: 0, propinas: 0, mesas: new Set<string>() };
        ps.cuentas++; ps.venta += v.neto; ps.comensales += v.mesa.covers || 0; ps.propinas += v.propina; ps.mesas.add(v.mesa.label);
        porSector.set(sn, ps);
      }
      if (v.mesa.covers) { const cv = v.mesa.covers; grupos[cv <= 1 ? "1" : cv === 2 ? "2" : cv <= 4 ? "3-4" : cv <= 6 ? "5-6" : "7+"]++; }
      if (v.mesa.covers) { comensales += v.mesa.covers; ventaConComensales += v.neto; }
      if (v.mesa.minutos != null && v.mesa.minutos < 600) { durSum += v.mesa.minutos; durN++; }
      if (v.mesa.garzon) {
        const g = garz.get(v.mesa.garzon) || { nombre: v.mesa.garzon, mesas: 0, venta: 0, comensales: 0, propinas: 0 };
        g.mesas++; g.venta += v.neto; g.comensales += v.mesa.covers || 0; g.propinas += v.propina; garz.set(v.mesa.garzon, g);
      }
    }
    if (v.delivery && v.delivery.total != null && v.delivery.total < 600) {
      const x = dl.dias.get(v.ymd) || { ymd: v.ymd, n: 0, sum: 0, prep: 0, prepN: 0, tr: 0, trN: 0 };
      dl.n++; dl.sum += v.delivery.total; x.n++; x.sum += v.delivery.total;
      if (v.delivery.total <= 45) dl.ok45++;
      if (v.delivery.prep != null) { dl.prep += v.delivery.prep; dl.prepN++; x.prep += v.delivery.prep; x.prepN++; }
      if (v.delivery.transit != null) { dl.tr += v.delivery.transit; dl.trN++; x.tr += v.delivery.transit; x.trN++; }
      dl.dias.set(v.ymd, x);
    }
  }
  const avg = (s: number, n: number) => (n ? Math.round(s / n) : null);
  return {
    ventas, pedidos: vs.length, propinas, descuentos, ventaMesa, propinaMesa,
    dias: [...porDia.values()],
    pagos: [...pagos.values()].sort((a, b) => b.monto - a.monto),
    canales: [...canales.values()].sort((a, b) => b.ventas - a.ventas),
    platos: [...platos.values()].sort((a, b) => b.venta - a.venta).slice(0, 300),
    modificadores: [...modificadores.values()].map((m) => {
      if (m.grupo || !catalogoGrupos) return m;
      const gs = catalogoGrupos.get(normMod(m.name));
      return gs && gs.length ? { ...m, grupo: etiquetaGrupo(gs) } : m;
    }).sort((a, b) => b.qty - a.qty).slice(0, 300),
    horas,
    mesa: {
      mesas, ventas: ventaMesa, comensales, porPersona: comensales ? Math.round(ventaConComensales / comensales) : null, duracion: avg(durSum, durN),
      garzones: [...garz.values()].sort((a, b) => b.venta - a.venta),
      porMesa: [...porMesa.values()].map(({ durSum, durN, ...m }) => ({ ...m, duracion: avg(durSum, durN) })).sort((a, b) => b.venta - a.venta),
      porSector: [...porSector.values()].map(({ mesas: ms, ...x }) => ({ ...x, mesas: ms.size })).sort((a, b) => b.venta - a.venta),
      grupos: Object.entries(grupos).map(([k, n]) => ({ k, n })),
      duraciones: Object.entries(duraciones).map(([k, n]) => ({ k, n })),
    },
    delivery: {
      n: dl.n, prom: avg(dl.sum, dl.n), prep: avg(dl.prep, dl.prepN), transito: avg(dl.tr, dl.trN), dentro45: dl.n ? Math.round((dl.ok45 / dl.n) * 100) : null,
      dias: dias(from, to).map((ymd) => { const x = dl.dias.get(ymd); return { ymd, n: x?.n || 0, prom: x ? avg(x.sum, x.n) : null, prep: x ? avg(x.prep, x.prepN) : null, transito: x ? avg(x.tr, x.trN) : null }; }),
    },
  };
}

/** Clientes del período: quién compró, quién es nuevo (no tenía compras antes) y los que más compran. */
async function clientes(ids: string[], vs: Venta[], from: string) {
  const restaurantId = ids.length === 1 ? ids[0] : { in: ids };
  const por = new Map<string, { nombre: string; pedidos: number; gastado: number; ultima: number; canales: Map<string, number> }>();
  for (const v of vs) {
    const k = clave(v); if (!k) continue;
    const x = por.get(k) || { nombre: "", pedidos: 0, gastado: 0, ultima: 0, canales: new Map() };
    x.pedidos++; x.gastado += v.neto; if (v.t > x.ultima) { x.ultima = v.t; if (v.nombre) x.nombre = v.nombre; } else if (!x.nombre && v.nombre) x.nombre = v.nombre;
    x.canales.set(v.canal, (x.canales.get(v.canal) || 0) + 1); por.set(k, x);
  }
  const start = chileDayRangeUtc(from).start;
  const [pp, oo] = await Promise.all([
    prisma.posOrder.findMany({ where: { restaurantId, createdAt: { lt: start }, posStatus: { not: "canceled" }, OR: [{ customerEmail: { not: "" } }, { customerPhone: { not: "" } }] }, select: { customerEmail: true, customerPhone: true }, distinct: ["customerEmail", "customerPhone"] }),
    prisma.onlineOrder.findMany({ where: { restaurantId, createdAt: { lt: start }, status: { not: "CANCELLED" } }, select: { customerEmail: true, customerPhone: true }, distinct: ["customerEmail", "customerPhone"] }),
  ]);
  const antes = new Set<string>();
  for (const o of [...pp, ...oo]) {
    const e = (o.customerEmail || "").trim().toLowerCase(); if (e) antes.add("e:" + e);
    const t = phoneKey(o.customerPhone); if (t.length >= 8) antes.add("t:" + t);
  }
  let nuevos = 0, vuelven = 0;
  const nuevosPorCanal = new Map<string, number>();
  for (const [k, x] of por) {
    const nuevo = !antes.has(k);
    if (nuevo) { nuevos++; const c = [...x.canales.entries()].sort((a, b) => b[1] - a[1])[0][0]; nuevosPorCanal.set(c, (nuevosPorCanal.get(c) || 0) + 1); }
    if (!nuevo || x.pedidos >= 2) vuelven++;
  }
  return {
    compradores: por.size, nuevos, vuelven, sinIdentificar: vs.filter((v) => !clave(v)).length,
    nuevosPorCanal: CANALES.map(([k, l]) => ({ key: k, label: l, n: nuevosPorCanal.get(k) || 0 })).filter((x) => x.n > 0),
    top: [...por.values()].sort((a, b) => b.gastado - a.gastado).slice(0, 10).map((x) => ({
      nombre: x.nombre || "Sin nombre", pedidos: x.pedidos, gastado: x.gastado, ultima: new Date(x.ultima).toISOString(),
      canal: CANALES.find((c) => c[0] === [...x.canales.entries()].sort((a, b) => b[1] - a[1])[0][0])![1],
    })),
  };
}

/** GET /api/panel/reportes-v2?restaurantId=X (o ids=a,b,c)&from=YYYY-MM-DD&to=YYYY-MM-DD[&cfrom=&cto=][&canal=mesa|tienda|…][&clientes=1]
 *  SOLO LECTURA. Ventas, platos, mesas, delivery y (opcional) clientes del período y del período de comparación.
 *  Con varias sucursales se suman las ventas de todas (cada una con su atribución de carta compartida, igual que
 *  el reporte del POS en «todas») y se agrega `sucursales`: cuánto vendió cada una en el período y en la comparación. */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const ids = idsDe(sp);
  const from = sp.get("from") || "", to = sp.get("to") || "";
  if (!ids.length || !YMD.test(from) || !YMD.test(to) || from > to) return NextResponse.json({ error: "Parámetros inválidos" }, { status: 400 });
  if (!(await puedeTodas(req, ids))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const cfrom = sp.get("cfrom") || "", cto = sp.get("cto") || "";
  const canal = sp.get("canal") as Canal | null;
  const filtra = (vs: Venta[]) => (canal && CANALES.some((c) => c[0] === canal) ? vs.filter((v) => v.canal === canal) : vs);

  // Detalle PEDIDO POR PEDIDO (export Excel): las mismas ventas que alimentan el reporte,
  // sin agregar. La suma de `propina` = el total de propinas del reporte, así cuadra. Sirve
  // para revisar p.ej. las propinas de mesa una por una cuando el total "no cuadra".
  if (sp.get("detalle") === "1") {
    try {
      const vs = (await Promise.all(ids.map((id) => cargarVentas(id, from, to)))).flat();
      // solo=mesas filtra por v.mesa (= lo que suma el stat "Propinas" de la pestaña Mesas,
      // propinaMesa), para que el detalle cuadre exacto. El resto respeta el filtro de canal.
      const base = sp.get("solo") === "mesas" ? vs.filter((v) => v.mesa) : filtra(vs);
      const detalle = base.sort((x, y) => x.t - y.t).map((v) => ({
        t: v.t, canal: v.canal,
        mesa: v.mesa?.label || "", garzon: v.mesa?.garzon || "", comensales: v.mesa?.covers ?? null,
        neto: v.neto, propina: v.propina, descuento: v.descuento, total: v.neto + v.propina,
        pago: v.pago, pagos: v.pagos, cliente: v.nombre || "",
      }));
      return NextResponse.json({ desde: from, hasta: to, detalle });
    } catch (e) {
      console.error("[reportes-v2 detalle]", e);
      return NextResponse.json({ error: "No se pudo armar el detalle" }, { status: 500 });
    }
  }

  const conCmp = YMD.test(cfrom) && YMD.test(cto) && cfrom <= cto;
  try {
    const [porSuc, catalogoGrupos, sectorDe] = await Promise.all([
      Promise.all(ids.map((id) => Promise.all([
        cargarVentas(id, from, to),
        conCmp ? cargarVentas(id, cfrom, cto) : Promise.resolve(null),
      ]))),
      gruposModificadores(ids),
      sectoresDeMesas(ids).catch(() => new Map<string, string>()),
    ]);
    const act = porSuc.flatMap(([x]) => x);
    const cmp = conCmp ? porSuc.flatMap(([, y]) => y || []) : null;
    const a = filtra(act);
    const suma = (vs: Venta[]) => { const f = filtra(vs); return { ventas: f.reduce((n, v) => n + v.neto, 0), pedidos: f.length }; };
    // Período en curso (incluye hoy): el período comparado se corta en el mismo punto, para comparar
    // «hasta esta hora» y no contra el día/semana completo (que siempre daba rojo a media jornada).
    const ahora = Date.now();
    const iniAct = chileDayRangeUtc(from).start.getTime(), finAct = chileDayRangeUtc(to).end.getTime();
    const corte = conCmp && ahora >= iniAct && ahora < finAct ? chileDayRangeUtc(cfrom).start.getTime() + (ahora - iniAct) : null;
    const hasta = (vs: Venta[]) => (corte == null ? vs : vs.filter((v) => v.t <= corte));
    return NextResponse.json({
      desde: from, hasta: to,
      canalesConVenta: CANALES.filter(([k]) => act.some((v) => v.canal === k)).map(([k]) => k),
      actual: agregar(a, from, to, catalogoGrupos, sectorDe),
      comparar: cmp ? agregar(filtra(cmp), cfrom, cto, catalogoGrupos, sectorDe) : null,
      clientes: sp.get("clientes") === "1" ? await clientes(ids, a, from) : null,
      compararAhora: cmp && corte != null ? { ...suma(hasta(cmp)), corte: new Date(corte).toISOString() } : null,
      sucursales: ids.length > 1 ? ids.map((id, i) => ({ id, ...suma(porSuc[i][0]), comparar: porSuc[i][1] ? suma(hasta(porSuc[i][1]!)) : null })) : null,
    });
  } catch (e) {
    console.error("[reportes-v2]", e);
    return NextResponse.json({ error: "No se pudo armar el reporte" }, { status: 500 });
  }
}
