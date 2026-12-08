import { NextRequest, NextResponse } from "next/server";
import { cerrarPruebasVencidas } from "@/lib/pruebas";

export const maxDuration = 60;

/** GET /api/cron/pruebas (cada hora): cierra las pruebas gratis vencidas (ver src/lib/pruebas.ts). */
export async function GET(req: NextRequest) {
  const auth = req.headers.get("authorization");
  if (process.env.CRON_SECRET && auth !== `Bearer ${process.env.CRON_SECRET}`) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try { return NextResponse.json({ ok: true, ...(await cerrarPruebasVencidas()) }); }
  catch (e) { return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : "error" }, { status: 500 }); }
}
