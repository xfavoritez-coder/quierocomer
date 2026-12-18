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
  // Por defecto solo producción + tipos con folios (33 factura, 61 nota de crédito):
  // rápido. ?full=1 agrega certificación y boleta (39), que hoy siempre erran.
  const full = req.nextUrl.searchParams.get("full") === "1";
  const ambs: (0 | 1)[] = full ? [0, 1] : [1];
  const tiposPedidos = full ? [33, 39, 61] : [33, 61];

  type Celda = { sinUso: number | null; disponiblesSII: number | null; error?: string };

  // Una celda = sinUso + disponiblesSII en paralelo (antes 12 llamadas en serie
  // con pausas de 600ms → ~1min; ahora todas concurrentes → unos segundos).
  async function cargarCelda(amb: 0 | 1, tipo: number): Promise<Celda> {
    const celda: Celda = { sinUso: null, disponiblesSII: null };
    const [su, di] = await Promise.allSettled([
      consultarFoliosSinUso(tipo, amb),
      consultarFoliosDisponibles(tipo, amb),
    ]);
    if (su.status === "fulfilled") celda.sinUso = su.value;
    else celda.error = su.reason instanceof Error ? su.reason.message : String(su.reason);
    if (di.status === "fulfilled") celda.disponiblesSII = di.value;
    else if (!celda.error) celda.error = di.reason instanceof Error ? di.reason.message : String(di.reason);
    return celda;
  }

  const ambientes = await Promise.all(
    ambs.map(async (amb) => {
      const pares = await Promise.all(tiposPedidos.map(async (tipo) => [tipo, await cargarCelda(amb, tipo)] as const));
      return { amb, label: amb === 1 ? "producción" : "certificación", tipos: Object.fromEntries(pares) as Record<number, Celda> };
    }),
  );

  const ambienteActual = siiAmbiente();
  const prod = ambientes.find((a) => a.amb === 1);
  const facturaProdOk = (prod?.tipos[33]?.sinUso ?? 0) > 0;

  // Modo debug: respuesta cruda de SimpleFactura para ver la forma real del payload.
  let rawDebug: unknown = undefined;
  if (debug) {
    const safe = (fn: () => Promise<unknown>) => fn().catch((e) => ({ error: e instanceof Error ? e.message : String(e) }));
    const [prod33_sinUso, prod33_disponibles, prod61_sinUso] = await Promise.all([
      safe(() => consultarFoliosRaw("/folios/consultar/sin-uso", 33, 1)),
      safe(() => consultarFoliosRaw("/folios/consultar/disponibles", 33, 1)),
      safe(() => consultarFoliosRaw("/folios/consultar/sin-uso", 61, 1)),
    ]);
    rawDebug = { prod33_sinUso, prod33_disponibles, prod61_sinUso };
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
