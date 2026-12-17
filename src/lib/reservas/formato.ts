// Reservas › formatos compartidos por el servidor (correos) y el navegador (página del comensal). Sin base de datos.

const MIN = (h: string) => { const [a, b] = h.split(":").map(Number); return a * 60 + b; };

/** «Jueves 17 de diciembre» (corta: «jue 17 dic»). */
export const fechaBonita = (fecha: string, corta = false) => {
  const d = new Date(`${fecha}T12:00:00Z`);
  const s = corta
    ? d.toLocaleDateString("es-CL", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).replace(/\./g, "")
    : d.toLocaleDateString("es-CL", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  return s.charAt(0).toUpperCase() + s.slice(1);
};

/** Link para agregar la reserva a Google Calendar. */
export function linkCalendario(r: { fecha: string; hora: string; duracionMin: number; personas: number }, l: { nombre: string; direccion: string | null }): string {
  const f = r.fecha.replace(/-/g, "");
  const ini = MIN(r.hora), fin = ini + r.duracionMin;
  const hh = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}${String(m % 60).padStart(2, "0")}00`;
  const finFecha = fin >= 24 * 60 ? (() => { const d = new Date(`${r.fecha}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10).replace(/-/g, ""); })() : f;
  const q = new URLSearchParams({ action: "TEMPLATE", text: `Reserva en ${l.nombre}`, dates: `${f}T${hh(ini)}/${finFecha}T${hh(fin)}`, ctz: "America/Santiago", details: `Mesa para ${r.personas} ${r.personas === 1 ? "persona" : "personas"}`, ...(l.direccion ? { location: l.direccion } : {}) });
  return `https://calendar.google.com/calendar/render?${q}`;
}
