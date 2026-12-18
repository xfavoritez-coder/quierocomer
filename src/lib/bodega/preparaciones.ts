// 004 · Inventario › Preparaciones (v54/v55). Lógica de servidor (dentro de una transacción).
// Una preparación guarda su stock en un Insumo normal (familia «Preparaciones»); su costo
// por unidad se guarda en ese insumo (ultimoPrecio / precioConRendimiento, sin IVA) para que
// Stock, Conteo y Mermas la valoricen igual que a cualquier insumo.
import { ErrorRecetas, UNIDADES_OK, leerLineas, type LineaIn } from "@/lib/bodega/recetasApi";
import { crearCalculadora, type PrepCalc } from "@/lib/bodega/recetas";

type Tx = any;
export const FAMILIA_PREPARACIONES = "Preparaciones";

const INSUMO_CALC = { id: true, nombre: true, unidadBase: true, ultimoPrecio: true, rendimiento: true, precioConRendimiento: true, contenidoPorUnidad: true, unidadContenido: true } as const;

async function cargar(tx: Tx, bodegaId: string) {
  const [insumos, preps] = await Promise.all([
    tx.insumo.findMany({ where: { bodegaId }, select: INSUMO_CALC }),
    tx.preparacion.findMany({ where: { bodegaId }, select: { id: true, insumoId: true, rinde: true, lineas: { select: { insumoId: true, cantidad: true, unidad: true, tipo: true } } } }),
  ]);
  return { insumos, preps: preps as PrepCalc[] };
}

/** Recalcula y guarda el costo por unidad de todas las preparaciones de la bodega (en cadena). */
export async function recalcularCostos(tx: Tx, bodegaId: string) {
  const { insumos, preps } = await cargar(tx, bodegaId);
  const calc = crearCalculadora(insumos, preps);
  for (const p of preps) {
    const c = calc.costoUnit(p.insumoId);
    const v = c.valor > 0 ? c.valor : null;
    await tx.insumo.update({ where: { id: p.insumoId }, data: { ultimoPrecio: v, precioConRendimiento: v, rendimiento: 100 } });
  }
}

/**
 * Libera un nombre ocupado por un insumo DESACTIVADO (activo=false). Al borrar una
 * preparación (o un insumo) se deja su insumo como activo=false para conservar el
 * historial de stock, pero sigue ocupando el @@unique([bodegaId, nombre]) y bloquea
 * crear otro con el mismo nombre (P2002). Lo renombramos de forma única (queda
 * oculto) para liberar el nombre. No toca insumos activos: un nombre activo repetido
 * sí es un conflicto real.
 */
async function liberarNombreBorrado(tx: Tx, bodegaId: string, nombre: string, exceptoId?: string) {
  const previo = await tx.insumo.findFirst({
    where: { bodegaId, nombre, activo: false, ...(exceptoId ? { id: { not: exceptoId } } : {}) },
    select: { id: true },
  });
  if (previo) {
    await tx.insumo.update({ where: { id: previo.id }, data: { nombre: `${nombre} (eliminado · ${previo.id})` } });
  }
}

/** Crea (id = null) o actualiza una preparación. Devuelve su id. */
export async function guardarPreparacion(
  tx: Tx,
  bodegaId: string,
  id: string | null,
  d: { nombre: string; rinde: number; unidad: string; lineas: LineaIn[]; fotoUrl?: string | null }
): Promise<string> {
  const lineas = d.lineas.filter((l) => l.tipo !== "envase");
  const ids = Array.from(new Set(lineas.map((l) => l.insumoId)));
  if (ids.length) {
    const n = await tx.insumo.count({ where: { id: { in: ids }, bodegaId } });
    if (n !== ids.length) throw new ErrorRecetas("Un ingrediente no es de tu bodega");
  }

  let prepId = id, insumoId: string;
  if (id) {
    const p = await tx.preparacion.findUnique({ where: { id }, select: { bodegaId: true, insumoId: true, insumo: { select: { unidadBase: true, stockActual: true } } } });
    if (!p || p.bodegaId !== bodegaId) throw new ErrorRecetas("Preparación no encontrada", 404);
    insumoId = p.insumoId;
    if (p.insumo.unidadBase !== d.unidad && Math.abs(p.insumo.stockActual) > 1e-9) {
      throw new ErrorRecetas("No puedes cambiar la unidad mientras haya stock de la preparación. Ajústalo a 0 en Stock primero.");
    }
  } else {
    insumoId = "";
  }

  // Control de ciclos: ningún ingrediente puede ser (ni usar) esta misma preparación.
  if (id) {
    const { insumos, preps } = await cargar(tx, bodegaId);
    const otras = preps.map((p) => (p.id === id ? { ...p, lineas } : p));
    const calc = crearCalculadora(insumos, otras);
    for (const l of lineas) {
      if (l.insumoId === insumoId || calc.usa(l.insumoId, insumoId)) {
        throw new ErrorRecetas("Una preparación no puede llevarse a sí misma (ni a otra que ya la usa).");
      }
    }
  }

  try {
    if (id) {
      // Si el nuevo nombre lo ocupa un insumo borrado (activo=false), libéralo antes.
      await liberarNombreBorrado(tx, bodegaId, d.nombre, insumoId);
      await tx.insumo.update({ where: { id: insumoId }, data: { nombre: d.nombre, unidadBase: d.unidad, activo: true, ...(d.fotoUrl !== undefined ? { fotoUrl: d.fotoUrl } : {}) } });
      await tx.preparacion.update({ where: { id }, data: { rinde: d.rinde } });
      await tx.recetaLinea.deleteMany({ where: { preparacionId: id } });
    } else {
      // Una preparación/insumo borrado antes dejó su insumo como activo=false con este
      // nombre → libéralo para no chocar con el @@unique.
      await liberarNombreBorrado(tx, bodegaId, d.nombre);
      const ins = await tx.insumo.create({
        data: { bodegaId, nombre: d.nombre, categoria: "OTRO", unidadBase: d.unidad, familia: FAMILIA_PREPARACIONES, rendimiento: 100, stockActual: 0, fotoUrl: d.fotoUrl ?? null },
        select: { id: true },
      });
      insumoId = ins.id;
      const p = await tx.preparacion.create({ data: { bodegaId, insumoId, rinde: d.rinde }, select: { id: true } });
      prepId = p.id;
    }
  } catch (e: any) {
    if (e?.code === "P2002") throw new ErrorRecetas("Ya hay un insumo o preparación con ese nombre en tu bodega", 409);
    throw e;
  }
  if (lineas.length) {
    await tx.recetaLinea.createMany({ data: lineas.map((l, i) => ({ preparacionId: prepId, insumoId: l.insumoId, cantidad: l.cantidad, unidad: l.unidad, tipo: "ingrediente", posicion: i })) });
  }
  await recalcularCostos(tx, bodegaId);
  return prepId as string;
}

/** Lee y valida el cuerpo común de crear y editar una preparación. */
export function leerPreparacion(body: any): { nombre: string; rinde: number; unidad: string; lineas: LineaIn[]; fotoUrl?: string | null } | { error: string } {
  const nombre = (body?.nombre || "").toString().trim().slice(0, 80);
  const rinde = Number(body?.rinde);
  const unidad = UNIDADES_OK.includes(body?.unidad) ? (body.unidad as string) : "";
  // fotoUrl: ausente → undefined (no tocar); presente → string recortado o null (quitar).
  const fotoUrl = body?.fotoUrl === undefined
    ? undefined
    : (typeof body.fotoUrl === "string" && body.fotoUrl.trim() ? body.fotoUrl.trim().slice(0, 500) : null);
  if (!nombre) return { error: "Ponle un nombre" };
  if (!Number.isFinite(rinde) || rinde <= 0) return { error: "Escribe cuánto rinde un lote" };
  if (!unidad) return { error: "Elige la unidad" };
  return { nombre, rinde, unidad, lineas: leerLineas(body?.lineas), fotoUrl };
}

