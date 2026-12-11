import { prisma } from "@/lib/prisma";
import { notifyMemberListDevices } from "@/lib/wallet/apns";
import { sendGoogleObjectMessage } from "@/lib/wallet/google";

/**
 * Envía notificaciones push de cumpleaños a todos los miembros que cumplen años hoy
 * en cada programa con birthdayEnabled = true.
 * Se llama desde el cron diario. Deduplicado por año (lastBirthdayNotifAt).
 *
 * @returns resumen de restaurantes y destinatarios procesados
 */
export async function runBirthdayPushes(opts: { forzar?: boolean } = {}): Promise<{ restaurants: number; members: number }> {
  // Fecha y hora de Chile (dueño, dic 2026): antes usaba la fecha UTC del servidor y el cron diario corre a las 03:59 UTC
  // (23:59 de Chile en invierno), así que el aviso llegaba la noche anterior. Ahora se envía solo de 10:00 a 21:00 de
  // Chile, el mismo día del cumpleaños (lo llama el cron de Campañas, cada 10 minutos; el cron diario ya no envía nada).
  const now = new Date();
  const [y, month, day] = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago", year: "numeric", month: "2-digit", day: "2-digit" }).format(now).split("-").map(Number);
  const hora = Number(now.toLocaleString("en-US", { timeZone: "America/Santiago", hour: "numeric", hour12: false })) % 24;
  if (!opts.forzar && (hora < 10 || hora >= 21)) return { restaurants: 0, members: 0 };
  const yearStart = new Date(Date.UTC(y, 0, 1, 3)); // 1 ene de este año en Chile

  // Programas con cumpleaños activado
  const programs = await prisma.loyaltyProgram.findMany({
    where: { birthdayEnabled: true, birthdayMessage: { not: null } },
    select: { id: true, restaurantId: true, birthdayTitle: true, birthdayMessage: true },
  });

  let totalMembers = 0;

  for (const program of programs) {
    try {
      // Miembros que cumplen hoy y no han recibido notif este año
      const members = await prisma.$queryRaw<{ id: string; googleObjectId: string | null }[]>`
        SELECT id, "googleObjectId" FROM "LoyaltyMember"
        WHERE "restaurantId" = ${program.restaurantId}
          AND "revoked" = false
          AND "birthDate" IS NOT NULL
          AND EXTRACT(MONTH FROM "birthDate") = ${month}
          AND EXTRACT(DAY   FROM "birthDate") = ${day}
          AND ("lastBirthdayNotifAt" IS NULL OR "lastBirthdayNotifAt" < ${yearStart})
      `;

      if (!members.length) continue;

      const memberIds = members.map((m) => m.id);
      const message = program.birthdayMessage!;
      const title = program.birthdayTitle || "";

      // Apple: actualizar pushMessage y solo notificar a estos miembros
      const appleValue = title ? `${title}: ${message}` : message;
      const appleValueUniq = `${appleValue}\u200b${Date.now()}`;
      await prisma.loyaltyProgram.update({
        where: { id: program.id },
        data: { pushMessage: appleValueUniq },
      });
      await prisma.loyaltyMember.updateMany({
        where: { id: { in: memberIds } },
        data: { updatedAt: new Date() },
      });
      await notifyMemberListDevices(memberIds);

      // Google: mensaje a cada tarjeta
      for (const m of members.filter((x) => x.googleObjectId)) {
        try {
          await sendGoogleObjectMessage(m.googleObjectId!, title || "¡Feliz cumpleaños!", message);
        } catch (e) {
          console.error("[BirthdayPush] Google:", e);
        }
      }

      // Marcar como notificados
      await prisma.loyaltyMember.updateMany({
        where: { id: { in: memberIds } },
        data: { lastBirthdayNotifAt: new Date() },
      });

      totalMembers += members.length;

      // Registrar en historial de broadcasts
      await prisma.loyaltyBroadcast.create({
        data: {
          restaurantId: program.restaurantId,
          title,
          body: message,
          recipients: members.length,
          filter: "birthday_today",
        },
      });

      console.log(`[BirthdayPush] ${program.restaurantId}: ${members.length} cumpleañeros notificados`);
    } catch (e) {
      console.error(`[BirthdayPush] Error en ${program.restaurantId}:`, e);
    }
  }

  return { restaurants: programs.length, members: totalMembers };
}
