"use client";
// Inventario › Recetas (004 · v54/v55). Pantalla nueva del diseño nuevo; con la interfaz
// anterior (qc_ui ≠ v2) se ve la página de Bodega de siempre.
import { pickUi } from "@/components/v2/pick";
import BodegaPage from "../page";
import RecetasV2 from "@/components/v2/inventario/Recetas";

export default pickUi(BodegaPage, RecetasV2);
