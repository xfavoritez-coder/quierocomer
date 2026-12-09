import { redirect } from "next/navigation";

// «Cómo funciona» de Loyalty ahora es un modal dentro de Configuración (dueño, dic 2026). Los links antiguos llegan ahí.
export default function LoyaltyHowPage() {
  redirect("/panel/loyalty/tarjeta?como=1");
}
