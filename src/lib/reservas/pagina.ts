// Reservas › datos para la página pública /reservar/<slug> y <dominio>/reservas. Solo servidor.
import { leerConfig } from "@/lib/reservas/db";
import { localesDePagina } from "@/lib/reservas/publico";
import type { LocalPagina } from "@/components/reservas/ReservarApp";

export async function cargarPagina(key: string): Promise<{ locales: LocalPagina[]; marca: string | null } | null> {
  const { locales, marca } = await localesDePagina(key);
  if (!locales.length) return null;
  const conf = await Promise.all(locales.map((l) => leerConfig(l.id)));
  return {
    marca,
    locales: locales.map((l, i) => {
      const c = conf[i].config;
      return {
        id: l.id, nombre: l.nombre, sucursal: l.sucursal, logoUrl: l.logoUrl, color: l.color, direccion: l.direccion,
        whatsapp: l.whatsapp, telefono: l.telefono, maxOnline: c.maxOnline, aviso: c.aviso, abierta: c.abierta,
        duracion: { chica: c.duracionChica, grande: c.duracionGrande },
      };
    }),
  };
}
