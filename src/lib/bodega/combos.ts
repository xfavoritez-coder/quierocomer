// Inventario › Recetas de combos (dic 2026).
// Un combo (Receta.modo = "combo") no tiene insumos propios: se arma con OTROS platos de la carta
// (ej. «Combo burger» = 1 Hamburguesa + 1 Papas fritas). Al venderlo descuenta la receta de cada
// plato que lo compone × su cantidad. Lo que se elige dentro del combo («bebida a elección») se
// cubre con los modificadores del propio combo (opción → insumo), igual que en un plato normal.
// La composición vive en una tabla creada en tiempo de ejecución (sin migración).
import { prisma } from "@/lib/prisma";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;
export type ParteCombo = { dishId: string; cantidad: number };

let lista: Promise<unknown> | null = null;
export function asegurarTablaCombos() {
  if (!lista) {
    lista = prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "RecetaComboPlato" (
      "comboDishId" TEXT NOT NULL, "dishId" TEXT NOT NULL, "cantidad" DOUBLE PRECISION NOT NULL DEFAULT 1,
      "posicion" INTEGER NOT NULL DEFAULT 0, PRIMARY KEY ("comboDishId","dishId"))`).catch((e) => { lista = null; throw e; });
  }
  return lista;
}

/** Partes de los combos pedidos. Solo llamar si hay recetas en modo «combo» (entonces la tabla existe):
 *  así nunca falla dentro de una transacción. */
export async function leerCombos(db: Db, comboDishIds: string[]): Promise<Map<string, ParteCombo[]>> {
  const out = new Map<string, ParteCombo[]>();
  if (!comboDishIds.length) return out;
  const rows: { comboDishId: string; dishId: string; cantidad: number }[] = await db.$queryRawUnsafe(
    `SELECT "comboDishId","dishId","cantidad" FROM "RecetaComboPlato" WHERE "comboDishId" = ANY($1::text[]) ORDER BY "posicion"`, comboDishIds);
  for (const r of rows) out.set(r.comboDishId, [...(out.get(r.comboDishId) || []), { dishId: r.dishId, cantidad: Number(r.cantidad) }]);
  return out;
}

/** Reemplaza las partes del combo (dentro de la transacción del PUT de la receta). */
export async function guardarCombo(db: Db, comboDishId: string, partes: ParteCombo[]) {
  await db.$executeRawUnsafe(`DELETE FROM "RecetaComboPlato" WHERE "comboDishId" = $1`, comboDishId);
  for (const [i, p] of partes.entries()) {
    await db.$executeRawUnsafe(`INSERT INTO "RecetaComboPlato" ("comboDishId","dishId","cantidad","posicion") VALUES ($1,$2,$3,$4)`, comboDishId, p.dishId, p.cantidad, i);
  }
}
