// Campañas automáticas: se envían solas, una vez por cliente y momento (cron /api/cron/campanas, una vez al día
// entre las 10:00 y las 21:00 de Chile). Cada una es una fila de "Campana" con tipo 'auto' que se crea al tocarla.
import { prisma } from "@/lib/prisma";
import { esLocalDemo } from "@/lib/cuentaDemo";
import { cargarBase } from "@/app/api/panel/clientes-v2/datos";
import { asegurarTablas, nuevoId, type CampanaRow } from "./db";
import { filtrar, hoyChile, mesDia, type ClienteSeg } from "./segmento";
import { destinatarios, insertarEnvios, procesar, tiendaDe } from "./envio";
import { localesConCampanas } from "./acceso";
import { CUERPO_CUMPLE } from "./correo";
import { regalosParaCorreo } from "@/lib/ecommerce/cumpleRegalo";

const DIA = 864e5;

export type AutoKey = "bienvenida" | "extranamos" | "cumple" | "fiel";
export type AutoDef = {
  key: AutoKey; nombre: string; cuando: (cfg: AutoCfg) => string; asunto: string; cuerpo: string;
  cupon: { pct: number; dias: number } | null; cfg: AutoCfg;
};
export type AutoCfg = { dias?: number; n?: number; ultimaCorrida?: string; canal?: CanalCumple };
/** Por dónde se saluda el cumpleaños (dueño, dic 2026): el correo sale solo; el WhatsApp lo envía el local con un
 *  toque desde Automáticas (WhatsApp no deja mandar mensajes de marketing automáticos sin plantilla aprobada). */
export type CanalCumple = "correo" | "whatsapp" | "ambos";
export const canalCumple = (cfg: AutoCfg | null | undefined): CanalCumple => (cfg?.canal === "whatsapp" || cfg?.canal === "ambos" ? cfg.canal : "correo");

export const AUTOS: AutoDef[] = [
  {
    key: "bienvenida", nombre: "Bienvenida", cuando: () => "Al día siguiente de su primer pedido",
    asunto: "{nombre}, gracias por tu primer pedido 🙌",
    cuerpo: "¡Qué bueno tenerte en {local}! Esperamos que te haya encantado.\n\nCuando quieras repetir, aquí estamos.",
    cupon: null, cfg: {},
  },
  {
    key: "extranamos", nombre: "Te extrañamos", cuando: (c) => `A los ${c.dias ?? 30} días sin pedir (clientes que ya pidieron 2 o más veces)`,
    asunto: "{nombre}, te extrañamos en {local}",
    cuerpo: "Hace {dias_sin_pedir} días que no te vemos. Te dejamos un descuento para que vuelvas por {plato_favorito}.",
    cupon: { pct: 10, dias: 7 }, cfg: { dias: 30 },
  },
  {
    key: "cumple", nombre: "Cumpleaños", cuando: () => "El día de su cumpleaños",
    asunto: "¡Feliz cumpleaños, {nombre}! 🎂",
    // El regalo NO se configura aquí: es el de Mi restaurante › Regalo de cumpleaños (el mismo que ve en la tienda).
    cuerpo: CUERPO_CUMPLE,
    cupon: null, cfg: {},
  },
  {
    key: "fiel", nombre: "Cliente fiel", cuando: (c) => `Al completar su pedido número ${c.n ?? 5}`,
    asunto: "{nombre}, ¡gracias por ser cliente fiel!",
    cuerpo: "Ya son varios pedidos juntos y queremos agradecerte. Te dejamos un descuento para el próximo.",
    cupon: { pct: 10, dias: 14 }, cfg: { n: 5 },
  },
];
export const autoDef = (k: string) => AUTOS.find((a) => a.key === k) || null;

/** Clientes a los que hoy les toca esta automática (sin aplicar bajas ni el tope de 48 horas). La clave incluye el
 *  momento (año del cumpleaños, último pedido) para no repetir el mismo correo pero sí poder volver a enviarlo. */
export function candidatos(key: AutoKey, cfg: AutoCfg, todos: ClienteSeg[], now = Date.now()): ClienteSeg[] {
  const [y, m, d] = hoyChile(new Date(now));
  const out: ClienteSeg[] = [];
  for (const c of todos) {
    if (!c.email) continue;
    if (key === "bienvenida") {
      if (c.pedidos === 1 && c.primero && now - c.primero >= 18 * 36e5 && now - c.primero <= 72 * 36e5) out.push({ ...c, clave: c.clave });
    } else if (key === "extranamos") {
      const dias = Math.max(7, cfg.dias ?? 30);
      if (c.pedidos >= 2 && c.dias != null && c.dias >= dias && c.dias <= dias + 14) out.push({ ...c, clave: `${c.clave}|u${c.ultimo}` });
    } else if (key === "cumple") {
      const md = mesDia(c.cumple);
      if (md && md[0] === m && md[1] === d) out.push({ ...c, clave: `${c.clave}|${y}` });
    } else if (key === "fiel") {
      const n = Math.max(2, cfg.n ?? 5);
      if (c.pedidos === n && c.ultimo && now - c.ultimo <= 3 * DIA) out.push({ ...c, clave: `${c.clave}|n${n}` });
    }
  }
  return out;
}

/** Cumpleaños de hoy con su teléfono (para saludar por WhatsApp desde Automáticas). */
export async function cumplenHoyConTelefono(restaurantId: string, todos: ClienteSeg[]): Promise<{ nombre: string; telefono: string }[]> {
  const [, m, d] = hoyChile();
  const out = new Map<string, { nombre: string; telefono: string }>();
  for (const c of todos) {
    const md = mesDia(c.cumple);
    if (!md || md[0] !== m || md[1] !== d || !c.telefono) continue;
    const t = c.telefono.replace(/\D/g, "");
    if (t.length >= 8 && !out.has(t)) out.set(t, { nombre: c.nombre || "", telefono: t });
  }
  void restaurantId;
  return [...out.values()].slice(0, 200);
}

/** Clientes de la tienda online que cumplen hoy y no están en la base de Clientes con su fecha (p. ej. dejaron su
 *  cumpleaños en Tienda › Mi cuenta pero nunca se registraron en la carta). Se suman a la automática «Cumpleaños». */
async function cumplenHoyEnTienda(restaurantId: string, yaEstan: ClienteSeg[]): Promise<ClienteSeg[]> {
  const [y, m, d] = hoyChile();
  const ya = new Set(yaEstan.map((x) => x.email.toLowerCase()));
  const rs = await prisma.$queryRaw<{ id: string; name: string | null; email: string; birthDate: Date }[]>`
    SELECT q."id", q."name", q."email", q."birthDate" FROM "QRUser" q
    WHERE q."birthDate" IS NOT NULL AND EXTRACT(MONTH FROM q."birthDate") = ${m} AND EXTRACT(DAY FROM q."birthDate") = ${d}
      AND EXISTS (SELECT 1 FROM "OnlineOrder" o WHERE o."restaurantId" = ${restaurantId} AND lower(o."customerEmail") = lower(q."email"))
    LIMIT 2000`.catch(() => []);
  return rs.filter((r) => !ya.has(r.email.toLowerCase())).map((r) => ({
    clave: `qr:${r.id}|${y}`, id: r.id, nombre: r.name || "", email: r.email, telefono: "",
    pedidos: 0, gastado: 0, ticket: 0, ultimo: null, primero: null, plato: null, dias: null, estado: "activo", cumple: r.birthDate.toISOString(),
  }));
}

/** Fila de la automática del local (la crea apagada si no existe, con los textos por defecto). */
export async function filaAuto(restaurantId: string, key: AutoKey): Promise<CampanaRow> {
  await asegurarTablas();
  const rs = await prisma.$queryRaw<CampanaRow[]>`SELECT * FROM "Campana" WHERE "restaurantId" = ${restaurantId} AND "tipo" = 'auto' AND "autoKey" = ${key} LIMIT 1`;
  if (rs[0]) return rs[0];
  const def = autoDef(key)!;
  const id = nuevoId();
  await prisma.$executeRaw`INSERT INTO "Campana" ("id","restaurantId","tipo","autoKey","nombre","estado","asunto","cuerpo","cupon","config","activa")
    VALUES (${id}, ${restaurantId}, 'auto', ${key}, ${def.nombre}, 'activa', ${def.asunto}, ${def.cuerpo}, ${def.cupon ? JSON.stringify(def.cupon) : null}::jsonb, ${JSON.stringify(def.cfg)}::jsonb, false)`;
  const n = await prisma.$queryRaw<CampanaRow[]>`SELECT * FROM "Campana" WHERE "id" = ${id}`;
  return n[0];
}

/** Corre las automáticas encendidas (una vez al día por automática) y manda sus pendientes. */
export async function correrAutomaticas(hasta: number): Promise<{ inscritos: number; enviados: number; errores: string[] }> {
  await asegurarTablas();
  const errores: string[] = [];
  let inscritos = 0, enviados = 0;
  const hora = Number(new Date().toLocaleString("en-US", { timeZone: "America/Santiago", hour: "numeric", hour12: false }));
  const [y, m, d] = hoyChile();
  const hoy = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const autos = await prisma.$queryRaw<CampanaRow[]>`SELECT * FROM "Campana" WHERE "tipo" = 'auto' AND "activa" = true ORDER BY "updatedAt" ASC`;
  // Solo los locales que tienen el módulo «Campañas y recuperación» (si lo dejaron de pagar, no se envía nada).
  const conModulo = await localesConCampanas([...new Set(autos.map((a) => a.restaurantId))]);
  for (const c of autos) {
    if (Date.now() > hasta) break;
    // «Te extrañamos» se fusionó con Recuperación (dic 2026): ya no se envía aparte. «Bienvenida» se sacó (dueño, dic
    // 2026): aunque haya quedado encendida, ya no se envía.
    if (c.autoKey === "extranamos" || c.autoKey === "bienvenida" || !conModulo.has(c.restaurantId)) continue;
    try {
      if (await esLocalDemo(c.restaurantId)) continue; // la demo no envía nada real
      const cfg = (c.config || {}) as AutoCfg;
      // Cumpleaños solo por WhatsApp: no se manda correo (el local saluda desde Automáticas › Cumpleaños de hoy).
      if (c.autoKey === "cumple" && canalCumple(cfg) === "whatsapp") continue;
      if (cfg.ultimaCorrida !== hoy && hora >= 10 && hora < 21) {
        const base = await cargarBase(c.restaurantId);
        const todos = filtrar(base.grupos, {});
        let lista = candidatos(c.autoKey as AutoKey, cfg, todos);
        if (c.autoKey === "extranamos" && lista.length) {
          // Si Recuperación (Tienda online) ya le escribió este mes, no se le manda otro correo parecido.
          const rec = await prisma.recoveryEnrollment.findMany({
            where: { customerEmail: { in: lista.map((x) => x.email) }, sentAt: { gte: new Date(Date.now() - 30 * DIA) } },
            select: { customerEmail: true },
          });
          const ya = new Set(rec.map((r) => r.customerEmail.toLowerCase()));
          lista = lista.filter((x) => !ya.has(x.email.toLowerCase()));
        }
        if (c.autoKey === "cumple") lista = [...lista, ...(await cumplenHoyEnTienda(c.restaurantId, lista))];
        const { lista: ok } = await destinatarios(c.restaurantId, lista);
        // Cumpleaños: lleva el regalo de Mi restaurante (mismo código que ve en la tienda). Sin tienda online no hay dónde
        // canjearlo, así que va solo el saludo.
        const regalos = c.autoKey === "cumple"
          ? ((await tiendaDe(c.restaurantId)).cupones ? await regalosParaCorreo(c.restaurantId, ok.map((x) => x.email)) : new Map())
          : undefined;
        inscritos += await insertarEnvios(c, ok, { demo: false, regalos });
        const nuevo = JSON.stringify({ ...cfg, ultimaCorrida: hoy });
        await prisma.$executeRaw`UPDATE "Campana" SET "config" = ${nuevo}::jsonb WHERE "id" = ${c.id}`;
      }
      enviados += (await procesar(c, hasta)).enviados;
    } catch (e) {
      errores.push(`${c.id}: ${(e as Error).message}`.slice(0, 200));
    }
  }
  return { inscritos, enviados, errores };
}
