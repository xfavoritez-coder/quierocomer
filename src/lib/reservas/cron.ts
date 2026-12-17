// Reservas › tareas automáticas (cron cada 10 minutos, /api/cron/reservas):
//  1. «¿Vienes?»: X horas antes (config, 48 por defecto) se le pide al comensal confirmar. Si no responde, la reserva
//     queda «No confirmó» en el panel y el local decide (nunca se cancela sola).
//  2. «No llegó»: reservas que pasaron la hora + N minutos (config, 30) sin que nadie marcara la llegada.
//  3. «Terminó»: mesas que siguen «llegó / sentado» 3 horas después de su fin se cierran solas.
//  4. «¿Qué te pareció?»: X horas después de la visita (config, 18).
// Los correos solo salen entre 9:00 y 21:30 de Chile. La cuenta demo nunca envía nada real.
// Solo servidor.
import { prisma } from "@/lib/prisma";
import { asegurarTablas, enChile, leerConfig, type ConfigReservas, type ReservaRow } from "@/lib/reservas/db";
import { localesConReservas } from "@/lib/reservas/acceso";
import { localDe, type LocalReservas } from "@/lib/reservas/publico";
import { enviarCorreo } from "@/lib/reservas/correos";

const H = 36e5;

export async function correrReservas(hastaMs: number): Promise<{ vienes: number; noLlego: number; termino: number; encuestas: number }> {
  await asegurarTablas();
  const ahora = new Date();
  const out = { vienes: 0, noLlego: 0, termino: 0, encuestas: 0 };
  const hora = enChile(ahora)[1];
  const horario = hora >= "09:00" && hora <= "21:30";

  // Locales con reservas cerca (pasadas 3 días, futuras 8 días), y que tienen el módulo.
  const cerca = await prisma.$queryRaw<{ restaurantId: string }[]>`
    SELECT DISTINCT "restaurantId" FROM "Reserva" WHERE "origen" <> 'import' AND "inicio" BETWEEN ${new Date(+ahora - 3 * 24 * H)} AND ${new Date(+ahora + 8 * 24 * H)}`;
  if (!cerca.length) return out;
  const con = await localesConReservas(cerca.map((x) => x.restaurantId));
  const cfgs = new Map<string, ConfigReservas>();
  const locales = new Map<string, LocalReservas | null>();
  for (const rid of con) cfgs.set(rid, (await leerConfig(rid)).config);
  const local = async (rid: string) => { if (!locales.has(rid)) locales.set(rid, await localDe(rid)); return locales.get(rid) || null; };

  for (const [rid, c] of cfgs) {
    // 2. No llegó.
    if (c.noShowMin > 0) {
      out.noLlego += await prisma.$executeRaw`UPDATE "Reserva" SET "estado" = 'no_llego', "updatedAt" = ${ahora}
        WHERE "restaurantId" = ${rid} AND "estado" IN ('reservada','confirmada') AND "origen" <> 'import'
          AND "inicio" <= ${new Date(+ahora - c.noShowMin * 60e3)} AND "inicio" >= ${new Date(+ahora - 3 * 24 * H)}`;
    }
    // 3. Terminó (se quedó abierta).
    out.termino += await prisma.$executeRaw`UPDATE "Reserva" SET "estado" = 'termino', "terminoAt" = ${ahora}, "updatedAt" = ${ahora}
      WHERE "restaurantId" = ${rid} AND "estado" IN ('llego','sentado')
        AND "inicio" + ("duracionMin" * interval '1 minute') <= ${new Date(+ahora - 3 * H)}`;
  }
  if (!horario) return out;

  for (const [rid, c] of cfgs) {
    if (Date.now() > hastaMs) break;
    const l = await local(rid);
    if (!l) continue;
    // 1. ¿Vienes? — reservas hechas antes de la ventana (a quien reserva para mañana no se le pregunta).
    if (c.confirmacion.activa) {
      const limite = new Date(+ahora + c.confirmacion.horasAntes * H);
      const rs = await prisma.$queryRaw<ReservaRow[]>`SELECT * FROM "Reserva" WHERE "restaurantId" = ${rid} AND "estado" = 'reservada' AND "origen" <> 'import'
        AND "pidioConfirmacionAt" IS NULL AND "respuesta" IS NULL AND "email" <> '' AND "inicio" > ${new Date(+ahora + 2 * H)} AND "inicio" <= ${limite}
        AND "createdAt" <= "inicio" - (${c.confirmacion.horasAntes}::int * interval '1 hour') + interval '6 hours' LIMIT 100`;
      for (const r of rs) {
        if (Date.now() > hastaMs) break;
        // Se marca antes de enviar: si el correo falla no se reintenta en bucle.
        const n = await prisma.$executeRaw`UPDATE "Reserva" SET "pidioConfirmacionAt" = ${ahora} WHERE "id" = ${r.id} AND "pidioConfirmacionAt" IS NULL`;
        if (n && (await enviarCorreo("vienes", r, l))) out.vienes++;
      }
    }
    // 4. ¿Qué te pareció? — hasta 4 días después; nunca a importadas.
    if (c.encuesta.activa) {
      const rs = await prisma.$queryRaw<ReservaRow[]>`SELECT * FROM "Reserva" WHERE "restaurantId" = ${rid} AND "estado" IN ('llego','sentado','termino') AND "origen" <> 'import'
        AND "encuestaEnviadaAt" IS NULL AND "nota" IS NULL AND "email" <> ''
        AND COALESCE("llegoAt", "inicio") <= ${new Date(+ahora - c.encuesta.horasDespues * H)} AND COALESCE("llegoAt", "inicio") >= ${new Date(+ahora - 4 * 24 * H)} LIMIT 100`;
      for (const r of rs) {
        if (Date.now() > hastaMs) break;
        const n = await prisma.$executeRaw`UPDATE "Reserva" SET "encuestaEnviadaAt" = ${ahora} WHERE "id" = ${r.id} AND "encuestaEnviadaAt" IS NULL`;
        if (n && (await enviarCorreo("encuesta", r, l))) out.encuestas++;
      }
    }
  }
  return out;
}
