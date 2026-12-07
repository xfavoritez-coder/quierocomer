import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ponerDemoAlDia } from "@/lib/demoAlDia";

// Cron diario (vercel.json): corre las fechas de la cuenta demo para que «hoy» siempre tenga datos.
export const maxDuration = 300;

export async function GET(req: NextRequest) {
  const authHeader = req.headers.get("authorization");
  if (process.env.CRON_SECRET && authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const start = Date.now();
  try {
    const r = await ponerDemoAlDia();
    await prisma.cronLog.create({ data: { jobName: "demo-al-dia", status: "success", durationMs: Date.now() - start, details: r as object } }).catch(() => {});
    return NextResponse.json({ ok: true, ...r });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[cron demo-al-dia]", msg);
    await prisma.cronLog.create({ data: { jobName: "demo-al-dia", status: "error", durationMs: Date.now() - start, error: msg } }).catch(() => {});
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
