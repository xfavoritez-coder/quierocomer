import { NextRequest, NextResponse } from "next/server";
import { soloSuperadmin } from "@/lib/adminAuth";
import { estadoBarrido } from "@/lib/taxonomia/barrido";

export const runtime = "nodejs";

/** GET /api/admin/etiquetado — avance del etiquetado de platos de /demo (solo superadmin). */
export async function GET(req: NextRequest) {
  const no = soloSuperadmin(req);
  if (no) return no;
  try {
    return NextResponse.json(await estadoBarrido());
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
