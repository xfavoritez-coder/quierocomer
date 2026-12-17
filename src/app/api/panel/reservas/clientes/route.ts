// Reservas › clientes: todos los que alguna vez reservaron (o se importaron), con visitas, no-shows y última visita.
//   GET   ?restaurantId&q=&orden=ultima|visitas|nombre&pagina=1   (formato=csv: descarga la lista completa)
//   PATCH { restaurantId, clave, notas?, etiquetas? }
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { asegurarTablas, enChile } from "@/lib/reservas/db";
import { puede } from "../comun";

export const dynamic = "force-dynamic";

type C = { clave: string; nombre: string; email: string; telefono: string; notas: string; etiquetas: string[]; marketing: boolean; visitas: number; noShows: number; canceladas: number; reservas: number; ultima: string | null; proxima: string | null; personas: number };

async function lista(rid: string, q: string, orden: string, lim: number, off: number) {
  const [hoy] = enChile();
  const like = `%${q.toLowerCase()}%`;
  const ord = orden === "visitas" ? "visitas" : orden === "nombre" ? "nombre" : "ultima";
  // Una fila por clave (correo o teléfono): datos de ReservaCliente si existen, si no los de su última reserva.
  return prisma.$queryRaw<(C & { total: number })[]>`
    WITH r AS (
      SELECT "clave",
        (array_agg("nombre" ORDER BY "fecha" DESC))[1] AS "nombre", (array_agg("email" ORDER BY "fecha" DESC))[1] AS "email",
        (array_agg("telefono" ORDER BY "fecha" DESC))[1] AS "telefono", bool_or("marketing") AS "marketing",
        count(*) FILTER (WHERE "estado" IN ('llego','sentado','termino'))::int AS "visitas",
        count(*) FILTER (WHERE "estado" = 'no_llego')::int AS "noShows",
        count(*) FILTER (WHERE "estado" = 'cancelada')::int AS "canceladas",
        count(*)::int AS "reservas",
        max("fecha") FILTER (WHERE "estado" IN ('llego','sentado','termino')) AS "ultima",
        min("fecha") FILTER (WHERE "estado" IN ('solicitada','reservada','confirmada') AND "fecha" >= ${hoy}) AS "proxima",
        round(avg("personas"))::int AS "personas"
      FROM "Reserva" WHERE "restaurantId" = ${rid} AND "clave" <> '' GROUP BY "clave"
    ), c AS (SELECT * FROM "ReservaCliente" WHERE "restaurantId" = ${rid}),
    t AS (
      SELECT COALESCE(c."clave", r."clave") AS "clave",
        COALESCE(NULLIF(c."nombre", ''), r."nombre", '') AS "nombre", COALESCE(NULLIF(c."email", ''), r."email", '') AS "email",
        COALESCE(NULLIF(c."telefono", ''), r."telefono", '') AS "telefono", COALESCE(c."notas", '') AS "notas", COALESCE(c."etiquetas", '{}') AS "etiquetas",
        (COALESCE(c."marketing", false) OR COALESCE(r."marketing", false)) AS "marketing",
        COALESCE(r."visitas", 0) AS "visitas", COALESCE(r."noShows", 0) AS "noShows", COALESCE(r."canceladas", 0) AS "canceladas",
        COALESCE(r."reservas", 0) AS "reservas", r."ultima", r."proxima", COALESCE(r."personas", 0) AS "personas"
      FROM c FULL OUTER JOIN r ON r."clave" = c."clave"
    )
    SELECT *, count(*) OVER ()::int AS "total" FROM t
    WHERE ${q} = '' OR lower("nombre") LIKE ${like} OR lower("email") LIKE ${like} OR "telefono" LIKE ${like}
    ORDER BY
      CASE WHEN ${ord} = 'visitas' THEN "visitas" END DESC NULLS LAST,
      CASE WHEN ${ord} = 'nombre' THEN lower("nombre") END ASC,
      CASE WHEN ${ord} = 'ultima' THEN COALESCE("proxima", "ultima") END DESC NULLS LAST,
      "nombre" ASC
    LIMIT ${lim} OFFSET ${off}`;
}

const csv = (v: unknown) => { const s = String(v ?? ""); return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const rid = sp.get("restaurantId");
  if (!rid || !(await puede(req, rid))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  await asegurarTablas();
  const q = (sp.get("q") || "").trim().slice(0, 80), orden = sp.get("orden") || "ultima";
  if (sp.get("formato") === "csv") {
    const rows = await lista(rid, q, orden, 20000, 0);
    const head = "Nombre,Correo,Teléfono,Visitas,No llegó,Canceladas,Última visita,Próxima reserva,Acepta novedades,Notas";
    const body = rows.map((c) => [c.nombre, c.email, c.telefono, c.visitas, c.noShows, c.canceladas, c.ultima || "", c.proxima || "", c.marketing ? "Sí" : "No", c.notas].map(csv).join(",")).join("\n");
    return new NextResponse("\uFEFF" + head + "\n" + body, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="clientes-reservas.csv"` } });
  }
  const pagina = Math.max(1, Number(sp.get("pagina")) || 1);
  const [rows, tot] = await Promise.all([
    lista(rid, q, orden, 50, (pagina - 1) * 50),
    prisma.$queryRaw<{ clientes: number; recurrentes: number; conCorreo: number; noShows: number }[]>`
      SELECT count(DISTINCT "clave")::int AS "clientes",
        count(DISTINCT "clave") FILTER (WHERE "email" <> '')::int AS "conCorreo",
        count(*) FILTER (WHERE "estado" = 'no_llego')::int AS "noShows",
        (SELECT count(*)::int FROM (SELECT "clave" FROM "Reserva" WHERE "restaurantId" = ${rid} AND "clave" <> '' AND "estado" IN ('llego','sentado','termino') GROUP BY "clave" HAVING count(*) >= 2) x) AS "recurrentes"
      FROM "Reserva" WHERE "restaurantId" = ${rid} AND "clave" <> ''`,
  ]);
  return NextResponse.json({
    total: rows[0]?.total || 0, pagina, cifras: tot[0] || { clientes: 0, recurrentes: 0, conCorreo: 0, noShows: 0 },
    clientes: rows.map(({ total: _t, ...c }) => c),
  }, { headers: { "Cache-Control": "no-store" } });
}

export async function PATCH(req: NextRequest) {
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const rid = String(b?.restaurantId || ""), clave = String(b?.clave || "").slice(0, 160);
  if (!rid || !clave || !(await puede(req, rid))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  await asegurarTablas();
  const notas = typeof b!.notas === "string" ? b!.notas.slice(0, 1000) : null;
  const etiquetas = Array.isArray(b!.etiquetas) ? [...new Set((b!.etiquetas as unknown[]).map((x) => String(x).trim().slice(0, 30)).filter(Boolean))].slice(0, 12) : null;
  const u = await prisma.$queryRaw<{ nombre: string; email: string; telefono: string }[]>`SELECT "nombre","email","telefono" FROM "Reserva" WHERE "restaurantId" = ${rid} AND "clave" = ${clave} ORDER BY "fecha" DESC LIMIT 1`;
  await prisma.$executeRaw`INSERT INTO "ReservaCliente" ("id","restaurantId","clave","nombre","email","telefono","notas","etiquetas","origen")
    VALUES (${"rc_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8)}, ${rid}, ${clave}, ${u[0]?.nombre || ""}, ${u[0]?.email || ""}, ${u[0]?.telefono || ""}, ${notas || ""}, ${etiquetas || []}::text[], 'panel')
    ON CONFLICT ("restaurantId","clave") DO UPDATE SET
      "notas" = COALESCE(${notas}::text, "ReservaCliente"."notas"),
      "etiquetas" = COALESCE(${etiquetas}::text[], "ReservaCliente"."etiquetas"),
      "updatedAt" = CURRENT_TIMESTAMP`;
  return NextResponse.json({ ok: true });
}
