import { NextRequest, NextResponse } from "next/server";
import { checkAdminAuth, isSuperAdmin } from "@/lib/adminAuth";
import {
  consultarFoliosDisponibles,
  consultarFoliosSinUso,
  consultarFoliosRaw,
  siiAmbiente,
  enProduccion,
  EMISOR_INFO,
} from "@/lib/simplefactura";

// Diagnóstico en vivo: nunca cachear (antes Next.js cacheaba el GET y devolvía
// folios/ambiente viejos tras cargar un CAF o cambiar SIMPLEFACTURA_AMBIENTE).
export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * GET /api/admin/facturacion/estado
 * Diagnóstico read-only del estado de facturación SII (SimpleFactura).
 * No emite ningún documento. Para cada ambiente (certificación=0, producción=1)
 * y tipo (factura=33, boleta=39) reporta:
 *  - sinUso: folios ya timbrados y sin usar en SimpleFactura (lo que permite emitir ahora).
 *  - disponiblesSII: folios consultados en vivo al SII (requiere certificado cargado).
 */
export async function GET(req: NextRequest) {
  const authErr = checkAdminAuth(req);
  if (authErr) return authErr;
  if (!isSuperAdmin(req)) {
    return NextResponse.json({ error: "Solo superadmin" }, { status: 403 });
  }

  const debug = req.nextUrl.searchParams.get("debug") === "1";

  type Celda = { sinUso: number | null; disponiblesSII: number | null; error?: string };
  const ambientes: { amb: 0 | 1; label: string; tipos: Record<number, Celda> }[] = [];
  const pausa = () => new Promise((r) => setTimeout(r, 600));

  // Certificación primero: si hay límite de llamadas, que no sacrifique el dato útil.
  for (const amb of [0, 1] as const) {
    const tipos: Record<number, Celda> = {};
    for (const tipo of [33, 39, 61]) {
      const celda: Celda = { sinUso: null, disponiblesSII: null };
      try {
        celda.sinUso = await consultarFoliosSinUso(tipo, amb);
      } catch (e) {
        celda.error = e instanceof Error ? e.message : String(e);
      }
      await pausa();
      try {
        celda.disponiblesSII = await consultarFoliosDisponibles(tipo, amb);
      } catch (e) {
        if (!celda.error) celda.error = e instanceof Error ? e.message : String(e);
      }
      await pausa();
      tipos[tipo] = celda;
    }
    ambientes.push({ amb, label: amb === 1 ? "producción" : "certificación", tipos });
  }

  const ambienteActual = siiAmbiente();
  const prod = ambientes.find((a) => a.amb === 1);
  const facturaProdOk = (prod?.tipos[33]?.sinUso ?? 0) > 0;

  // Modo debug: respuesta cruda de SimpleFactura para ver la forma real del payload.
  let rawDebug: unknown = undefined;
  if (debug) {
    const safe = async (fn: () => Promise<unknown>) => { try { return await fn(); } catch (e) { return { error: e instanceof Error ? e.message : String(e) }; } };
    rawDebug = {
      prod33_sinUso: await safe(() => consultarFoliosRaw("/folios/consultar/sin-uso", 33, 1)),
      prod33_disponibles: await safe(() => consultarFoliosRaw("/folios/consultar/disponibles", 33, 1)),
      prod61_sinUso: await safe(() => consultarFoliosRaw("/folios/consultar/sin-uso", 61, 1)),
    };
  }

  return NextResponse.json({
    ambienteActual,
    ambienteActualLabel: ambienteActual === 1 ? "producción" : "certificación",
    enProduccion: enProduccion(),
    emisor: EMISOR_INFO,
    ambientes,
    // Listo para facturar en producción = env en 1 y hay folios 33 sin uso en producción.
    listoParaProduccion: enProduccion() && facturaProdOk,
    // Puede pasarse a producción (ya hay folios) aunque el env aún esté en 0.
    folios33ProduccionCargados: facturaProdOk,
    ...(debug ? { rawDebug } : {}),
  });
}
