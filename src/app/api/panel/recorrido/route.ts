// Recorrido por la app (004). Registra por persona que lo terminó o lo cerró (`tourSeenAt`),
// solo para medir. Identifica a la persona por su sesión (cookies del panel, igual que
// /api/panel/aviso-diseno), nunca por un id que mande el cliente.
//  POST → { ok, enBase }
// Funciona aunque la migración 08 no esté corrida: entonces enBase = false (el navegador guarda
// su respaldo en localStorage). Ver src/lib/admin/avisoDiseno.ts.
import { NextRequest, NextResponse } from "next/server";
import { marcarRecorrido, personaDeSesion } from "@/lib/admin/avisoDiseno";
import { sesionPanel } from "@/lib/sesionServidor";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const token = req.cookies.get("panel_token")?.value;
  const panelId = sesionPanel(req)?.id;
  if (!token || !panelId) return NextResponse.json({ ok: false }, { status: 401 });
  try {
    const p = await personaDeSesion(token, panelId);
    if (!p) return NextResponse.json({ ok: false }, { status: 401 });
    const enBase = await marcarRecorrido(p);
    return NextResponse.json({ ok: true, enBase });
  } catch (error) {
    console.error("Recorrido POST:", error);
    return NextResponse.json({ ok: false, enBase: false }, { status: 500 });
  }
}
