"use client";
import Inicio from "../page";
import NotificacionesV2 from "@/components/v2/configuracion/Notificaciones";
import { pickUi } from "@/components/v2/pick";

// Pantalla nueva del 004 (Configuración › Notificaciones). En el diseño actual no existe: muestra Inicio.
export default pickUi(Inicio, NotificacionesV2);
