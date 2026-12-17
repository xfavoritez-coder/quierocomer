"use client";
// Reservas › Hoy (dic 2026). Pantalla: src/components/v2/reservas/Hoy.tsx.
import { Suspense } from "react";
import Hoy from "@/components/v2/reservas/Hoy";
import { ConModulo } from "@/components/v2/reservas/ConModulo";

export default function ReservasPage() {
  return <ConModulo><Suspense><Hoy /></Suspense></ConModulo>;
}
