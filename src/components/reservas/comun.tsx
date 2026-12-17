// Piezas comunes de las páginas públicas de Reservas (reservar, mi reserva, opinión): estilos, cabecera e íconos.
// Diseño claro, minimal: el color del local (--c) solo en lo seleccionado y en los botones (letra blanca).
import { fechaBonita, linkCalendario } from "@/lib/reservas/formato";

export { linkCalendario };
export const fechaLarga = (f: string, corta = false) => fechaBonita(f, corta);

export function IcoCheck() {
  return <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M20 6 9 17l-5-5" /></svg>;
}

export function Cabecera({ nombre, sub, logoUrl }: { nombre: string; sub?: string | null; logoUrl: string | null }) {
  return (
    <div className="rv-loc">
      {logoUrl
        // eslint-disable-next-line @next/next/no-img-element
        ? <img className="rv-lg" src={logoUrl} alt="" />
        : <div className="rv-lg rv-lg-t">{nombre.trim().charAt(0).toUpperCase()}</div>}
      <div className="rv-loc-t"><b>{nombre}</b>{sub && <small>{sub}</small>}</div>
    </div>
  );
}

export function EstilosReserva() {
  return (
    <style>{`
.rv{--ink:#292524;--ink2:#57534E;--ink3:#A8A29E;--line:#E7E5E4;--bg:#F5F5F4;--ok:#15803D;--okb:#DCFCE7;min-height:100dvh;background:var(--bg);color:var(--ink);font:15px/1.5 Inter,system-ui,-apple-system,sans-serif;padding:20px 16px 40px;overflow-x:clip}
.rv *{box-sizing:border-box;min-width:0}
.rv button{font:inherit;color:inherit;cursor:pointer}
.rv a{color:inherit}
.rv-caja{width:100%;max-width:440px;margin:0 auto;background:#fff;border:1px solid var(--line);border-radius:24px;overflow:hidden;box-shadow:0 18px 50px -28px rgba(68,64,60,.35);display:flex;flex-direction:column;min-height:min(640px,calc(100dvh - 60px))}
.rv-loc{display:flex;gap:12px;align-items:center;padding:18px 18px 14px}
.rv-lg{width:48px;height:48px;border-radius:50%;object-fit:cover;flex:none;border:1px solid var(--line);background:#fff}
.rv-lg-t{display:grid;place-items:center;background:var(--c);color:#fff;font-weight:800;font-size:19px;border:0}
.rv-loc-t b{display:block;font-size:16.5px;line-height:1.25}
.rv-loc-t small{display:block;color:var(--ink2);font-size:12.5px;line-height:1.35;margin-top:2px}
.rv-pasos{display:flex;gap:6px;padding:0 18px 12px}
.rv-pasos i{flex:1;height:4px;border-radius:4px;background:var(--line);transition:background .2s}
.rv-pasos i.on{background:var(--c)}
.rv-paso{padding:6px 18px 18px;flex:1;display:flex;flex-direction:column}
.rv-h{font-size:20px;line-height:1.25;font-weight:800;margin:6px 0 14px;letter-spacing:-.01em}
.rv-nota{font-size:13px;color:var(--ink2);margin:14px 0 0}
.rv-nota a{color:var(--c);font-weight:700}
.rv-aviso{background:#FFF4D6;border:1px solid #F7DD9A;color:#A86E00;border-radius:12px;padding:10px 12px;font-size:13.5px;margin-bottom:12px}
.rv-pp{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}
.rv-pp button,.rv-hh button{border:1px solid var(--line);background:#fff;border-radius:12px;min-height:50px;font-weight:700;font-size:16px;transition:border-color .15s,background .15s}
.rv-pp button:hover:not(:disabled),.rv-hh button:hover:not(:disabled){border-color:var(--c)}
.rv-pp button.on,.rv-hh button.on,.rv-dd button.on{background:var(--c);border-color:var(--c);color:#fff}
.rv-mes{display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;font-weight:700}
.rv-mes button{border:1px solid var(--line);background:#fff;border-radius:10px;width:38px;height:38px;font-size:18px}
.rv-mes button:disabled{opacity:.35;cursor:default}
.rv-dd{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px;text-align:center;transition:opacity .2s}
.rv-dd.cargando{opacity:.5}
.rv-dd span{font-size:11px;color:var(--ink3);font-weight:600;padding:4px 0}
.rv-dd button{border:0;background:none;border-radius:10px;min-height:42px;font-weight:700}
.rv-dd button:hover:not(:disabled){background:var(--bg)}
.rv-dd button:disabled{color:var(--ink3);font-weight:500;text-decoration:line-through;cursor:default}
.rv-dd button.hoy{box-shadow:inset 0 0 0 1px var(--line)}
.rv-hh{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.rv-hh button{font-size:15px}
.rv-hh button:disabled{color:var(--ink3);background:#FAFAF9;text-decoration:line-through;font-weight:500;cursor:default}
.rv-turno{font-size:12.5px;font-weight:700;color:var(--ink2);margin:12px 0 6px}
.rv-turno:first-child{margin-top:0}
.rv-cargando{color:var(--ink3);font-size:14px;padding:18px 0}
.rv-res{background:var(--bg);border-radius:12px;padding:10px 12px;font-size:14px;margin-bottom:12px;display:flex;justify-content:space-between;gap:8px;align-items:center}
.rv-res button{border:0;background:none;color:var(--c);font-weight:700;font-size:13px;flex:none;padding:4px}
.rv-link{border:0;background:none;color:var(--ink2);font-weight:600;font-size:13px;padding:0;margin:-2px 0 8px;align-self:flex-start}
.rv-f{display:block;font-size:13px;font-weight:600;margin:0 0 4px;color:var(--ink2)}
.rv-f small{font-weight:500;color:var(--ink3)}
.rv-i{width:100%;border:1px solid var(--line);border-radius:12px;padding:11px 12px;font:inherit;font-size:16px;color:var(--ink);background:#fff;margin-bottom:12px;resize:vertical}
.rv-i:focus{outline:2px solid var(--c);outline-offset:-1px;border-color:transparent}
.rv-trampa{position:absolute;left:-9999px;width:1px;height:1px;opacity:0}
.rv-ck{display:flex;gap:8px;font-size:13px;color:var(--ink2);align-items:flex-start;margin:2px 0 14px;cursor:pointer}
.rv-ck input{width:18px;height:18px;accent-color:var(--c);margin-top:1px;flex:none}
.rv-btn{display:block;width:100%;text-align:center;text-decoration:none;border:0;background:var(--c);color:#fff !important;font-weight:700;border-radius:12px;padding:13px 18px;min-height:48px;font-size:16px;margin-top:8px}
.rv-btn:disabled{opacity:.55;cursor:default}
.rv-btn.g{background:#fff;color:var(--ink) !important;border:1px solid var(--line);font-size:15px}
.rv-error{background:#FEF2F2;border:1px solid #FECACA;color:#B91C1C;border-radius:12px;padding:10px 12px;font-size:13.5px;margin:10px 0 0}
.rv-ok{text-align:center;padding:18px 2px 6px}
.rv-ok-c{width:64px;height:64px;border-radius:50%;background:var(--okb);color:var(--ok);display:grid;place-items:center;margin:0 auto 14px}
.rv-ficha{background:var(--bg);border-radius:14px;padding:14px;text-align:left;margin:16px 0 4px;font-size:14px;display:grid;gap:2px}
.rv-ficha b{font-size:16px}
.rv-ficha span{color:var(--ink2)}
.rv-ficha small{color:var(--ink3);margin-top:4px}
.rv-acc{display:grid;gap:0;margin-top:10px}
.rv-lista{display:grid;gap:8px}
.rv-suc{display:block;text-align:left;border:1px solid var(--line);background:#fff;border-radius:14px;padding:14px}
.rv-suc:hover{border-color:var(--c)}
.rv-suc b{display:block;font-size:15.5px}
.rv-suc small{display:block;color:var(--ink2);font-size:13px;margin-top:2px}
.rv-estado{display:inline-flex;align-items:center;gap:6px;border-radius:999px;padding:4px 11px;font-size:12.5px;font-weight:700;background:var(--bg);color:var(--ink2)}
.rv-estado.ok{background:var(--okb);color:var(--ok)}
.rv-estado.mal{background:#FEF2F2;color:#B91C1C}
.rv-estrellas{display:flex;justify-content:center;gap:6px;margin:6px 0 4px}
.rv-estrellas button{border:0;background:none;padding:2px;line-height:0}
.rv-estrellas svg{width:44px;height:44px}
.rv-powered{text-align:center;font-size:11.5px;color:var(--ink3);padding:10px 10px 14px}
@media (max-width:380px){.rv{padding:0}.rv-caja{border-radius:0;border:0;box-shadow:none;min-height:100dvh}.rv-pp{gap:6px}.rv-hh{gap:6px}}
`}</style>
  );
}
