import { NextRequest, NextResponse } from "next/server";
import { revisarAvisosDueno } from "@/lib/avisosDueno";

export const maxDuration = 60;

/** GET /api/cron/avisos-dueno — cada 10 min: correo al dueño de QuieroComer por pruebas, registros y pagos nuevos. */
export async function GET(req: NextRequest) {
  const authHeader = req.headers.get("authorization");
  if (process.env.CRON_SECRET && authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try { return NextResponse.json({ ok: true, ...(await revisarAvisosDueno()) }); }
  catch (e) { console.error("[cron/avisos-dueno]", e); return NextResponse.json({ error: "Error" }, { status: 500 }); }
}
