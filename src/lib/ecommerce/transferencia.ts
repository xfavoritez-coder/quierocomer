// Pago por transferencia en la tienda online (dueño, dic 2026). Los datos bancarios del local viven en
// ecommerceStoreConfig.datosTransferencia (fuera de parseStoreConfig, para que guardar la configuración de la tienda no
// los borre: ese guardado conserva las claves extra). Se editan en Configuración › Métodos de pago › Transferencia y se
// muestran al cliente en el checkout y en el seguimiento del pedido, con botones para copiar y para mandar el comprobante
// por WhatsApp. Sin datos completos, la transferencia funciona como antes («coordinas la transferencia»).

export type DatosTransferencia = { titular: string; rut: string; banco: string; tipoCuenta: string; numero: string; email: string };
export const TIPOS_CUENTA = ["Cuenta corriente", "Cuenta vista", "Cuenta RUT", "Cuenta de ahorro"] as const;

const txt = (v: unknown, max = 80) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export function limpiarDatosTransferencia(o: unknown): DatosTransferencia {
  const x = (o && typeof o === "object" ? o : {}) as Record<string, unknown>;
  return { titular: txt(x.titular), rut: txt(x.rut, 20), banco: txt(x.banco, 60), tipoCuenta: txt(x.tipoCuenta, 40), numero: txt(x.numero, 40), email: txt(x.email, 120) };
}

/** Normaliza lo guardado. Devuelve null si faltan los datos mínimos (titular, banco y número). */
export function datosTransferenciaDe(storeConfigRaw: unknown): DatosTransferencia | null {
  const o = storeConfigRaw && typeof storeConfigRaw === "object" && !Array.isArray(storeConfigRaw) ? (storeConfigRaw as Record<string, unknown>).datosTransferencia : null;
  const d = limpiarDatosTransferencia(o);
  return d.titular && d.banco && d.numero ? d : null;
}

const pesos = (n: number) => "$" + Math.round(n).toLocaleString("es-CL");

/** Texto para copiar todo de una vez (como lo pegan en la app del banco). */
export function textoTransferencia(d: DatosTransferencia, total?: number): string {
  return [d.titular, d.rut && "RUT " + d.rut, d.banco, d.tipoCuenta, d.numero && "N° " + d.numero, d.email, total != null && "Monto: " + pesos(total)].filter(Boolean).join("\n");
}

/** Link de WhatsApp para mandar el comprobante al local. */
export function linkComprobante(whatsapp: string | null | undefined, pedido: { numero?: string | number | null; total?: number | null; nombre?: string | null }): string | null {
  let n = String(whatsapp || "").replace(/\D/g, "");
  if (!n) return null;
  if (n.length === 9 && n.startsWith("9")) n = "56" + n;
  if (n.length === 8) n = "569" + n;
  const msg = "Hola! Te envío el comprobante de transferencia de mi pedido"
    + (pedido.numero ? " #" + pedido.numero : "")
    + (pedido.total != null ? " por " + pesos(pedido.total) : "")
    + (pedido.nombre ? " (a nombre de " + pedido.nombre + ")" : "") + ".";
  return "https://wa.me/" + n + "?text=" + encodeURIComponent(msg);
}
