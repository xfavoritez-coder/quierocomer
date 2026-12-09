"use client";
// Menú digital › Reseñas (dic 2026: se movió desde Clientes › Satisfacción y reseñas). Son las reseñas que dejan
// desde la carta; misma pantalla y mismos datos. En el diseño actual (v1) se ve Valoraciones, como antes.
import { pickUi } from "@/components/v2/pick";
import ValoracionesPage from "../../valoraciones/page";
import SatisfaccionV2 from "@/components/v2/clientes/Satisfaccion";

function ResenasCarta() { return <SatisfaccionV2 solo="resenas" />; }

export default pickUi(ValoracionesPage, ResenasCarta);
