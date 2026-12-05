// Interfaces armadas en HTML a partir del panel real: tienda de escritorio, clientes que necesitan volver,
// tarjeta de sellos y reportes de todas las sucursales. Sin estado (se renderizan en el servidor).
/* eslint-disable @next/next/no-img-element */
import { Ajuste } from "./Interactivos";
import { TelTienda } from "./Telefono";
import { TarjetaSellos } from "./producto/Piezas";

const P: [string, string, string, string][] = [
  ["Margherita Búfala D.O.C", "Pomodoro San Marzano, mozzarella di búfala y albahaca.", "$15.400", "al-bufala"],
  ["Diavola", "Salchicha picante calabresa, olive taggiasche y Grana Padano.", "$16.300", "al-diavola"],
  ["Don Lucariello", "Champiñones, tomate deshidratado y coppa crocante.", "$21.290", "al-lucariello"],
  ["Sofía", "Pesto genovese, mortadella con pistacho y ricotta.", "$20.620", "al-sofia"],
  ["Gnocchi alla Sorrentina", "Ragú, Fior di Latte y mozzarella di búfala.", "$17.800", "al-gnocchi"],
  ["Cannoli di Pistacho", "Crema de pistacho, receta siciliana. 2 unidades.", "$9.900", "al-cannoli"],
];

export function TiendaVitrina() {
  return (
    <div className="comp2">
      <div className="lap">
        <div className="scr">
          <Ajuste ancho={1200}>
            <div className="st">
              <div className="st-top"><img className="lg" src="/lp/al-logo.png" alt="" /><b>Alleria</b><div className="md"><span className="on">Delivery · 35 min</span><span>Retiro · 15 min</span></div><span className="cart">Carrito · 3</span></div>
              <div className="st-ban"><img src="/lp/al-sofia.jpg" alt="" loading="lazy" /><div><small>Nueva</small><strong>Pizza Sofía, mortadella con pistacho</strong></div></div>
              <div className="st-body">
                <div>
                  <div className="st-cats"><span className="on">Destacados</span><span>Pizzas Tradizionali</span><span>Pizzas Speciali</span><span>Pastas</span><span>Postres</span><span>Cafetería</span></div>
                  <div className="st-g">{P.map((p) => <div className="st-c" key={p[0]}><img src={`/lp/${p[3]}.jpg`} alt="" loading="lazy" /><b>{p[0]}</b><span>{p[1]}</span><em>{p[2]}</em></div>)}</div>
                </div>
                <div className="st-side"><b>Tu pedido</b><div className="li"><span>2 × Diavola</span><span>$32.600</span></div><div className="li"><span>1 × Cannoli di Pistacho</span><span>$9.900</span></div><div className="li"><span>Envío</span><span>$1.990</span></div><div className="tot"><span>Total</span><span>$44.490</span></div><div className="pay">Ir a pagar</div></div>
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
/** `tarjeta`: la tarjeta de sellos encima de la ventana (el home no la muestra). */
export function VolverVitrina({ tarjeta = true }: { tarjeta?: boolean }) {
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
      {tarjeta && <div className="wal"><TarjetaSellos sellos={8} qr={false} /></div>}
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
// Recuperación de clientes (home): salud de la base y cuánta plata vuelve con los que se recuperan.
const BARRAS = [38, 46, 41, 55, 50, 62, 58, 71, 66, 79, 84, 96];
export function RecuperacionVitrina() {
  return (
    <div className="rc" role="img" aria-label="Recuperación de clientes: 1.146 activos, 138 en riesgo y 86 perdidos. Este mes volvieron 41 clientes y recuperaste $1.284.000.">
      <div className="rc-h"><b>Recuperación de clientes</b><span className="rc-on"><i />Automática</span></div>
      <div className="rc-hero">
        <div>
          <small>Recuperado este mes</small>
          <strong>$1.284.000</strong>
          <span className="rc-up">▲ 18% <em>vs. mes anterior</em></span>
        </div>
        <div className="rc-sp" aria-hidden="true">{BARRAS.map((h, i) => <i key={i} style={{ height: `${h}%` }} />)}</div>
      </div>
      <div className="rc-salud">
        <div className="rc-bar" aria-hidden="true"><i className="a" style={{ flex: 1146 }} /><i className="r" style={{ flex: 138 }} /><i className="p" style={{ flex: 86 }} /></div>
        <div className="rc-ley">
          <span><i className="a" /><b>1.146</b>Activos</span>
          <span><i className="r" /><b>138</b>En riesgo</span>
          <span><i className="p" /><b>86</b>Perdidos</span>
        </div>
      </div>
      <div className="rc-flujo">
        <div><em>138</em><span>En riesgo</span></div>
        <i aria-hidden="true" />
        <div><em>138</em><span>Cupón enviado</span></div>
        <i aria-hidden="true" />
        <div className="rc-vol"><em>41</em><span>Volvieron</span></div>
      </div>
      <div className="rc-ult">
        <span className="rc-av">CR</span>
        <span className="rc-n"><b>Camila Rojas volvió</b><small>Llevaba 45 días sin pedir · usó su cupón de 15%</small></span>
        <span className="rc-m">+$18.900</span>
      </div>
    </div>
  );
}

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
