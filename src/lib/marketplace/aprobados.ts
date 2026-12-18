// Quién aparece en /demo y a quién se le etiquetan los platos con IA (dueño, dic 2026). Solo servidor.
//
//  · Cliente que paga: suscripción al día (ACTIVE o PAST_DUE) o plan pagado asignado a mano (plan distinto de FREE sin
//    suscripción). Los que están en prueba (TRIALING) no cuentan hasta que activen su plan.
//    A estos se les etiquetan TODOS sus platos (también los nuevos o editados) y aparecen en /demo.
//  · Locales aprobados para /demo: los que no son clientes solo aparecen si alguien los aprobó (tabla «DemoAprobado»,
//    aditiva, se crea sola). Se les etiquetan solo los platos que muestra /demo. La lista parte con los 27 locales que
//    estaban en /demo el 18 de dic 2026, todos con sus platos 100% etiquetados.
//
// Así ningún otro lugar donde se sube una carta (prospectos, «Agrega tu local», vendedores) gasta IA en etiquetar.
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export const CLIENTE_PAGO: Prisma.RestaurantWhereInput = {
  OR: [
    { subscriptionStatus: { in: ["ACTIVE", "PAST_DUE"] } },
    { plan: { not: "FREE" }, subscriptionStatus: "NONE" },
  ],
};

const INICIALES = [
  "cmph48k740096jf04jvrwcvco",
  "cmqesetra0003en70npua2tfj",
  "cmpujukxp002ijs049fcpnqmn",
  "cmqr51ea300c5jo04uszrfngg",
  "cmqevlmo20sz1eniku3y6vkvt",
  "cmqr4vn4o000ajr04z88k4q47",
  "cmqimkf2k0001la04uupp5s4r",
  "cmqeg9oif0016enro3i8urwl7",
  "cmq6wbwan0061jo04mnzrfxjn",
  "cmpukreoj008xjs042a0065rp",
  "cmpsgsu830001jm04lkxknwdq",
  "cmqexmcas0z2genikq521xcb0",
  "cmqr5he650000jo04c7w4wuz9",
  "cmqr4ym1k00itjr04473ysq63",
  "cmqj11r0l0000i504auf3ag8u",
  "cmqixiivm0000l804cuuhqo4k",
  "cmqiqmeeh0000l204g9a6l7p8",
  "cmqequtca0dkxenikw3e3zdd6",
  "cmpu3fyj90001l1040smdnd12",
  "cmqegaku40024enro304nh9mv",
  "cmqivn3lr0000kz0414yk808x",
  "cmqg6nfgg01kcenf4sc3jgw9q",
  "cmqgugl9k0000en543ax6uc4y",
  "cmqeuw5cj0qmqenik1htlp5v6",
  "cmqetrwxp0n0aeniki02mfvyg",
  "cmqj2aomu0000jr04hjuki7r6",
  "cmqg8ga6702pdenf4cikz4m85",
];

let lista: Promise<void> | null = null;
function asegurarTabla(): Promise<void> {
  if (!lista) {
    lista = (async () => {
      await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "DemoAprobado" (
        "restaurantId" TEXT PRIMARY KEY,
        "nota" TEXT,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`);
      // Solo la primera vez (tabla vacía): los locales que ya estaban en /demo.
      const [{ n }] = await prisma.$queryRaw<{ n: bigint }[]>`SELECT COUNT(*)::bigint AS n FROM "DemoAprobado"`;
      if (Number(n) === 0) {
        await prisma.$executeRaw`INSERT INTO "DemoAprobado" ("restaurantId", "nota") SELECT x, 'En /demo al 18-12-2026' FROM UNNEST(${INICIALES}::text[]) AS x ON CONFLICT DO NOTHING`;
      }
    })().catch((e) => { lista = null; throw e; });
  }
  return lista;
}

/** IDs de los locales (no clientes) aprobados para aparecer en /demo. Si la tabla falla, los iniciales. */
export async function idsAprobados(): Promise<string[]> {
  try {
    await asegurarTabla();
    const filas = await prisma.$queryRaw<{ restaurantId: string }[]>`SELECT "restaurantId" FROM "DemoAprobado"`;
    return filas.map((f) => f.restaurantId);
  } catch (e) {
    console.error("[demo aprobados]", e);
    return INICIALES;
  }
}
