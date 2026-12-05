import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { bloquearDemoReq } from "@/lib/cuentaDemo";
import { sesionPanel } from "@/lib/sesionServidor";

// Orden del menú lateral (diseño nuevo) que cada persona arrastra a su gusto. Se guarda en su cuenta (dueño o
// miembro del equipo), no en el local, dentro de seenFeatures como una entrada «menu-orden:{...}»: así no hace
// falta una columna nueva ni migrar la base. Solo hay una entrada por cuenta (se reemplaza en cada cambio).
const PREFIJO = "menu-orden:";
const ok = (xs: unknown, max: number) => Array.isArray(xs) && xs.length <= max && xs.every((x) => typeof x === "string" && x.length > 0 && x.length <= 40);

export async function POST(req: NextRequest) {
  const bloq = await bloquearDemoReq(req);
  if (bloq) return bloq;
  const token = req.cookies.get("panel_token")?.value;
  const panelId = sesionPanel(req)?.id;
  if (!token || !panelId) return NextResponse.json({ ok: false }, { status: 401 });
  const body = await req.json().catch(() => null);
  const secs = body?.secs, grupos = body?.grupos;
  if (!ok(secs, 20) || !ok(grupos, 60)) return NextResponse.json({ ok: false, error: "Orden inválido" }, { status: 400 });
  const entrada = PREFIJO + JSON.stringify({ secs, grupos });
  try {
    const esMiembro = panelId.startsWith("tm_");
    const actual = esMiembro
      ? await prisma.teamMember.findUnique({ where: { id: panelId.slice(3) }, select: { seenFeatures: true } })
      : await prisma.restaurantOwner.findUnique({ where: { id: panelId }, select: { seenFeatures: true } });
    if (!actual) return NextResponse.json({ ok: false }, { status: 404 });
    const seenFeatures = [...(actual.seenFeatures || []).filter((f) => !f.startsWith(PREFIJO)), entrada];
    if (esMiembro) await prisma.teamMember.update({ where: { id: panelId.slice(3) }, data: { seenFeatures } });
    else await prisma.restaurantOwner.update({ where: { id: panelId }, data: { seenFeatures } });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
