"use client";
// «Y mucho más»: tarjetas de módulos. Cada una abre un detalle en modal con su propia URL (#modulo-<id>).
/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

type Modulo = {
  id: string; t: string; d: string; ic: React.ReactNode; foto: string;
  titulo: string; bajada: string; items: string[]; precio: string; pagina?: string;
};

const sv = (c: React.ReactNode) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{c}</svg>;

export const MODULOS_MAS: Modulo[] = [
  {
    id: "inventario", t: "Inventario y bodega", d: "Stock por insumo, recetas con su costo y margen, compras, proveedores y mermas.",
    ic: sv(<><path d="M21 8l-9-5-9 5v8l9 5 9-5z" /><path d="M3 8l9 5 9-5M12 13v8" /></>), foto: "chef",
    titulo: "Sabes qué te queda y cuánto te cuesta cada plato.",
    bajada: "Cada plato con su receta. Cada venta descuenta sus insumos de la bodega, si lo activas.",
    items: ["Recetas con costo, margen e IVA", "Descuento automático por venta", "Stock mínimo y lista de compras por proveedor", "Conteo ciego y mermas"],
    precio: "$9.900 al mes + IVA · incluido desde el plan Avanzado", pagina: "/inventario",
  },
  {
    id: "finanzas", t: "Finanzas y conciliación bancaria", d: "Flujo de caja, gastos por categoría y el cruce de tus ventas con lo que llega al banco.",
    ic: sv(<><path d="M3 10h18M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 21h18M12 3l9 5H3z" /></>), foto: "caja",
    titulo: "La caja y el banco, cuadrados.",
    bajada: "Ingresos y gastos por categoría y por mes, y la cartola del banco conciliada con tus ventas.",
    items: ["Flujo de caja mes a mes", "Gastos por categoría con reglas automáticas", "Conciliación de cartola en Excel o PDF (BCI)", "Resultado real de tu local"],
    precio: "$14.900 al mes + IVA · incluido en el plan Profesional", pagina: "/finanzas",
  },
  {
    id: "app-propia", t: "App propia", d: "Tu app con tu marca en App Store y Google Play, con notificaciones para tus clientes.",
    ic: sv(<><rect x="7" y="2.5" width="10" height="19" rx="2.5" /><path d="M11 18.5h2" /></>), foto: "comen",
    titulo: "Tu marca en el celular de tus clientes.",
    bajada: "Una app con tu nombre para que te pidan directo, con avisos y productos exclusivos.",
    items: ["Publicada en App Store y Google Play", "Notificaciones push", "Productos solo para la app", "Descargas y pedidos por la app"],
    precio: "$14.900 al mes + IVA · implementación única $49.900", pagina: "/app-propia",
  },
  {
    id: "whatsapp", t: "Pedidos por WhatsApp", d: "Tu carta lista para que te pidan por chat, sin anotar a mano.",
    ic: sv(<><path d="M20.5 11.6a8.5 8.5 0 0 1-12.6 7.4L3.5 20.5l1.5-4.3A8.5 8.5 0 1 1 20.5 11.6z" /><path d="M9 9.5c.3 1.9 2.6 4.2 4.5 4.5l1-1.2 1.8.8c-.3 1.2-1.3 1.9-2.4 1.7-3-.5-5.6-3.1-6.1-6.1-.2-1.1.5-2.1 1.7-2.4l.8 1.8z" /></>), foto: "pizza",
    titulo: "Que te pidan por WhatsApp, sin anotar a mano.",
    bajada: "Tus clientes eligen desde tu carta y el pedido te llega ordenado por chat.",
    items: ["Tu carta con fotos y precios", "El pedido llega armado, sin errores de anotación", "Funciona con el número de tu local"],
    precio: "$9.900 al mes + IVA",
  },
  {
    id: "apps-delivery", t: "Apps de delivery", d: "Los pedidos de Uber Eats, PedidosYa y Rappi entran directo a tu punto de venta.",
    ic: sv(<><circle cx="6" cy="17" r="3" /><circle cx="18" cy="17" r="3" /><path d="M9 17h6l-2.5-7H8M15 6h3l3 11" /></>), foto: "cocinero",
    titulo: "Todas las apps, en una sola pantalla.",
    bajada: "Los pedidos de las apps de delivery llegan a tu punto de venta y a tu cocina, sin tablets extra.",
    items: ["Pedidos directo al punto de venta", "Comanda a cocina como cualquier pedido", "Agotas un plato y se quita en todos los canales", "Lo dejamos conectado por ti"],
    precio: "$9.900 al mes + IVA · incluido en el plan Profesional", pagina: "/punto-de-venta",
  },
  {
    id: "boletas", t: "Boletas electrónicas", d: "Boletas y facturas válidas ante el SII desde la misma venta.",
    ic: sv(<><path d="M6 2.5h12v19l-3-2-3 2-3-2-3 2z" /><path d="M9 8h6M9 11.5h6M9 15h4" /></>), foto: "mesa",
    titulo: "La boleta sale con la venta.",
    bajada: "Emite boletas y facturas electrónicas válidas ante el SII desde tu punto de venta.",
    items: ["Boleta al cobrar, sin otro sistema", "Facturas para empresas", "Lo dejamos configurado por ti"],
    precio: "$8.900 al mes + IVA · incluido desde el plan Avanzado", pagina: "/punto-de-venta",
  },
];

const PREF = "#modulo-";

export default function Modulos() {
  const [abierto, setAbierto] = useState<Modulo | null>(null);

  useEffect(() => {
    const sync = () => setAbierto(MODULOS_MAS.find((m) => PREF + m.id === location.hash) || null);
    sync();
    addEventListener("hashchange", sync);
    return () => removeEventListener("hashchange", sync);
  }, []);

  const cerrar = useCallback(() => {
    setAbierto(null);
    if (location.hash.startsWith(PREF)) history.replaceState(null, "", location.pathname + location.search);
  }, []);

  useEffect(() => {
    if (!abierto) return;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") cerrar(); };
    addEventListener("keydown", k);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { removeEventListener("keydown", k); document.body.style.overflow = prev; };
  }, [abierto, cerrar]);

  return (
    <>
      <div className="mods">
        {MODULOS_MAS.map((m) => (
          <a key={m.id} className="mod" href={PREF + m.id}>
            <span className="mod-ic">{m.ic}</span>
            <b>{m.t}</b>
            <span>{m.d}</span>
            <em>Ver detalle <i aria-hidden="true">+</i></em>
          </a>
        ))}
      </div>

      {abierto && (
        <div className="mdl" role="dialog" aria-modal="true" aria-labelledby="mm-t">
          <div className="bk" onClick={cerrar} />
          <div className="mm">
            <button type="button" className="mm-x" onClick={cerrar} aria-label="Cerrar">×</button>
            <div className="mm-f">
              <img src={`/lp/${abierto.foto}.jpg`} alt="" />
              <span className="mm-ic">{abierto.ic}</span>
            </div>
            <div className="mm-c">
              <div className="k">{abierto.t}</div>
              <h2 id="mm-t">{abierto.titulo}</h2>
              <p>{abierto.bajada}</p>
              <ul>{abierto.items.map((t) => <li key={t}>{t}</li>)}</ul>
              <div className="mm-p">{abierto.precio}</div>
              <div className="mm-a">
                <a className="btn" href="#prueba-gratis" data-trial>Prueba 7 días gratis</a>
                {abierto.pagina && <Link className="lnk" href={abierto.pagina} onClick={() => setAbierto(null)}>Ver más</Link>}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
