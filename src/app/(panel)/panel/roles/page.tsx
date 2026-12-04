"use client";
import UsuariosPage from "@/components/admin/pages/usuariosPage";
import RolesV2 from "@/components/v2/roles/Roles";
import { pickUi } from "@/components/v2/pick";

// Pantalla nueva del 004: en el diseño actual no existe, así que ahí se muestra Usuarios.
export default pickUi(UsuariosPage, RolesV2);
