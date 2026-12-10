import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isSuperAdmin } from "@/lib/adminAuth";
import { getPlatformSetting, setPlatformSetting } from "@/lib/platformSettings";

export const dynamic = "force-dynamic";

// Número «nuevos» del menú del admin en «Leads» (dueño, dic 2026): registros nuevos que llegaron desde la última
// vez que el superadmin entró a Leads (/admin/leads → /admin/funnel). GET los cuenta; POST los marca como vistos.
const CLAVE = "admin_leads_visto";

export async function GET(req: NextRequest) {
  if (!isSuperAdmin(req)) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const visto = await getPlatformSetting(CLAVE).catch(() => null);
  const desde = visto && !isNaN(Date.parse(visto)) ? new Date(visto) : new Date(Date.now() - 7 * 864e5);
  const nuevos = await prisma.lead.count({ where: { createdAt: { gt: desde }, email: { not: "" } } }).catch(() => 0);
  return NextResponse.json({ nuevos }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: NextRequest) {
  if (!isSuperAdmin(req)) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  await setPlatformSetting(CLAVE, new Date().toISOString());
  return NextResponse.json({ ok: true });
}
