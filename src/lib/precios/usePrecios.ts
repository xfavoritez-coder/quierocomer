"use client";
// Trae los precios de /admin/planes una vez y los aplica al catálogo; el componente se vuelve a dibujar.
import { useEffect, useState } from "react";
import { aplicarPrecios, versionDePrecios } from "./catalogo";

let pedido: Promise<void> | null = null;
export function usePrecios() {
  const [v, setV] = useState(versionDePrecios);
  useEffect(() => {
    pedido ??= fetch("/api/precios").then((r) => (r.ok ? r.json() : null)).then(aplicarPrecios).catch(() => { pedido = null; });
    let vivo = true;
    pedido.then(() => { if (vivo) setV(versionDePrecios()); });
    return () => { vivo = false; };
  }, []);
  return v;
}
