"use client";
// Logo del local para la pastilla del menú en el celular (dueño, dic 2026: «en vez del logo de QuieroComer, el
// logo del local, redondo»). AdminLayoutV2 lo entrega por contexto y el Punto de venta (dentro de la app) lo usa
// en su barra. Sin proveedor (POS clásico) queda la Q de QuieroComer.
import { createContext, useContext } from "react";

export const LogoLocalCtx = createContext<React.ReactNode>(null);

export function LogoMenu() {
  const n = useContext(LogoLocalCtx);
  return <>{n ?? <img src="/logo.png" alt="" />}</>;
}
