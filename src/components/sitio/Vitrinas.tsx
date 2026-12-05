// Interfaces armadas en HTML a partir del panel real: tienda de escritorio, clientes que necesitan volver,
// tarjeta de sellos y reportes de todas las sucursales. Sin estado (se renderizan en el servidor).
/* eslint-disable @next/next/no-img-element */
import { Ajuste } from "./Interactivos";
import { TelTienda } from "./Telefono";

const P: [string, string, string, string][] = [
  ["Burger Raíz", "Hamburguesa de lentejas, cebolla caramelizada y alioli.", "$9.900", "burger"],
  ["Bowl Teriyaki", "Arroz, tofu glaseado y palta.", "$9.490", "bowl"],
  ["Nachos veganos", "Totopos, guacamole y pico de gallo.", "$7.900", "tacos"],
  ["Poke vegano", "Arroz de sushi, mango y sésamo.", "$9.990", "poke"],
  ["Gyozas de verduras", "Seis unidades con salsa ponzu.", "$6.900", "gyozas"],
  ["Bowl Mexicano", "Porotos negros, choclo y quinoa.", "$8.990", "bowl2"],
];

export function TiendaVitrina() {
  return (
    <div className="comp2">
      <div className="lap">
        <div className="scr">
          <Ajuste ancho={1200}>
            <div className="st">
              <div className="st-top"><div className="lg">R</div><b>Raíz Cocina Vegana</b><div className="md"><span className="on">Delivery · 35 min</span><span>Retiro · 15 min</span></div><span className="cart">Carrito · 3</span></div>
              <div className="st-ban"><img src="/lp/bowl.jpg" alt="" loading="lazy" /><div><small>Esta semana</small><strong>Bowl Teriyaki con 20% menos</strong></div></div>
              <div className="st-body">
                <div>
                  <div className="st-cats"><span className="on">Destacados</span><span>Bowls</span><span>Burgers</span><span>Para compartir</span><span>Postres</span><span>Bebidas</span></div>
                  <div className="st-g">{P.map((p) => <div className="st-c" key={p[0]}><img src={`/lp/${p[3]}.jpg`} alt="" loading="lazy" /><b>{p[0]}</b><span>{p[1]}</span><em>{p[2]}</em></div>)}</div>
                </div>
                <div className="st-side"><b>Tu pedido</b><div className="li"><span>2 × Burger Raíz</span><span>$19.800</span></div><div className="li"><span>1 × Papas rústicas</span><span>$4.900</span></div><div className="li"><span>Envío</span><span>$1.990</span></div><div className="tot"><span>Total</span><span>$26.690</span></div><div className="pay">Ir a pagar</div></div>
              </div>
            </div>
          </Ajuste>
        </div>
        <div className="base" />
      </div>
      <TelTienda />
    </div>
  );
}

const CLIENTES: [ini: string, nombre: string, patron: string, dias: number, color: string][] = [
  ["CR", "Camila Rojas", "Pedía cada 9 días", 45, "#F7E1C2"],
  ["DM", "Diego Muñoz", "Pedía cada 14 días", 38, "#DDE8F7"],
  ["VS", "Valentina Soto", "Pedía cada 7 días", 31, "#E3F1E6"],
  ["MP", "Matías Pérez", "Una sola compra", 52, "#EFE3F6"],
];

/** «Clientes que necesitan volver»: segmentos, clientes en riesgo y la campaña. */
export function VolverVitrina() {
  return (
    <div className="vv">
      <div className="win">
        <div className="win-bar"><i /><i /><i /><span>Clientes</span></div>
        <div className="vv-in">
          <div className="vv-seg" role="list">
            <span role="listitem">Todos <b>1.284</b></span>
            <span role="listitem">Frecuentes <b>212</b></span>
            <span role="listitem">Una sola compra <b>486</b></span>
            <span role="listitem" className="on">Necesitan volver <b>138</b></span>
          </div>
          <div className="vv-l">
            {CLIENTES.map(([ini, n, p, d, c]) => (
              <div className="vv-r" key={n}>
                <span className="vv-av" style={{ background: c }}>{ini}</span>
                <span className="vv-n"><b>{n}</b><small>{p}</small></span>
                <span className="vv-d"><b>{d} días</b><small>sin pedir</small></span>
              </div>
            ))}
          </div>
          <div className="vv-act"><span>Recuperación automática · encuesta y cupón de 15%</span><span className="btn sm">Activada</span></div>
        </div>
      </div>
      <div className="wal" aria-label="Tarjeta de sellos en Wallet">
        <div className="wal-h"><span className="wal-lg">R</span><b>Raíz Cocina Vegana</b></div>
        <div className="wal-s">{Array.from({ length: 10 }, (_, k) => <i key={k} className={k < 8 ? "on" : ""} />)}</div>
        <div className="wal-f"><span><small>Sellos</small><b>8 de 10</b></span><span><small>Premio</small><b>Postre de regalo</b></span></div>
      </div>
    </div>
  );
}

const SUC: [nombre: string, venta: number, var_: number][] = [
  ["Providencia", 18420000, 12],
  ["Ñuñoa", 14960000, 8],
  ["Las Condes", 12310000, -3],
  ["La Florida", 9870000, 15],
];

/** Reportes de todas las sucursales (como en Reportes › Todas las sucursales del panel). */
export function SucursalesVitrina() {
  const max = Math.max(...SUC.map((s) => s[1]));
  const total = SUC.reduce((a, s) => a + s[1], 0);
  const m = (n: number) => "$" + (n / 1e6).toLocaleString("es-CL", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + " M";
  return (
    <div className="win sv">
      <div className="win-bar"><i /><i /><i /><span>Reportes · Todas las sucursales</span></div>
      <div className="sv-in">
        <div className="sv-top">
          <div><small>Ventas del mes</small><b>{m(total)}</b><span className="up">↑ 9% vs mes anterior</span></div>
          <div><small>Pedidos</small><b>4.812</b></div>
          <div><small>Ticket promedio</small><b>$11.700</b></div>
        </div>
        <div className="sv-bars" role="table" aria-label="Ventas por sucursal">
          {SUC.map(([n, v, x]) => (
            <div className="sv-r" role="row" key={n}>
              <span role="cell" className="sv-n">{n}</span>
              <span role="cell" className="sv-b"><i style={{ width: `${(v / max) * 100}%` }} /></span>
              <span role="cell" className="sv-v">{m(v)}</span>
              <span role="cell" className={`sv-x ${x < 0 ? "dn" : "up"}`}>{x < 0 ? "↓" : "↑"} {Math.abs(x)}%</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
