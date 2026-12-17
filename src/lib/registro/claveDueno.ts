// Contraseñas de los dueños (dic 2026). Antes se armaban con el nombre del local + «2026» (ej. «milocal2026»):
// cualquiera que supiera el nombre podía adivinarla. Ahora cada correo con datos de acceso lleva una clave nueva
// al azar, que se guarda en ese mismo momento (así la clave del correo siempre es la que funciona).
// Solo servidor.
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { claveAlAzar } from "@/lib/registro/pruebaLanding";

/** Hash de una clave al azar para crear una cuenta (la clave real se entrega después con `claveNuevaDueno`). */
export async function hashClaveAlAzar(): Promise<string> {
  return bcrypt.hash(claveAlAzar(), 10);
}

/**
 * Crea una clave nueva al azar para el dueño, la guarda y la devuelve para mandarla por correo.
 * No toca la clave (devuelve null) si el dueño ya entró alguna vez al panel o ya tiene otro local activo:
 * esa persona ya tiene su propia clave y cambiársela la dejaría afuera. En ese caso el correo va sin clave
 * (el botón del correo igual lo hace entrar).
 */
export async function claveNuevaDueno(ownerId: string, opc: { exceptoRestaurante?: string; aunqueHayaEntrado?: boolean } = {}): Promise<string | null> {
  const o = await prisma.restaurantOwner.findUnique({ where: { id: ownerId }, select: { id: true, lastLoginAt: true } });
  if (!o) return null;
  if (!opc.aunqueHayaEntrado && o.lastLoginAt) return null;
  const otro = await prisma.restaurant.findFirst({
    where: { ownerId, isDemo: false, ...(opc.exceptoRestaurante ? { id: { not: opc.exceptoRestaurante } } : {}) },
    select: { id: true },
  });
  if (otro) return null;
  const clave = claveAlAzar();
  await prisma.restaurantOwner.update({ where: { id: ownerId }, data: { passwordHash: await bcrypt.hash(clave, 10) } });
  return clave;
}
