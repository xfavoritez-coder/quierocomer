// Escenas (interfaces armadas) de cada página de producto. Todo inventado con datos de ejemplo de un local ficticio
// («Raíz Cocina Vegana»); las pantallas reales están en /public/lp.
/* eslint-disable @next/next/no-img-element */
import { TelReal, TelTienda } from "../Telefono";
import { Ajuste } from "../Interactivos";
import { TiendaVitrina, VolverVitrina, SucursalesVitrina } from "../Vitrinas";
import { Aviso, Captura, Dato, Pill, Tel, Ventana } from "./Piezas";

/* ---------------- carta digital ---------------- */
export function EscenaCarta() {
  return (
    <div className="esc">
      <TelReal vistas={["c-en"]} alt="Carta digital en inglés" />
      <TelReal vistas={["c-base"]} alt="Carta digital con fotos" />
      <TelReal vistas={["c-garzon"]} alt="Llamado al garzón desde la carta" />
      <div className="flot" style={{ right: "4%", top: 170 }}><Aviso app="Punto de venta" t="Mesa 7 llamó al garzón" d="Desde la carta digital" ic="🔔" fondo="#B42318" /></div>
    </div>
  );
}
export function EstadisticasCarta() {
  const h = [12, 18, 26, 22, 30, 52, 74, 88, 64, 40];
  return (
    <Ventana titulo="Carta digital · Estadísticas">
      <div className="kpis"><div className="kpi"><small>Escaneos</small><b>3.412</b><em>↑ 14%</em></div><div className="kpi"><small>Abrieron un plato</small><b>71%</b></div><div className="kpi"><small>Llamadas al garzón</small><b>286</b></div></div>
      <div className="mk-h"><b>Escaneos por hora</b><small>Últimos 30 días</small></div>
      <div className="barras">{h.map((v, i) => <i key={i} style={{ height: `${v}%` }} className={i === 7 ? "" : "b"} />)}</div>
      <div className="ejes">{["12", "13", "14", "15", "16", "19", "20", "21", "22", "23"].map((x) => <span key={x}>{x}</span>)}</div>
      <div className="mk-h" style={{ marginTop: 16 }}><b>Platos más abiertos</b></div>
      <Dato k="Bowl Teriyaki" v="1.204" /><Dato k="Burger Raíz" v="986" /><Dato k="Gyozas de verduras" v="742" />
    </Ventana>
  );
}

/* ---------------- tienda online ---------------- */
export function EscenaTienda() {
  return <div className="esc plano"><div className="esc-tienda" style={{ width: "100%", maxWidth: 980 }}><TiendaVitrina /></div></div>;
}
export function TelCheckout() {
  return (
    <Tel>
      <div className="ckh"><b>Tu pedido</b></div>
      <div className="ckl"><div><span>2 × Burger Raíz</span><b>$19.800</b></div><div><span>1 × Papas rústicas</span><b>$4.900</b></div><div><span>Envío · Providencia</span><b>$1.990</b></div><div><span><b>Total</b></span><b>$26.690</b></div></div>
      <div className="ckpay"><span className="on">Webpay <small>Débito o crédito</small></span><span>Mercado Pago</span><span>Efectivo al recibir</span></div>
      <div className="ckb">Pagar $26.690</div>
    </Tel>
  );
}
export function TelSeguimiento() {
  return (
    <Tel>
      <div className="seg-map"><span className="seg-pin a" /><span className="seg-pin b" /><svg viewBox="0 0 200 140" preserveAspectRatio="none"><path d="M30 110 C 70 90, 90 60, 120 58 S 170 30, 178 24" /></svg></div>
      <div className="seg-in">
        <Pill tono="ok">En camino</Pill>
        <b className="seg-t">Llega en 12 min</b>
        <span className="seg-s">Tu pedido #1042 va con Pablo</span>
        <div className="seg-pasos"><i className="on" /><i className="on" /><i className="on" /><i /></div>
        <div className="seg-l"><span>Confirmado</span><span>En cocina</span><span>En camino</span><span>Entregado</span></div>
      </div>
    </Tel>
  );
}
export function PedidosEntrantes() {
  return (
    <Ventana titulo="Punto de venta · Pedidos">
      <div className="mk-h"><b>Pedidos de hoy</b><small>Tienda online</small></div>
      <Dato k={<><b>#1042</b> · Delivery · Camila R.</>} v="$26.690" n={<Pill>Nuevo</Pill>} />
      <Dato k={<><b>#1041</b> · Retiro · Diego M.</>} v="$14.900" n={<Pill tono="ok">Listo</Pill>} />
      <Dato k={<><b>#1040</b> · Delivery · Valentina S.</>} v="$32.400" n={<Pill tono="gr">En camino</Pill>} />
      <Dato k={<><b>#1039</b> · Delivery · Matías P.</>} v="$18.900" n={<Pill tono="gr">Entregado</Pill>} />
    </Ventana>
  );
}

/* ---------------- punto de venta ---------------- */
export function EscenaPos({ children }: { children: React.ReactNode }) {
  return <div className="esc plano" style={{ display: "block", padding: "56px 6% 64px" }}>{children}</div>;
}

/* ---------------- fidelización ---------------- */
export function Pase({ sellos = 8, className = "" }: { sellos?: number; className?: string }) {
  return (
    <div className={`pase ${className}`}>
      <div className="pase-h"><span className="pase-lg">R</span><b>Raíz Cocina Vegana</b><small>SELLOS<br /><b>{sellos}/10</b></small></div>
      <div className="pase-s">{Array.from({ length: 10 }, (_, k) => <i key={k} className={k < sellos ? "on" : ""} />)}</div>
      <div className="pase-f"><span><small>MIEMBRO</small><b>Camila Rojas</b></span><span><small>PREMIO</small><b>Postre de regalo</b></span></div>
      <div className="pase-qr" aria-hidden="true">{Array.from({ length: 49 }, (_, k) => <i key={k} className={(k * 7 + (k % 5)) % 3 ? "" : "on"} />)}</div>
    </div>
  );
}
export function TelWallet() {
  return (
    <Tel className="tel-wallet">
      <div className="wl-h"><b>Wallet</b></div>
      <div className="wl-stack"><div className="wl-c c1" /><div className="wl-c c2" /><Pase /></div>
    </Tel>
  );
}
export function TelBloqueo({ avisos }: { avisos: React.ReactNode }) {
  return (
    <div className="ph tel-lock">
      <div className="di" />
      <div className="sc">
        <div className="lk-t"><small>sábado 5 de diciembre</small><b>13:02</b></div>
        <div className="lk-av">{avisos}</div>
      </div>
    </div>
  );
}
export function EscenaFidelizacion() {
  return (
    <div className="esc">
      <TelBloqueo avisos={<><Aviso app="Raíz Cocina Vegana" t="¡Te falta 1 sello!" d="Tu próximo postre va por la casa." ic="R" fondo="#2F5D3A" /><Aviso app="Raíz Cocina Vegana" t="Estás cerca de Raíz 👋" d="Pasa por tu sello de hoy." ic="R" fondo="#2F5D3A" cuando="hace 2 h" /></>} />
      <TelWallet />
      <div className="flot" style={{ right: "5%", bottom: 90 }}><MiembrosMini /></div>
    </div>
  );
}
export function MiembrosMini() {
  return (
    <Ventana titulo="Loyalty · Miembros" className="mini">
      <div className="kpis" style={{ gridTemplateColumns: "1fr 1fr" }}><div className="kpi"><small>Miembros</small><b>1.248</b><em>+86 este mes</em></div><div className="kpi"><small>Premios canjeados</small><b>214</b></div></div>
      <Dato k="Camila Rojas" v="8/10" n="hace 2 días" /><Dato k="Diego Muñoz" v="3/10" n="ayer" /><Dato k="Valentina Soto" v="10/10" n={<Pill tono="ok">Premio</Pill>} />
    </Ventana>
  );
}
export function Escanear() {
  return (
    <Tel>
      <div className="esc-cam"><div className="esc-mira"><Pase sellos={8} className="chico" /></div></div>
      <div className="esc-ok"><span className="ok-c">✓</span><b>Sello sumado</b><span>Camila Rojas · 9 de 10</span></div>
    </Tel>
  );
}

/* ---------------- marketing ---------------- */
export function EscenaMarketing() {
  return <div className="esc plano"><div style={{ width: "100%", maxWidth: 760 }}><VolverVitrina /></div></div>;
}
export function CorreoRegreso() {
  return (
    <div className="mail mk">
      <div className="mail-h"><span className="mail-av">R</span><span><b>Raíz Cocina Vegana</b><small>para Camila</small></span></div>
      <div className="mail-b">
        <img src="/lp/bowl.jpg" alt="" loading="lazy" />
        <b className="mail-t">Te extrañamos, Camila</b>
        <span>Hace tiempo que no pides tu Bowl Teriyaki. Tienes 15% de descuento en tu próximo pedido.</span>
        <div className="mail-cup"><small>Tu código</small><b>VUELVE15</b></div>
        <div className="mail-btn">Pedir ahora</div>
      </div>
    </div>
  );
}
export function Automatizacion() {
  const P: [string, string, string][] = [["⏱", "Cuando un cliente frecuente", "deja de pedir a su ritmo"], ["?", "Le preguntamos por correo", "«¿Por qué no volviste?»"], ["✉", "Tres días después", "le llega un cupón de regreso"]];
  return (
    <Ventana titulo="Recuperación de clientes">
      <div className="auto">{P.map(([ic, a, b], i) => <div className="auto-p" key={i}><span className="auto-ic">{ic}</span><span><small>{a}</small><b>{b}</b></span></div>)}</div>
      <div className="kpis" style={{ marginTop: 16, marginBottom: 0 }}><div className="kpi"><small>Cupones enviados</small><b>412</b></div><div className="kpi"><small>Volvieron</small><b>97</b></div><div className="kpi"><small>Vendido con cupón</small><b>$2,1 M</b></div></div>
    </Ventana>
  );
}
export function AvisoSellos() {
  const S: [string, number][] = [["Todos los miembros", 1248], ["Frecuentes", 212], ["Inactivos (30 días)", 138], ["De cumpleaños esta semana", 17]];
  return (
    <Ventana titulo="Loyalty · Notificaciones">
      <div className="mk-h"><b>¿A quién le avisamos?</b></div>
      {S.map(([t, n], i) => <Dato key={t} k={<><span className={`rd${i === 2 ? " on" : ""}`} />{t}</>} v={n.toLocaleString("es-CL")} />)}
      <div className="mail-cup" style={{ marginTop: 12 }}><small>Mensaje</small><b style={{ fontSize: 14, letterSpacing: 0 }}>Te extrañamos 🌱 Esta semana tu sello vale doble.</b></div>
      <div className="mk-pie"><span>Llega a la tarjeta en su Wallet</span><span className="btn sm">Enviar a 138</span></div>
    </Ventana>
  );
}

/* ---------------- gestión ---------------- */
export function EscenaGestion() {
  return (
    <div className="esc plano" style={{ display: "block", padding: "56px 6% 64px" }}>
      <div className="lap" style={{ maxWidth: 980 }}><div className="scr"><div><img src="/lp/app-inicio.jpg" alt="Inicio del panel de QuieroComer" width={1440} height={900} /></div></div><div className="base" /></div>
      <div className="flot" style={{ left: "3%", bottom: 40, width: 420 }}><SucursalesVitrina /></div>
    </div>
  );
}
export function Equipo() {
  const U: [string, string, string, string][] = [["JR", "Javiera Rojas", "Dueña", "Todas las sucursales"], ["PM", "Pablo Muñoz", "Administrador", "Providencia"], ["CS", "Carla Soto", "Cajera", "Providencia"], ["TV", "Tomás Vera", "Garzón", "Ñuñoa"]];
  return (
    <Ventana titulo="Usuarios y permisos">
      {U.map(([i, n, r, s]) => <div className="us" key={n}><span className="vv-av" style={{ background: "#F2EDE4" }}>{i}</span><span className="vv-n"><b>{n}</b><small>{s}</small></span><Pill tono={r === "Dueña" ? "am" : "gr"}>{r}</Pill></div>)}
    </Ventana>
  );
}
export function Turno() {
  return (
    <Ventana titulo="Caja y turnos · Cierre">
      <div className="mk-h"><b>Turno tarde · Caja 1</b><Pill tono="ok">Cuadrada</Pill></div>
      <Dato k="Efectivo" v="$184.300" /><Dato k="Tarjeta" v="$612.900" /><Dato k="Transferencia" v="$48.000" /><Dato k="Propinas" v="$71.200" />
      <Dato k={<b style={{ color: "var(--ink)" }}>Total del turno</b>} v="$916.400" />
    </Ventana>
  );
}

/* ---------------- inventario ---------------- */
export function Stock() {
  const S: [string, string, string, "ok" | "am" | "mal"][] = [["Pan brioche", "46 un", "Mín. 30", "ok"], ["Hamburguesa de lenteja", "12 un", "Mín. 20", "mal"], ["Palta", "3,2 kg", "Mín. 4 kg", "am"], ["Tofu", "8,5 kg", "Mín. 3 kg", "ok"], ["Papas", "12,1 kg", "Mín. 10 kg", "am"]];
  return (
    <Ventana titulo="Bodega · Insumos">
      <div className="mk-h"><b>Stock de hoy</b><small>Se descuenta con cada venta</small></div>
      {S.map(([k, v, n, t]) => <Dato key={k} k={k} v={v} n={<Pill tono={t}>{t === "ok" ? "OK" : t === "am" ? "Bajo" : "Comprar"}</Pill>} />)}
      <div className="mk-pie"><span>3 insumos por comprar</span><span className="btn sm">Armar compra</span></div>
    </Ventana>
  );
}
export function Receta() {
  return (
    <Ventana titulo="Recetas · Burger Raíz">
      <div className="kpis"><div className="kpi"><small>Precio de venta</small><b>$9.900</b></div><div className="kpi"><small>Costo</small><b>$2.870</b></div><div className="kpi"><small>Margen</small><b>71%</b><em>Sano</em></div></div>
      <Dato k="Pan brioche" v="1 un" n="$420" /><Dato k="Hamburguesa de lenteja" v="1 un" n="$1.380" /><Dato k="Cebolla caramelizada" v="40 g" n="$190" /><Dato k="Alioli" v="30 g" n="$260" /><Dato k="Papas" v="200 g" n="$620" />
    </Ventana>
  );
}
export function Compra() {
  return (
    <Ventana titulo="Compras · Nueva">
      <div className="mk-h"><b>Distribuidora Andes</b><Pill>Por recibir</Pill></div>
      <Dato k="Hamburguesa de lenteja" v="40 un" n="$55.200" /><Dato k="Palta Hass" v="6 kg" n="$29.400" /><Dato k="Papas" v="20 kg" n="$24.000" />
      <Dato k={<b style={{ color: "var(--ink)" }}>Total</b>} v="$108.600" />
    </Ventana>
  );
}

/* ---------------- finanzas ---------------- */
export function Flujo() {
  const M: [string, number, number][] = [["Jul", 62, 48], ["Ago", 70, 52], ["Sep", 66, 50], ["Oct", 78, 55], ["Nov", 84, 58], ["Dic", 92, 61]];
  return (
    <Ventana titulo="Finanzas · Flujo de caja">
      <div className="kpis"><div className="kpi"><small>Ingresos del mes</small><b>$24,8 M</b></div><div className="kpi"><small>Gastos</small><b>$16,4 M</b></div><div className="kpi"><small>Resultado</small><b>$8,4 M</b><em>↑ 11%</em></div></div>
      <div className="flj">{M.map(([m, a, b]) => <div key={m}><span className="flj-b"><i style={{ height: `${a}%` }} /><i className="g" style={{ height: `${b}%` }} /></span><small>{m}</small></div>)}</div>
      <div className="flj-ley"><span><i />Ingresos</span><span><i className="g" />Gastos</span></div>
    </Ventana>
  );
}
export function Conciliacion() {
  return (
    <Ventana titulo="Finanzas · Conciliación bancaria">
      <div className="mk-h"><b>Cartola de noviembre</b><small>184 movimientos importados</small></div>
      <Dato k="Abono Transbank · 28 nov" v="$612.900" n={<Pill tono="ok">Conciliado</Pill>} />
      <Dato k="Transferencia · Distribuidora Andes" v="−$108.600" n={<Pill tono="ok">Conciliado</Pill>} />
      <Dato k="Pago arriendo · 30 nov" v="−$1.450.000" n={<Pill>Sugerido: Arriendo</Pill>} />
      <Dato k="Comisión mantención cuenta" v="−$8.900" n={<Pill tono="gr">Ignorado</Pill>} />
      <div className="mk-pie"><span>12 movimientos por revisar</span><span className="btn sm gh">Revisar</span></div>
    </Ventana>
  );
}
export function Gastos() {
  const G: [string, number][] = [["Insumos", 46], ["Sueldos", 32], ["Arriendo", 12], ["Servicios", 6], ["Otros", 4]];
  return (
    <Ventana titulo="Finanzas · Gastos por categoría">
      {G.map(([k, v]) => <div className="gs" key={k}><span>{k}</span><span className="sv-b"><i style={{ width: `${(v / 46) * 100}%` }} /></span><b>{v}%</b></div>)}
    </Ventana>
  );
}

/* ---------------- app propia ---------------- */
export function TelApp() {
  return (
    <Tel className="tel-app">
      <div className="ap-h"><span className="ap-lg">R</span><b>Raíz</b><span className="ap-pts">8 sellos</span></div>
      <div className="ap-ban"><img src="/lp/poke.jpg" alt="" loading="lazy" /><div><small>Solo en la app</small><b>Poke del mes 2x1</b></div></div>
      <div className="ap-cats"><span className="on">Para ti</span><span>Bowls</span><span>Burgers</span></div>
      <div className="tv-g">{[["Bowl Teriyaki", "$9.490", "bowl"], ["Burger Raíz", "$9.900", "burger"]].map(([n, p, f]) => <div className="tv-c" key={n}><img src={`/lp/${f}.jpg`} alt="" loading="lazy" /><b>{n}</b><em>{p}</em></div>)}</div>
      <div className="ap-tab"><span className="on">Inicio</span><span>Pedidos</span><span>Sellos</span><span>Perfil</span></div>
    </Tel>
  );
}
export function EscenaApp() {
  return (
    <div className="esc">
      <TelBloqueo avisos={<><Aviso app="Raíz" t="Poke del mes 2x1 🥢" d="Solo hoy y solo en la app." ic="R" fondo="#2F5D3A" /><Aviso app="Raíz" t="Tu pedido va en camino" d="Llega en 12 minutos." ic="R" fondo="#2F5D3A" cuando="ayer" /></>} />
      <TelApp />
      <div className="flot" style={{ right: "5%", bottom: 80 }}><AppStats /></div>
    </div>
  );
}
export function AppStats() {
  return (
    <Ventana titulo="App propia · Resumen" className="mini">
      <div className="kpis" style={{ gridTemplateColumns: "1fr 1fr" }}><div className="kpi"><small>Descargas</small><b>2.310</b><em>iOS 58% · Android 42%</em></div><div className="kpi"><small>Pedidos por la app</small><b>34%</b></div></div>
      <Dato k="Avisos enviados este mes" v="6" /><Dato k="Productos exclusivos" v="3" />
    </Ventana>
  );
}

export { TelReal, TelTienda, TiendaVitrina, VolverVitrina, SucursalesVitrina, Ajuste, Captura };
