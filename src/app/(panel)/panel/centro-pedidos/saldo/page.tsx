// «Saldo para delivery» escondida por ahora (src/lib/saldoDelivery.ts): quien entre por un link viejo vuelve a
// Centro de pedidos. La pantalla queda guardada en SaldoDelivery.tsx para activarla más adelante.
import { redirect } from "next/navigation";
import { SALDO_DELIVERY_VISIBLE } from "@/lib/saldoDelivery";
import SaldoDelivery from "./SaldoDelivery";

export default function SaldoPage() {
  if (!SALDO_DELIVERY_VISIBLE) redirect("/panel/centro-pedidos");
  return <SaldoDelivery />;
}
