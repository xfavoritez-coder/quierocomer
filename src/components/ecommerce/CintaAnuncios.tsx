"use client";
/**
 * Cinta de anuncios arriba de la tienda online (src/lib/ecommerce/anuncios.ts).
 * - Muestra los anuncios vigentes ahora (día, fecha y hora de Chile). Si hay varios, rotan cada 5 s.
 * - El código va en una pastilla: al tocarla se copia y queda puesto en el checkout.
 * - Se puede cerrar con la X (vuelve a aparecer al día siguiente).
 * No se dibuja nada en el servidor: así no depende de la hora del servidor ni del caché de la página.
 */
import { useEffect, useMemo, useState } from "react";
import { Gift, Flame, Bike, Star, Megaphone, Percent, Copy, Check, X } from "lucide-react";
import { anuncioVigente, ahoraChile, type Anuncio, type IconoAnuncio } from "@/lib/ecommerce/anuncios";

const ICONOS: Record<IconoAnuncio, React.ComponentType<{ size?: number; strokeWidth?: number }> | null> = {
  regalo: Gift, fuego: Flame, moto: Bike, estrella: Star, megafono: Megaphone, porcentaje: Percent, ninguno: null,
};

export function IconoCinta({ icono, size = 17 }: { icono: IconoAnuncio; size?: number }) {
  const I = ICONOS[icono];
  return I ? <I size={size} strokeWidth={2.2} /> : null;
}

const claveCierre = (tid: string, id: string) => `qc-anuncio-cerrado:${tid}:${id}`;

/** La cinta tal cual (sin lógica de fechas): la usa la tienda y la vista previa del panel. */
export function Cinta({ a, onCerrar, onCopiar, copiado, puntos }: { a: Anuncio; onCerrar?: () => void; onCopiar?: () => void; copiado?: boolean; puntos?: { n: number; i: number } }) {
  const cuerpo = (
    <>
      <span className="qca-ico"><IconoCinta icono={a.icono} /></span>
      <span className="qca-tx">{a.texto}</span>
    </>
  );
  return (
    <div className="qca" style={{ background: a.color }} role="region" aria-label="Anuncio">
      <style>{CSS}</style>
      <div className="qca-in">
        {a.link ? <a className="qca-main" href={a.link}>{cuerpo}</a> : <span className="qca-main">{cuerpo}</span>}
        {a.codigo && (
          <button type="button" className="qca-cod" style={{ color: a.color }} onClick={onCopiar} title="Copiar código">
            {a.codigo}{copiado ? <Check size={12} strokeWidth={3} /> : <Copy size={12} strokeWidth={2.6} />}
          </button>
        )}
        {puntos && puntos.n > 1 && <span className="qca-dots" aria-hidden>{Array.from({ length: puntos.n }, (_, k) => <i key={k} className={k === puntos.i ? "on" : ""} />)}</span>}
      </div>
      {a.cerrable && onCerrar && <button type="button" className="qca-x" onClick={onCerrar} aria-label="Cerrar anuncio"><X size={15} strokeWidth={2.4} /></button>}
    </div>
  );
}

export default function CintaAnuncios({ anuncios, tenantId }: { anuncios: Anuncio[]; tenantId: string }) {
  const [listo, setListo] = useState(false);
  const [cerrados, setCerrados] = useState<Set<string>>(new Set());
  const [i, setI] = useState(0);
  const [copiado, setCopiado] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const hoy = ahoraChile().fecha;
    const c = new Set<string>();
    for (const a of anuncios) {
      try { if (localStorage.getItem(claveCierre(tenantId, a.id)) === hoy) c.add(a.id); } catch {}
    }
    setCerrados(c);
    setListo(true);
    // Revisa cada minuto si cambió lo vigente (p. ej. termina el happy hour).
    const t = setInterval(() => setTick((x) => x + 1), 60_000);
    return () => clearInterval(t);
  }, [anuncios, tenantId]);

  const vigentes = useMemo(() => {
    const ahora = ahoraChile();
    return anuncios.filter((a) => anuncioVigente(a, ahora) && !cerrados.has(a.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anuncios, cerrados, tick]);

  useEffect(() => {
    if (vigentes.length < 2) return;
    const t = setInterval(() => setI((x) => x + 1), 5000);
    return () => clearInterval(t);
  }, [vigentes.length]);

  if (!listo || !vigentes.length) return null;
  const a = vigentes[i % vigentes.length];

  function copiar() {
    if (!a.codigo) return;
    const cod = a.codigo;
    try { navigator.clipboard?.writeText(cod); } catch {}
    // Queda puesto en el checkout (mismo lugar donde el checkout guarda el cupón escrito).
    try {
      const k = `qc-checkout-extra:${tenantId}`;
      const prev = JSON.parse(localStorage.getItem(k) || "{}") || {};
      if (!prev.coupon && !prev.couponCode) localStorage.setItem(k, JSON.stringify({ ...prev, couponCode: cod }));
    } catch {}
    setCopiado(a.id);
    setTimeout(() => setCopiado(null), 1800);
  }

  function cerrar() {
    try { localStorage.setItem(claveCierre(tenantId, a.id), ahoraChile().fecha); } catch {}
    setCerrados((s) => new Set(s).add(a.id));
  }

  return <Cinta a={a} onCerrar={cerrar} onCopiar={copiar} copiado={copiado === a.id} puntos={{ n: vigentes.length, i: i % vigentes.length }} />;
}

const CSS = `
.qca{position:relative;z-index:61;color:#fff;font:600 13.5px/1.3 system-ui,-apple-system,"Segoe UI",sans-serif;padding:9px 40px;padding-top:calc(9px + env(safe-area-inset-top,0px));text-align:center}
.qca-in{display:flex;align-items:center;justify-content:center;gap:8px;min-width:0;max-width:900px;margin:0 auto}
.qca-main{display:inline-flex;align-items:center;gap:8px;min-width:0;color:#fff;text-decoration:none}
a.qca-main:hover .qca-tx{text-decoration:underline;text-underline-offset:2px}
.qca-ico{display:inline-flex;flex:none}
.qca-tx{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.qca-cod{flex:none;display:inline-flex;align-items:center;gap:5px;background:#fff;border:0;border-radius:6px;padding:3px 8px;font-family:inherit;font-weight:800;font-size:12.5px;line-height:1.2;letter-spacing:.5px;cursor:pointer;white-space:nowrap}
.qca-dots{display:inline-flex;gap:4px;flex:none;margin-left:4px}.qca-dots i{width:5px;height:5px;border-radius:9px;background:rgba(255,255,255,.5)}.qca-dots i.on{background:#fff}
.qca-x{position:absolute;right:8px;bottom:6px;width:28px;height:28px;display:flex;align-items:center;justify-content:center;border:0;background:transparent;color:#fff;opacity:.85;cursor:pointer;border-radius:8px}
.qca-x:hover{opacity:1;background:rgba(255,255,255,.15)}
@media(max-width:640px){.qca{font-size:12.5px;padding-left:12px;padding-right:38px;text-align:left}.qca-in{justify-content:flex-start}}
`;
