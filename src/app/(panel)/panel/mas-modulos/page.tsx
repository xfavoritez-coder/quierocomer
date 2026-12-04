"use client";
// Más módulos (004 · v57-v58). Solo existe en el diseño nuevo.
import { pickUi } from "@/components/v2/pick";
import MasModulosV1 from "@/components/v2/modulos/SoloV2";
import MasModulosV2 from "@/components/v2/modulos/MasModulos";

export default pickUi(MasModulosV1, MasModulosV2);
