import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { tiendaDe } from "@/lib/campanas/envio";
import { autoDef, canalCumple, filaAuto, type AutoCfg, type AutoKey } from "@/lib/campanas/auto";
import { limpiarCupon, puede, texto } from "../comun";
import { tieneCampanas } from "@/lib/campanas/acceso";

export const runtime = "nodejs";

/** PUT /api/panel/campanas/auto — { restaurantId, key, activa?, asunto?, cuerpo?, cupon?, cfg? }: prende/apaga o edita
 *  una automática. La demo puede prenderlas (el envío real nunca corre para la demo). */
export async function PUT(req: NextRequest) {
  const b = await req.json().catch(() => null) as Record<string, unknown> | null;
  const rid = typeof b?.restaurantId === "string" ? b.restaurantId : null;
  if (!rid || !(await puede(req, rid))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const def = autoDef(String(b!.key || ""));
  if (!def) return NextResponse.json({ error: "Automática desconocida" }, { status: 400 });
  const f = await filaAuto(rid, def.key as AutoKey);
  const activa = typeof b!.activa === "boolean" ? b!.activa : f.activa;
  if (activa && !f.activa && (def.key === "extranamos" || def.key === "bienvenida" || !(await tieneCampanas(rid)))) {
    return NextResponse.json({ error: def.key === "extranamos" ? "«Te extrañamos» ahora es parte de Recuperación" : def.key === "bienvenida" ? "«Bienvenida» ya no está disponible" : "Activa Campañas y recuperación para encender las automáticas" }, { status: 402 });
  }
  const asunto = "asunto" in b! ? texto(b!.asunto, 200).trim() || def.asunto : f.asunto;
  const cuerpo = "cuerpo" in b! ? texto(b!.cuerpo, 5000).trim() || def.cuerpo : f.cuerpo;
  const tienda = await tiendaDe(rid);
  const cupon = "cupon" in b! ? (tienda.cupones ? limpiarCupon(b!.cupon) : null) : f.cupon;
  const cfg = { ...(f.config as AutoCfg) };
  if (b!.cfg && typeof b!.cfg === "object") {
    const c = b!.cfg as AutoCfg;
    if (def.key === "extranamos" && Number(c.dias) >= 7 && Number(c.dias) <= 180) cfg.dias = Math.round(Number(c.dias));
    if (def.key === "fiel" && Number(c.n) >= 2 && Number(c.n) <= 100) cfg.n = Math.round(Number(c.n));
    if (def.key === "cumple" && (c.canal === "correo" || c.canal === "whatsapp" || c.canal === "ambos")) cfg.canal = c.canal;
  }
  await prisma.$executeRaw`UPDATE "Campana" SET "activa" = ${activa}, "asunto" = ${asunto}, "cuerpo" = ${cuerpo},
    "cupon" = ${cupon ? JSON.stringify(cupon) : null}::jsonb, "config" = ${JSON.stringify(cfg)}::jsonb, "updatedAt" = (now() AT TIME ZONE 'UTC') WHERE "id" = ${f.id}`;
  return NextResponse.json({ ok: true, activa, asunto, cuerpo, cupon, cfg: { dias: cfg.dias, n: cfg.n, canal: canalCumple(cfg) }, cuando: def.cuando({ ...def.cfg, ...cfg }) });
}
