"use client";
import ConfiguracionGeneral from "../configuracion/general/page";
import IntegracionesV2 from "@/components/v2/configuracion/Integraciones";
import { pickUi } from "@/components/v2/pick";

// Pantalla nueva del 004 (Configuración › Integraciones). En el diseño actual no existe:
// muestra Configuración general, donde hoy vive la conexión con Toteat (CentroPedidosConfig).
export default pickUi(ConfiguracionGeneral, IntegracionesV2);
