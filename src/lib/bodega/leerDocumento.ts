// Inventario › Compras › «Sube la foto y la leemos» (dic 2026).
// Lee la foto de una factura, boleta, nota de crédito o guía con Claude (visión + salida JSON con
// esquema) y cruza lo leído con los proveedores e insumos de la bodega:
//   · proveedor por RUT o por nombre;
//   · cada línea por ALIAS aprendido (lo que ese proveedor escribe para ese insumo, se guarda al
//     confirmar la línea) o, si no hay, por parecido de nombre.
// No guarda nada: solo propone. El dueño revisa y confirma en «Registrar compra».
import Anthropic from "@anthropic-ai/sdk";
import { prisma } from "@/lib/prisma";
import { logClaudeUsage } from "@/lib/costTracker";
import { PDF_MAX_BYTES, PDF_MAX_PAGINAS, bytesSonPdf, paginasPdf, urlEsPdf } from "@/lib/bodega/pdfCompra";

const MODELO = "claude-opus-5-5";

export type TipoDoc = "factura" | "boleta" | "nota_credito" | "nota_entrega";
export type LineaLeida = {
  texto: string; cantidad: number | null; unidad: string | null;
  /** Precio unitario NETO (sin IVA) por unidad del insumo, ya convertido. */
  precioUnitNeto: number | null;
  insumoId: string | null; match: "alias" | "parecido" | null;
  /** La unidad del documento no se pudo pasar a la del insumo: revisar la cantidad. */
  revisarUnidad: boolean;
  /** Se convirtió con la equivalencia aprendida del alias (no estándar). */
  convertida?: boolean;
  /** Cantidad tal como viene en el documento (en `unidad`). */
  cantidadDoc?: number | null;
};
export type DocumentoLeido = {
  tipo: TipoDoc; folio: string | null; fecha: string | null; total: number | null;
  proveedorNombre: string | null; proveedorRut: string | null; proveedorId: string | null;
  lineas: LineaLeida[];
};

// ─── Alias (tabla creada en tiempo de ejecución, sin migración) ─────────────
let aliasLista: Promise<unknown> | null = null;
function asegurarAlias() {
  if (!aliasLista) {
    aliasLista = prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "InsumoAlias" (
      "bodegaId" TEXT NOT NULL, "proveedorId" TEXT NOT NULL DEFAULT '', "texto" TEXT NOT NULL,
      "insumoId" TEXT NOT NULL, "veces" INTEGER NOT NULL DEFAULT 1, "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY ("bodegaId","proveedorId","texto"))`)
      // Conversión aprendida (dic 2026): «2 cajas» del documento = factor × unidad base del insumo.
      .then(() => prisma.$executeRawUnsafe(`ALTER TABLE "InsumoAlias" ADD COLUMN IF NOT EXISTS "factor" DOUBLE PRECISION, ADD COLUMN IF NOT EXISTS "unidadDoc" TEXT`))
      .catch((e) => { aliasLista = null; throw e; });
  }
  return aliasLista;
}

export const normTexto = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
  .replace(/[^a-z0-9ñ ]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 200);

/** Recuerda que, en esta bodega (y con este proveedor), `texto` es el insumo `insumoId`. Con `conv`, recuerda además
 *  cuántas unidades base del insumo trae 1 unidad del documento (p. ej. 1 «caja» = 12 UN), para convertir solo la próxima vez.
 *  Sin `conv` se mantiene la conversión que ya tenía, salvo que el alias pase a otro insumo (ahí se borra). */
export async function aprenderAlias(bodegaId: string, proveedorId: string | null, texto: string, insumoId: string, conv?: { factor: number; unidadDoc: string } | null) {
  const t = normTexto(texto);
  if (!t) return;
  const f = conv && Number.isFinite(conv.factor) && conv.factor > 0 ? conv.factor : null;
  const u = f ? conv!.unidadDoc.slice(0, 20) : null;
  try {
    await asegurarAlias();
    for (const p of proveedorId ? [proveedorId, ""] : [""]) {
      await prisma.$executeRawUnsafe(
        `INSERT INTO "InsumoAlias" ("bodegaId","proveedorId","texto","insumoId","factor","unidadDoc") VALUES ($1,$2,$3,$4,$5,$6)
         ON CONFLICT ("bodegaId","proveedorId","texto") DO UPDATE SET "insumoId"=EXCLUDED."insumoId", "veces"="InsumoAlias"."veces"+1, "updatedAt"=now(),
           "factor" = CASE WHEN EXCLUDED."factor" IS NOT NULL THEN EXCLUDED."factor" WHEN "InsumoAlias"."insumoId"<>EXCLUDED."insumoId" THEN NULL ELSE "InsumoAlias"."factor" END,
           "unidadDoc" = CASE WHEN EXCLUDED."factor" IS NOT NULL THEN EXCLUDED."unidadDoc" WHEN "InsumoAlias"."insumoId"<>EXCLUDED."insumoId" THEN NULL ELSE "InsumoAlias"."unidadDoc" END`,
        bodegaId, p, t, insumoId, f, u);
    }
  } catch (e) { console.error("[alias] no se pudo guardar:", (e as Error).message); }
}

// ─── Lectura con Claude ──────────────────────────────────────────────────────
const nulo = (type: string) => ({ anyOf: [{ type }, { type: "null" }] });
const ESQUEMA = {
  type: "object",
  additionalProperties: false,
  required: ["esDocumento", "tipo", "folio", "fecha", "proveedorNombre", "proveedorRut", "total", "preciosIncluyenIva", "lineas"],
  properties: {
    esDocumento: { type: "boolean" },
    tipo: { type: "string", enum: ["factura", "boleta", "nota_credito", "nota_entrega", "otro"] },
    folio: nulo("string"),
    fecha: nulo("string"),
    proveedorNombre: nulo("string"),
    proveedorRut: nulo("string"),
    total: nulo("number"),
    preciosIncluyenIva: { type: "boolean" },
    lineas: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["texto", "cantidad", "unidad", "precioUnitario", "totalLinea"],
        properties: {
          texto: { type: "string" },
          cantidad: nulo("number"),
          unidad: { type: "string", enum: ["kg", "g", "l", "ml", "un", "docena", "paquete", "caja", "bandeja", "atado", "otra"] },
          precioUnitario: nulo("number"),
          totalLinea: nulo("number"),
        },
      },
    },
  },
} as const;

const PROMPT = `Eres el asistente de bodega de un restaurante en Chile. La imagen o PDF es un documento de compra a un proveedor (factura, boleta, nota de crédito o guía/nota de entrega). Extrae sus datos.

- esDocumento: false si la imagen o PDF no es un documento de compra legible.
- tipo: "factura" (factura electrónica o afecta/exenta), "boleta", "nota_credito", "nota_entrega" (guía de despacho o nota de entrega) u "otro".
- folio: el N° del documento, solo los dígitos/letras del número (sin "N°").
- fecha: fecha de emisión en formato AAAA-MM-DD.
- proveedorNombre / proveedorRut: el EMISOR del documento (quien vende), no el cliente. RUT tal como aparece.
- total: el monto total a pagar del documento, en pesos, con IVA. Número sin puntos de miles.
- preciosIncluyenIva: true si los precios unitarios de las líneas ya incluyen IVA (normal en boletas); false si son netos (normal en facturas, que desglosan Neto + IVA).
- lineas: una por producto, en el orden del documento. "texto" = la descripción tal cual aparece (incluye formato, ej. "QUESO GAUDA LAMINADO 1KG"). "cantidad" y "unidad" = lo que se compró; si la descripción dice el peso o volumen por unidad (ej. "caja 10 kg" x 2) usa la cantidad total en esa unidad (20, "kg"). "precioUnitario" = precio por esa unidad, tal como lo muestra el documento. "totalLinea" = total de la línea.
- No inventes: si un dato no se ve, usa null. No incluyas como línea descuentos globales, despacho ni subtotales.
- Montos en pesos chilenos: el punto separa miles (12.500 = 12500).`;

export type Crudo = {
  esDocumento: boolean; tipo: string; folio: string | null; fecha: string | null; proveedorNombre: string | null; proveedorRut: string | null;
  total: number | null; preciosIncluyenIva: boolean;
  lineas: { texto: string; cantidad: number | null; unidad: string; precioUnitario: number | null; totalLinea: number | null }[];
};

type Archivo =
  | { kind: "image"; data: string; mediaType: "image/jpeg" | "image/png" | "image/webp" | "image/gif" }
  | { kind: "pdf"; data: string };

/** Baja la foto o el PDF del documento (PDF desde dic 2026: facturas electrónicas que llegan por correo). */
async function bajarArchivo(url: string): Promise<Archivo> {
  const r = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error("No se pudo descargar el documento");
  const buf = Buffer.from(await r.arrayBuffer());
  const ct = (r.headers.get("content-type") || "").toLowerCase();
  if (ct.includes("pdf") || urlEsPdf(url) || bytesSonPdf(buf)) {
    if (buf.length > PDF_MAX_BYTES) throw new Error("El PDF es muy grande (máximo 10 MB)");
    const n = await paginasPdf(buf);
    if (n != null && n > PDF_MAX_PAGINAS) throw new Error(`El PDF tiene ${n} páginas. Sube uno de hasta ${PDF_MAX_PAGINAS} páginas.`);
    return { kind: "pdf", data: buf.toString("base64") };
  }
  if (buf.length > 10 * 1024 * 1024) throw new Error("La foto es muy grande");
  const ext = url.split("?")[0].split(".").pop()?.toLowerCase() || "";
  const mediaType = ct.includes("png") || ext === "png" ? "image/png" : ct.includes("webp") || ext === "webp" ? "image/webp" : ct.includes("gif") || ext === "gif" ? "image/gif" : "image/jpeg";
  return { kind: "image", data: buf.toString("base64"), mediaType };
}

async function leerConClaude(fotoUrl: string, restaurantId: string, bodegaId: string): Promise<Crudo> {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("La lectura de fotos no está configurada");
  const arch = await bajarArchivo(fotoUrl);
  const client = new Anthropic();
  // Fallback del lado del servidor: si el modelo declina, la API reintenta sola con otro.
  const params = {
    model: MODELO,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "low", format: { type: "json_schema", schema: ESQUEMA } },
    messages: [{ role: "user", content: [
      arch.kind === "pdf"
        ? { type: "document", source: { type: "base64", media_type: "application/pdf", data: arch.data } }
        : { type: "image", source: { type: "base64", media_type: arch.mediaType, data: arch.data } },
      { type: "text", text: PROMPT },
    ] }],
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const res: any = await client.beta.messages.create(params as any);
  // Registro por local de cada lectura (tabla ApiUsage, action «bodega_leer_documento»,
  // meta.restaurantId): para saber cuántas facturas escaneó cada local y poder cobrarlas.
  await logClaudeUsage({ model: res.model || MODELO, inputTokens: res.usage?.input_tokens || 0, outputTokens: res.usage?.output_tokens || 0, action: "bodega_leer_documento",
    meta: { restaurantId, bodegaId, fotoUrl, pdf: arch.kind === "pdf", leida: res.stop_reason !== "refusal" } });
  if (res.stop_reason === "refusal") throw new Error("No pudimos leer este documento");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const txt = (res.content || []).filter((b: any) => b.type === "text").map((b: any) => b.text).join("");
  try { return JSON.parse(txt) as Crudo; } catch { throw new Error("No pudimos leer este documento"); }
}

// ─── Cruce con la bodega ─────────────────────────────────────────────────────
const RUIDO = new Set(["kg", "kgs", "kilo", "kilos", "gr", "grs", "g", "lt", "lts", "l", "ml", "cc", "un", "und", "unid", "unidad", "unidades", "caja", "cajas", "bolsa", "paquete", "pack", "x", "de", "del", "la", "el", "los", "las", "con", "sin", "y", "en", "por"]);
const tokens = (s: string) => normTexto(s).split(" ").filter((t) => t.length >= 3 && !RUIDO.has(t) && !/^\d/.test(t));
// Misma palabra o su singular/plural («tomates» ~ «tomate», «limones» ~ «limón»). Antes bastaba la raíz y
// «papa» calzaba con «papel»: «TOALLA PAPEL JUMBO» quedaba como el insumo Papa (dueño, dic 2026).
const mismaPalabra = (t: string, x: string) => t === x || t + "s" === x || x + "s" === t || t + "es" === x || x + "es" === t;
function parecido(a: string, b: string): number {
  const A = tokens(a), B = new Set(tokens(b));
  if (!A.length || !B.size) return 0;
  let hit = 0;
  for (const t of A) { if (B.has(t) || [...B].some((x) => mismaPalabra(t, x))) hit++; }
  // Cuánto del nombre (a) aparece en el texto (b): el texto del proveedor suele traer más palabras.
  return hit / A.length;
}

const UNI: Record<string, string> = { kg: "KG", g: "GR", l: "LT", ml: "ML", un: "UN", docena: "DOCENA", paquete: "PAQUETE", caja: "CAJA", bandeja: "BANDEJA", atado: "ATADO" };
/** Factor para pasar 1 unidad del documento a la unidad base del insumo (null = no convertible). */
function factor(docU: string, baseU: string): number | null {
  const d = UNI[docU];
  if (!d) return null;
  if (d === baseU) return 1;
  if (d === "KG" && baseU === "GR") return 1000;
  if (d === "GR" && baseU === "KG") return 0.001;
  if (d === "LT" && baseU === "ML") return 1000;
  if (d === "ML" && baseU === "LT") return 0.001;
  if (d === "DOCENA" && baseU === "UN") return 12;
  return null;
}

const rutN = (s: string | null | undefined) => (s || "").toUpperCase().replace(/[^0-9K]/g, "");

export async function leerDocumentoCompra(restaurantId: string, bodegaId: string, fotoUrl: string): Promise<DocumentoLeido> {
  return cruzarDocumento(bodegaId, await leerConClaude(fotoUrl, restaurantId, bodegaId));
}

/** Cruza lo leído con los proveedores, alias e insumos de la bodega. */
export async function cruzarDocumento(bodegaId: string, crudo: Crudo): Promise<DocumentoLeido> {
  if (!crudo.esDocumento) throw new Error("La foto no parece una factura, boleta o nota de crédito. Prueba con una foto más nítida.");

  const [provs, insumos] = await Promise.all([
    prisma.proveedor.findMany({ where: { bodegaId }, select: { id: true, nombre: true, rut: true, razonSocial: true } }),
    prisma.insumo.findMany({ where: { bodegaId }, select: { id: true, nombre: true, unidadBase: true } }),
  ]);

  // Proveedor: RUT exacto, si no por nombre.
  const rut = rutN(crudo.proveedorRut);
  let prov = rut.length >= 7 ? provs.find((p) => rutN(p.rut) === rut) : undefined;
  if (!prov && crudo.proveedorNombre) {
    const n = normTexto(crudo.proveedorNombre);
    prov = provs.find((p) => [p.nombre, p.razonSocial].some((x) => x && (normTexto(x) === n || (normTexto(x).length >= 4 && n.includes(normTexto(x))))))
      || provs.map((p) => ({ p, s: Math.max(parecido(p.nombre, crudo.proveedorNombre!), p.razonSocial ? parecido(p.razonSocial, crudo.proveedorNombre!) : 0) })).filter((x) => x.s >= 0.99).sort((a, b) => b.s - a.s)[0]?.p;
  }

  // Alias aprendidos de esta bodega (los del proveedor primero).
  let alias: { proveedorId: string; texto: string; insumoId: string; factor: number | null; unidadDoc: string | null }[] = [];
  try {
    await asegurarAlias();
    alias = await prisma.$queryRawUnsafe(`SELECT "proveedorId","texto","insumoId","factor","unidadDoc" FROM "InsumoAlias" WHERE "bodegaId"=$1`, bodegaId);
  } catch (e) { console.error("[alias] lectura:", (e as Error).message); }
  const existe = new Map(insumos.map((i) => [i.id, i]));

  const lineas: LineaLeida[] = (crudo.lineas || []).filter((l) => l.texto?.trim()).slice(0, 80).map((l) => {
    const t = normTexto(l.texto);
    const a = alias.find((x) => x.texto === t && x.proveedorId === (prov?.id || "") && existe.has(x.insumoId))
      || alias.find((x) => x.texto === t && x.proveedorId === "" && existe.has(x.insumoId));
    let ins = a ? existe.get(a.insumoId) : undefined;
    let match: LineaLeida["match"] = a ? "alias" : null;
    if (!ins) {
      // Todas las palabras del nombre del insumo deben estar; entre empates gana el nombre más largo
      // («Tomate cherry» antes que «Tomate» para «TOMATE CHERRY 250G»).
      const best = insumos.map((i) => ({ i, s: parecido(i.nombre, l.texto), n: tokens(i.nombre).length })).sort((x, y) => y.s - x.s || y.n - x.n)[0];
      if (best && best.s >= 0.99) { ins = best.i; match = "parecido"; }
    }
    // Cantidad y precio en la unidad del insumo; precio neto.
    let cantidad = l.cantidad != null && l.cantidad > 0 ? l.cantidad : null;
    let precio = l.precioUnitario != null && l.precioUnitario >= 0 ? l.precioUnitario : (l.totalLinea != null && cantidad ? l.totalLinea / cantidad : null);
    if (precio != null && crudo.preciosIncluyenIva) precio = precio / 1.19;
    const cantidadDoc = cantidad;
    let revisarUnidad = false, convertida = false;
    if (ins && cantidad != null) {
      let f = factor(l.unidad, ins.unidadBase);
      // Sin conversión estándar: la que el local confirmó la última vez para este mismo texto y unidad.
      if (f == null && a && a.insumoId === ins.id && a.factor && a.factor > 0 && a.unidadDoc === l.unidad) { f = a.factor; convertida = true; }
      if (f == null) revisarUnidad = true;
      else { cantidad = cantidad * f; if (precio != null) precio = precio / f; }
    }
    return {
      texto: l.texto.trim().slice(0, 200), cantidad: cantidad != null ? Math.round(cantidad * 1000) / 1000 : null, unidad: l.unidad,
      precioUnitNeto: precio != null ? Math.round(precio * 100) / 100 : null,
      insumoId: ins?.id || null, match, revisarUnidad, convertida, cantidadDoc,
    };
  });

  const tipo: TipoDoc = (["factura", "boleta", "nota_credito", "nota_entrega"] as const).includes(crudo.tipo as TipoDoc) ? (crudo.tipo as TipoDoc) : "factura";
  const fecha = crudo.fecha && /^\d{4}-\d{2}-\d{2}$/.test(crudo.fecha) ? crudo.fecha : null;
  return {
    tipo, folio: crudo.folio?.toString().replace(/^N[°º.]?\s*/i, "").trim().slice(0, 40) || null, fecha,
    total: crudo.total != null && crudo.total >= 0 ? Math.round(crudo.total) : null,
    proveedorNombre: crudo.proveedorNombre?.trim().slice(0, 120) || null, proveedorRut: crudo.proveedorRut?.trim().slice(0, 20) || null,
    proveedorId: prov?.id || null, lineas,
  };
}
