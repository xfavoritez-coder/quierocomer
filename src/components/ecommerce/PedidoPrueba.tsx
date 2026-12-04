"use client";
// Confirmación de un pedido de prueba (vista previa de la tienda). Lee el resumen que dejó el checkout
// en sessionStorage: el pedido no se guardó en ninguna parte.
import { useEffect, useState } from "react";

type Resumen = { nombre: string; tipo: "DELIVERY" | "PICKUP"; pago: string; total: number; direccion: string | null; programado: string | null; items: { nombre: string; cantidad: number; precio: number }[] };
const PAGO: Record<string, string> = { efectivo: "Efectivo", transferencia: "Transferencia", tarjeta: "Tarjeta al recibir", webpay: "Webpay", flow: "Flow", mercadopago: "Mercado Pago", tuu: "TUU" };
const ONLINE = ["webpay", "flow", "mercadopago", "tuu"];
const clp = (n: number) => "$" + Math.round(n).toLocaleString("es-CL");

export default function PedidoPrueba({ nombre, logo, color, tienda, activa }: { nombre: string; logo: string | null; color: string; tienda: string; activa: boolean }) {
  const [r, setR] = useState<Resumen | null | undefined>(undefined);
  useEffect(() => {
    try { const t = sessionStorage.getItem("qc-pedido-prueba"); setR(t ? JSON.parse(t) : null); } catch { setR(null); }
  }, []);
  const retiro = r?.tipo !== "DELIVERY";
  return (
    <main className="pp">
      <style>{`
.pp{min-height:100vh;background:#F7F6F3;color:#57534E;font:15px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;padding:28px 16px 48px}
.pp-card{max-width:460px;margin:0 auto;background:#fff;border:1px solid #ECEAE5;border-radius:20px;padding:26px 22px;box-shadow:0 6px 24px rgba(87,83,78,.06)}
.pp-top{display:flex;align-items:center;gap:12px;margin-bottom:18px}
.pp-top img{width:44px;height:44px;border-radius:12px;object-fit:cover}
.pp-top b{font-size:16px;color:#3F3B36}
.pp-ok{width:56px;height:56px;border-radius:50%;display:grid;place-items:center;color:#fff;font-size:28px;font-weight:800;margin:4px auto 12px}
.pp h1{font-size:22px;line-height:1.25;text-align:center;color:#3F3B36;margin:0 0 6px}
.pp-sub{text-align:center;color:#78726A;font-size:14px;margin:0 0 20px}
.pp-box{border:1px solid #ECEAE5;border-radius:14px;padding:14px 16px;margin-bottom:14px}
.pp-row{display:flex;justify-content:space-between;gap:12px;font-size:14px;padding:3px 0}
.pp-row span:first-child{color:#78726A}
.pp-tot{border-top:1px dashed #E2DFD8;margin-top:8px;padding-top:8px;font-weight:800;color:#3F3B36}
.pp-steps{list-style:none;padding:0;margin:0 0 18px;display:grid;gap:10px}
.pp-steps li{display:flex;gap:10px;font-size:14px}
.pp-steps i{flex:none;width:22px;height:22px;border-radius:50%;background:#FFF4DC;color:#B26B00;font-style:normal;font-weight:800;font-size:12px;display:grid;place-items:center}
.pp-btns{display:grid;gap:10px}
.pp-btn{display:block;text-align:center;border-radius:999px;padding:12px 16px;font-weight:800;text-decoration:none}
.pp-pri{background:#FEAC01;color:#fff}
.pp-sec{border:1px solid #E2DFD8;color:#57534E;background:#fff}
`}</style>
      <div className="pp-card">
        <div className="pp-top">{logo && <img src={logo} alt="" />}<b>{nombre}</b></div>
        <div className="pp-ok" style={{ background: color || "#16A34A" }}>✓</div>
        <h1>¡Pedido de prueba listo!</h1>
        <p className="pp-sub">Así de simple pide tu cliente. Este pedido no se guardó ni le llegó a nadie.</p>
        {r && (
          <div className="pp-box">
            {r.items.map((it, i) => <div key={i} className="pp-row"><span>{it.cantidad} × {it.nombre}</span><span>{clp(it.precio * it.cantidad)}</span></div>)}
            <div className="pp-row pp-tot"><span>Total</span><span>{clp(r.total)}</span></div>
            <div className="pp-row"><span>Entrega</span><span>{retiro ? "Retiro en el local" : "Delivery"}</span></div>
            {!retiro && r.direccion && <div className="pp-row"><span>Dirección</span><span>{r.direccion}</span></div>}
            {r.programado && <div className="pp-row"><span>Programado</span><span>{new Date(r.programado).toLocaleString("es-CL", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span></div>}
            <div className="pp-row"><span>Pago</span><span>{PAGO[r.pago] || r.pago}</span></div>
          </div>
        )}
        <ol className="pp-steps">
          <li><i>1</i><span>Con la tienda activa, el pedido te llega al instante a tu <b>Punto de venta</b> y a cocina{retiro ? "" : ", listo para despachar"}.</span></li>
          <li><i>2</i><span>Tu cliente sigue su pedido en vivo{retiro ? " y sabe cuándo pasar a retirarlo" : " hasta que le llega"}.</span></li>
          <li><i>3</i><span>{r && ONLINE.includes(r.pago) ? "El pago online te llega directo a tu cuenta." : "Puedes cobrar en efectivo, transferencia o pago online."}</span></li>
        </ol>
        <div className="pp-btns">
          {!activa && <a className="pp-btn pp-pri" href="/panel/mas-modulos/tienda-online?activar=1">Activar Tienda online</a>}
          <a className="pp-btn pp-sec" href={tienda}>Hacer otro pedido de prueba</a>
        </div>
      </div>
    </main>
  );
}
