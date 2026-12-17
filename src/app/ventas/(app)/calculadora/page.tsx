import { seleccionDesdeParams } from "@/lib/ventas/cotizacion";
import { getCurrentSeller } from "@/lib/ventas/session";
import Calculadora from "./Calculadora";

export const metadata = { title: "Calculadora · QuieroComer Ventas" };

// Calculadora para mostrarle al cliente, en vivo, cuánto pagará. La selección va en la URL
// (/ventas/calculadora?pos=avanzado&tienda=tienda-crecer&m=kds&pago=anual), así cada propuesta tiene su link.
export default async function CalculadoraPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const inicial = seleccionDesdeParams(await searchParams) ?? { planes: { pos: "avanzado", tienda: "tienda-crecer" }, modulos: [], anual: false };
  const v = await getCurrentSeller();
  return <Calculadora inicial={inicial} vendedor={v ? { name: v.name, email: v.email } : null} />;
}
