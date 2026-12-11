import { NextRequest, NextResponse } from "next/server";
import { esLocalDemo, respuestaDemo } from "@/lib/cuentaDemo";
import { enviarPrueba } from "@/lib/campanas/envio";
import { limpiarCupon, puede, texto } from "../comun";

export const runtime = "nodejs";

/** POST /api/panel/campanas/prueba — { restaurantId, email, asunto, cuerpo, cupon, ejemplo? }: manda el correo de prueba. */
export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => null) as Record<string, unknown> | null;
  const rid = typeof b?.restaurantId === "string" ? b.restaurantId : null;
  if (!rid || !(await puede(req, rid))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  if (await esLocalDemo(rid)) return respuestaDemo();
  const email = texto(b!.email, 200).trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return NextResponse.json({ error: "Correo inválido" }, { status: 400 });
  const asunto = texto(b!.asunto, 200).trim(), cuerpo = texto(b!.cuerpo, 5000).trim();
  if (!asunto || !cuerpo) return NextResponse.json({ error: "Falta el asunto o el texto" }, { status: 400 });
  const ej = (b!.ejemplo && typeof b!.ejemplo === "object" ? b!.ejemplo : {}) as { nombre?: string; plato?: string | null; dias?: number | null };
  const ok = await enviarPrueba(rid, { email, asunto, cuerpo, cupon: limpiarCupon(b!.cupon), cumple: b!.cumple === true, ejemplo: { nombre: texto(ej.nombre, 60) || undefined, plato: typeof ej.plato === "string" ? ej.plato : null, dias: typeof ej.dias === "number" ? ej.dias : null } });
  if (!ok) return NextResponse.json({ error: "No se pudo enviar la prueba" }, { status: 502 });
  return NextResponse.json({ ok: true });
}
