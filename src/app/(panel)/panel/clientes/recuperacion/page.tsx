"use client";
// Clientes › Recuperación (004 «Clientes v56»). En el diseño actual (v1) la recuperación vive en
// Punto de venta › Reportes, así que esta dirección lleva a Inicio.
import { pickUi } from "@/components/v2/pick";
import Inicio from "../../page";
import RecuperacionV2 from "@/components/v2/clientes/Recuperacion";

export default pickUi(Inicio, RecuperacionV2);
