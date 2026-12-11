import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { asegurarTablas, type CampanaRow } from "@/lib/campanas/db";
import { atribuir, lanzar, leerCampana, limpiarColgados, procesar } from "@/lib/campanas/envio";
import { correrAutomaticas } from "@/lib/campanas/auto";
import { runBirthdayPushes } from "@/lib/loyalty/birthdayPush";

export const runtime = "nodejs";
export const maxDuration = 300;

/** Cron cada 10 minutos (Clientes › Campañas):
 *  1. lanza las campañas programadas que ya llegaron a su hora,
 *  2. termina de enviar las que quedaron a medias (envíos grandes),
 *  3. corre las automáticas (una vez al día, de 10:00 a 21:00 de Chile),
 *  4. mide quién pidió después del correo (últimos 8 días). */
export async function GET(req: NextRequest) {
  const auth = req.headers.get("authorization");
  if (process.env.CRON_SECRET && auth !== `Bearer ${process.env.CRON_SECRET}`) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const t0 = Date.now();
  const hasta = t0 + 240_000;
  const errores: string[] = [];
  let lanzadas = 0, enviados = 0;
  try {
    await asegurarTablas();
    await limpiarColgados();
    const due = await prisma.$queryRaw<CampanaRow[]>`
      SELECT * FROM "Campana" WHERE "tipo" = 'manual' AND "estado" = 'programada' AND "programadaPara" <= (now() AT TIME ZONE 'UTC') ORDER BY "programadaPara" ASC LIMIT 20`;
    for (const c of due) {
      try {
        const r = await lanzar(c);
        if (!r.total) await prisma.$executeRaw`UPDATE "Campana" SET "estado" = 'enviada', "enviadaAt" = (now() AT TIME ZONE 'UTC') WHERE "id" = ${c.id}`;
        lanzadas++;
      } catch (e) { errores.push(`lanzar ${c.id}: ${(e as Error).message}`.slice(0, 200)); }
    }
    const enCurso = await prisma.$queryRaw<{ id: string }[]>`SELECT "id" FROM "Campana" WHERE "tipo" = 'manual' AND "estado" = 'enviando' ORDER BY "updatedAt" ASC`;
    for (const { id } of enCurso) {
      if (Date.now() > hasta) break;
      const c = await leerCampana(id);
      if (c) enviados += (await procesar(c, hasta).catch((e) => { errores.push(`enviar ${id}: ${(e as Error).message}`.slice(0, 200)); return { enviados: 0 }; })).enviados;
    }
    // Loyalty: aviso de cumpleaños en la tarjeta Wallet, el mismo día a partir de las 10:00 de Chile (una vez por año).
    if (Date.now() < hasta) {
      const r = await runBirthdayPushes().catch((e) => { errores.push(`loyalty cumple: ${(e as Error).message}`.slice(0, 200)); return null; });
      if (r?.members) console.log(`[campanas] Loyalty cumpleaños: ${r.members} miembros en ${r.restaurants} locales`);
    }
    if (Date.now() < hasta) {
      const a = await correrAutomaticas(hasta);
      enviados += a.enviados;
      errores.push(...a.errores);
    }
    const locales = await prisma.$queryRaw<{ restaurantId: string }[]>`
      SELECT DISTINCT "restaurantId" FROM "CampanaEnvio" WHERE "sentAt" >= (now() AT TIME ZONE 'UTC') - interval '8 days' AND "convertidoAt" IS NULL`;
    for (const { restaurantId } of locales) {
      if (Date.now() > t0 + 285_000) break;
      await atribuir(restaurantId).catch((e) => errores.push(`atribuir ${restaurantId}: ${(e as Error).message}`.slice(0, 200)));
    }
  } catch (e) {
    errores.push((e as Error).message);
  }
  if (lanzadas || enviados || errores.length) {
    await prisma.cronLog.create({
      data: { jobName: "campanas", status: errores.length ? "partial" : "success", durationMs: Date.now() - t0, details: { lanzadas, enviados } as object, error: errores.length ? errores.join("; ").slice(0, 500) : undefined },
    }).catch(() => {});
  }
  return NextResponse.json({ ok: true, lanzadas, enviados, errores: errores.length });
}
