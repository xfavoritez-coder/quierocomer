"use client";
// Reservas › piezas comunes del panel: local elegido, estados, fechas, estilos (.rs-*) y llamadas a la API.
import { useSessionContext } from "@/lib/admin/SessionContext";

export type Estado = "solicitada" | "reservada" | "confirmada" | "llego" | "sentado" | "termino" | "no_llego" | "cancelada" | "rechazada";

export type FilaReserva = {
  id: string; codigo: string; nombre: string; email: string; telefono: string; personas: number; fecha: string; hora: string; duracionMin: number;
  mesas: string[]; mesasNombre: string[]; estado: Estado; origen: string; comentario: string; notaInterna: string; respuesta: string | null;
  pidioConfirmacion: boolean; llegoAt: string | null; sentadoAt: string | null; terminoAt: string | null; canceladaPor: string | null;
  nota: number | null; opinion: string | null; createdAt: string; visitas: number; noShows: number;
};

export type MesaPlano = { id: string; nombre: string; sector: string | null; sectorId: string | null; x: number; y: number; forma: "round" | "square" | "rect"; w: number; h: number; rot: number };
export type Salon = { mesas: MesaPlano[]; sectores: { id: string; nombre: string }[]; ancho: number; alto: number };

export const ESTADO: Record<Estado, { t: string; tono: "ok" | "warn" | "dn" | "mute" | "suave" }> = {
  solicitada: { t: "Por aprobar", tono: "suave" }, reservada: { t: "Reservada", tono: "mute" }, confirmada: { t: "Confirmó", tono: "ok" },
  llego: { t: "Llegó", tono: "ok" }, sentado: { t: "Sentado", tono: "ok" }, termino: { t: "Terminó", tono: "mute" },
  no_llego: { t: "No llegó", tono: "dn" }, cancelada: { t: "Canceló", tono: "dn" }, rechazada: { t: "Rechazada", tono: "dn" },
};
export const ORIGEN: Record<string, string> = { web: "Página", panel: "Panel", telefono: "Teléfono", walkin: "Sin reserva", import: "Importada" };

export function useRid(): string | null {
  const s = useSessionContext();
  return s?.selectedRestaurantId || null;
}

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
export const DIAS_CORTOS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
export const dow = (f: string) => new Date(`${f}T12:00:00Z`).getUTCDay();
export const sumar = (f: string, n: number) => { const d = new Date(`${f}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const hoyChile = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago" }).format(new Date());
export const ahoraChile = () => new Intl.DateTimeFormat("en-GB", { timeZone: "America/Santiago", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date()).replace(/^24/, "00");
export const min = (h: string) => { const [a, b] = h.split(":").map(Number); return a * 60 + b; };
export const fCorta = (f: string) => { const d = new Date(`${f}T12:00:00Z`); return `${DIAS[d.getUTCDay()]} ${d.getUTCDate()} ${MESES[d.getUTCMonth()]}`; };
export const fTitulo = (f: string, hoy: string) => {
  const t = f === hoy ? "Hoy" : f === sumar(hoy, 1) ? "Mañana" : f === sumar(hoy, -1) ? "Ayer" : null;
  const c = fCorta(f);
  return t ? `${t} · ${c}` : c.charAt(0).toUpperCase() + c.slice(1);
};
export const personas = (n: number) => `${n} ${n === 1 ? "persona" : "personas"}`;
export const waLink = (tel: string) => { const d = tel.replace(/\D/g, ""); return d.length >= 8 ? `https://wa.me/${d.length === 9 ? "56" + d : d}` : null; };

export async function api<T = unknown>(url: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const r = await fetch(url, { ...init, ...(init?.json !== undefined ? { body: JSON.stringify(init.json), headers: { "Content-Type": "application/json" } } : {}), cache: "no-store" });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j as { error?: string }).error || "No se pudo completar. Intenta de nuevo.");
  return j as T;
}

/** Chip suave (ámbar suave: filtros, contadores, etiquetas). */
export const Chip = ({ children, tono = "suave" }: { children: React.ReactNode; tono?: "suave" | "gris" | "ok" | "dn" }) => <span className={`rs-chip rs-chip-${tono}`}>{children}</span>;

export function PillEstado({ e }: { e: Estado }) {
  const x = ESTADO[e];
  return <span className={`rs-chip ${x.tono === "suave" ? "rs-chip-suave" : x.tono === "ok" ? "rs-chip-ok" : x.tono === "dn" ? "rs-chip-dn" : "rs-chip-gris"}`}>{x.t}</span>;
}

export const RS_CSS = `
.rs-chip{display:inline-flex;align-items:center;gap:5px;font-size:12px;font-weight:600;padding:2px 9px;border-radius:999px;white-space:nowrap;border:1px solid transparent;line-height:1.5}
.rs-chip-suave{background:#FFF4D6;color:#A86E00;border-color:#F7DD9A}
.rs-chip-gris{background:#F5F5F4;color:#57534E;border-color:#E7E5E4}
.rs-chip-ok{background:#ECFDF3;color:#15803D;border-color:#BBF7D0}
.rs-chip-dn{background:#FEF2F2;color:#B91C1C;border-color:#FECACA}
.rs-tabs{display:flex;gap:6px;flex-wrap:wrap}
.rs-tab{border:1px solid var(--pline)!important;background:#fff!important;border-radius:999px;padding:6px 13px;font-weight:600;font-size:13px;color:var(--ink2)}
.rs-tab.on{background:#FFF4D6!important;color:#A86E00!important;border-color:#F7DD9A!important}
.rs-tab b{font-variant-numeric:tabular-nums;margin-left:4px}
.rs-in{width:100%;border:1px solid var(--pline);border-radius:10px;padding:9px 11px;font:inherit;font-size:14px;background:#fff;color:var(--ink);min-width:0}
.rs-in:focus{outline:2px solid #FEAC01;outline-offset:-1px;border-color:transparent}
.rs-g2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.rs-g3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
.rs-muted{color:var(--ink3);font-size:12.5px}
.rs-err{background:#FEF2F2;border:1px solid #FECACA;color:#B91C1C;border-radius:10px;padding:9px 12px;font-size:13px;margin:8px 0}
@media (max-width:640px){.rs-g3{grid-template-columns:repeat(2,minmax(0,1fr))}}
`;
