// Teléfonos de la vitrina: capturas reales de la carta (c-*.jpg) o la tienda armada en HTML.
/* eslint-disable @next/next/no-img-element */

export function TelReal({ vistas, activa = 0, alt = "Carta digital real de un local con QuieroComer" }: { vistas: string[]; activa?: number; alt?: string }) {
  return (
    <div className="ph">
      <div className="di" />
      <div className="sc real">
        {vistas.map((v, i) => (
          <div key={v} className={`rv2${i === activa ? " on" : ""}`}>
            <img src={`/lp/${v}.jpg`} alt={i === 0 ? alt : ""} loading="lazy" decoding="async" width={540} height={1169} />
          </div>
        ))}
      </div>
    </div>
  );
}

const TV: [string, string, string][] = [["Burger Raíz", "$9.900", "burger"], ["Nachos veganos", "$7.900", "tacos"], ["Gyozas de verduras", "$6.900", "gyozas"], ["Papas rústicas", "$4.900", "papas"]];

export function TelTienda() {
  return (
    <div className="ph">
      <div className="di" />
      <div className="sc">
        <div className="sb">9:41</div>
        <div className="tv-hd"><b>Raíz Cocina Vegana</b><span>● Abierto</span></div>
        <div className="tv-mode"><span className="on">Delivery · 35 min</span><span>Retiro · 15 min</span></div>
        <div className="tv-g">
          {TV.map(([n, p, f]) => (
            <div className="tv-c" key={n}><img src={`/lp/${f}.jpg`} alt="" loading="lazy" /><b>{n}</b><em>{p}</em></div>
          ))}
        </div>
        <div className="tv-cart"><span>Ver pedido · 3</span><span>$24.700</span></div>
      </div>
    </div>
  );
}
