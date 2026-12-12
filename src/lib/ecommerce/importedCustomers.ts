// ═══════════════════════════════════════════════════════════
//  Clientes importados de bases externas (p.ej. Hand Roll desde otro sistema).
//  SOLO contactos: se guardan en la tabla ImportedCustomer y se muestran en
//  /panel/clientes fusionados por teléfono/email. NO alimentan reportes de ventas.
//  Este módulo: parseo de CSV (auto-detecta columnas), upsert y lectura para la lista.
// ═══════════════════════════════════════════════════════════
import { phoneKey } from "@/lib/ecommerce/phoneCL";

const DIA = 86400000;
export type EstadoImp = "activo" | "nuevo" | "riesgo" | "perdido";

export interface ImportedRecord {
  restaurantId: string;
  dedupKey: string;
  phoneKey: string;
  phoneRaw: string | null;
  email: string | null;
  name: string | null;
  address: string | null;
  orders: number;
  totalSpent: number;
  avgTicket: number;
  lastOrderAt: Date | null;
  firstOrderAt: Date | null;
  favDay: string | null;
  favProduct: string | null;
  source: string | null;
}

const normEmail = (e: string | null | undefined) => (e || "").replace(/\s+/g, "").toLowerCase();
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/** Parser CSV mínimo: respeta comillas dobles y separador configurable (auto: ; o ,). */
export function parseCsv(text: string): string[][] {
  const clean = text.replace(/^﻿/, ""); // quita BOM
  // Detectar separador por la primera línea (fuera de comillas).
  const firstLine = clean.slice(0, clean.indexOf("\n") >= 0 ? clean.indexOf("\n") : clean.length);
  const sep = (firstLine.split(";").length >= firstLine.split(",").length) ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i];
    if (inQuotes) {
      if (c === '"') {
        if (clean[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else field += c;
    } else if (c === '"') inQuotes = true;
    else if (c === sep) { row.push(field); field = ""; }
    else if (c === "\n") { row.push(field); rows.push(row); row = []; field = ""; }
    else if (c === "\r") { /* ignore */ }
    else field += c;
  }
  if (field.length || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim() !== ""));
}

/** Fecha DD/MM/YYYY (o D/M/YYYY) → Date a mediodía UTC (evita off-by-one por zona horaria). */
function parseFechaDMY(s: string | undefined): Date | null {
  if (!s) return null;
  const m = s.trim().match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
  if (!m) return null;
  const d = +m[1], mo = +m[2], y = m[3].length === 2 ? 2000 + +m[3] : +m[3];
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const t = Date.UTC(y, mo - 1, d, 12, 0, 0);
  return Number.isFinite(t) ? new Date(t) : null;
}

function parseMonto(s: string | undefined): number {
  if (!s) return 0;
  // "1666000.00" / "1.666.000" / "16175" → entero CLP
  const cleaned = s.replace(/[^\d.,-]/g, "");
  if (!cleaned) return 0;
  // Si hay punto seguido de exactamente 2 decimales al final, tratarlo como decimal.
  const dec = cleaned.match(/^(.*)[.,](\d{2})$/);
  const entero = dec ? dec[1].replace(/[.,]/g, "") : cleaned.replace(/[.,]/g, "");
  const n = parseInt(entero || "0", 10);
  return Number.isFinite(n) ? Math.max(0, n) : 0;
}

/** Localiza el índice de una columna por candidatos (normalizados, por inclusión). */
function col(headers: string[], test: (h: string) => boolean): number {
  for (let i = 0; i < headers.length; i++) if (test(headers[i])) return i;
  return -1;
}

export interface ParseResult {
  records: ImportedRecord[];
  total: number;        // filas de datos leídas
  skipped: number;      // sin teléfono ni email válidos
  dupes: number;        // repetidos dentro del archivo (misma dedupKey)
  columns: Record<string, boolean>; // qué columnas se detectaron
}

/**
 * Convierte el texto CSV en registros listos para upsert.
 * Auto-detecta columnas (Nombre, Teléfono, Dirección, Pedidos, Total, Promedio,
 * Último pedido, Primer pedido, Día favorito, Producto favorito).
 */
export function parseClientesCsv(text: string, restaurantId: string, source = "import"): ParseResult {
  const rows = parseCsv(text);
  if (rows.length < 2) return { records: [], total: 0, skipped: 0, dupes: 0, columns: {} };
  const headers = rows[0].map(norm);

  const iName = col(headers, (h) => h === "nombre" || h.includes("nombre"));
  const iPhone = col(headers, (h) => h.includes("telefono") || h.includes("celular") || h === "fono" || h.includes("whatsapp"));
  const iAddr = col(headers, (h) => h.includes("direccion"));
  const iOrders = col(headers, (h) => h.includes("pedidos")); // plural → total de pedidos
  const iTotal = col(headers, (h) => h.includes("total"));
  const iAvg = col(headers, (h) => h.includes("promedio"));
  const iLast = col(headers, (h) => h.includes("ultimo") && h.includes("pedido"));
  const iFirst = col(headers, (h) => h.includes("primer") && h.includes("pedido"));
  const iFavDay = col(headers, (h) => h.includes("dia favorito") || h === "dia favorito");
  const iFavProd = col(headers, (h) => h.includes("producto favorito"));

  const columns = {
    nombre: iName >= 0, telefono: iPhone >= 0, direccion: iAddr >= 0, pedidos: iOrders >= 0,
    total: iTotal >= 0, promedio: iAvg >= 0, ultimoPedido: iLast >= 0, primerPedido: iFirst >= 0,
    diaFavorito: iFavDay >= 0, productoFavorito: iFavProd >= 0,
  };

  const at = (r: string[], i: number) => (i >= 0 && i < r.length ? (r[i] ?? "").trim() : "");
  const seen = new Map<string, ImportedRecord>();
  let skipped = 0, dupes = 0;
  const total = rows.length - 1;

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const phoneRaw = at(r, iPhone);
    const email = normEmail(at(r, iPhone) && at(r, iPhone).includes("@") ? at(r, iPhone) : "");
    const pk = phoneKey(phoneRaw);
    const pkValid = pk.length >= 8;
    const emailValid = /.+@.+\..+/.test(email);
    if (!pkValid && !emailValid) { skipped++; continue; }

    const dedupKey = pkValid ? "t:" + pk : "e:" + email;
    const orders = Math.max(1, parseInt(at(r, iOrders) || "0", 10) || 1);
    const totalSpent = parseMonto(at(r, iTotal));
    const avgTicket = iAvg >= 0 ? parseMonto(at(r, iAvg)) : (orders > 0 ? Math.round(totalSpent / orders) : 0);
    const rec: ImportedRecord = {
      restaurantId,
      dedupKey,
      phoneKey: pkValid ? pk : "",
      phoneRaw: phoneRaw || null,
      email: emailValid ? email : null,
      name: at(r, iName) || null,
      address: at(r, iAddr) || null,
      orders,
      totalSpent,
      avgTicket,
      lastOrderAt: parseFechaDMY(at(r, iLast)),
      firstOrderAt: parseFechaDMY(at(r, iFirst)),
      favDay: at(r, iFavDay) || null,
      favProduct: at(r, iFavProd) || null,
      source,
    };
    const prev = seen.get(dedupKey);
    if (prev) {
      dupes++;
      // Con teléfono/correo repetido en el archivo (mismo contacto o número compartido): nos quedamos
      // con el de último pedido más reciente; a igualdad, el de más pedidos. Es lo útil para recencia.
      const pL = prev.lastOrderAt?.getTime() ?? 0, nL = rec.lastOrderAt?.getTime() ?? 0;
      if (nL > pL || (nL === pL && rec.orders >= prev.orders)) seen.set(dedupKey, rec);
    } else seen.set(dedupKey, rec);
  }
  return { records: [...seen.values()], total, skipped, dupes, columns };
}

/** Estado del cliente importado según sus fechas/nº pedidos (mismos umbrales que estadoDe). */
export function estadoImportado(firstMs: number | null, lastMs: number | null, orders: number, now = Date.now()): { estado: EstadoImp; freq: number | null } {
  if (!lastMs) return { estado: "perdido", freq: null };
  const d = (now - lastMs) / DIA;
  const freq = orders >= 2 && firstMs && lastMs > firstMs ? Math.max(1, (lastMs - firstMs) / DIA / (orders - 1)) : null;
  if (freq === null) return { estado: d <= 45 ? "nuevo" : d <= 90 ? "riesgo" : "perdido", freq: null };
  if (d > 90) return { estado: "perdido", freq };
  if (d > 45) return { estado: d / freq >= 3 ? "perdido" : "riesgo", freq };
  const r = d / freq;
  return { estado: r < 1.5 ? "activo" : r < 3 ? "riesgo" : "perdido", freq };
}

export interface ImportadoParaLista {
  dedupKey: string;
  phoneKey: string;
  email: string;
  name: string;
  phoneRaw: string;
  orders: number;
  totalSpent: number;
  lastMs: number | null;
  firstMs: number | null;
  favProduct: string | null;
}

/** Lee los clientes importados de un conjunto de sucursales (para fusionar en la lista). */
export async function cargarImportados(restaurantIds: string[]): Promise<ImportadoParaLista[]> {
  if (!restaurantIds.length) return [];
  const { prisma } = await import("@/lib/prisma");
  let rows: Array<{
    dedupKey: string; phoneKey: string; email: string | null; name: string | null; phoneRaw: string | null;
    orders: number; totalSpent: number; lastOrderAt: Date | null; firstOrderAt: Date | null; favProduct: string | null;
  }>;
  try {
    rows = await prisma.importedCustomer.findMany({
      where: { restaurantId: { in: restaurantIds } },
      select: { dedupKey: true, phoneKey: true, email: true, name: true, phoneRaw: true, orders: true, totalSpent: true, lastOrderAt: true, firstOrderAt: true, favProduct: true },
    });
  } catch {
    return []; // tabla aún no creada en este entorno
  }
  // Dedup entre sucursales de la marca: una dedupKey = un contacto.
  const byKey = new Map<string, ImportadoParaLista>();
  for (const r of rows) {
    const prev = byKey.get(r.dedupKey);
    const item: ImportadoParaLista = {
      dedupKey: r.dedupKey,
      phoneKey: r.phoneKey || "",
      email: (r.email || "").toLowerCase(),
      name: r.name || "",
      phoneRaw: r.phoneRaw || "",
      orders: r.orders || 0,
      totalSpent: r.totalSpent || 0,
      lastMs: r.lastOrderAt ? r.lastOrderAt.getTime() : null,
      firstMs: r.firstOrderAt ? r.firstOrderAt.getTime() : null,
      favProduct: r.favProduct || null,
    };
    if (!prev || (item.lastMs ?? 0) > (prev.lastMs ?? 0)) byKey.set(r.dedupKey, item);
  }
  return [...byKey.values()];
}
