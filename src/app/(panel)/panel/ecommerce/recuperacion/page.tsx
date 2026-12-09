"use client";
// Tienda online › Recuperación (dic 2026: se movió desde Clientes › Recuperación; mismo módulo,
// mismas notificaciones). En el diseño actual (v1) la recuperación vive en Punto de venta › Reportes.
import { pickUi } from "@/components/v2/pick";
import Inicio from "../../page";
import RecuperacionV2 from "@/components/v2/clientes/Recuperacion";

export default pickUi(Inicio, RecuperacionV2);
