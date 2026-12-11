// Módulo «Mensajes de cumpleaños» (dueño, dic 2026): nunca se terminó (no enviaba ni cobraba) y hacía lo mismo que el
// correo automático de Cumpleaños de Campañas y recuperación, que sí funciona y lleva el regalo de Mi restaurante.
// La pantalla antigua sigue en src/components/v2/clientes/Cumpleanos.tsx (no se borró); esta ruta ahora lleva allá.
import { redirect } from "next/navigation";

export default function Page() {
  redirect("/panel/campanas/automaticas");
}
