// Teléfonos de la vitrina: capturas reales de la carta (c-*.jpg) o la tienda armada en HTML.
/* eslint-disable @next/next/no-img-element */

export function TelReal({ vistas, activa = 0, alt = "Carta digital real de un local con QuieroComer", lado }: { vistas: string[]; activa?: number; alt?: string; lado?: boolean }) {
  return (
    <div className={lado ? "ph lado" : "ph"}>
      <div className="di" />
      <div className="sc real">
        <div className="sb" aria-hidden="true"><span>9:41</span><span className="sb-r"><i /><i /><i /><b /></span></div>
        {vistas.map((v, i) => (
          <div key={v} className={`rv2${i === activa ? " on" : ""}`}>
            <img src={`/lp/${v}.jpg`} alt={i === 0 ? alt : ""} loading="lazy" decoding="async" width={540} height={1169} />
          </div>
        ))}
      </div>
    </div>
  );
}

const TV: [string, string, string][] = [["Margherita Búfala", "$15.400", "al-bufala"], ["Diavola", "$16.300", "al-diavola"], ["Gnocchi Sorrentina", "$17.800", "al-gnocchi"], ["Cannoli di Pistacho", "$9.900", "al-cannoli"]];

export function TelTienda() {
  return (
    <div className="ph">
      <div className="di" />
      <div className="sc">
        <div className="sb">9:41</div>
        <div className="tv-hd"><b>Alleria</b><span>● Abierto</span></div>
        <div className="tv-mode"><span className="on">Delivery · 35 min</span><span>Retiro · 15 min</span></div>
        <div className="tv-g">
          {TV.map(([n, p, f]) => (
            <div className="tv-c" key={n}><img src={`/lp/${f}.jpg`} alt="" loading="lazy" /><b>{n}</b><em>{p}</em></div>
          ))}
        </div>
        <div className="tv-cart"><span>Ver pedido · 3</span><span>$41.600</span></div>
      </div>
    </div>
  );
}
