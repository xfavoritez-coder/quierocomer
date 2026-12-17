"use client";
// Reservas › plano del salón: las mesas tal como están en el Punto de venta (posición, forma y sector), solo para
// mirar y elegir. Nunca cambia el salón del POS. Si el local no ubicó sus mesas en el plano, se muestran en grilla.
import { useEffect, useMemo, useRef, useState } from "react";
import type { MesaPlano, Salon } from "./base";

export type TonoMesa = "libre" | "pronto" | "ocupada" | "pos" | "apagada" | "elegida";
export type InfoMesa = { tono: TonoMesa; linea?: string; sub?: string };

const COLOR: Record<TonoMesa, { bg: string; b: string; t: string; s: string }> = {
  libre: { bg: "#fff", b: "#D6D3D1", t: "#44403C", s: "#78716C" },
  pronto: { bg: "#FFF4D6", b: "#F7DD9A", t: "#7A5100", s: "#A86E00" },
  ocupada: { bg: "#57534E", b: "#44403C", t: "#fff", s: "#E7E5E4" },
  pos: { bg: "#E7E5E4", b: "#D6D3D1", t: "#44403C", s: "#57534E" },
  apagada: { bg: "#FAFAF9", b: "#EEEDEB", t: "#C4C0BA", s: "#C4C0BA" },
  elegida: { bg: "#FEAC01", b: "#EE9C00", t: "#fff", s: "#fff" },
};

export function Leyenda({ tonos }: { tonos: [TonoMesa, string][] }) {
  return (
    <div className="pl-ley">
      {tonos.map(([t, l]) => <span key={t}><i style={{ background: COLOR[t].bg, borderColor: COLOR[t].b }} />{l}</span>)}
    </div>
  );
}

/** Salón que se ve: el elegido o, si hay varios, el primero que tenga mesas. */
export function salonVisible(salon: Salon, sector?: string | null): string | null {
  if (sector) return sector;
  const conMesas = salon.sectores.filter((s) => salon.mesas.some((m) => m.sectorId === s.id));
  return conMesas.length > 1 ? conMesas[0].id : null;
}

export default function Plano({ salon, info, onMesa, sector, alto = 440 }: { salon: Salon; info: (m: MesaPlano) => InfoMesa; onMesa?: (m: MesaPlano) => void; sector?: string | null; alto?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [ancho, setAncho] = useState(0);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const ro = new ResizeObserver(([e]) => setAncho(e.contentRect.width));
    ro.observe(el); setAncho(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  // Cada salón del POS tiene su propio plano (las coordenadas se repiten entre salones): se muestra uno a la vez.
  const sec = salonVisible(salon, sector);
  const primero = salon.sectores.find((s) => salon.mesas.some((m) => m.sectorId === s.id))?.id ?? null;
  const mesas = useMemo(() => salon.mesas.filter((m) => !sec || m.sectorId === sec || (!m.sectorId && sec === primero)), [salon, sec, primero]);
  const ubicadas = mesas.some((m) => m.x > 0 || m.y > 0);
  const box = useMemo(() => {
    const ps = mesas.filter((m) => m.x > 0 || m.y > 0);
    if (!ps.length) return { x: 0, y: 0, w: 1, h: 1 };
    const PAD = 24;
    const x1 = Math.min(...ps.map((m) => m.x)), y1 = Math.min(...ps.map((m) => m.y));
    const x2 = Math.max(...ps.map((m) => m.x + m.w)), y2 = Math.max(...ps.map((m) => m.y + m.h));
    return { x: x1 - PAD, y: y1 - PAD, w: x2 - x1 + PAD * 2, h: y2 - y1 + PAD * 2 };
  }, [mesas]);

  const k = ancho && ubicadas ? Math.min(1.25, ancho / box.w, alto / box.h) : 0;
  return (
    <div ref={ref} className="pl" style={ubicadas ? { height: k ? box.h * k : alto } : undefined}>
      <style>{CSS}</style>
      {!mesas.length ? <div className="pl-vacio">No hay mesas en este salón.</div> : !ubicadas ? (
        <div className="pl-grid">{mesas.map((m) => <Ficha key={m.id} m={m} i={info(m)} onMesa={onMesa} />)}</div>
      ) : k > 0 && (
        <div style={{ position: "relative", width: box.w * k, height: box.h * k, margin: "0 auto" }}>
          {mesas.map((m) => {
            const i = info(m), c = COLOR[i.tono];
            const W = m.w * k, H = m.h * k, chico = Math.min(W, H) < 46;
            return (
              <button key={m.id} type="button" className="pl-m" onClick={onMesa ? () => onMesa(m) : undefined} disabled={!onMesa}
                title={[m.nombre, i.linea, i.sub].filter(Boolean).join(" · ")}
                style={{ left: (m.x - box.x) * k, top: (m.y - box.y) * k, width: W, height: H, borderRadius: m.forma === "round" ? "50%" : 10, background: c.bg, borderColor: c.b, color: c.t, transform: m.rot ? `rotate(${m.rot}deg)` : undefined }}>
                <b style={{ fontSize: Math.max(10, Math.min(15, Math.min(W, H) * 0.26)) }}>{m.nombre.replace(/^Mesa\s+/i, "")}</b>
                {!chico && i.linea && <small style={{ color: c.s }}>{i.linea}</small>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Ficha({ m, i, onMesa }: { m: MesaPlano; i: InfoMesa; onMesa?: (m: MesaPlano) => void }) {
  const c = COLOR[i.tono];
  return (
    <button type="button" className="pl-f" onClick={onMesa ? () => onMesa(m) : undefined} disabled={!onMesa} style={{ background: c.bg, borderColor: c.b, color: c.t }}>
      <b>{m.nombre.replace(/^Mesa\s+/i, "")}</b>
      {i.linea && <small style={{ color: c.s }}>{i.linea}</small>}
    </button>
  );
}

const CSS = `
.pl{position:relative;width:100%;overflow:hidden}
.pl .pl-m{position:absolute;border:1.5px solid;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;padding:2px;box-shadow:0 1px 0 rgba(68,64,60,.08);transition:transform .12s,box-shadow .12s;overflow:hidden;line-height:1.1}
.pl-m:not(:disabled):hover{box-shadow:0 0 0 3px rgba(254,172,1,.35)}
.pl-m:disabled{cursor:default}
.pl-m b{font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}
.pl-m small{font-size:10.5px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}
.pl-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(84px,1fr));gap:8px}
.pl .pl-f{border:1.5px solid;border-radius:12px;min-height:64px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;padding:6px}
.pl-f b{font-weight:800;font-size:15px}.pl-f small{font-size:11px;font-weight:600}
.pl-vacio{color:var(--ink3);font-size:13px;padding:20px;text-align:center}
.pl-ley{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:12px;color:var(--ink3)}
.pl-ley span{display:inline-flex;align-items:center;gap:6px}
.pl-ley i{width:14px;height:14px;border-radius:4px;border:1.5px solid;display:inline-block}
`;
