"use client";
// Página de links › Reseñas (dueño, dic 2026: «la sección reseñas de menú digital debe ir en página de links»). Son las
// reseñas que dejan los clientes (botón «Déjanos tu reseña» de la página de links y la carta); misma pantalla y datos.
// Antes vivía en /panel/menu-digital/resenas, que ahora lleva aquí. En el diseño actual (v1) se ve Valoraciones.
import { pickUi } from "@/components/v2/pick";
import ValoracionesPage from "../../valoraciones/page";
import SatisfaccionV2 from "@/components/v2/clientes/Satisfaccion";

function ResenasLinks() { return <SatisfaccionV2 solo="resenas" />; }

export default pickUi(ValoracionesPage, ResenasLinks);
