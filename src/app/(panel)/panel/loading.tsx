// Carga entre páginas del panel. Diseño nuevo: la MISMA carga que usa cada sección mientras llegan sus datos
// (CargaQC enPagina: fija sobre el área de contenido, con el menú visible), así no se ven dos cargas distintas
// en lugares distintos (dueño, dic 2026). Diseño anterior: el skeleton de siempre (src/app/loading.tsx).
import CargaQC from "@/components/v2/CargaQC";
import RootLoading from "@/app/loading";

export default function PanelLoading() {
  return (
    <>
      <style>{`.pl-v2{display:none}html.qc-v2 .pl-v2{display:block}html.qc-v2 .pl-v1{display:none}`}</style>
      <div className="pl-v2"><CargaQC enPagina /></div>
      <div className="pl-v1"><RootLoading /></div>
    </>
  );
}
