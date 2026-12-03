"use client";
import { createContext, useContext } from "react";

// Flag global del "diseño nuevo" del admin (shadcn/Tremor), guardado en
// PlatformSetting `admin_new_design` y editable desde /admin/ajustes.
// true = diseño nuevo; false = diseño clásico (intacto). Default OFF.
const AdminSkinContext = createContext<boolean>(false);

export const AdminSkinProvider = AdminSkinContext.Provider;

/** Devuelve true si el admin debe renderizar el diseño nuevo (shadcn). */
export function useAdminSkin(): boolean {
  return useContext(AdminSkinContext);
}
