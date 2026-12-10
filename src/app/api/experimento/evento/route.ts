import { NextRequest, NextResponse } from "next/server";
import { anotar, esVariante, leerConfig } from "@/lib/experimento/landing";

// Visita o clic en «Prueba 7 días gratis» de la portada en experimento. La variante y el visitante salen de las
// cookies que pone el proxy (qc_lp, qc_vid). Solo cuenta si el experimento está activo y la cookie calza con la
// variante que se está mostrando (body.variante).
let activo: { t: number; v: boolean } | null = null;

export async function POST(req: NextRequest) {
  const v = req.cookies.get("qc_lp")?.value, vid = req.cookies.get("qc_vid")?.value;
  const b = await req.json().catch(() => ({}));
  if (!esVariante(v) || !vid || b?.variante !== v) return NextResponse.json({ ok: true });
  if (!activo || Date.now() - activo.t > 60_000) activo = { t: Date.now(), v: (await leerConfig().catch(() => null))?.activo ?? false };
  if (activo.v) await anotar(vid, v, b?.tipo === "clic" ? "clic" : "visita");
  return NextResponse.json({ ok: true });
}
