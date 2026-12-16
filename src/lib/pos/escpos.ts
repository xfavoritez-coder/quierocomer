// Encoder ESC/POS de la comanda del POS, en el navegador.
// El POS renderiza aquí los bytes crudos y los manda (base64) al agente local,
// que solo los imprime "tal cual" (sin formatear). Impresora 80mm, 48 col.
//
// Portado de print-bridge/src/encoder.js (mismo formato que diseñó el POS).

import type { ComandaPayload, ComandaItem, CashClosePayload, KitchenComandaPayload, BoletaPayload, PrecuentaPayload, ComprobantePayload } from "./bridge";

const ESC = 0x1b;
const GS = 0x1d;
const WIDTH = 48;

// La comanda se imprime en ASCII puro: transliteramos acentos/ñ/signos a su letra
// base (á→a, Ñ→N, ü→u, etc). Así el texto sale 100% legible en CUALQUIER impresora
// térmica, sin depender de que la impresora soporte una tabla de códigos concreta
// (muchas no interpretan `ESC t 2`=PC850 y los acentos salían como basura).
const TRANSLIT: Record<string, string> = {
  "á": "a", "é": "e", "í": "i", "ó": "o", "ú": "u",
  "Á": "A", "É": "E", "Í": "I", "Ó": "O", "Ú": "U",
  "ñ": "n", "Ñ": "N", "ü": "u", "Ü": "U", "ç": "c", "Ç": "C", "°": "o",
  "à": "a", "è": "e", "ì": "i", "ò": "o", "ù": "u",
  "À": "A", "È": "E", "Ì": "I", "Ò": "O", "Ù": "U",
  "ä": "a", "ë": "e", "ï": "i", "ö": "o", "Ä": "A", "Ë": "E", "Ï": "I", "Ö": "O",
  "â": "a", "ê": "e", "î": "i", "ô": "o", "û": "u",
  "¿": "", "¡": "",
  // Recuadro → ASCII (por si algún payload trae líneas de caja).
  "─": "-", "│": "|", "┌": "+", "┐": "+", "└": "+", "┘": "+",
};

/** Formatea un RUT chileno con puntos y guion (12345678-9 → 12.345.678-9). */
function fmtRut(rut: string): string {
  const s = (rut || "").replace(/[^0-9kK]/g, "").toUpperCase();
  if (s.length < 2) return rut || "";
  const dv = s.slice(-1);
  const num = s.slice(0, -1).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return num + "-" + dv;
}

// Normaliza comillas tipográficas; el resto de caracteres se resuelve en text().
function normQuotes(s: string): string {
  return (s || "").replace(/[“”]/g, '"').replace(/[‘’]/g, "'");
}

class Enc {
  private bytes: number[] = [];
  raw(...b: number[]) { for (const x of b) this.bytes.push(x & 0xff); return this; }
  text(s: string) {
    for (const ch of normQuotes(s)) {
      const t = TRANSLIT[ch];
      if (t !== undefined) {                                        // acento → letra base ASCII
        for (let i = 0; i < t.length; i++) this.bytes.push(t.charCodeAt(i));
        continue;
      }
      const code = ch.charCodeAt(0);
      if (code < 0x80) this.bytes.push(code);                       // ASCII tal cual
      // cualquier otro no-ASCII sin mapeo se descarta (la impresora no lo entiende)
    }
    return this;
  }
  line(s = "") { this.text(s); this.bytes.push(0x0a); return this; }
  // ESC @ (init) + ESC t 2 (selecciona la tabla PC850 para los acentos).
  init() { return this.raw(ESC, 0x40).raw(ESC, 0x74, 0x02); }
  alignLeft() { return this.raw(ESC, 0x61, 0x00); }
  alignCenter() { return this.raw(ESC, 0x61, 0x01); }
  boldOn() { return this.raw(ESC, 0x45, 0x01); }
  boldOff() { return this.raw(ESC, 0x45, 0x00); }
  doubleOn() { return this.raw(GS, 0x21, 0x11); }
  doubleOff() { return this.raw(GS, 0x21, 0x00); }
  lf() { return this.raw(0x0a); }
  cut() { return this.raw(GS, 0x56, 0x42, 0x05); }
  // Imagen raster (ESC/POS GS v 0), estándar en toda térmica. `data` = filas de
  // `ceil(width/8)` bytes, MSB a la izquierda, 1 = negro. Se usa para el timbre
  // SII (PDF417 rasterizado). La longitud de datos debe ser EXACTA (si no, la
  // impresora espera más bytes y avanza papel): por eso width/height/data cuadran.
  rasterImage(width: number, height: number, data: number[]) {
    const bytesPerRow = Math.ceil(width / 8);
    this.raw(GS, 0x76, 0x30, 0x00, bytesPerRow & 0xff, (bytesPerRow >> 8) & 0xff, height & 0xff, (height >> 8) & 0xff);
    for (const b of data) this.bytes.push(b & 0xff);
    return this;
  }
  toBytes(): Uint8Array { return Uint8Array.from(this.bytes); }
}

// $ con separador de miles chileno.
function clp(n: number): string { return "$" + Math.round(n).toLocaleString("es-CL"); }

function lineColumns(left: string, right: string, width = WIDTH): string {
  const maxLeft = width - right.length - 1;
  const l = left.substring(0, maxLeft).padEnd(maxLeft, " ");
  return l + " " + right;
}

function wrapText(str: string, width = WIDTH, indent = 0): string {
  const words = str.split(" ");
  const lines: string[] = [];
  let current = " ".repeat(indent);
  for (const word of words) {
    if (current.length + word.length + 1 > width) {
      lines.push(current);
      current = " ".repeat(indent) + word;
    } else {
      current += (current.trim() ? " " : "") + word;
    }
  }
  if (current.trim()) lines.push(current);
  return lines.join("\n");
}

/** Precuenta para garzones (tipo "Consumo" de Toteat) → bytes ESC/POS crudos.
 *  NO fiscal. Incluye subtotal, propina sugerida y total con propina. */
export function encodePrecuenta(p: PrecuentaPayload): Uint8Array {
  const e = new Enc();
  const money = (n: number) => Math.round(n || 0).toLocaleString("es-CL"); // "17.900" sin $
  const subtotal = p.subtotal || 0;
  const tipPct = p.tipPct ?? 10;
  const propina = Math.round(subtotal * tipPct / 100);
  const total = subtotal + propina;
  const fecha = new Date().toLocaleString("es-CL", {
    timeZone: "America/Santiago", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
  }).replace(",", "");

  // Cabecera
  e.init().alignCenter();
  if (p.localName) e.boldOn().line(p.localName).boldOff();
  if (p.localAddress) e.line(p.localAddress);
  e.doubleOn().line("Consumo" + (p.tableLabel ? " (" + p.tableLabel + ")" : "")).doubleOff();

  // Datos
  e.alignLeft().line("=".repeat(WIDTH));
  if (p.orderRef) e.line(lineColumns("Comanda", p.orderRef));
  e.line(lineColumns("Fecha", fecha));
  if (p.covers) e.line(lineColumns("Comensales", String(p.covers)));
  if (p.garzon) e.line(lineColumns("Garzon", p.garzon));

  // Ítems
  e.line("-".repeat(WIDTH));
  e.line(lineColumns("Cant Producto", "Total"));
  e.line("-".repeat(WIDTH));
  for (const it of (p.items || [])) {
    const qty = String(it.quantity ?? 1);
    e.line(lineColumns(qty + "  " + (it.name || ""), money(it.total || 0)));
    for (const m of (it.modifiers || [])) e.line(lineColumns("   +" + (m.name || ""), "0"));
  }

  // Totales
  e.line("-".repeat(WIDTH));
  e.line(lineColumns("Total General Mesa", money(subtotal)));
  e.line(lineColumns("Consumo Cliente", money(subtotal)));
  e.line(lineColumns("Propina Sugerida (" + tipPct + "%)", money(propina)));
  e.boldOn().line(lineColumns("Total c/propina", money(total))).boldOff();
  e.line("-".repeat(WIDTH));

  // Pie
  e.alignCenter().line("Muchas gracias por tu pedido");
  e.line("NO VALIDO COMO COMPROBANTE FISCAL");
  e.lf().lf().lf().cut();
  return e.toBytes();
}

/** Comprobante de pago (NO fiscal) → bytes ESC/POS crudos. Detalle, subtotal,
 *  descuento, propina, total cobrado, medios de pago y vuelto. */
export function encodeComprobante(p: ComprobantePayload): Uint8Array {
  const e = new Enc();
  const money = (n: number) => Math.round(n || 0).toLocaleString("es-CL");
  const fecha = p.fecha || new Date().toLocaleString("es-CL", {
    timeZone: "America/Santiago", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hour12: false,
  }).replace(",", "");

  // Cabecera
  e.init().alignCenter();
  if (p.localName) e.boldOn().line(p.localName).boldOff();
  if (p.localAddress) e.line(p.localAddress);
  e.line("-".repeat(WIDTH));
  e.boldOn().line("COMPROBANTE DE PAGO").boldOff();
  const ref = [p.orderRef ? "Pedido #" + p.orderRef : "", p.orderKind || ""].filter(Boolean).join(" - ");
  if (ref) e.line(ref);
  if (p.customer) e.line(p.customer);
  if (p.garzon) e.line("Garzon: " + p.garzon);
  e.line(fecha);

  // Ítems
  e.alignLeft().line("-".repeat(WIDTH));
  for (const it of (p.items || [])) {
    const name = String(it.quantity ?? 1) + " " + (it.name || "") + (it.courtesy ? " (cortesia)" : "");
    e.line(lineColumns(name, money(it.courtesy ? 0 : it.total || 0)));
  }
  if ((p.deliveryFee || 0) > 0) e.line(lineColumns("Despacho", money(p.deliveryFee || 0)));

  // Totales
  e.line("-".repeat(WIDTH));
  e.line(lineColumns("Subtotal", money(p.subtotal)));
  if ((p.otherDiscount || 0) > 0) e.line(lineColumns("Otros descuentos", "-" + money(p.otherDiscount || 0)));
  if ((p.discount || 0) > 0) e.boldOn().line(lineColumns(p.discountLabel || "Descuento", "-" + money(p.discount || 0))).boldOff();
  if ((p.tip || 0) > 0) e.line(lineColumns("Propina", money(p.tip || 0)));
  e.line("=".repeat(WIDTH));
  e.boldOn().raw(GS, 0x21, 0x01).line(lineColumns("TOTAL", clp(p.total))).doubleOff().boldOff();
  e.line("-".repeat(WIDTH));

  // Pagos
  for (const pay of (p.payments || [])) e.line(lineColumns(pay.label, money(pay.amount)));
  if ((p.change || 0) > 0) e.line(lineColumns("Vuelto", money(p.change || 0)));
  if ((p.payments || []).length || (p.change || 0) > 0) e.line("-".repeat(WIDTH));

  // Pie
  e.alignCenter().line("NO VALIDO COMO BOLETA");
  e.line("Gracias por tu compra");
  e.lf().lf().lf().cut();
  return e.toBytes();
}

/** Comanda de cocina → bytes ESC/POS crudos. */
export function encodeComanda(c: ComandaPayload): Uint8Array {
  const e = new Enc();
  const now = new Date();
  const hora = now.toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" });
  const cuenta = c.accountId ? "#" + c.accountId.slice(-4).toUpperCase() : "";

  let titulo = "";
  if (c.type === "mesa") titulo = "MESA " + (c.tableNumber || "?");
  else if (c.type === "retiro") titulo = "RETIRO" + (c.customerName ? " - " + c.customerName.toUpperCase() : "");
  else titulo = "MOSTRADOR";

  // Cabecera
  e.init().alignCenter().doubleOn().line(titulo).doubleOff();

  let subline = hora + "  " + cuenta;
  if (c.type === "retiro" && c.pickupTime) subline = "Retiro: " + c.pickupTime + "  " + hora;
  e.boldOff().line(subline);

  e.alignLeft().line(lineColumns("Garzon: " + (c.sentBy || "sistema"), "Ronda " + (c.roundNumber || 1)));
  if (c.customerPhone) e.line("Tel: " + c.customerPhone);
  e.line("=".repeat(WIDTH));

  // Ítems
  for (const item of (c.items || []) as ComandaItem[]) {
    const qty = String(item.quantity);
    const nameWidth = WIDTH - qty.length - 2;
    const name = (item.dish_name || "").toUpperCase();
    e.boldOn().line(qty + "x " + name.substring(0, nameWidth)).boldOff();

    if (item.modifiers && item.modifiers.length > 0) {
      for (const mod of item.modifiers) {
        const extra = mod.price_adjustment > 0 ? " (+$" + mod.price_adjustment.toLocaleString("es-CL") + ")" : "";
        e.line(wrapText("  + " + mod.name + extra, WIDTH, 4));
      }
    }
    if (item.note) {
      e.boldOn().line(wrapText("  !! " + item.note.toUpperCase(), WIDTH, 5)).boldOff();
    }
  }

  e.line("-".repeat(WIDTH)).lf().lf().lf().cut();
  return e.toBytes();
}

/** Cierre de caja (arqueo) → bytes ESC/POS crudos. Mismo agente que la comanda. */
export function encodeCashClose(c: CashClosePayload): Uint8Array {
  const e = new Enc();
  const money = (n: number) => "$" + (n || 0).toLocaleString("es-CL");

  // Cabecera
  e.init().alignCenter().doubleOn().line("CIERRE DE CAJA").doubleOff();
  if (c.restaurantName) e.boldOn().line(c.restaurantName).boldOff();
  e.line(c.date);
  e.line("Apertura " + c.openedAt + " - Cierre " + c.closedAt);
  e.alignLeft().line("=".repeat(WIDTH));

  // Ventas por medio de pago
  e.boldOn().line("VENTAS DEL TURNO  (" + (c.closedAccounts || 0) + " cuentas)").boldOff();
  for (const m of c.methods) {
    const right = money(m.amount) + (m.count ? "  (" + m.count + ")" : "");
    e.line(lineColumns(m.label, right));
  }
  e.line("-".repeat(WIDTH));
  e.line(lineColumns("Propinas", money(c.totalTips)));
  e.boldOn().line(lineColumns("TOTAL VENTAS", money(c.totalSales))).boldOff();
  e.line("=".repeat(WIDTH));

  // Arqueo de efectivo
  e.boldOn().line("ARQUEO DE EFECTIVO").boldOff();
  e.line(lineColumns("Apertura", money(c.opening)));
  e.line(lineColumns("Ventas en efectivo", money(c.cashSales)));
  // Movimientos de efectivo del turno (retiros e ingresos), cada uno con su motivo.
  // Van entre las ventas y el esperado, así el papel cuadra igual que la pantalla.
  const movs = c.movimientos || [];
  for (const m of movs) {
    const signo = m.tipo === "ingreso" ? "+" : "-";
    const etiqueta = (m.tipo === "ingreso" ? "Ingreso" : "Retiro") + (m.motivo ? " - " + m.motivo : "");
    e.line(lineColumns(etiqueta, signo + money(m.monto)));
  }
  e.line(lineColumns("Efectivo esperado", money(c.expectedCash)));
  if (c.countedCash != null) {
    e.line(lineColumns("Efectivo contado", money(c.countedCash)));
    e.line("-".repeat(WIDTH));
    const diff = c.difference ?? 0;
    const tag = diff === 0 ? "" : diff < 0 ? "  (faltante)" : "  (sobrante)";
    e.boldOn().line(lineColumns("DIFERENCIA", money(Math.abs(diff)) + tag)).boldOff();
  } else {
    e.line("-".repeat(WIDTH));
    e.line("Efectivo no contado");
  }

  if (c.note) {
    e.line("-".repeat(WIDTH));
    e.line(wrapText("Nota: " + c.note, WIDTH, 0));
  }

  e.line("-".repeat(WIDTH)).lf().lf().lf().cut();
  return e.toBytes();
}

/** Comanda de COCINA (letra grande) → bytes ESC/POS crudos.
 *  Pensada para cocina: nombres de producto en doble tamaño, modificadores y
 *  notas, nombre del cliente y número de pedido grandes, dirección. SIN precios. */
export function encodeKitchenComanda(c: KitchenComandaPayload): Uint8Array {
  const e = new Enc();
  const now = new Date();
  const hora = now.toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" });

  // Mesa normalizada: tableNumber puede venir como "13" o como "Mesa 13" (según
  // el flujo). Evita "MESA Mesa 13" y, si no hay mesa, no imprime "MESA ?".
  const mesaRaw = c.type === "mesa" ? String(c.tableNumber || "").trim() : "";
  const mesaLabel = mesaRaw ? (/^mesa\b/i.test(mesaRaw) ? mesaRaw.toUpperCase() : "MESA " + mesaRaw) : "";
  let titulo = "";
  if (c.type === "mesa") titulo = mesaLabel; // puede quedar vacío → no se imprime
  else if (c.type === "retiro") titulo = "RETIRO";
  else if (c.type === "delivery") titulo = "DELIVERY";
  else titulo = "MOSTRADOR";

  // Cabecera: número de pedido GRANDE
  e.init().alignCenter();
  // Banner destacado (ej. ANULACION): productos que se ELIMINARON del pedido. Va
  // arriba de todo, en doble tamaño e invertido, para que en cocina no se confunda
  // con una comanda normal.
  if (c.banner && c.banner.trim()) {
    const b = c.banner.trim().toUpperCase();
    e.doubleOn().boldOn().line("*** " + b + " ***").boldOff().doubleOff();
    e.boldOn().line("NO PREPARAR / RETIRAR").boldOff();
    e.line("-".repeat(WIDTH));
  }
  e.doubleOn().boldOn().line(c.orderLabel).boldOff().doubleOff();
  // No duplicar la mesa cuando el orderLabel ya la trae (ej. "Mesa 13"), ni
  // imprimir un título vacío ("MESA ?" ya no existe).
  const orderLabelTraeMesa = /mesa/i.test(String(c.orderLabel || ""));
  if (titulo && !(c.type === "mesa" && orderLabelTraeMesa)) e.boldOn().line(titulo).boldOff();
  // Mesa: garzón que atiende (bajo el título, antes de la hora).
  if (c.type === "mesa" && c.waiter) e.boldOn().line("Garzon: " + c.waiter).boldOff();
  e.line(hora);

  // Cliente GRANDE + datos de entrega
  if (c.customerName) {
    e.lf().doubleOn().boldOn().line(c.customerName.toUpperCase()).boldOff().doubleOff();
  }
  if (c.type === "delivery" && c.customerAddress) {
    e.boldOn().line(wrapText(c.customerAddress, WIDTH, 0)).boldOff();
  }
  // El teléfono del cliente NO va en la comanda de cocina: es dato de caja.
  if (c.type === "retiro" && c.pickupTime) e.boldOn().line("Retiro: " + c.pickupTime).boldOff();

  e.alignLeft().line("=".repeat(WIDTH));

  // Ítems — nombre del producto en DOBLE tamaño
  for (const item of (c.items || []) as ComandaItem[]) {
    const qty = String(item.quantity);
    const name = (item.dish_name || "").toUpperCase();
    e.doubleOn().boldOn().line(qty + "x " + name).boldOff().doubleOff();

    if (item.modifiers && item.modifiers.length > 0) {
      for (const mod of item.modifiers) {
        e.line(wrapText("  + " + mod.name, WIDTH, 4)); // sin precio
      }
    }
    if (item.note) {
      e.boldOn().line(wrapText("  !! " + item.note.toUpperCase(), WIDTH, 5)).boldOff();
    }
    e.lf();
  }

  // Nota libre del cliente (campo "Notas" del checkout): bloque destacado al final.
  if (c.customerNote && c.customerNote.trim()) {
    e.line("-".repeat(WIDTH));
    e.alignCenter().boldOn().line("** NOTA DEL CLIENTE **").boldOff().alignLeft();
    e.boldOn().line(wrapText(c.customerNote.trim().toUpperCase(), WIDTH, 0)).boldOff();
  }

  // Repetir la mesa al final: en cocina, al cortar la comanda, la mesa queda
  // visible al tiro sin tener que buscar la cabecera. Solo si se conoce la mesa.
  if (mesaLabel) {
    e.line("-".repeat(WIDTH));
    e.alignCenter().doubleOn().boldOn().line(mesaLabel).boldOff().doubleOff().alignLeft();
  }

  e.line("-".repeat(WIDTH)).lf().lf().lf().cut();
  return e.toBytes();
}

/**
 * Boleta electrónica (representación impresa térmica 80mm) → bytes ESC/POS.
 * Cabecera emisor + folio, detalle, total, y el TIMBRE SII como PDF417 nativo.
 */
export function encodeBoleta(b: BoletaPayload): Uint8Array {
  const e = new Enc();
  e.init().alignCenter();
  if (b.sandbox) e.boldOn().line("*** SANDBOX - SIN VALIDEZ TRIBUTARIA ***").boldOff();

  // Emisor (razón social destacada, giro y dirección).
  e.boldOn().doubleOn().line(b.emisorName || "").doubleOff().boldOff();
  if (b.emisorGiro) e.line(wrapText(b.emisorGiro, WIDTH));
  if (b.emisorAddress) e.line(wrapText(b.emisorAddress, WIDTH));
  e.lf();

  // Recuadro: R.U.T. + BOLETA ELECTRONICA + N° (centrado en el papel).
  const BOXW = 42;
  const inner = BOXW - 2;
  const pad = " ".repeat(Math.max(0, Math.floor((WIDTH - BOXW) / 2)));
  const boxRow = (s: string) => {
    const c = s.length > inner ? s.slice(0, inner) : s;
    const t = inner - c.length, l = Math.floor(t / 2), r = t - l;
    e.alignLeft().text(pad + "│" + " ".repeat(l)).boldOn().text(c).boldOff().text(" ".repeat(r) + "│").lf();
  };
  e.alignLeft().line(pad + "┌" + "─".repeat(inner) + "┐");
  boxRow("R.U.T. " + fmtRut(b.emisorRut));
  boxRow("BOLETA ELECTRONICA");
  boxRow("N° " + String(b.folio));
  e.line(pad + "└" + "─".repeat(inner) + "┘");
  e.alignCenter().line(b.siiOffice || (b.sandbox ? "S.I.I. - SANDBOX" : "S.I.I."));

  // Fecha (etiqueta izquierda, valor derecha).
  e.alignLeft().lf().line(lineColumns("Fecha", b.fecha));
  e.line("-".repeat(WIDTH));

  // Detalle: nombre en una línea y "cant x $unitario .......... $total" debajo.
  for (const it of b.items || []) {
    e.alignLeft().line(wrapText(it.name, WIDTH));
    e.line(lineColumns(`${it.qty} x ${clp(it.price)}`, clp(it.qty * it.price)));
  }
  e.line("-".repeat(WIDTH));

  // Desglose Neto / IVA / TOTAL (boleta afecta 39: el total incluye IVA).
  const neto = Math.round(b.total / 1.19);
  const iva = b.total - neto;
  e.line(lineColumns("Neto", clp(neto)));
  e.line(lineColumns("IVA 19%", clp(iva)));
  e.boldOn().doubleOn().line(lineColumns("TOTAL", clp(b.total), 24)).doubleOff().boldOff();
  e.lf();

  // Timbre electrónico SII (PDF417 rasterizado) centrado + pie legal.
  if (b.tedRaster && b.tedRaster.data && b.tedRaster.data.length) {
    e.alignCenter();
    e.rasterImage(b.tedRaster.width, b.tedRaster.height, b.tedRaster.data);
    e.lf().line("Timbre Electronico SII");
    if (b.resolution) e.line(b.resolution);
    e.line("Verifique documento en: www.sii.cl");
  }

  e.alignLeft().lf().lf().lf().cut();
  return e.toBytes();
}

/** Recibo a partir de un raster ya listo (p. ej. el PDF de SharkPOS rasterizado). */
export function encodeRasterReceipt(r: { width: number; height: number; data: number[] }): Uint8Array {
  const e = new Enc();
  e.init().alignCenter().rasterImage(r.width, r.height, r.data);
  e.alignLeft().lf().lf().lf().cut();
  return e.toBytes();
}

/** Comanda de prueba (para el botón "Imprimir prueba"). */
export function encodeTest(): Uint8Array {
  return encodeComanda({
    jobId: "test",
    type: "mesa",
    tableNumber: "5",
    accountId: "ABCD1234",
    roundNumber: 1,
    sentBy: "garzon",
    items: [
      { quantity: 2, dish_name: "Special Roll Salmon", modifiers: [{ name: "Sin palta", price_adjustment: 0 }] },
      { quantity: 1, dish_name: "Gyoza Vegetariana", modifiers: [], note: "Sin salsa de soya por favor" },
    ],
  });
}

/** Bytes → base64 (para mandarlos en el JSON al agente local). */
export function bytesToBase64(bytes: Uint8Array): string {
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + chunk)) as unknown as number[]);
  }
  return typeof btoa !== "undefined" ? btoa(bin) : Buffer.from(bytes).toString("base64");
}
