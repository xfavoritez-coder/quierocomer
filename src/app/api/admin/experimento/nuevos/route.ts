import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isSuperAdmin } from "@/lib/adminAuth";
import { getPlatformSetting, setPlatformSetting } from "@/lib/platformSettings";

export const dynamic = "force-dynamic";

// Número «nuevos» del menú del admin en «Experimento» (dueño, dic 2026): registros con prueba gratis que llegaron
// desde la última vez que el superadmin entró a /admin/experimento. GET lo cuenta; POST lo marca como visto.
const CLAVE = "admin_experimento_visto";

export async function GET(req: NextRequest) {
  if (!isSuperAdmin(req)) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const visto = await getPlatformSetting(CLAVE).catch(() => null);
  const desde = visto && !isNaN(Date.parse(visto)) ? new Date(visto) : new Date(Date.now() - 7 * 864e5);
  const rs = await prisma.$queryRawUnsafe<{ n: bigint }[]>(`SELECT count(*) AS n FROM "ExperimentoVisita" WHERE "registroAt" > $1`, desde).catch(() => [{ n: BigInt(0) }]);
  return NextResponse.json({ nuevos: Number(rs[0]?.n ?? 0) }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: NextRequest) {
  if (!isSuperAdmin(req)) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  await setPlatformSetting(CLAVE, new Date().toISOString());
  return NextResponse.json({ ok: true });
}
