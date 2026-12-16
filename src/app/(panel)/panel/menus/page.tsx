"use client";
// Mi carta: en el diseño nuevo, la pestaña Productos usa la pantalla nueva (004);
// las demás pestañas (?tab=…) siguen con la pantalla actual hasta migrarlas.
import { useSearchParams } from "next/navigation";
import MenusPage from "@/components/admin/pages/menusPage";
import MiCartaV2 from "@/components/v2/carta/MiCarta";
import { pickUi } from "@/components/v2/pick";

import HorariosV2 from "@/components/v2/carta/HorariosEspeciales";
import ModificadoresV2 from "@/components/v2/carta/Modificadores";
import OfertasV2 from "@/components/v2/carta/Ofertas";
import MultiCartaV2 from "@/components/v2/carta/MultiCarta";
import CategoriasV2 from "@/components/v2/carta/Categorias";
import TablaPreciosV2 from "@/components/v2/carta/TablaPrecios";
import AcompanamientosV2 from "@/components/v2/carta/Acompanamientos";
function MiCartaOTab() {
  const tab = useSearchParams()?.get("tab");
  if (tab === "horarios") return <HorariosV2 />;
  if (tab === "modificadores") return <ModificadoresV2 />;
  // Ofertas no es un módulo: todo local que ve su carta puede crear y pausar ofertas (dueño, dic 2026).
  if (tab === "ofertas") return <OfertasV2 />;
  if (tab === "multimenu") return <MultiCartaV2 />;
  if (tab === "categorias") return <CategoriasV2 />;
  if (tab === "precios") return <TablaPreciosV2 />;
  // Acompañamientos (dueño, dic 2026): antes en Configuración de la tienda; sirven para la tienda y el POS.
  if (tab === "acompanamientos") return <AcompanamientosV2 enCarta />;
  return !tab || tab === "productos" ? <MiCartaV2 /> : <MenusPage />;
}

export default pickUi(MenusPage, MiCartaOTab);
