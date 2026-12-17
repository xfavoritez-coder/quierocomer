// Reservas › importar planilla (resOS u otro). POST { restaurantId, tipo: "reservas" | "clientes", filas: [...] }
// El navegador lee el CSV y manda hasta 1.000 filas por vez.
import { NextRequest, NextResponse } from "next/server";
import { importarClientes, importarReservas } from "@/lib/reservas/importar";
import { bloquearDemo } from "@/lib/cuentaDemo";
import { puede } from "../comun";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => null)) as { restaurantId?: string; tipo?: string; filas?: unknown } | null;
  const rid = String(b?.restaurantId || "");
  if (!b || !rid || !(await puede(req, rid))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const demo = await bloquearDemo(req, [rid]);
  if (demo) return demo;
  const filas = Array.isArray(b.filas) ? (b.filas as unknown[]).filter((f): f is Record<string, unknown> => !!f && typeof f === "object").slice(0, 1000) : [];
  if (!filas.length) return NextResponse.json({ error: "La planilla viene vacía." }, { status: 400 });
  try {
    const r = b.tipo === "clientes" ? await importarClientes(rid, filas) : await importarReservas(rid, filas);
    return NextResponse.json({ ok: true, ...r });
  } catch (e) {
    console.error("[reservas] importar", e);
    return NextResponse.json({ error: "No pudimos leer esa planilla." }, { status: 500 });
  }
}
