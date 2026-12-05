// Piezas base para armar las interfaces de cada producto: ventana del panel, teléfono con contenido propio,
// notificación de iPhone y foto. Sin estado.
/* eslint-disable @next/next/no-img-element */

export function Ventana({ titulo, children, className = "" }: { titulo: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={`win mk ${className}`}>
      <div className="win-bar"><i /><i /><i /><span>{titulo}</span></div>
      <div className="mk-in">{children}</div>
    </div>
  );
}

export function Tel({ children, className = "", hora = "9:41" }: { children: React.ReactNode; className?: string; hora?: string }) {
  return (
    <div className={`ph ${className}`}>
      <div className="di" />
      <div className="sc"><div className="sb">{hora}</div>{children}</div>
    </div>
  );
}

export function Aviso({ app, t, d, ic = "Q", fondo = "#FEAC01", cuando = "ahora" }: { app: string; t: string; d: string; ic?: string; fondo?: string; cuando?: string }) {
  return (
    <div className="ntf">
      <span className="ntf-ic" style={{ background: fondo }}>{ic}</span>
      <span className="ntf-tx"><span className="ntf-top"><b>{app}</b><em>{cuando}</em></span><b>{t}</b><span>{d}</span></span>
    </div>
  );
}

export function Foto({ src, alt = "" }: { src: string; alt?: string }) {
  return <div className="foto"><img src={`/lp/${src}.jpg`} alt={alt} loading="lazy" decoding="async" /></div>;
}

export function Captura({ src, alt }: { src: string; alt: string }) {
  return <div className="cap-img"><img src={`/lp/${src}.jpg`} alt={alt} loading="lazy" decoding="async" /></div>;
}

/** Fila de datos dentro de una ventana: etiqueta, valor y una nota opcional a la derecha. */
export function Dato({ k, v, n, tono }: { k: React.ReactNode; v?: React.ReactNode; n?: React.ReactNode; tono?: "ok" | "mal" | "am" }) {
  return <div className="dt"><span className="dt-k">{k}</span>{v != null && <span className="dt-v">{v}</span>}{n != null && <span className={`dt-n${tono ? " " + tono : ""}`}>{n}</span>}</div>;
}

export function Pill({ children, tono = "am" }: { children: React.ReactNode; tono?: "am" | "ok" | "mal" | "gr" }) {
  return <span className={`pl pl-${tono}`}>{children}</span>;
}

/** Sello: porción de pizza (lleno) o anillo punteado (pendiente). */
function Sello({ on }: { on: boolean }) {
  return (
    <i className={`tw-sl${on ? " on" : ""}`}>
      {on && (
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21 3.6 6.2C6.2 4.8 9 4 12 4s5.8.8 8.4 2.2L12 21Z" fill="#FFE2B8" /><path d="M4.6 7.9C6.9 6.7 9.4 6 12 6s5.1.7 7.4 1.9" stroke="#C2410C" strokeWidth="1.6" fill="none" strokeLinecap="round" /><circle cx="10" cy="10" r="1.5" fill="#DC2626" /><circle cx="14" cy="12.5" r="1.4" fill="#DC2626" /><circle cx="11.6" cy="15.4" r="1.1" fill="#DC2626" /></svg>
      )}
    </i>
  );
}

/** Tarjeta de sellos tal como se ve en Apple Wallet (local de ejemplo: Alleria). */
export function TarjetaSellos({ sellos = 8, qr = true, className = "", miembro = "Camila Rojas" }: { sellos?: number; qr?: boolean; className?: string; miembro?: string }) {
  return (
    <div className={`tw ${className}`} role="img" aria-label={`Tarjeta de sellos de Alleria en Wallet: ${sellos} de 10 sellos`}>
      <div className="tw-h">
        <span className="tw-lg">A</span>
        <b>Alleria</b>
        <span className="tw-cnt"><small>SELLOS</small><b>{sellos}<em>/10</em></b></span>
      </div>
      <div className="tw-strip">
        <img src="/lp/pizza.jpg" alt="" loading="lazy" decoding="async" />
        <div className="tw-sls">{Array.from({ length: 10 }, (_, k) => <Sello key={k} on={k < sellos} />)}</div>
      </div>
      <div className="tw-f">
        <span><small>PREMIO</small><b>Pizza Margherita de regalo</b></span>
        <span className="r"><small>MIEMBRO</small><b>{miembro}</b></span>
      </div>
      {qr && (
        <div className="tw-qr">
          <div className="tw-qr-c" aria-hidden="true">{Array.from({ length: 121 }, (_, k) => { const x = k % 11, y = Math.floor(k / 11); const ojo = (x < 3 && y < 3) || (x > 7 && y < 3) || (x < 3 && y > 7); return <i key={k} className={ojo ? ((x % 10 === 1 || x === 9) && (y % 10 === 1 || y === 9) ? "" : "on") : (x * 7 + y * 13 + x * y) % 5 < 2 ? "on" : ""} />; })}</div>
          <small>Muéstralo al pagar</small>
        </div>
      )}
    </div>
  );
}
