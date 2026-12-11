// Lado navegador de la actividad del cliente en la tienda (ver actividadTienda.ts). Junta las acciones y las manda
// juntas cada pocos segundos (o al cerrar/esconder la pestaña con sendBeacon). Nunca bloquea ni lanza errores.
import { getGuestId } from "@/lib/guestId";
import type { TipoActividad } from "@/lib/ecommerce/actividadTienda";

type Ev = { rid: string; tipo: TipoActividad; d?: Record<string, unknown>; t: number };
const URL_ACT = "/api/ecommerce/actividad";
let cola: Ev[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
let enganchado = false;

function enviar(beacon: boolean) {
  if (timer) { clearTimeout(timer); timer = null; }
  if (!cola.length) return;
  const lote = cola;
  cola = [];
  try {
    let guestId = "";
    try { guestId = getGuestId(); } catch {}
    const porLocal = new Map<string, Ev[]>();
    for (const e of lote) porLocal.set(e.rid, [...(porLocal.get(e.rid) || []), e]);
    for (const [rid, evs] of porLocal) {
      const body = JSON.stringify({ restaurantId: rid, guestId, eventos: evs.map(({ tipo, d, t }) => ({ tipo, d, t })) });
      if (beacon && typeof navigator !== "undefined" && navigator.sendBeacon && navigator.sendBeacon(URL_ACT, new Blob([body], { type: "application/json" }))) continue;
      fetch(URL_ACT, { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true }).catch(() => {});
    }
  } catch {}
}

/** Anota una acción del cliente en la tienda. `ya` = mandar ahora (antes de cambiar de página). */
export function registrarActividad(restaurantId: string | null | undefined, tipo: TipoActividad, d?: Record<string, unknown>, ya = false) {
  if (typeof window === "undefined" || !restaurantId) return;
  try {
    cola.push({ rid: restaurantId, tipo, d, t: Date.now() });
    if (!enganchado) {
      enganchado = true;
      window.addEventListener("pagehide", () => enviar(true));
      document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") enviar(true); });
    }
    if (ya || cola.length >= 25) enviar(ya);
    else if (!timer) timer = setTimeout(() => enviar(false), 4000);
  } catch {}
}
