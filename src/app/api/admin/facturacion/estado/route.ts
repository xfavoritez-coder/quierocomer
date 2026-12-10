import { NextRequest, NextResponse } from "next/server";
import { checkAdminAuth, isSuperAdmin } from "@/lib/adminAuth";
import {
  consultarFoliosDisponibles,
  siiAmbiente,
  enProduccion,
  EMISOR_INFO,
} from "@/lib/simplefactura";

/**
 * GET /api/admin/facturacion/estado
 * Diagnóstico read-only del estado de facturación SII (SimpleFactura).
 * Confirma ambiente (certificación/producción) y folios CAF disponibles
 * para factura (33) y boleta (39), sin emitir ningún documento.
 */
export async function GET(req: NextRequest) {
  const authErr = checkAdminAuth(req);
  if (authErr) return authErr;
  if (!isSuperAdmin(req)) {
    return NextResponse.json({ error: "Solo superadmin" }, { status: 403 });
  }

  const ambiente = siiAmbiente();
  const out: {
    ambiente: 0 | 1;
    ambienteLabel: string;
    enProduccion: boolean;
    emisor: typeof EMISOR_INFO;
    folios: Record<number, number | null>;
    errores: Record<number, string>;
    listoParaProduccion: boolean;
  } = {
    ambiente,
    ambienteLabel: ambiente === 1 ? "producción" : "certificación",
    enProduccion: enProduccion(),
    emisor: EMISOR_INFO,
    folios: {},
    errores: {},
    listoParaProduccion: false,
  };

  for (const tipo of [33, 39]) {
    try {
      out.folios[tipo] = await consultarFoliosDisponibles(tipo);
    } catch (e) {
      out.folios[tipo] = null;
      out.errores[tipo] = e instanceof Error ? e.message : String(e);
    }
  }

  // Listo para producción = ambiente 1 y hay folios de factura (33) disponibles.
  out.listoParaProduccion = ambiente === 1 && (out.folios[33] ?? 0) > 0;

  return NextResponse.json(out);
}
