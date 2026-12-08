import { NextRequest, NextResponse } from "next/server";
import { revisarPagosPendientes } from "@/lib/billing/confirmarPlan";

export const maxDuration = 60;

/** GET /api/cron/pagos-pendientes (cada 10 min): confirma los pagos de plan que Flow cobró pero cuyo aviso no llegó. */
export async function GET(req: NextRequest) {
  const auth = req.headers.get("authorization");
  if (process.env.CRON_SECRET && auth !== `Bearer ${process.env.CRON_SECRET}`) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try { return NextResponse.json({ ok: true, ...(await revisarPagosPendientes()) }); }
  catch (e) { return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : "error" }, { status: 500 }); }
}
