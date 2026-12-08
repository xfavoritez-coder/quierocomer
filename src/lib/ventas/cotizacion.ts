// Cotización de la Calculadora de /ventas: la selección viaja en la URL (?pos=avanzado&tienda=tienda-crecer&m=kds,whatsapp&pago=anual)
// para que cada combinación tenga su propio link y se pueda seguir con «Nuevo local». Precios: src/lib/precios/catalogo.ts.
import { IVA, MODULOS_CAT, PRODUCTOS_CAT, calcular, type ProductoId, type Seleccion } from "@/lib/precios/catalogo";

type Params = Record<string, string | string[] | undefined> | URLSearchParams;
const get = (p: Params, k: string) => {
  const v = p instanceof URLSearchParams ? p.get(k) : p[k];
  return (Array.isArray(v) ? v[0] : v) ?? "";
};

/** Selección a partir de la URL. Ignora ids que no estén en el catálogo. */
export function seleccionDesdeParams(p: Params): Seleccion | null {
  const planes: Seleccion["planes"] = {};
  let alguno = false;
  for (const pr of PRODUCTOS_CAT) {
    const id = get(p, pr.k);
    if (id && pr.planes.some((x) => x.id === id)) { planes[pr.k] = id; alguno = true; }
  }
  const modulos = get(p, "m").split(",").filter((id) => MODULOS_CAT.some((m) => m.id === id));
  const anual = get(p, "pago") === "anual";
  if (!alguno && !modulos.length && !anual) return null;
  return { planes, modulos: [...new Set(modulos)], anual };
}

/** Query string de una selección (sin «?»). */
export function paramsDeSeleccion(sel: Seleccion): string {
  const q = new URLSearchParams();
  for (const pr of PRODUCTOS_CAT) { const id = sel.planes[pr.k as ProductoId]; if (id) q.set(pr.k, id); }
  if (sel.modulos.length) q.set("m", sel.modulos.join(","));
  if (sel.anual) q.set("pago", "anual");
  return q.toString().replace(/%2C/g, ",");
}

export const clp = (n: number) => "$" + Math.round(n).toLocaleString("es-CL");

/** Resumen en una línea, para guardarlo como nota del local («Cotización: …»). */
export function resumenCotizacion(sel: Seleccion): string {
  const c = calcular(sel);
  const partes = [...c.lineas.map((l) => l.n), ...c.mods.map((m) => m.n), ...(c.yrB ? ["Dominio .cl propio"] : [])];
  if (!partes.length) return "";
  const conIva = sel.anual ? (c.total * 12 + c.yr) * (1 + IVA) : c.total * (1 + IVA);
  return `Cotización: ${partes.join(" + ")} · ${clp(c.total)}/mes + IVA${c.pct ? ` (combo −${c.pct}%)` : ""}${sel.anual ? ` · pago anual −20%: ${clp(conIva)} al año con IVA` : ` · ${clp(conIva)} al mes con IVA`}`;
}
