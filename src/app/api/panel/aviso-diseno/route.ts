// Aviso «Renovamos QuieroComer» del diseño nuevo (004). Identifica a la persona por su
// sesión (cookies del panel, igual que /api/panel/me), nunca por un id que mande el cliente.
//  GET  → { mostrar, enBase, persona }  ¿le toca ver el aviso?
//  POST → { ok, enBase }                 marcar que ya lo vio (botón o ✕)
// Funciona aunque la migración 08 no esté corrida: entonces enBase = false y el navegador
// guarda el respaldo. Ver src/lib/admin/avisoDiseno.ts.
import { NextRequest, NextResponse } from "next/server";
import { esClienteActual, leerVisto, marcarVisto, personaDeSesion } from "@/lib/admin/avisoDiseno";
import { isSuperAdmin } from "@/lib/adminAuth";

export const dynamic = "force-dynamic";

const sesion = (req: NextRequest) =>
  personaDeSesion(req.cookies.get("panel_token")?.value, req.cookies.get("panel_id")?.value);

export async function GET(req: NextRequest) {
  if (!req.cookies.get("panel_token")?.value || !req.cookies.get("panel_id")?.value) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }
  try {
    const p = await sesion(req);
    if (!p) return NextResponse.json({ mostrar: false, enBase: false, persona: null });
    // Clave del respaldo local: por persona, para que en un computador compartido no se mezclen.
    const persona = p.tipo === "owner" ? p.id : `tm_${p.id}`;
    if (!esClienteActual(p.cuentaCreadaEn)) return NextResponse.json({ mostrar: false, enBase: true, persona });
    const { visto, enBase } = await leerVisto(p);
    return NextResponse.json({ mostrar: !visto, enBase, persona });
  } catch (error) {
    console.error("Aviso diseño GET:", error);
    return NextResponse.json({ mostrar: false, enBase: false, persona: null }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  if (!req.cookies.get("panel_token")?.value || !req.cookies.get("panel_id")?.value) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  try {
    const p = await sesion(req);
    if (!p) return NextResponse.json({ ok: false }, { status: 401 });
    // Dueño (dic 2026): si el superadmin entra a la cuenta de un cliente para mirar, NO se marca como visto:
    // el aviso le tiene que salir igual al cliente cuando entre él.
    if (isSuperAdmin(req)) return NextResponse.json({ ok: true, enBase: false, superadmin: true });
    const enBase = await marcarVisto(p);
    return NextResponse.json({ ok: true, enBase });
  } catch (error) {
    console.error("Aviso diseño POST:", error);
    return NextResponse.json({ ok: false, enBase: false }, { status: 500 });
  }
}
