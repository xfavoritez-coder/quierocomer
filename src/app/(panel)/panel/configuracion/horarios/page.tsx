"use client";
import Inicio from "../../page";
import HorariosV2 from "@/components/v2/configuracion/Horarios";
import { pickUi } from "@/components/v2/pick";

// Pantalla nueva del 004 (Configuración › Horarios). En el diseño actual no existe: muestra Inicio.
export default pickUi(Inicio, HorariosV2);
