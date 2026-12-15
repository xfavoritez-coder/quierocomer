"use client";
// Tienda online › Encuesta (dic 2026: se movió desde Clientes › Satisfacción y reseñas). Misma pantalla y mismos
// datos; solo cambia el lugar. En el diseño actual (v1) sigue la página de encuestas de siempre.
import { pickUi } from "@/components/v2/pick";
import EncuestaSatisfaccion from "@/components/ecommerce/EncuestaSatisfaccion";
import SatisfaccionV2 from "@/components/v2/clientes/Satisfaccion";
import ValoracionQC from "@/components/v2/clientes/ValoracionQC";

// Arriba, aparte: la «Valoración QuieroComer» (la nota que dan quienes piden por QuieroComer; solo lectura).
function EncuestaTienda() { return <><ValoracionQC /><SatisfaccionV2 solo="encuesta" /></>; }

export default pickUi(EncuestaSatisfaccion, EncuestaTienda);
