import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { assertOwnership } from "@/lib/ecommerce/panelAuth";
import { bloquearDemoReq } from "@/lib/cuentaDemo";
import { aplicarDescuentoPrueba, esModuloPrueba, iniciarPrueba } from "@/lib/pruebas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Prueba gratis de 7 días (ver src/lib/pruebas.ts).
// POST { restaurantId, modulo }            → empieza la prueba del módulo.
// POST { restaurantId, accion: "descuento" } → deja el 20% del primer mes (al tocar «Activar» durante la prueba).
// Solo el dueño o un administrador del local (los demás roles ven «Pídele al dueño…»).
export async function POST(req: NextRequest) {
  const bloq = await bloquearDemoReq(req);
  if (bloq) return bloq;
  let body: { restaurantId?: string; modulo?: string; accion?: string };
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Body inválido" }, { status: 400 }); }
  const rid = body.restaurantId || "";
  if (!rid || !(await assertOwnership(req, rid))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const panelId = req.cookies.get("panel_id")?.value || "";
  let autor: string | null = panelId;
  if (panelId.startsWith("tm_")) {
    const tm = await prisma.teamMember.findUnique({ where: { id: panelId.slice(3) }, select: { role: true, email: true } }).catch(() => null);
    if (tm?.role !== "ADMIN") return NextResponse.json({ error: "Pídele al dueño del local que active la prueba." }, { status: 403 });
    autor = tm.email;
  }
  if (body.accion === "descuento") return NextResponse.json({ ok: true, descuento: await aplicarDescuentoPrueba(rid) });
  if (!body.modulo || !esModuloPrueba(body.modulo)) return NextResponse.json({ error: "Este módulo no tiene prueba gratis." }, { status: 400 });
  const r = await iniciarPrueba(rid, body.modulo, autor);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 409 });
  return NextResponse.json(r);
}
