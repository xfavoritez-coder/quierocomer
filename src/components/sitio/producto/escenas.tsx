// Escenas (interfaces armadas) de cada página de producto. Todo inventado con datos de ejemplo de un local ficticio
// («Alleria», cliente real de QuieroComer); las pantallas reales están en /public/lp.
/* eslint-disable @next/next/no-img-element */
import { TelReal, TelTienda } from "../Telefono";
import { Ajuste } from "../Interactivos";
import { TiendaVitrina, VolverVitrina, SucursalesVitrina } from "../Vitrinas";
import { Aviso, Captura, Dato, Pill, TarjetaSellos, Tel, Ventana } from "./Piezas";

/* ---------------- carta digital ---------------- */
export function EscenaCarta() {
  return (
    <div className="esc carr">
      <TelReal vistas={["c-en"]} alt="Carta digital en inglés" lado />
      <TelReal vistas={["c-base"]} alt="Carta digital con fotos" />
      <TelReal vistas={["c-garzon"]} alt="Llamado al garzón desde la carta" lado />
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
      <Dato k="Margherita Búfala D.O.C" v="1.204" /><Dato k="Diavola" v="986" /><Dato k="Don Lucariello" v="742" />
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
      <div className="ckl"><div><span>2 × Diavola</span><b>$32.600</b></div><div><span>1 × Cannoli di Pistacho</span><b>$9.900</b></div><div><span>Envío · Providencia</span><b>$1.990</b></div><div><span><b>Total</b></span><b>$44.490</b></div></div>
      <div className="ckpay"><span className="on">Webpay <small>Débito o crédito</small></span><span>Mercado Pago</span><span>Efectivo al recibir</span></div>
      <div className="ckb">Pagar $44.490</div>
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
  return <TarjetaSellos sellos={sellos} className={className} />;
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
      <TelBloqueo avisos={<><Aviso app="Alleria" t="¡Te falta 1 sello!" d="Tu próxima pizza va por la casa." ic="A" fondo="#E23B2E" /><Aviso app="Alleria" t="Estás cerca de Alleria 👋" d="Pasa por tu sello de hoy." ic="A" fondo="#E23B2E" cuando="hace 2 h" /></>} />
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
      <div className="mail-h"><span className="mail-av">A</span><span><b>Alleria</b><small>para Camila</small></span></div>
      <div className="mail-b">
        <img src="/lp/al-scarpariello.jpg" alt="" loading="lazy" />
        <b className="mail-t">Te extrañamos, Camila</b>
        <span>Hace tiempo que no pides tu Spaguetti Scarpariello. Tienes 15% de descuento en tu próximo pedido.</span>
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
      <div className="mail-cup" style={{ marginTop: 12 }}><small>Mensaje</small><b style={{ fontSize: 14, letterSpacing: 0 }}>Te extrañamos 🍕 Esta semana tu sello vale doble.</b></div>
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
  const S: [string, string, string, "ok" | "am" | "mal"][] = [["Harina tipo 00", "46 kg", "Mín. 30 kg", "ok"], ["Mozzarella Fior di Latte", "12 kg", "Mín. 20 kg", "mal"], ["Tomate San Marzano", "3,2 kg", "Mín. 4 kg", "am"], ["Grana Padano", "8,5 kg", "Mín. 3 kg", "ok"], ["Albahaca", "1,1 kg", "Mín. 1 kg", "am"]];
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
    <Ventana titulo="Recetas · Diavola">
      <div className="kpis"><div className="kpi"><small>Precio de venta</small><b>$16.300</b></div><div className="kpi"><small>Costo</small><b>$4.240</b></div><div className="kpi"><small>Margen</small><b>74%</b><em>Sano</em></div></div>
      <Dato k="Bollo de masa" v="1 un" n="$620" /><Dato k="Tomate San Marzano" v="90 g" n="$540" /><Dato k="Mozzarella Fior di Latte" v="120 g" n="$1.560" /><Dato k="Salame picante" v="50 g" n="$1.150" /><Dato k="Grana Padano" v="10 g" n="$370" />
    </Ventana>
  );
}
export function Compra() {
  return (
    <Ventana titulo="Compras · Nueva">
      <div className="mk-h"><b>Distribuidora Italia</b><Pill>Por recibir</Pill></div>
      <Dato k="Mozzarella Fior di Latte" v="10 kg" n="$129.000" /><Dato k="Tomate San Marzano" v="12 kg" n="$57.600" /><Dato k="Harina tipo 00" v="25 kg" n="$31.250" />
      <Dato k={<b style={{ color: "var(--ink)" }}>Total</b>} v="$217.850" />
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
      <Dato k="Transferencia · Distribuidora Italia" v="−$217.850" n={<Pill tono="ok">Conciliado</Pill>} />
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
      <div className="ap-h"><span className="ap-lg">A</span><b>Alleria</b><span className="ap-pts">8 sellos</span></div>
      <div className="ap-ban"><img src="/lp/al-sofia.jpg" alt="" loading="lazy" /><div><small>Solo en la app</small><b>Pizza Sofía 2x1</b></div></div>
      <div className="ap-cats"><span className="on">Para ti</span><span>Pizzas</span><span>Pastas</span></div>
      <div className="tv-g">{[["Margherita Búfala", "$15.400", "al-bufala"], ["Diavola", "$16.300", "al-diavola"]].map(([n, p, f]) => <div className="tv-c" key={n}><img src={`/lp/${f}.jpg`} alt="" loading="lazy" /><b>{n}</b><em>{p}</em></div>)}</div>
      <div className="ap-tab"><span className="on">Inicio</span><span>Pedidos</span><span>Sellos</span><span>Perfil</span></div>
    </Tel>
  );
}
export function EscenaApp() {
  return (
    <div className="esc">
      <TelBloqueo avisos={<><Aviso app="Alleria" t="Pizza Sofía 2x1 🍕" d="Solo hoy y solo en la app." ic="A" fondo="#E23B2E" /><Aviso app="Alleria" t="Tu pedido va en camino" d="Llega en 12 minutos." ic="A" fondo="#E23B2E" cuando="ayer" /></>} />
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

/* ---------------- reservas ---------------- */
/** La página de reservas del local: personas, día y hora (después vienen los datos). */
export function TelReservar() {
  return (
    <Tel>
      <div className="ckh"><b>Reservar en Alleria</b></div>
      <div className="rsv">
        <small>¿Cuántos son?</small>
        <div className="rsv-g">{["1", "2", "3", "4", "5", "6", "7", "8+"].map((n) => <span key={n} className={n === "4" ? "on" : ""}>{n}</span>)}</div>
        <small>Día</small>
        <div className="rsv-d"><span>Jue 17</span><span className="on">Vie 18</span><span>Sáb 19</span></div>
        <small>Hora</small>
        <div className="rsv-g h">{["20:00", "20:30", "21:00", "21:30", "22:00", "22:30"].map((h) => <span key={h} className={h === "20:30" ? "on" : ""}>{h}</span>)}</div>
      </div>
      <div className="ckb">Continuar</div>
    </Tel>
  );
}
/** Agenda del día del garzón. */
export function AgendaHoy() {
  return (
    <Ventana titulo="Reservas · Hoy">
      <div className="mk-h"><b>Viernes 18 de diciembre</b><small>Turno noche</small></div>
      <Dato k={<><b>20:00</b> · Martina F. · 4 pers.</>} v="Mesa 6" n={<Pill tono="ok">Sentado</Pill>} />
      <Dato k={<><b>20:30</b> · Diego S. · 2 pers.</>} v="Mesa 2" n={<Pill>Confirmó</Pill>} />
      <Dato k={<><b>21:00</b> · Camila R. · 7 pers.</>} v="Mesas 8 y 9" n={<Pill tono="gr">Por llegar</Pill>} />
      <Dato k={<><b>21:30</b> · Joaquín P. · 3 pers.</>} v="Mesa 4" n={<Pill tono="mal">Canceló</Pill>} />
      <div className="mk-pie"><span>Día, semana o mes</span><span className="btn sm gh">Ver calendario</span></div>
    </Ventana>
  );
}
/** Correo «¿vienes?» de los días antes. */
export function CorreoVienes() {
  return (
    <div className="mail mk">
      <div className="mail-h"><span className="mail-av">A</span><span><b>Alleria</b><small>para Camila</small></span></div>
      <div className="mail-b">
        <b className="mail-t" style={{ marginTop: 0 }}>¿Vienes el viernes?</b>
        <span>Tienes una reserva para 7 personas el viernes 18 de diciembre a las 21:00. Confírmanos para guardarte la mesa.</span>
        <div className="mail-btn">Sí, voy</div>
        <div className="mail-btn rsv-gh">No puedo ir</div>
      </div>
    </div>
  );
}
/** Encuesta después de la visita: 5 estrellas a Google, el resto a reseña interna. */
export function EncuestaVisita() {
  const P: [string, string, string][] = [["★", "Después de su visita", "le llega una encuesta corta"], ["G", "Si pone 5 estrellas", "lo llevamos a dejar su reseña en Google"], ["✉", "Si pone 4 o menos", "su opinión te llega a ti, en Reseñas"]];
  return (
    <Ventana titulo="Reservas · Encuesta">
      <div className="auto">{P.map(([ic, a, b], i) => <div className="auto-p" key={i}><span className="auto-ic">{ic}</span><span><small>{a}</small><b>{b}</b></span></div>)}</div>
    </Ventana>
  );
}
/** Mesas del salón del punto de venta, preferidas por tamaño del grupo. */
export function MesasPreferidas() {
  return (
    <Ventana titulo="Reservas · Mesas">
      <div className="mk-h"><b>Mesas preferidas</b><small>Del salón de tu punto de venta</small></div>
      <Dato k="Grupos de 2" v="Mesa 2, luego Mesa 3" n={<Pill>Preferida</Pill>} />
      <Dato k="Grupos de 3 a 4" v="Mesa 6, luego Mesa 4" n={<Pill>Preferida</Pill>} />
      <Dato k="Grupos de 6 a 8" v="Mesas 8 y 9 juntas" n={<Pill tono="gr">Combinación</Pill>} />
      <div className="mk-pie"><span>La mesa se asigna sola al reservar</span></div>
    </Ventana>
  );
}
/** Clientes de Reservas con sus visitas y no-shows. */
export function ClientesReservas() {
  return (
    <Ventana titulo="Reservas · Clientes">
      <Dato k="Martina Fuentes" v="7 visitas" n={<Pill tono="ok">Frecuente</Pill>} />
      <Dato k="Diego Soto" v="3 visitas" n={<Pill tono="mal">1 no-show</Pill>} />
      <Dato k="Camila Rojas" v="2 visitas" n={<Pill tono="gr">Desde resOS</Pill>} />
      <div className="mk-pie"><span>Trae tus clientes desde resOS</span><span className="btn sm gh">Importar</span></div>
    </Ventana>
  );
}
export function EscenaReservas() {
  return (
    <div className="esc plano" style={{ gap: 28 }}>
      <TelReservar />
      <div style={{ marginTop: 60 }}><AgendaHoy /></div>
      <div className="flot" style={{ right: "4%", top: 36 }}><Aviso app="Reservas" t="Reserva nueva" d="Joaquín · 3 personas · mañana 21:30" ic="R" /></div>
    </div>
  );
}

export { TelReal, TelTienda, TiendaVitrina, VolverVitrina, SucursalesVitrina, Ajuste, Captura };
