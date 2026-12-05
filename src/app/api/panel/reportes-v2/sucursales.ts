// Reportes v2: varias sucursales a la vez (vista «Todas las sucursales» o «Todas · {marca}» del panel nuevo).
import type { NextRequest } from "next/server";
import { isSuperAdmin } from "@/lib/adminAuth";
import { assertOwnership } from "@/lib/ecommerce/panelAuth";

/** Sucursales pedidas: ?ids=a,b,c (vista «Todas las sucursales» o «Todas · {marca}») o ?restaurantId=X. Máximo 60. */
export function idsDe(sp: URLSearchParams): string[] {
  const ids = (sp.get("ids") || "").split(",").map((x) => x.trim()).filter(Boolean);
  const unicos = [...new Set(ids.length ? ids : [sp.get("restaurantId") || ""].filter(Boolean))];
  return unicos.length <= 60 ? unicos : [];
}
/** Cada sucursal tiene que ser de quien pide (dueño o equipo con acceso). */
export async function puedeTodas(req: NextRequest, ids: string[]): Promise<boolean> {
  if (isSuperAdmin(req)) return true;
  const oks = await Promise.all(ids.map((id) => assertOwnership(req, id)));
  return oks.every(Boolean);
}
