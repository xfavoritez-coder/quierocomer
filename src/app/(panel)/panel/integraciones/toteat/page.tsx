"use client";
import ConfiguracionGeneral from "../../configuracion/general/page";
import ToteatV2 from "@/components/v2/configuracion/Toteat";
import { pickUi } from "@/components/v2/pick";

// Pantalla nueva del 004 (Configuración › Integraciones › Toteat), con ?pestana=conexion|productos|mesas|registro
// y, en Registro, &solo=errores y &periodo=7-dias. En el diseño actual muestra Configuración general.
export default pickUi(ConfiguracionGeneral, ToteatV2);
