import { prisma } from "@/lib/prisma";
import { getCurrentSeller } from "@/lib/ventas/session";
import { CMP_DEFAULT, limpiarCmp, SETTING_COMPARADOR } from "@/lib/ventas/comparador";
import Comparador from "./Comparador";

export const metadata = { title: "Comparador · QuieroComer Ventas" };

// Comparador de precios: el vendedor escribe cuánto vende el local y le muestra cuánto pagaría con cada sistema.
export default async function ComparadorPage() {
  const [v, fila] = await Promise.all([
    getCurrentSeller(),
    prisma.platformSetting.findUnique({ where: { key: SETTING_COMPARADOR }, select: { value: true } }).catch(() => null),
  ]);
  let cfg = CMP_DEFAULT;
  if (fila?.value) {
    try { cfg = limpiarCmp(JSON.parse(fila.value)); } catch { /* config dañada: se usan los precios por defecto */ }
  }
  return <Comparador inicial={cfg} esAdmin={v?.role === "ADMIN"} />;
}
