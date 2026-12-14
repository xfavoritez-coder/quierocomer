// Formato del nombre de los insumos de la bodega, configurable por local
// (Bodega.nombreFormato). Se aplica al CREAR/EDITAR un insumo, así el nombre
// guardado queda consistente en todas partes (stock, comandas, reportes).
//   - "free"       → tal cual lo escribe la persona (texto libre).
//   - "upper"      → TODO EN MAYÚSCULAS.
//   - "capitalize" → Primera letra en mayúscula (resto en minúscula).

export type NombreFormato = "free" | "upper" | "capitalize";
export const NOMBRE_FORMATOS: NombreFormato[] = ["free", "upper", "capitalize"];

export function formatNombreInsumo(nombre: string, formato: string | null | undefined): string {
  const s = (nombre || "").trim();
  if (!s) return s;
  switch (formato) {
    case "upper":
      return s.toUpperCase();
    case "capitalize":
      return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
    default:
      return s;
  }
}
