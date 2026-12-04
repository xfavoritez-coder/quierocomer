// Franja de la vista previa de la tienda (lib/ecommerce/vistaPrevia): avisa que es una prueba
// y que los pedidos no le llegan a nadie. Va arriba de todo, en el flujo normal de la página.
export default function BarraVistaPrevia({ activa }: { activa: boolean }) {
  return (
    <div className="qc-previa" role="note">
      <style>{`
.qc-previa{background:#FEAC01;color:#fff;font:600 13.5px/1.35 system-ui,-apple-system,"Segoe UI",sans-serif;padding:9px 14px;display:flex;align-items:center;justify-content:center;gap:8px 14px;flex-wrap:wrap;text-align:center;position:relative;z-index:60}
.qc-previa b{font-weight:800}
.qc-previa span{opacity:.95}
.qc-previa a{color:#fff;text-decoration:none;font-weight:800;white-space:nowrap}
.qc-previa .qp-act{background:#fff;color:#B26B00;border-radius:999px;padding:5px 12px}
.qc-previa .qp-out{text-decoration:underline;text-underline-offset:2px;opacity:.95}
@media(max-width:640px){.qc-previa{font-size:12.5px;padding:8px 12px}.qc-previa .qp-sub{display:none}}
`}</style>
      <span><b>Vista previa de tu tienda</b><span className="qp-sub"> · Haz pedidos de prueba: no se guardan ni le llegan a nadie</span></span>
      {!activa && <a className="qp-act" href="/panel/mas-modulos/tienda-online?activar=1">Activar Tienda online</a>}
      <a className="qp-out" href="/api/panel/vista-tienda?salir=1">Salir</a>
    </div>
  );
}
