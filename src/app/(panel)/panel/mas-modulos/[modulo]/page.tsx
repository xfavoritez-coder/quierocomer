"use client";
// /panel/mas-modulos/<modulo>: vitrina del módulo (si el local no lo tiene y tiene vitrina) o su modal.
// El mismo componente lee la dirección, así que abrir y cerrar el modal no recarga la página.
import { pickUi } from "@/components/v2/pick";
import MasModulosV1 from "@/components/v2/modulos/SoloV2";
import MasModulosV2 from "@/components/v2/modulos/MasModulos";

export default pickUi(MasModulosV1, MasModulosV2);
