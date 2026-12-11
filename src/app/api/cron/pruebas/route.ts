import { NextRequest, NextResponse } from "next/server";
import { cerrarPruebasVencidas } from "@/lib/pruebas";

export const maxDuration = 60;

/** GET /api/cron/pruebas (cada hora): cierra las pruebas gratis vencidas (ver src/lib/pruebas.ts). */
export async function GET(req: NextRequest) {
  const auth = req.headers.get("authorization");
  if (process.env.CRON_SECRET && auth !== `Bearer ${process.env.CRON_SECRET}`) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    // Una sola vez (dic 2026): los locales de la landing con la prueba antigua sin corte pasan a la prueba completa.
    const { migrarPruebasSinCorte } = await import("@/lib/registro/migrarPruebas");
    const migracion = await migrarPruebasSinCorte().catch((e) => ({ error: e instanceof Error ? e.message : "error" }));
    return NextResponse.json({ ok: true, ...(await cerrarPruebasVencidas()), migracion });
  }
  catch (e) { return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : "error" }, { status: 500 }); }
}
