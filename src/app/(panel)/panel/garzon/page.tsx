"use client";
// Menú digital › Llamar al garzón. El diseño anterior (recorrido largo con mockups oscuros) se reemplazó por la página
// v2 con el «¿Cómo funciona?» en un modal (dueño, dic 2026).
import PlanPageGate from "@/components/admin/PlanPageGate";
import Garzon from "@/components/v2/menudigital/Garzon";

export default function GarzonPage() {
  return (
    <PlanPageGate feature="waiter">
      <Garzon />
    </PlanPageGate>
  );
}
