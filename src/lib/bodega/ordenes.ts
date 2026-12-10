// Órdenes de compra (dic 2026): el pedido que se le manda al proveedor desde «Por comprar» queda guardado
// como orden «por recibir». Al recibirla se arma la compra con sus líneas y la orden pasa a «recibida».
// Tabla creada en tiempo de ejecución (sin migración), igual que InsumoAlias y RecetaComboPlato.
import { prisma } from "@/lib/prisma";
import { randomUUID } from "crypto";

export type ItemOrden = { n: string; q: number; un: string; insumoId: string | null };
export type EstadoOrden = "enviada" | "recibida" | "anulada";
export type Orden = {
  id: string; numero: number; bodegaId: string; restaurantId: string; proveedorId: string | null; proveedorNombre: string;
  items: ItemOrden[]; paraFecha: string | null; canal: string | null; estado: EstadoOrden; compraId: string | null;
  createdAt: string; recibidaAt: string | null;
};

let lista: Promise<unknown> | null = null;
export function asegurarOrdenes() {
  if (!lista) {
    lista = prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "OrdenCompra" (
      "id" TEXT PRIMARY KEY, "numero" INTEGER NOT NULL, "bodegaId" TEXT NOT NULL, "restaurantId" TEXT NOT NULL,
      "proveedorId" TEXT, "proveedorNombre" TEXT NOT NULL DEFAULT '', "items" JSONB NOT NULL DEFAULT '[]',
      "paraFecha" DATE, "canal" TEXT, "estado" TEXT NOT NULL DEFAULT 'enviada', "compraId" TEXT,
      "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(), "recibidaAt" TIMESTAMPTZ)`)
      .then(() => prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "OrdenCompra_bodega_estado" ON "OrdenCompra" ("bodegaId","estado")`))
      .catch((e) => { lista = null; throw e; });
  }
  return lista;
}

type Fila = Omit<Orden, "paraFecha" | "createdAt" | "recibidaAt"> & { paraFecha: Date | null; createdAt: Date; recibidaAt: Date | null };
const aOrden = (f: Fila): Orden => ({
  ...f, items: Array.isArray(f.items) ? f.items : [],
  paraFecha: f.paraFecha ? f.paraFecha.toISOString().slice(0, 10) : null,
  createdAt: f.createdAt.toISOString(), recibidaAt: f.recibidaAt ? f.recibidaAt.toISOString() : null,
});

export async function listarOrdenes(bodegaId: string, estado?: EstadoOrden): Promise<Orden[]> {
  await asegurarOrdenes();
  const filas = estado
    ? await prisma.$queryRawUnsafe<Fila[]>(`SELECT * FROM "OrdenCompra" WHERE "bodegaId"=$1 AND "estado"=$2 ORDER BY "createdAt" DESC LIMIT 100`, bodegaId, estado)
    : await prisma.$queryRawUnsafe<Fila[]>(`SELECT * FROM "OrdenCompra" WHERE "bodegaId"=$1 ORDER BY "createdAt" DESC LIMIT 100`, bodegaId);
  return filas.map(aOrden);
}

export async function leerOrden(bodegaId: string, id: string): Promise<Orden | null> {
  await asegurarOrdenes();
  const f = await prisma.$queryRawUnsafe<Fila[]>(`SELECT * FROM "OrdenCompra" WHERE "bodegaId"=$1 AND "id"=$2`, bodegaId, id);
  return f[0] ? aOrden(f[0]) : null;
}

export async function crearOrden(o: { bodegaId: string; restaurantId: string; proveedorId: string | null; proveedorNombre: string; items: ItemOrden[]; paraFecha: string | null; canal: string | null }): Promise<Orden> {
  await asegurarOrdenes();
  const id = randomUUID();
  // Número correlativo por bodega (N° 1, 2, 3…), para nombrarla en el mensaje y en Compras.
  const f = await prisma.$queryRawUnsafe<Fila[]>(
    `INSERT INTO "OrdenCompra" ("id","numero","bodegaId","restaurantId","proveedorId","proveedorNombre","items","paraFecha","canal")
     VALUES ($1, (SELECT COALESCE(MAX("numero"),0)+1 FROM "OrdenCompra" WHERE "bodegaId"=$2), $2, $3, $4, $5, $6::jsonb, $7::date, $8) RETURNING *`,
    id, o.bodegaId, o.restaurantId, o.proveedorId, o.proveedorNombre, JSON.stringify(o.items), o.paraFecha, o.canal);
  return aOrden(f[0]);
}

export async function cambiarEstado(bodegaId: string, id: string, estado: EstadoOrden, compraId?: string | null): Promise<Orden | null> {
  await asegurarOrdenes();
  const f = await prisma.$queryRawUnsafe<Fila[]>(
    `UPDATE "OrdenCompra" SET "estado"=$3, "compraId"=COALESCE($4,"compraId"), "recibidaAt"=CASE WHEN $3='recibida' THEN now() ELSE "recibidaAt" END
     WHERE "bodegaId"=$1 AND "id"=$2 RETURNING *`, bodegaId, id, estado, compraId ?? null);
  return f[0] ? aOrden(f[0]) : null;
}
