// Reservas › carga la vista pública de una reserva por su token (páginas /reserva/<token>). Solo servidor.
import { leerConfig } from "@/lib/reservas/db";
import { porToken } from "@/lib/reservas/servicio";
import { localDe } from "@/lib/reservas/publico";
import { vistaPublica, type VistaReserva } from "@/lib/reservas/vista";

export async function vistaPorToken(token: string): Promise<VistaReserva | null> {
  const r = await porToken(token).catch(() => null);
  if (!r) return null;
  const [l, { config }] = await Promise.all([localDe(r.restaurantId), leerConfig(r.restaurantId)]);
  return l ? vistaPublica(r, l, config) : null;
}
