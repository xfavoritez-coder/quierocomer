"use client";
import UsuariosPage from "@/components/admin/pages/usuariosPage";
import UsuariosV2 from "@/components/v2/usuarios/Usuarios";
import { pickUi } from "@/components/v2/pick";

export default pickUi(UsuariosPage, UsuariosV2);
