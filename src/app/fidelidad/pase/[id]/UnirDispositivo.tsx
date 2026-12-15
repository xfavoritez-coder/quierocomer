"use client";

import { useEffect } from "react";
import { getGuestId } from "@/lib/guestId";

/** Invisible: une este celular (cookie del menú) con el miembro de loyalty para que sus visitas a la carta se vean
 *  en su ficha de Clientes (cliente único). Una vez por carga, sin esperar respuesta. */
export default function UnirDispositivo({ memberId, authToken }: { memberId: string; authToken: string }) {
  useEffect(() => {
    try {
      const guestId = getGuestId();
      if (!guestId) return;
      fetch("/api/loyalty/dispositivo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ memberId, authToken, guestId }),
        keepalive: true,
      }).catch(() => {});
    } catch { /* nada */ }
  }, [memberId, authToken]);
  return null;
}
