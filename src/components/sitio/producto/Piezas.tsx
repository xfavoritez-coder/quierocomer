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
