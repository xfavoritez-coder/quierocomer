import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { prisma } from "@/lib/prisma";
import { isSuperAdmin } from "@/lib/adminAuth";
import { assertOwnership } from "@/lib/ecommerce/panelAuth";
import { tablaExiste } from "@/lib/clienteUnico";
import { buscarGrupo, cargarBase } from "../datos";
import { sesionPanel } from "@/lib/sesionServidor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/panel/clientes-v2/borrar  { restaurantId, id }
 *  «Borrar sus datos» de un cliente unido (cualquier canal):
 *  - Su registro del menú digital en este local se desactiva (como siempre: RestaurantClient.isActive = false).
 *  - Con la migración 09: se anotan todas sus claves (correos, teléfonos, dispositivos…) en "ClienteBorrado", así deja de
 *    aparecer en Clientes mientras no vuelva a comprar o dejar sus datos.
 *  Sus pedidos NO se tocan (son parte de las ventas y la contabilidad). */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const restaurantId = String(body.restaurantId || "");
  const id = String(body.id || "");
  if (!restaurantId || !id) return NextResponse.json({ error: "Faltan parámetros" }, { status: 400 });
  if (!isSuperAdmin(req) && !(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  try {
    const base = await cargarBase(restaurantId, true);
    const g = buscarGrupo(base, id);
    if (!g) return NextResponse.json({ error: "No encontramos a este cliente" }, { status: 404 });
    const tabla = await tablaExiste("ClienteBorrado");
    if (!tabla && !g.qrUserIds.length) {
      return NextResponse.json({ error: "Para borrar clientes de otros canales falta un paso en la base de datos (migración 09_cliente_unico.sql).", code: "SIN_MIGRACION" }, { status: 409 });
    }
    if (g.qrUserIds.length) {
      await prisma.restaurantClient.updateMany({
        where: { restaurantId, qrUserId: { in: g.qrUserIds } },
        data: { isActive: false, unsubscribedAt: new Date() },
      });
    }
    if (tabla) {
      const por = isSuperAdmin(req) ? "superadmin" : sesionPanel(req)?.id || null;
      for (const clave of g.claves) {
        await prisma.$executeRaw`INSERT INTO "ClienteBorrado" ("id", "restaurantId", "clave", "borradoPor") VALUES (${randomUUID()}, ${restaurantId}, ${clave}, ${por})
          ON CONFLICT ("restaurantId", "clave") DO UPDATE SET "createdAt" = NOW(), "borradoPor" = EXCLUDED."borradoPor"`;
      }
    }
    await cargarBase(restaurantId, true);
    return NextResponse.json({ ok: true, completo: tabla });
  } catch (e) {
    console.error("[clientes-v2/borrar]", e);
    return NextResponse.json({ error: "No se pudieron borrar sus datos" }, { status: 500 });
  }
}
