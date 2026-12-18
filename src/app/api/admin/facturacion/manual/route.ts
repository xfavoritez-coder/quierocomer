import { NextRequest, NextResponse } from "next/server";
import { checkAdminAuth, isSuperAdmin } from "@/lib/adminAuth";
import { emitirFactura, emitirNotaCredito, descargarPDF, enviarPorEmail } from "@/lib/simplefactura";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/admin/facturacion/manual
 * Emite una Factura Electrónica (DTE 33) MANUAL para cualquier receptor/producto,
 * sin relación con la suscripción automática de un local. Reutiliza el cliente ya
 * certificado de SimpleFactura (src/lib/simplefactura.ts → emitirFactura).
 *
 * Body: {
 *   tipo?: "factura" | "nota_credito",   // default "factura"
 *   receptor: { rut, razonSocial, giro, direccion, comuna, ciudad?, email? },
 *   items: [{ nombre, cantidad, precioUnitarioNeto, descripcion? }],
 *   enviarEmail?: boolean,
 *   // Solo para nota_credito (DTE 61): referencia al documento que se corrige/anula.
 *   referencia?: { folioFactura, fechaFactura, tipoDocRef?, codigo: 1|2|3, razon }
 * }
 * El monto neto se calcula desde los ítems; el IVA (19%) y el total los calcula la lib.
 */
type ItemIn = { nombre?: unknown; cantidad?: unknown; precioUnitarioNeto?: unknown; descripcion?: unknown };

export async function POST(req: NextRequest) {
  const authErr = checkAdminAuth(req);
  if (authErr) return authErr;
  if (!isSuperAdmin(req)) return NextResponse.json({ error: "Solo superadmin" }, { status: 403 });

  try {
    const body = await req.json().catch(() => ({}));
    const tipo = body?.tipo === "nota_credito" ? "nota_credito" : "factura";
    const receptor = (body?.receptor ?? {}) as Record<string, unknown>;
    const itemsRaw: ItemIn[] = Array.isArray(body?.items) ? body.items : [];
    const enviarEmail = !!body?.enviarEmail;
    const ref = (body?.referencia ?? {}) as Record<string, unknown>;

    const nonEmpty = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;

    // Receptor: obligatorios para factura (33) y nota de crédito (61).
    if (!nonEmpty(receptor.rut) || !nonEmpty(receptor.razonSocial) || !nonEmpty(receptor.giro)
        || !nonEmpty(receptor.direccion) || !nonEmpty(receptor.comuna)) {
      return NextResponse.json({
        error: "Faltan datos del receptor: RUT, razón social, giro, dirección y comuna son obligatorios.",
      }, { status: 400 });
    }

    // Ítems: nombre + cantidad > 0 + precio neto > 0.
    const items = itemsRaw
      .map((it) => ({
        nombre: String(it?.nombre ?? "").trim(),
        cantidad: Math.round(Number(it?.cantidad) || 0),
        precioUnitarioNeto: Math.round(Number(it?.precioUnitarioNeto) || 0),
        descripcion: nonEmpty(it?.descripcion) ? String(it?.descripcion).trim() : undefined,
      }))
      .filter((it) => it.nombre && it.cantidad > 0 && it.precioUnitarioNeto > 0);

    if (items.length === 0) {
      return NextResponse.json({
        error: "Agrega al menos un ítem con nombre, cantidad y precio neto válidos.",
      }, { status: 400 });
    }

    const montoNeto = items.reduce((s, it) => s + it.cantidad * it.precioUnitarioNeto, 0);

    const receptorNorm = {
      rut: String(receptor.rut).trim(),
      razonSocial: String(receptor.razonSocial).trim(),
      giro: String(receptor.giro).trim(),
      direccion: String(receptor.direccion).trim(),
      comuna: String(receptor.comuna).trim(),
      ciudad: nonEmpty(receptor.ciudad) ? String(receptor.ciudad).trim() : undefined,
      email: nonEmpty(receptor.email) ? String(receptor.email).trim() : undefined,
    };

    let result: { folio?: number; tipoDTE: number; montoNeto: number; iva: number; total: number; fecha: string; raw?: unknown };

    if (tipo === "nota_credito") {
      // Referencia obligatoria al documento que se corrige/anula.
      const folioFactura = Math.round(Number(ref.folioFactura) || 0);
      const codigo = Number(ref.codigo);
      if (!folioFactura || folioFactura <= 0 || !nonEmpty(ref.fechaFactura) || ![1, 2, 3].includes(codigo) || !nonEmpty(ref.razon)) {
        return NextResponse.json({
          error: "Nota de crédito: faltan datos de la referencia (folio y fecha del documento, motivo y razón).",
        }, { status: 400 });
      }
      result = await emitirNotaCredito({
        referencia: {
          folioFactura,
          fechaFactura: String(ref.fechaFactura).trim(),
          tipoDocRef: Number(ref.tipoDocRef) || 33,
          codigo: codigo as 1 | 2 | 3,
          razon: String(ref.razon).trim(),
        },
        receptor: receptorNorm,
        montoNeto,
        items,
      });
    } else {
      result = await emitirFactura({ montoNeto, items, receptor: receptorNorm });
    }

    if (!result.folio) {
      return NextResponse.json({ error: "SimpleFactura no devolvió un folio. Revisa que haya folios cargados.", raw: result.raw }, { status: 502 });
    }

    // Enviar por correo (opcional, best-effort: no falla la emisión si el email no sale).
    let emailSent = false;
    if (enviarEmail && receptorNorm.email) {
      try { await enviarPorEmail(result.folio, result.tipoDTE, receptorNorm.email); emailSent = true; }
      catch (e) { console.warn("[facturacion-manual] email falló:", (e as Error).message); }
    }

    // PDF del DTE en base64 para descargar en el navegador (best-effort).
    let pdfBase64: string | null = null;
    try { pdfBase64 = (await descargarPDF(result.folio, result.tipoDTE)).toString("base64"); }
    catch (e) { console.warn("[facturacion-manual] PDF falló:", (e as Error).message); }

    return NextResponse.json({
      ok: true,
      tipo,
      tipoDTE: result.tipoDTE,
      folio: result.folio,
      montoNeto: result.montoNeto,
      iva: result.iva,
      total: result.total,
      fecha: result.fecha,
      emailSent,
      pdfBase64,
    });
  } catch (e) {
    console.error("[facturacion-manual]", e);
    return NextResponse.json({ error: (e as Error).message || "Error al emitir la factura" }, { status: 500 });
  }
}
