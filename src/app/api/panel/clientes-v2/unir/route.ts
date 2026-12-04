import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { prisma } from "@/lib/prisma";
import { isSuperAdmin } from "@/lib/adminAuth";
import { assertOwnership } from "@/lib/ecommerce/panelAuth";
import { tablaExiste } from "@/lib/clienteUnico";
import { buscarGrupo, cargarBase, claveDeId } from "../datos";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SIN_MIGRACION = "Para unir clientes falta un paso en la base de datos (migración 09_cliente_unico.sql). Avísanos y lo dejamos listo.";

async function autorizar(req: NextRequest, restaurantId: string) {
  if (!restaurantId) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });
  if (!isSuperAdmin(req) && !(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  return null;
}
const claveEstable = (claves: string[]) => ["u:", "m:", "e:", "t:", "g:"].map((p) => claves.find((k) => k.startsWith(p))).find(Boolean) || null;
const quien = (req: NextRequest) => (isSuperAdmin(req) ? "superadmin" : req.cookies.get("panel_id")?.value || null);

/** POST /api/panel/clientes-v2/unir  { restaurantId, a, b }
 *  «Unir con otro cliente»: guarda que el cliente `a` y el `b` (ids de la lista: u_, e_, t_, m_ o g_ de un anónimo)
 *  son la misma persona. Se puede deshacer con DELETE. */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const restaurantId = String(body.restaurantId || "");
  const err = await autorizar(req, restaurantId);
  if (err) return err;
  if (!(await tablaExiste("ClienteUnion"))) return NextResponse.json({ error: SIN_MIGRACION, code: "SIN_MIGRACION" }, { status: 409 });

  try {
    const a = String(body.a || ""), b = String(body.b || "");
    const base = await cargarBase(restaurantId, true);
    const ga = buscarGrupo(base, a), gb = buscarGrupo(base, b);
    if (!ga) return NextResponse.json({ error: "No encontramos al primer cliente" }, { status: 404 });
    if (!gb && !b.startsWith("g_")) return NextResponse.json({ error: "No encontramos al cliente con quien unirlo" }, { status: 404 });
    if (gb === ga) return NextResponse.json({ error: "Ya son el mismo cliente" }, { status: 400 });
    // Clave estable de cada lado: registro del menú o tarjeta loyalty antes que correo o teléfono (que se pueden editar).
    const ka = claveEstable(ga.claves), kb = gb ? claveEstable(gb.claves) : claveDeId(b);
    if (!ka || !kb) return NextResponse.json({ error: "Cliente no válido" }, { status: 400 });
    const id = randomUUID();
    await prisma.$executeRaw`INSERT INTO "ClienteUnion" ("id", "restaurantId", "claveA", "claveB", "creadoPor") VALUES (${id}, ${restaurantId}, ${ka}, ${kb}, ${quien(req)})`;
    const nueva = await cargarBase(restaurantId, true);
    const g = buscarGrupo(nueva, ga.id);
    return NextResponse.json({ ok: true, union: id, cliente: g?.id || ga.id });
  } catch (e) {
    console.error("[clientes-v2/unir]", e);
    return NextResponse.json({ error: "No se pudo unir a los clientes" }, { status: 500 });
  }
}

/** DELETE /api/panel/clientes-v2/unir?restaurantId=X&union=<id>  Deshace una unión manual (queda registrada con fecha). */
export async function DELETE(req: NextRequest) {
  const restaurantId = req.nextUrl.searchParams.get("restaurantId") || "";
  const union = req.nextUrl.searchParams.get("union") || "";
  const err = await autorizar(req, restaurantId);
  if (err) return err;
  if (!union) return NextResponse.json({ error: "Falta la unión" }, { status: 400 });
  if (!(await tablaExiste("ClienteUnion"))) return NextResponse.json({ error: SIN_MIGRACION, code: "SIN_MIGRACION" }, { status: 409 });
  try {
    const base = await cargarBase(restaurantId);
    const n = await prisma.$executeRaw`UPDATE "ClienteUnion" SET "deshechoAt" = NOW(), "deshechoPor" = ${quien(req)}
      WHERE "id" = ${union} AND "restaurantId" = ANY(${base.allIds}) AND "deshechoAt" IS NULL`;
    if (!n) return NextResponse.json({ error: "Esa unión ya no existe" }, { status: 404 });
    await cargarBase(restaurantId, true);
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[clientes-v2/unir DELETE]", e);
    return NextResponse.json({ error: "No se pudo deshacer la unión" }, { status: 500 });
  }
}
