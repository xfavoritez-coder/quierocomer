// Motivos de merma (004 · Inventario v61). Mismos que el retiro en Stock.
// La clave se guarda en MovimientoInsumo.mermaMotivo; los nombres son los de pantalla.
export const MERMA_MOTIVOS: [string, string][] = [
  ["VENCIDO", "Vencido"],
  ["SE_ECHO_A_PERDER", "Se echó a perder"],
  ["DERRAME_ROTURA", "Se cayó o rompió"],
  ["QUEMADO_ERROR", "Mal preparado"],
  ["DEVOLUCION_CLIENTE", "Devolución de cliente"],
  ["SOBREPRODUCCION", "Sobró del día"],
  ["COLACION_PERSONAL", "Consumo del personal"],
  ["OTRO", "Otro"],
];
export const MERMA_KEYS = MERMA_MOTIVOS.map(([k]) => k);
export const mermaLabel = (k?: string | null) => MERMA_MOTIVOS.find(([x]) => x === k)?.[1] || "Sin motivo";
