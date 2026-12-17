// Roles de la app unificada (004 · Usuarios). En la base siguen existiendo solo
// OWNER, ADMIN y VIEWER con secciones; Cajero, Garzón, Cocina y Visor son
// combinaciones predefinidas de esas mismas secciones (no hay columna nueva).

export type RolId = "duena" | "admin" | "cajero" | "garzon" | "cocina" | "visor";

export const ROL: Record<RolId, { nombre: string; plural: string; color: string; desc: string }> = {
  duena: { nombre: "Dueña", plural: "Dueña", color: "#57534E", desc: "Ve y hace todo, incluida Mi suscripción." },
  admin: { nombre: "Administrador", plural: "Administradores", color: "#7C3AED", desc: "Todo, menos Mi suscripción." },
  cajero: { nombre: "Cajero", plural: "Cajeros", color: "#0F9D6E", desc: "Punto de venta, caja, reservas, clientes, loyalty y pedidos online." },
  garzon: { nombre: "Garzón", plural: "Garzones", color: "#B45309", desc: "Las mesas del punto de venta y las reservas del día." },
  cocina: { nombre: "Cocina", plural: "Cocina", color: "#3B82F6", desc: "Solo la pantalla de cocina (KDS)." },
  visor: { nombre: "Visor", plural: "Visores", color: "#78716C", desc: "Puede mirar todo, pero no cambiar nada." },
};

// Claves reales que lee /api/panel/me (menuSections) y el POS (posSections).
export const MENU_SECCIONES: [string, string][] = [
  ["dashboard", "Inicio"], ["mi-carta", "Mi carta"], ["pos", "Punto de venta"], ["centro-pedidos", "Centro de pedidos"],
  ["loyalty", "Loyalty"], ["ecommerce", "Tienda online"], ["carta", "Menú digital"], ["ordering", "Pedidos Wsp"],
  ["app", "App"], ["motoristas", "Repartidores"], ["valoraciones", "Satisfacción y reseñas"], ["bodega", "Bodega"],
  ["config", "Configuración"], ["subscription", "Mi suscripción"], ["support", "Soporte"],
];
export const POS_SECCIONES: [string, string][] = [
  ["caja", "Caja y turnos"], ["historial", "Historial de pedidos"], ["kds", "Cocina (KDS)"], ["tiempos", "Tiempos de entrega"],
  ["carta", "Carta"], ["reportes", "Reportes"], ["config", "Configuración del POS"],
];
const TODO_MENU = MENU_SECCIONES.map((x) => x[0]);

export type Permisos = { role: "ADMIN" | "VIEWER"; menuSections: string[] | null; posSections: string[] | null; isGarzon: boolean };

export const PRESET: Record<Exclude<RolId, "duena">, Permisos> = {
  admin: { role: "ADMIN", menuSections: TODO_MENU.filter((k) => k !== "subscription"), posSections: null, isGarzon: false },
  cajero: { role: "VIEWER", menuSections: ["dashboard", "pos", "centro-pedidos", "loyalty", "ecommerce", "ordering", "support"], posSections: ["caja", "historial", "kds", "tiempos", "carta"], isGarzon: false },
  garzon: { role: "VIEWER", menuSections: ["pos"], posSections: [], isGarzon: true },
  cocina: { role: "VIEWER", menuSections: ["pos"], posSections: ["kds"], isGarzon: false },
  visor: { role: "VIEWER", menuSections: null, posSections: null, isGarzon: false },
};

// Lo que se muestra como resumen «Qué puede ver».
// Reservas (dic 2026) no tiene sección propia en menuSections: la ven el Garzón (Hoy y Calendario) y el Cajero, y el
// Administrador con todo (ver `ver.reservas` en components/admin/layouts/AdminLayoutV2.tsx).
export const RESUMEN: Record<RolId, string[]> = {
  duena: ["Todo"],
  admin: ["Inicio", "Mi carta", "Reportes", "Punto de venta", "Reservas", "Clientes", "Canales de venta", "Bodega", "Finanzas", "Configuración"],
  cajero: ["Inicio", "Punto de venta", "Caja y turnos", "Reservas", "Clientes", "Loyalty", "Pedidos online"],
  garzon: ["Punto de venta › Mesas", "Reservas › Hoy y Calendario"],
  cocina: ["Cocina (KDS)"],
  visor: ["Todo, solo para mirar"],
};

const mismo = (a: string[] | null, b: string[] | null) =>
  a === null || b === null ? a === b : a.length === b.length && a.every((x) => b.includes(x));

/** Deduce el rol a partir de lo guardado. `propio` = tiene ajustes que no son los del rol. */
export function rolDe(p: Permisos): { rol: Exclude<RolId, "duena">; propio: boolean } {
  for (const k of ["admin", "cajero", "garzon", "cocina", "visor"] as const) {
    const x = PRESET[k];
    if (x.role === p.role && x.isGarzon === p.isGarzon && mismo(x.menuSections, p.menuSections) && mismo(x.posSections, p.posSections)) return { rol: k, propio: false };
  }
  if (p.role === "ADMIN") return { rol: "admin", propio: p.menuSections !== null };
  if (p.isGarzon) return { rol: "garzon", propio: true };
  if (p.posSections && p.posSections.length === 1 && p.posSections[0] === "kds") return { rol: "cocina", propio: true };
  if (p.menuSections?.includes("pos") && p.posSections?.includes("caja")) return { rol: "cajero", propio: true };
  return { rol: "visor", propio: p.menuSections !== null || p.posSections !== null };
}
