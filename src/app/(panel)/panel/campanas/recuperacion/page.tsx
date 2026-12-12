"use client";
// Campañas y recuperación › Recuperación (dic 2026: antes en Tienda online › Recuperación; misma pantalla).
import { pickUi } from "@/components/v2/pick";
import Inicio from "../../page";
import RecuperacionV2 from "@/components/v2/clientes/Recuperacion";
import { ConModulo } from "@/components/v2/campanas/ConModulo";

function Recuperacion() {
  return <ConModulo franja={false}><RecuperacionV2 /></ConModulo>;
}

export default pickUi(Inicio, Recuperacion);
