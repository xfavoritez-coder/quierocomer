import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { demoVivoTick } from "@/lib/demoVivo";

// Cron cada minuto (vercel.json): la cuenta demo funciona como un local real (pedidos que entran y avanzan,
// mesas que se abren y se cobran). Solo toca los locales demo. Ver src/lib/demoVivo.ts.
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const authHeader = req.headers.get("authorization");
  if (process.env.CRON_SECRET && authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const start = Date.now();
  try {
    const r = await demoVivoTick();
    return NextResponse.json({ ok: true, ...r, ms: Date.now() - start });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[cron demo-vivo]", msg);
    await prisma.cronLog.create({ data: { jobName: "demo-vivo", status: "error", durationMs: Date.now() - start, error: msg } }).catch(() => {});
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
