"use client";
/**
 * Cinta de anuncios arriba de la tienda online (src/lib/ecommerce/anuncios.ts).
 * - Muestra los anuncios vigentes ahora (día, fecha y hora de Chile). Si hay varios, rotan cada 5 s.
 * - El código va en una pastilla: al tocarla se copia y queda puesto en el checkout.
 * - Sin X para cerrar (dueño, dic 2026). En el tema Impact va como tarjeta dentro de la tienda (AvisoImpact).
 * No se dibuja nada en el servidor: así no depende de la hora del servidor ni del caché de la página.
 */
import { useEffect, useMemo, useState } from "react";
import { Gift, Flame, Bike, Star, Megaphone, Percent, Copy, Check, X } from "lucide-react";
import AnnouncementBanner from "@/components/qr/carta/AnnouncementBanner";
import { anuncioVigente, anuncioEnCanal, ahoraChile, type Anuncio, type IconoAnuncio } from "@/lib/ecommerce/anuncios";
import { isInApp } from "@/lib/ecommerce/isInApp";

const ICONOS: Record<IconoAnuncio, React.ComponentType<{ size?: number; strokeWidth?: number }> | null> = {
  regalo: Gift, fuego: Flame, moto: Bike, estrella: Star, megafono: Megaphone, porcentaje: Percent, ninguno: null,
};

export function IconoCinta({ icono, size = 17 }: { icono: IconoAnuncio; size?: number }) {
  const I = ICONOS[icono];
  return I ? <I size={size} strokeWidth={2.2} /> : null;
}

const claveCierre = (tid: string, id: string) => `qc-anuncio-cerrado:${tid}:${id}`;

/** La cinta tal cual (sin lógica de fechas): la usa la tienda y la vista previa del panel. */
export function Cinta({ a, onCerrar, onCopiar, copiado, puntos, todos }: { a: Anuncio; onCerrar?: () => void; onCopiar?: (cod: string, id: string) => void; copiado?: boolean | string | null; puntos?: { n: number; i: number }; todos?: Anuncio[] }) {
  if (a.movimiento) return <Marquesina items={todos?.length ? todos : [a]} color={a.color} onCerrar={onCerrar} onCopiar={onCopiar} copiado={typeof copiado === "string" ? copiado : copiado ? a.id : null} />;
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
          <button type="button" className="qca-cod" style={{ color: a.color }} onClick={() => onCopiar?.(a.codigo!, a.id)} title="Copiar código">
            {a.codigo}{copiado ? <Check size={12} strokeWidth={3} /> : <Copy size={12} strokeWidth={2.6} />}
          </button>
        )}
        {puntos && puntos.n > 1 && <span className="qca-dots" aria-hidden>{Array.from({ length: puntos.n }, (_, k) => <i key={k} className={k === puntos.i ? "on" : ""} />)}</span>}
      </div>
      {a.cerrable && onCerrar && <button type="button" className="qca-x" onClick={onCerrar} aria-label="Cerrar anuncio"><X size={15} strokeWidth={2.4} /></button>}
    </div>
  );
}

/**
 * Cinta en movimiento (tipo letrero): el texto pasa de derecha a izquierda sin cortes.
 * Se repite el bloque hasta llenar la pantalla y la pista se duplica para que el loop no se note.
 * Se pausa al pasar el mouse o tocarla, y queda quieta si el teléfono pide «reducir movimiento».
 */
function Marquesina({ items, color, onCerrar, onCopiar, copiado }: { items: Anuncio[]; color: string; onCerrar?: () => void; onCopiar?: (cod: string, id: string) => void; copiado: string | null }) {
  const largo = items.reduce((n, x) => n + x.texto.length + (x.codigo ? x.codigo.length + 4 : 0) + 6, 0);
  const reps = Math.max(2, Math.ceil(170 / Math.max(largo, 1)));
  const anchoAprox = reps * largo * 10; // px aprox. de media pista (letra mayúscula espaciada)
  const dur = Math.max(14, Math.round(anchoAprox / 55)); // ~55 px por segundo
  const bloque = (k: number) => (
    <span className="qcm-g" key={k} aria-hidden={k > 0 || undefined}>
      {Array.from({ length: reps }, (_, r) => items.map((x) => (
        <span className="qcm-it" key={`${r}-${x.id}`}>
          <span className="qcm-ico"><IconoCinta icono={x.icono === "ninguno" ? "estrella" : x.icono} size={13} /></span>
          {x.link ? <a href={x.link} className="qcm-tx">{x.texto}</a> : <span className="qcm-tx">{x.texto}</span>}
          {x.codigo && (
            <button type="button" className="qcm-cod" style={{ color }} onClick={() => onCopiar?.(x.codigo!, x.id)} title="Copiar código" tabIndex={k > 0 ? -1 : 0}>
              {x.codigo}{copiado === x.id ? <Check size={10} strokeWidth={3} /> : <Copy size={10} strokeWidth={2.6} />}
            </button>
          )}
        </span>
      )))}
    </span>
  );
  return (
    <div className={`qca qcm${onCerrar ? " qcm-cx" : ""}`} style={{ background: color, ["--qcm-c" as string]: color, ["--qcm-d" as string]: `${dur}s` }} role="region" aria-label="Anuncio">
      <style>{CSS}</style>
      <div className="qcm-vp"><div className="qcm-pista">{bloque(0)}{bloque(1)}</div></div>
      {onCerrar && <button type="button" className="qca-x" onClick={onCerrar} aria-label="Cerrar anuncio"><X size={15} strokeWidth={2.4} /></button>}
    </div>
  );
}

/** Lógica compartida de la tienda: anuncios vigentes ahora (se revisa cada minuto) y copiar el código. */
function useAnuncios(anuncios: Anuncio[], tenantId: string) {
  const [listo, setListo] = useState(false);
  const [esApp, setEsApp] = useState(false);
  const [copiado, setCopiado] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    setListo(true);
    setEsApp(isInApp()); // ¿corre dentro de la app nativa? (filtra anuncios por canal)
    const t = setInterval(() => setTick((x) => x + 1), 60_000);
    return () => clearInterval(t);
  }, []);
  const vigentes = useMemo(() => {
    const ahora = ahoraChile();
    return anuncios.filter((a) => anuncioEnCanal(a, esApp) && anuncioVigente(a, ahora));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anuncios, tick, esApp]);
  function copiar(cod: string, id: string) {
    try { navigator.clipboard?.writeText(cod); } catch {}
    // Queda puesto en el checkout (mismo lugar donde el checkout guarda el cupón escrito).
    try {
      const k = `qc-checkout-extra:${tenantId}`;
      const prev = JSON.parse(localStorage.getItem(k) || "{}") || {};
      if (!prev.coupon && !prev.couponCode) localStorage.setItem(k, JSON.stringify({ ...prev, couponCode: cod }));
    } catch {}
    setCopiado(id);
    setTimeout(() => setCopiado(null), 1800);
  }
  return { listo, vigentes, copiar, copiado };
}

/** Cinta arriba de la tienda (todos los temas menos Impact). Sin X para cerrar (dueño, dic 2026). */
export default function CintaAnuncios({ anuncios, tenantId }: { anuncios: Anuncio[]; tenantId: string }) {
  const { listo, vigentes, copiar, copiado } = useAnuncios(anuncios, tenantId);
  const [i, setI] = useState(0);
  const enMovimiento = vigentes.some((x) => x.movimiento);
  useEffect(() => {
    if (vigentes.length < 2 || enMovimiento) return;
    const t = setInterval(() => setI((x) => x + 1), 5000);
    return () => clearInterval(t);
  }, [vigentes.length, enMovimiento]);
  if (!listo || !vigentes.length) return null;
  const a = enMovimiento ? vigentes.find((x) => x.movimiento)! : vigentes[i % vigentes.length];
  return <Cinta a={a} todos={enMovimiento ? vigentes : undefined} onCopiar={copiar} copiado={enMovimiento ? copiado : copiado === a.id} puntos={{ n: vigentes.length, i: i % vigentes.length }} />;
}

/**
 * Tema Impact: el anuncio va dentro de la tienda (no como cinta arriba) con el MISMO diseño del aviso de la
 * Carta QR Impact (AnnouncementBanner «glass»): tarjeta oscura con borde y brillo del color de la tienda,
 * texto centrado, «Ver más» si es largo y puntitos si hay varios (dueño, dic 2026).
 */
export function AvisoImpact({ anuncios, tenantId, accent }: { anuncios: Anuncio[]; tenantId: string; accent: string }) {
  const { listo, vigentes } = useAnuncios(anuncios, tenantId);
  const lista = useMemo(() => vigentes.map((x) => ({
    id: x.id,
    text: x.codigo ? `${x.texto} · Código ${x.codigo}` : x.texto,
    linkUrl: x.link,
  })), [vigentes]);
  if (!listo || !lista.length) return null;
  return (
    <div style={{ ["--carta-accent" as string]: accent }}>
      <AnnouncementBanner announcements={lista} variant="glass" accentColor={accent} />
    </div>
  );
}

const CSS = `
.qca{position:relative;z-index:36;color:#fff;font:600 13.5px/1.3 system-ui,-apple-system,"Segoe UI",sans-serif;padding:9px 40px;padding-top:calc(9px + env(safe-area-inset-top,0px));text-align:center}
.qca-in{display:flex;align-items:center;justify-content:center;gap:8px;min-width:0;max-width:900px;margin:0 auto}
.qca-main{display:inline-flex;align-items:center;gap:8px;min-width:0;color:#fff;text-decoration:none}
a.qca-main:hover .qca-tx{text-decoration:underline;text-underline-offset:2px}
.qca-ico{display:inline-flex;flex:none}
.qca-tx{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.qca-cod{flex:none;display:inline-flex;align-items:center;gap:5px;background:#fff;border:0;border-radius:6px;padding:3px 8px;font-family:inherit;font-weight:800;font-size:12.5px;line-height:1.2;letter-spacing:.5px;cursor:pointer;white-space:nowrap}
.qca-dots{display:inline-flex;gap:4px;flex:none;margin-left:4px}.qca-dots i{width:5px;height:5px;border-radius:9px;background:rgba(255,255,255,.5)}.qca-dots i.on{background:#fff}
.qca-x{position:absolute;right:8px;bottom:6px;width:28px;height:28px;display:flex;align-items:center;justify-content:center;border:0;background:transparent;color:#fff;opacity:.85;cursor:pointer;border-radius:8px}
.qca-x:hover{opacity:1;background:rgba(255,255,255,.15)}
.qca.qcm{padding:0;padding-top:env(safe-area-inset-top,0px);text-align:left;font-weight:800;font-size:11px;letter-spacing:.2em;text-transform:uppercase}
.qcm-vp{overflow:hidden;-webkit-mask-image:linear-gradient(90deg,rgba(0,0,0,.35),#000 2.5%,#000 97.5%,rgba(0,0,0,.35));mask-image:linear-gradient(90deg,rgba(0,0,0,.35),#000 2.5%,#000 97.5%,rgba(0,0,0,.35))}
.qcm-cx .qcm-vp{margin-right:40px}
.qcm-pista{display:flex;width:max-content;animation:qcmPasa var(--qcm-d,30s) linear infinite;will-change:transform}
.qcm-vp:hover .qcm-pista,.qcm-vp:active .qcm-pista{animation-play-state:paused}
.qcm-g{display:flex;flex:none}
.qcm-it{display:inline-flex;align-items:center;gap:12px;padding:7px 0 7px 26px;white-space:nowrap;line-height:14px}
.qcm-ico{display:inline-flex;opacity:.95;filter:drop-shadow(0 1px 1px rgba(0,0,0,.12))}
.qcm-tx{color:#fff;text-decoration:none;text-shadow:0 1px 1px rgba(0,0,0,.08)}
a.qcm-tx:hover{text-decoration:underline;text-underline-offset:3px}
.qcm-cod{display:inline-flex;align-items:center;gap:4px;background:#fff;border:0;border-radius:999px;padding:1px 8px 1px 9px;font:inherit;font-size:10px;line-height:12px;letter-spacing:.12em;cursor:pointer;box-shadow:0 1px 2px rgba(0,0,0,.12)}
.qcm .qca-x{width:24px;height:24px;top:50%;bottom:auto;transform:translateY(-50%);margin-top:calc(env(safe-area-inset-top,0px) / 2)}
@keyframes qcmPasa{from{transform:translateX(0)}to{transform:translateX(-50%)}}
@media(prefers-reduced-motion:reduce){.qcm-pista{animation:none}}
@media(max-width:640px){.qca.qcm{font-size:10.5px;letter-spacing:.18em}.qcm-it{gap:10px;padding:7px 0 7px 22px}}
@media(max-width:640px){.qca{font-size:12.5px;padding-left:12px;padding-right:38px;text-align:left}.qca-in{justify-content:flex-start}}
`;
