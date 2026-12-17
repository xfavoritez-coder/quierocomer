import { prisma } from "@/lib/prisma";

// Registro de actividad de los vendedores en /ventas (dueño, dic 2026: «necesito saber todo lo que hicieron hoy»).
// Se guarda en PanelActivity (tabla de registro sin relaciones) con un restaurantId fijo que no es un local, así no hay
// que tocar el schema y no se mezcla con la actividad de los locales (todas sus lecturas filtran por id de local o por
// acción). Acciones: ventas_login, ventas_vista, ventas_clic, ventas_link, ventas_fin.
export const VENTAS_RID = "_ventas";

// Vendedores que no se muestran en la pantalla de actividad del equipo (dueño, dic 2026: ver solo a los vendedores
// que importa seguir). Por nombre, en minúsculas y sin espacios al borde.
const OCULTOS_ACTIVIDAD = new Set(["alfredo"]);
export const ocultoEnActividad = (nombre: string) => OCULTOS_ACTIVIDAD.has(nombre.trim().toLowerCase());

export function registrarVentas(sellerId: string, accion: string, details: Record<string, unknown> = {}) {
  prisma.panelActivity
    .create({ data: { restaurantId: VENTAS_RID, action: `ventas_${accion}`, details: { sellerId, ...details } } })
    .catch(() => {}); // nunca frena al vendedor
}

/** Inicio y fin de un día de Chile (YYYY-MM-DD) como fechas UTC. */
export function rangoDiaChile(dia: string): { desde: Date; hasta: Date } {
  const off = (d: Date) => {
    const p = new Intl.DateTimeFormat("en-US", { timeZone: "America/Santiago", hour12: false, hour: "2-digit" }).format(d);
    return Number(p) % 24;
  };
  for (const tz of ["-03:00", "-04:00", "-05:00"]) {
    const d = new Date(`${dia}T00:00:00${tz}`);
    if (off(d) === 0) {
      const sig = new Date(d.getTime() + 24 * 3600 * 1000);
      // Cambio de hora: el día siguiente puede empezar una hora antes o después.
      for (const dh of [0, -1, 1]) { const s = new Date(sig.getTime() + dh * 3600 * 1000); if (off(s) === 0) return { desde: d, hasta: s }; }
      return { desde: d, hasta: sig };
    }
  }
  const d = new Date(`${dia}T00:00:00-03:00`);
  return { desde: d, hasta: new Date(d.getTime() + 24 * 3600 * 1000) };
}

export const hoyChile = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago" }).format(new Date());
