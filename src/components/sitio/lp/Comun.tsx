// Piezas compartidas de las landings del experimento (/lp/b y /lp/c).
import BarraPrueba from "./BarraPrueba";
export { BarraPrueba };

export const LOGOS = ["Hand Roll", "Horus Vegan", "Juana la Brava", "Alleria Pizza", "El Menú de la Esquina", "Guffsushi Nikkei", "La Oveja Negra", "Entre Pisco y Pebre", "Cuartel 50"];

/** Carrusel de logos de locales reales (el mismo de la portada). */
export function Logos({ texto = "Locales que ya venden con QuieroComer" }: { texto?: string }) {
  return (
    <section className="clients" aria-label="Locales que usan QuieroComer">
      <div className="w"><p>{texto}</p></div>
      <div className="mq">
        <div className="mq-t">
          {[...LOGOS, ...LOGOS, ...LOGOS, ...LOGOS].map((n, i) => (
            <div className="lgc" key={i} aria-hidden={i >= LOGOS.length || undefined}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/lp/lg${(i % LOGOS.length) + 1}.png`} alt={i < LOGOS.length ? n : ""} width={44} height={44} loading="lazy" />
              <span>{n}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export const Flecha = () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>;
export const Check = () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>;
export const Equis = () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17" /></svg>;
