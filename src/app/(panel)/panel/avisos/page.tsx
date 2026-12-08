"use client";
// Notificaciones del panel (dueño, dic 2026): la lista completa. Configuración › Notificaciones sigue en /panel/notificaciones.
import { pickUi } from "@/components/v2/pick";
import Inicio from "../page";
import AvisosPagina from "@/components/v2/avisos/AvisosPagina";

export default pickUi(Inicio, AvisosPagina);
