import { prisma } from "@/lib/prisma";

// Correos desde el CRM de ventas (dueño, dic 2026): se envían desde ventas@quierocomer.com y se pueden guardar
// plantillas. Las plantillas viven en una tabla propia creada con SQL directo (sin tocar schema.prisma).
// Variables que la ficha reemplaza antes de mostrar el texto: {local} {nombre} {vendedor} {carta}.

export const REMITENTE_VENTAS = "ventas@quierocomer.com";

export type Plantilla = { id: string; nombre: string; asunto: string; cuerpo: string; creadoPor: string | null; base: boolean };

const BASE: Omit<Plantilla, "creadoPor" | "base">[] = [
  {
    id: "base-primer-contacto",
    nombre: "Primer contacto",
    asunto: "{local} en QuieroComer",
    cuerpo: "Hola {nombre}:\n\nSoy {vendedor}, de QuieroComer. Te escribo por la carta de {local} que subiste.\n\nAsí quedó tu carta: {carta}\n\nMe encantaría mostrarte en una llamada corta todo lo que puedes hacer con ella. ¿Qué día y hora te acomoda?\n\nSaludos,\n{vendedor}\nQuieroComer",
  },
  {
    id: "base-seguimiento",
    nombre: "Seguimiento",
    asunto: "¿Pudiste ver tu carta, {nombre}?",
    cuerpo: "Hola {nombre}:\n\nTe escribí hace unos días por {local}. ¿Alcanzaste a revisar tu carta en QuieroComer?\n\n{carta}\n\nSi tienes cualquier duda, responde este correo y lo vemos juntos.\n\nSaludos,\n{vendedor}\nQuieroComer",
  },
  {
    id: "base-reunion",
    nombre: "Agendar reunión",
    asunto: "¿Conversamos 15 minutos sobre {local}?",
    cuerpo: "Hola {nombre}:\n\n¿Te parece si conversamos 15 minutos esta semana? Te muestro cómo quedaría {local} en QuieroComer y resolvemos tus dudas.\n\nDime qué día y hora te acomoda y lo agendamos.\n\nSaludos,\n{vendedor}\nQuieroComer",
  },
  {
    id: "base-carta-fallida",
    nombre: "No pudimos leer su carta",
    asunto: "Necesitamos tu carta, {local}",
    cuerpo: "Hola {nombre}:\n\nIntentamos armar la carta de {local} en QuieroComer, pero no pudimos leerla desde el link que nos dejaste.\n\n¿Nos puedes mandar fotos de tu carta o el link donde la tienes? Basta con responder este correo.\n\nSaludos,\n{vendedor}\nQuieroComer",
  },
];

let lista: Promise<void> | null = null;
function asegurarTablas() {
  lista ??= (async () => {
    await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "VentasPlantillaCorreo" ("id" TEXT PRIMARY KEY, "nombre" TEXT NOT NULL, "asunto" TEXT NOT NULL, "cuerpo" TEXT NOT NULL, "creadoPor" TEXT, "orden" INTEGER NOT NULL DEFAULT 100, "borrado" BOOLEAN NOT NULL DEFAULT false, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT now())`);
    // Las de base se crean una sola vez: si alguien las edita o las borra, no vuelven.
    for (const [i, p] of BASE.entries()) {
      await prisma.$executeRawUnsafe(`INSERT INTO "VentasPlantillaCorreo" ("id", "nombre", "asunto", "cuerpo", "orden") VALUES ($1, $2, $3, $4, $5) ON CONFLICT ("id") DO NOTHING`, p.id, p.nombre, p.asunto, p.cuerpo, i);
    }
  })().catch((e) => { lista = null; throw e; });
  return lista;
}

type Fila = { id: string; nombre: string; asunto: string; cuerpo: string; creadoPor: string | null };
const aPlantilla = (f: Fila): Plantilla => ({ ...f, base: f.id.startsWith("base-") });

export async function listarPlantillas(): Promise<Plantilla[]> {
  await asegurarTablas();
  const r = await prisma.$queryRawUnsafe<Fila[]>(`SELECT "id", "nombre", "asunto", "cuerpo", "creadoPor" FROM "VentasPlantillaCorreo" WHERE "borrado" = false ORDER BY "orden", "createdAt"`);
  return r.map(aPlantilla);
}

export async function leerPlantilla(id: string): Promise<Plantilla | null> {
  await asegurarTablas();
  const r = await prisma.$queryRawUnsafe<Fila[]>(`SELECT "id", "nombre", "asunto", "cuerpo", "creadoPor" FROM "VentasPlantillaCorreo" WHERE "id" = $1 AND "borrado" = false`, id);
  return r[0] ? aPlantilla(r[0]) : null;
}

export type DatosPlantilla = { nombre: string; asunto: string; cuerpo: string };
/** Valida y recorta lo que llega del formulario; null si falta algo. */
export function limpiarPlantilla(b: unknown): DatosPlantilla | null {
  const o = (b ?? {}) as Record<string, unknown>;
  const nombre = String(o.nombre ?? "").trim().slice(0, 60);
  const asunto = String(o.asunto ?? "").trim().slice(0, 200);
  const cuerpo = String(o.cuerpo ?? "").trim().slice(0, 8000);
  return nombre && asunto && cuerpo ? { nombre, asunto, cuerpo } : null;
}

export async function crearPlantilla(d: DatosPlantilla, sellerId: string): Promise<Plantilla> {
  await asegurarTablas();
  const id = crypto.randomUUID();
  await prisma.$executeRawUnsafe(`INSERT INTO "VentasPlantillaCorreo" ("id", "nombre", "asunto", "cuerpo", "creadoPor") VALUES ($1, $2, $3, $4, $5)`, id, d.nombre, d.asunto, d.cuerpo, sellerId);
  return { id, ...d, creadoPor: sellerId, base: false };
}

export async function editarPlantilla(id: string, d: DatosPlantilla) {
  await asegurarTablas();
  await prisma.$executeRawUnsafe(`UPDATE "VentasPlantillaCorreo" SET "nombre" = $2, "asunto" = $3, "cuerpo" = $4, "updatedAt" = now() WHERE "id" = $1`, id, d.nombre, d.asunto, d.cuerpo);
}

/** No se borra de verdad: queda marcada y deja de aparecer. */
export async function borrarPlantilla(id: string) {
  await asegurarTablas();
  await prisma.$executeRawUnsafe(`UPDATE "VentasPlantillaCorreo" SET "borrado" = true, "updatedAt" = now() WHERE "id" = $1`, id);
}

/** Quién puede cambiar una plantilla: su autor o un administrador (las de base, solo administradores). */
export const puedeEditar = (p: Plantilla, seller: { id: string; role: string }) => seller.role === "ADMIN" || (!p.base && p.creadoPor === seller.id);

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Texto del vendedor → HTML sencillo de correo personal (párrafos, saltos de línea y links). */
export function htmlCorreoVentas(cuerpo: string): string {
  const parrafos = cuerpo.trim().split(/\n{2,}/).map((p) => {
    const conLinks = esc(p).replace(/https?:\/\/[^\s<]+[^\s<.,;:!?)]/g, (u) => `<a href="${u}" style="color:#9A4A06">${u}</a>`);
    return `<p style="margin:0 0 14px">${conLinks.replace(/\n/g, "<br>")}</p>`;
  }).join("");
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;padding:24px 16px;background:#ffffff"><div style="max-width:560px;margin:0 auto;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.6;color:#44403C">${parrafos}</div></body></html>`;
}
