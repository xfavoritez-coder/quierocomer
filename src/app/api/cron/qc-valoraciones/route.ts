import { NextRequest, NextResponse } from "next/server";
import { enviarEncuestasQC } from "@/lib/marketplace/valoraciones";
import { enviarCorreoValoracion } from "@/lib/marketplace/valoracionEmail";

export const runtime = "nodejs";
export const maxDuration = 60;

// Cron (cada hora): correo «¿Cómo salió tu pedido?» de QuieroComer para pedidos que vinieron desde QuieroComer.
export async function GET(req: NextRequest) {
  if (process.env.CRON_SECRET && req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    return NextResponse.json({ ok: true, ...(await enviarEncuestasQC(enviarCorreoValoracion)) });
  } catch (e) {
    console.error("[cron qc-valoraciones]", e);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
