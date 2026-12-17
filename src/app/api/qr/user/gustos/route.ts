import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { limpiarGustos } from "@/lib/marketplace/gustos";

// «Mis gustos» de /demo (dic 2026): lo que la persona eligió en el cuestionario (comidas favoritas, dulce, picante y
// cómo come). Mientras no inicia sesión vive solo en su navegador (localStorage «qc-demo-perfil»); al iniciar sesión
// se guarda en su cuenta (tabla QrUserGustos) para tenerlo en cualquier dispositivo.

// Tabla propia (sin tocar schema.prisma), creada la primera vez que se usa. Referencia: prisma/migrations/gustos.sql.
let lista: Promise<void> | null = null;
function asegurarTablaGustos(): Promise<void> {
  if (!lista) {
    lista = prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "QrUserGustos" (
        "userId" TEXT PRIMARY KEY,
        "datos" JSONB NOT NULL,
        "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`).then(() => undefined).catch((e) => { lista = null; throw e; });
  }
  return lista;
}

export async function GET() {
  const uid = (await cookies()).get("qr_user_id")?.value;
  if (!uid) return NextResponse.json({ gustos: null });
  try {
    await asegurarTablaGustos();
    const f = await prisma.$queryRaw<{ datos: unknown }[]>`SELECT "datos" FROM "QrUserGustos" WHERE "userId" = ${uid} LIMIT 1`;
    return NextResponse.json({ gustos: f[0] ? limpiarGustos(f[0].datos) : null });
  } catch {
    return NextResponse.json({ gustos: null });
  }
}

export async function PUT(req: Request) {
  const uid = (await cookies()).get("qr_user_id")?.value;
  if (!uid) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  const g = limpiarGustos(await req.json().catch(() => null));
  if (!g) return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });
  try {
    const existe = await prisma.qRUser.findUnique({ where: { id: uid }, select: { id: true } });
    if (!existe) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
    await asegurarTablaGustos();
    const json = JSON.stringify(g);
    await prisma.$executeRaw`INSERT INTO "QrUserGustos" ("userId", "datos", "updatedAt") VALUES (${uid}, ${json}::jsonb, NOW())
      ON CONFLICT ("userId") DO UPDATE SET "datos" = EXCLUDED."datos", "updatedAt" = NOW()`;
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "No se pudo guardar" }, { status: 500 });
  }
}
