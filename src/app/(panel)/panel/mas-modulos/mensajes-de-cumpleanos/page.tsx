"use client";
// Módulo «Mensajes de cumpleaños» (004 «Clientes v56», v57-v59). Solo existe en el diseño nuevo:
// en el actual (v1) lleva a Mi suscripción, igual que Más módulos.
import { pickUi } from "@/components/v2/pick";
import MasModulosV1 from "@/components/v2/modulos/SoloV2";
import CumpleanosV2 from "@/components/v2/clientes/Cumpleanos";

export default pickUi(MasModulosV1, CumpleanosV2);
