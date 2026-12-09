// GET compartido para el POS.
//
// Al entrar al POS (o al volver de una mesa) varios componentes piden lo MISMO casi al mismo tiempo:
// el tablero, las mesas, los contadores del menú, la barra superior y la caja piden cada uno
// `pos-orders?scope=activos` y `/api/pos/cash`. En producción cada llamada es una función aparte que
// compite por las pocas conexiones a la base, así que la ráfaga hace cola y la mesa tarda en pintarse.
//
// Esto junta en UNA sola petición las llamadas GET idénticas que salen casi juntas: si ya hay una igual en
// curso que partió hace menos de VENTANA_MS, se reutiliza su respuesta (cada uno recibe su propio clone).
// No guarda nada después de que termina: la siguiente llamada siempre va al servidor, así que nunca se
// muestra un dato viejo después de una acción (cobrar, cambiar etapa, etc.).
const VENTANA_MS = 600
const enCurso = new Map<string, { at: number; p: Promise<Response> }>()

export function fetchCompartido(url: string): Promise<Response> {
  const ahora = Date.now()
  const ya = enCurso.get(url)
  if (ya && ahora - ya.at < VENTANA_MS) return ya.p.then((r) => r.clone())
  const p = fetch(url, { cache: 'no-store' })
  const item = { at: ahora, p }
  enCurso.set(url, item)
  const limpiar = () => { if (enCurso.get(url) === item) enCurso.delete(url) }
  p.then(limpiar, limpiar)
  return p.then((r) => r.clone())
}
