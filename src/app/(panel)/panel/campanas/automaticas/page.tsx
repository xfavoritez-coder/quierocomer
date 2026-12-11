"use client";
// Campañas y recuperación › Automáticas: los correos que se envían solos (bienvenida, cumpleaños, cliente fiel),
// con Recuperación arriba. Solo existe en el diseño nuevo.
import CampanasV2 from "@/components/v2/clientes/Campanas";
import { ConModulo } from "@/components/v2/campanas/ConModulo";

export default function AutomaticasPage() {
  return <ConModulo><CampanasV2 vista="automaticas" /></ConModulo>;
}
