import { NextResponse } from "next/server";
import { estadisticas, leerConfig, pesos, probMejor } from "@/lib/experimento/landing";

// Lo lee el proxy (src/proxy.ts) para repartir la portada entre las variantes del experimento.
// Público y sin datos sensibles: solo si está activo y el % de cada variante. Se guarda 60 s en memoria.
let cache: { t: number; d: unknown } | null = null;

export async function GET() {
  if (cache && Date.now() - cache.t < 60_000) return NextResponse.json(cache.d);
  try {
    const c = await leerConfig();
    let p: Record<string, number> = { a: 1, b: 0, c: 0, d: 0 };
    if (c.activo) { const st = await estadisticas(); p = pesos(st, probMejor(st, 5000), c.fijo); }
    const d = { activo: c.activo, pesos: p };
    cache = { t: Date.now(), d };
    return NextResponse.json(d);
  } catch {
    return NextResponse.json({ activo: false, pesos: { a: 1, b: 0, c: 0, d: 0 } });
  }
}
