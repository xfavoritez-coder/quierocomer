import { NextResponse } from "next/server";
import { compiten, estadisticas, leerConfig, pesos, probMejor } from "@/lib/experimento/landing";

// Lo lee el proxy (src/proxy.ts) para repartir la portada entre las variantes del experimento.
// Público y sin datos sensibles: solo si está activo y el % de cada variante. Se guarda 60 s en memoria.
let cache: { t: number; d: unknown } | null = null;
// Caché de Vercel: el proxy la recibe en milisegundos aunque el servidor esté recién encendido.
const CC = { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=600" };

export async function GET() {
  if (cache && Date.now() - cache.t < 60_000) return NextResponse.json(cache.d, { headers: CC });
  try {
    const c = await leerConfig();
    let p: Record<string, number> = { a: 1, b: 0, c: 0, d: 0 };
    if (c.activo) { const st = compiten(await estadisticas(), c); p = pesos(st, probMejor(st, 5000), c.fijo); }
    const d = { activo: c.activo, pesos: p };
    cache = { t: Date.now(), d };
    return NextResponse.json(d, { headers: CC });
  } catch {
    return NextResponse.json({ activo: false, pesos: { a: 1, b: 0, c: 0, d: 0 } });
  }
}
