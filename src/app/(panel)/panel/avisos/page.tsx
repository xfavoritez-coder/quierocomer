"use client";
// Notificaciones del panel (dueño, dic 2026): la lista completa. Configuración › Notificaciones sigue en /panel/notificaciones.
// El diseño anterior (Inicio) se carga solo si se usa: antes esta ruta bajaba todo Inicio y tardaba en abrir.
import dynamic from "next/dynamic";
import { pickUi } from "@/components/v2/pick";
import AvisosPagina from "@/components/v2/avisos/AvisosPagina";

const Inicio = dynamic(() => import("../page"), { ssr: false });

export default pickUi(Inicio, AvisosPagina);
