// Comparador de precios de /ventas: precios de la competencia (los edita un admin y quedan para todo el equipo)
// y los supuestos de la cuenta. Sin imports de servidor: lo usan la página, la API y el componente del navegador.

/** Un sistema de la competencia. null = no sabemos el precio o no lo ofrece. Si uf=true, los fijos van en UF. */
export type ProveedorCmp = {
  k: string;
  n: string;
  uf?: boolean;
  /** Plan de caja comparable con nuestro Avanzado (al mes). */
  plan: number | null;
  /** Tienda online (al mes). */
  tienda: number | null;
  /** Tienda online cobrada en UF al mes, APARTE del `uf` del proveedor (p. ej. Toteat en pesos + Mercat en UF). */
  tiendaUf?: number | null;
  /** Boletas electrónicas (al mes). 0 = incluidas. */
  boletas: number | null;
  /** % que cobra sobre toda la venta del local. */
  pv: number | null;
  /** % que cobra sobre la venta online. */
  po: number | null;
  /** Mínimo al mes de lo que cobra por porcentaje (si el % da menos, cobra este mínimo). */
  min?: number | null;
};

export type ConfigCmp = {
  /** Valor de la UF en pesos. */
  uf: number;
  /** Ticket promedio, para estimar los pedidos online al mes (y el tramo de nuestra tienda). */
  ticket: number;
  /** % de la venta que entra por internet. */
  online: number;
  /** % de comisión de las apps de delivery. */
  apps: number;
  proveedores: ProveedorCmp[];
};

export const SETTING_COMPARADOR = "ventas_comparador";

// Planilla del equipo (dic 2026) + toteat.com/precios: plan Avanzado «desde $69.900/mes, 0,5% venta neta mensual + IVA»,
// con boletas incluidas. Lo tomamos como 0,5% de la venta con mínimo de $69.900 (lo más prudente: no inflar su precio);
// si en una factura real es cuota fija + 0,5%, se cambia en Editar precios (Plan caja 69.900 y Mínimo vacío).
//
// Toteat es caja/POS + boletas; su TIENDA ONLINE la provee Mercat (mercat.food/cl/precios), así que van en
// UNA sola columna "Toteat + Mercat": Toteat cobra 0,5% de TODA la venta (mín. $69.900, boletas incluidas) y
// Mercat suma su tienda online en UF, APARTE. Mercat (NO es caja ni emite boletas): Estándar UF 1,5/mes + 3,9%,
// Pro UF 2,5/mes + 2,9%. Dejamos el plan más caro, Pro = UF 2,5 fijo (tiendaUf), sin sumar su % ni la pasarela
// (2,5%/transacción): el único % por venta es el 0,5% de Toteat sobre el total. Se cambia en Editar precios.
//
// Justo (getjusto.com/planes, Chile): precios FIJOS en UF/mes por local, sin % por venta (pagos/entregas aparte).
// Planes: Inicia 0,5 · Apps 1 · Ecom 2 (tienda online) · PDV 3 (caja/POS) · 360 4 (ecommerce + POS) · Élite 7.
// Para el paquete caja + tienda online usamos el bundle 360 = UF 4 (comprar Ecom+PDV por separado sería UF 5).
// Boletas: no está claro que emita boletas SII (queda sin precio). plan=4 cubre caja y tienda (tienda=0 incluida).
export const CMP_DEFAULT: ConfigCmp = {
  uf: 41566,
  ticket: 15000,
  online: 30,
  apps: 25,
  proveedores: [
    { k: "fudo", n: "Fudo", plan: 34500, tienda: 0, boletas: 0, pv: 0, po: 1.9 },
    { k: "toteat", n: "Toteat + Mercat", plan: 0, tienda: null, tiendaUf: 2.5, boletas: 0, pv: 0.5, po: 0, min: 69900 },
    { k: "justo", n: "Justo", uf: true, plan: 4, tienda: 0, boletas: null, pv: 0, po: 0 },
  ],
};

const numOrNull = (v: unknown, max: number): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n <= max ? Math.round(n * 1000) / 1000 : null;
};
const numOr = (v: unknown, def: number, max: number) => numOrNull(v, max) ?? def;

/** Deja la config en una forma segura: solo los sistemas conocidos y números en rangos razonables. */
export function limpiarCmp(raw: unknown): ConfigCmp {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<ConfigCmp>;
  const lista = Array.isArray(r.proveedores) ? r.proveedores : [];
  return {
    uf: numOr(r.uf, CMP_DEFAULT.uf, 1_000_000) || CMP_DEFAULT.uf,
    ticket: numOr(r.ticket, CMP_DEFAULT.ticket, 10_000_000) || CMP_DEFAULT.ticket,
    online: numOr(r.online, CMP_DEFAULT.online, 100),
    apps: numOr(r.apps, CMP_DEFAULT.apps, 100),
    proveedores: CMP_DEFAULT.proveedores.map((d) => {
      const g = lista.find((p) => p && typeof p === "object" && (p as ProveedorCmp).k === d.k) as Partial<ProveedorCmp> | undefined;
      if (!g) return { ...d };
      const tope = d.uf ? 1000 : 100_000_000;
      return { ...d, plan: numOrNull(g.plan, tope), tienda: numOrNull(g.tienda, tope), tiendaUf: numOrNull(g.tiendaUf ?? d.tiendaUf, 1000), boletas: numOrNull(g.boletas, tope), pv: numOrNull(g.pv, 100), po: numOrNull(g.po, 100), min: numOrNull(g.min, 100_000_000) };
    }),
  };
}
