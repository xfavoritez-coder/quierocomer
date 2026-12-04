"use client";
import Inicio from "../../page";
import SucursalesV2 from "@/components/v2/configuracion/Sucursales";
import { pickUi } from "@/components/v2/pick";

// Pantalla nueva del 004 (Configuración › Sucursales y marcas). En el diseño actual no existe: muestra Inicio.
export default pickUi(Inicio, SucursalesV2);
