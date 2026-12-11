import { NextRequest, NextResponse } from "next/server";
import { isSuperAdmin } from "@/lib/adminAuth";
import { compiten, esVariante, VARIANTES, type Variante, estadisticas, ganadora, guardarConfig, leerConfig, NOMBRES, pesos, porDia, probMejor, RUTA, MINIMO_VISITAS } from "@/lib/experimento/landing";

// /admin/experimento: cómo va el experimento de la portada y los controles (activar, pausar, fijar ganadora).
export async function GET(req: NextRequest) {
  if (!isSuperAdmin(req)) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const [config, st, dias] = await Promise.all([leerConfig(), estadisticas(), porDia()]);
  const act = compiten(st, config);
  const prob = probMejor(act);
  return NextResponse.json({ config, stats: st, prob, pesos: pesos(act, prob, config.fijo), ganadora: ganadora(act, prob), dias, nombres: NOMBRES, rutas: RUTA, minimo: MINIMO_VISITAS });
}

export async function PATCH(req: NextRequest) {
  if (!isSuperAdmin(req)) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  const cambio: { activo?: boolean; fijo?: Variante | null; pausadas?: Variante[] } = {};
  if (typeof b.activo === "boolean") cambio.activo = b.activo;
  if (b.fijo === null || esVariante(b.fijo)) cambio.fijo = b.fijo;
  // Pausar o reanudar una variante: { pausar: "c", si: true|false }. Siempre debe quedar al menos una compitiendo,
  // y no se puede pausar la fijada.
  if (esVariante(b.pausar) && typeof b.si === "boolean") {
    const a = await leerConfig();
    const set = new Set(a.pausadas);
    if (b.si) set.add(b.pausar); else set.delete(b.pausar);
    if (VARIANTES.every((v) => set.has(v))) return NextResponse.json({ error: "Debe quedar al menos una variante en el experimento" }, { status: 400 });
    if (b.si && a.fijo === b.pausar) return NextResponse.json({ error: "No puedes pausar la variante fijada" }, { status: 400 });
    cambio.pausadas = VARIANTES.filter((v) => set.has(v));
  }
  await guardarConfig(cambio);
  return NextResponse.json({ ok: true, config: await leerConfig() });
}
