"use client";
// Mi carta: en el diseño nuevo, la pestaña Productos usa la pantalla nueva (004);
// las demás pestañas (?tab=…) siguen con la pantalla actual hasta migrarlas.
import { useSearchParams } from "next/navigation";
import MenusPage from "@/components/admin/pages/menusPage";
import MiCartaV2 from "@/components/v2/carta/MiCarta";
import { pickUi } from "@/components/v2/pick";

import HorariosV2 from "@/components/v2/carta/HorariosEspeciales";
function MiCartaOTab() {
  const tab = useSearchParams()?.get("tab");
  if (tab === "horarios") return <HorariosV2 />;
  return !tab || tab === "productos" ? <MiCartaV2 /> : <MenusPage />;
}

export default pickUi(MenusPage, MiCartaOTab);
