import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { esLocalDemo } from "@/lib/cuentaDemo";
import { cargarBase } from "../clientes-v2/datos";
import { asegurarTablas, nuevoId, type CampanaRow } from "@/lib/campanas/db";
import { filtrar, limpiarFiltros, platosTop, PRESETS } from "@/lib/campanas/segmento";
import { atribuir, bajasDe, lanzar, leerCampana, okEmail, procesar, tiendaDe } from "@/lib/campanas/envio";
import { AUTOS, canalCumple, cumplenHoyConTelefono, type AutoCfg } from "@/lib/campanas/auto";
import { correoSesion, limpiarCupon, puede, texto } from "./comun";
import { tieneCampanas } from "@/lib/campanas/acceso";
import { describirRegalo, leerRegalo } from "@/lib/ecommerce/cumpleRegalo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

type Stat = { campanaId: string; enviados: number; abiertos: number; pidieron: number; ventas: number };

/** GET /api/panel/campanas?restaurantId=X — inicio de Campañas: resumen, segmentos listos, automáticas y campañas. */
export async function GET(req: NextRequest) {
  const rid = req.nextUrl.searchParams.get("restaurantId");
  if (!rid || !(await puede(req, rid))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  // lite=1 (pantalla Automáticas): sin la base de clientes ni los segmentos, que es lo que más demora.
  const lite = req.nextUrl.searchParams.get("lite") === "1";
  try {
    await asegurarTablas();
    await atribuir(rid).catch((e) => console.error("[campanas] atribuir", e));
    const [base, tienda, demo, filas, stats, s30, email, bajas, rest, regalo] = await Promise.all([
      lite ? Promise.resolve({ grupos: [] } as unknown as Awaited<ReturnType<typeof cargarBase>>) : cargarBase(rid),
      tiendaDe(rid),
      esLocalDemo(rid),
      prisma.$queryRaw<CampanaRow[]>`SELECT * FROM "Campana" WHERE "restaurantId" = ${rid} ORDER BY "createdAt" DESC LIMIT 200`,
      prisma.$queryRaw<Stat[]>`
        SELECT e."campanaId", count(*) FILTER (WHERE e."estado" IN ('enviado','demo'))::int AS enviados,
          count(l."openedAt")::int AS abiertos, count(e."convertidoAt")::int AS pidieron, COALESCE(sum(e."ventas"),0)::int AS ventas
        FROM "CampanaEnvio" e LEFT JOIN "EmailLog" l ON l."id" = e."emailLogId"
        WHERE e."restaurantId" = ${rid} GROUP BY e."campanaId"`,
      prisma.$queryRaw<Stat[]>`
        SELECT e."campanaId", count(*) FILTER (WHERE e."estado" IN ('enviado','demo'))::int AS enviados,
          count(l."openedAt")::int AS abiertos, count(e."convertidoAt")::int AS pidieron, COALESCE(sum(e."ventas"),0)::int AS ventas
        FROM "CampanaEnvio" e LEFT JOIN "EmailLog" l ON l."id" = e."emailLogId"
        WHERE e."restaurantId" = ${rid} AND e."sentAt" >= (now() AT TIME ZONE 'UTC') - interval '30 days' GROUP BY e."campanaId"`,
      correoSesion(req),
      lite ? Promise.resolve(new Set<string>()) : bajasDe(rid),
      prisma.restaurant.findUnique({ where: { id: rid }, select: { ecommerceStoreConfig: true } }),
      leerRegalo(rid),
    ]);
    const recCfg = (rest?.ecommerceStoreConfig as { recovery?: { enabled?: boolean; recoveryIncentive?: { couponPercent?: number } } } | null)?.recovery;
    const todos = filtrar(base.grupos, {});
    const conCorreo = (xs: typeof todos) => xs.filter((c) => c.email && okEmail(c.email.toLowerCase(), demo) && !bajas.has(c.email.toLowerCase())).length;
    const st = new Map(stats.map((s) => [s.campanaId, s]));
    const st30 = new Map(s30.map((s) => [s.campanaId, s]));
    const suma = (xs: Stat[]) => xs.reduce((a, s) => ({ enviados: a.enviados + s.enviados, abiertos: a.abiertos + s.abiertos, pidieron: a.pidieron + s.pidieron, ventas: a.ventas + s.ventas }), { enviados: 0, abiertos: 0, pidieron: 0, ventas: 0 });

    const autosFila = new Map(filas.filter((f) => f.tipo === "auto").map((f) => [f.autoKey, f]));
    const autos = AUTOS.map((a) => {
      const f = autosFila.get(a.key);
      const cfg = { ...a.cfg, ...((f?.config || {}) as AutoCfg) };
      const s = f ? st30.get(f.id) : undefined;
      return {
        key: a.key, nombre: a.nombre, cuando: a.cuando(cfg), activa: !!f?.activa,
        asunto: f?.asunto ?? a.asunto, cuerpo: f?.cuerpo ?? a.cuerpo, cupon: a.key === "cumple" ? null : f ? f.cupon : a.cupon, cfg: { dias: cfg.dias, n: cfg.n, ...(a.key === "cumple" ? { canal: canalCumple(cfg) } : {}) },
        enviados30: s?.enviados || 0, pidieron30: s?.pidieron || 0, ventas30: s?.ventas || 0,
      };
    });

    return NextResponse.json({
      demo, email,
      recuperacion: { activa: !!recCfg?.enabled, pct: recCfg?.recoveryIncentive?.couponPercent ?? null },
      tienda: { nombre: tienda.nombre, cupones: tienda.cupones, url: tienda.url, accent: tienda.accent, logoUrl: tienda.logoUrl },
      totalClientes: todos.length, conCorreo: conCorreo(todos),
      resumen: suma(s30),
      presets: PRESETS.map((p) => ({ ...p, total: conCorreo(filtrar(base.grupos, p.filtros)) })),
      platos: platosTop(base.grupos),
      autos,
      // Cumpleaños lleva el regalo de Mi restaurante (el mismo que ve en la tienda), no un cupón propio.
      regaloCumple: describirRegalo(regalo),
      // Cumpleaños por WhatsApp: los de hoy con teléfono, para saludarlos con un toque.
      cumpleHoy: autos.some((a) => a.key === "cumple" && a.activa && a.cfg.canal && a.cfg.canal !== "correo") ? await cumplenHoyConTelefono(rid, todos) : [],
      campanas: filas.filter((f) => f.tipo === "manual").map((f) => ({
        id: f.id, nombre: f.nombre, estado: f.estado, filtros: f.filtros, asunto: f.asunto, cuerpo: f.cuerpo, cupon: f.cupon,
        programadaPara: f.programadaPara, enviadaAt: f.enviadaAt, createdAt: f.createdAt, total: f.total,
        enviados: st.get(f.id)?.enviados || 0, abiertos: st.get(f.id)?.abiertos || 0, pidieron: st.get(f.id)?.pidieron || 0, ventas: st.get(f.id)?.ventas || 0,
      })),
    });
  } catch (e) {
    console.error("[campanas GET]", e);
    return NextResponse.json({ error: "No se pudieron cargar las campañas" }, { status: 500 });
  }
}

/** POST /api/panel/campanas — guarda una campaña manual y, según `accion`, la deja en borrador, la programa o la envía.
 *  body: { restaurantId, id?, nombre, filtros, asunto, cuerpo, cupon, programadaPara?, accion: "borrador"|"programar"|"enviar" } */
export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => null) as Record<string, unknown> | null;
  const rid = typeof b?.restaurantId === "string" ? b.restaurantId : null;
  if (!rid || !(await puede(req, rid))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  await asegurarTablas();
  const accion = b!.accion === "enviar" || b!.accion === "programar" ? b!.accion : "borrador";
  if (accion !== "borrador" && !(await tieneCampanas(rid))) return NextResponse.json({ error: "Activa Campañas y recuperación para enviar campañas" }, { status: 402 });
  const nombre = texto(b!.nombre, 120).trim() || "Campaña sin nombre";
  const asunto = texto(b!.asunto, 200).trim();
  const cuerpo = texto(b!.cuerpo, 5000).trim();
  const filtros = limpiarFiltros(b!.filtros);
  const tienda = await tiendaDe(rid);
  const cupon = tienda.cupones ? limpiarCupon(b!.cupon) : null;
  let programadaPara: Date | null = null;
  if (accion === "programar") {
    programadaPara = typeof b!.programadaPara === "string" ? new Date(b!.programadaPara) : null;
    if (!programadaPara || isNaN(programadaPara.getTime()) || programadaPara.getTime() < Date.now() - 60_000) return NextResponse.json({ error: "Elige una fecha y hora futura" }, { status: 400 });
    if (programadaPara.getTime() > Date.now() + 90 * 864e5) return NextResponse.json({ error: "Se puede programar hasta 90 días hacia adelante" }, { status: 400 });
  }
  if (accion !== "borrador" && (!asunto || !cuerpo)) return NextResponse.json({ error: "Falta el asunto o el texto del correo" }, { status: 400 });

  let id = typeof b!.id === "string" ? b!.id : null;
  if (id) {
    const prev = await leerCampana(id);
    if (!prev || prev.restaurantId !== rid || prev.tipo !== "manual") return NextResponse.json({ error: "Campaña no encontrada" }, { status: 404 });
    if (!["borrador", "programada"].includes(prev.estado)) return NextResponse.json({ error: "Esta campaña ya se envió" }, { status: 409 });
  }
  const estado = accion === "programar" ? "programada" : "borrador";
  const fJson = JSON.stringify(filtros), cJson = cupon ? JSON.stringify(cupon) : null;
  if (id) {
    await prisma.$executeRaw`UPDATE "Campana" SET "nombre" = ${nombre}, "filtros" = ${fJson}::jsonb, "asunto" = ${asunto}, "cuerpo" = ${cuerpo},
      "cupon" = ${cJson}::jsonb, "programadaPara" = ${programadaPara}, "estado" = ${estado}, "updatedAt" = (now() AT TIME ZONE 'UTC') WHERE "id" = ${id}`;
  } else {
    id = nuevoId();
    await prisma.$executeRaw`INSERT INTO "Campana" ("id","restaurantId","tipo","nombre","estado","filtros","asunto","cuerpo","cupon","programadaPara")
      VALUES (${id}, ${rid}, 'manual', ${nombre}, ${estado}, ${fJson}::jsonb, ${asunto}, ${cuerpo}, ${cJson}::jsonb, ${programadaPara})`;
  }
  if (accion !== "enviar") return NextResponse.json({ ok: true, id, estado });

  // Enviar ahora: se congelan los destinatarios y se manda lo que alcance en ~80 s; el resto lo termina el cron (cada 10 min).
  const c = (await leerCampana(id))!;
  const { total, demo } = await lanzar(c);
  if (!total) {
    await prisma.$executeRaw`UPDATE "Campana" SET "estado" = 'borrador', "updatedAt" = (now() AT TIME ZONE 'UTC') WHERE "id" = ${id}`;
    return NextResponse.json({ error: "Ningún cliente de este segmento puede recibirla (sin correo, dados de baja o con un correo en las últimas 48 horas)" }, { status: 400 });
  }
  if (!demo) await procesar((await leerCampana(id))!, Date.now() + 80_000);
  const fin = await leerCampana(id);
  return NextResponse.json({ ok: true, id, estado: fin?.estado, total, demo });
}
