"use client";
// Clientes › Satisfacción y reseñas (004 «Clientes v56»). En el diseño actual (v1) muestra Valoraciones.
import { pickUi } from "@/components/v2/pick";
import ValoracionesPage from "../../valoraciones/page";
import SatisfaccionV2 from "@/components/v2/clientes/Satisfaccion";

export default pickUi(ValoracionesPage, SatisfaccionV2);
