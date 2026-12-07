"use client";
// Inventario › Familias: administra las familias de la bodega (crear, renombrar,
// configurar y eliminar). Pantalla v2 autosuficiente (.q + V2Styles), se usa en
// ambas versiones de la UI por ser un módulo nuevo.
import { pickUi } from "@/components/v2/pick";
import FamiliasV2 from "@/components/v2/inventario/Familias";

export default pickUi(FamiliasV2, FamiliasV2);
