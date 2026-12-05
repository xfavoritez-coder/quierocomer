// Nombres de los productos de la carta de ejemplo que se crea al registrarse (pruebaLanding.crearCartaEjemplo).
// Se usan en el panel para saber si el local todavía tiene solo la carta de ejemplo (y ofrecerle importar la suya).
// Si cambias la carta de ejemplo, actualiza esta lista.
export const NOMBRES_CARTA_EJEMPLO = ["Papas rústicas", "Hamburguesa de la casa", "Pizza margarita", "Bowl teriyaki", "Limonada menta jengibre"];

export function esSoloCartaEjemplo(nombres: string[]): boolean {
  return nombres.length > 0 && nombres.every((n) => NOMBRES_CARTA_EJEMPLO.includes(n));
}
