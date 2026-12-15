import { NextRequest, NextResponse } from "next/server";
import { isSuperAdmin } from "@/lib/adminAuth";
import { statsAntojos } from "@/lib/marketplace/antojosFotos";
import { cargarMarketplace } from "@/lib/marketplace/demo";

// /admin/experimento: fotos de «¿Qué se te antoja?» (/demo) con sus vistas, clics y la que va ganando.
const MIN_VISTAS = 30;
export async function GET(req: NextRequest) {
  if (!isSuperAdmin(req)) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const [filas, mk] = await Promise.all([statsAntojos(60), cargarMarketplace().catch(() => null)]);
  const platos = new Map((mk?.platos || []).map((p) => [p.id, p]));
  const locales = new Map((mk?.locales || []).map((l) => [l.id, l.n]));
  const grupos = new Map<string, { plato: string; n: string; im: string | null; local: string; vistas: number; clics: number; ctr: number; ganadora: boolean }[]>();
  for (const f of filas) {
    const p = platos.get(f.plato);
    const g = grupos.get(f.antojo) || [];
    g.push({ plato: f.plato, n: p?.n || "Plato que ya no está", im: p?.im || null, local: p ? locales.get(p.l) || "" : "", vistas: f.vistas, clics: f.clics, ctr: f.vistas ? f.clics / f.vistas : 0, ganadora: false });
    grupos.set(f.antojo, g);
  }
  const antojos = [...grupos.entries()].map(([antojo, fotos]) => {
    // Ganadora: la de más clics por vista (suavizado), entre las que ya tienen vistas suficientes.
    const sc = (x: { vistas: number; clics: number }) => (x.clics + 1) / (x.vistas + 12);
    const aptas = fotos.filter((x) => x.vistas >= MIN_VISTAS);
    if (aptas.length > 1) aptas.reduce((a, b) => (sc(b) > sc(a) ? b : a)).ganadora = true;
    fotos.sort((a, b) => Number(b.ganadora) - Number(a.ganadora) || sc(b) - sc(a));
    return { antojo, fotos, vistas: fotos.reduce((s, x) => s + x.vistas, 0), clics: fotos.reduce((s, x) => s + x.clics, 0) };
  }).sort((a, b) => b.vistas - a.vistas);
  return NextResponse.json({ antojos, minimo: MIN_VISTAS });
}
