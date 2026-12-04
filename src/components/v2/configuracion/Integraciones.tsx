"use client";
// Configuración › Integraciones v2 (004 · «Integraciones y Toteat (prototipo v50)»).
// Solo muestra el estado («Conectado / Sin conectar») que entrega /api/panel/integraciones
// (solo lectura, sin secretos). Solo Toteat abre su pantalla; las demás conexiones las deja
// listas el equipo de QuieroComer desde el superadmin, como hoy.

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { useSessionContext } from "@/lib/admin/SessionContext";
import { Toast, V2Styles } from "@/components/v2/ui";
import DelifastClave from "./DelifastClave";

type Estado = { integraciones: Record<string, boolean>; toteat: { conectado: boolean; envio: unknown; pendientes: unknown[] } };
type Card = [id: string, letra: string, color: string, nombre: string, texto: string];

// Colores del prototipo; los casi negros pasan a #57534E (regla: nada negro).
const GRUPOS: [string, Card[]][] = [
  ["Punto de venta externo", [["toteat", "T", "#E8542F", "Toteat", "Pedidos en ambos sentidos, ventas y carta"]]],
  ["Pagos online", [["webpay", "W", "#C2185B", "Webpay", "Pagos con tarjeta en la tienda"], ["flow", "F", "#2E7D32", "Flow", "Pagos en la tienda"], ["mercadopago", "M", "#0288D1", "Mercado Pago", "Pagos en la tienda"]]],
  ["Delivery", [["ubereats", "U", "#57534E", "Uber Eats", "Pedidos de Uber Eats en tu tablero"], ["uberDirect", "U", "#78716C", "Uber Direct", "Pide un repartidor de Uber desde el pedido"], ["pedidosya", "P", "#D81B60", "PedidosYa", "Envíos y pedidos"], ["delifast", "D", "#6D4C41", "Delifast", "Repartidores externos"]]],
  ["Boletas y facturas", [["sharkpos", "S", "#1565C0", "SharkPOS", "Boletas y facturas electrónicas"]]],
  ["Banco", [["fintoc", "F", "#5E35B1", "Fintoc", "Movimientos del banco para la conciliación"]]],
];

export const IG_CSS = `
.q .ig-eb{font:600 11px var(--mono);letter-spacing:.08em;text-transform:uppercase;color:var(--ink3);margin:18px 0 8px}
.q .ig-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.q .ig-card{display:flex;align-items:center;gap:12px;width:100%;text-align:left;background:#fff;border:1px solid var(--line);border-radius:14px;padding:12px 14px;color:var(--ink);text-decoration:none}
.q .ig-card:hover{border-color:#D6D3D1}
.q .ig-logo{width:36px;height:36px;border-radius:10px;color:#fff;font-weight:800;display:grid;place-items:center;flex:none;font-size:15px}
.q .ig-logo.lg{width:48px;height:48px;font-size:20px;border-radius:14px}
.q .ig-cb{flex:1;min-width:0}.q .ig-cb b{display:block;font-size:14px;font-weight:600}.q .ig-cb small{display:block;color:var(--ink3);font-size:12.5px}
.q .ig-chev{width:16px;height:16px;color:var(--ink3);flex:none}
.q .ig-pp{display:inline-flex;align-items:center;font:700 10px var(--mono);letter-spacing:.06em;text-transform:uppercase;padding:3px 8px;border-radius:99px;white-space:nowrap;flex:none}
.q .ig-pp.ok{background:#DCFCE7;color:#15803D}.q .ig-pp.off{background:#FAF9F7;color:var(--ink3);box-shadow:inset 0 0 0 1px var(--pline)}
.q .ig-pp.warn{background:var(--amber-tint2);color:#B45309;box-shadow:inset 0 0 0 1px #F2C27A}.q .ig-pp.err{background:#FEF2F2;color:#B91C1C;box-shadow:inset 0 0 0 1px #FECACA}
.q .ig-hint{font-size:12.5px;color:var(--ink3);margin:14px 2px 0;line-height:1.5}
.q .ig-lnk{color:var(--amber-press);text-decoration:underline;text-underline-offset:3px;font-weight:600}
@media(max-width:700px){.q .ig-grid{grid-template-columns:1fr}}
`;

export default function Integraciones() {
  const session = useSessionContext();
  const rid = session?.selectedRestaurantId || null;
  const [d, setD] = useState<Estado | null>(null);
  const [faltan, setFaltan] = useState(0);
  const [error, setError] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const avisar = (t: string) => { setToast(t); setTimeout(() => setToast(null), 2800); };

  useEffect(() => {
    if (!rid) return;
    setD(null); setError(false);
    fetch(`/api/panel/integraciones?restaurantId=${rid}`).then((r) => (r.ok ? r.json() : Promise.reject())).then((j: Estado) => {
      setD(j);
      if (j.toteat?.conectado && j.toteat.envio) fetch(`/api/panel/ecommerce/pos-orders/toteat-missing-codes?restaurantId=${rid}`).then((r) => (r.ok ? r.json() : null)).then((m) => setFaltan(m?.ok ? m.products.length : 0)).catch(() => {});
    }).catch(() => setError(true));
  }, [rid]);

  const pill = (id: string) => {
    if (!d) return <span className="ig-pp off">…</span>;
    if (id === "toteat") {
      if (!d.toteat.conectado) return <span className="ig-pp off">Sin conectar</span>;
      const n = (faltan > 0 ? 1 : 0) + (d.toteat.pendientes.length > 0 ? 1 : 0);
      return n ? <span className="ig-pp warn">{n === 1 ? "1 cosa por revisar" : `${n} cosas por revisar`}</span> : <span className="ig-pp ok">Conectado</span>;
    }
    return d.integraciones[id] ? <span className="ig-pp ok">Conectado</span> : <span className="ig-pp off">Sin conectar</span>;
  };

  return (
    <div className="q">
      <V2Styles />
      <style>{IG_CSS}</style>
      <h1>Integraciones</h1>
      <p className="q-lead">Las conexiones de tu local con otros sistemas.</p>
      {error && <p className="q-err" style={{ marginTop: 14 }}>No pudimos cargar el estado de tus conexiones. Vuelve a intentarlo en un rato.</p>}
      {GRUPOS.map(([g, L]) => (
        <section key={g}>
          <div className="ig-eb">{g}</div>
          <div className="ig-grid">
            {L.map(([id, l, c, n, t]) => {
              const body = <><span className="ig-logo" style={{ background: c }}>{l}</span><span className="ig-cb"><b>{n}</b><small>{t}</small></span>{pill(id)}</>;
              return id === "toteat"
                ? <Link key={id} href="/panel/integraciones/toteat" className="ig-card">{body}<ChevronRight className="ig-chev" /></Link>
                : <button key={id} type="button" className="ig-card" onClick={() => avisar("Esta conexión la deja lista el equipo de QuieroComer")}>{body}</button>;
            })}
          </div>
          {g === "Delivery" && rid && <DelifastClave rid={rid} onListo={avisar} />}
        </section>
      ))}
      <p className="ig-hint">Las conexiones de pagos, delivery y boletas las deja listas el equipo de QuieroComer. ¿Quieres conectar una? <Link href="/panel/ayuda" className="ig-lnk">Escríbenos</Link>.</p>
      <Toast text={toast} />
    </div>
  );
}
