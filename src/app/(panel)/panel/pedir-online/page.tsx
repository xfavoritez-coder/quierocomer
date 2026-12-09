"use client";
import PedirOnlinePage from "@/components/admin/pages/pedirOnlinePage";
import ConfigWhatsapp from "@/components/v2/pedidosWhatsapp/ConfigWhatsapp";
import { pickUi } from "@/components/v2/pick";

// Pedidos Wsp › Configuración: diseño nuevo en v2 (dic 2026); el diseño actual sigue con la pantalla de siempre.
export default pickUi(PedirOnlinePage, ConfigWhatsapp);
