// Carga entre páginas del panel. Diseño nuevo (html.qc-v2, lo marca el script de (panel)/layout antes de pintar):
// siempre la pantalla de QuieroComer (logo + barrita), nunca un skeleton (dueño, dic 2026).
// Diseño actual: el mismo skeleton de siempre (src/app/loading.tsx).
import RootLoading from "@/app/loading";
import CargaQC from "@/components/v2/CargaQC";

export default function PanelLoading() {
  return (
    <>
      <div className="qcpl-v2"><CargaQC /></div>
      <div className="qcpl-v1"><RootLoading /></div>
      <style>{`.qcpl-v2{display:none}html.qc-v2 .qcpl-v2{display:block}html.qc-v2 .qcpl-v1{display:none}`}</style>
    </>
  );
}
