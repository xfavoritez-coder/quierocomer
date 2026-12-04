"use client";
import Inicio from "../../page";
import MetodosPagoV2 from "@/components/v2/configuracion/MetodosPago";
import { pickUi } from "@/components/v2/pick";

// Pantalla nueva del 004 (Configuración › Métodos de pago). En el diseño actual no existe: muestra Inicio.
export default pickUi(Inicio, MetodosPagoV2);
