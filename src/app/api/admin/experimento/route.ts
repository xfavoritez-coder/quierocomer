import { NextRequest, NextResponse } from "next/server";
import { isSuperAdmin } from "@/lib/adminAuth";
import { esVariante, type Variante, estadisticas, ganadora, guardarConfig, leerConfig, NOMBRES, pesos, porDia, probMejor, RUTA, MINIMO_VISITAS } from "@/lib/experimento/landing";

// /admin/experimento: cómo va el experimento de la portada y los controles (activar, pausar, fijar ganadora).
export async function GET(req: NextRequest) {
  if (!isSuperAdmin(req)) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const [config, st, dias] = await Promise.all([leerConfig(), estadisticas(), porDia()]);
  const prob = probMejor(st);
  return NextResponse.json({ config, stats: st, prob, pesos: pesos(st, prob, config.fijo), ganadora: ganadora(st, prob), dias, nombres: NOMBRES, rutas: RUTA, minimo: MINIMO_VISITAS });
}

export async function PATCH(req: NextRequest) {
  if (!isSuperAdmin(req)) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  const cambio: { activo?: boolean; fijo?: Variante | null } = {};
  if (typeof b.activo === "boolean") cambio.activo = b.activo;
  if (b.fijo === null || esVariante(b.fijo)) cambio.fijo = b.fijo;
  await guardarConfig(cambio);
  return NextResponse.json({ ok: true, config: await leerConfig() });
}
