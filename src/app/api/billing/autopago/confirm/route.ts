import { NextRequest, NextResponse } from "next/server";
import { revisarCobro } from "@/lib/billing/autopago";

/** POST /api/billing/autopago/confirm — aviso de Flow de un cobro automático por módulos. Idempotente. */
export async function POST(req: NextRequest) {
  try {
    const token = (await req.formData()).get("token") as string;
    if (!token) return NextResponse.json({ error: "No token" }, { status: 400 });
    const status = await revisarCobro(token);
    return NextResponse.json({ ok: true, status });
  } catch (e) {
    console.error("[autopago/confirm]", e);
    return NextResponse.json({ error: "Error al confirmar" }, { status: 500 });
  }
}
