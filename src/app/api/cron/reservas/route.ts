import { NextRequest, NextResponse } from "next/server";
import { correrReservas } from "@/lib/reservas/cron";

export const runtime = "nodejs";
export const maxDuration = 120;

/** Cron cada 10 minutos (Reservas): «¿Vienes?», «No llegó», cierre de mesas y «¿Qué te pareció?». Ver src/lib/reservas/cron.ts. */
export async function GET(req: NextRequest) {
  const auth = req.headers.get("authorization");
  if (process.env.CRON_SECRET && auth !== `Bearer ${process.env.CRON_SECRET}`) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const r = await correrReservas(Date.now() + 90_000);
    return NextResponse.json({ ok: true, ...r });
  } catch (e) {
    console.error("[cron reservas]", e);
    return NextResponse.json({ ok: false, error: String(e) }, { status: 500 });
  }
}
