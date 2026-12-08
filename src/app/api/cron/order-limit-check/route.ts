import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { usoTienda } from "@/lib/billing/order-limits";

export const maxDuration = 60;

const fmtFecha = (iso: string) =>
  new Date(iso).toLocaleDateString("es-CL", { day: "numeric", month: "long", timeZone: "America/Santiago" });

/**
 * GET /api/cron/order-limit-check
 * Corre a diario. Para cada local con plan de tienda con límite revisa el uso del ciclo (30 días desde su pago)
 * y avisa por correo una vez al llegar al 80% y otra al 100% (cuando la tienda deja de recibir pedidos).
 */
export async function GET(req: NextRequest) {
  const authHeader = req.headers.get("authorization");
  if (process.env.CRON_SECRET && authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const subs = await prisma.billingSubscription.findMany({
      where: { categoryId: "tienda-online", status: { in: ["ACTIVE", "TRIALING"] } },
      select: { restaurantId: true },
      distinct: ["restaurantId"],
    });

    const results: { name: string; pct: number; action: string }[] = [];

    for (const sub of subs) {
      const u = await usoTienda(sub.restaurantId);
      if (!u || u.limite == null || u.pct < 80) continue;
      const nivel = u.pct >= 100 ? 100 : 80;

      const restaurant = await prisma.restaurant.findUnique({
        where: { id: sub.restaurantId },
        select: { name: true, owner: { select: { email: true, name: true } } },
      });
      if (!restaurant?.owner?.email) continue;

      // Un aviso por nivel y por ciclo
      const previos = await prisma.panelActivity.findMany({
        where: { restaurantId: sub.restaurantId, action: "order_limit_warning", createdAt: { gte: new Date(u.inicio) } },
        select: { details: true },
      });
      const yaAvisado = previos.some((p) => {
        const d = (p.details ?? {}) as { nivel?: number; pct?: number };
        return (d.nivel ?? (d.pct != null && d.pct >= 100 ? 100 : 80)) >= nivel;
      });
      if (yaAvisado) {
        results.push({ name: restaurant.name, pct: u.pct, action: "already_warned" });
        continue;
      }

      const lleno = nivel === 100;
      const hasta = fmtFecha(u.fin);
      const sig = u.siguiente;
      const cta = sig
        ? `https://quierocomer.com/panel/suscripcion?agregar=tienda:${sig.id}&revisar=1`
        : "https://quierocomer.com/panel/suscripcion";
      const nombre = restaurant.owner.name?.split(" ")[0] || "";

      try {
        const { sendAdminEmail } = await import("@/lib/email/sendAdminEmail");
        await sendAdminEmail({
          to: restaurant.owner.email,
          subject: lleno
            ? `${restaurant.name}: tu tienda online dejó de recibir pedidos`
            : `${restaurant.name}: llevas ${u.usados} de ${u.limite} pedidos este ciclo`,
          html: `
            <h2 style="color:#57534E">${lleno ? "Tu tienda online llegó al tope de pedidos" : `Llevas el ${u.pct}% de tus pedidos del ciclo`}</h2>
            <p>Hola ${nombre}!</p>
            <p>${lleno
              ? `<strong>${restaurant.name}</strong> llegó a los <strong>${u.limite} pedidos</strong> de su plan en este ciclo, así que la tienda online dejó de recibir pedidos nuevos hasta el <strong>${hasta}</strong>.`
              : `<strong>${restaurant.name}</strong> lleva <strong>${u.usados} de ${u.limite} pedidos</strong> en este ciclo, que termina el ${hasta}.${u.proyeccion > u.limite ? ` A este ritmo llegarías a unos ${u.proyeccion}.` : ""} Al llegar al tope, la tienda deja de recibir pedidos hasta que empiece el ciclo siguiente.`
            }</p>
            <p>${sig
              ? `${lleno ? "Para volver a recibir pedidos hoy mismo" : "Para no quedarte sin pedidos"}, puedes subir al plan <strong>${sig.n}</strong>.`
              : "Si necesitas más pedidos, puedes cambiar tu plan en cualquier momento."
            }</p>
            <p><a href="${cta}" style="display:inline-block;padding:12px 24px;background:#FEAC01;color:#57534E;border-radius:8px;text-decoration:none;font-weight:700">${sig ? `Subir a ${sig.n}` : "Ver mi suscripción"}</a></p>
          `,
        });
      } catch (e) {
        console.error(`[order-limit] Error enviando correo a ${restaurant.name}:`, e);
        continue;
      }

      await prisma.panelActivity.create({
        data: {
          restaurantId: sub.restaurantId,
          action: "order_limit_warning",
          details: { nivel, pct: u.pct, used: u.usados, limit: u.limite, cicloInicio: u.inicio, cicloFin: u.fin },
        },
      });

      results.push({ name: restaurant.name, pct: u.pct, action: lleno ? "blocked_notified" : "warned" });
    }

    return NextResponse.json({ ok: true, checked: subs.length, results });
  } catch (error) {
    console.error("[order-limit-check]", error);
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}
