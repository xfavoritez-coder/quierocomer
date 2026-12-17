import { NextRequest, NextResponse } from "next/server";
import { barrerPlatos } from "@/lib/taxonomia/barrido";

export const runtime = "nodejs";
export const maxDuration = 300;

/** Cron cada 15 minutos: etiqueta con IA los platos de /demo nuevos o cambiados. Ver src/lib/taxonomia/barrido.ts. */
export async function GET(req: NextRequest) {
  const auth = req.headers.get("authorization");
  if (process.env.CRON_SECRET && auth !== `Bearer ${process.env.CRON_SECRET}`) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const r = await barrerPlatos(Date.now() + 280_000);
    return NextResponse.json({ ok: true, ...r });
  } catch (e) {
    console.error("[cron etiquetar-platos]", e);
    return NextResponse.json({ ok: false, error: String(e) }, { status: 500 });
  }
}
