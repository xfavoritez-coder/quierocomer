import { NextRequest, NextResponse } from "next/server";
import { enviarEncuestas } from "@/lib/ecommerce/encuestasEnvio";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Cron (cada hora): envía las encuestas de satisfacción pendientes. La lógica está en lib/ecommerce/encuestasEnvio. */
export async function GET(req: NextRequest) {
  const authHeader = req.headers.get("authorization");
  if (process.env.CRON_SECRET && authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const r = await enviarEncuestas("cron");
  return NextResponse.json({ ok: true, ...r });
}
