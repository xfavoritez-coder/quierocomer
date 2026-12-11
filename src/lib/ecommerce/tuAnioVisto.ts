// «Tu año en [local]»: cuando el cliente cierra el aviso con la X (dueño, dic 2026), se guarda en su cuenta por local y
// año, así no le vuelve a salir en ningún equipo. Tabla propia creada al vuelo (CREATE TABLE IF NOT EXISTS), igual que
// «Viste hace poco» (vistosCuenta.ts): no toca schema.prisma.
import { prisma } from "@/lib/prisma";

let lista: Promise<unknown> | null = null;
function tabla() {
  if (!lista) {
    lista = prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "ClienteTuAnioCerrado" (
      "qrUserId" TEXT NOT NULL, "restaurantId" TEXT NOT NULL, "anio" INTEGER NOT NULL,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT now(), PRIMARY KEY ("qrUserId", "restaurantId", "anio"))`).catch((e) => { lista = null; throw e; });
  }
  return lista;
}

/** ¿Ya cerró el aviso de ese año en este local? Si algo falla, responde false (se muestra como siempre). */
export async function tuAnioCerrado(qrUserId: string, restaurantId: string, anio: number): Promise<boolean> {
  try {
    await tabla();
    const rs = await prisma.$queryRaw<{ x: number }[]>`SELECT 1 AS x FROM "ClienteTuAnioCerrado" WHERE "qrUserId" = ${qrUserId} AND "restaurantId" = ${restaurantId} AND "anio" = ${anio} LIMIT 1`;
    return rs.length > 0;
  } catch { return false; }
}

export async function cerrarTuAnio(qrUserId: string, restaurantId: string, anio: number): Promise<void> {
  await tabla();
  await prisma.$executeRaw`INSERT INTO "ClienteTuAnioCerrado" ("qrUserId","restaurantId","anio") VALUES (${qrUserId}, ${restaurantId}, ${anio}) ON CONFLICT DO NOTHING`;
}
