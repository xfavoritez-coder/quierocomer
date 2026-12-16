// Impresión en la impresora integrada de dispositivos iMin (POS Android).
//
// A diferencia del agente de Windows (que recibe bytes ESC/POS crudos por HTTP),
// los iMin se imprimen desde el propio navegador del dispositivo con el SDK web
// oficial de iMin (imin-printer, UMD, MIT). El SDK conecta por WebSocket a un
// servicio local del equipo (ws://127.0.0.1:8081/websocket) y expone métodos de
// texto (setAlignment/setTextSize/printText/…). Como es 127.0.0.1, el navegador
// NO lo bloquea por mixed-content aunque la página sea HTTPS (igual que el agente
// en http://localhost:7777).
//
// El SDK se auto-aloja en /imin-printer.min.js y expone window.IminPrinter.
// Solo funciona cuando la página corre EN el propio dispositivo iMin.
import type { KitchenComandaPayload, ComandaPayload } from "./bridge";

type ConnectType = "SPI" | "USB" | "Bluetooth";

interface IminInstance {
  connect(): Promise<boolean>;
  initPrinter(connectType?: ConnectType): void;
  getPrinterStatus(connectType?: ConnectType): Promise<{ value: number; text: string }>;
  setAlignment(a: 0 | 1 | 2): void;
  setTextSize(size: number): void;
  setTextStyle(style: 0 | 1 | 2 | 3): void;
  setPageFormat(style: 0 | 1): void;
  setTextWidth(width: number): void;
  printText(text: string, type?: 0 | 1 | 2): void;
  printAndFeedPaper(height: number): void;
  partialCut(): void;
}
interface IminCtor { new (ip?: string): IminInstance }
declare global { interface Window { IminPrinter?: IminCtor } }

const SDK_URL = "/imin-printer.min.js";
const LS_IP = "pos_imin_ip";
const LS_CONNTYPE = "pos_imin_conntype"; // "auto" | ConnectType
const LS_AUTOPRINT = "pos_imin_autoprint"; // "1" => este equipo imprime tienda online solo
const LS_AUTOPRINT_SINCE = "pos_imin_autoprint_since"; // ISO: desde cuándo (se fija al activar)

// ── Impresión automática por equipo (iMin) ───────────────────────
// Flag POR DISPOSITIVO (no por local): marca al equipo iMin que tiene la
// impresora como el que imprime automáticamente los pedidos de tienda online,
// sin necesidad de dejar abierta la pantalla de Pedidos. Debe encenderse en UN
// SOLO equipo del local para no duplicar comandas. Lee PosAutoPrint.
export function getIminAutoPrint(): boolean {
  if (typeof window === "undefined") return false;
  return localStorage.getItem(LS_AUTOPRINT) === "1";
}
// Momento desde el cual este equipo empezó a auto-imprimir. Los pedidos
// anteriores se consideran historial (se confirman en la cola sin imprimir)
// para no soltar una ráfaga de comandas viejas al activar.
export function getIminAutoPrintSince(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(LS_AUTOPRINT_SINCE);
}
export function setIminAutoPrint(on: boolean): void {
  if (typeof window === "undefined") return;
  if (on) {
    localStorage.setItem(LS_AUTOPRINT, "1");
    if (!localStorage.getItem(LS_AUTOPRINT_SINCE)) localStorage.setItem(LS_AUTOPRINT_SINCE, new Date().toISOString());
  } else {
    localStorage.setItem(LS_AUTOPRINT, "0");
    localStorage.removeItem(LS_AUTOPRINT_SINCE);
  }
  try { window.dispatchEvent(new Event("pos-imin-autoprint-change")); } catch { /* noop */ }
}

export function getIminIp(): string {
  if (typeof window === "undefined") return "127.0.0.1";
  return localStorage.getItem(LS_IP) || "127.0.0.1";
}
export function setIminIp(ip: string): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(LS_IP, (ip || "127.0.0.1").trim());
  reset();
}
export function getIminConnType(): "auto" | ConnectType {
  if (typeof window === "undefined") return "auto";
  return (localStorage.getItem(LS_CONNTYPE) as any) || "auto";
}
export function setIminConnType(t: "auto" | ConnectType): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(LS_CONNTYPE, t);
  reset();
}

// ── Carga del SDK + conexión (singleton) ──────────────────────────
let sdkPromise: Promise<IminCtor> | null = null;
function loadSdk(): Promise<IminCtor> {
  if (typeof window === "undefined") return Promise.reject(new Error("sin window"));
  if (window.IminPrinter) return Promise.resolve(window.IminPrinter);
  if (sdkPromise) return sdkPromise;
  sdkPromise = new Promise<IminCtor>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = SDK_URL;
    s.async = true;
    s.onload = () => { window.IminPrinter ? resolve(window.IminPrinter) : reject(new Error("SDK iMin no expuso IminPrinter")); };
    s.onerror = () => { sdkPromise = null; reject(new Error("No se pudo cargar el SDK de iMin")); };
    document.head.appendChild(s);
  });
  return sdkPromise;
}

let inst: IminInstance | null = null;
let connType: ConnectType = "SPI";
let connectPromise: Promise<IminInstance> | null = null;

function reset() { inst = null; connectPromise = null; }

// getPrinterStatus resuelve por callback del WebSocket; si el canal pedido no es
// el de este modelo, puede no responder nunca. Timeout para no colgar la
// autodetección (ej. probar SPI en un D4, que es USB) → devuelve null y se sigue.
function statusWithTimeout(p: IminInstance, t: ConnectType, ms: number): Promise<{ value: number; text: string } | null> {
  return Promise.race([
    p.getPrinterStatus(t).catch(() => null),
    new Promise<null>((res) => setTimeout(() => res(null), ms)),
  ]);
}

// Conecta e inicializa. Si el tipo de conexión está en "auto", prueba SPI → USB →
// Bluetooth hasta que el estado de la impresora deje de ser "no conectada".
async function ensure(): Promise<IminInstance> {
  if (inst) return inst;
  if (connectPromise) return connectPromise;
  connectPromise = (async () => {
    const Ctor = await loadSdk();
    const p = new Ctor(getIminIp());
    const ok = await p.connect();
    if (!ok) { connectPromise = null; throw new Error("No se encontró el servicio de impresión iMin en este equipo"); }
    const pref = getIminConnType();
    const order: ConnectType[] = pref === "auto" ? ["SPI", "USB", "Bluetooth"] : [pref];
    let chosen: ConnectType | null = null;
    for (const t of order) {
      p.initPrinter(t);
      // value >= 0 → la impresora respondió por ese canal (0 = normal; 3/7/8 = sin
      // papel/tapa, pero conectada). value < 0 o sin respuesta → no es ese canal.
      const st = await statusWithTimeout(p, t, 2000);
      if (st && st.value >= 0) { chosen = t; break; }
    }
    if (!chosen) {
      // Ningún canal respondió "conectado". Usamos el primero de la preferencia
      // igual (algunos modelos no devuelven estado pero sí imprimen).
      chosen = order[0];
      p.initPrinter(chosen);
    }
    connType = chosen;
    inst = p;
    return p;
  })();
  try { return await connectPromise; }
  catch (e) { connectPromise = null; throw e; }
}

// ── Estado (para la UI de configuración) ──────────────────────────
export async function iminGetStatus(): Promise<{ ok: boolean; connType?: ConnectType; statusValue?: number; statusText?: string; error?: string }> {
  try {
    const p = await ensure();
    const st = await statusWithTimeout(p, connType, 2500);
    if (st) return { ok: st.value >= 0, connType, statusValue: st.value, statusText: st.text };
    return { ok: true, connType };
  } catch (e) {
    reset();
    return { ok: false, error: e instanceof Error ? e.message : "Sin conexión con iMin" };
  }
}

// ── Builder de recibo con las llamadas nativas de iMin ────────────
const SIZE_BASE = 28;
const SIZE_BIG = 48;

class IminDoc {
  private p: IminInstance;
  private cols: number;
  constructor(p: IminInstance, paperWidth: 58 | 80) {
    this.p = p;
    this.cols = paperWidth === 58 ? 32 : 46; // guiones de separador (sin desbordar)
    p.initPrinter(connType);
    p.setPageFormat(paperWidth === 58 ? 1 : 0);
    this.reset();
  }
  reset() { this.p.setAlignment(0); this.p.setTextSize(SIZE_BASE); this.p.setTextStyle(0); return this; }
  center() { this.p.setAlignment(1); return this; }
  left() { this.p.setAlignment(0); return this; }
  // Línea normal
  line(t = "") { this.p.setTextSize(SIZE_BASE); this.p.setTextStyle(0); this.p.printText(t); return this; }
  // Línea en negrita (tamaño base)
  bold(t: string) { this.p.setTextSize(SIZE_BASE); this.p.setTextStyle(1); this.p.printText(t); this.p.setTextStyle(0); return this; }
  // Línea grande + negrita (equivalente al "doble" del ESC/POS)
  big(t: string) { this.p.setTextSize(SIZE_BIG); this.p.setTextStyle(1); this.p.printText(t); this.p.setTextSize(SIZE_BASE); this.p.setTextStyle(0); return this; }
  // Texto largo con ajuste de línea (modificadores, direcciones, notas)
  wrap(t: string, boldIt = false) { this.p.setTextSize(SIZE_BASE); this.p.setTextStyle(boldIt ? 1 : 0); this.p.printText(t, 1); this.p.setTextStyle(0); return this; }
  div(ch = "-") { this.line(ch.repeat(this.cols)); return this; }
  blank() { this.p.printText(""); return this; }
  feedCut() { this.p.printText(""); this.p.printText(""); this.p.printAndFeedPaper(80); this.p.partialCut(); return this; }
}

// ── Comanda de cocina (replica encodeKitchenComanda) ──────────────
export async function iminPrintKitchenComanda(c: KitchenComandaPayload, opts?: { paperWidth?: 58 | 80 }): Promise<{ ok: boolean; jobId?: string; error?: string }> {
  try {
    const p = await ensure();
    const d = new IminDoc(p, opts?.paperWidth ?? 80);
    const now = new Date();
    const hora = now.toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" });

    const mesaRaw = c.type === "mesa" ? String(c.tableNumber || "").trim() : "";
    const mesaLabel = mesaRaw ? (/^mesa\b/i.test(mesaRaw) ? mesaRaw.toUpperCase() : "MESA " + mesaRaw) : "";
    let titulo = "";
    if (c.type === "mesa") titulo = mesaLabel;
    else if (c.type === "retiro") titulo = "RETIRO";
    else if (c.type === "delivery") titulo = "DELIVERY";
    else titulo = "MOSTRADOR";

    d.center();
    if (c.banner && c.banner.trim()) {
      d.big("*** " + c.banner.trim().toUpperCase() + " ***");
      d.bold("NO PREPARAR / RETIRAR");
      d.div();
    }
    d.big(c.orderLabel);
    const orderLabelTraeMesa = /mesa/i.test(String(c.orderLabel || ""));
    if (titulo && !(c.type === "mesa" && orderLabelTraeMesa)) d.bold(titulo);
    if (c.type === "mesa" && c.waiter) d.bold("Garzon: " + c.waiter);
    d.line(hora);

    if (c.customerName) { d.blank(); d.big(c.customerName.toUpperCase()); }
    if (c.type === "delivery" && c.customerAddress) d.wrap(c.customerAddress, true);
    // El teléfono del cliente NO va en la comanda de cocina: es dato de caja.
    if (c.type === "retiro" && c.pickupTime) d.bold("Retiro: " + c.pickupTime);

    d.left().div("=");

    for (const item of (c.items || [])) {
      d.big(String(item.quantity) + "x " + (item.dish_name || "").toUpperCase());
      if (item.modifiers && item.modifiers.length) {
        for (const mod of item.modifiers) d.wrap("  + " + mod.name);
      }
      if (item.note) d.wrap("  !! " + item.note.toUpperCase(), true);
      d.blank();
    }

    if (c.customerNote && c.customerNote.trim()) {
      d.div();
      d.center().bold("** NOTA DEL CLIENTE **");
      d.wrap(c.customerNote.trim().toUpperCase(), true);
      d.left();
    }

    if (mesaLabel) { d.div(); d.center().big(mesaLabel); d.left(); }

    d.div().feedCut();
    return { ok: true, jobId: c.jobId };
  } catch (e) {
    reset();
    return { ok: false, error: e instanceof Error ? e.message : "Error de impresión iMin" };
  }
}

// ── Comanda normal (por ronda) ────────────────────────────────────
export async function iminPrintComanda(c: ComandaPayload, opts?: { paperWidth?: 58 | 80 }): Promise<{ ok: boolean; jobId?: string; error?: string }> {
  try {
    const p = await ensure();
    const d = new IminDoc(p, opts?.paperWidth ?? 80);
    const now = new Date();
    const hora = now.toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" });
    const titulo = c.type === "mesa" ? "MESA " + (c.tableNumber || "") : c.type === "retiro" ? "RETIRO" : "MOSTRADOR";

    d.center().big(titulo);
    if (c.customerName) d.bold(c.customerName);
    if (c.customerPhone) d.line("Tel: " + c.customerPhone);
    if (c.type === "retiro" && c.pickupTime) d.bold("Retiro: " + c.pickupTime);
    d.line("Ronda " + c.roundNumber + "  ·  " + hora);
    if (c.sentBy) d.line("Por: " + c.sentBy);
    d.left().div("=");
    for (const item of (c.items || [])) {
      d.big(String(item.quantity) + "x " + (item.dish_name || "").toUpperCase());
      if (item.modifiers && item.modifiers.length) {
        for (const mod of item.modifiers) d.wrap("  + " + mod.name);
      }
      if (item.note) d.wrap("  !! " + item.note.toUpperCase(), true);
      d.blank();
    }
    d.div().feedCut();
    return { ok: true, jobId: c.jobId };
  } catch (e) {
    reset();
    return { ok: false, error: e instanceof Error ? e.message : "Error de impresión iMin" };
  }
}

// ── Comanda de prueba ─────────────────────────────────────────────
export async function iminPrintTest(opts?: { paperWidth?: 58 | 80 }): Promise<{ ok: boolean; error?: string }> {
  const r = await iminPrintKitchenComanda({
    jobId: "test-imin", type: "delivery", orderLabel: "#TEST",
    customerName: "Juan Pérez", customerPhone: "+56 9 1234 5678",
    customerAddress: "Av. Siempre Viva 742, depto 3B", sentBy: "prueba",
    items: [
      { quantity: 2, dish_name: "Roll California", modifiers: [{ name: "Sin palta", price_adjustment: 0 }], note: "Bien frío" },
      { quantity: 1, dish_name: "Gyoza de verdura", modifiers: [], note: "Sin salsa de soya" },
    ],
  }, opts);
  return { ok: r.ok, error: r.error };
}
