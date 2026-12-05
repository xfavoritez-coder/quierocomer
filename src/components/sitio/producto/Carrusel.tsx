"use client";
// Carrusel horizontal de «destacados» (desliza en el teléfono; flechas y teclado en el computador).
import { useRef } from "react";

export default function Carrusel({ titulo, idTitulo, children }: { titulo: string; idTitulo: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const mover = (dir: number) => {
    const h = ref.current; const c = h?.querySelector<HTMLElement>(".hc");
    if (h && c) h.scrollBy({ left: (c.offsetWidth + 20) * dir, behavior: "smooth" });
  };
  return (
    <>
      <div className="w hlh">
        <h2 id={idTitulo} className="h2">{titulo}</h2>
        <div className="hlnav"><button onClick={() => mover(-1)} aria-label="Anterior">‹</button><button onClick={() => mover(1)} aria-label="Siguiente">›</button></div>
      </div>
      <div className="hl" ref={ref} tabIndex={0} aria-label={titulo} onKeyDown={(e) => { if (e.key === "ArrowRight") mover(1); if (e.key === "ArrowLeft") mover(-1); }}>
        {children}
      </div>
    </>
  );
}
