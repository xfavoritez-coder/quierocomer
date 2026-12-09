"use client";
// Tienda online › Reportes. Diseño nuevo: la pantalla de Reportes acotada a la tienda online
// (un solo endpoint, carga rápida). Diseño actual: el panel de reportes del POS de siempre.
import { pickUi } from "@/components/v2/pick";
import ReportesV2 from "@/components/v2/reportes/Reportes";
import ReportesV1 from "./ReportesV1";

function ReportesTienda() { return <ReportesV2 ambito="tienda" />; }

export default pickUi(ReportesV1, ReportesTienda);
