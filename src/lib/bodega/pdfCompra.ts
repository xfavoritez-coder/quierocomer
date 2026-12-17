// Inventario › Compras: documento de compra en PDF (dic 2026).
// Muchas facturas electrónicas llegan en PDF al correo: se aceptan además de la foto.
// Tope de páginas para que cada lectura con IA cueste parecido a una foto.
import { PDFDocument } from "pdf-lib";

export const PDF_MAX_PAGINAS = 5;
export const PDF_MAX_BYTES = 10 * 1024 * 1024;

/** Termina en .pdf (sin contar ?query). */
export const urlEsPdf = (url: string) => /\.pdf$/i.test((url || "").split("?")[0]);

/** El contenido empieza como PDF («%PDF»). */
export const bytesSonPdf = (buf: Buffer) => buf.length > 4 && buf.subarray(0, 5).toString("latin1").startsWith("%PDF");

/** Cantidad de páginas, o null si no se pudo abrir (en ese caso no se bloquea por páginas). */
export async function paginasPdf(buf: Buffer): Promise<number | null> {
  try {
    const doc = await PDFDocument.load(buf, { ignoreEncryption: true, updateMetadata: false });
    return doc.getPageCount();
  } catch { return null; }
}
