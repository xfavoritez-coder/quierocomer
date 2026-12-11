import { NextRequest, NextResponse } from "next/server";
import { vistaPrevia } from "@/lib/campanas/envio";
import { limpiarCupon, puede, texto } from "../comun";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/panel/campanas/vista — HTML del correo con un cliente de ejemplo (vista previa del panel). */
export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => null) as Record<string, unknown> | null;
  const rid = typeof b?.restaurantId === "string" ? b.restaurantId : null;
  if (!rid || !(await puede(req, rid))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const ej = (b!.ejemplo && typeof b!.ejemplo === "object" ? b!.ejemplo : {}) as { nombre?: string; plato?: string | null; dias?: number | null };
  const r = await vistaPrevia(rid, {
    asunto: texto(b!.asunto, 200) || "(sin asunto)", cuerpo: texto(b!.cuerpo, 5000), cupon: limpiarCupon(b!.cupon), cumple: b!.cumple === true,
    ejemplo: { nombre: texto(ej.nombre, 60) || undefined, plato: typeof ej.plato === "string" ? ej.plato.slice(0, 120) : null, dias: typeof ej.dias === "number" ? ej.dias : null },
  });
  return NextResponse.json(r);
}
