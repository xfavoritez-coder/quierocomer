"use client";
// Campañas y recuperación › Campañas (dic 2026: antes en Clientes › Campañas). Solo existe en el diseño nuevo.
import CampanasV2 from "@/components/v2/clientes/Campanas";
import { ConModulo } from "@/components/v2/campanas/ConModulo";

export default function CampanasPage() {
  return <ConModulo><CampanasV2 vista="campanas" /></ConModulo>;
}
